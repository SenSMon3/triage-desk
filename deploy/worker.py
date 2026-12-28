"""Load only the bundled Signal Yard checkout under the isolated interpreter."""

import os
from pathlib import Path
import runpy
import signal
import sys
from threading import Event, Thread


def watch_launcher(stop):
    # EOF also wakes a worker that is backing off after a service outage.
    try:
        while os.read(0, 1):
            pass
    finally:
        stop.set()


def supervised():
    from signal_yard.aftercare import configure, serve

    stop = Event()
    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, lambda *_: stop.set())
    Thread(target=watch_launcher, args=(stop,), name="launcher-watch", daemon=True).start()
    desk, agent = configure(os.environ)
    return serve(desk, agent, 1.0, stop, once=False)


if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent / "lib"))
    if os.environ.get("AFTERCARE_WATCH_LAUNCHER") == "1" and len(sys.argv) == 1:
        sys.exit(supervised())
    runpy.run_module("signal_yard.aftercare", run_name="__main__")
