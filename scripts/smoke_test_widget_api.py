#!/usr/bin/env python3
"""Smoke-test the public widget API used by Android and iOS."""
from __future__ import annotations
import json
import sys
from urllib.parse import urlencode
from urllib.request import Request, urlopen


def get_json(url: str) -> dict:
    request = Request(
        url,
        headers={
            "Accept": "application/json",
            "Cache-Control": "no-cache",
            "User-Agent": "DepoKeretaWidget-CI/0.3.5",
        },
    )
    with urlopen(request, timeout=18) as response:
        if not 200 <= response.status < 300:
            raise RuntimeError(f"Widget API HTTP {response.status}: {url}")
        payload = json.loads(response.read().decode("utf-8"))
    if not isinstance(payload, dict) or payload.get("ok") is not True:
        raise RuntimeError(f"Widget API returned invalid payload: {payload}")
    return payload


def main() -> int:
    base = (sys.argv[1] if len(sys.argv) > 1 else "").strip().rstrip("?")
    if not base.startswith("https://") or not base.endswith("/api/widget"):
        raise SystemExit("DEPO_WIDGET_API_BASE must be HTTPS and end with /api/widget")

    station_response = get_json(base + "?" + urlencode({"mode": "stations"}))
    stations = station_response.get("stations")
    if not isinstance(stations, list) or not stations:
        raise RuntimeError("Widget API has no active stations.")

    station = next(
        (item for item in stations if isinstance(item, dict) and item.get("id") == "delanggu"),
        stations[0],
    )
    station_id = str(station.get("id") or "") if isinstance(station, dict) else ""
    if not station_id:
        raise RuntimeError("Selected station has no id.")

    results: dict[str, bool] = {}
    for event in ("next", "arrival", "departure"):
        payload = get_json(base + "?" + urlencode({"station": station_id, "event": event}))
        if not isinstance(payload.get("station"), dict) or payload["station"].get("id") != station_id:
            raise RuntimeError(f"{event}: response does not match the requested station.")
        available = payload.get("available") is True
        if available and (not isinstance(payload.get("train"), dict) or not isinstance(payload.get("event"), dict)):
            raise RuntimeError(f"{event}: API marks schedule available but train/event is missing.")
        results[event] = available

    print(f"Widget API OK: {len(stations)} active stations; all three event modes respond for {station_id}.")
    for event, available in results.items():
        print(f"  {event}: {'available' if available else 'no matching event (valid response)'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
