#!/usr/bin/env python3
"""Create a Lambda-ready zip while preserving paths relative to the cwd.

Usage: python3 scripts/zip.py OUTPUT.zip PATH [PATH ...]
"""

import os
import sys
import zipfile


def add_path(zf: zipfile.ZipFile, path: str) -> None:
    if os.path.islink(path):
        return

    if os.path.isfile(path):
        zf.write(path, arcname=path.replace(os.sep, "/"))
        return

    if not os.path.isdir(path):
        raise FileNotFoundError(path)

    for root, dirs, files in os.walk(path, followlinks=False):
        dirs[:] = sorted(d for d in dirs if not os.path.islink(os.path.join(root, d)))
        for name in sorted(files):
            full = os.path.join(root, name)
            if os.path.islink(full):
                continue
            zf.write(full, arcname=full.replace(os.sep, "/"))


def main() -> int:
    if len(sys.argv) < 3:
        print(__doc__.strip(), file=sys.stderr)
        return 2

    output = sys.argv[1]
    os.makedirs(os.path.dirname(os.path.abspath(output)), exist_ok=True)

    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for path in sys.argv[2:]:
            add_path(zf, path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
