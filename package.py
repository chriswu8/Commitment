"""Zips the files the extension needs, for uploading to a browser's extension store."""

import zipfile
from pathlib import Path

SOURCE = Path(__file__).parent / "extension"
TARGET = Path(__file__).parent / "dist" / "commitment.zip"
SUFFIXES = {".js", ".json", ".html", ".css", ".png"}

TARGET.parent.mkdir(exist_ok=True)
with zipfile.ZipFile(TARGET, "w", zipfile.ZIP_DEFLATED) as package:
    # Top-level files only, which leaves out the icon drafts and backups in subfolders.
    for path in sorted(SOURCE.iterdir()):
        if path.is_file() and path.suffix in SUFFIXES:
            package.write(path, path.name)
print(TARGET)
