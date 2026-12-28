"""Build a portable returns desk from this checkout and the pinned Signal Yard tree."""

from __future__ import annotations

import argparse
import hashlib
import io
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parent
ORIGIN = "https://github.com/SenSMon3/signal-yard.git"
NAME = "triage-returns"


def git(folder, *args):
    return subprocess.check_output(
        ["git", "--no-replace-objects", "-C", str(folder), *args], timeout=240
    )


def include_yard(root, checkout, revision):
    if git(checkout, "rev-parse", "--verify", revision + "^{commit}").decode().strip() != revision:
        raise SystemExit("The pinned Signal Yard commit was not found.")
    source = git(checkout, "archive", "--format=zip", revision, "signal_yard", "LICENSE.md", "NOTICE")
    with ZipFile(io.BytesIO(source)) as archive:
        for path in archive.namelist():
            if path in ("LICENSE.md", "NOTICE"):
                target = root / "licenses" / "signal-yard" / path
            elif path.startswith("signal_yard/") and path.endswith((".py", ".md")):
                target = root / "lib" / path
            else:
                continue
            if not target.resolve().is_relative_to(root.resolve()):
                raise SystemExit("Unexpected source path.")
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(archive.read(path))
    module = root / "lib" / "signal_yard"
    if not all((module / f).is_file() for f in ("aftercare.py", "handbook/returns.md", "_worker.py")):
        raise SystemExit("Incomplete Signal Yard checkout.")
    (root / "signal-yard.rev").write_text(revision + "\n", encoding="ascii", newline="\n")


def include_sandbox(root):
    # Install the optional platform separately. Never bundle a shop database,
    # user configuration or third-party node_modules from the build host.
    src = PROJECT / "sandbox" / "vendure"
    dst = root / "sandbox" / "vendure"
    dst.mkdir(parents=True)
    names = {"server.cjs", "audit.cjs", "order.cjs", "shop.cjs", "checkout.cjs", "returns.cjs",
             "storage.cjs", "test.cjs", "package.json", "package-lock.json", "README.md"}
    for name in sorted(names):
        path = src / name
        if not path.is_file() or path.is_symlink() or path.resolve().parent != src.resolve():
            raise SystemExit("Missing or unexpected sandbox file: " + name)
        shutil.copyfile(path, dst / name)


def package(root, checkout, revision, jar):
    with ZipFile(jar) as archive:
        for asset in sorted((PROJECT / "docs" / "returns").iterdir()):
            if asset.suffix not in {".html", ".js", ".css", ".svg"}:
                continue
            path = "BOOT-INF/classes/desk/returns/" + asset.name
            if path not in archive.namelist() or archive.read(path) != asset.read_bytes():
                raise SystemExit("Rebuild the JAR. Outdated or missing returns asset: " + asset.name)
        if "BOOT-INF/classes/dev/triage/returns/StoreWorkflow.class" not in archive.namelist():
            raise SystemExit("Rebuild the JAR from this checkout. Store support is missing.")
    include_yard(root, checkout, revision)
    shutil.copyfile(jar, root / "lib" / "triage-desk.jar")
    include_sandbox(root)
    for name in ("desk.py", "store.py", "merchant.py", "matching.py", "worker.py", "README.md", "README.zh-CN.md"):
        shutil.copyfile(HERE / name, root / name)
    legal = root / "licenses" / "triage-desk"
    legal.mkdir(parents=True)
    for name in ("LICENSE.md", "NOTICE"):
        shutil.copyfile(PROJECT / name, legal / name)
    with (root / "SHA256SUMS").open("w", encoding="utf-8", newline="\n") as sums:
        for file in sorted(root.rglob("*")):
            if file.is_file() and file.name != "SHA256SUMS":
                digest = hashlib.sha256(file.read_bytes()).hexdigest()
                print(digest, " " + file.relative_to(root).as_posix(), file=sums)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=PROJECT / "dist", help="destination directory")
    parser.add_argument("--yard", type=Path, help="use a local Git checkout containing the pinned revision")
    parser.add_argument("--jar", type=Path, help="use an existing JAR built from this checkout, e.g. in CI")
    args = parser.parse_args()
    revision = (HERE / "signal-yard.rev").read_text("ascii").strip()
    if not re.fullmatch(r"[0-9a-f]{40}", revision):
        raise SystemExit("Invalid Signal Yard pin.")
    out = args.out.resolve()
    out.mkdir(exist_ok=True, parents=True)
    if (out / NAME).exists() or (out / (NAME + ".zip")).exists():
        raise SystemExit("A build already exists. Choose a different --out directory.")
    jar = args.jar
    if not jar:
        mvn = shutil.which("mvn")
        if not mvn:
            raise SystemExit("Install Maven 3.9 and Java 21 first.")
        subprocess.run([mvn, "-B", "-ntp", "clean", "package"], check=True, cwd=PROJECT)
        jar = PROJECT / "target" / "triage-desk.jar"
    with tempfile.TemporaryDirectory(dir=out) as scratch:
        work = Path(scratch)
        checkout = args.yard
        if not checkout:
            checkout = work / "yard"
            checkout.mkdir()
            git(checkout, "init", "--quiet")
            git(checkout, "fetch", "--no-tags", "--depth=1", ORIGIN, revision)
        root = work / NAME
        package(root, checkout, revision, jar)
        zip_path = work / (NAME + ".zip")
        with ZipFile(zip_path, "w", ZIP_DEFLATED) as output:
            for file in sorted(root.rglob("*")):
                if file.is_file():
                    output.write(file, file.relative_to(work).as_posix())
        root.rename(out / NAME)
        zip_path.rename(out / zip_path.name)
    print("Package:", out / zip_path.name)


if __name__ == "__main__":
    main()
