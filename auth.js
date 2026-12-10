/* 광랜 대시보드 — 아이디·비밀번호 로그인 / 계정별 권한 / 비밀번호 변경 (index.html · sales.html 공용)
 *
 * 계정 (기본 비밀번호)
 *   admin    / 1120 : 관리자        — 작업현황 전체 권역 + 정산현황 전체
 *   myungin  / 0101 : 명인정보통신   — 작업현황 서부 전체 + 정산현황 명인정보통신만
 *   hananet  / 1234 : 하나넷        — 작업현황 서부 전체 + 정산현황 하나넷만
 *   viewer   / 1123 : 작업현황 전용(기존 호환) — 정산현황 없음
 *   itvalley / 4821 : 아이티밸리(중부)  · towiznet / 3957 : 투위즈넷(중부)   · itg     / 6148 : 아이티지(중부)
 *   seokyung / 7294 : 서경네트웍스(대구) · entwonwoo / 5382 : 이엔티원우(대구) · datarex / 8416 : 데이타렉스(대구)
 *   seojeon  / 2765 : 서전텔콤(부산)   · shinsung / 9153 : 신성아이시티(부산) · shtelecom / 6439 : 에스에이치텔레콤(부산)
 *
 * 기존 사용 습관 호환: 아이디를 비우고 비밀번호만 넣어도 1120(관리자)·1123(작업현황 전용)은 열린다.
 * 1234는 하나넷 전용이지만 기존 습관대로 아이디를 함께 넣어야 한다.
 *
 * 비밀번호 변경: 여기 기본 해시를 고치지 않고 Firebase RTDB `/auth/hashes/{아이디}.json` 에 바뀐 해시만 저장한다.
 * 페이지 로드·로그인 때마다 `/auth/hashes.json` 을 읽어 기본 해시를 덮어쓰므로(실패하면 localStorage 캐시 →
 * 기본값 순서로 폴백) 다른 기기에서 바꾼 비밀번호도 바로 적용된다. 기본값과 같아지면 해당 노드를 지운다.
 */
(function (w) {
  "use strict";

  var GATE_KEY = "gl_ok";     /* 기존 키: "1"이면 로그인 */
  var ROLE_KEY = "gl_role";   /* full | vendor | jobs */
  var ACCT_KEY = "gl_acct";   /* 계정 아이디 */
  var HASH_CACHE_KEY = "gl_hashes";  /* RTDB에서 읽은 변경 해시 캐시(오프라인 폴백) */
  var HASHES_URL = "https://gwanglan-9112a-default-rtdb.firebaseio.com/auth/hashes.json";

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
    /* 관리자 · 서부 */
    admin:     { h: "1529d75d", label: "관리자",          role: "full",   region: null,   vendors: null },
    myungin:   { h: "d718a29d", label: "명인정보통신",    role: "vendor", region: "서부", vendors: ["명인정보통신"] },
    hananet:   { h: "fdc422fd", label: "하나넷",          role: "vendor", region: "서부", vendors: ["하나넷(서부)", "하나넷서부", "하나넷"] },
    viewer:    { h: "1229d2a4", label: "작업현황 전용",   role: "jobs",   region: null,   vendors: null },
    /* 중부 */
    itvalley:  { h: "b7776428", label: "아이티밸리",      role: "vendor", region: "중부", vendors: ["아이티밸리"] },
    towiznet:  { h: "864b6e91", label: "투위즈넷",        role: "vendor", region: "중부", vendors: ["투위즈넷"] },
    itg:       { h: "8fc69dc4", label: "아이티지",        role: "vendor", region: "중부", vendors: ["아이티지"] },
    /* 대구 */
    seokyung:  { h: "1cb381c1", label: "서경네트웍스",    role: "vendor", region: "대구", vendors: ["서경네트웍스"] },
    entwonwoo: { h: "6c376013", label: "이엔티원우",      role: "vendor", region: "대구", vendors: ["이엔티원우"] },
    datarex:   { h: "955efb3a", label: "데이타렉스",      role: "vendor", region: "대구", vendors: ["데이타렉스"] },
    /* 부산 */
    seojeon:   { h: "7759977f", label: "서전텔콤",        role: "vendor", region: "부산", vendors: ["서전텔콤", "서전", "서전텔콤_가림막"] },
    shinsung:  { h: "a9d7f117", label: "신성아이시티",    role: "vendor", region: "부산", vendors: ["신성아이시티"] },
    shtelecom: { h: "31d547ff", label: "에스에이치텔레콤", role: "vendor", region: "부산", vendors: ["에스에이치텔레콤"] }
  };

  /* 코드에 적힌 기본 해시(비밀번호 변경으로 덮어쓰기 전 값) */
  var BASE_H = (function () {
    var o = {};
    for (var k in ACCOUNTS) { if (Object.prototype.hasOwnProperty.call(ACCOUNTS, k)) o[k] = ACCOUNTS[k].h; }
    return o;
  })();

  function norm(s) { return String(s == null ? "" : s).replace(/\s+/g, "").toLowerCase(); }

  /* ── RTDB에 저장된 변경 해시 ───────────────────────────────────────── */
  var REMOTE = {};          /* { id: hash } — RTDB(또는 캐시)에서 읽은 변경분 */
  var remoteLoaded = false; /* RTDB에서 한 번이라도 읽었는지 */
  var loadPromise = null;

  function validHash(v) { return typeof v === "string" && /^[0-9a-f]{1,16}$/.test(v); }

  /* 기본 해시로 되돌린 뒤 오버라이드만 덮어쓴다(원격에서 지운 값도 기본으로 복귀). */
  function setOverrides(map) {
    REMOTE = {};
    for (var id in ACCOUNTS) { if (Object.prototype.hasOwnProperty.call(ACCOUNTS, id)) ACCOUNTS[id].h = BASE_H[id]; }
    if (!map || typeof map !== "object") return;
    for (var k in map) {
      if (!Object.prototype.hasOwnProperty.call(ACCOUNTS, k)) continue;
      if (!validHash(map[k])) continue;
      ACCOUNTS[k].h = map[k];
      REMOTE[k] = map[k];
    }
  }

  function readCache() {
    try { var s = w.localStorage.getItem(HASH_CACHE_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; }
  }
  function writeCache(map) {
    try { w.localStorage.setItem(HASH_CACHE_KEY, JSON.stringify(map || {})); } catch (e) {}
  }

  function hashesNodeUrl(id) {
    return HASHES_URL.replace(/\/hashes\.json$/, "/hashes/" + encodeURIComponent(id) + ".json");
  }

  /* RTDB /auth/hashes.json 읽기 — 실패하면 reject(호출부에서 캐시·기본값 폴백) */
  function fetchHashes(ms) {
    if (typeof w.fetch !== "function") return Promise.reject(new Error("no-fetch"));
    var ctrl = null, timer = null;
    var opts = { cache: "no-store", headers: { Accept: "application/json" } };
    try {
      if (typeof w.AbortController === "function") {
        ctrl = new w.AbortController();
        opts.signal = ctrl.signal;
        timer = w.setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, ms || 5000);
      }
    } catch (e) { ctrl = null; }
    var done = function () { if (timer) { try { w.clearTimeout(timer); } catch (e) {} } };
    return w.fetch(HASHES_URL + "?t=" + (new Date()).getTime(), opts).then(function (r) {
      done();
      if (!r || !r.ok) throw new Error("HTTP " + (r && r.status));
      return r.json();
    }, function (e) { done(); throw e; }).then(function (m) {
      setOverrides(m);
      writeCache(REMOTE);
      return m || {};
    });
  }

  /* 페이지 로드·로그인 때 호출. force=false 면 진행 중/완료된 요청을 재사용한다. */
  function loadHashes(force) {
    if (loadPromise && !force) return loadPromise;
    loadPromise = fetchHashes(5000).then(function (m) {
      remoteLoaded = true;
      return true;
    }, function () {
      if (!remoteLoaded) {
        var c = readCache();
        if (c && typeof c === "object") setOverrides(c);
      }
      return false;
    });
    return loadPromise;
  }

  /* 변경 해시 저장: 기본값으로 돌아갔으면 노드를 지우고, 아니면 PUT */
  function saveHash(id, hash) {
    if (typeof w.fetch !== "function") return Promise.reject(new Error("no-fetch"));
    var toBase = (hash === BASE_H[id]);
    var opts = toBase
      ? { method: "DELETE", cache: "no-store" }
      : { method: "PUT", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(hash) };
    return w.fetch(hashesNodeUrl(id), opts).then(function (r) {
      if (!r || !r.ok) throw new Error("HTTP " + (r && r.status));
      if (toBase) delete REMOTE[id]; else REMOTE[id] = hash;
      setOverrides(REMOTE);
      writeCache(REMOTE);
      return true;
    });
  }

  /* ── 계정 정보 / 세션 ─────────────────────────────────────────────── */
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
      /* 아이디 없이 비밀번호만 — 기존 사용 습관 호환(바뀐 비밀번호도 현재 해시로 판정) */
      var hp = passHash(p);
      if (hp === ACCOUNTS.viewer.h) key = "viewer";
      else if (hp === ACCOUNTS.admin.h) key = "admin";
      else if (hp === ACCOUNTS.hananet.h) return { ok: false, msg: "아이디를 함께 입력해 주세요 (hananet)" };
      else return { ok: false, msg: "아이디와 비밀번호를 입력해 주세요" };
    }

    var a = ACCOUNTS[key];
    if (!a || a.h !== passHash(p)) return { ok: false, msg: "아이디 또는 비밀번호가 맞지 않습니다" };
    return { ok: true, account: describe(key) };
  }

  /* 검사 후 세션 저장까지 — 로그인(동기, 코드에 적힌 현재 해시 기준) */
  function login(id, pw) {
    var r = check(id, pw);
    if (r.ok) save(r.account.id);
    return r;
  }

  /* 다른 기기에서 바꾼 비밀번호까지 반영해 검사 — RTDB 해시를 먼저 읽는다 */
  function checkAsync(id, pw) {
    if (!norm(pw)) return Promise.resolve({ ok: false, msg: "비밀번호를 입력해 주세요" });
    return loadHashes(true).then(function () { return check(id, pw); });
  }

  function loginAsync(id, pw) {
    return checkAsync(id, pw).then(function (r) {
      if (r.ok) save(r.account.id);
      return r;
    });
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

  /* ── 비밀번호 변경 모달 (index.html · sales.html 공용) ─────────────── */
  var MODAL_CSS = [
    ".lgpw-ov{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(4,8,14,.62);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px)}",
    ".lgpw{width:100%;max-width:344px;box-sizing:border-box;background:var(--card,#141b25);color:var(--ink,#e8eef6);border:1px solid var(--line,#233040);border-radius:16px;box-shadow:0 22px 60px rgba(0,0,0,.55);padding:18px 18px 16px;font-family:inherit;line-height:1.45}",
    ".lgpw h2{margin:0 0 3px;font-size:16px;font-weight:800;letter-spacing:-.02em}",
    ".lgpw .sub{margin:0 0 4px;font-size:12px;font-weight:600;color:var(--sub,#8b98a9)}",
    ".lgpw label{display:block;margin:12px 0 5px;font-size:11.5px;font-weight:800;color:var(--sub,#8b98a9)}",
    ".lgpw input{display:block;width:100%;box-sizing:border-box;font:inherit;font-size:16px;letter-spacing:.12em;padding:10px 12px;border-radius:10px;border:1px solid var(--line,#233040);background:var(--bg,#0a0e14);color:inherit}",
    ".lgpw input::placeholder{letter-spacing:normal;color:var(--sub,#8b98a9);opacity:.7}",
    ".lgpw input:focus{outline:none;border-color:var(--seobu,#82a6ff);box-shadow:var(--ring,0 0 0 3px rgba(130,166,255,.35))}",
    ".lgpw input.bad{border-color:var(--stop,#ff9d95);box-shadow:none}",
    ".lgpw .msg{min-height:17px;margin:9px 0 0;font-size:12px;font-weight:700;line-height:1.4;color:var(--stop,#ff9d95);word-break:keep-all}",
    ".lgpw .msg.ok{color:var(--run,#6ee7a0)}",
    ".lgpw .row{display:flex;gap:8px;margin-top:12px}",
    ".lgpw button{flex:1 1 0;appearance:none;font:inherit;font-size:14px;font-weight:800;padding:11px 10px;border-radius:10px;cursor:pointer;border:1px solid var(--line,#233040);background:var(--card2,#0f151d);color:var(--ink2,#c2cddb);-webkit-tap-highlight-color:transparent;transition:border-color .13s,transform .1s,opacity .13s}",
    ".lgpw button:hover{border-color:var(--ink2,#c2cddb)}",
    ".lgpw button:active{transform:scale(.98)}",
    ".lgpw button.pri{background:var(--seobu,#82a6ff);border-color:var(--seobu,#82a6ff);color:#08111f}",
    ".lgpw button[disabled]{opacity:.55;cursor:default;transform:none}",
    ".lgpw .hint{margin:10px 0 0;font-size:10.5px;font-weight:600;line-height:1.55;color:var(--sub,#8b98a9);word-break:keep-all}"
  ].join("");

  var modal = null;

  function injectCss() {
    try {
      if (document.getElementById("lgpwCss")) return;
      var st = document.createElement("style");
      st.id = "lgpwCss";
      st.textContent = MODAL_CSS;
      (document.head || document.documentElement).appendChild(st);
    } catch (e) {}
  }

  function closeModal() {
    if (!modal) return;
    try { if (modal.parentNode) modal.parentNode.removeChild(modal); } catch (e) {}
    modal = null;
  }

  /* 비밀번호 변경 창을 연다. 로그인한 계정의 비밀번호만 바꿀 수 있다. */
  function openPwModal(opt) {
    var s = session();
    if (!s) return false;
    injectCss();
    closeModal();

    var ov = document.createElement("div");
    ov.className = "lgpw-ov";

    var card = document.createElement("div");
    card.className = "lgpw";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-label", "비밀번호 변경");

    var h2 = document.createElement("h2");
    h2.textContent = "🔑 비밀번호 변경";
    var sub = document.createElement("p");
    sub.className = "sub";
    sub.textContent = s.label + " (" + s.id + ") 계정 · 새 비밀번호는 숫자 4~12자리";

    function field(labelText, placeholder, autocomplete) {
      var lb = document.createElement("label");
      lb.textContent = labelText;
      var inp = document.createElement("input");
      inp.type = "password";
      inp.inputMode = "numeric";
      inp.autocomplete = autocomplete;
      inp.autocapitalize = "off";
      inp.spellcheck = false;
      inp.maxLength = 12;
      inp.placeholder = placeholder;
      return { label: lb, input: inp };
    }

    var fCur = field("현재 비밀번호", "지금 쓰는 비밀번호", "current-password");
    var fNew = field("새 비밀번호", "숫자 4~12자리", "new-password");
    var fConf = field("새 비밀번호 확인", "같은 번호 한 번 더", "new-password");

    var msg = document.createElement("p");
    msg.className = "msg";
    msg.setAttribute("role", "status");
    msg.setAttribute("aria-live", "polite");

    var row = document.createElement("div");
    row.className = "row";
    var btnCancel = document.createElement("button");
    btnCancel.type = "button";
    btnCancel.textContent = "취소";
    var btnSave = document.createElement("button");
    btnSave.type = "button";
    btnSave.className = "pri";
    btnSave.textContent = "저장";

    var hint = document.createElement("p");
    hint.className = "hint";
    hint.textContent = "바꾸면 이 기기와 다른 기기 모두 새 비밀번호로 열립니다. 잊어버리면 관리자에게 초기화를 요청하세요.";

    row.appendChild(btnCancel);
    row.appendChild(btnSave);
    card.appendChild(h2);
    card.appendChild(sub);
    card.appendChild(fCur.label); card.appendChild(fCur.input);
    card.appendChild(fNew.label); card.appendChild(fNew.input);
    card.appendChild(fConf.label); card.appendChild(fConf.input);
    card.appendChild(msg);
    card.appendChild(row);
    card.appendChild(hint);
    ov.appendChild(card);
    document.body.appendChild(ov);
    modal = ov;

    function setMsg(text, ok) {
      msg.textContent = text || "";
      msg.className = "msg" + (ok ? " ok" : "");
    }
    function bad(f, text) {
      setMsg(text);
      f.input.className = "bad";
      try { f.input.focus(); } catch (e) {}
    }
    function clearBad() {
      fCur.input.className = "";
      fNew.input.className = "";
      fConf.input.className = "";
    }

    var busy = false;
    function finish() {
      busy = false;
      btnSave.disabled = false;
      btnCancel.disabled = false;
      btnSave.textContent = "저장";
    }

    function submit() {
      if (busy) return;
      var cur = fCur.input.value;
      var n1 = fNew.input.value;
      var n2 = fConf.input.value;
      clearBad();
      if (!norm(cur)) return bad(fCur, "현재 비밀번호를 입력해 주세요");
      if (!/^\d{4,12}$/.test(String(n1).replace(/\s+/g, ""))) return bad(fNew, "새 비밀번호는 숫자 4~12자리로 정해 주세요");
      if (norm(n1) !== norm(n2)) return bad(fConf, "새 비밀번호가 서로 다릅니다. 같은 번호를 두 번 입력해 주세요");
      var nh = passHash(norm(n1));

      busy = true;
      btnSave.disabled = true;
      btnCancel.disabled = true;
      btnSave.textContent = "저장 중…";
      setMsg("");

      checkAsync(s.id, cur).then(function (r) {
        if (!r.ok) throw new Error("__cur");
        if (nh === ACCOUNTS[s.id].h) throw new Error("__same");
        return saveHash(s.id, nh);
      }).then(function () {
        setMsg("비밀번호를 바꿨습니다 · 다음 로그인부터 새 비밀번호를 쓰세요", true);
        btnSave.textContent = "완료";
        btnCancel.disabled = true;
        try { if (opt && typeof opt.onDone === "function") opt.onDone(s.id); } catch (e) {}
        w.setTimeout(closeModal, 1600);
      }, function (e) {
        finish();
        var m = String((e && e.message) || "");
        if (m === "__cur") bad(fCur, "현재 비밀번호가 맞지 않습니다");
        else if (m === "__same") bad(fNew, "지금 쓰는 비밀번호와 같습니다. 다른 번호로 정해 주세요");
        else bad(fNew, "저장하지 못했습니다 · 연결을 확인하고 다시 시도해 주세요");
      });
    }

    btnSave.addEventListener("click", submit);
    btnCancel.addEventListener("click", closeModal);
    ov.addEventListener("mousedown", function (e) { if (e.target === ov) closeModal(); });
    [fCur, fNew, fConf].forEach(function (f) {
      f.input.addEventListener("input", function () {
        f.input.className = "";
        if (msg.textContent) setMsg("");
      });
      f.input.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.keyCode === 13) { e.preventDefault(); submit(); }
        if (e.key === "Escape" || e.keyCode === 27) { e.preventDefault(); closeModal(); }
      });
    });
    document.addEventListener("keydown", function onEsc(e) {
      if (!modal) { document.removeEventListener("keydown", onEsc); return; }
      if (e.key === "Escape" || e.keyCode === 27) { document.removeEventListener("keydown", onEsc); closeModal(); }
    });
    try { fCur.input.focus(); } catch (e) {}
    return true;
  }

  w.LGAuth = {
    login: login,
    check: check,
    loginAsync: loginAsync,
    checkAsync: checkAsync,
    loadHashes: loadHashes,
    openPwModal: openPwModal,
    enter: function (id) { if (ACCOUNTS[id]) save(id); },
    session: session,
    logout: logout,
    vendorAllowed: vendorAllowed,
    label: function (id) { var a = ACCOUNTS[id]; return a ? a.label : ""; }
  };
})(window);
