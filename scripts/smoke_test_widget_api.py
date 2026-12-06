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
            "User-Agent": "DepoKeretaOneApp-CI/0.5.9",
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

        timeline = payload.get("timeline")
        if not isinstance(timeline, list):
            raise RuntimeError(
                f"{event}: API has no timeline array. Deploy website/api/widget.js with timeline support (v0.4.2 or newer) "
                "before building the native app."
            )
        if len(timeline) > 32:
            raise RuntimeError(f"{event}: API timeline exceeds the 32-entry safety limit.")
        previous_display_at = None
        for index, item in enumerate(timeline):
            if not isinstance(item, dict) or not isinstance(item.get("displayAt"), str):
                raise RuntimeError(f"{event}: timeline entry {index} has no displayAt timestamp.")
            try:
                from datetime import datetime
                display_at = datetime.fromisoformat(item["displayAt"].replace("Z", "+00:00"))
            except ValueError as error:
                raise RuntimeError(f"{event}: timeline entry {index} has an invalid displayAt.") from error
            if previous_display_at is not None and display_at <= previous_display_at:
                raise RuntimeError(f"{event}: timeline displayAt values are not strictly increasing.")
            previous_display_at = display_at
            if item.get("available") is True and (
                not isinstance(item.get("train"), dict) or not isinstance(item.get("event"), dict)
            ):
                raise RuntimeError(f"{event}: available timeline entry {index} has no train/event.")
        if available and not timeline:
            raise RuntimeError(f"{event}: API marks schedule available but timeline is empty.")
        results[event] = available

    print(f"Widget API OK: {len(stations)} active stations; all three event modes respond for {station_id}.")
    for event, available in results.items():
        payload_label = "available" if available else "no matching event (valid response)"
        print(f"  {event}: {payload_label}; timeline validated")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
