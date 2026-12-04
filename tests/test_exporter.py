import os
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

import pandas as pd

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from src.config import AppConfig
from src.exporter import (
    build_schedule_pivot,
    export_formatted_schedule_pdf,
    hex_to_rgb,
)


class TestExporter(unittest.TestCase):
    """Tests for schedule pivoting and PDF export utilities."""

    @staticmethod
    def _make_sample_df() -> pd.DataFrame:
        return pd.DataFrame(
            {
                "date": pd.to_datetime(
                    ["2026-04-04", "2026-04-04", "2026-04-11", "2026-04-18"]
                ),
                "event": ["Domingo", "Domingo", "Domingo", "Jovens"],
                "role": ["Vocal 1", "Bateria 1", "Vocal 1", "Vocal 1"],
                "member_name": ["Ana", "João", "Ana", "Maria"],
                "member_id": [1, 2, 1, 3],
            }
        )

    def test_hex_to_rgb(self):
        self.assertEqual(hex_to_rgb("#D9E1F2"), (217, 225, 242))
        self.assertEqual(hex_to_rgb("#000000"), (0, 0, 0))
        self.assertEqual(hex_to_rgb("#FFFFFF"), (255, 255, 255))

    def test_build_schedule_pivot_shape(self):
        df = self._make_sample_df()
        pivot_df, member_colors, start_date, end_date = build_schedule_pivot(df)

        self.assertIn("date", pivot_df.columns)
        self.assertIn("event", pivot_df.columns)
        self.assertIn("Vocal 1", pivot_df.columns)
        self.assertIn("Bateria 1", pivot_df.columns)

        self.assertEqual(len(pivot_df), 3)
        self.assertEqual(start_date, date(2026, 4, 4))
        self.assertEqual(end_date, date(2026, 4, 18))

        self.assertEqual(pivot_df["date"].iloc[0], "04/04/2026")

        self.assertIn("Ana", member_colors)
        self.assertIn("João", member_colors)
        self.assertIn("Maria", member_colors)
        self.assertEqual(len(set(member_colors.values())), 3, "Member colors must be distinct")
        for color in member_colors.values():
            self.assertTrue(color.startswith("#"))
            self.assertEqual(len(color), 7)

    def test_build_schedule_pivot_fills_empty_slots(self):
        df = self._make_sample_df()
        pivot_df, _, _, _ = build_schedule_pivot(df)

        # Jovens only has Vocal 1 assigned, so Bateria 1 should be "-"
        jovens_row = pivot_df[pivot_df["event"] == "Jovens"].iloc[0]
        self.assertEqual(jovens_row["Bateria 1"], "-")

    def test_export_formatted_schedule_pdf_creates_valid_pdf(self):
        df = self._make_sample_df()

        with tempfile.TemporaryDirectory() as tmp_dir:
            config = AppConfig(
                out_dir=Path(tmp_dir),
                fonts_dir=Path(__file__).parent.parent / "fonts",
            )
            export_formatted_schedule_pdf(df, config=config)

            pdf_path = config.out_dir / config.output_pdf_file
            self.assertTrue(pdf_path.exists(), "PDF file was not created")
            self.assertGreater(pdf_path.stat().st_size, 0, "PDF file is empty")

            with open(pdf_path, "rb") as f:
                header = f.read(8)
                self.assertTrue(header.startswith(b"%PDF"), "File is not a valid PDF")


if __name__ == "__main__":
    unittest.main()
