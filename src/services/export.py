from __future__ import annotations

import re
from datetime import datetime
from pathlib import Path

import pypdfium2 as pdfium
from fpdf import FPDF
from fpdf.fonts import FontFace
from PIL import Image
from sqlalchemy.orm import Session

from ..db.models import Member, Period
from .common import get_setting
from .periods import build_demands, get_period, sync_assignments

WEEKDAY_SHORT = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"]
PROJECT_ROOT = Path(__file__).resolve().parents[2]
FONTS_DIR = PROJECT_ROOT / "fonts"


def _slug(value: str) -> str:
    normalized = re.sub(r"[^a-zA-Z0-9]+", "-", value).strip("-").lower()
    return normalized or "periodo"


def export_dir(period: Period) -> Path:
    out = Path(__import__("os").environ.get("APP_OUT_DIR", PROJECT_ROOT / "out"))
    return out / "exports" / f"{period.start_date.isoformat()}-{_slug(period.label)}"


class SchedulePDF(FPDF):
    def __init__(self, church: str, subtitle: str) -> None:
        super().__init__(orientation="LANDSCAPE", format="A4")
        self.church = church
        self.subtitle = subtitle
        self.set_auto_page_break(auto=True, margin=14)
        self.set_margins(12, 12, 12)
        self.add_font("DejaVu", "", str(FONTS_DIR / "DejaVuSans.ttf"))
        self.add_font("DejaVu", "B", str(FONTS_DIR / "DejaVuSans-Bold.ttf"))
        self.alias_nb_pages()

    def footer(self) -> None:
        self.set_y(-12)
        self.set_font("DejaVu", "", 7)
        self.set_text_color(120, 120, 120)
        self.cell(0, 5, f"Página {self.page_no()} de {{nb}}", align="C")


def _rgb(hex_color: str) -> tuple[int, int, int]:
    value = hex_color.lstrip("#")
    return tuple(int(value[i : i + 2], 16) for i in (0, 2, 4))


def _dark_text(hex_color: str) -> tuple[int, int, int]:
    r, g, b = _rgb(hex_color)
    luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
    return (31, 41, 55) if luminance > 0.55 else (17, 24, 39)


def render_period(session: Session, period_id: int, *, dpi: int = 170) -> dict:
    period = get_period(session, period_id)
    demands = build_demands(session, period_id)
    assignments = sync_assignments(session, period_id, demands)
    members = {member.id: member for member in session.query(Member).all()}
    church = get_setting(session, "church_name")
    subtitle = get_setting(session, "church_subtitle")
    directory = export_dir(period)
    directory.mkdir(parents=True, exist_ok=True)
    base = f"escala-{period.start_date.isoformat()}-a-{period.end_date.isoformat()}"
    pdf_path = directory / f"{base}.pdf"
    png_path = directory / f"{base}.png"

    slots = demands.slots
    role_keys = sorted({(slot.role_id, slot.role_name, slot.slot_index) for slot in slots})
    columns = role_keys
    pdf = SchedulePDF(church or "Igreja", subtitle or "")
    pdf.set_title(f"{church} · Escala {period.label}")
    pdf.set_creator("Escala")
    pdf.add_page()

    effective_width = pdf.w - pdf.l_margin - pdf.r_margin
    pdf.set_font("DejaVu", "B", 17)
    pdf.set_text_color(17, 24, 39)
    pdf.cell(effective_width, 8, church or "Igreja", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("DejaVu", "", 9.5)
    pdf.set_text_color(90, 90, 90)
    pdf.cell(effective_width, 5, subtitle or "", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("DejaVu", "", 8.5)
    pdf.cell(
        effective_width * 0.62,
        5,
        f"Escala · {period.label} · {period.start_date:%d/%m/%Y} a {period.end_date:%d/%m/%Y}",
    )
    pdf.set_font("DejaVu", "", 8)
    pdf.set_text_color(130, 130, 130)
    generated = datetime.now().strftime("%d/%m/%Y %H:%M")
    pdf.cell(
        effective_width * 0.38,
        5,
        f"Gerado em {generated}",
        align="R",
        new_x="LMARGIN",
        new_y="NEXT",
    )
    pdf.ln(3)

    if not columns:
        pdf.set_font("DejaVu", "", 11)
        pdf.set_text_color(90, 90, 90)
        pdf.cell(0, 12, "Nenhuma vaga neste período.", align="C")
        used_members = []
    else:
        date_width = 24
        event_width = 32
        slot_width = max(9, (effective_width - date_width - event_width) / len(columns))
        widths = (date_width, event_width) + tuple(slot_width for _ in columns)
        align = ("LEFT", "LEFT") + ("CENTER",) * len(columns)
        heading_style = FontFace(
            emphasis="BOLD", fill_color=(243, 244, 246), color=(31, 41, 55), size_pt=7.5
        )
        empty_style = FontFace(fill_color=(250, 250, 251), color=(160, 160, 160))
        event_count = len(period.events)
        usable = pdf.h - pdf.get_y() - 34
        row_height = max(6.5, min(11.0, (usable - 7) / max(1, event_count)))
        pdf.set_font("DejaVu", "", 8.5)
        with pdf.table(
            col_widths=widths,
            text_align=align,
            line_height=row_height,
            headings_style=heading_style,
            repeat_headings=1,
            borders_layout="SINGLE_TOP_LINE",
        ) as table:
            header = table.row()
            header.cell("Dia · Data")
            header.cell("Evento")
            for _role_id, role_name, slot_index in columns:
                header.cell(f"{role_name} {slot_index}")
            for event in sorted(period.events, key=lambda item: item.date):
                row = table.row()
                row.cell(
                    f"{WEEKDAY_SHORT[event.date.weekday()].capitalize()} · {event.date:%d/%m}",
                )
                label = event.name or (event.template.name if event.template else "Culto")
                if event.origin == "extra":
                    label = f"{label} (avulsa)"
                elif event.origin == "kept":
                    label = f"{label} (mantida)"
                row.cell(label)
                for role_id, _role_name, slot_index in columns:
                    assignment = assignments.get((event.id, role_id, slot_index))
                    member = members.get(assignment.member_id) if assignment else None
                    if member:
                        fill = _rgb(member.color)
                        row.cell(
                            member.name,
                            style=FontFace(
                                fill_color=fill,
                                color=_dark_text(member.color),
                                size_pt=8.5,
                            ),
                        )
                    else:
                        row.cell("-", style=empty_style)

        if pdf.get_y() + 22 > pdf.h - pdf.b_margin:
            pdf.add_page()
        pdf.set_auto_page_break(auto=False)
        pdf.ln(4)
        pdf.set_font("DejaVu", "B", 7.5)
        pdf.set_text_color(90, 90, 90)
        pdf.cell(0, 4, "Legenda", new_x="LEFT", new_y="NEXT")
        used_members = [
            member
            for member in sorted(members.values(), key=lambda item: item.name)
            if any(assignment.member_id == member.id for assignment in assignments.values())
        ]
        pdf.set_font("DejaVu", "", 7)
        x = pdf.l_margin
        y = pdf.get_y() + 1
        for member in used_members:
            label = member.name
            width = pdf.get_string_width(label) + 9
            if x + width > pdf.w - pdf.r_margin:
                x = pdf.l_margin
                y += 6
            pdf.set_fill_color(*_rgb(member.color))
            pdf.rect(x, y, 3, 3, style="F")
            pdf.set_xy(x + 4, y - 0.8)
            pdf.set_text_color(60, 60, 60)
            pdf.cell(width - 4, 4, label)
            x += width
        pdf.set_y(y + 6)
        pdf.set_auto_page_break(auto=True, margin=14)

    pdf.output(str(pdf_path))

    document = pdfium.PdfDocument(str(pdf_path))
    scale = dpi / 72
    pages = [page.render(scale=scale).to_pil().convert("RGB") for page in document]
    document.close()
    if not pages:
        raise RuntimeError("O PDF gerado não tem páginas.")
    width = max(page.width for page in pages)
    height = sum(page.height for page in pages)
    canvas = Image.new("RGB", (width, height), "white")
    offset = 0
    for page in pages:
        canvas.paste(page, (0, offset))
        offset += page.height
    canvas.save(png_path, "PNG", optimize=True)

    return {
        "pdf": str(pdf_path),
        "png": str(png_path),
        "directory": str(directory),
        "generated_at": datetime.now().isoformat(),
        "slots": len(slots),
        "members": len(used_members) if columns else 0,
    }
