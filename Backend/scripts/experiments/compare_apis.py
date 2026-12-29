import csv
import json
import os
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timezone, timedelta
from pathlib import Path

IST = timezone(timedelta(hours=5, minutes=30))
BASE_DIR = Path(__file__).resolve().parent
ENV_PATH = str(Path(__file__).resolve().parents[2] / "ml_data" / ".env.ml")
CSV_PATH = str(BASE_DIR / "shootout_results.csv")

# 3 Representative Maharashtra Test Routes (lat, lon)
ROUTES = [
    ("Buldhana -> Malkapur", (20.5329, 76.1755), (20.8870, 76.2010)),
    ("Akola -> Bhusawal",    (20.7002, 77.0082), (21.0418, 75.7878)),
    ("Akola -> Shegaon",     (20.7002, 77.0082), (20.7931, 76.6903)),
]


def load_env(path):
    env = {}
    if not os.path.exists(path):
        raise FileNotFoundError(f"Missing {path}. Create it with your 3 API keys first.")
    with open(path) as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def http_json(url, method="GET", headers=None):
    req = urllib.request.Request(url, method=method, headers=headers or {})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def query_tomtom(orig, dest, key):
    if not key:
        return None, "NO_KEY"
    url = (
        f"https://api.tomtom.com/routing/1/calculateRoute/"
        f"{orig[0]},{orig[1]}:{dest[0]},{dest[1]}/json"
        f"?key={urllib.parse.quote(key)}&traffic=true&travelMode=bus"
    )
    try:
        data = http_json(url)
        s = data["routes"][0]["summary"]
        live_min = round(s["travelTimeInSeconds"] / 60, 1)
        free_min = round(s.get("noTrafficTravelTimeInSeconds", s["travelTimeInSeconds"]) / 60, 1)
        delay_min = round(s.get("trafficDelayInSeconds", 0) / 60, 1)
        return live_min, f"free={free_min}m, delay=+{delay_min}m"
    except Exception as e:
        return None, f"ERR:{e}"


def query_ola(orig, dest, key):
    if not key:
        return None, "NO_KEY"
    params = urllib.parse.urlencode({
        "origin": f"{orig[0]},{orig[1]}",
        "destination": f"{dest[0]},{dest[1]}",
        "api_key": key,
    })
    url = f"https://api.olamaps.io/routing/v1/directions?{params}"
    try:
        data = http_json(url, method="POST", headers={"X-Request-Id": str(uuid.uuid4())})
        legs = data["routes"][0]["legs"]
        total_sec = sum(leg["duration"] for leg in legs)
        return round(total_sec / 60, 1), "live"
    except Exception as e:
        return None, f"ERR:{e}"


def query_mappls(orig, dest, key):
    if not key:
        return None, "NO_KEY"
    # Mappls expects lon,lat order
    coords = f"{orig[1]},{orig[0]};{dest[1]},{dest[0]}"
    for resource in ("route_eta", "route_adv"):
        url = (
            f"https://route.mappls.com/route/direction/{resource}/driving/{coords}"
            f"?access_token={urllib.parse.quote(key)}"
        )
        try:
            data = http_json(url)
            sec = data["routes"][0]["duration"]
            return round(sec / 60, 1), resource
        except urllib.error.HTTPError as e:
            if resource == "route_eta" and e.code in (401, 403, 404):
                continue
            return None, f"HTTP_{e.code}"
        except Exception as e:
            return None, f"ERR:{e}"
    return None, "FAILED"


def main():
    env = load_env(ENV_PATH)
    now_ist = datetime.now(IST)
    ts_str = now_ist.strftime("%Y-%m-%d %H:%M IST")
    run_label = input("Label this run (e.g. afternoon / evening_rush / night): ").strip() or "check"

    print(f"\nQuerying TomTom, Ola Maps, and Mappls at {ts_str}...\n")
    rows = []

    for name, orig, dest in ROUTES:
        tt_min, tt_note = query_tomtom(orig, dest, env.get("TOMTOM_API_KEY", ""))
        ola_min, ola_note = query_ola(orig, dest, env.get("OLA_MAPS_API_KEY", ""))
        mp_min, mp_note = query_mappls(orig, dest, env.get("MAPPLS_API_KEY", ""))

        g_input = input(f"Google Maps time on phone for '{name}' (minutes, or Enter to skip): ").strip()
        g_min = float(g_input) if g_input else None

        rows.append({
            "timestamp_ist": ts_str,
            "run_label": run_label,
            "route": name,
            "google_min": g_min if g_min is not None else "",
            "tomtom_min": tt_min if tt_min is not None else "",
            "tomtom_note": tt_note,
            "ola_min": ola_min if ola_min is not None else "",
            "ola_note": ola_note,
            "mappls_min": mp_min if mp_min is not None else "",
            "mappls_note": mp_note,
        })

    # Print clean summary table
    print("\n" + "=" * 92)
    print(f"RUN: {run_label.upper()} ({ts_str})")
    print("-" * 92)
    print(f"{'Route':<22} | {'Google':<8} | {'TomTom (Bus)':<28} | {'Ola Maps':<11} | {'Mappls'}")
    print("-" * 92)
    for r in rows:
        g_s = f"{r['google_min']}m" if r["google_min"] != "" else "skip"
        tt_s = f"{r['tomtom_min']}m ({r['tomtom_note']})" if r["tomtom_min"] != "" else r["tomtom_note"]
        ola_s = f"{r['ola_min']}m" if r["ola_min"] != "" else r["ola_note"]
        mp_s = f"{r['mappls_min']}m ({r['mappls_note']})" if r["mappls_min"] != "" else r["mappls_note"]
        print(f"{r['route']:<22} | {g_s:<8} | {tt_s:<28} | {ola_s:<11} | {mp_s}")
    print("=" * 92)

    # Append to CSV
    file_exists = os.path.exists(CSV_PATH)
    with open(CSV_PATH, "a", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        if not file_exists:
            writer.writeheader()
        writer.writerows(rows)

    print(f"Saved to {CSV_PATH}\n")


if __name__ == "__main__":
    main()
