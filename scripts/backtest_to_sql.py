"""Writes seeds/backtest.sql from the backtest JSON (sets B and C of docs/prototypes/backtest-result.md).

Usage: python3 -I scripts/backtest_to_sql.py  (then: npx wrangler d1 execute offhours --remote --file seeds/backtest.sql)
"""
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "docs" / "prototypes" / "backtest"
OUT = ROOT / "seeds" / "backtest.sql"
BASE_LONG_WEEKENDS = {"Sep4"}  # Labor Day; the only 3-day weekend in set B
INDEXES = {"SPY", "QQQ"}


def num(v):
    return "NULL" if v is None else repr(float(v))


def row(dataset, t, w, gap, pre, actual, vol, stale, long_, idx):
    if gap is None or actual is None:
        raise ValueError(f"{dataset} {t} {w}: gap and actual are required")
    vals = [f"'{dataset}'", f"'{t}'", f"'{w}'", num(gap), num(pre), num(actual), num(vol), num(stale), str(int(long_)), str(int(idx))]
    return f"INSERT OR IGNORE INTO backtest_rows VALUES ({', '.join(vals)});"


def main():
    base = json.loads((SRC / "base_rows_12w.json").read_text())
    xs = json.loads((SRC / "xstocks_rows.json").read_text())
    lines = [row("base", r["t"], r["w"], r["gap"], None, r["actual"], r.get("wvol"), r.get("stale_h"), r["w"] in BASE_LONG_WEEKENDS, False) for r in base]
    lines += [row("xstocks", r["t"], r["w"], r["gap"], r.get("pre"), r["actual"], None, None, r.get("long", False), r.get("idx", r["t"] in INDEXES)) for r in xs]
    OUT.write_text("\n".join(lines) + "\n")
    print(f"wrote {len(lines)} rows to {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
