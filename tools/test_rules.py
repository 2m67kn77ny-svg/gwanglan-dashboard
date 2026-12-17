#!/usr/bin/env python3
"""광랜 대시보드 접속 로그 RTDB 보안 규칙 테스트 (비인증 REST 요청)."""
import json, time, urllib.request, urllib.error

BASE = "https://gwanglan-9112a-default-rtdb.firebaseio.com"


def req(method, path, data=None):
    url = BASE + path
    body = None if data is None else json.dumps(data).encode()
    r = urllib.request.Request(url, data=body, method=method)
    if body is not None:
        r.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(r, timeout=20) as resp:
            raw = resp.read().decode() or ""
            return resp.status, (json.loads(raw) if raw.strip() else None)
    except urllib.error.HTTPError as e:
        raw = e.read().decode() or ""
        try:
            j = json.loads(raw)
            err = j.get("error", raw)
        except Exception:
            err = raw
        return e.code, err


results = []


def check(name, got_ok, detail=""):
    results.append((name, got_ok, detail))
    print(("PASS " if got_ok else "FAIL ") + name + ("  " + str(detail) if detail else ""))


now_ms = int(time.time() * 1000)

# 1. 정상 로그 POST (at = 서버 시각)
log = {
    "id": "TESTLOG1" + str(now_ms)[-6:],
    "acct": "myungin",
    "label": "명인정보통신",
    "at": {".sv": "timestamp"},
    "ev": "login",
    "page": "index",
    "device": "PC",
}
st, body = req("POST", "/auth/logs.json", log)
check("정상 로그 POST 허용", st == 200 and isinstance(body, dict), (st, body))
test_key = (body or {}).get("name") if isinstance(body, dict) else None
print("   생성 키:", test_key)

# 2. 저장된 로그 확인 (at 이 숫자로 저장됐는지)
st, body = req("GET", "/auth/logs/%s.json" % test_key)
check("저장된 로그 조회", st == 200 and isinstance(body, dict) and isinstance(body.get("at"), (int, float)), (st, body))

# 3. 기존 로그 덮어쓰기(PUT) 거부
st, body = req("PUT", "/auth/logs/%s.json" % test_key, dict(log, ev="visit"))
check("기존 로그 덮어쓰기 거부", st == 401, (st, body))

# 4. 기존 로그 삭제 거부
st, body = req("DELETE", "/auth/logs/%s.json" % test_key)
check("기존 로그 삭제 거부", st == 401, (st, body))

# 5. 잘못된 ev 거부
st, body = req("POST", "/auth/logs.json", dict(log, id="BAD" + str(now_ms)[-6:], ev="hack"))
check("허용되지 않은 ev 거부", st == 401, (st, body))

# 6. label 누락 거부
bad = dict(log, id="NOLABEL" + str(now_ms)[-6:])
bad.pop("label")
st, body = req("POST", "/auth/logs.json", bad)
check("label 누락 거부", st == 401, (st, body))

# 7. id 형식 위반(공백·특수문자) 거부
st, body = req("POST", "/auth/logs.json", dict(log, id="BAD ID!"))
check("id 형식 위반 거부", st == 401, (st, body))

# 8. 과거 at(2일 전) 거부
st, body = req("POST", "/auth/logs.json", dict(log, id="OLDAT" + str(now_ms)[-6:], at=now_ms - 2 * 86400000))
check("과거(2일 전) at 거부", st == 401, (st, body))

# 9. lastLogin 정상 PUT
st, body = req("PUT", "/auth/lastLogin/myungin.json", {
    "at": {".sv": "timestamp"}, "ev": "login", "page": "index", "device": "PC", "label": "명인정보통신"})
check("lastLogin PUT 허용", st == 200, (st, body))

# 10. lastLogin 추가 필드 거부
st, body = req("PUT", "/auth/lastLogin/myungin.json", {
    "at": now_ms, "ev": "login", "label": "명인정보통신", "ip": "1.2.3.4"})
check("lastLogin 알 수 없는 필드 거부", st == 401, (st, body))

# 11. lastLogin 삭제 거부
st, body = req("DELETE", "/auth/lastLogin/myungin.json")
check("lastLogin 삭제 거부", st == 401, (st, body))

# 12. lastLogin 빈 값 거부
st, body = req("PUT", "/auth/lastLogin/hananet.json", {"at": now_ms, "ev": "login"})
check("lastLogin label 누락 거부", st == 401, (st, body))

# 13. hashes 규칙 유지 확인 (유효 해시 쓰기/지우기)
st, body = req("PUT", "/auth/hashes/rulestest.json", "abc123")
check("변경 해시 쓰기 허용(기존 규칙 유지)", st == 200, (st, body))
st, body = req("PUT", "/auth/hashes/rulestest.json", "not-a-hash!!")
check("형식 아닌 해시 거부", st == 401, (st, body))
st, body = req("DELETE", "/auth/hashes/rulestest.json")
check("해시 노드 삭제 허용(원복)", st == 200, (st, body))

# 14. 루트 쓰기 차단 유지
st, body = req("PUT", "/snapshot/date.json", "2026-12-17")
check("스냅샷 쓰기 차단 유지", st == 401, (st, body))

print("\n=== 요약 ===")
bad = [r for r in results if not r[1]]
print("총 %d건, 실패 %d건" % (len(results), len(bad)))
print("테스트 로그 키:", test_key)
