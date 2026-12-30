#!/usr/bin/env python3
"""Idempotently add the rapidrecall://oauth intent-filter to AndroidManifest.xml."""
import sys
import xml.etree.ElementTree as ET

MARKER = 'android:scheme="rapidrecall"'
FILTER = """
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="rapidrecall" android:host="oauth" />
            </intent-filter>
"""


def patch_manifest(path: str) -> None:
    with open(path, encoding="utf-8") as fh:
        text = fh.read()
    if MARKER not in text:
        anchor = "        </activity>"
        idx = text.find(anchor)
        if idx == -1:
            raise RuntimeError("Could not find MainActivity closing </activity> tag in " + path)
        text = text[:idx] + FILTER + text[idx:]
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(text)
    ET.fromstring(text)
    assert MARKER in text, "rapidrecall scheme missing after patch"


if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else "android/app/src/main/AndroidManifest.xml"
    patch_manifest(target)
    print(f"Patched {target} with rapidrecall://oauth intent-filter")
