"""Start the local returns desk or process a shop's CSV exports. Python 3.11+."""

from __future__ import annotations

import argparse
import csv
import http.client
import json
import os
import re
import secrets
import shutil
import signal
import socket
import subprocess
import sys
import time
from contextlib import ExitStack, closing, contextmanager
from pathlib import Path

from merchant import OperatorError, Shop, import_orders, outstanding, private_file, reconcile, require

ROOT = Path(__file__).resolve().parent
LOOPBACK = "127.0.0.1"
MODEL = ("AFTERCARE_MODEL", "AFTERCARE_MODEL_URL", "AFTERCARE_MODEL_KEY")


def load_home(home: Path, create=False, *, sandbox=False):
    """Create a private state directory once. Never silently replace missing keys."""
    config = home / "credentials.json"
    mode = home / "sandbox-mode"
    if create and not config.exists():
        require(not home.exists() or not any(home.iterdir()),
                "The data folder is not empty and has no credentials.json. Restore it or choose a new folder.")
        home.mkdir(mode=0o700, parents=True, exist_ok=True)
        policy = ROOT / "lib" / "signal_yard" / "handbook" / "returns.md"
        require(policy.is_file(), "Missing policy template. Check the package.")
        with private_file(home / "returns.md") as stream:
            stream.write(policy.read_text("utf-8"))
        # Only a fresh store may let H2 create a database. An incomplete restore
        # must stop before a new, empty shop can replace the missing one.
        with private_file(home / "first-start") as stream:
            stream.write("new store\n")
        if sandbox:
            with private_file(mode) as stream:
                stream.write("vendure\n")
        with private_file(config) as stream:
            json.dump({key: secrets.token_urlsafe(36) for key in ("staff", "worker")}, stream)
            stream.flush()
            os.fsync(stream.fileno())
    require(config.is_file() and not config.is_symlink(), "Run 'python desk.py init' first.")
    if sandbox:
        require(mode.is_file() and not mode.is_symlink() and mode.read_text("utf-8") == "vendure\n",
                "Use a separate, empty folder for --sandbox. This one belongs to a regular desk.")
    else:
        require(not mode.exists() and not (home / "vendure").exists(),
                "This folder contains test orders. Use --sandbox or choose another folder.")
    if os.name == "posix":
        require(not config.stat().st_mode & 0o077, "Restrict credentials.json to its owner (chmod 600).")
    keys = json.loads(config.read_text("utf-8"))
    require(isinstance(keys, dict) and set(keys) == {"staff", "worker"}
            and all(isinstance(k, str) and re.fullmatch("[A-Za-z0-9_-]{32,240}", k) for k in keys.values())
            and keys["staff"] != keys["worker"], "Invalid credentials.json. Restore the original file.")
    return keys


def common_env():
    # The API gets no model key. The worker gets no staff key or inherited proxy.
    allowed = {
        "PATH", "WINDIR", "PATHEXT", "SYSTEMROOT", "LOCALAPPDATA", "APPDATA", "TMPDIR",
        "TEMP", "TMP", "LANG", "LC_ALL", "TZ", "JAVA_HOME", "USERPROFILE", "HOME",
        "SSL_CERT_FILE", "SSL_CERT_DIR", "LD_LIBRARY_PATH",
    }
    return {k: v for k, v in os.environ.items() if k.upper() in allowed}


def worker_env(home, port, keys, *, sandbox=False):
    env = common_env()
    env.update(AFTERCARE_DATA_DIR=str(home / "yard"), AFTERCARE_POLICY=str(home / "returns.md"),
               AFTERCARE_DESK_URL=f"http://{LOOPBACK}:{port}", AFTERCARE_WORKER_TOKEN=keys["worker"])
    if not sandbox:
        env.update({k: os.environ[k] for k in MODEL if os.environ.get(k)})
    require(env.get("AFTERCARE_MODEL_KEY") not in set(keys.values()), "Use separate model credentials.")
    return env


def ready(port, *, sandbox=False):
    try:
        with closing(http.client.HTTPConnection(LOOPBACK, port, timeout=1)) as conn:
            conn.request("GET", "/api/returns/health")
            with conn.getresponse() as res:
                data = json.loads(res.read(1024))
                return res.status == 200 and data.get("enabled") is True and data.get("store", False) is sandbox
    except (OSError, ValueError, AttributeError, http.client.HTTPException):
        return False


def stop_child(proc):
    try:
        if proc.stdin:
            proc.stdin.close()
        proc.wait(8)
        return
    except subprocess.TimeoutExpired:
        pass
    try:
        proc.terminate()
        proc.wait(4)
    except ProcessLookupError:
        pass
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait(5)


@contextmanager
def desk_lock(home):
    """Hold an OS lock across both children. A dead launcher leaves no stale OS lock."""
    with private_file(home / "service.lock", mode="a+") as handle:
        if not os.fstat(handle.fileno()).st_size:
            handle.write("1")
            handle.flush()
        handle.seek(0)
        try:
            if os.name == "nt":
                import msvcrt
                msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            yield False
        else:
            yield True


def request_stop(home):
    with desk_lock(home) as free:
        require(not free, "The launcher is not running for this folder.")
        (home / "stop.request").touch(mode=0o600, exist_ok=True)
    deadline = time.monotonic() + 55
    while time.monotonic() < deadline:
        with desk_lock(home) as free:
            if free:
                print("Stopped.")
                return
        time.sleep(0.2)
    raise OperatorError("Timed out waiting for shutdown. Check the launcher.")


def serve(home, port, keys, manual, *, sandbox=False):
    stop_file = home / "stop.request"
    stop_file.unlink(missing_ok=True)
    marker = home / "first-start"
    database = home / "data" / "desk.mv.db"
    new_shop = marker.is_file() and not database.exists()
    if not new_shop:
        require(database.is_file() and database.stat().st_size > 0,
                "Missing or empty data/desk.mv.db. Stop and restore the whole data folder from backup.")
    java = shutil.which("java")
    jar = ROOT / "lib" / "triage-desk.jar"
    require(java, "Java 21 was not found on PATH.")
    require(jar.is_file(), "Use the built package, not the deploy source directory.")
    api_env = common_env()
    api_env.update(AFTERCARE_STAFF_TOKEN=keys["staff"], AFTERCARE_WORKER_TOKEN=keys["worker"],
                   AFTERCARE_WATCH_LAUNCHER="1")
    worker = [sys.executable, "-I", "-S", "-B", "-X", "utf8", str(ROOT / "worker.py")]
    if not manual:
        agent_env = worker_env(home, port, keys, sandbox=sandbox)
        status = subprocess.run([*worker, "--check"], cwd=home, env=agent_env, timeout=20)
        require(status.returncode == 0, "Check the policy and model settings, or use 'serve --manual'.")
        agent_env["AFTERCARE_WATCH_LAUNCHER"] = "1"
    with socket.socket() as probe:
        try:
            probe.bind((LOOPBACK, port))
        except OSError:
            raise OperatorError("The port is in use. Check the running service or specify --port.") from None
    java_cmd = [java, "-jar", str(jar), f"--server.port={port}", "--server.address=" + LOOPBACK,
                "--spring.config.location=classpath:/application.properties",
                "--spring.main.banner-mode=off", "--logging.level.root=WARN"]
    if not new_shop:
        java_cmd.append("--spring.datasource.url=jdbc:h2:file:./data/desk;WRITE_DELAY=0;IFEXISTS=TRUE")
    stopping = False

    def shutdown(_signum, _frame):
        nonlocal stopping
        stopping = True

    signal.signal(signal.SIGTERM, shutdown)
    signal.signal(signal.SIGINT, shutdown)
    with ExitStack() as stack:
        shop = None
        if sandbox:
            import store
            shop, shop_env = stack.enter_context(
                store.sandbox(home, port, common_env(), lambda: stopping or stop_file.exists()))
            api_env.update(shop_env)
        api = subprocess.Popen(java_cmd, env=api_env, cwd=home, stdin=subprocess.PIPE)
        stack.callback(stop_child, api)
        deadline = time.monotonic() + 75
        while not stopping and not stop_file.exists():
            require(api.poll() is None, "Triage Desk stopped during startup. Check Java 21 and the data folder.")
            require(shop is None or shop.poll() is None, "Vendure stopped during startup.")
            require(time.monotonic() < deadline, "Timed out waiting for the returns service.")
            if ready(port, sandbox=sandbox):
                break
            time.sleep(0.2)
        if stopping or stop_file.exists():
            return
        require(database.is_file() and database.stat().st_size > 0, "No data/desk.mv.db after startup.")
        marker.unlink(missing_ok=True)
        agent = None
        restarts = 0
        retry_at = 0
        if not manual:
            agent = subprocess.Popen(worker, env=agent_env, cwd=home, stdin=subprocess.PIPE)
            stack.callback(stop_child, agent)
        print("Data folder:", home, flush=True)
        origin = f"http://{LOOPBACK}:{port}/returns/"
        if sandbox:
            print("Vendure sandbox. Test orders and payments only.", flush=True)
            print("Staff:", origin + "?view=shop&role=staff", "\nBuyer:", origin + "?view=shop&role=buyer", flush=True)
        else:
            print("Buyer:", origin, "\nStaff:", origin + "?role=staff", flush=True)
        print("Manual review only." if manual else "Signal Yard worker started.", flush=True)
        while not stopping and not stop_file.exists():
            require(api.poll() is None, "Triage Desk exited. Restart with the same data folder.")
            require(shop is None or shop.poll() is None,
                    "Vendure exited. Restart the sandbox and check pending refunds before continuing.")
            if agent is not None and agent.poll() is not None:
                if restarts >= 3:
                    print("Signal Yard stopped. Staff can take over pending cases. Restart after checking the worker.",
                          file=sys.stderr, flush=True)
                    agent = None
                elif not retry_at:
                    delay = (2, 8, 30)[restarts]
                    retry_at = time.monotonic() + delay
                    print(f"Signal Yard stopped. Retrying in {delay}s. The desk is still open.",
                          file=sys.stderr, flush=True)
                elif time.monotonic() >= retry_at:
                    restarts += 1
                    retry_at = 0
                    try:
                        agent = subprocess.Popen(worker, env=agent_env, cwd=home, stdin=subprocess.PIPE)
                        stack.callback(stop_child, agent)
                    except OSError:
                        print("Unable to restart Signal Yard. Staff can take over pending cases.",
                              file=sys.stderr, flush=True)
                        agent = None
            time.sleep(0.25)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--home", type=Path, help="private data folder, default ~/.triage-returns")
    parser.add_argument("--sandbox", action="store_true",
                        help="use a separate local Vendure test shop in ~/.triage-returns-sandbox")
    parser.add_argument("--port", type=int, default=8313, help="loopback port, default 8313")
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("init", help="create credentials and a 14-day policy template")
    boot = sub.add_parser("serve", help="start the API and worker, initializing an empty folder if needed")
    boot.add_argument("--manual", action="store_true", help="keep requests open for staff takeover without Signal Yard")
    sub.add_parser("staff-code", help="print the staff sign-in secret on a private terminal")
    sub.add_parser("stop", help="stop this folder's launcher and its services")
    sub.add_parser("audit", help="read the stopped Vendure store's orders and refund ledger (--sandbox only)")
    checkout = sub.add_parser("order", help="place another test order in a stopped sandbox")
    checkout.add_argument("item", choices=("tote", "cup", "pack"))
    sub.add_parser("health", help="check the local returns HTTP endpoint")
    incoming = sub.add_parser("import", help="register delivered orders, keeping the buyer codes private")
    incoming.add_argument("orders", type=Path)
    incoming.add_argument("--codes", required=True, type=Path, help="private access file, reuse for retries")
    pending = sub.add_parser("pending", help="export received returns awaiting reimbursement")
    pending.add_argument("csv", type=Path)
    matching = sub.add_parser("match", help="compare an external payment file against received returns")
    matching.add_argument("payments", type=Path)
    matching.add_argument("--ready", type=Path, required=True, help="receipts ready for review")
    matching.add_argument("--exceptions", type=Path, required=True, help="rows to investigate separately")
    paid = sub.add_parser("settle", help="check a completed payment export; this does not move money")
    paid.add_argument("csv", type=Path)
    paid.add_argument("--apply", action="store_true", help="record verified receipts against received returns")
    args = parser.parse_args()
    require(sys.version_info >= (3, 11), "Requires Python 3.11 or later.")
    require(1 <= args.port <= 65535, "Specify a port from 1 to 65535.")
    if args.cmd == "health":
        require(ready(args.port, sandbox=args.sandbox), "The requested desk is not responding.")
        print("Returns API ready.")
        return
    if args.sandbox:
        require(args.cmd in {"init", "serve", "staff-code", "stop", "audit", "order"},
                "The sandbox uses test orders from Vendure. Use a regular desk for CSV operations.")
    else:
        require(args.cmd not in {"audit", "order"}, "This command is for a stopped --sandbox shop.")
    default = "~/.triage-returns-sandbox" if args.sandbox else os.environ.get("AFTERCARE_HOME", "~/.triage-returns")
    home = (args.home or Path(default)).expanduser().resolve()
    require(not home.is_relative_to(ROOT), "Keep the data folder outside the installed package.")
    keys = load_home(home, create=args.cmd in {"init", "serve"}, sandbox=args.sandbox)
    if args.cmd == "staff-code":
        print(keys["staff"])
    elif args.cmd == "init":
        print("Data folder:", home)
    elif args.cmd in {"serve", "audit", "order"}:
        with desk_lock(home) as free:
            require(free, "Another launcher is already using this data folder.")
            if args.cmd != "serve":
                import store
                store.offline(home, common_env(), getattr(args, "item", None))
            else:
                serve(home, args.port, keys, args.manual, sandbox=args.sandbox)
    elif args.cmd == "stop":
        request_stop(home)
    else:
        api = Shop(args.port, keys["staff"])
        if args.cmd == "import":
            count = import_orders(api, args.orders, args.codes)
            print(f"Registered or confirmed {count} orders. Deliver only the matching code to each buyer.")
        elif args.cmd == "pending":
            print(f"Exported {outstanding(api, args.csv)} received returns.")
        elif args.cmd == "match":
            from matching import match
            count, exceptions = match(api, args.payments, args.ready, args.exceptions)
            print(f"{count} matched, {exceptions} exceptions. No changes written to the desk.")
        elif args.cmd == "settle":
            count, previous = reconcile(api, args.csv, args.apply)
            print(f"{count} {'recorded' if args.apply else 'ready (dry run)'}, {previous} previously recorded.")


if __name__ == "__main__":
    try:
        main()
    except OperatorError as exc:
        sys.exit(str(exc))
    except FileExistsError:
        sys.exit("The output file exists. Choose a new path.")
    except (csv.Error, UnicodeError, json.JSONDecodeError):
        sys.exit("Invalid CSV or configuration file. Check the format and UTF-8 encoding.")
    except (OSError, subprocess.SubprocessError):
        sys.exit("Check that the program, data and input files are accessible.")
