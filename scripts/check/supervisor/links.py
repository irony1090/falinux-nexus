#!/usr/bin/env python3
# supervisor 링크 거절(S4-1) 확인 — 공유 뿌리 밖을 가리키는 링크(symlink)를 방문자가 지나가지 못하는지, 주인은 지금처럼 되는지.
# 격리 환경(임시 DB·supervisor 5051·시험용 worker·정리)과 도우미는 zones.py를 그대로 import한다(zones.py와 동시에 돌리지 않는다)
# 실행: python3 scripts/check/supervisor/links.py   (필요: docker postgres15, python websockets, go)
# 환경변수: ONLY=list,read,exec,write,open,image,offline  SUPERVISOR_BIN·WORKER_BIN  KEEP=1
# 계정: A = 탁자 주인 · B = 구역의 보기(10) · C = 조작(20) · D = 편집(30) · X = 어느 구역에도 없는 사람
import io, json, os, shutil, subprocess, sys, time, traceback, urllib.error, urllib.request, zipfile
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import zones as Z  # noqa: E402
from zones import D, E, L, LOOP, MAIN, PNG, U, X4, chk, closec, dpath, dpost, goc, mkzone, new_board, note, ocard, ok, openc, table, uniq, wait_until  # noqa: E402

NOT_FOUND = "노드를 찾을 수 없습니다"
SHELL, EDITOR = "{WORKER_SHELL}", "{WORKER_EDITOR}"
VIS = "BCD"
RUNS = []  # 실행한 process uid(끝에 정리)


def W():
    return E.W


def S():
    return f"{E.W}/share"


def mk_files():
    w, s = Path(E.W), Path(E.W) / "share"
    if s.exists():
        return
    for d in ("share/sub", "share/pack", "share/up", "share/copy_dst", "share/big", "outside/up", "outside/deep"):
        (w / d).mkdir(parents=True)
    for f, body in (("share/a.txt", "inside-a"), ("share/sub/b.txt", "inside-b"), ("share/pack/x.txt", "inside-x"), ("outside/secret.txt", "TOP-SECRET"), ("outside/deep/d.txt", "deep")):
        (w / f).write_text(body)
    (s / "img.png").write_bytes(PNG)
    (w / "outside/secret.png").write_bytes(PNG)
    for f in ("share/run.sh", "outside/run.sh"):
        (w / f).write_text(LOOP)
        os.chmod(w / f, 0o755)
    links = {
        "in_dir": "sub", "in_file.txt": "a.txt", "in_img.png": "img.png", "in_run.sh": "run.sh", "in_abs": f"{S()}/sub",
        "out_dir": "../outside", "out_abs": f"{W()}/outside", "out_file.txt": "../outside/secret.txt", "out_img.png": "../outside/secret.png",
        "out_vid.mp4": "../outside/secret.png", "out_run.sh": "../outside/run.sh", "out_up": "../outside/up", "out_chain": "out_dir", "dang": "../outside/none",
        "pack/in": "../a.txt", "pack/out": "../../outside/secret.txt", "pack/outd": "../../outside",
    }
    for name, target in links.items():
        os.symlink(target, s / name)
    for i in range(520):
        (s / f"big/f{i:03d}").write_text("")
    os.symlink("../../outside/secret.txt", s / "big/zzz_out")


def ensure():
    if E.worker is None or E.worker.poll() is not None:
        E.start_worker()
    mk_files()


def drop_zones():
    # 다른 탁자의 카드가 뿌리 후보로 끼지 않게 구역을 모두 치운다
    for bd in L(E.A.call("GET", "/boards")[1]):
        for z in Z.zones_of(E.A, bd["hash"]):
            Z.zdel(z)


def stage(name, dev=True):
    # 새 탁자 + 구역(B 보기·C 조작·D 편집) + (dev) 공유 폴더를 보는 장비 카드
    ensure()
    drop_zones()
    h = new_board(E.A, name)
    z = mkzone(h, 2000, 2000, 5000, 20000, [("B", 10), ("C", 20), ("D", 30)])
    cd = dcard(h, S()) if dev else None
    if cd:
        chk(f"전제({name}): 장비 카드가 구역 위 · 뿌리 = 공유 폴더", cd["zoneId"] == z.id and cd["rootPath"] == S(), (cd["zoneId"], cd["rootPath"]))
    return h, z, cd


_slot = [0]


def dcard(h, path, kind="device"):
    # 주인이 연 장비·이미지·영상 카드(구역 안 격자 자리)
    i = _slot[0] = _slot[0] + 1
    return ocard(h, 2100 + (i % 7) * 660, 2100 + ((i // 7) % 30) * 500, kind=kind, nodeId=E.dev, instance=E.instkey, path=path)


def ls(u, path):
    s, b = dpath(u, "dir", E.dev, path=path)
    return s, {x["name"]: x for x in D(b).get("entries", [])}, b


def raw(u, method, path, data=None):
    req = urllib.request.Request(Z.API + path, data=data, method=method)
    req.add_header("User-Agent", Z.UA)
    req.add_header("X-Tab-Id", E.T[u].tab_id)
    if data is not None:
        req.add_header("Content-Type", "application/octet-stream")
    try:
        with U(u).op.open(req, timeout=30) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        body = e.read()
        if e.code >= 500:
            Z.SERVER_ERRORS.append((method, path, e.code, body[:120].decode(errors="replace")))
        return e.code, body


def download(u, path=None, dir_=None, names=None):
    # (상태, 본문) — path = 파일 하나, 비우면 dir 안의 names를 zip으로
    dir_ = dir_ or S()
    body = {"folderId": E.dev, "dir": dir_, "names": names or [os.path.basename(path)], "path": path or ""}
    s, b = dpost(u, "downloads", body)
    if not ok(s):
        return s, b
    return raw(u, "GET", f"/transfers/{b['id']}/data")


def zip_of(u, names, dir_=None):
    s, b = download(u, dir_=dir_, names=names)
    if s != 200:
        return s, {}
    zf = zipfile.ZipFile(io.BytesIO(b))
    return s, {n: zf.read(n) for n in zf.namelist()}


def transfer(u, tid):
    return next((t for t in L(U(u).call("GET", "/transfers")[1]) if t["id"] == tid), {})


def finished(u, tid):
    return wait_until(lambda: (lambda t: t if t.get("state") not in (None, "running") else None)(transfer(u, tid)), 20) or transfer(u, tid)


def upload(u, folder, name=None, content=b"abc"):
    # (시작 상태, 끝난 전송 항목 또는 오류 본문)
    name = name or uniq("up") + ".txt"
    s, b = dpost(u, "uploads", {"folderId": E.dev, "path": folder, "name": name, "size": len(content)})
    if not ok(s):
        return s, b
    raw(u, "PUT", f"/transfers/{b['id']}/data?offset=0", content)
    U(u).call("POST", f"/transfers/{b['id']}/finish")
    return s, finished(u, b["id"])


def copy_(u, src, dst):
    body = {"from": {"folderId": E.dev, "mainKey": MAIN, "subKey": E.sub(), "path": src}, "to": {"folderId": E.dev, "mainKey": MAIN, "subKey": E.sub(), "dir": dst}, "overwrite": True}
    s, b = U(u).call("POST", "/transfers/copies", body, tab=E.T[u].tab_id)
    if not ok(s):
        return s, b
    return s, finished(u, b["id"])


def run(u, h, parent, cmd=None, cwd=None, args=None):
    body = {"folderId": E.dev, "cmd": cmd or f"{S()}/run.sh", "cwd": cwd or S(), "place": {"hash": h, "parentId": parent["id"]}}
    if args is not None:
        body["args"] = args
    s, b = dpost(u, "exec", body)
    if ok(s):
        RUNS.append(b["process"]["uid"])
    return s, b


def kill_runs():
    for uid in RUNS:
        if Z.live_row(Z.prow(uid)):
            E.A.call("POST", f"/processes/kill/{uid}", {"force": True}, tab=E.T["A"].tab_id)
    for uid in RUNS:
        wait_until(lambda: not Z.live_row(Z.prow(uid)), 10)
    RUNS.clear()


def plain_404(label, s, b):
    # 거절 = 404 "노드를 찾을 수 없습니다" + 뿌리 밖 경로가 글에 없음
    text = json.dumps(b, ensure_ascii=False) if not isinstance(b, bytes) else b.decode(errors="replace")
    chk(f"{label}: 404 · 글 = '{NOT_FOUND}' · 밖 경로 없음", s == 404 and NOT_FOUND in text and "outside" not in text and "secret" not in text, (s, text[:160]))


# ============================================================ 목록·자동완성·이름 확인
def listing():
    h, z, cd = stage("link-list")
    s, own, _ = ls("A", S())
    chk("전제: 주인 목록에 링크들이 원본과 함께 보임", s == 200 and own["out_dir"]["targetPath"] == f"{W()}/outside" and own["out_file.txt"]["linkTarget"] == "../outside/secret.txt" and own["out_dir"]["targetDir"], (s, own.get("out_dir")))
    for u in VIS:
        s, ent, body = ls(u, S())
        chk(f"{u} 목록(share): 200 · 항목 수가 주인과 같음(밖 링크도 남음)", s == 200 and set(ent) == set(own), (s, set(own) ^ set(ent)))
        chk(f"[새는 곳] {u} 목록: 응답 어디에도 밖 경로(outside·secret)가 없음", s == 200 and "outside" not in json.dumps(body) and "secret" not in json.dumps(body), json.dumps(body)[:200])
        outs = ["out_dir", "out_abs", "out_file.txt", "out_img.png", "out_vid.mp4", "out_run.sh", "out_up", "out_chain", "dang"]
        bad = [n for n in outs if ent.get(n, {}).get("kind") != "link" or any(ent[n].get(k) for k in ("targetPath", "linkTarget", "targetDir", "exec"))]
        chk(f"[새는 곳] {u} 목록: 밖·끊긴 링크는 targetPath·linkTarget·targetDir·exec가 빔", not bad, {n: ent.get(n) for n in bad[:3]})
        ins = {"in_dir": f"{S()}/sub", "in_file.txt": f"{S()}/a.txt", "in_img.png": f"{S()}/img.png", "in_run.sh": f"{S()}/run.sh", "in_abs": f"{S()}/sub"}
        chk(f"{u} 목록: 안 링크의 원본 경로는 그대로", all(ent.get(n, {}).get("targetPath") == p for n, p in ins.items()), {n: ent.get(n, {}).get("targetPath") for n in ins})
    for nm in ("in_dir", "in_abs"):
        table(f"안 링크 폴더 목록({nm})", X4("ok", "ok", "ok"), lambda u: dpath(u, "dir", E.dev, path=f"{S()}/{nm}")[0])
    for nm in ("out_dir", "out_abs", "out_chain", "out_dir/deep", "dang"):
        table(f"밖 링크 목록({nm})", X4(404, 404, 404), lambda u: dpath(u, "dir", E.dev, path=f"{S()}/{nm}")[0], ctl=nm != "dang")
    plain_404("B의 밖 링크 목록 응답", *dpath("B", "dir", E.dev, path=f"{S()}/out_dir"))
    table("밖 링크 자동완성(dir/suggest)", X4(404, 404, 404), lambda u: dpath(u, "dir/suggest", E.dev, dir=f"{S()}/out_dir", prefix="", max=10)[0])
    table("밖 링크 폴더인지 확인(suggest max=0)", X4(404, 404, 404), lambda u: dpath(u, "dir/suggest", E.dev, dir=f"{S()}/out_dir", max=0)[0])
    table("안 링크 자동완성", X4("ok", "ok", "ok"), lambda u: dpath(u, "dir/suggest", E.dev, dir=f"{S()}/in_dir", prefix="", max=10)[0])
    table("밖 링크 폴더의 이름 겹침 확인(dir/exists)", X4(404, 404, 404), lambda u: dpost(u, "dir/exists", {"folderId": E.dev, "path": f"{S()}/out_dir", "names": ["secret.txt"]})[0])
    for u in VIS:
        s, b = dpost(u, "dir/exists", {"folderId": E.dev, "path": S(), "names": ["a.txt", "out_file.txt"]})
        found = {x["name"]: x for x in L(b)}
        chk(f"[새는 곳] {u} 이름 겹침 확인: 밖 파일 링크는 있다는 것만(크기·시각 0)", s == 200 and set(found) == {"a.txt", "out_file.txt"} and found["out_file.txt"]["size"] == 0 and found["out_file.txt"]["modTime"] == 0 and found["a.txt"]["size"] > 0, (s, b))
    # 다음 페이지(cursor)
    for u in VIS:
        s, p1 = dpath(u, "dir", E.dev, path=f"{S()}/big")
        s2, p2 = dpath(u, "dir", E.dev, cursor=D(p1).get("cursor", ""), offset=500)
        e = next((x for x in D(p2).get("entries", []) if x["name"] == "zzz_out"), {})
        chk(f"[새는 곳] {u} 목록 다음 페이지(cursor)의 밖 링크도 원본이 빔", s2 == 200 and e.get("kind") == "link" and not e.get("targetPath") and not e.get("linkTarget"), (s, s2, e))


# ============================================================ 파일 보기·내려받기·묶어 받기
def reading():
    h, z, cd = stage("link-read")
    table("안 링크 이미지 보기", X4("ok", "ok", "ok"), lambda u: dpath(u, "file", E.dev, path=f"{S()}/in_img.png")[0])
    table("안 링크 폴더 아래 파일 probe", X4("ok", "ok", "ok"), lambda u: dpath(u, "file/probe", E.dev, path=f"{S()}/in_dir/b.txt")[0])
    for nm in ("out_img.png", "out_dir/secret.png", "out_abs/secret.png"):
        table(f"밖 링크 이미지 보기({nm})", X4(404, 404, 404), lambda u: dpath(u, "file", E.dev, path=f"{S()}/{nm}")[0])
    table("밖 링크 영상 보기(out_vid.mp4)", X4(404, 404, 404), lambda u: dpath(u, "file", E.dev, path=f"{S()}/out_vid.mp4")[0])
    for nm in ("out_file.txt", "out_dir/secret.txt", "dang"):
        table(f"밖 링크 파일 probe({nm})", X4(404, 404, 404), lambda u: dpath(u, "file/probe", E.dev, path=f"{S()}/{nm}")[0], ctl=nm != "dang")
    plain_404("C의 밖 링크 파일 보기 응답", *dpath("C", "file", E.dev, path=f"{S()}/out_img.png"))
    for u in "CD":
        s, b = download(u, f"{S()}/in_file.txt")
        chk(f"{u} 안 링크 파일 내려받기 = 원본 내용", s == 200 and b == b"inside-a", (s, b[:40]))
    table("밖 링크 파일 내려받기", X4(403, 404, 404), lambda u: download(u, f"{S()}/out_file.txt")[0])
    table("밖 링크 폴더 안 파일 내려받기", X4(403, 404, 404), lambda u: download(u, f"{S()}/out_dir/secret.txt", f"{S()}/out_dir")[0])
    plain_404("C의 밖 링크 내려받기 응답", *download("C", f"{S()}/out_file.txt"))
    for u in "CD":
        s, zf = zip_of(u, ["pack"])
        chk(f"{u} 묶어 받기(pack): 안 파일·안 링크는 담김", s == 200 and zf.get("pack/x.txt") == b"inside-x" and zf.get("pack/in") == b"inside-a", (s, sorted(zf)))
        chk(f"[새는 곳] {u} 묶어 받기(pack): 밖 링크(out·outd)는 건너뜀", s == 200 and not [n for n in zf if n.startswith(("pack/out", "pack/outd"))] and not any(b"SECRET" in v for v in zf.values()), sorted(zf))
        s, zf = zip_of(u, ["in_dir", "a.txt"])
        chk(f"{u} 묶어 받기(안 링크 폴더 + 파일)", s == 200 and zf.get("in_dir/b.txt") == b"inside-b" and zf.get("a.txt") == b"inside-a", (s, sorted(zf)))
    s, zf = zip_of("A", ["pack"])
    chk("주인 묶어 받기(pack): 밖 파일 링크는 지금처럼 원본이 담김", s == 200 and zf.get("pack/out") == b"TOP-SECRET", (s, sorted(zf)))
    table("밖 링크를 골라 묶어 받기(out_dir)", X4(403, 404, 404), lambda u: zip_of(u, ["out_dir"])[0])
    table("안 파일 + 밖 링크를 함께 골라 묶어 받기 = 전체 거절", X4(403, 404, 404), lambda u: zip_of(u, ["a.txt", "out_file.txt"])[0])
    table("밖 링크 폴더 안에서 묶어 받기", X4(403, 404, 404), lambda u: zip_of(u, ["secret.txt"], f"{S()}/out_dir")[0])
    plain_404("D의 밖 링크 묶어 받기 응답", *download("D", names=["out_dir"]))


# ============================================================ 실행
def executing():
    h, z, cd = stage("link-exec")
    table("안 링크 실행(in_run.sh)", X4(403, "ok", "ok"), lambda u: run(u, h, cd, cmd=f"{S()}/in_run.sh")[0])
    table("안 링크 폴더에서 셸", X4(403, "ok", "ok"), lambda u: run(u, h, cd, cmd=SHELL, cwd=f"{S()}/in_dir")[0])
    table("안 파일 편집", X4(403, "ok", "ok"), lambda u: run(u, h, cd, cmd=EDITOR, args=[f"{S()}/a.txt"])[0])
    kill_runs()
    h, z, cd = stage("link-exec-out")
    before = len(Z.board_of(E.A, h)["cards"])
    cases = [("밖 링크 폴더에서 셸(cwd)", dict(cmd=SHELL, cwd=f"{S()}/out_dir")), ("실행 폴더만 밖 링크(cwd)", dict(cwd=f"{S()}/out_abs")), ("밖 링크 파일 실행(cmd)", dict(cmd=f"{S()}/out_run.sh")),
             ("밖 링크 폴더 안 파일 실행", dict(cmd=f"{S()}/out_dir/run.sh")), ("밖 링크 파일 편집(args)", dict(cmd=EDITOR, args=[f"{S()}/out_file.txt"])), ("끊긴 링크 편집(밖에 새 파일이 생길 수 있음)", dict(cmd=EDITOR, args=[f"{S()}/dang"]))]
    for nm, kw in cases:
        for u in "CD":
            s, b = run(u, h, cd, **kw)
            plain_404(f"[새는 곳] {u} {nm}", s, b)
        s, _ = run("B", h, cd, **kw)
        chk(f"B(보기) {nm} = 403", s == 403, s)
    chk("거절된 실행은 터미널 카드를 만들지 않음", len(Z.board_of(E.A, h)["cards"]) == before, (before, len(Z.board_of(E.A, h)["cards"])))
    # 거절된 실행은 process 행이 FAILED(126)로 남는다(실행 거절의 지금 방식) — 도는 것은 없어야 함
    rows = Z.psql("SELECT status, COALESCE(exit_code::text,''), COALESCE(pid::text,''), count(*) FROM processes GROUP BY 1,2,3").splitlines()
    live = [r for r in rows if r.split("|")[0] in ("PENDING", "PROCESS")]
    chk("거절된 실행 뒤 도는 process 없음(DB)", rows and not live, rows)
    for nm, kw in [("밖 링크 폴더에서 셸", dict(cmd=SHELL, cwd=f"{S()}/out_dir")), ("밖 링크 파일 실행", dict(cmd=f"{S()}/out_run.sh")), ("밖 링크 파일 편집", dict(cmd=EDITOR, args=[f"{S()}/out_file.txt"]))]:
        s, b = run("A", h, cd, **kw)
        chk(f"주인: {nm} = 지금처럼 됨", ok(s), (s, b))
    kill_runs()


# ============================================================ 올리기·장비 간 전송
def writing():
    h, z, cd = stage("link-write")
    for nm in ("out_up", "out_dir", "out_dir/up", "out_chain"):
        table(f"밖 링크 폴더로 올리기({nm})", X4(403, 403, 404), lambda u: upload(u, f"{S()}/{nm}")[0], ctl=False)
    plain_404("D의 밖 링크 올리기 응답", *upload("D", f"{S()}/out_up"))
    chk("[새는 곳] 밖 폴더에 아무것도 안 생김", not os.listdir(f"{W()}/outside/up"), os.listdir(f"{W()}/outside/up"))
    s, t = upload("D", f"{S()}/up", "in.txt")
    chk("D 안 폴더 올리기 = 끝까지 됨", s == 200 and t.get("state") == "done" and Path(f"{S()}/up/in.txt").read_bytes() == b"abc", (s, t))
    s, t = upload("D", f"{S()}/in_dir", "via-link.txt")
    chk("D 안 링크 폴더 올리기 = 끝까지 됨(원본 폴더에)", s == 200 and t.get("state") == "done" and Path(f"{S()}/sub/via-link.txt").exists(), (s, t))
    s, t = upload("A", f"{S()}/out_up", "owner.txt")
    chk("주인: 밖 링크 폴더로 올리기 = 지금처럼 됨", s == 200 and t.get("state") == "done" and Path(f"{W()}/outside/up/owner.txt").exists(), (s, t))
    # .part가 밖을 가리키는 링크 — 쓰기가 따라가면 밖 파일이 만들어지거나 덮임
    for name, target in (("victim.txt", f"{W()}/outside/secret.txt"), ("made.txt", f"{W()}/outside/made")):
        os.symlink(target, f"{S()}/up/{name}.part")
        s, t = upload("D", f"{S()}/up", name)
        chk(f"[새는 곳] D 올리기({name}, .part가 밖 링크) = 전송 실패(code outside)", s == 200 and t.get("state") == "failed" and t.get("code") == "outside", (s, t))
    chk("[새는 곳] 밖 파일이 안 바뀌고 새로 안 생김", Path(f"{W()}/outside/secret.txt").read_text() == "TOP-SECRET" and not Path(f"{W()}/outside/made").exists(), "")
    # 장비 간 전송(보내기 = 조작 이상, 받기 = 편집)
    table("장비 간 전송: 보내는 파일이 밖 링크", X4(403, 403, 404), lambda u: copy_(u, f"{S()}/out_file.txt", f"{S()}/copy_dst")[0], ctl=False)
    table("장비 간 전송: 보내는 파일이 밖 링크 폴더 안", X4(403, 403, 404), lambda u: copy_(u, f"{S()}/out_dir/secret.txt", f"{S()}/copy_dst")[0], ctl=False)
    table("장비 간 전송: 받는 폴더가 밖 링크", X4(403, 403, 404), lambda u: copy_(u, f"{S()}/a.txt", f"{S()}/out_up")[0], ctl=False)
    plain_404("D의 밖 링크 전송(받는 쪽) 응답", *copy_("D", f"{S()}/a.txt", f"{S()}/out_up"))
    chk("[새는 곳] 받는 폴더에 밖 내용이 없음", not os.listdir(f"{S()}/copy_dst"), os.listdir(f"{S()}/copy_dst"))
    s, t = copy_("D", f"{S()}/in_file.txt", f"{S()}/copy_dst")
    chk("D 안 링크 파일을 안 폴더로 전송 = 됨", s == 200 and t.get("state") == "done" and Path(f"{S()}/copy_dst/in_file.txt").read_text() == "inside-a", (s, t))
    s, t = copy_("A", f"{S()}/out_file.txt", f"{S()}/out_up")
    chk("주인: 밖 링크 파일을 밖 링크 폴더로 전송 = 지금처럼 됨", s == 200 and t.get("state") == "done" and Path(f"{W()}/outside/up/out_file.txt").read_text() == "TOP-SECRET", (s, t))


# ============================================================ 방문자의 카드 열기(새 뿌리 = 연 자리)
def opening():
    h, z, cd = stage("link-open")

    def op(u, path, kind="device", parent=None):
        return openc(h, c=U(u), kind=kind, nodeId=E.dev, instance=E.instkey, path=path, parentId=(parent or cd)["id"])

    before = len(Z.board_of(E.A, h)["cards"])
    for nm, p, kind in [("밖 링크 폴더", "out_dir", "device"), ("절대 경로 밖 링크", "out_abs", "device"), ("밖 링크 아래 폴더", "out_dir/deep", "device"), ("링크 사슬", "out_chain", "device"),
                        ("끊긴 링크", "dang", "device"), ("밖 링크 이미지", "out_img.png", "image"), ("밖 링크 폴더 안 이미지", "out_dir/secret.png", "image"), ("밖 링크 영상", "out_vid.mp4", "video")]:
        for u in "CD":
            s, b = op(u, f"{S()}/{p}", kind)
            plain_404(f"[새는 곳] {u}가 {nm}를 새 카드로 열기", s, b)
    chk("거절된 열기는 카드를 만들지 않음", len(Z.board_of(E.A, h)["cards"]) == before, (before, len(Z.board_of(E.A, h)["cards"])))
    for nm, p, kind in [("안 폴더", "sub", "device"), ("안 링크 폴더", "in_dir", "device"), ("안 링크 이미지", "in_img.png", "image"), ("뿌리 자체", "", "device")]:
        for u in "CD":
            path = f"{S()}/{p}" if p else S()
            s, b = op(u, path, kind)
            chk(f"{u}가 {nm}를 새 카드로 열기 = 됨(뿌리 = 연 자리)", s == 201 and b["rootPath"] == path, (s, D(b).get("rootPath")))
    # 카드 안 이동은 뿌리를 안 바꿈 -> 목록에서 막힘, 거기서 다시 열어도 막힘
    inner = dcard(h, S())
    s, b = goc(inner["id"], c=U("C"), path=f"{S()}/out_dir")
    chk("C가 카드 안에서 밖 링크로 이동: 뿌리는 그대로", s == 200 and b["rootPath"] == S(), (s, D(b).get("rootPath")))
    chk("[새는 곳] 이동한 뒤에도 그 경로 목록은 404", dpath("C", "dir", E.dev, path=f"{S()}/out_dir")[0] == 404, "")
    s, b = op("C", f"{S()}/out_dir", parent=inner)
    chk("[새는 곳] 밖 링크로 이동한 카드에서 다시 새 카드로 열기 = 404", s == 404, (s, b))
    # 원래 카드를 닫아도 방문자가 연 카드로는 밖이 안 열림
    for c in Z.board_of(E.A, h)["cards"]:
        if c["kind"] == "device" and c["createdBy"] == E.U["A"].uid:
            closec(c["id"])
    for nm in ("out_dir", "out_abs"):
        chk(f"[새는 곳] 주인 카드를 모두 닫은 뒤 B의 {nm} 목록 = 404", dpath("B", "dir", E.dev, path=f"{S()}/{nm}")[0] == 404, dpath("B", "dir", E.dev, path=f"{S()}/{nm}")[0])
    h, z, cd = stage("link-open-owner")
    s, b = openc(h, kind="device", nodeId=E.dev, instance=E.instkey, path=f"{S()}/out_dir", parentId=cd["id"])
    chk("주인: 밖 링크를 새 카드로 열기 = 지금처럼 됨", s == 201 and b["rootPath"] == f"{S()}/out_dir", (s, b))


# ============================================================ 파일 하나 뿌리(이미지·영상 카드)와 주인이 링크를 직접 공유
def image_roots():
    def alone(name, path, kind="image"):
        h, z, _ = stage(name, dev=False)
        c = dcard(h, path, kind)
        chk(f"전제({name}): {kind} 카드 = 구역 위 · 뿌리 = {path[len(W()):]}", c["zoneId"] == z.id and c["rootPath"] == path, (c["zoneId"], c["rootPath"]))
        return h

    alone("img-in-link", f"{S()}/in_img.png")
    table("이미지 카드(안 링크 파일 하나): 그 파일 보기", X4("ok", "ok", "ok"), lambda u: dpath(u, "file", E.dev, path=f"{S()}/in_img.png")[0])
    table("이미지 카드(안 링크): 다른 밖 링크 보기", X4(404, 404, 404), lambda u: dpath(u, "file", E.dev, path=f"{S()}/out_img.png")[0])

    h = alone("img-out-link", f"{S()}/out_img.png")
    table("이미지 카드가 밖 링크 하나(주인이 그 파일을 직접 공유): 보기 = 됨", X4("ok", "ok", "ok"), lambda u: dpath(u, "file", E.dev, path=f"{S()}/out_img.png")[0])
    table("그 카드만으로 같은 원본 폴더의 다른 파일은 못 봄", X4(404, 404, 404), lambda u: dpath(u, "file", E.dev, path=f"{S()}/out_dir/secret.png")[0])
    dcard(h, S())
    table("같은 탁자에 폴더 카드도 있으면 바깥쪽 뿌리로 확인 -> 밖 링크 이미지 404", X4(404, 404, 404), lambda u: dpath(u, "file", E.dev, path=f"{S()}/out_img.png")[0])

    h, z, _ = stage("dir-out-link", dev=False)
    dcard(h, f"{S()}/out_dir")
    table("주인이 밖 링크 폴더를 직접 카드로 공유(그 카드뿐): 목록 = 됨", X4("ok", "ok", "ok"), lambda u: dpath(u, "dir", E.dev, path=f"{S()}/out_dir")[0])
    table("그 카드에서 원본 아래 파일 probe = 됨", X4("ok", "ok", "ok"), lambda u: dpath(u, "file/probe", E.dev, path=f"{S()}/out_dir/secret.txt")[0])
    table("그 카드로 링크 옆 파일은 못 봄", X4(404, 404, 404), lambda u: dpath(u, "file/probe", E.dev, path=f"{S()}/a.txt")[0])
    dcard(h, S())
    s = dpath("B", "dir", E.dev, path=f"{S()}/out_dir")[0]
    note(f"주인이 share 카드와 그 안의 밖 링크 폴더 카드를 함께 공유하면 B의 링크 목록 = {s} (바깥쪽 뿌리로 확인하는 결정 — 원본 폴더를 직접 카드로 열면 공유됨)")
    dcard(h, f"{W()}/outside")
    table("원본 폴더를 직접 카드로 열면 원본 경로로는 됨", X4("ok", "ok", "ok"), lambda u: dpath(u, "dir", E.dev, path=f"{W()}/outside")[0])


# ============================================================ 접속 안 한 인스턴스: 확인할 worker가 없으니 방문자의 카드 열기를 거절
def offline():
    h, z, cd = stage("link-offline")
    key = E.instkey
    E.stop_worker()
    gone = wait_until(lambda: dpath("A", "dir", E.dev, path=S())[0] == 409, 10)
    chk("전제: worker를 끄면 접속 중이 아님(409)", gone, "")

    def op(u, p, kind="device"):
        return openc(h, c=U(u), kind=kind, nodeId=E.dev, instance=key, path=p, parentId=cd["id"])

    def count():
        return len(Z.board_of(E.A, h)["cards"])

    cases = [("안 폴더", "sub", "device"), ("밖 링크 폴더", "out_dir", "device"), ("밖 링크 이미지", "out_img.png", "image"), ("밖 링크 영상", "out_vid.mp4", "video")]
    before = count()
    for nm, p, kind in cases:
        for u in "CD":
            s, b = op(u, f"{S()}/{p}", kind)
            chk(f"[새는 곳] 장비 꺼짐: {u}의 새 카드 열기({nm}) = 409",s == 409 and "장비가 접속해 있지 않습니다" in json.dumps(b, ensure_ascii=False), (s, b))
    s = op("B", f"{S()}/sub")[0]
    chk("장비 꺼짐: B(보기)의 열기는 지금처럼 403", s == 403, s)
    s = op("C", f"{W()}/outside")[0]
    chk("장비 꺼짐: 글자로 뿌리 밖인 경로는 지금처럼 403", s == 403, s)
    chk("거절된 열기는 카드를 만들지 않음", count() == before, (before, count()))
    for nm, p, kind in cases:
        s, b = op("A", f"{S()}/{p}", kind)
        chk(f"장비 꺼짐: 주인의 {nm} 카드 열기 = 됨(뿌리 = 연 자리)", s == 201 and b["rootPath"] == f"{S()}/{p}", (s, b))
        if s == 201:
            closec(b["id"])  # 주인이 연 카드는 그 자리를 공유하므로 아래 확인에 끼지 않게 닫음
    E.start_worker()
    chk("전제: worker 다시 접속(같은 인스턴스)", E.instkey == key, (E.instkey, key))
    s, b = op("C", f"{S()}/sub")
    chk("다시 접속하면 C의 안 폴더 열기 = 됨", s == 201 and b["rootPath"] == f"{S()}/sub", (s, b))
    s = op("C", f"{S()}/out_dir")[0]
    chk("[새는 곳] 다시 접속 뒤 C의 밖 링크 폴더 열기 = 404", s == 404, s)
    closec(cd["id"])
    s = dpath("B", "dir", E.dev, path=f"{S()}/out_dir")[0]
    chk("[새는 곳] 주인이 원래 카드를 닫은 뒤에도 B의 밖 링크 목록 = 404", s == 404, s)


GROUPS = [("list", "목록·자동완성", [listing]), ("read", "보기·내려받기·묶어 받기", [reading]), ("exec", "실행", [executing]), ("write", "올리기·전송", [writing]),
          ("open", "방문자 카드 열기", [opening]), ("image", "파일 뿌리·직접 공유", [image_roots]), ("offline", "접속 끊김", [offline])]


def main():
    if subprocess.run(["ss", "-ltn", f"sport = :{Z.PORT}"], capture_output=True, text=True).stdout.count("LISTEN"):
        sys.exit(f"{Z.PORT} 사용 중")
    t0 = time.time()
    times = {}
    try:
        Z.build("supervisor")
        E.prepare()
        E.start_supervisor()
        E.setup()
        for key, title, fns in GROUPS:
            if Z.ONLY and key not in Z.ONLY:
                continue
            Z.GROUP[0] = title
            print(f"\n[{title}]", flush=True)
            g0 = time.time()
            for fn in fns:
                try:
                    fn()
                except Exception as e:
                    tb = traceback.extract_tb(e.__traceback__)[-1]
                    chk(f"{fn.__name__} 실행 중 예외", False, f"{e!r} (줄 {tb.lineno})")
            times[title] = time.time() - g0
        Z.GROUP[0] = "전체"
        print("\n[전체]", flush=True)
        chk("시험 내내 서버 오류(5xx) 응답이 한 번도 없었음", not Z.SERVER_ERRORS, Z.SERVER_ERRORS[:5])
        Z.print_table()
        lines = [l for l in Path(E.log).read_text(errors="replace").splitlines() if "panic" in l.lower()]
        print(f"\nsupervisor 로그 panic 줄 {len(lines)}개(거절 응답도 panic 경로를 씀)")
        print("묶음별 걸린 시간: " + " · ".join(f"{k} {v:.0f}초" for k, v in times.items()))
        print(f"걸린 시간 {time.time() - t0:.0f}초")
    finally:
        try:
            if E.proc:
                kill_runs()
        except Exception as e:
            print("process 정리 실패:", e)
        E.cleanup()
        print(f"정리: 남은 프로세스 {E.leftovers()}개", flush=True)
        if Z.BIN_DIR[0] and not os.environ.get("KEEP"):
            shutil.rmtree(Z.BIN_DIR[0], ignore_errors=True)
    sys.exit(1 if any(r[2] == "FAIL" for r in Z.RESULTS) else 0)


if __name__ == "__main__":
    main()
