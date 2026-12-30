#!/usr/bin/env python3
# 에이전트 도구(터미널 간 통신, REF-agent-mcp.md) 확인 — 임시 DB·supervisor·worker를 직접 띄움(procs.py의 틀을 씀)
# 실행: python3 scripts/check/supervisor/agent.py   (PORT=5063 기본)
import json, os, sys, threading, time, urllib.error, urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import procs as P

E = P.Env("agent", int(os.environ.get("PORT", "5063")), "nexus_agentchk_tmp", "agent-chk", [])
chk = P.chk
_id = 0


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


def term(name, h, x, body="exec bash --norc -i"):
    out = f"{E.work}/files/{name}.env"
    nid = P.mk_node(E.A, "SCRIPT", f"{name}.sh", parent=E.dev, content=f'#!/bin/bash\nprintf "%s\\n%s\\n" "$NEXUS_AGENT_TOKEN" "$NEXUS_MCP_URL" > {out}.t; mv {out}.t {out}\nexport PS1="{name}> "\n{body}\n')
    s, b = E.A.call("POST", "/processes/exec", {"nodeId": nid, "authKey": E.instkey, "type": "EXEC", "place": {"hash": h, "at": {"x": x, "y": 3000}}}, tab=E.T0.tab_id)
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


def main():
    P.build()
    try:
        E.prepare(); E.start_supervisor(); E.setup(); E.start_worker()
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
    finally:
        E.cleanup()
    bad = [r for r in P.RESULTS if r[2] == "FAIL"]
    print(f"\n{len(P.RESULTS) - len(bad)}/{len(P.RESULTS)} 통과 · 서버 5xx {len(P.SERVER_ERRORS)}건 {P.SERVER_ERRORS[:3]}")
    sys.exit(1 if bad or P.SERVER_ERRORS else 0)


if __name__ == "__main__":
    main()
