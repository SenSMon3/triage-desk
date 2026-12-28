"""Load only the bundled Signal Yard checkout under the isolated interpreter."""

from pathlib import Path
import runpy
import sys

if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent / "lib"))
    runpy.run_module("signal_yard.aftercare", run_name="__main__")
