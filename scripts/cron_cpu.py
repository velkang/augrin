"""Per-minute CPU time of a Worker from Cloudflare's GraphQL analytics, using the Wrangler CLI login.

Usage: python3 scripts/cron_cpu.py <account_id> <worker_name> <since ISO, e.g. 2026-11-21T12:57:00Z>
A minute with exactly one request is a clean cron run (no HTTP traffic mixed in). The token is never printed.
"""
import json
import subprocess
import sys
import urllib.error
import urllib.request

QUERY = """query($a:String!,$s:String!,$t:Time!){viewer{accounts(filter:{accountTag:$a}){
 workersInvocationsAdaptive(limit:500, filter:{scriptName:$s, datetime_geq:$t}, orderBy:[datetimeMinute_ASC]){
  dimensions{datetimeMinute status}
  sum{requests errors}
  quantiles{cpuTimeP50 cpuTimeP99}
  max{cpuTime wallTime}
 }}}}"""


def token() -> str:
    out = subprocess.run(["npx", "wrangler", "auth", "token"], capture_output=True, text=True, check=True).stdout
    return out.strip().splitlines()[-1].strip()


def main(account: str, worker: str, since: str) -> None:
    body = json.dumps({"query": QUERY, "variables": {"a": account, "s": worker, "t": since}}).encode()
    req = urllib.request.Request(
        "https://api.cloudflare.com/client/v4/graphql",
        body,
        {"content-type": "application/json", "authorization": f"Bearer {token()}"},
    )
    try:
        reply = json.load(urllib.request.urlopen(req, timeout=30))
    except urllib.error.HTTPError as e:
        sys.exit(f"HTTP {e.code}")
    if reply.get("errors"):
        sys.exit(json.dumps(reply["errors"])[:500])
    rows = reply["data"]["viewer"]["accounts"][0]["workersInvocationsAdaptive"]
    clean = [r["max"]["cpuTime"] / 1000 for r in rows if r["sum"]["requests"] == 1 and r["dimensions"]["status"] == "success"]
    for r in rows:
        d, q, m = r["dimensions"], r["quantiles"], r["max"]
        print(d["datetimeMinute"], d["status"], "req", r["sum"]["requests"], "cpu_ms p50", q["cpuTimeP50"] / 1000,
              "max", m["cpuTime"] / 1000, "wall_ms max", round(m["wallTime"] / 1000))
    if clean:
        s = sorted(clean)
        print(f"clean cron runs: {len(s)}, median {s[len(s) // 2]:.2f} ms, max {s[-1]:.2f} ms, over 10 ms: {sum(x > 10 for x in s)}")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(*sys.argv[1:])
