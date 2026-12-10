#!/usr/bin/env python3
# push.py의 도움 파일 — 가짜 푸시 서버(http.server) · 구독 키쌍 · RFC 8291(aes128gcm) 복호 · VAPID(RFC 8292) 확인 · -vapid 출력 해석
# zones.py를 import하지 않아 혼자 시험해 볼 수 있다(서버·DB 없이). python cryptography가 없으면 키는 openssl로 만들고 복호·서명 확인은 못 한다(HAVE_CRYPTO = False)
import base64, json, os, re, subprocess, threading, time, urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from types import SimpleNamespace

try:
    from cryptography.exceptions import InvalidSignature
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.asymmetric.utils import encode_dss_signature
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.hkdf import HKDF

    HAVE_CRYPTO = True
except ImportError:
    HAVE_CRYPTO = False


def b64u(b):
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def b64d(s):
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


# ============================================================ 구독 키쌍 · 복호
def _openssl_pair():
    # cryptography가 없을 때: 키만 만든다(공개키 65바이트 = SPKI DER의 끝)
    der = subprocess.run(["openssl", "ecparam", "-name", "prime256v1", "-genkey", "-noout", "-outform", "DER"], capture_output=True, check=True).stdout
    spki = subprocess.run(["openssl", "ec", "-inform", "DER", "-pubout", "-outform", "DER"], input=der, capture_output=True, check=True).stdout
    return None, spki[-65:]


class Sub:
    # 브라우저 구독 하나: 가짜 푸시 서버 주소(endpoint) + 진짜 모양의 p256dh(65바이트 P-256 공개키)·auth(16바이트)
    def __init__(self, name, port):
        self.name = name
        self.path = f"/sub/{name}"
        self.endpoint = f"http://127.0.0.1:{port}{self.path}"
        self.auth = os.urandom(16)
        if HAVE_CRYPTO:
            self.priv = ec.generate_private_key(ec.SECP256R1())
            self.pub = self.priv.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
        else:
            self.priv, self.pub = _openssl_pair()

    def body(self, **over):
        # PUT /push/subscription 본문. over로 칸을 바꿔 틀린 모양을 만든다
        b = {"endpoint": self.endpoint, "keys": {"p256dh": b64u(self.pub), "auth": b64u(self.auth)}}
        b.update(over)
        return b

    def decrypt(self, body):
        # RFC 8291: 본문 = salt(16) | rs(4) | idlen(1) | keyid(= 서버 공개키) | 암호문 레코드들
        if not HAVE_CRYPTO:
            raise RuntimeError("python cryptography가 없어 복호 못 함")
        salt, rs, idlen = body[:16], int.from_bytes(body[16:20], "big"), body[20]
        as_pub, data = body[21 : 21 + idlen], body[21 + idlen :]
        peer = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), as_pub)
        secret = self.priv.exchange(ec.ECDH(), peer)
        ikm = HKDF(hashes.SHA256(), 32, self.auth, b"WebPush: info\0" + self.pub + as_pub).derive(secret)
        cek = HKDF(hashes.SHA256(), 16, salt, b"Content-Encoding: aes128gcm\0").derive(ikm)
        nonce = HKDF(hashes.SHA256(), 12, salt, b"Content-Encoding: nonce\0").derive(ikm)
        out, seq = b"", 0
        for i in range(0, len(data), rs):
            n = (int.from_bytes(nonce, "big") ^ seq).to_bytes(12, "big")
            pt = AESGCM(cek).decrypt(n, data[i : i + rs], None)
            j = len(pt) - 1
            while j >= 0 and pt[j] == 0:  # 끝의 0 채움을 걷고 구분 바이트(마지막 레코드 = 2)를 뗌
                j -= 1
            out += pt[:j]
            seq += 1
            if pt[j] == 2:
                break
        return out

    def message(self, call):
        # 가짜 서버가 받은 요청 하나를 복호해 JSON으로
        return json.loads(self.decrypt(call.body))


# ============================================================ VAPID(RFC 8292)
def vapid_lines(text):
    # -vapid 출력 해석 한 곳. 가정: "VAPID_PUBLIC=…"·"VAPID_PRIVATE=…" 두 줄(로그 머리말이 붙어도 됨).
    # 이름 없는 토큰 두 줄이면 긴 쪽(65바이트 공개키)이 공개키. 못 읽으면 None
    kv = {}
    for line in text.splitlines():
        m = re.search(r"(VAPID_PUBLIC|VAPID_PRIVATE)\s*=\s*[\"']?([A-Za-z0-9_-]+)", line)
        if m:
            kv[m.group(1)] = m.group(2)
    if "VAPID_PUBLIC" in kv and "VAPID_PRIVATE" in kv:
        return kv["VAPID_PUBLIC"], kv["VAPID_PRIVATE"]
    bare = [l.strip() for l in text.splitlines() if re.fullmatch(r"[A-Za-z0-9_-]{40,}", l.strip())]
    if len(bare) == 2:
        pub, priv = sorted(bare, key=len, reverse=True)
        return pub, priv
    return None


def new_vapid():
    # supervisor -vapid가 아직 없을 때의 대체: 같은 모양의 키쌍(공개 65바이트 · 비밀 32바이트, base64url)을 직접 만든다
    k = ec.generate_private_key(ec.SECP256R1())
    pub = k.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    return b64u(pub), b64u(k.private_numbers().private_value.to_bytes(32, "big"))


def vapid_shape_ok(pub, priv):
    # 공개키 = 압축 안 한 P-256 점 65바이트(첫 바이트 4) · 비밀키 = 32바이트
    try:
        p, s = b64d(pub), b64d(priv)
    except Exception:
        return False
    return len(p) == 65 and p[0] == 4 and len(s) == 32


def vapid_problems(header, public_b64, endpoint, subject):
    # Authorization 헤더("vapid t=<jwt>, k=<공개키>")의 서명·claim 확인 -> 문제 목록(빈 목록 = 맞음)
    m = re.match(r"(?i)\s*vapid\s+(.*)$", header or "")
    if not m:
        return ["vapid로 시작하지 않음"]
    kv = dict(re.findall(r"(\w+)=([^,\s]+)", m.group(1)))
    jwt, k = kv.get("t"), kv.get("k")
    if not jwt:
        return ["t=(JWT) 없음"]
    out = []
    if k is not None and k != public_b64:
        out.append("k가 VAPID_PUBLIC과 다름")
    try:
        head_s, pay_s, sig_s = jwt.split(".")
        head, claims, sig = json.loads(b64d(head_s)), json.loads(b64d(pay_s)), b64d(sig_s)
    except Exception as e:
        return out + [f"JWT 해석 실패 {e!r}"]
    u = urllib.parse.urlsplit(endpoint)
    if head.get("alg") != "ES256":
        out.append(f"alg = {head.get('alg')}")
    if claims.get("aud") != f"{u.scheme}://{u.netloc}":
        out.append(f"aud = {claims.get('aud')}")
    exp = claims.get("exp")
    if not isinstance(exp, (int, float)) or not time.time() < exp <= time.time() + 86400 + 120:
        out.append(f"exp = {exp}")
    bare = lambda s: re.sub(r"^(mailto:)+", "", s or "")  # webpush-go는 Subscriber 앞에 mailto:를 또 붙인다(실측) — 접두어는 무시
    if bare(claims.get("sub")) != bare(subject):
        out.append(f"sub = {claims.get('sub')}")
    if HAVE_CRYPTO:
        try:
            pub = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), b64d(public_b64))
            if len(sig) != 64:
                raise InvalidSignature()
            pub.verify(encode_dss_signature(int.from_bytes(sig[:32], "big"), int.from_bytes(sig[32:], "big")), f"{head_s}.{pay_s}".encode(), ec.ECDSA(hashes.SHA256()))
        except InvalidSignature:
            out.append("서명이 VAPID_PUBLIC으로 안 맞음")
    return out


# ============================================================ 가짜 푸시 서버
class Fake:
    # 127.0.0.1:port 에서 POST를 받아 기록하고, 경로마다 정한 상태 코드(기본 201)를 돌려준다
    def __init__(self, port):
        self.port = port
        self.lock = threading.Lock()
        self.calls = []
        self.status = {}
        self.httpd = None

    def start(self):
        outer = self

        class H(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def do_POST(self):
                n = int(self.headers.get("Content-Length") or 0)
                body = self.rfile.read(n) if n else b""
                path = self.path.split("?")[0]
                with outer.lock:
                    outer.calls.append(SimpleNamespace(t=time.time(), path=path, headers={k.lower(): v for k, v in self.headers.items()}, body=body))
                    code = outer.status.get(path, 201)
                self.send_response(code)
                self.send_header("Content-Length", "0")
                self.end_headers()

            def log_message(self, *a):
                pass

        self.httpd = ThreadingHTTPServer(("127.0.0.1", self.port), H)
        self.httpd.daemon_threads = True
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()

    def stop(self):
        if self.httpd:
            self.httpd.shutdown()
            self.httpd.server_close()
            self.httpd = None

    def reset(self):
        with self.lock:
            self.calls.clear()
            self.status.clear()

    def reqs(self, path):
        with self.lock:
            return [c for c in self.calls if c.path == path]

    def total(self):
        with self.lock:
            return len(self.calls)

    def wait(self, path, n, timeout=3.0):
        # 응답 뒤에 따로 나가는 전송을 최대 timeout초(0.05초 간격) 기다려 path가 n번 이상 받았는지
        end = time.time() + timeout
        while time.time() < end:
            if len(self.reqs(path)) >= n:
                return True
            time.sleep(0.05)
        return len(self.reqs(path)) >= n

    def quiet(self, path, n, wait=0.8):
        # wait초 기다려도 path가 n번에서 안 늘어나는지(받으면 안 되는 쪽 확인)
        time.sleep(wait)
        return len(self.reqs(path)) == n
