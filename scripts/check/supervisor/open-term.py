#!/usr/bin/env python3
# 개발 supervisor(8022)에 터미널 카드 하나를 띄운다 — F3-Q1(손으로 써 볼 입구): 실행 버튼(F4)이 생기기 전에 터미널 카드를 직접 써 보는 길.
# 로그인 = apps/frontend-react/.env.development.local의 개발 계정. 장비 = 접속 중인 supervisor worker(기본 desk-dev).
# 사용: python3 scripts/check/supervisor/open-term.py [--cwd 폴더] [--cmd 실행파일] [--device 장비] [--board 탁자hash] [--port 8022]
#   --cmd 없음 = worker의 셸. 그 뒤 브라우저(http://127.0.0.1:8021)에서 그 탁자를 보면 터미널 카드가 있다
import argparse, http.cookiejar, json, os, sys, threading, time, urllib.error, urllib.request
from pathlib import Path

from websockets.sync.client import connect

ROOT = Path(__file__).resolve().parents[3]
UA = "open-term/1.0"
SHELL = "{WORKER_SHELL}"  # protocol.PlaceholderWorkerShell


def dev_login():
    env = {}
    for line in (ROOT / "apps/frontend-react/.env.development.local").read_text().splitlines():
        k, _, v = line.partition("=")
        env[k.strip()] = v.strip().strip('"')
    return env["VITE_DEV_LOGIN_ID"], env["VITE_DEV_LOGIN_PW"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cwd", default=str(Path.home()))
    ap.add_argument("--cmd", default=SHELL)
    ap.add_argument("--device", default="desk-dev")
    ap.add_argument("--board", default="")
    ap.add_argument("--port", type=int, default=8022)
    a = ap.parse_args()
    api = f"http://127.0.0.1:{a.port}/api"
    jar = http.cookiejar.CookieJar()
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))

    def call(method, path, body=None, tab=""):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(api + path, data=data, method=method, headers={"User-Agent": UA})
        if data is not None:
            req.add_header("Content-Type", "application/json")
        if tab:
            req.add_header("X-Tab-Id", tab)
        try:
            with op.open(req, timeout=30) as r:
                code, raw = r.status, r.read()
        except urllib.error.HTTPError as e:
            code, raw = e.code, e.read()
        try:
            return code, (json.loads(raw) if raw else None)
        except ValueError:
            return code, raw.decode(errors="replace")

    def must(what, res):
        s, b = res
        if not 200 <= s < 300:
            sys.exit(f"{what} 실패: {s} {b}")
        return b

    name, pw = dev_login()
    must("로그인", call("POST", "/users/session", {"identification": name, "password": pw}))
    # 그 장비를 가리키는 루트 폴더(없으면 만든다)
    roots = must("루트 목록", call("GET", "/nodes"))
    folder = next((n["id"] for n in roots if n.get("deviceKey") == a.device), None)
    if folder is None:
        folder = must("장비 폴더 만들기", call("POST", "/nodes", {"kind": "FOLDER", "name": a.device, "deviceKey": a.device}))["id"]
    insts = must("worker 목록", call("GET", f"/workers?nodeId={folder}"))
    if not insts:
        sys.exit(f"장비 {a.device}의 worker가 접속해 있지 않습니다")
    main_key, _, sub_key = insts[0]["instanceKey"].rpartition("#")

    # 실행 요청에는 탭 id가 필요하다(구독 소켓 하나 = 탭 하나)
    cookie = "; ".join(f"{c.name}={c.value}" for c in jar)
    ws = connect(f"ws://127.0.0.1:{a.port}/api/subscribe", additional_headers={"Cookie": cookie}, user_agent_header=UA, open_timeout=5, max_size=None)
    tab = {}

    def read():
        try:
            for msg in ws:
                f = json.loads(msg)
                if f.get("t") == "TAB:ID":
                    tab["id"] = f["d"]["tabId"]
        except Exception:
            pass

    threading.Thread(target=read, daemon=True).start()
    end = time.time() + 5
    while "id" not in tab and time.time() < end:
        time.sleep(0.05)
    if "id" not in tab:
        sys.exit("탭 id를 못 받음")

    body = {"folderId": folder, "cmd": a.cmd, "cwd": a.cwd}
    if a.board:
        body["place"] = {"hash": a.board}
    res = must("실행", call("POST", f"/workers/{urllib.parse.quote(main_key, safe='')}/{urllib.parse.quote(sub_key, safe='')}/exec", body, tab=tab["id"]))
    ws.close()
    p, c = res["process"], res["card"]
    print(json.dumps({"uid": p["uid"], "cardId": c["id"], "boardId": c["boardId"], "status": p["status"]}))


if __name__ == "__main__":
    import urllib.parse

    main()
