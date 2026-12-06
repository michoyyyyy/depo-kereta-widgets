#!/usr/bin/env python3
"""Unit tests for configuring the public API host across native app clients."""
from __future__ import annotations

import importlib.util
import shutil
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name("configure_widget_api.py")
SPEC = importlib.util.spec_from_file_location("configure_widget_api", SCRIPT)
assert SPEC and SPEC.loader
CONFIG = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(CONFIG)


class ConfigureWidgetApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory(prefix="depo-api-config-")
        self.root = Path(self.temp.name)
        for relative in (
            "widget-apps/ios/Shared/WidgetSharedStore.swift",
            "widget-apps/ios/App/NativeManagementAPI.swift",
            "widget-apps/android/app/build.gradle.kts",
            "widget-apps/android/app/src/main/java/id/depokereta/widget/NativeAdminApi.java",
        ):
            source = CONFIG.ROOT / relative
            target = self.root / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, target)

    def tearDown(self) -> None:
        self.temp.cleanup()

    def test_configures_one_host_for_widgets_and_management_apis(self) -> None:
        api = "https://staging.example.id/api/widget"
        CONFIG.configure(api, self.root)
        CONFIG.verify(api, self.root)
        shared = (self.root / "widget-apps/ios/Shared/WidgetSharedStore.swift").read_text()
        ios_admin = (self.root / "widget-apps/ios/App/NativeManagementAPI.swift").read_text()
        android_gradle = (self.root / "widget-apps/android/app/build.gradle.kts").read_text()
        android_admin = (self.root / "widget-apps/android/app/src/main/java/id/depokereta/widget/NativeAdminApi.java").read_text()
        self.assertIn('static let baseURL = "https://staging.example.id/api/widget"', shared)
        self.assertIn('static let websiteURL = "https://staging.example.id"', shared)
        self.assertIn('static let baseURL = URL(string: "https://staging.example.id/api")!', ios_admin)
        self.assertIn(r'\"https://staging.example.id/api/widget\"', android_gradle)
        self.assertIn('private static final String API_BASE = "https://staging.example.id/api";', android_admin)

    def test_rejects_non_https_or_wrong_api_path(self) -> None:
        for invalid in (
            "http://example.id/api/widget",
            "https://example.id/widget",
            "https://example.id/api/widget?x=1",
            "https://user:pass@example.id/api/widget",
        ):
            with self.subTest(invalid=invalid):
                with self.assertRaises(ValueError):
                    CONFIG.normalize_api_base(invalid)


if __name__ == "__main__":
    unittest.main(verbosity=2)
