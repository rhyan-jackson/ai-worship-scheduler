import argparse
import logging
import sys
from pathlib import Path

import pandas as pd

from src.config import AppConfig
from src.exporter import export_formatted_schedule_pdf


def setup_logging():
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
        handlers=[logging.StreamHandler(sys.stdout)],
    )


def main():
    setup_logging()
    logger = logging.getLogger(__name__)

    parser = argparse.ArgumentParser(
        description=(
            "Regenerate the formatted PDF from an edited raw solution CSV, "
            "without re-running the solver."
        )
    )
    parser.add_argument(
        "--input",
        type=Path,
        default=None,
        help="Path to the raw solution CSV (default: out/schedule_solution.csv)",
    )
    args = parser.parse_args()

    config = AppConfig()
    input_path = args.input or (config.out_dir / config.output_file)

    if not input_path.exists():
        logger.critical(f"Input file not found: {input_path}")
        sys.exit(1)

    df = pd.read_csv(input_path, comment="#")

    if df.empty:
        logger.critical("Input file is empty.")
        sys.exit(1)

    logger.info(f"Regenerating PDF from {input_path}...")
    export_formatted_schedule_pdf(df, config=config)
    logger.info("Done.")


if __name__ == "__main__":
    main()
