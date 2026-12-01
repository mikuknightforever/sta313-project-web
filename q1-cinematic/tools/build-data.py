#!/usr/bin/env python3
"""Build the offline Q1 data bundle from the pinned source CSVs (stdlib only).

Run from any directory: python3 q1-cinematic/tools/build-data.py
Use --check to verify without writing; --check-js additionally checks every
derived observation against the original prototype's JavaScript (needs Node).
"""
import argparse
import csv
import hashlib
import json
import math
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"


def rows(name):
    with (DATA / name).open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def numeric(value, field):
    if value is None or str(value).strip() == "":
        raise ValueError(f"Missing {field}")
    result = float(value)
    if not math.isfinite(result):
        raise ValueError(f"Invalid {field}")
    return result


def case_map(name):
    result = {}
    for row in rows(name):
        year, month = int(row["year"]), int(row["month"])
        if month not in (3, 6, 9, 12):
            raise ValueError(f"{name}: expected a quarterly observation")
        key = year * 4 + month // 3 - 1
        value = numeric(row["cases"], "cases")
        if key in result or value <= 0:
            raise ValueError(f"{name}: duplicate or nonpositive observation")
        result[key] = value
    return result


def close(actual, expected, label):
    if not math.isclose(actual, expected, rel_tol=1e-12, abs_tol=1e-10):
        raise AssertionError(f"{label}: {actual} != {expected}")


def build():
    snapshot = json.loads((DATA / "source-snapshot.json").read_text())
    for entry in snapshot["files"]:
        actual = hashlib.sha256((DATA / entry["file"]).read_bytes()).hexdigest()
        if actual != entry["sha256"]:
            raise ValueError(f"Pinned input changed: {entry['file']}")

    ow, odsp = case_map("ow.csv"), case_map("odsp.csv")
    groups, seen = {}, set()
    for row in rows("unemployment.csv"):
        year, month = int(row["year"]), int(row["month"])
        if not 1 <= month <= 12 or (year, month) in seen:
            raise ValueError("Invalid or duplicate unemployment month")
        seen.add((year, month))
        key = year * 4 + (month - 1) // 3
        groups.setdefault(key, []).append(numeric(row["ont_unemployment_rate_pct"], "unemployment"))
    if any(len(values) != 3 for values in groups.values()):
        raise ValueError("All three published monthly rates are required for each quarter")
    unemployment = {key: sum(values) / 3 for key, values in groups.items()}
    base = 2019 * 4 + 3
    quarters = []
    for year in range(2017, 2026):
        for quarter_number in range(1, 5):
            key = year * 4 + quarter_number - 1
            if not all(key in mapping for mapping in (ow, odsp, unemployment)):
                raise ValueError(f"Incomplete common window: {year} Q{quarter_number}")
            def relative(mapping):
                return 100 * (mapping[key] / mapping[key - 4] - 1) if key - 4 in mapping else None
            quarters.append({
                "quarter": f"{year} Q{quarter_number}", "year": year, "quarterNumber": quarter_number,
                "date": f"{year}-{quarter_number * 3:02d}-01",
                "period": "pre" if key <= base else "during" if key <= 2023 * 4 else "post",
                "ow": ow[key], "odsp": odsp[key], "unemployment": unemployment[key],
                "owIndex": 100 * ow[key] / ow[base], "odspIndex": 100 * odsp[key] / odsp[base],
                "owYoY": relative(ow), "odspYoY": relative(odsp),
                "unemploymentYoY": unemployment[key] - unemployment[key - 4] if key - 4 in unemployment else None,
            })

    adequacy, adequacy_keys = [], set()
    for row in rows("adequacy.csv"):
        year = int(row["year"])
        income, threshold = numeric(row["income"], "income"), numeric(row["threshold"], "threshold")
        key = (year, row["program"])
        if row["program"] not in ("OW", "ODSP") or key in adequacy_keys or income < 0 or threshold <= 0:
            raise ValueError("Invalid or duplicate annual household scenario")
        adequacy_keys.add(key)
        adequacy.append({**row, "year": year, "income": income, "threshold": threshold,
                         "ratio": 100 * income / threshold, "gap": threshold - income})

    reference = json.loads((DATA / "reference-verification.json").read_text())
    assert len(quarters) == reference["quarters"] == 36
    assert sum(row["unemploymentYoY"] is not None for row in quarters) == reference["joint_yoy_quarters"] == 32
    peak = max(quarters, key=lambda row: row["unemployment"])
    low = min(quarters, key=lambda row: row["owIndex"])
    assert peak["quarter"] == reference["quarterly_mean_unemployment_peak"]["quarter"]
    close(peak["unemployment"], reference["quarterly_mean_unemployment_peak"]["unemployment"], "peak unemployment")
    assert low["quarter"] == reference["caseload_troughs"]["ow"]["quarter"]
    close(low["ow"], reference["caseload_troughs"]["ow"]["ow"], "OW trough")
    close(low["owIndex"], reference["caseload_troughs"]["ow"]["owIndex"], "OW trough index")
    assert len(adequacy) == len(reference["adequacy"]) == 4
    for row in adequacy:
        expected = next(item for item in reference["adequacy"]
                        if item["year"] == row["year"] and item["program"] == row["program"])
        for field in ("income", "threshold", "ratio", "gap"):
            close(row[field], expected[field], f"{row['year']} {row['program']} {field}")

    return {
        "quarters": quarters,
        "adequacy": adequacy,
        "events": rows("policy-events.csv"),
        "metadata": {
            "sourceRepository": snapshot["repository"], "sourceCommit": snapshot["commit"],
            "sourceURLs": {entry["file"]: entry["url"] for entry in snapshot["files"]},
            "window": "2017 Q1–2025 Q4", "jointYoYWindow": "2018 Q1–2025 Q4",
            "baseline": "2019 Q4 = 100", "currency": "CAD, nominal annual amounts",
            "programs": {"OW": "Ontario Works", "ODSP": "Ontario Disability Support Program"},
            "methods": {
                "cases": "Published Ontario-wide quarterly case units, not beneficiary counts. Retain unrounded source values for calculations.",
                "index": "100 × cases / cases in 2019 Q4. An index of 100 is a historical reference, not a support-adequacy threshold.",
                "unemployment": "Mean of each quarter's three published Ontario seasonally adjusted monthly unemployment rates, total gender, age 15+. Statistics Canada table 14-10-0287-01.",
                "casesYoY": "100 × (cases / cases four quarters earlier − 1), percent.",
                "unemploymentYoY": "Quarterly mean unemployment rate minus its value four quarters earlier, percentage points.",
                "periods": "Before through 2019 Q4; pandemic classification 2020 Q1–2023 Q1; after from 2023 Q2. These are exploration labels, not policy eligibility dates.",
                "adequacy": "100 × annual total modeled welfare income / matching Toronto single-person MBM benchmark. Includes other transfers and credits, not only OW/ODSP payments.",
                "households": "Toronto single adults without children, full-year assistance, no employment income, private-market rent, under Maytree's report assumptions. OW: considered employable. ODSP: with a disability.",
                "annualSnapshots": "2020 and 2024 are separate publication-vintage snapshots using the reports' 2018-base MBM. Do not interpolate, connect as a trend, or interpret their difference as a measured deterioration.",
                "limits": "Descriptive evidence only: no policy causation, eligibility coverage, take-up, or unmet-need counts. Shared MBM excludes additional disability costs; ODSP's higher ratio is not a program-performance ranking.",
            },
        },
    }


def check_javascript(bundle):
    script = """
import fs from 'node:fs';
import {deriveData} from './reference-analysis.mjs';
const paths={ow:'ow.csv',odsp:'odsp.csv',unemployment:'unemployment.csv',adequacy:'adequacy.csv',events:'policy-events.csv'};
const raw=Object.fromEntries(Object.entries(paths).map(([key,path])=>[key,fs.readFileSync(path,'utf8')]));
process.stdout.write(JSON.stringify(deriveData(raw)));
"""
    original = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", script], cwd=DATA, text=True))
    for collection in ("quarters", "adequacy", "events"):
        assert len(bundle[collection]) == len(original[collection])
        for index, (actual, expected) in enumerate(zip(bundle[collection], original[collection])):
            assert actual.keys() == expected.keys()
            for key, value in actual.items():
                if isinstance(value, (int, float)):
                    close(value, expected[key], f"{collection}[{index}].{key}")
                else:
                    assert value == expected[key], (collection, index, key)
    print("Original JavaScript comparison passed: every quarterly, annual, and policy-event field")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Check data.js without changing it")
    parser.add_argument("--check-js", action="store_true", help="Cross-check the original JavaScript; requires Node")
    args = parser.parse_args()
    bundle = build()
    output = "// Generated by tools/build-data.py from pinned project sources. Do not round source values.\nwindow.Q1_DATA = " + json.dumps(bundle, ensure_ascii=False, indent=2, allow_nan=False) + ";\n"
    target = ROOT / "data.js"
    if args.check:
        if target.read_text() != output:
            raise AssertionError("data.js differs from its reproducible build")
    else:
        target.write_text(output)
    if args.check_js:
        check_javascript(bundle)
    print(f"{'Verified' if args.check else 'Built'} {target}: 36 quarters, 32 joint YoY observations, 4 annual scenarios")


if __name__ == "__main__":
    main()
