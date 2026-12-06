#!/usr/bin/env python3
"""Configure one HTTPS Vercel deployment URL across every native client API."""
from __future__ import annotations

import os
import sys
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]


def normalize_api_base(value: str) -> tuple[str, str]:
    api_base = (value or "").strip().rstrip("/")
    parsed = urlparse(api_base)
    if (
        parsed.scheme != "https"
        or not parsed.netloc
        or parsed.username
        or parsed.password
        or parsed.path.rstrip("/") != "/api/widget"
        or parsed.query
        or parsed.fragment
    ):
        raise ValueError("DEPO_WIDGET_API_BASE must be an HTTPS URL ending exactly with /api/widget")
    website_base = f"https://{parsed.netloc}"
    return api_base, website_base


def replace_one_line(path: Path, marker: str, replacement: str) -> None:
    lines = path.read_text(encoding="utf-8").splitlines()
    matches = [i for i, line in enumerate(lines) if marker in line]
    if len(matches) != 1:
        raise RuntimeError(f"Expected exactly one '{marker}' setting in {path}; found {len(matches)}")
    index = matches[0]
    indent = lines[index][: len(lines[index]) - len(lines[index].lstrip())]
    lines[index] = indent + replacement
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def configure(api_base_value: str, root: Path = ROOT) -> tuple[str, str]:
    api_base, website_base = normalize_api_base(api_base_value)
    targets = [
        (
            root / "widget-apps/ios/Shared/WidgetSharedStore.swift",
            "static let baseURL =",
            f'static let baseURL = "{api_base}"',
        ),
        (
            root / "widget-apps/ios/Shared/WidgetSharedStore.swift",
            "static let websiteURL =",
            f'static let websiteURL = "{website_base}"',
        ),
        (
            root / "widget-apps/ios/App/NativeManagementAPI.swift",
            "static let baseURL = URL(string:",
            f'static let baseURL = URL(string: "{website_base}/api")!',
        ),
        (
            root / "widget-apps/android/app/build.gradle.kts",
            'buildConfigField("String", "WIDGET_API_BASE"',
            f'buildConfigField("String", "WIDGET_API_BASE", "\\"{api_base}\\"")',
        ),
        (
            root / "widget-apps/android/app/src/main/java/id/depokereta/widget/NativeAdminApi.java",
            "private static final String API_BASE =",
            f'private static final String API_BASE = "{website_base}/api";',
        ),
    ]
    for path, marker, replacement in targets:
        if not path.is_file():
            raise FileNotFoundError(f"Required native config file is missing: {path}")
        replace_one_line(path, marker, replacement)
    return api_base, website_base


def verify(api_base_value: str, root: Path = ROOT) -> None:
    api_base, website_base = normalize_api_base(api_base_value)
    expected = {
        root / "widget-apps/ios/Shared/WidgetSharedStore.swift": [
            f'static let baseURL = "{api_base}"',
            f'static let websiteURL = "{website_base}"',
        ],
        root / "widget-apps/ios/App/NativeManagementAPI.swift": [
            f'static let baseURL = URL(string: "{website_base}/api")!',
        ],
        root / "widget-apps/android/app/build.gradle.kts": [
            f'buildConfigField("String", "WIDGET_API_BASE", "\\"{api_base}\\"")',
        ],
        root / "widget-apps/android/app/src/main/java/id/depokereta/widget/NativeAdminApi.java": [
            f'private static final String API_BASE = "{website_base}/api";',
        ],
    }
    for path, snippets in expected.items():
        content = path.read_text(encoding="utf-8")
        for snippet in snippets:
            if snippet not in content:
                raise RuntimeError(f"Native API host mismatch in {path.relative_to(root)}: expected {snippet}")


def main() -> int:
    raw = (os.environ.get("DEPO_WIDGET_API_BASE") or (sys.argv[1] if len(sys.argv) > 1 else "")).strip()
    check_only = "--check" in sys.argv[1:]
    try:
        if check_only:
            verify(raw)
            print(f"Native API configuration verified: {raw}")
        else:
            api_base, website_base = configure(raw)
            verify(api_base)
            print(f"Configured native widget API: {api_base}")
            print(f"Configured native management API: {website_base}/api")
            print(f"Configured website deep link: {website_base}/#<station-id>")
        return 0
    except (ValueError, RuntimeError, OSError) as error:
        print(f"ERROR: {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
