from __future__ import annotations

from itertools import combinations

from sqlalchemy import select

from src.db.models import Period
from src.db.session import session_scope


def test_health_and_bootstrap(client, seeded):
    assert client.get("/api/health").json()["status"] == "ok"
    body = client.get("/api/bootstrap").json()
    assert len(body["members"]) == 8
    assert len(body["roles"]) == 3
    assert len(body["templates"]) == 2
    assert len(body["periods"]) == 2


def _delete_open_period(client) -> None:
    for period in client.get("/api/bootstrap").json()["periods"]:
        if period["status"] != "published":
            assert client.delete(f"/api/periods/{period['id']}").status_code == 204


def test_full_period_flow_through_the_api(client, seeded):
    _delete_open_period(client)
    created = client.post(
        "/api/periods",
        json={
            "label": "Janeiro 2027",
            "start_date": "2027-01-03",
            "end_date": "2027-01-31",
        },
    )
    assert created.status_code == 201, created.text
    period_id = created.json()["id"]
    templates = client.get("/api/bootstrap").json()["templates"]
    sunday = next(item for item in templates if item["name"] == "Domingo")
    patched = client.patch(
        f"/api/periods/{period_id}",
        json={"recurrence": {"6": sunday["id"]}, "extras": []},
    )
    assert patched.status_code == 200, patched.text
    generated = client.get(f"/api/periods/{period_id}/schedule").json()
    assert len(generated["events"]) == 5

    solved = client.post(f"/api/periods/{period_id}/solve?sync=true")
    assert solved.status_code == 200
    assert solved.json()["result"]["status"] in {"optimal", "feasible"}

    schedule = client.get(f"/api/periods/{period_id}/schedule").json()
    assert schedule["period"]["total"] > 0
    mandatory = sum(
        1 for event in schedule["events"] for slot in event["slots"] if slot["mandatory"]
    )
    assert schedule["period"]["filled"] >= mandatory
    first_event = schedule["events"][0]
    first_slot = first_event["slots"][0]
    members = schedule["members"]
    unavailable = {
        row["member_id"]
        for row in schedule["unavailabilities"]
        if row["date"] == first_event["date"]
    }
    busy = {
        slot["member_id"]
        for event in schedule["events"]
        if event["date"] == first_event["date"]
        for slot in event["slots"]
        if slot["member_id"]
    }
    target = next(
        member
        for member in members
        if member["id"] != first_slot["member_id"]
        and member["load"] < member["max_shifts"]
        and member["id"] not in busy
        and member["id"] not in unavailable
        and any(role["id"] == first_slot["role_id"] for role in member["roles"])
    )
    patched = client.patch(
        f"/api/assignments/{first_slot['id']}",
        json={"member_id": target["id"], "pinned": True},
    )
    assert patched.status_code == 200, patched.text
    assert patched.json()["member_id"] == target["id"]
    assert patched.json()["pinned"] is True

    published = client.post(f"/api/periods/{period_id}/publish", json={"notes": "ok"})
    assert published.status_code == 200, published.text
    publications = client.get("/api/publications").json()
    assert any(item["period_id"] == period_id for item in publications)

    exported = client.post(f"/api/periods/{period_id}/export")
    assert exported.status_code == 200
    assert exported.json()["pdf"].endswith(".pdf")

    csv_response = client.get(f"/api/csv/publication/{period_id}")
    assert csv_response.status_code == 200
    assert "period_label" in csv_response.text
    assert "Ana Ribeiro" in csv_response.text or "Bruno Salles" in csv_response.text


def test_period_validation_returns_400(client, seeded):
    response = client.post(
        "/api/periods",
        json={"label": "Inválido", "start_date": "2027-02-10", "end_date": "2027-02-01"},
    )
    assert response.status_code == 400
    assert "data" in response.json()["detail"].lower()

    response = client.put(
        "/api/templates/1",
        json={
            "name": "Domingo",
            "rules": [{"role_id": 1, "min_qty": 3, "max_qty": 1}],
        },
    )
    assert response.status_code == 400


def test_schedule_can_be_read_after_restart_of_the_session(client, seeded):
    with session_scope() as session:
        period = session.scalar(select(Period).where(Period.label == "Dezembro 2026"))
        period_id = period.id
    detail = client.get(f"/api/periods/{period_id}").json()
    assert len(detail["events"]) == 9
    assert detail["events"][0]["date"] == "2026-12-02"


def test_move_assignment_swaps_same_role_members(client, seeded):
    periods = client.get("/api/bootstrap").json()["periods"]
    previous = next(item for item in periods if item["label"] == "Novembro 2026")
    schedule = client.get(f"/api/periods/{previous['id']}/schedule").json()

    pair = None
    for event in schedule["events"]:
        filled = [slot for slot in event["slots"] if slot["member_id"]]
        for first, second in combinations(filled, 2):
            if first["role_id"] == second["role_id"]:
                pair = (first, second)
                break
        if pair:
            break

    assert pair, "o seed precisa de duas vagas preenchidas do mesmo papel"
    first, second = pair
    response = client.post(
        "/api/assignments/move",
        json={"from_id": first["id"], "to_id": second["id"]},
    )
    assert response.status_code == 200, response.text
    moved = {item["id"]: item for item in response.json()["assignments"]}
    assert moved[first["id"]]["member_id"] == second["member_id"]
    assert moved[second["id"]]["member_id"] == first["member_id"]
