"""Run a local Vendure store with test payments alongside the returns desk."""

from __future__ import annotations

import http.client
import json
import secrets
import shutil
import socket
import subprocess
import time
from contextlib import closing, contextmanager
from pathlib import Path

from merchant import OperatorError, require

HOST = "127.0.0.1"
ROOT = Path(__file__).resolve().parent / "sandbox" / "vendure"
DATABASES = ("shop.sqlite", "returns.sqlite", "admin.json")


def check_data(home: Path, *, first: bool):
    """Never seed a replacement platform alongside an existing returns ledger."""
    data = home / "vendure"
    require(not data.is_symlink() and data.resolve() == data, "Use a private Vendure directory.")
    if first and (not data.exists() or not any(data.iterdir())):
        return data
    for name in DATABASES:
        file = data / name
        require(file.is_file() and not file.is_symlink() and file.stat().st_size > 0,
                f"Missing or empty vendure/{name}. Restore the whole sandbox folder.")
    return data


def node_runtime(env):
    node = shutil.which("node", path=env.get("PATH"))
    require(node and (ROOT / "server.cjs").is_file(), "Use the extracted ZIP and Node.js 24.")
    version = subprocess.check_output([node, "--version"], env=env, text=True, timeout=8)
    major, minor, *_ = version.strip().lstrip("v").split(".")
    require((int(major), int(minor)) >= (22, 15), "The sandbox needs Node.js 22.15+ (tested on 24).")
    require((ROOT / "node_modules" / "@vendure" / "core" / "package.json").is_file(),
            "Install the sandbox dependencies first. Run npm --prefix sandbox/vendure ci --ignore-scripts.")
    return node


def offline(home: Path, env, item):
    data = check_data(home, first=False)
    env = dict(env, AFTERCARE_STORE_HOME=str(data))
    node = node_runtime(env)
    task = [str(ROOT / "order.cjs"), item] if item else [str(ROOT / "audit.cjs")]
    subprocess.run([node, *task], cwd=data, env=env, check=True, timeout=60)


def local_ports(exclude):
    with socket.socket() as one, socket.socket() as two:
        one.bind((HOST, 0))
        two.bind((HOST, 0))
        ports = one.getsockname()[1], two.getsockname()[1]
        require(exclude not in ports, "The desk port was reserved by the sandbox. Try once more.")
        return ports


def ready(port, token):
    try:
        with closing(http.client.HTTPConnection(HOST, port, timeout=1)) as conn:
            conn.request("GET", "/health", headers={"Authorization": "Bearer " + token})
            with conn.getresponse() as res:
                if res.status != 200:
                    return False
                status = json.loads(res.read(1024))
                return status.get("ready") is True and status.get("platform") == "vendure"
    except (OSError, ValueError, AttributeError, http.client.HTTPException):
        return False


@contextmanager
def sandbox(home, port, env, stopping):
    """Keep both internal ports and a per-launch capability out of browser traffic."""
    data = check_data(home, first=(home / "first-start").is_file() and not (home / "data/desk.mv.db").exists())
    node = node_runtime(env)
    api_port, graph_port = local_ports(port)
    token = secrets.token_urlsafe(36)
    env = dict(env, AFTERCARE_STORE_HOME=str(data), AFTERCARE_STORE_PORT=str(api_port),
               AFTERCARE_VENDURE_PORT=str(graph_port), AFTERCARE_STORE_TOKEN=token)
    data.mkdir(mode=0o700, exist_ok=True)
    print("Starting local Vendure with test payments...", flush=True)
    # EOF tells the sidecar to close the databases if the launcher disappears.
    proc = subprocess.Popen([node, str(ROOT / "server.cjs")], cwd=data, env=env, stdin=subprocess.PIPE)
    try:
        deadline = time.monotonic() + 100
        while True:
            if stopping():
                raise OperatorError("Sandbox startup stopped.")
            require(proc.poll() is None, "The local shop stopped. Check the sandbox data and dependencies.")
            require(time.monotonic() < deadline, "Vendure did not finish starting.")
            if ready(api_port, token):
                break
            time.sleep(0.25)
        check_data(home, first=False)
        yield proc, {"AFTERCARE_STORE_URL": f"http://{HOST}:{api_port}", "AFTERCARE_STORE_TOKEN": token}
    finally:
        proc.stdin.close()
        try:
            proc.wait(timeout=12)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=10)
