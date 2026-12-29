"""Build the standalone ReliefRank Earth console launcher from prepared local assets."""

import hashlib
import json
from pathlib import Path


def main():
    import PyInstaller.__main__

    root = Path(__file__).resolve().parent
    static = root / "server/static"
    manifest = json.loads((static / "earth-files.json").read_text("utf8"))
    for path, expected in manifest.items():
        if hashlib.sha256((static / path).read_bytes()).hexdigest() != expected:
            raise ValueError(f"Invalid local asset {path}. Re-run pnpm build.")
    work = root / "work/release"
    work.mkdir(exist_ok=True, parents=True)
    args = [
        "--noconfirm",
        "--onefile",
        "--name",
        "ReliefRank-Earth",
        "--distpath",
        str(work / "dist"),
        "--specpath",
        str(work / "spec"),
        "--workpath",
        str(work / "build"),
        "--add-data",
        str(static) + ";server/static",
        "--add-data",
        str(root / "packs") + ";packs",
        "--collect-submodules",
        "uvicorn",
    ]
    for exclude in [
        "uvicorn.workers",
        "IPython",
        "matplotlib",
        "pandas",
        "scipy",
        "numpy",
        "torch",
        "PIL",
        "pyarrow",
        "jupyter",
        "tkinter",
        "pytest",
        "playwright",
    ]:
        args.extend(["--exclude-module", exclude])
    if (root / "earth.ico").exists():
        args.extend(["--icon", str(root / "earth.ico")])
    PyInstaller.__main__.run(args + [str(root / "run.py")])


if __name__ == "__main__":
    main()
