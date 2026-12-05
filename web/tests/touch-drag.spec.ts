import { expect, test, type Locator, type Page } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });

async function preparePair(page: Page): Promise<string> {
  const bootstrap = await (await page.request.get("/api/bootstrap")).json();
  const open = bootstrap.periods.find(
    (period: { status: string }) => period.status !== "published",
  );
  if (open) {
    const removed = await page.request.delete(`/api/periods/${open.id}`);
    expect(removed.status()).toBe(204);
    await expect
      .poll(async () => {
        const data = await (await page.request.get("/api/bootstrap")).json();
        return data.periods.some((period: { id: number }) => period.id === open.id);
      })
      .toBe(false);
  }

  const sunday = bootstrap.templates.find(
    (template: { name: string }) => template.name.toLowerCase().includes("domingo"),
  );
  expect(sunday).toBeTruthy();

  const created = await page.request.post("/api/periods", {
    data: { label: "Drag QA", start_date: "2027-01-03", end_date: "2027-01-03" },
  });
  expect(created.status(), await created.text()).toBe(201);
  const { id } = await created.json();

  const patched = await page.request.patch(`/api/periods/${id}`, {
    data: {
      label: "Drag QA",
      start_date: "2027-01-03",
      end_date: "2027-01-03",
      recurrence: { 6: sunday.id },
      extras: [],
    },
  });
  expect(patched.ok()).toBeTruthy();

  const schedule = await (await page.request.get(`/api/periods/${id}/schedule`)).json();
  const event = schedule.events[0];
  expect(event).toBeTruthy();
  const slots = event.slots.filter((slot: { role: string }) => slot.role === "Louvor").slice(0, 2);
  expect(slots.length).toBe(2);

  const candidates = schedule.members.filter((member: { roles: { id: number }[] }) =>
    member.roles.some((role: { id: number }) => role.id === slots[0].role_id),
  );
  const used = new Set<number>();
  for (const slot of slots) {
    let assigned = false;
    for (const member of candidates) {
      if (used.has(member.id)) continue;
      const response = await page.request.patch(`/api/assignments/${slot.id}`, {
        data: { member_id: member.id },
      });
      if (response.ok()) {
        used.add(member.id);
        assigned = true;
        break;
      }
    }
    expect(assigned, "membro disponível para a vaga").toBeTruthy();
  }

  await page.evaluate(() => localStorage.removeItem("escala:period"));
  return event.date.slice(8, 10) + "/" + event.date.slice(5, 7);
}

async function findPair(page: Page, dayLabel: string): Promise<{ source: Locator; target: Locator }> {
  const sections = page
    .locator("section")
    .filter({ has: page.locator("[data-mobile-slot]") })
    .filter({ hasText: dayLabel });
  const section = sections.first();
  await section.waitFor({ state: "visible" });
  const slots = section.locator("[data-mobile-slot]");
  const slotCount = await slots.count();
  const roles = new Map<string, number[]>();

  for (let index = 0; index < slotCount; index += 1) {
    const [roleLine, memberLine] = (await slots.nth(index).innerText()).split("\n");
    if (memberLine === "Vaga aberta") continue;
    const role = roleLine.replace(/\s+\d+$/, "");
    roles.set(role, [...(roles.get(role) ?? []), index]);
  }

  const pair = [...roles.values()].find((indexes) => indexes.length >= 2);
  expect(pair, "duas vagas preenchidas do mesmo papel na mesma data").toBeTruthy();
  return { source: slots.nth(pair![0]), target: slots.nth(pair![1]) };
}

test("touch drag swaps adjacent members of the same role", async ({ page }) => {
  await page.goto("/periodo");
  const dayLabel = await preparePair(page);

  await page.goto("/escala");
  await page.locator("[data-mobile-slot]").first().waitFor({ state: "visible" });
  const pair = await findPair(page, dayLabel);
  const source = pair.source;
  const target = pair.target;
  await target.evaluate((element) => element.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(200);
  await expect(source.locator("[data-drag-handle]")).toBeVisible();

  const sourceBefore = await source.innerText();
  const targetBefore = await target.innerText();
  const handle = source.locator("[data-drag-handle]");
  const handleBox = (await handle.boundingBox())!;
  const targetBox = (await target.boundingBox())!;
  const startX = handleBox.x + handleBox.width / 2;
  const startY = handleBox.y + handleBox.height / 2;
  const endX = targetBox.x + targetBox.width / 2;
  const endY = targetBox.y + targetBox.height / 2;

  await handle.dispatchEvent("pointerdown", {
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true,
    clientX: startX,
    clientY: startY,
    bubbles: true,
    cancelable: true,
  });
  await expect(source).toHaveAttribute("data-dragging", "true");
  await handle.dispatchEvent("pointermove", {
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true,
    clientX: endX,
    clientY: endY,
    bubbles: true,
    cancelable: true,
  });
  await page.waitForTimeout(100);
  await expect(target).toHaveAttribute("data-target", "true");
  await handle.dispatchEvent("pointerup", {
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true,
    clientX: endX,
    clientY: endY,
    bubbles: true,
    cancelable: true,
  });
  await page.waitForTimeout(1000);

  await expect(source).toContainText(targetBefore.split("\n")[1]);
  await expect(target).toContainText(sourceBefore.split("\n")[1]);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
