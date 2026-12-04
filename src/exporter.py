import colorsys
import logging
import random
from datetime import date

import pandas as pd
from colorama import Fore, Style, init
from fpdf import FPDF
from fpdf.fonts import FontFace

from .config import AppConfig

init(autoreset=True)
logger = logging.getLogger(__name__)

# Golden angle (in degrees) used to space hues evenly across the color wheel.
_GOLDEN_ANGLE = 137.508


def generate_pastel_color(index: int | None = None) -> str:
    """
    Generates a distinguishable pastel color in Hex format.

    Hues are spaced evenly across the color wheel (golden angle), so members
    get visually distant tones. Saturation and brightness are kept low/high
    for a soft pastel look that keeps names readable.
    """
    hue = (index if index is not None else random.randint(0, 360)) * _GOLDEN_ANGLE
    hue %= 360
    r, g, b = colorsys.hsv_to_rgb(hue / 360, 0.28, 0.96)
    return f"#{int(r * 255):02X}{int(g * 255):02X}{int(b * 255):02X}"


def hex_to_rgb(hex_color: str) -> tuple[int, int, int]:
    """Converts a #RRGGBB hex color into an (R, G, B) tuple (0-255)."""
    hex_color = hex_color.lstrip("#")
    return tuple(int(hex_color[i : i + 2], 16) for i in (0, 2, 4))


def _format_date_range(start: date, end: date) -> str:
    """Returns a human-readable date range string: DD/MM/YYYY a DD/MM/YYYY."""
    start_str = start.strftime("%d/%m/%Y")
    end_str = end.strftime("%d/%m/%Y")
    if start_str == end_str:
        return start_str
    return f"{start_str} a {end_str}"


_COLUMN_LABELS = {"date": "Data", "event": "Evento"}


def _display_column_name(column: str) -> str:
    """Returns a friendlier header label for a pivot column."""
    return _COLUMN_LABELS.get(column, column)


def build_schedule_pivot(
    df: pd.DataFrame, config: AppConfig | None = None
) -> tuple[pd.DataFrame, dict[str, str], date, date]:
    """
    Pivots the raw schedule DataFrame and assigns a unique pastel color to each member.

    Returns:
        - pivot_df: DataFrame with one row per (date, event) and one column per role.
        - member_colors: mapping {member_name: #RRGGBB}.
        - start_date: first scheduled date.
        - end_date: last scheduled date.
    """
    config = config or AppConfig()

    df = df.copy()
    # Solution CSVs store dates as DD-MM-YYYY, so day-first parsing is required.
    df["date"] = pd.to_datetime(df["date"], dayfirst=True)

    pivot_df = df.pivot_table(
        index=["date", "event"],
        columns="role",
        values="member_name",
        aggfunc=lambda x: ", ".join(x),
    ).fillna("-")

    pivot_df.columns.name = None
    pivot_df = pivot_df.reset_index()

    start_date = pivot_df["date"].iloc[0].date()
    end_date = pivot_df["date"].iloc[-1].date()

    pivot_df["date"] = pivot_df["date"].dt.strftime("%d/%m/%Y")

    unique_members = df["member_name"].unique()
    member_colors = {
        member: generate_pastel_color(idx) for idx, member in enumerate(unique_members)
    }

    return pivot_df, member_colors, start_date, end_date


def export_raw_result(
    raw_schedule_solution: pd.DataFrame, config: AppConfig | None = None
):
    config = config or AppConfig()
    c = config.cols
    df = pd.DataFrame(raw_schedule_solution)

    # Use the centralized constants
    cols = [c.DATE, c.EVENT, c.ROLE, c.MEMBER_NAME, c.MEMBER_ID]
    df = df[cols]

    df[c.DATE] = pd.to_datetime(df[c.DATE]).dt.strftime("%d-%m-%Y")

    # Pathlib makes it easy to ensure the output directory exists
    config.out_dir.mkdir(parents=True, exist_ok=True)

    filepath = config.out_dir / config.output_file
    df.to_csv(filepath, index=False)
    logger.info(f"Schedule saved to: {filepath}")


def export_formatted_schedule_pdf(df: pd.DataFrame, config: AppConfig | None = None):
    """
    Pivots the schedule DataFrame, applies dynamic colors to members,
    and exports it to a formatted PDF file.
    """
    config = config or AppConfig()

    if df.empty:
        logger.warning("Empty schedule dataframe provided. Skipping formatted export.")
        return

    logger.info("Processing formatted schedule...")

    pivot_df, member_colors, start_date, end_date = build_schedule_pivot(df, config)

    # Terminal Formatting
    print("\n" + "=" * 60)
    print(f"{Fore.GREEN} SCHEDULE PREVIEW {Style.RESET_ALL}")
    print("=" * 60)

    try:
        from tabulate import tabulate

        print(
            tabulate(pivot_df, headers="keys", tablefmt="fancy_grid", showindex=False)
        )
    except ImportError:
        print(pivot_df.to_string(index=False))
        print(
            f"\n{Fore.YELLOW}Tip: Install 'tabulate' for prettier terminal tables: pip install tabulate{Style.RESET_ALL}"
        )

    # Output path
    output_pdf = config.out_dir / config.output_pdf_file
    config.out_dir.mkdir(parents=True, exist_ok=True)
    logger.info(f"Exporting to PDF... ({output_pdf})")

    pdf = FPDF(orientation="LANDSCAPE", format="A4")
    pdf.set_auto_page_break(auto=True, margin=10)
    pdf.set_margins(10, 10, 10)
    pdf.add_page()

    # Register Unicode fonts for accented characters
    font_path = config.fonts_dir / f"{config.pdf_font_family}.ttf"
    font_bold_path = config.fonts_dir / f"{config.pdf_font_family}-Bold.ttf"
    pdf.add_font(config.pdf_font_family, "", str(font_path))
    pdf.add_font(config.pdf_font_family, "B", str(font_bold_path))
    pdf.set_font(config.pdf_font_family, size=9)

    # -- Title --
    effective_width = pdf.w - pdf.l_margin - pdf.r_margin
    title = f"Schedule — {_format_date_range(start_date, end_date)}"
    pdf.set_text_color(60, 60, 60)
    pdf.set_font(config.pdf_font_family, "B", size=16)
    pdf.cell(
        effective_width,
        12,
        title,
        align="C",
        new_x="LMARGIN",
        new_y="NEXT",
    )

    # Light gray borders for the table below
    pdf.set_draw_color(200, 200, 200)
    pdf.set_line_width(0.2)
    pdf.ln(6)
    pdf.set_text_color(0, 0, 0)

    # -- Schedule Table --
    role_cols = [col for col in pivot_df.columns if col not in ("date", "event")]
    num_role_cols = len(role_cols)

    # Fixed weights for date/event, equal weight for each role column.
    col_weights = [1.4, 1.0] + [1.0] * num_role_cols
    col_aligns = ("LEFT", "LEFT") + ("CENTER",) * num_role_cols

    # Warn if the table is extremely wide
    min_role_width_mm = (effective_width / sum(col_weights)) * 1.0
    if min_role_width_mm < 12:
        logger.warning(
            "The schedule has many role columns; the PDF table may look cramped. "
            "Consider splitting the period into smaller ranges."
        )

    heading_style = FontFace(emphasis="BOLD", color=(94, 42, 132))
    zebra_style = FontFace(fill_color=(247, 245, 250))

    pdf.set_font(config.pdf_font_family, size=8)
    with pdf.table(
        col_widths=tuple(col_weights),
        text_align=col_aligns,
        line_height=6,
        headings_style=heading_style,
        repeat_headings=True,
    ) as table:
        # Header row
        header = table.row()
        for col in pivot_df.columns:
            header.cell(_display_column_name(str(col)))

        # Data rows
        for row_idx, (_, row) in enumerate(pivot_df.iterrows()):
            table_row = table.row()
            for col in pivot_df.columns:
                value = str(row[col])
                style = zebra_style if row_idx % 2 == 1 else None
                if value != "-" and value in member_colors:
                    style = FontFace(fill_color=hex_to_rgb(member_colors[value]))
                table_row.cell(value, style=style)

    pdf.output(str(output_pdf))
    logger.info(f"Success! File ready at: {output_pdf}")
