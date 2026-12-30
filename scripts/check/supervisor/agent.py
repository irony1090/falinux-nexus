#!/usr/bin/env python3
# 에이전트 도구(터미널 간 통신, REF-agent-mcp.md) 확인 — 임시 DB·supervisor·worker를 직접 띄움(procs.py의 틀을 씀)
# 실행: python3 scripts/check/supervisor/agent.py   (PORT=5063 기본, ONLY=place·edge면 그 묶음만: 자리 도구·연결선)
import json, os, sys, threading, time, urllib.error, urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import procs as P

E = P.Env("agent", int(os.environ.get("PORT", "5063")), "nexus_agentchk_tmp", "agent-chk", [])
chk = P.chk
_id = 0
ONLY = {x for x in os.environ.get("ONLY", "").split(",") if x}


def rpc(token, method, params=None, timeout=70):
    global _id
    _id += 1
    req = urllib.request.Request(E.api + "/mcp", data=json.dumps({"jsonrpc": "2.0", "id": _id, "method": method, "params": params or {}}).encode(), method="POST")
    for k, v in {"Content-Type": "application/json", "Accept": "application/json, text/event-stream", "Host": "nexus.example"}.items():
        req.add_header(k, v)
    if token:
        req.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode(errors="replace")


def tool(token, _tool, **args):
    s, b = rpc(token, "tools/call", {"name": _tool, "arguments": args})
    if s != 200 or "result" not in b:
        return False, f"{s} {b}"
    r = b["result"]
    return not r.get("isError"), "\n".join(c.get("text", "") for c in r["content"])


def board(name):
    s, b = E.A.call("POST", "/boards", {"name": name})
    assert P.ok(s), b
    return b["hash"]


def term(name, h, x, body="exec bash --norc -i", parent=None):
    out = f"{E.work}/files/{name}.env"
    nid = P.mk_node(E.A, "SCRIPT", f"{name}.sh", parent=E.dev, content=f'#!/bin/bash\nprintf "%s\\n%s\\n" "$NEXUS_AGENT_TOKEN" "$NEXUS_MCP_URL" > {out}.t; mv {out}.t {out}\nexport PS1="{name}> "\n{body}\n')
    s, b = E.A.call("POST", "/processes/exec", {"nodeId": nid, "authKey": E.instkey, "type": "EXEC", "place": {"hash": h, "at": {"x": x, "y": 3000}, **({"parentId": parent} if parent else {})}}, tab=E.T0.tab_id)
    assert P.ok(s), b
    P.wait_until(lambda: Path(out).exists(), 10)
    tok, url = Path(out).read_text().split("\n")[:2]
    s, _ = E.A.call("POST", f"/processes/resize/{b['process']['uid']}", {"rows": 24, "cols": 80}, tab=E.T0.tab_id)
    return {"card": b["card"]["id"], "uid": b["process"]["uid"], "token": tok, "url": url, "res": b}


def type_in(t, text):
    import base64
    E.T0.ws.send(json.dumps({"k": 2, "t": "PROCESS:INPUT", "d": {"uid": t["uid"], "data": base64.b64encode(text.encode()).decode()}}).encode())


def access(t, v, c=None):
    return (c or E.A).call("PUT", f"/cards/{t['card']}/agent", {"access": v})


def read_tests(a, b, other):
    P.GROUP[0] = "read"
    chk("토큰·주소가 셸에 들어감", a["token"].startswith("nxt_") and a["url"].endswith("/api/mcp"), a["url"])
    chk("process 응답·DB에 토큰이 없음", a["token"] not in json.dumps(a["res"]) and E.sql("SELECT count(*) FROM processes WHERE env::text LIKE '%nxt_%'") == "0")
    chk("토큰 없음 401", rpc("", "tools/list")[0] == 401)
    chk("틀린 토큰 401", rpc(a["token"] + "x", "tools/list")[0] == 401)
    s, r = rpc(a["token"], "initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "t", "version": "1"}})
    chk("initialize(바깥 Host로도)", s == 200 and "instructions" in r.get("result", {}), r)
    good, out = tool(a["token"], "list_terminals")
    rows = {int(l.split(" | ")[0]): l for l in out.splitlines()[1:] if l}
    chk("목록 = 같은 탁자만, 노드 이름으로", good and set(rows) == {a["card"], b["card"]} and "bb.sh" in rows[b["card"]] and "나" in rows[a["card"]], out)
    m = E.T0.mark()
    type_in(b, "echo 한글-출력-$((40+2))\r")
    good, out = tool(a["token"], "wait_terminal", terminal=b["card"], text="한글-출력-42", timeout_seconds=10)
    chk("글자 기다리기", good and "글자가 나옴" in out, out)
    good, out = tool(a["token"], "read_terminal", terminal=b["card"])
    chk("화면 읽기(한글)", good and "한글-출력-42" in out and "\x1b" not in out, out)
    ev = [d for d in E.T0.since(m, "PROCESS:AGENT") if d["uid"] == b["uid"]]
    chk("읽기 신호", ev and all(d["state"] == "read" for d in ev), ev)
    t0 = time.time()
    good, out = tool(a["token"], "wait_terminal", terminal=b["card"], idle_seconds=1, timeout_seconds=10)
    chk("멈춤 기다리기", good and "멈춤" in out and time.time() - t0 < 4, out)
    good, out = tool(a["token"], "wait_terminal", terminal=b["card"], text="안-나올-글자", timeout_seconds=2)
    chk("시간 초과", good and "시간 초과" in out, out)
    good, out = tool(a["token"], "read_terminal", terminal=other["card"])
    chk("다른 탁자 거절", not good and "없거나" in out, out)
    s, r = E.A.call("GET", f"/cards/{b['card']}/agent/log")
    chk("기록", s == 200 and r["items"] and r["items"][0]["kind"] == "read" and r["items"][0]["fromCardId"] == a["card"], r)
    chk("남은 기록을 못 봄", P.reject(E.B.call("GET", f"/cards/{b['card']}/agent/log")[0]))
    chk("남은 값을 못 바꿈", P.reject(access(b, "write", E.B)[0]))
    chk("틀린 값 400", access(b, "all")[0] == 400)
    s, r = access(b, "block")
    chk("막기로 바꿈", s == 200 and r["agentAccess"] == "block", r)
    good, out = tool(a["token"], "read_terminal", terminal=b["card"])
    chk("막으면 거절", not good and "막아" in out, out)
    access(b, "read")
    res = []
    th = threading.Thread(target=lambda: res.append(tool(a["token"], "wait_terminal", terminal=b["card"], text="안-나올-글자", timeout_seconds=20)))
    t0 = time.time()
    th.start(); time.sleep(0.5); access(b, "block"); th.join(25)
    chk("기다리는 중에 막으면 곧 끝남", res and not res[0][0] and time.time() - t0 < 5, res)
    access(b, "read")
    type_in(b, "vi /etc/hostname\r"); time.sleep(1)
    good, out = tool(a["token"], "read_terminal", terminal=b["card"])
    chk("전체 화면 프로그램 읽기", good and "전체 화면" in out and "~" in out, out)
    type_in(b, "\x1b:q!\r"); time.sleep(0.5)


def typing(t, secs, stop):
    end = time.time() + secs
    while time.time() < end and not stop.is_set():
        type_in(t, "x"); time.sleep(0.4)


def write_tests(a, b):
    P.GROUP[0] = "write"
    files = f"{E.work}/files"
    good, out = tool(a["token"], "send_input", terminal=b["card"], text="echo 안-됨")
    chk("읽기만이면 입력 거절", not good and "읽기만" in out, out)
    good, out = tool(a["token"], "send_input", terminal=a["card"], text="echo 나")
    chk("자기 자신에게 입력 거절", not good and "자기" in out, out)
    access(b, "write")
    m = E.T0.mark()
    good, out = tool(a["token"], "send_input", terminal=b["card"], text="echo 쓰기-$((1+2))")
    good2, out2 = tool(a["token"], "wait_terminal", terminal=b["card"], text="쓰기-3", timeout_seconds=10)
    chk("입력 + Enter", good and good2 and "글자가 나옴" in out2, out + out2)
    ev = [d["state"] for d in E.T0.since(m, "PROCESS:AGENT") if d["uid"] == b["uid"]]
    s, r = E.A.call("GET", f"/cards/{b['card']}/agent/log")
    chk("입력 신호·기록", "write" in ev and any(i["kind"] == "write" and "쓰기" in i["text"] for i in r["items"]), [ev, r])
    tool(a["token"], "send_input", terminal=b["card"], text="echo 지울-글", enter=False, keys=["ctrl+u"])
    tool(a["token"], "send_input", terminal=b["card"], text="echo 키-$((2+3))")
    good, out = tool(a["token"], "wait_terminal", terminal=b["card"], text="키-5", timeout_seconds=10)
    chk("Enter 없이 + 키(ctrl+u)", good and "지울-글echo" not in out and "\n지울-글" not in out, out)
    good, out = tool(a["token"], "send_input", terminal=b["card"], keys=["f99"])
    chk("모르는 키 거절", not good and "모르는 키" in out, out)
    tool(a["token"], "send_input", terminal=b["card"], text="echo 줄1-$((1+1))\necho 줄2-$((2+2))")
    good, out = tool(a["token"], "wait_terminal", terminal=b["card"], text="줄2-4", timeout_seconds=10)
    chk("여러 줄(붙여넣기 묶음을 켠 셸)", good and "줄1-2" in out and "200~" not in out, out)
    tool(a["token"], "send_input", terminal=b["card"], text="cat")
    time.sleep(0.5)
    tool(a["token"], "send_input", terminal=b["card"], text="가-줄\n나-줄")
    good, out = tool(a["token"], "wait_terminal", terminal=b["card"], idle_seconds=1, timeout_seconds=10)
    chk("여러 줄(묶음을 끈 프로그램)", good and out.count("가-줄") >= 2 and out.count("나-줄") >= 2 and "200~" not in out, out)
    tool(a["token"], "send_input", terminal=b["card"], keys=["ctrl+c"])
    type_in(b, "x\x15")
    t0 = time.time()
    good, out = tool(a["token"], "send_input", terminal=b["card"], keys=["ctrl+u"])
    chk("사용자가 방금 쳤으면 미뤘다 보냄", good and 1.5 < time.time() - t0 < 5, f"{time.time() - t0:.1f}s {out}")
    stop = threading.Event()
    th = threading.Thread(target=typing, args=(b, 14, stop)); th.start()
    time.sleep(0.3); t0 = time.time()
    good, out = tool(a["token"], "send_input", terminal=b["card"], text="echo 끼어듦")
    stop.set(); th.join()
    chk("계속 치는 중이면 안 보냄", not good and ("입력하는 중" in out or "치다 만" in out) and time.time() - t0 < 13, f"{time.time() - t0:.1f}s {out}")
    time.sleep(2.5); t0 = time.time()
    good, out = tool(a["token"], "send_input", terminal=b["card"], text="echo 끼어듦")
    chk("치다 만 글이 남았으면 오래 조용해도 안 보냄", not good and "치다 만" in out and "끼어듦" not in tool(a["token"], "read_terminal", terminal=b["card"])[1], f"{time.time() - t0:.1f}s {out}")
    res = []
    th = threading.Thread(target=lambda: res.append(tool(a["token"], "send_input", terminal=b["card"], text="echo 이어-$((4+4))"))); th.start()
    time.sleep(1); type_in(b, "\x15"); th.join()
    good, out = tool(a["token"], "wait_terminal", terminal=b["card"], text="이어-8", timeout_seconds=5)
    chk("기다리는 동안 지우면 보냄", res[0][0] and "글자가 나옴" in out, [res, out])
    type_in(b, "read -n1 -s -p 고르기 k; clear\r"); time.sleep(0.5); type_in(b, "1"); time.sleep(2.5)
    good, out = tool(a["token"], "send_input", terminal=b["card"], text="echo 키답-$((5+4))")
    chk("키 하나로 답한 것은 치다 만 글이 아님", good and "글자가 나옴" in tool(a["token"], "wait_terminal", terminal=b["card"], text="키답-9", timeout_seconds=5)[1], out)
    good, out = tool(a["token"], "send_input", terminal=b["card"], text="echo 맡김\necho 둘", ask_report=True)
    # b는 이 시험에서 토큰으로 부른 적이 없음 = 셸
    chk("AI가 붙은 적 없는 터미널에는 ask_report 거절", not good and "연결된 AI가 없어" in out and "맡김" not in tool(a["token"], "read_terminal", terminal=b["card"])[1], out)

    P.GROUP[0] = "open"
    good, out = tool(a["token"], "open_terminal", folder=files, name="일꾼")
    num = int(out.split("터미널 ")[1].split("을")[0]) if good else 0
    opener = E.sql(f"SELECT agent_opener FROM cards WHERE id = {num}") if num else ""
    size = E.sql(f"SELECT p.cols || 'x' || p.rows FROM processes p JOIN cards c ON c.process_uid = p.uid WHERE c.id = {num}") if num else ""
    chk("터미널 열기(연 쪽 저장, 처음 크기 = 부른 터미널)", good and opener == a["uid"] and size == "80x24", [out, opener, size])
    good, out = tool(a["token"], "list_terminals")
    row = next((l for l in out.splitlines() if l.startswith(f"{num} |")), "")
    chk("목록에 이름·AI가 엶·읽기+쓰기", "일꾼" in row and "AI가 엶" in row and "읽기+쓰기" in row and files in row, out)
    tool(a["token"], "send_input", terminal=num, text=f'printf "%s" "$NEXUS_AGENT_TOKEN" > {files}/kid.tok; echo 주소-${{NEXUS_MCP_URL##*/}}; pwd')
    good, out = tool(a["token"], "wait_terminal", terminal=num, text="주소-mcp", timeout_seconds=10)
    kid = Path(f"{files}/kid.tok").read_text() if Path(f"{files}/kid.tok").exists() else ""
    chk("연 터미널에 바로 입력 + 토큰·주소", good and files in out and kid.startswith("nxt_") and kid != a["token"], out)
    good, out = tool(kid, "open_terminal", folder=files)
    chk("AI가 연 터미널은 다시 못 엶", not good and "AI가 연" in out, out)
    good, out = tool(a["token"], "open_terminal", folder=files + "/없는-폴더")
    chk("없는 폴더 거절", not good, out)
    P.GROUP[0] = "report"
    m = E.T0.mark()
    res = []
    th = threading.Thread(target=lambda: res.append(tool(a["token"], "wait_terminal", terminal=num, text="안-나올-글자", timeout_seconds=20)))
    th.start(); time.sleep(0.5); t0 = time.time()
    good, out = tool(kid, "report", status="question", text="어느 쪽으로 할까요?")
    th.join(25)
    chk("질문 보고가 기다리던 쪽을 깨움", good and res and "보고가 옴" in res[0][1] and "어느 쪽으로" in res[0][1] and time.time() - t0 < 3, [out, res])
    kid_uid = E.sql(f"SELECT process_uid FROM cards WHERE id = {num}")
    states = lambda: [d["state"] for d in E.T0.since(m, "PROCESS:AGENT") if d["uid"] == kid_uid]
    s, r = E.A.call("GET", f"/cards/{num}/agent/log")
    chk("질문 신호·기록·목록", "ask" in states() and any(i["kind"] == "report" for i in r["items"]) and "질문하고" in tool(a["token"], "list_terminals")[1], [states(), r])
    tool(a["token"], "send_input", terminal=num, text="echo 왼쪽")
    chk("답이 들어가면 질문이 꺼짐", "" in states() and "질문하고" not in tool(a["token"], "list_terminals")[1], states())
    tool(kid, "report", status="done", text="다 했습니다")
    good, out = tool(a["token"], "wait_terminal", terminal=num, timeout_seconds=5)
    good2, out2 = tool(a["token"], "wait_terminal", terminal=num, idle_seconds=1, timeout_seconds=5)
    chk("먼저 온 보고도 받고, 한 번만 받음", "다 했습니다" in out and "보고가 옴" not in out2 and "멈춤" in out2, [out, out2])
    chk("틀린 보고 거절", not tool(kid, "report", status="ok", text="x")[0] and not tool(kid, "report", status="done", text=" ")[0])
    tool(a["token"], "send_input", terminal=num, text="cat"); time.sleep(0.3)
    tool(a["token"], "send_input", terminal=num, text="맡길-일", ask_report=True)
    good, out = tool(a["token"], "wait_terminal", terminal=num, idle_seconds=1, timeout_seconds=5)
    chk("보고 안내가 붙음", "맡길-일" in out and "report" in out, out)
    tool(a["token"], "send_input", terminal=num, keys=["ctrl+c"])

    P.GROUP[0] = "open"
    more = [tool(a["token"], "open_terminal", folder=files) for _ in range(4)]
    good, out = tool(a["token"], "open_terminal", folder=files)
    chk("한도 5개", all(g for g, _ in more) and not good and "5개" in out, [more, out])
    good, out = tool(a["token"], "close_terminal", terminal=b["card"])
    chk("사용자의 터미널은 못 닫음", not good and "연 터미널만" in out, out)
    good, out = tool(kid, "close_terminal", terminal=num)
    chk("자기 자신은 못 닫음", not good, out)
    good, out = tool(a["token"], "close_terminal", terminal=num)
    gone = lambda: f"\n{num} |" not in tool(a["token"], "list_terminals")[1]
    if good and not P.wait_until(gone, 4, 0.5):
        good, out = tool(a["token"], "close_terminal", terminal=num, force=True)
    chk("연 터미널 닫기", good and P.wait_until(gone, 8, 0.5), out)
    good, out = tool(a["token"], "open_terminal", folder=files)
    chk("닫으면 다시 열 수 있음", good, out)
    access(b, "block")
    good, out = tool(a["token"], "send_input", terminal=b["card"], text="echo 막힘")
    chk("막으면 입력 거절", not good and "막아" in out, out)
    access(b, "read")


# ===== 자리 도구(view_desk·place_terminal·open_terminal 자리, REF-agent-mcp.md "자리 도구") =====
def R(c):
    return (c["x"], c["y"], c["w"], c["h"])


def over(a, b):
    return a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]


def inside(a, b):
    return b[0] <= a[0] and b[1] <= a[1] and a[0] + a[2] <= b[0] + b[2] and a[1] + a[3] <= b[1] + b[3]


def card_of(i):
    s, b = E.A.call("GET", f"/cards/{i}")
    assert P.ok(s), (i, s, b)
    return b


def rect(i):
    return R(card_of(i))


def cards_of(h):
    s, b = E.A.call("GET", f"/boards/{h}")
    assert P.ok(s), b
    return b["cards"]


def move(i, **body):
    s, b = E.A.call("PATCH", f"/cards/{i}", body, tab=E.T0.tab_id)
    assert P.ok(s), (i, body, s, b)
    return b


def park_root(h):  # 모아 보기 카드를 시험 자리 밖으로
    for c in cards_of(h):
        if c["kind"] == "root":
            move(c["id"], x=-30000, y=-30000)


def desk_rows(out, head):  # view_desk의 한 절 -> 칸 나눈 줄들
    body = out.split(head, 1)[1].split("\n\n[", 1)[0]
    return [l.split(" | ") for l in body.splitlines()[1:] if l]


def screens(token):
    good, out = tool(token, "view_desk")
    assert good, out
    return [r for r in desk_rows(out, "[사용자가 보는 화면]") if r[0] != "없음"]


def camera(t, h, x, y, w, hh, zoom=1.0, idle=0, vw=1600, vh=1000):
    t.ws.send(json.dumps({"k": 2, "t": "TAB:CAMERA", "d": {"hash": h, "x": x, "y": y, "w": w, "h": hh, "zoom": zoom, "vw": vw, "vh": vh, "idle": idle}}))
    time.sleep(0.3)


def new_tab(c, h=None):
    t = P.Tab(c)
    E.tabs.append(t)
    if h:
        t.view(h)
    return t


def mk_zone(h, x, y, w, hh, name="z"):
    s, b = E.A.call("POST", f"/boards/{h}/zones", {"name": name, "x": x, "y": y, "w": w, "h": hh})
    assert P.ok(s), b
    return b


def place_tests():
    P.GROUP[0] = "place"
    # 전체 실행이면 앞에서 supervisor를 다시 켰음 -> 실행 탭·worker를 다시 잡는다
    E.T0.close(); E.T0 = new_tab(E.A)
    assert P.wait_until(E.fetch_inst, 20), "worker가 다시 안 붙음"
    time.sleep(0.7)
    h, h2 = board("place"), board("place-other")
    park_root(h); park_root(h2)
    a, b, o = term("pa", h, 0), term("pb", h, 2000), term("po", h2, 0)
    A, B, C = a["token"], a["card"], b["card"]  # A = 부르는 토큰, B = 자기 카드, C = 대상 카드
    place = lambda _token=A, **kw: tool(_token, "place_terminal", **kw)
    base = lambda: (move(B, x=0, y=0, w=720, h=450), move(C, x=3000, y=0, w=720, h=450))
    base()

    # 1. 도구 목록·스키마
    s, r = rpc(A, "tools/list")
    tools = {t["name"]: t for t in r["result"]["tools"]} if s == 200 else {}
    chk("tools/list에 place_terminal·view_desk", {"place_terminal", "view_desk"} <= set(tools), list(tools))
    keys = {"beside", "side", "in_view", "x", "y", "width", "height"}
    props = {n: set(tools.get(n, {}).get("inputSchema", {}).get("properties", {})) for n in ("place_terminal", "open_terminal")}
    chk("자리 인자가 place_terminal·open_terminal 스키마에 펼쳐짐", all(keys <= v for v in props.values()) and "terminal" in props["place_terminal"] and {"folder", "name"} <= props["open_terminal"], props)
    req = tools.get("open_terminal", {}).get("inputSchema", {}).get("required", [])
    chk("open_terminal의 자리 인자는 필수가 아님", not (keys & set(req)), req)
    good, out = tool(A, "list_terminals")
    row = next((l for l in out.splitlines() if l.startswith(f"{C} |")), "")
    chk("list_terminals에 자리 칸", "자리(x, y 너비x높이)" in out.splitlines()[0] and row.split(" | ")[5] == "3000, 0 720x450", out)

    # 2. 권한
    before = rect(C)
    good, out = place(terminal=C, x=4000, y=100)
    chk("읽기만이면 거절 + 자리 그대로", not good and "읽기만" in out and rect(C) == before, [out, rect(C)])
    access(b, "block")
    good, out = place(terminal=C, x=4000, y=100)
    chk("막기면 거절 + 자리 그대로", not good and "막아" in out and rect(C) == before, [out, rect(C)])
    access(b, "write")
    good, out = place(terminal=C, x=4000, y=100)
    chk("읽기+쓰기면 옮김", good and rect(C) == (4000, 100, 720, 450), [out, rect(C)])
    mine = rect(B)
    good, out = place(terminal=B, x=4000, y=1000)
    chk("자기 자신은 거절 + 자리 그대로", not good and "자기" in out and rect(B) == mine, [out, rect(B)])
    access(o, "write")
    there = rect(o["card"])
    good, out = place(terminal=o["card"], x=4000, y=1000)
    chk("다른 탁자의 터미널은 거절 + 자리 그대로", not good and "없거나" in out and rect(o["card"]) == there, [out, rect(o["card"])])
    good, out = place(terminal=999999999, x=1, y=1)
    chk("없는 번호 거절", not good and "없거나" in out, out)

    # 3. 좌표·크기
    base()
    rev = card_of(C)["rev"]
    good, out = place(terminal=C, x=-1234, y=5678, width=900, height=600)
    chk("좌표·크기가 그대로 저장", good and rect(C) == (-1234, 5678, 900, 600) and "-1234, 5678 900x600" in out and card_of(C)["rev"] > rev, [out, rect(C)])
    good, out = place(terminal=C, width=10, height=10)
    chk("최소 320x200으로 맞춤", good and rect(C) == (-1234, 5678, 320, 200), [out, rect(C)])
    good, out = place(terminal=C, width=99999, height=99999)
    chk("최대 4000으로 맞춤", good and rect(C) == (-1234, 5678, 4000, 4000), [out, rect(C)])
    place(terminal=C, width=800, height=500)
    good, out = place(terminal=C, width=1000)
    chk("너비만 바꾸면 자리·높이 그대로", good and rect(C) == (-1234, 5678, 1000, 500), [out, rect(C)])
    good, out = place(terminal=C, height=300)
    chk("높이만 바꾸면 자리·너비 그대로", good and rect(C) == (-1234, 5678, 1000, 300), [out, rect(C)])
    rev = card_of(C)["rev"]
    good, out = place(terminal=C, x=-1234, y=5678)
    chk("이미 그 자리면 바꾸지 않음(rev 그대로)", good and "이미 그 자리" in out and card_of(C)["rev"] == rev, [out, card_of(C)["rev"], rev])
    before = rect(C)
    far = [place(terminal=C, x=1000001, y=0), place(terminal=C, x=0, y=-1000001), place(terminal=C, x=2**62, y=0)]
    chk("범위 밖 좌표 거절 + 자리 그대로", not any(g for g, _ in far) and "범위" in far[0][1] and "범위" in far[1][1] and rect(C) == before, [far, rect(C)])
    good, out = place(terminal=C, x=1000000, y=-1000000)
    chk("범위 끝 좌표는 됨", good and rect(C)[:2] == (1000000, -1000000), [out, rect(C)])
    base()
    before = rect(C)
    bad = {
        "x·y와 beside": dict(x=1, y=1, beside=B),
        "x·y와 in_view": dict(x=1, y=1, in_view=True),
        "beside와 in_view": dict(beside=B, in_view=True),
        "side와 x·y": dict(side="left", x=1, y=1),
        "x만": dict(x=1),
        "y만": dict(y=1),
        "모르는 side": dict(beside=B, side="up"),
        "인자 없음": dict(),
        "in_view=false만": dict(in_view=False),
        "width 0": dict(width=0),
        "height 음수": dict(height=-5),
        "자기 옆": dict(beside=C),
        "없는 beside": dict(beside=999999999),
        "다른 탁자 beside": dict(beside=o["card"]),
    }
    for name, args in bad.items():
        good, out = place(terminal=C, **args)
        chk(f"틀린 인자 거절: {name}", not good and "서버 오류" not in out and rect(C) == before, [out, rect(C)])
    good, out = place(terminal=C, x=1.5, y=1)
    chk("정수가 아닌 좌표 거절", not good and rect(C) == before, [out, rect(C)])

    # 4. beside 네 방향
    W, H = 720, 450
    move(B, x=0, y=0, w=W, h=H)
    want = {"right": (W + 32, 0), "below": (0, H + 32), "left": (-32 - W, 0), "above": (0, -32 - H)}
    for side, pos in want.items():
        move(C, x=3000, y=3000, w=W, h=H)
        good, out = place(terminal=C, beside=B, side=side)
        chk(f"beside {side}", good and rect(C) == (*pos, W, H) and not over(rect(C), rect(B)), [out, rect(C)])
    move(C, x=3000, y=3000)
    good, out = place(terminal=C, beside=B)
    chk("side를 안 주면 오른쪽", good and rect(C)[:2] == want["right"], [out, rect(C)])
    move(C, x=3000, y=3000)
    good, out = place(terminal=C, side="below")
    chk("side만 주면 부른 터미널 옆", good and rect(C)[:2] == want["below"], [out, rect(C)])
    move(C, x=3000, y=3000)
    good, out = place(terminal=C, beside=B, side="left", width=500, height=300)
    chk("beside + 크기", good and rect(C) == (-32 - 500, 0, 500, 300), [out, rect(C)])
    # 사이에 카드가 있으면 지나감: 오른쪽에 둘(빈틈이 카드보다 좁음)
    d, e = term("pd", h, 6000), term("pe", h, 9000)
    D, Ec = d["card"], e["card"]
    move(D, x=W + 32, y=0, w=W, h=H); move(Ec, x=(W + 32) * 2 + 100, y=200, w=W, h=H)
    move(C, x=3000, y=3000, w=W, h=H)
    good, out = place(terminal=C, beside=B, side="right")
    end = rect(Ec)[0] + W + 32
    chk("사이 카드 둘을 지나 그 방향에", good and rect(C) == (end, 0, W, H) and not any(over(rect(C), R(c)) for c in cards_of(h) if c["id"] != C), [out, rect(C), end])
    move(D, x=0, y=-H - 32); move(Ec, x=200, y=-(H + 32) * 2 - 50)
    move(C, x=3000, y=3000)
    good, out = place(terminal=C, beside=B, side="above")
    chk("위쪽도 카드를 지나감", good and rect(C) == (0, rect(Ec)[1] - 32 - H, W, H), [out, rect(C), rect(Ec)])
    move(D, x=8000, y=8000); move(Ec, x=12000, y=8000)
    s, f = E.A.call("POST", f"/boards/{h}/cards", {"kind": "folder", "at": {"x": -5000, "y": 4000}, "nodeId": E.dev})
    assert P.ok(s), f
    F = f["id"]
    move(F, x=-5000, y=4000, w=480, h=420)
    good, out = place(terminal=C, beside=F, side="right")
    chk("폴더 카드 옆도 됨", good and rect(C) == (-5000 + 480 + 32, 4000, W, H), [out, rect(C), rect(F)])

    # 5. 구역
    base()
    move(D, x=8000, y=8000); move(Ec, x=12000, y=8000)
    z = mk_zone(h, 5000, -100, 2000, 1400)
    zr = (5000, -100, 2000, 1400)
    before = rect(C)
    good, out = place(terminal=C, x=5100, y=0)
    chk("구역 밖 -> 안 좌표 거절 + 자리 그대로", not good and "구역" in out and rect(C) == before and card_of(C)["zoneId"] is None, [out, rect(C)])
    good, out = place(terminal=C, x=5000 - 300, y=0)  # 넓이의 58%가 구역 위
    chk("구역에 절반 넘게 걸치는 자리도 거절", not good and "구역" in out and rect(C) == before, [out, rect(C)])
    good, out = place(terminal=C, x=5000 - 500, y=0)  # 31%
    chk("절반 안 되게 걸치는 자리는 됨(구역 없음)", good and card_of(C)["zoneId"] is None and rect(C)[:2] == (4500, 0), [out, rect(C)])
    base()
    move(B, x=4200, y=0)  # B의 오른쪽 = 4952 -> 구역에 걸림
    good, out = place(terminal=C, beside=B, side="right")
    chk("beside는 구역을 피해 지나감", good and rect(C) == (5000 + 2000 + 32, 0, W, H) and card_of(C)["zoneId"] is None, [out, rect(C)])
    move(D, x=5050, y=0)  # 사람이 구역 안에 놓음
    access(d, "write")
    chk("(준비) D가 구역 안", card_of(D)["zoneId"] == z["id"], card_of(D))
    before = rect(D)
    good, out = place(terminal=D, x=9000, y=0)
    chk("구역 안 -> 밖 거절 + 자리 그대로", not good and "구역" in out and rect(D) == before and card_of(D)["zoneId"] == z["id"], [out, rect(D)])
    good, out = place(terminal=D, x=5900, y=600)
    chk("같은 구역 안에서 옮기기", good and rect(D)[:2] == (5900, 600) and card_of(D)["zoneId"] == z["id"], [out, rect(D)])
    move(Ec, x=5050, y=0, w=700, h=420)
    good, out = place(terminal=D, beside=Ec, side="right")
    chk("구역 안 카드의 beside(같은 구역 안)", good and rect(D) == (5050 + 700 + 32, 0, W, H) and card_of(D)["zoneId"] == z["id"], [out, rect(D)])
    before = rect(D)
    good, out = place(terminal=D, beside=B, side="left")
    chk("구역 안 카드를 구역 밖 빈자리(beside)로는 거절", not good and "구역" in out and rect(D) == before, [out, rect(D)])
    move(Ec, x=12000, y=8000, w=720, h=450)

    # 6. 구역 칸에 맞춘 카드
    move(D, x=5500, y=300, w=640, h=380)
    s, snapped = E.A.call("PATCH", f"/cards/{D}", {"snap": {"zoneId": z["id"], "slot": "l"}}, tab=E.T0.tab_id)
    pre = (640, 380)
    chk("(준비) D를 칸에 맞춤", P.ok(s) and snapped.get("snap") and rect(D)[2:] != pre, [s, snapped])
    good, out = place(terminal=D, x=5900, y=700)
    got = card_of(D)
    chk("맞춘 카드를 좌표로 옮기면 풀리고 맞추기 전 크기", good and R(got) == (5900, 700, *pre) and not got.get("snap"), [out, got])
    E.A.call("PATCH", f"/cards/{D}", {"snap": {"zoneId": z["id"], "slot": "l"}}, tab=E.T0.tab_id)
    at = rect(D)
    good, out = place(terminal=D, width=700)
    got = card_of(D)
    chk("맞춘 카드에 너비만: 맞춤이 풀리고 자리·높이는 지금 그대로(PF2)", good and not got.get("snap") and R(got) == (at[0], at[1], 700, at[3]) and got["zoneId"] == z["id"], [out, got, at])
    E.A.call("PATCH", f"/cards/{D}", {"snap": {"zoneId": z["id"], "slot": "l"}}, tab=E.T0.tab_id)
    at = rect(D)
    good, out = place(terminal=D, height=260)
    got = card_of(D)
    chk("맞춘 카드에 높이만: 너비는 지금 그대로(PF2)", good and not got.get("snap") and R(got) == (at[0], at[1], at[2], 260), [out, got, at])
    E.A.call("PATCH", f"/cards/{D}", {"snap": {"zoneId": z["id"], "slot": "l"}}, tab=E.T0.tab_id)
    snapped_h = rect(D)[3]
    back = card_of(D)["snap"]
    good, out = place(terminal=D, x=5900, y=700, width=700)
    got = card_of(D)
    pre_h = 260  # 방금 맞추기 직전 높이
    chk("맞춘 카드에 자리 + 너비만: 안 준 높이는 맞추기 전 크기", good and not got.get("snap") and R(got) == (5900, 700, 700, pre_h) and snapped_h != pre_h, [out, got, back, snapped_h])
    move(D, x=8000, y=8000)
    s, _ = E.A.call("DELETE", f"/zones/{z['id']}")
    assert P.ok(s), s

    # 7. 겹치게 놓기
    base()
    move(D, x=8000, y=0); move(Ec, x=8100, y=100)
    move(D, front=True)
    good, out = place(terminal=C, x=8050, y=50)
    zs = {c["id"]: c["z"] for c in cards_of(h)}
    tail = out.split("겹친 카드:")[1].strip(" .").split() if "겹친 카드:" in out else []
    chk("겹치면 결과에 겹친 카드 번호", good and set(map(int, tail)) == {D, Ec}, [out, D, Ec])
    chk("겹치면 맨 앞(z)", zs[C] == max(zs.values()) and list(zs.values()).count(zs[C]) == 1, zs)
    move(D, front=True)
    zc = card_of(C)["z"]
    good, out = place(terminal=C, x=20000, y=20000)
    chk("안 겹치면 z 그대로·겹침 말 없음", good and "겹친" not in out and card_of(C)["z"] == zc < card_of(D)["z"], [out, zc, card_of(C)["z"], card_of(D)["z"]])

    # 8. in_view
    base()
    move(D, x=8000, y=8000); move(Ec, x=12000, y=8000)
    before = rect(C)
    good, out = place(terminal=C, in_view=True)
    chk("보는 탭이 없으면 in_view 거절", not good and "화면이 없습니다" in out and rect(C) == before and not screens(A), [out, rect(C)])
    t1 = new_tab(E.A, h)
    good, out = place(terminal=C, in_view=True)
    chk("TAB:VIEW만 보내고 카메라가 없으면 거절", not good and "화면이 없습니다" in out and rect(C) == before, [out, rect(C)])
    t0 = new_tab(E.A)  # VIEW 없이 카메라만
    camera(t0, h, 20000, 0, 2000, 1200)
    chk("TAB:VIEW 없이 카메라만이면 안 씀", not screens(A), screens(A))
    t0.close()
    junk = [dict(x=0, y=0, w=0, hh=900), dict(x=0, y=0, w=1600, hh=0), dict(x=0, y=0, w=1600, hh=900, zoom=0), dict(x=0, y=0, w=1600, hh=900, zoom=-1),
            dict(x=10**8, y=0, w=1600, hh=900), dict(x=0, y=0, w=10**8, hh=900), dict(x=0, y=0, w=1600, hh=900, vw=0), dict(x=0, y=0, w=1600, hh=900, vh=-1)]
    for j in junk:
        camera(t1, h, **j)
    chk("말이 안 되는 카메라 값은 무시", not screens(A), screens(A))
    camera(t1, h, 20000, 0, 1600, 900)
    view1 = (20000, 0, 1600, 900)
    good, out = place(terminal=C, in_view=True)
    chk("in_view = 보이는 영역 안(가장자리 16 띄움)", good and inside(rect(C), (view1[0] + 16, view1[1] + 16, view1[2] - 32, view1[3] - 32)) and rect(C)[2:] == (W, H), [out, rect(C)])
    chk("빈 화면이면 가운데", abs(rect(C)[0] + W / 2 - 20800) <= 1 and abs(rect(C)[1] + H / 2 - 450) <= 1, rect(C))
    camera(t1, h, 0, 0, 0, 0)  # 무시돼야 앞 값이 남음
    chk("말이 안 되는 값이 앞의 좋은 값을 지우지 않음", [r[2] for r in screens(A)] == ["보이는 영역 20000, 0 1600x900"], screens(A))
    move(D, x=rect(C)[0], y=rect(C)[1], w=W, h=H); move(C, x=3000, y=0)
    good, out = place(terminal=C, in_view=True, width=320, height=200)
    chk("화면 안의 카드를 피함", good and inside(rect(C), view1) and not over(rect(C), rect(D)) and rect(C)[2:] == (320, 200), [out, rect(C), rect(D)])
    # PF1(화면 안에 붙여 놓기): 32 띄운 자리 먼저, 없을 때만 붙임
    def apart(a, b, gap=32):
        return not over((a[0] - gap, a[1] - gap, a[2] + 2 * gap, a[3] + 2 * gap), b)

    move(D, x=8000, y=8000, w=W, h=H); move(C, x=3000, y=0, w=W, h=H)
    good, out = place(terminal=C, in_view=True, width=400, height=300)
    good2, out2 = place(terminal=D, in_view=True, width=400, height=300)
    chk("in_view 둘을 차례로: 32 이상 띄움(PF1)", good and good2 and apart(rect(C), rect(D)) and inside(rect(D), view1), [out, out2, rect(C), rect(D)])
    full = view1[3] - 32  # 띄움 16을 뺀 높이 = 위아래로는 자리가 없음
    wide = view1[2] - 32 - W  # C 오른쪽에 남는 너비
    for name, width, want_x in [("간격이 딱 남으면 32 띄움", wide - 32, view1[0] + 16 + W + 32), ("띄울 틈이 1 모자라면 붙임", wide - 31, None), ("딱 맞으면 붙임", wide, view1[0] + 16 + W)]:
        move(D, x=8000, y=8000, w=W, h=H); move(C, x=view1[0] + 16, y=view1[1] + 16, w=W, h=full)
        good, out = place(terminal=D, in_view=True, width=width, height=400)
        r_ = rect(D)
        okx = r_[0] == want_x if want_x is not None else view1[0] + 16 + W <= r_[0] <= view1[0] + view1[2] - 16 - width
        chk(f"in_view {name}(PF1)", good and okx and not over(r_, rect(C)) and inside(r_, view1), [out, r_, rect(C), want_x])
    move(D, x=8000, y=8000, w=W, h=H); move(C, x=view1[0] + 16, y=view1[1] + 16, w=W, h=full)
    good, out = place(terminal=D, in_view=True, width=wide + 1, height=400)
    chk("in_view 한 칸 넘치면 거절", not good and "빈자리가 없습니다" in out and rect(D) == (8000, 8000, W, H), [out, rect(D)])
    zg = mk_zone(h, view1[0] + 700, view1[1], 900, 900, "gap")
    move(C, x=3000, y=0, w=W, h=H)
    good, out = place(terminal=C, in_view=True, width=400, height=300)
    chk("in_view는 구역과도 32 띄움(PF1)", good and apart(rect(C), (view1[0] + 700, view1[1], 900, 900)) and inside(rect(C), view1), [out, rect(C)])
    E.A.call("DELETE", f"/zones/{zg['id']}")
    move(D, x=8000, y=8000, w=W, h=H)
    move(C, x=3000, y=0, w=W, h=H)
    before = rect(C)
    good, out = place(terminal=C, in_view=True, width=1700)
    chk("화면보다 크면 거절 + 자리 그대로", not good and "빈자리가 없습니다" in out and rect(C) == before, [out, rect(C)])
    move(D, x=8000, y=8000)
    camera(t1, h, 20000, 0, 3200, 1800, zoom=0.5)
    good, out = place(terminal=C, in_view=True, width=3200 - 64, height=1800 - 64)
    chk("축소 배율에서는 띄움이 탁자 좌표로 커짐(16/0.5)", good and rect(C) == (20032, 32, 3136, 1736), [out, rect(C)])
    move(C, x=3000, y=0, w=W, h=H)
    good, out = place(terminal=C, in_view=True, width=3200 - 62, height=300)
    chk("띄움보다 큰 너비는 거절", not good, [out, rect(C)])

    t2 = new_tab(E.A, h)
    camera(t1, h, 30000, 0, 1600, 900, idle=60000)
    camera(t2, h, 40000, 0, 1600, 900, idle=1000)
    rows = screens(A)
    chk("view_desk: 탭 둘, 최근 만진 것이 첫 줄", [r[2].split()[2] for r in rows] == ["30000,", "40000,"][::-1] and "1초 전" in rows[0][-1], rows)
    good, out = place(terminal=C, in_view=True)
    chk("in_view = idle이 작은 탭", good and inside(rect(C), (40000, 0, 1600, 900)), [out, rect(C)])
    camera(t1, h, 30000, 0, 1600, 900, idle=0)
    move(C, x=3000, y=0)
    good, out = place(terminal=C, in_view=True)
    chk("다른 탭을 만지면 그쪽", good and inside(rect(C), (30000, 0, 1600, 900)), [out, rect(C)])
    camera(t1, h, 30000, 0, 1600, 900, idle=-1)
    camera(t2, h, 40000, 0, 1600, 900, idle=3_000_000_000_000)
    rows = screens(A)
    chk("만진 적 없음(-1)은 뒤로 · 아주 큰 idle은 하루로", "40000," in rows[0][2] and "86400초" in rows[0][-1] and rows[1][-1] == "만진 적 없음", rows)
    t2.view(h2)
    chk("다른 탁자를 보게 된 탭은 빠짐", ["30000," in r[2] for r in screens(A)] == [True], screens(A))
    zm = mk_zone(h, -20000, -20000, 800, 600, "mb")  # B가 이 탁자를 볼 수 있게
    s, b_ = E.A.call("PUT", f"/zones/{zm['id']}/members", {"members": [{"userId": E.B.uid, "level": 20}]})
    assert P.ok(s), b_
    tb = new_tab(E.B, h)
    camera(tb, h, 50000, 0, 1600, 900)
    s, b_ = E.B.call("GET", f"/boards/{h}")
    chk("(준비) 다른 계정이 이 탁자를 볼 수 있음", s == 200, [s, b_])
    t1.view(h2)
    move(C, x=3000, y=0, w=W, h=H)
    good, out = place(terminal=C, in_view=True)
    chk("다른 계정의 탭은 안 쓰임", not good and "화면이 없습니다" in out and not screens(A) and rect(C) == (3000, 0, W, H), [out, rect(C), screens(A)])
    E.A.call("DELETE", f"/zones/{zm['id']}")
    camera(t1, h, 60000, 0, 1600, 900)  # 보는 탁자는 h2, 카메라만 h
    chk("보는 탁자와 카메라의 탁자가 다르면 안 씀", not screens(A), screens(A))
    t1.view(h); camera(t1, h, 0, 5000, 1600, 900, zoom=1e-300)
    good, out = place(terminal=C, in_view=True)
    chk("아주 작은 배율에도 서버 오류 없음·카드는 범위 안", "서버 오류" not in out and all(abs(v) <= 1_000_000 for v in rect(C)[:2]), [good, out, rect(C)])
    camera(t1, h, 0, 5000, 1600, 900)
    # 구역 안 카드의 in_view = 구역과 화면이 겹친 곳 안
    z = mk_zone(h, 1000, 5000, 1200, 800, "iv")
    move(D, x=1100, y=5100, w=500, h=300)
    camera(t1, h, 0, 5000, 1600, 900)
    good, out = place(terminal=D, in_view=True)
    chk("구역 안 카드의 in_view = 구역∩화면", good and inside(rect(D), (1000, 5000, 600, 800)) and card_of(D)["zoneId"] == z["id"], [out, rect(D)])
    move(C, x=3000, y=0, w=500, h=300)
    good, out = place(terminal=C, in_view=True)
    chk("구역 밖 카드의 in_view는 구역을 피함", good and not over(rect(C), (1000, 5000, 1200, 800)) and card_of(C)["zoneId"] is None, [out, rect(C)])
    camera(t1, h, 40000, 0, 1600, 900)
    before = rect(D)
    good, out = place(terminal=D, in_view=True)
    chk("화면에 자기 구역이 없으면 거절 + 자리 그대로", not good and rect(D) == before, [out, rect(D)])
    move(D, x=8000, y=8000, w=W, h=H)
    E.A.call("DELETE", f"/zones/{z['id']}")

    # 9. open_terminal에 자리
    move(B, x=0, y=0); move(C, x=3000, y=0, w=W, h=H)
    ids = lambda: {c["id"] for c in cards_of(h)}
    num = lambda out: int(out.split("터미널 ")[1].split("을")[0])

    def close(n):
        tool(A, "close_terminal", terminal=n, force=True)
        P.wait_until(lambda: f"\n{n} |" not in tool(A, "list_terminals")[1], 10, 0.5)
        E.A.call("DELETE", f"/cards/{n}", tab=E.T0.tab_id)  # 끝난 카드도 치워 다음 자리에 안 걸리게

    had = ids()
    for name, args in {"둘을 섞음": dict(x=1, y=1, beside=B), "x만": dict(x=1), "모르는 side": dict(side="up"), "width 0": dict(width=0)}.items():
        good, out = tool(A, "open_terminal", folder=f"{E.work}/files", **args)
        time.sleep(0.3)
        chk(f"open 틀린 인자({name}) = 터미널 안 열림", not good and ids() == had, [out, ids() - had])
    good, out = tool(A, "open_terminal", folder=f"{E.work}/files", beside=C, side="below", width=500, height=300)
    n = num(out) if good else 0
    chk("open + beside·크기", good and rect(n) == (3000, H + 32, 500, 300) and "자리: 3000, 482 500x300" in out, [out, n and rect(n)])
    n and close(n)
    z = mk_zone(h, 5000, -100, 2000, 1400, "op")
    good, out = tool(A, "open_terminal", folder=f"{E.work}/files", x=5200, y=0)
    n = num(out) if good else 0
    chk("open: 못 놓는 자리면 열리되 이유", good and "자리는 바꾸지 못했습니다" in out and "구역" in out and card_of(n)["zoneId"] is None and not over(rect(n), (5000, -100, 2000, 1400)), [out, n and rect(n)])
    n and close(n)
    E.A.call("DELETE", f"/zones/{z['id']}")
    good, out = tool(A, "open_terminal", folder=f"{E.work}/files", beside=999999999)
    n = num(out) if good else 0
    chk("open: 없는 beside면 열리되 이유", good and "자리는 바꾸지 못했습니다" in out and n in ids(), out)
    n and close(n)
    camera(t1, h, 70000, 0, 1600, 900)
    good, out = tool(A, "open_terminal", folder=f"{E.work}/files", in_view=True)
    n = num(out) if good else 0
    chk("open + in_view", good and inside(rect(n), (70000, 0, 1600, 900)), [out, n and rect(n)])
    n and close(n)
    good, out = tool(A, "open_terminal", folder=f"{E.work}/files", x=-9000, y=-9000)
    n = num(out) if good else 0
    chk("open + x·y", good and rect(n)[:2] == (-9000, -9000), [out, n and rect(n)])
    n and close(n)
    move(C, x=W + 32 + 100, y=0); move(D, x=W + 32 + 100, y=H + 32, w=W, h=H)  # 오른쪽은 막고, 아래 자리의 옆에도 카드
    hits = lambda n: [c["id"] for c in cards_of(h) if c["id"] != n and over(rect(n), R(c))]
    for name, args, size in [("너비만 크게", dict(width=2000), (2000, H)), ("높이만 크게", dict(height=1500), (W, 1500)), ("둘 다 크게", dict(width=3000, height=2000), (3000, 2000)),
                             ("최소보다 작게", dict(width=10, height=10), (320, 200))]:
        good, out = tool(A, "open_terminal", folder=f"{E.work}/files", **args)
        n = num(out) if good else 0
        chk(f"open + 크기만({name}) = 그 크기로, 다른 카드와 안 겹침(PF3)", good and rect(n)[2:] == size and not hits(n) and "겹친" not in out and "바꾸지 못했" not in out, [out, n and rect(n), n and hits(n)])
        n and close(n)
    zz = mk_zone(h, W + 32, -100, 3000, 2500, "os")  # 옆자리가 구역
    good, out = tool(A, "open_terminal", folder=f"{E.work}/files", width=2000, height=900)
    n = num(out) if good else 0
    chk("open + 크기만: 구역도 피함", good and rect(n)[2:] == (2000, 900) and not hits(n) and not over(rect(n), (W + 32, -100, 3000, 2500)) and card_of(n)["zoneId"] is None, [out, n and rect(n)])
    n and close(n)
    E.A.call("DELETE", f"/zones/{zz['id']}")
    move(D, x=8000, y=8000)

    # 10. 신호·기록
    base()
    t3 = new_tab(E.A, h)
    m = t3.mark()
    good, out = place(terminal=C, x=3100, y=40)
    evs = P.wait_until(lambda: [d for d in t3.since(m, "CARDS:CHANGE") if C in d.get("ids", [])], 3)
    chk("옮기면 보는 탭에 CARDS:CHANGE", good and evs and evs[0]["hash"] == h, [out, t3.since(m, "CARDS:CHANGE")])
    s, r = E.A.call("GET", f"/cards/{C}/agent/log")
    chk("카드 기록에 place", r["items"] and r["items"][0]["kind"] == "place" and r["items"][0]["fromCardId"] == B and r["items"][0]["text"] == "3100, 40 720x450", r["items"][:2])
    m, n_log = t3.mark(), len(r["items"])
    good, out = place(terminal=C, x=3100, y=40)
    time.sleep(0.6)
    s, r = E.A.call("GET", f"/cards/{C}/agent/log")
    chk("안 바뀌면 신호·기록 없음", good and not [d for d in t3.since(m, "CARDS:CHANGE") if C in d.get("ids", [])] and len(r["items"]) == n_log, [out, t3.since(m, "CARDS:CHANGE")])

    # 11. view_desk
    z = mk_zone(h, 5000, -100, 2000, 1400, "vd")
    move(D, x=5100, y=0)
    s, named = E.A.call("PUT", f"/cards/{C}/name", {"name": "이름 붙인\n카드"}, tab=E.T0.tab_id)
    s, rootf = E.A.call("POST", f"/boards/{h}/cards", {"kind": "folder", "at": {"x": -7000, "y": 7000}})
    assert P.ok(s), rootf
    good, out = tool(A, "view_desk")
    rows = {int(r[0]): r for r in desk_rows(out, "[카드]")} if good else {}
    all_cards = cards_of(h)
    chk("view_desk: 이 탁자의 카드 전부(터미널·폴더·모아 보기)", good and set(rows) == {c["id"] for c in all_cards}, [sorted(rows), sorted(c["id"] for c in all_cards)])
    chk("view_desk: 다른 탁자의 카드는 없음", o["card"] not in rows and not {c["id"] for c in cards_of(h2)} & set(rows), sorted(rows))
    chk("view_desk: 자리·크기가 API와 같음", all(rows[c["id"]][3] == f"{c['x']}, {c['y']} {c['w']}x{c['h']}" for c in all_cards), out)
    kinds = {c["id"]: rows[c["id"]][1] for c in all_cards}
    chk("view_desk: 종류·이름", kinds[B] == "터미널" and kinds[F] == "폴더" and rows[F][2] == "dev" and rows[rootf["id"]][2] == "내 루트 목록" and "모아 보기" in kinds.values() and rows[B][2] == "pa.sh" and rows[C][2] == "이름 붙인 카드", out)
    note = lambda i: rows[i][4] if len(rows[i]) > 4 else ""
    chk("view_desk: 비고(나·구역)", "이 터미널(나)" in note(B) and f"구역 {z['id']}" in note(D) and "구역" not in note(C), out)
    zrows = desk_rows(out, "[구역]")
    chk("view_desk: 구역", zrows == [[str(z["id"]), "5000, -100 2000x1400"]], zrows)
    E.A.call("PATCH", f"/cards/{D}", {"snap": {"zoneId": z["id"], "slot": "l"}}, tab=E.T0.tab_id)
    rows = {int(r[0]): r for r in desk_rows(tool(A, "view_desk")[1], "[카드]")}
    chk("view_desk: 칸에 맞춤 표시", "칸에 맞춤" in rows[D][4], rows[D])
    move(D, x=8000, y=8000, w=W, h=H)
    E.A.call("DELETE", f"/zones/{z['id']}")
    good, out = tool(o["token"], "view_desk")
    chk("다른 탁자에서 본 view_desk는 그 탁자 것만", good and {int(r[0]) for r in desk_rows(out, "[카드]")} == {c["id"] for c in cards_of(h2)}, out)

    # 12. 동시에 여러 번
    base()
    targets = [C, D, Ec]
    g = term("pg", h, 15000)
    access(g, "write"); access(e, "write"); targets.append(g["card"])
    move(B, x=0, y=0)
    for i, t in enumerate(targets):
        move(t, x=20000 + i * 1000, y=0, w=W, h=H)
    n_err = len(P.SERVER_ERRORS)
    t_start = time.time()
    res = P.run_threads([lambda t=t: place(terminal=t, beside=B, side="right") for t in targets] * 2)
    took = time.time() - t_start
    rects = [rect(t) for t in targets]
    chk("동시에 8번(같은 카드 옆) 모두 성공·5xx 없음", all(isinstance(r, tuple) and r[0] is True for r in res) and len(P.SERVER_ERRORS) == n_err and took < 20, [res, f"{took:.1f}s"])
    chk("동시에 옮긴 카드끼리 안 겹침", not any(over(p, q) for i, p in enumerate(rects) for q in rects[i + 1:] + [rect(B)]), rects)
    z = mk_zone(h, -9000, 20000, 1500, 1000, "cc")
    mix = [lambda t=t, i=i: place(terminal=t, x=100 * i, y=30000, width=600) for i, t in enumerate(targets)]
    mix += [lambda t=t, i=i: E.A.call("PATCH", f"/cards/{t}", {"x": 40000 + i, "y": 0, "front": True}) for i, t in enumerate(targets[:2])]
    mix += [lambda: E.A.call("PATCH", f"/zones/{z['id']}", {"x": -9100, "y": 20000}), lambda: tool(A, "view_desk")]
    ok_all = True
    t_start = time.time()
    for _ in range(5):
        res = P.run_threads(mix)
        ok_all = ok_all and all(isinstance(r, tuple) and r[0] in (True, 200) for r in res)
        if not ok_all:
            break
    chk("사람의 옮기기·구역 옮기기와 섞어 8개 x 5번: 교착·5xx 없음", ok_all and len(P.SERVER_ERRORS) == n_err and time.time() - t_start < 40, [res, f"{time.time() - t_start:.1f}s"])
    E.A.call("DELETE", f"/zones/{z['id']}")
    for t in (t1, t2, t3, tb):
        t.close()


# ===== 연결선(PL6): open_terminal로 연 카드의 parentId = 부른 터미널, 부른 카드가 지워지면 부모로 올라감 =====
def edge_tests():
    P.GROUP[0] = "edge"
    E.T0.close(); E.T0 = new_tab(E.A)
    assert P.wait_until(E.fetch_inst, 20), "worker가 다시 안 붙음"
    time.sleep(0.7)
    files = f"{E.work}/files"
    h = board("edge")
    park_root(h)
    tv = new_tab(E.A, h)  # 탁자를 보는 탭(신호 확인)
    num = lambda out: int(out.split("터미널 ")[1].split("을")[0])
    parent = lambda i: card_of(i)["parentId"]
    status = lambda i: E.A.call("GET", f"/cards/{i}")[0]

    def mk_card(x, **body):
        s, b = E.A.call("POST", f"/boards/{h}/cards", {**body, "at": {"x": x, "y": 0}}, tab=E.T0.tab_id)
        assert P.ok(s), (body, s, b)
        return b["id"]

    def kid_of(t):
        good, out = tool(t["token"], "open_terminal", folder=files)
        assert good, out
        return num(out)

    def exit_shell(t):  # 셸을 스스로 끝냄(카드는 남음)
        type_in(t, "exit\r")
        assert P.wait_done(t["uid"], 10, env=E), ("셸이 안 끝남", t)
        time.sleep(0.3)

    def signaled(mark, i):
        return bool(P.wait_until(lambda: [d for d in tv.since(mark, "CARDS:CHANGE") if i in d.get("ids", [])], 4))

    F = mk_card(-3000, kind="folder", nodeId=E.dev)
    G = mk_card(-5000, kind="device", nodeId=E.dev, instance=E.instkey, path="")

    # 1. 연 카드의 parentId
    a = term("ea", h, 0)
    m = tv.mark()
    k = kid_of(a)
    listed = {c["id"]: c for c in cards_of(h)}
    chk("연 카드의 parentId = 부른 터미널 카드", parent(k) == a["card"] and listed[k]["parentId"] == a["card"], card_of(k))
    chk("연 카드 신호가 탁자를 보는 탭에", signaled(m, k), tv.since(m, "CARDS:CHANGE"))
    chk("부른 카드의 parentId는 그대로(없음)", parent(a["card"]) is None, card_of(a["card"]))
    good, out = tool(a["token"], "open_terminal", folder=files, x=9000, y=9000)
    k2 = num(out) if good else 0
    chk("자리를 줘서 열어도 parentId = 부른 카드(옮겨도 안 끊김)", good and parent(k2) == a["card"] and rect(k2)[:2] == (9000, 9000), [out, k2 and card_of(k2)])
    move(k2, x=9100, y=9100)
    chk("사람이 옮겨도 parentId 그대로", parent(k2) == a["card"], card_of(k2))

    # 2. 사람이 API로 터미널 카드를 부모로 여는 것은 400
    had = {c["id"] for c in cards_of(h)}
    for name, body in {"폴더": {"kind": "folder", "nodeId": E.dev}, "루트 목록": {"kind": "folder"}, "장비": {"kind": "device", "nodeId": E.dev, "instance": E.instkey, "path": ""}}.items():
        for who, p in (("사람이 연 터미널", a["card"]), ("AI가 연 터미널", k)):
            s, b = E.A.call("POST", f"/boards/{h}/cards", {**body, "parentId": p}, tab=E.T0.tab_id)
            chk(f"사람 API: {who} 카드를 parentId로 {name} 카드 열기 = 400", s == 400 and "열 수 없는" in json.dumps(b, ensure_ascii=False), [s, b])
    s, b = E.A.call("POST", "/processes/exec", {"nodeId": E.s_loop, "authKey": E.instkey, "type": "EXEC", "place": {"hash": h, "parentId": a["card"]}}, tab=E.T0.tab_id)
    chk("사람 API: 터미널 카드를 parentId로 실행 = 400", s == 400, [s, b])
    chk("거절된 요청은 카드를 안 만듦", {c["id"] for c in cards_of(h)} == had, {c["id"] for c in cards_of(h)} - had)

    # 3~5. 부른 터미널을 끝내고 닫기(closeProcCard): 부모 = 폴더 / 장비 / 없음
    def closing(tag, x, pid, label):
        c = term(tag, h, x, parent=pid)
        chk(f"(준비) 부른 터미널의 부모 = {label}", parent(c["card"]) == pid, card_of(c["card"]))
        kids = [kid_of(c), kid_of(c)]
        chk(f"[{label}] 연 카드 둘의 parentId = 부른 카드", [parent(i) for i in kids] == [c["card"]] * 2, [card_of(i) for i in kids])
        exit_shell(c)
        chk(f"[{label}] 부른 셸이 끝나도(카드 남음) 이음 유지", status(c["card"]) == 200 and [parent(i) for i in kids] == [c["card"]] * 2, [card_of(i) for i in kids])
        revs = [card_of(i)["rev"] for i in kids]
        m = tv.mark()
        s, b = E.A.call("DELETE", f"/cards/{c['card']}", tab=E.T0.tab_id)
        chk(f"[{label}] 닫기 = 카드 삭제 + 응답 raised에 자식", s == 200 and status(c["card"]) == 404 and sorted(b.get("raised", [])) == sorted(kids), [s, b])
        chk(f"[{label}] 자식 parentId = {label}", [parent(i) for i in kids] == [pid] * 2, [card_of(i) for i in kids])
        chk(f"[{label}] 자식 rev 증가", all(card_of(i)["rev"] > r for i, r in zip(kids, revs)), [revs, [card_of(i)["rev"] for i in kids]])
        chk(f"[{label}] 변경 신호에 자식 id", all(signaled(m, i) for i in kids + [c["card"]]), tv.since(m, "CARDS:CHANGE"))
        return kids

    fk = closing("ef", 3000, F, "폴더 카드")
    closing("eg", 6000, G, "장비 카드")
    closing("en", 9000, None, "없음")
    # 조부모(폴더)를 닫으면 올라간 자식은 부모 없음
    s, b = E.A.call("DELETE", f"/cards/{F}", tab=E.T0.tab_id)
    chk("올라간 뒤 폴더를 닫으면 자식 parentId = null", s == 200 and [parent(i) for i in fk] == [None, None], [s, b, [card_of(i) for i in fk]])
    F = mk_card(-3000, kind="folder", nodeId=E.dev)

    # 6. 종료 요청 뒤 실행 중에 치우고 나중에 끝나는 길(sweepHiddenCard) — 대화형 bash는 SIGTERM을 무시해 살아 있음
    def sweeping(tag, x, pid, label):
        c = term(tag, h, x, parent=pid)
        kid = kid_of(c)
        rev = card_of(kid)["rev"]
        s, b = P.kill(c["uid"], env=E)
        time.sleep(0.5)
        chk(f"(준비)[치움·{label}] 종료 요청 뒤에도 실행 중", P.ok(s) and P.live_row(P.prow(c["uid"], env=E)) and parent(kid) == c["card"], [s, b, P.prow(c["uid"], env=E)])
        m = tv.mark()
        s, b = E.A.call("DELETE", f"/cards/{c['card']}", tab=E.T0.tab_id)
        chk(f"[치움·{label}] 실행 중 치우기 = 아직 안 지움", s == 200 and b.get("kind") == "terminal", [s, b])
        gone = P.wait_until(lambda: status(c["card"]) == 404, 20)
        chk(f"[치움·{label}] 끝나면 부른 카드 삭제", bool(gone), [card_of(c["card"]) if not gone else None, P.prow(c["uid"], env=E)])
        got = card_of(kid)
        chk(f"[치움·{label}] 자식 parentId = {label}, rev 증가", got["parentId"] == pid and got["rev"] > rev, [got, rev])
        chk(f"[치움·{label}] 변경 신호에 자식 id", signaled(m, kid) and signaled(m, c["card"]), tv.since(m, "CARDS:CHANGE"))

    sweeping("es", 12000, F, "폴더 카드")
    sweeping("et", 15000, None, "없음")

    # ?all=1(모두에게서 치우기) — 종료 요청 뒤 실행 중에도 곧바로 지움
    c = term("eq", h, 18000, parent=F)
    kid = kid_of(c)
    rev = card_of(kid)["rev"]
    P.kill(c["uid"], env=E)
    m = tv.mark()
    s, b = E.A.call("DELETE", f"/cards/{c['card']}?all=1", tab=E.T0.tab_id)
    chk("[all=1] 자식이 폴더로 올라감 + 신호", s == 200 and b.get("raised") == [kid] and parent(kid) == F and card_of(kid)["rev"] > rev and signaled(m, kid), [s, b, card_of(kid)])

    # 7. 부른 터미널이 든 탁자를 지움
    s, b = E.A.call("GET", "/boards")
    default = next(x["hash"] for x in b if x["isDefault"])
    for tag, ended, label in (("ed", False, "부른 터미널 살아 있음"), ("ee", True, "부른 터미널 끝남(카드 남음)")):
        h3 = board(f"edge-del-{tag}")
        park_root(h3)
        s, fc = E.A.call("POST", f"/boards/{h3}/cards", {"kind": "folder", "nodeId": E.dev, "at": {"x": -3000, "y": 0}}, tab=E.T0.tab_id)
        c = term(tag, h3, 0, parent=fc["id"])
        kid = kid_of(c)
        assert parent(kid) == c["card"], card_of(kid)
        if ended:
            exit_shell(c)
        n_err = len(P.SERVER_ERRORS)
        s, b = E.A.call("DELETE", f"/boards/{h3}", tab=E.T0.tab_id)
        time.sleep(0.5)
        moved = {x["id"]: x for x in cards_of(default)}
        good = s == 200 and len(P.SERVER_ERRORS) == n_err and kid in moved and moved[kid]["parentId"] is None
        chk(f"[탁자 삭제·{label}] 자식은 기본 탁자로 + parentId null, 5xx 없음", good, [s, b, moved.get(kid)])
        if ended:
            chk(f"[탁자 삭제·{label}] 끝난 부른 카드는 같이 지워짐", status(c["card"]) == 404, status(c["card"]))
        else:
            chk(f"[탁자 삭제·{label}] 살아 있는 부른 카드도 옮겨짐(parentId null)", c["card"] in moved and moved[c["card"]]["parentId"] is None, moved.get(c["card"]))
            good, out = tool(c["token"], "view_desk")
            chk(f"[탁자 삭제·{label}] 옮긴 뒤 부른 터미널의 view_desk에 연 카드", good and kid in {int(r[0]) for r in desk_rows(out, "[카드]")}, out)

    # 8. 자동 삭제(processPurge)로 부른 터미널 카드가 지워지는 길 — 지워지는 다른 길. 삭제 시간을 줄여 supervisor를 다시 켬(맨 끝에)
    c = term("ep", h, 21000, parent=F)
    kid, dead = kid_of(c), kid_of(c)
    assert tool(c["token"], "send_input", terminal=dead, text="exit")[0]  # 부른 카드와 같이 지워질 자식
    exit_shell(c)
    rev = card_of(kid)["rev"]
    env_text = Path(E.env_file).read_text()
    E.stop_supervisor()
    Path(E.env_file).write_text(env_text + "SUPERVISOR_PURGE_BARE_AGE=4s\nSUPERVISOR_PURGE_CARD_AGE=8s\nSUPERVISOR_PURGE_EVERY=1s\n")
    try:
        E.start_supervisor()
        E.T0.close(); tv.close()
        E.T0 = new_tab(E.A)
        tv = new_tab(E.A, h)
        m = tv.mark()
        gone = P.wait_until(lambda: status(c["card"]) == 404, 25, 0.3)
        chk("[자동 삭제] (준비) 끝난 부른 터미널 카드가 지워짐", bool(gone), card_of(c["card"]) if not gone else "")
        got = card_of(kid)
        chk("[자동 삭제] 자식 parentId = 폴더 카드", got["parentId"] == F, got)
        chk("[자동 삭제] 자식 rev 증가", got["rev"] > rev, [got["rev"], rev])
        chk("[자동 삭제] 변경 신호에 자식 id", signaled(m, kid), tv.since(m, "CARDS:CHANGE"))
        chk("[자동 삭제] 같이 끝난 자식도 지워지고 남은 자식은 그대로", bool(P.wait_until(lambda: status(dead) == 404, 25, 0.3)) and parent(kid) == F, card_of(kid))
    finally:
        E.stop_supervisor()
        Path(E.env_file).write_text(env_text)
        E.start_supervisor()
    tv.close()


def main():
    P.build()
    try:
        E.prepare(); E.start_supervisor(); E.setup(); E.start_worker()
        if not ONLY or ONLY - {"place", "edge"}:
            h, h2 = board("agent"), board("other")
            a, b, o = term("aa", h, 0), term("bb", h, 2000), term("oo", h2, 0)
            read_tests(a, b, o)
            write_tests(a, b)
            P.GROUP[0] = "restart"
            E.stop_supervisor(); E.start_supervisor()
            good = P.wait_until(lambda: tool(a["token"], "read_terminal", terminal=b["card"])[0], 15, 0.5)
            chk("supervisor를 다시 켜도 같은 토큰", good)
            joined = E.sql(f"SELECT string_agg(agent_joined::text, ',' ORDER BY uid = '{a['uid']}') FROM processes WHERE uid IN ('{a['uid']}', '{b['uid']}')")
            chk("AI가 붙은 적 = 부른 터미널만(DB라 재시작 뒤에도)", joined == "false,true", joined)
        if not ONLY or "place" in ONLY:
            place_tests()
        if not ONLY or "edge" in ONLY:
            edge_tests()
    finally:
        E.cleanup()
    bad = [r for r in P.RESULTS if r[2] == "FAIL"]
    print(f"\n{len(P.RESULTS) - len(bad)}/{len(P.RESULTS)} 통과 · 서버 5xx {len(P.SERVER_ERRORS)}건 {P.SERVER_ERRORS[:3]}")
    sys.exit(1 if bad or P.SERVER_ERRORS else 0)


if __name__ == "__main__":
    main()
