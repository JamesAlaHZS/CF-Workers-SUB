"""Refresh the IP-only VMess source. Run with --apply to save."""

import base64, hashlib, html, json, re, sys, time, uuid
from pathlib import Path
import os
from urllib.parse import urlsplit
import requests

SITE = os.getenv("SUB_ADMIN_URL", "")
PREFIX = os.getenv("SUB_SOURCE_PREFIX", "")
STATE = Path(
    os.getenv("SUB_SYNC_STATE", str(Path(__file__).with_suffix(".hashes.json")))
)
BROWSER = {"User-Agent": "Mozilla/5.0", "Cache-Control": "no-cache"}
CLIENT = {"User-Agent": "v2rayN/7.25.6", "Cache-Control": "no-cache"}


def digest(line):
    return hashlib.sha256(line.encode()).hexdigest()


def merge(source, nodes, previous):
    keep = [line for line in source.splitlines() if digest(line) not in previous]
    existing = set(keep)
    added = [line for line in dict.fromkeys(nodes) if line not in existing]
    return "\n".join(keep + added), list(map(digest, added))


def decode(data):
    nodes = (
        base64.b64decode(b"".join(data.split()), validate=True).decode().splitlines()
    )
    if not nodes or len(nodes) > 500:
        raise ValueError()
    for line in nodes:
        if not line.startswith("vmess://"):
            raise ValueError()
        config = json.loads(base64.b64decode(line[8:], validate=True))
        uuid.UUID(config["id"])
        if not config["add"] or not 0 < int(config["port"]) < 65536:
            raise ValueError()
    return list(dict.fromkeys(nodes))


def fetch(url, headers, body=None):
    response = requests.request(
        "GET" if body is None else "POST",
        url,
        headers=headers,
        data=body,
        timeout=20,
        allow_redirects=False,
    )
    if response.status_code != 200:
        raise RuntimeError("HTTP " + str(response.status_code))
    return response.content


def read_sources():
    page = fetch(SITE, BROWSER).decode()
    return html.unescape(
        re.search(r'<textarea[^>]*id="content"[^>]*>(.*?)</textarea>', page, re.S)[1]
    )


def aggregate():
    return set(base64.b64decode(fetch(SITE, CLIENT)).decode().splitlines())


def main():
    site = urlsplit(SITE)
    upstream = urlsplit(PREFIX)
    if (
        site.scheme != "https"
        or not site.hostname
        or site.query
        or site.fragment
        or upstream.scheme != "https"
        or not upstream.hostname
        or not upstream.path
    ):
        raise RuntimeError("Configure SUB_ADMIN_URL and SUB_SOURCE_PREFIX using HTTPS")
    source = read_sources()
    (url,) = [
        line
        for line in source.splitlines()
        if line.startswith(PREFIX) and urlsplit(line).netloc == upstream.netloc
    ]
    nodes = decode(fetch(url, CLIENT))
    previous = json.loads(STATE.read_text()) if STATE.exists() else []
    updated, hashes = merge(source, nodes, previous)
    before = aggregate()
    print("Upstream:", len(nodes), "Already present:", len(before.intersection(nodes)))
    if "--apply" not in sys.argv:
        return
    if updated != source:
        if source != read_sources():
            raise RuntimeError("Concurrent edit")
        headers = {
            **BROWSER,
            "Origin": f"{site.scheme}://{site.netloc}",
            "Content-Type": "text/plain;charset=UTF-8",
        }
        if fetch(SITE, headers, updated.encode()).decode() != "保存成功":
            raise RuntimeError("Save failed")
        temp = STATE.with_suffix(".tmp")
        temp.write_text(json.dumps(hashes))
        temp.replace(STATE)
    for delay in (1, 5, 15, 45):
        time.sleep(delay)
        after = aggregate()
        if set(nodes) <= after and read_sources() == updated:
            print(
                "Verified total:",
                len(after),
                "VMess:",
                len(set(nodes) & after),
                "Other previous nodes retained:",
                len((before - set(nodes)) & after),
            )
            return
    raise RuntimeError("Verification pending")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(
            "Sync failed:",
            type(exc).__name__,
            str(exc) if type(exc) == RuntimeError else "",
        )
        sys.exit(1)
