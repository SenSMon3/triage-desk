"""Run two independent browser sessions against a throwaway installation."""

import os
import subprocess
import sys
import tempfile
from pathlib import Path

from test_install import Installed

if __name__ == "__main__":
    bundle = Path(sys.argv[1]).resolve(strict=True)
    web = Path(__file__).resolve().parents[1] / "web"
    with tempfile.TemporaryDirectory(prefix="browser-returns-") as folder:
        app = Installed(bundle, Path(folder))
        app.cli("init")
        with app.start():
            env = dict(os.environ, RETURNS_TEST_PORT=str(app.port), RETURNS_TEST_KEY=app.cli("staff-code"))
            subprocess.run(["node", "live/returns.cjs"], cwd=web, env=env, check=True, timeout=150)
