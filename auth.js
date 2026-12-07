/* 광랜 대시보드 — 아이디·비밀번호 로그인 / 계정별 권한 (index.html · sales.html 공용)
 *
 * 계정
 *   admin   / 1120 : 관리자 — 작업현황 전체 권역 + 정산현황 전체
 *   myungin / 1234 : 명인정보통신 — 작업현황 서부 전체 + 정산현황 명인정보통신만
 *   hananet / 1234 : 하나넷       — 작업현황 서부 전체 + 정산현황 하나넷만
 *   viewer  / 1123 : 작업현황 전용(기존 호환) — 정산현황 없음
 *
 * 기존 사용 습관 호환: 아이디를 비우고 비밀번호만 넣어도 1120(관리자)·1123(작업현황 전용)은 열린다.
 * 1234는 myungin·hananet 두 계정이 함께 쓰므로 아이디가 필요하다.
 */
(function (w) {
  "use strict";

  var GATE_KEY = "gl_ok";     /* 기존 키: "1"이면 로그인 */
  var ROLE_KEY = "gl_role";   /* full | vendor | jobs */
  var ACCT_KEY = "gl_acct";   /* admin | myungin | hananet | viewer */

  /* 비밀번호는 화면에 그대로 두지 않도록 FNV-1a 해시로 비교한다(기존 방식 유지). */
  function passHash(s) {
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul ? Math.imul(h, 16777619) : (h * 16777619);
    }
    return (h >>> 0).toString(16);
  }

  var ACCOUNTS = {
    admin:   { h: "1529d75d", label: "관리자",        role: "full",   region: null,   vendors: null },
    myungin: { h: "fdc422fd", label: "명인정보통신",  role: "vendor", region: "서부", vendors: ["명인정보통신"] },
    hananet: { h: "fdc422fd", label: "하나넷",        role: "vendor", region: "서부", vendors: ["하나넷(서부)", "하나넷서부", "하나넷"] },
    viewer:  { h: "1229d2a4", label: "작업현황 전용", role: "jobs",   region: null,   vendors: null }
  };
  var H_ADMIN = ACCOUNTS.admin.h;   /* 1120 */
  var H_JOBS = ACCOUNTS.viewer.h;   /* 1123 */
  var H_SHARED = ACCOUNTS.myungin.h; /* 1234 — 아이디 없이는 어느 협력사인지 알 수 없음 */

  function norm(s) { return String(s == null ? "" : s).replace(/\s+/g, "").toLowerCase(); }

  function describe(id) {
    var a = ACCOUNTS[id];
    if (!a) return null;
    return {
      id: id,
      label: a.label,
      role: a.role,
      region: a.region || "",
      vendors: a.vendors ? a.vendors.slice() : null
    };
  }

  function save(id) {
    var a = ACCOUNTS[id];
    try {
      w.localStorage.setItem(GATE_KEY, "1");
      w.localStorage.setItem(ROLE_KEY, a.role);
      w.localStorage.setItem(ACCT_KEY, id);
    } catch (e) {}
  }

  /* 저장된 세션 → 계정 정보. 예전 세션(gl_acct 없음)은 gl_role 로 복원한다. */
  function session() {
    try {
      if (w.localStorage.getItem(GATE_KEY) !== "1") return null;
      var id = w.localStorage.getItem(ACCT_KEY);
      if (!ACCOUNTS[id]) id = (w.localStorage.getItem(ROLE_KEY) === "jobs") ? "viewer" : "admin";
      return describe(id);
    } catch (e) { return null; }
  }

  function logout() {
    try {
      w.localStorage.removeItem(GATE_KEY);
      w.localStorage.removeItem(ROLE_KEY);
      w.localStorage.removeItem(ACCT_KEY);
    } catch (e) {}
  }

  /* 아이디·비밀번호 검사만 (세션 저장 없음) → {ok:true, account} | {ok:false, msg} */
  function check(id, pw) {
    var uid = norm(id);
    var p = norm(pw);
    if (!p) return { ok: false, msg: "비밀번호를 입력해 주세요" };

    var key = uid;
    if (!key) {
      /* 아이디 없이 비밀번호만 — 기존 사용 습관 호환 */
      var hp = passHash(p);
      if (hp === H_JOBS) key = "viewer";
      else if (hp === H_ADMIN) key = "admin";
      else if (hp === H_SHARED) return { ok: false, msg: "아이디를 함께 입력해 주세요 (myungin · hananet)" };
      else return { ok: false, msg: "아이디와 비밀번호를 입력해 주세요" };
    }

    var a = ACCOUNTS[key];
    if (!a || a.h !== passHash(p)) return { ok: false, msg: "아이디 또는 비밀번호가 맞지 않습니다" };
    return { ok: true, account: describe(key) };
  }

  /* 검사 후 세션 저장까지 — 로그인 */
  function login(id, pw) {
    var r = check(id, pw);
    if (r.ok) save(r.account.id);
    return r;
  }

  /* 협력사명 표기 흔들림 대응: "하나넷(서부)" = "하나넷서부" = "하나넷 " */
  function normVendor(v) {
    return norm(String(v || "").replace(/\([^)]*\)/g, ""));
  }
  /* 계정 vendors 목록에 해당 협력사명이 들어가는지(접두 일치 포함) */
  function vendorAllowed(v, vendors) {
    if (!vendors || !vendors.length) return true;
    var n = normVendor(v);
    for (var i = 0; i < vendors.length; i++) {
      var t = normVendor(vendors[i]);
      if (!t) continue;
      if (n === t) return true;
      if (n.indexOf(t) === 0 || t.indexOf(n) === 0) return true;
    }
    return false;
  }

  w.LGAuth = {
    login: login,
    check: check,
    enter: function (id) { if (ACCOUNTS[id]) save(id); },
    session: session,
    logout: logout,
    vendorAllowed: vendorAllowed,
    label: function (id) { var a = ACCOUNTS[id]; return a ? a.label : ""; }
  };
})(window);
