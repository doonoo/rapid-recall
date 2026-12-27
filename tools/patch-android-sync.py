#!/usr/bin/env python3
"""Copy Rapid Recall's zero-dependency SAF SyncFilePlugin and MainActivity into the generated Android project."""
import os
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "tools", "android-java")


def patch_sync(java_dir: str) -> None:
    os.makedirs(java_dir, exist_ok=True)
    for name in ("SyncFilePlugin.java", "MainActivity.java"):
        shutil.copy2(os.path.join(SRC, name), os.path.join(java_dir, name))
        assert os.path.isfile(os.path.join(java_dir, name)), f"missing {name}"
    print(f"Installed SyncFilePlugin.java and MainActivity.java into {java_dir}")


if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        ROOT, "android", "app", "src", "main", "java", "io", "github", "doonoo", "rapidrecall"
    )
    patch_sync(target)
