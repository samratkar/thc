#!/usr/bin/env python3
"""Build THC Value Database artifacts from per-pillar CSV files.

Reads every ``*.csv`` in ``assets/db/csv/`` and regenerates:
  - ``assets/db/values.db`` (SQLite 3 with ``pillars`` table, one table per pillar, and ``all_entries`` view)
  - ``assets/db/values.json`` (unified JSON)
  - ``assets/db/pillars/<slug>.json`` (per-pillar JSON files)
  - ``assets/db/values.csv`` (unified CSV)
  - ``assets/db/schema.json`` (schema and summary metadata)

Usage:
  python scripts/build_value_db.py
"""

from __future__ import annotations

import csv
import json
import os
import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DB_DIR = ROOT_DIR / "assets" / "db"
CSV_DIR = DB_DIR / "csv"
PILLAR_JSON_DIR = DB_DIR / "pillars"

DRIVE_FOLDER_URL = "https://drive.google.com/drive/u/0/folders/1M2X9_-B2v05I2VIc8q4xx6F4wyBPsCmE"

CANONICAL_PILLARS = [
    ("love", "Love", "1LoaXNa_ucFCXJXc9vv0rLCktEYzv7uJZG_PjChv7F0M"),
    ("compassion", "Compassion", "1qSnaUsyQV9CBPHSnm3MDIOJyYtB1L_8qk3fvmx_1T0M"),
    ("integrity", "Integrity", "1qZWE6O1_Pe0EBS0K28wYFd2zxrKNMgkXD036WZzpNE8"),
    ("justice", "Justice", "1tdW2v3EuZ08xfRIEsljxlfJucUYPXEi7lhvZhOTPl2s"),
    ("respect", "Respect", "1K1iRSolHapBEYenaAdk4uHMuBOa8ceFFLj_kSm_FH3w"),
    ("responsibility", "Responsibility", "1yBGpPj43RDexrN405BcxCV9tvoWQpLnjN2uZLCqKZ5k"),
    ("wisdom", "Wisdom", "13RHAhR0eRmKJr0z3IDT2dlPEBoRh-PNiFg9eQjoUU9Q"),
    ("courage", "Courage", "1d_zdrUNLoYEgqnaUqNkTVZEY9tD8BllrFRxobwTdCzM"),
]
CANONICAL_META = {slug: (name, fid) for slug, name, fid in CANONICAL_PILLARS}

CSV_COLUMNS = ["sr_num", "value", "quote", "book", "author", "explanation"]


def sanitize_slug(stem: str) -> str:
    slug = re.sub(r"[^a-z0-9_]+", "_", stem.strip().lower()).strip("_")
    if not slug or not slug[0].isalpha():
        raise ValueError(f"Invalid pillar CSV filename '{stem}.csv': must start with a letter.")
    if slug in {"pillars", "all_entries"}:
        raise ValueError(f"Reserved table name '{slug}' cannot be used as a pillar CSV.")
    return slug


def clean_str(val: str | None) -> str:
    return (val or "").strip()


def discover_pillar_csvs() -> list[tuple[str, str, str, Path]]:
    if not CSV_DIR.exists():
        raise FileNotFoundError(f"CSV directory not found: {CSV_DIR}")

    files_by_slug: dict[str, Path] = {}
    for path in sorted(CSV_DIR.glob("*.csv")):
        slug = sanitize_slug(path.stem)
        files_by_slug[slug] = path

    ordered: list[tuple[str, str, str, Path]] = []
    seen: set[str] = set()
    for slug, display_name, file_id in CANONICAL_PILLARS:
        if slug in files_by_slug:
            ordered.append((slug, display_name, file_id, files_by_slug[slug]))
            seen.add(slug)

    for slug, path in sorted(files_by_slug.items()):
        if slug not in seen:
            display_name = slug.replace("_", " ").title()
            ordered.append((slug, display_name, "", path))

    return ordered


def read_pillar_csv(csv_path: Path, slug: str, display_name: str, start_id: int) -> tuple[list[dict], int]:
    entries: list[dict] = []
    used_sr_nums: set[int] = set()
    next_id = start_id

    with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        if not reader.fieldnames:
            return entries, next_id

        normalized_fields = {name.strip().lower(): name for name in reader.fieldnames if name}
        missing = [col for col in ("value", "quote") if col not in normalized_fields]
        if missing:
            raise ValueError(f"{csv_path.name} is missing required columns: {missing}")

        for row in reader:
            def get_col(col: str) -> str:
                orig = normalized_fields.get(col)
                return clean_str(row.get(orig)) if orig else ""

            sr_raw = get_col("sr_num")
            value = get_col("value")
            quote = get_col("quote")
            book = get_col("book")
            author = get_col("author")
            explanation = get_col("explanation")

            if not any([value, quote, book, author, explanation]):
                continue

            sr_num = int(sr_raw) if sr_raw.isdigit() else len(entries) + 1
            while sr_num in used_sr_nums:
                sr_num += 1
            used_sr_nums.add(sr_num)

            entries.append(
                {
                    "id": next_id,
                    "pillar": slug,
                    "pillar_name": display_name,
                    "sr_num": sr_num,
                    "value": value,
                    "quote": quote,
                    "book": book,
                    "author": author,
                    "explanation": explanation,
                }
            )
            next_id += 1

    return entries, next_id


def build() -> None:
    DB_DIR.mkdir(parents=True, exist_ok=True)
    PILLAR_JSON_DIR.mkdir(parents=True, exist_ok=True)

    pillar_sources = discover_pillar_csvs()
    pillars_meta: list[dict] = []
    entries_by_pillar: dict[str, list[dict]] = {}
    all_entries: list[dict] = []
    next_id = 1

    for idx, (slug, display_name, file_id, csv_path) in enumerate(pillar_sources, start=1):
        pillar_entries, next_id = read_pillar_csv(csv_path, slug, display_name, next_id)
        entries_by_pillar[slug] = pillar_entries
        all_entries.extend(pillar_entries)

        pillar_info = {
            "id": idx,
            "slug": slug,
            "name": display_name,
            "table_name": slug,
            "csv_file": f"csv/{csv_path.name}",
            "source_file_id": file_id,
            "entry_count": len(pillar_entries),
            "status": "populated" if pillar_entries else "empty",
        }
        pillars_meta.append(pillar_info)

        with (PILLAR_JSON_DIR / f"{slug}.json").open("w", encoding="utf-8") as f:
            json.dump({"pillar": pillar_info, "entries": pillar_entries}, f, ensure_ascii=False, indent=2)

    distinct_values = sorted({e["value"].lower() for e in all_entries if e["value"]})
    distinct_authors = sorted({e["author"] for e in all_entries if e["author"]})
    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    summary = {
        "total_pillars": len(pillars_meta),
        "populated_pillars": sum(1 for p in pillars_meta if p["entry_count"] > 0),
        "total_entries": len(all_entries),
        "distinct_values_count": len(distinct_values),
        "distinct_authors_count": len(distinct_authors),
    }

    with (DB_DIR / "values.json").open("w", encoding="utf-8") as f:
        json.dump(
            {
                "name": "THC Value Database",
                "generated_at": generated_at,
                "source_folder": DRIVE_FOLDER_URL,
                "summary": summary,
                "pillars": pillars_meta,
                "entries": all_entries,
            },
            f,
            ensure_ascii=False,
            indent=2,
        )

    with (DB_DIR / "values.csv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=["id", "pillar", "pillar_name", *CSV_COLUMNS],
        )
        writer.writeheader()
        writer.writerows(all_entries)

    db_path = DB_DIR / "values.db"
    if db_path.exists():
        db_path.unlink()

    conn = sqlite3.connect(db_path)
    cur = conn.cursor()
    cur.execute("PRAGMA journal_mode = DELETE;")
    cur.execute(
        """
        CREATE TABLE pillars (
            id INTEGER PRIMARY KEY,
            slug TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            table_name TEXT NOT NULL UNIQUE,
            csv_file TEXT NOT NULL,
            source_file_id TEXT NOT NULL,
            entry_count INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL
        );
        """
    )
    cur.executemany(
        """
        INSERT INTO pillars (id, slug, name, table_name, csv_file, source_file_id, entry_count, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        [
            (
                p["id"],
                p["slug"],
                p["name"],
                p["table_name"],
                p["csv_file"],
                p["source_file_id"],
                p["entry_count"],
                p["status"],
            )
            for p in pillars_meta
        ],
    )

    view_selects: list[str] = []
    for p in pillars_meta:
        slug = p["slug"]
        display_name = p["name"].replace("'", "''")
        cur.executescript(
            f"""
            CREATE TABLE {slug} (
                sr_num INTEGER PRIMARY KEY,
                value TEXT NOT NULL,
                quote TEXT NOT NULL,
                book TEXT NOT NULL,
                author TEXT NOT NULL,
                explanation TEXT NOT NULL
            );
            CREATE INDEX idx_{slug}_value ON {slug}(value);
            CREATE INDEX idx_{slug}_author ON {slug}(author);
            """
        )
        rows = [
            (e["sr_num"], e["value"], e["quote"], e["book"], e["author"], e["explanation"])
            for e in entries_by_pillar[slug]
        ]
        if rows:
            cur.executemany(
                f"INSERT INTO {slug} (sr_num, value, quote, book, author, explanation) VALUES (?, ?, ?, ?, ?, ?)",
                rows,
            )
        view_selects.append(
            f"SELECT '{slug}' AS pillar, '{display_name}' AS pillar_name, sr_num, value, quote, book, author, explanation FROM {slug}"
        )

    if view_selects:
        cur.execute("CREATE VIEW all_entries AS " + " UNION ALL ".join(view_selects) + ";")

    conn.commit()
    conn.close()

    with (DB_DIR / "schema.json").open("w", encoding="utf-8") as f:
        json.dump(
            {
                "name": "THC Value Database",
                "generated_at": generated_at,
                "source_folder": DRIVE_FOLDER_URL,
                "summary": summary,
                "files": {
                    "sqlite": "values.db",
                    "json": "values.json",
                    "csv": "values.csv",
                    "per_pillar_csv": "csv/<slug>.csv",
                    "per_pillar_json": "pillars/<slug>.json",
                },
                "sqlite": {
                    "metadata_table": {
                        "pillars": ["id", "slug", "name", "table_name", "csv_file", "source_file_id", "entry_count", "status"]
                    },
                    "pillar_tables": [p["slug"] for p in pillars_meta],
                    "pillar_table_columns": CSV_COLUMNS,
                    "views": ["all_entries"],
                },
                "pillars": pillars_meta,
            },
            f,
            ensure_ascii=False,
            indent=2,
        )

    print("Value DB rebuilt from CSVs in", CSV_DIR)
    print("Summary:", json.dumps(summary))
    for p in pillars_meta:
        print(f"  - {p['csv_file']} -> table `{p['table_name']}` ({p['entry_count']} rows)")


if __name__ == "__main__":
    build()
