#!/usr/bin/env python3
"""Inject the public Depo Kereta widget API URL into Android and iOS sources."""
from __future__ import annotations

import os
import sys
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]


def replace_one_line(path: Path, marker: str, replacement_builder) -> None:
    lines = path.read_text(encoding="utf-8").splitlines()
    matches = [i for i, line in enumerate(lines) if marker in line]
    if len(matches) != 1:
        raise RuntimeError(f"Expected exactly one '{marker}' setting in {path}; found {len(matches)}")
    index = matches[0]
    indent = lines[index][: len(lines[index]) - len(lines[index].lstrip())]
    lines[index] = replacement_builder(indent)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> int:
    api_base = (os.environ.get("DEPO_WIDGET_API_BASE") or (sys.argv[1] if len(sys.argv) > 1 else "")).strip().rstrip("/")
    parsed = urlparse(api_base)
    if parsed.scheme != "https" or not parsed.netloc or parsed.path.rstrip("/") != "/api/widget" or parsed.query or parsed.fragment:
        print("ERROR: DEPO_WIDGET_API_BASE must be an HTTPS URL ending exactly with /api/widget", file=sys.stderr)
        print("Example: https://your-real-domain.example/api/widget", file=sys.stderr)
        return 2

    website_base = f"{parsed.scheme}://{parsed.netloc}"
    ios_file = ROOT / "widget-apps/ios/WidgetExtension/DepoKeretaWidget.swift"
    android_file = ROOT / "widget-apps/android/app/build.gradle.kts"

    replace_one_line(
        ios_file,
        "static let baseURL =",
        lambda indent: f'{indent}static let baseURL = "{api_base}"',
    )
    replace_one_line(
        ios_file,
        ".widgetURL(URL(string:",
        lambda indent: f'{indent}.widgetURL(URL(string: "{website_base}/#\\(entry.stationId)"))',
    )
    replace_one_line(
        android_file,
        'buildConfigField("String", "WIDGET_API_BASE"',
        lambda indent: f'{indent}buildConfigField("String", "WIDGET_API_BASE", "\\"{api_base}\\"")',
    )

    print(f"Configured widget API: {api_base}")
    print(f"Configured website deep link: {website_base}/#<station-id>")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
