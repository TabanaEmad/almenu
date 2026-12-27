/* لوحة طلبات لقمة — جلسة موظف حقيقية على Supabase، والقراءة والتغيير من الداتابيز مباشرة.
   مفيش أي كود سري في الصفحة: الموظف بيدخل بإيميله وباسورده، والصلاحيات محكومة بـRLS + is_staff. */
(function () {
  "use strict";

  var T = window.TBL || {};
  var S = T.supa || {};
  var BASE = String(S.url || "").replace(/\/+$/, "");
  var KEY = String(S.key || "");
  var SS = "almenu.staff.session.v1";
  var POLL_MS = 20000;        // كان ٥ ثواني — ٤ أضعاف أقل
  var POLL_MAX_MS = 60000;    // أقصى تباعد لو النت أو الداتابيز وقعت
  var LABEL = { new: "جديد", cooking: "بيتجهّز", ready: "جاهز", out: "خرج للتوصيل", done: "تم", rejected: "مرفوض" };

  var sess = null;
  var orders = [];
  var filter = "all";
  var range = "today";
  var lastOk = null;
  var audioCtx = null;
  var known = null;
  var timer = null;
  var pollDelay = 0;

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function num(v) { var n = Number(v); return isFinite(n) ? Math.round(n * 100) / 100 : 0; }
  function pluralOrders(n) {
    if (n === 1) return "طلب واحد";
    if (n === 2) return "طلبتين";
    if (n >= 3 && n <= 10) return n + " طلبات";
    return n + " طلب";
  }
  function timeStr(ts) {
    try { return new Date(ts).toLocaleTimeString("ar-EG-u-nu-latn", { hour: "2-digit", minute: "2-digit" }); } catch (e) { return ""; }
  }
  function ago(ts) {
    var s = Math.floor((Date.now() - ts) / 1000);
    if (s < 60) return "دلوقتي";
    var m = Math.floor(s / 60);
    if (m < 60) return "من " + (m === 1 ? "دقيقة" : m === 2 ? "دقيقتين" : m + " دقيقة");
    var hh = Math.floor(s / 3600);
    if (hh < 24) return "من " + (hh === 1 ? "ساعة" : hh === 2 ? "ساعتين" : hh + " ساعة");
    var dd = Math.floor(s / 86400);
    return "من " + (dd === 1 ? "يوم" : dd === 2 ? "يومين" : dd + " يوم");
  }

  /* ---------- الجلسة ---------- */
  function loadSess() {
    try {
      var raw = localStorage.getItem(SS);
      if (!raw) return null;
      var s = JSON.parse(raw);
      return s && s.access_token ? s : null;
    } catch (e) { return null; }
  }
  function saveSess(s) {
    try { if (s) localStorage.setItem(SS, JSON.stringify(s)); else localStorage.removeItem(SS); } catch (e) {}
  }
  function pack(j) {
    return {
      access_token: j.access_token,
      refresh_token: j.refresh_token,
      expires_at: Date.now() + Math.max(60, Number(j.expires_in || 3600) - 90) * 1000,
      email: (j.user && j.user.email) || (sess && sess.email) || ""
    };
  }
  function signIn(email, password) {
    return fetch(BASE + "/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: { "Content-Type": "application/json", "apikey": KEY },
      body: JSON.stringify({ email: email, password: password })
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = {};
        try { j = JSON.parse(t); } catch (e) {}
        if (!r.ok) throw new Error(j.error_description || j.msg || j.error || ("HTTP " + r.status));
        return pack(j);
      });
    });
  }
  function refresh() {
    if (!sess || !sess.refresh_token) return Promise.reject(new Error("NO_SESSION"));
    return fetch(BASE + "/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      headers: { "Content-Type": "application/json", "apikey": KEY },
      body: JSON.stringify({ refresh_token: sess.refresh_token })
    }).then(function (r) {
      if (!r.ok) throw new Error("REFRESH_" + r.status);
      return r.json();
    }).then(function (j) { sess = pack(j); saveSess(sess); return sess; });
  }
  function authFetch(path, opts) {
    opts = opts || {};
    function run() {
      var h = {};
      var src = opts.headers || {};
      Object.keys(src).forEach(function (k) { h[k] = src[k]; });
      h["apikey"] = KEY;
      h["Authorization"] = "Bearer " + sess.access_token;
      h["Accept-Profile"] = "almenu";
      h["Content-Profile"] = "almenu";
      var o = {};
      Object.keys(opts).forEach(function (k) { o[k] = opts[k]; });
      o.headers = h;
      return fetch(BASE + path, o);
    }
    if (sess && sess.expires_at && Date.now() < sess.expires_at) return run();
    return refresh().then(run);
  }
  function handle(r) {
    if (r.status === 204) return null;
    return r.text().then(function (t) {
      if (!r.ok) {
        var err = new Error("HTTP " + r.status + " " + String(t || "").slice(0, 160));
        err.status = r.status;
        throw err;
      }
      if (!t) return null;
      try { return JSON.parse(t); } catch (e) { return null; }
    });
  }
  function api(path, opts) {
    return authFetch(path, opts).then(function (r) {
      if (r.status === 401 && sess && sess.refresh_token) {
        return refresh().then(function () { return authFetch(path, opts); }).then(handle);
      }
      return handle(r);
    });
  }

  /* ---------- البيانات ---------- */
  var COLS = "id,code,mode,table_no,status,total,subtotal,fee,items,note,customer_name,customer_phone,customer_address,slot_minutes,created_at,updated_at";

  function norm(r) {
    return {
      id: r.code,
      uuid: r.id,
      mode: r.mode || "table",
      table: r.table_no,
      status: r.status || "new",
      total: num(r.total),
      subtotal: num(r.subtotal),
      fee: num(r.fee),
      items: Array.isArray(r.items) ? r.items : [],
      note: r.note || "",
      customer: (r.customer_name || r.customer_phone || r.customer_address)
        ? { name: r.customer_name || "", phone: r.customer_phone || "", address: r.customer_address || "" }
        : null,
      slot: r.slot_minutes,
      ts: Date.parse(r.created_at) || Date.now(),
      statusAt: Date.parse(r.updated_at) || 0
    };
  }

  function loadOrders() {
    return api("/rest/v1/orders?select=" + COLS + "&order=created_at.desc&limit=200").then(function (rows) {
      lastOk = true;
      var list = (rows || []).map(norm);
      var fresh = [];
      if (known === null) {
        known = {};
        list.forEach(function (o) { known[o.uuid] = true; });
      } else {
        list.forEach(function (o) { if (!known[o.uuid]) { known[o.uuid] = true; fresh.push(o); } });
      }
      orders = list;
      if (fresh.length) alertNew(fresh.length);
      render();
      return true;
    }).catch(function (e) {
      lastOk = false;
      if (e && e.status === 401) { logout("الجلسة انتهت — سجّل دخول تاني."); return false; }
      render();
      return false;
    });
  }

  /* ---------- النداء الدوري ----------
     كل ٢٠ ثانية بدل ٥، ولو الطلب فشل بيبعد تدريجي (٣٠، ٤٠… لحد ٦٠ ثانية)
     بدل ما يفضل يخبط على الداتابيز كل ٥ ثواني وهو واقع. التاب المخفي
     مش بيبعت أي طلب، وأول ما يرجع ظاهر بنجيب على طول. */
  function stopPoll() { if (timer) { clearTimeout(timer); clearInterval(timer); timer = null; } }

  function schedulePoll() {
    stopPoll();
    timer = setTimeout(function () {
      if (!sess) return;
      if (document.visibilityState === "hidden") { schedulePoll(); return; }
      loadOrders().then(function (ok) {
        pollDelay = ok ? POLL_MS : Math.min(Math.max(pollDelay, POLL_MS) + 10000, POLL_MAX_MS);
        schedulePoll();
      });
    }, pollDelay || POLL_MS);
  }

  function setStatus(uuid, status) {
    return api("/rest/v1/rpc/set_order_status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ p_id: uuid, p_status: status })
    });
  }

  /* ---------- صوت ---------- */
  function beep() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      var t = audioCtx.currentTime;
      [880, 1180].forEach(function (f, i) {
        var o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = "sine"; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t + i * 0.16);
        g.gain.exponentialRampToValueAtTime(0.22, t + i * 0.16 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.16 + 0.15);
        o.connect(g); g.connect(audioCtx.destination);
        o.start(t + i * 0.16); o.stop(t + i * 0.16 + 0.18);
      });
    } catch (e) {}
  }
  function alertNew(n) {
    try { if (navigator.vibrate) navigator.vibrate([120, 60, 120]); } catch (e) {}
    beep();
    var t = document.createElement("div");
    t.className = "toast";
    t.textContent = "🔔 طلب جديد" + (n > 1 ? " × " + n : "") + " — تحت في اللوحة";
    document.body.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 5000);
  }

  /* ---------- الرسم ---------- */
  function kindBadge(o) {
    if (o.mode === "pickup") {
      return '<div class="tno" data-kind="pickup"><b>🛍️</b><small>استلام' + (o.slot ? " " + num(o.slot) + "د" : "") + "</small></div>";
    }
    if (o.mode === "delivery") {
      return '<div class="tno" data-kind="delivery"><b>🛵</b><small>توصيل</small></div>';
    }
    return o.table
      ? '<div class="tno"><b>' + num(o.table) + "</b><small>ترابيزة</small></div>"
      : '<div class="tno" data-none="1">بدون<br>ترابيزة</div>';
  }

  function itemsHtml(items) {
    var html = (Array.isArray(items) ? items : []).map(function (it) {
      var unit = num(it.price);
      var line = unit * num(it.qty || 1);
      return '<div class="item"><i>' + num(it.qty || 1) + "×</i><span>" + esc(it.name || it.id) +
        (it.opt ? '<em class="item__opt">' + esc(it.opt) + "</em>" : "") + "</span>" +
        (unit ? "<em>" + num(line) + " ج.م</em>" : "") + "</div>";
    }).join("");
    return html || '<div class="item"><span>تفاصيل الأصناف مش محفوظة في الطلب ده.</span></div>';
  }

  function cardHtml(o) {
    var cu = o.customer || {};
    var who = "";
    if (cu.name || cu.phone) {
      who = '<div class="cust">👤 ' + esc(cu.name || "بدون اسم") +
        (cu.phone ? ' · <a href="tel:' + esc(String(cu.phone).replace(/[^\d+]/g, "")) + '">' + esc(cu.phone) + "</a>" : "") +
        (cu.address ? '<div class="cust__addr">📍 ' + esc(cu.address) + "</div>" : "") + "</div>";
    }

    var total = '<div class="total">الإجمالي: <b>' + num(o.total) + " ج.م</b></div>";
    if (o.fee) total += '<div class="total">منها توصيل: <b>' + num(o.fee) + " ج.م</b></div>";
    var note = o.note ? '<div class="total">ملاحظات: ' + esc(o.note) + "</div>" : "";

    var acts = "";
    if (o.status === "new") {
      acts = '<button class="btn btn--main" data-act="cooking" data-id="' + esc(o.uuid) + '">ابدأ التحضير</button>' +
             '<button class="btn btn--no" data-act="rejected" data-id="' + esc(o.uuid) + '">رفض</button>';
    } else if (o.status === "cooking") {
      acts = '<button class="btn btn--go" data-act="ready" data-id="' + esc(o.uuid) + '">جاهز</button>' +
             '<button class="btn btn--no" data-act="rejected" data-id="' + esc(o.uuid) + '">رفض</button>';
    } else if (o.status === "ready") {
      acts = o.mode === "delivery"
        ? '<button class="btn btn--main" data-act="out" data-id="' + esc(o.uuid) + '">خرج للتوصيل</button>'
        : '<button class="btn btn--go" data-act="done" data-id="' + esc(o.uuid) + '">تم التسليم</button>';
    } else if (o.status === "out") {
      acts = '<button class="btn btn--go" data-act="done" data-id="' + esc(o.uuid) + '">تم التسليم</button>';
    } else {
      acts = '<button class="btn" data-act="new" data-id="' + esc(o.uuid) + '">رجّعه كطلب جديد</button>';
    }

    return '<article class="card" data-status="' + esc(o.status) + '">' +
      '<div class="card__top">' + kindBadge(o) +
      '<div class="card__meta"><b>' + esc(o.id) + "</b><span>" + esc(timeStr(o.ts)) + " · " + esc(ago(o.ts)) + "</span></div>" +
      '<span class="pill" data-s="' + esc(o.status) + '">' + esc(LABEL[o.status] || o.status) + "</span></div>" +
      who + '<div class="items">' + itemsHtml(o.items) + "</div>" + total + note +
      '<div class="acts">' + acts + "</div></article>";
  }

  var OPEN = { new: 1, cooking: 1, ready: 1, out: 1 };

  function billGroups() {
    var g = {}, out = [];
    orders.forEach(function (o) {
      if (!OPEN[o.status]) return;
      var key = o.mode === "table" ? ("t" + o.table) : ("p" + ((o.customer && o.customer.phone) || o.id));
      if (!g[key]) { g[key] = { key: key, orders: [], ts: o.ts, head: o }; out.push(g[key]); }
      g[key].orders.push(o);
      g[key].ts = Math.min(g[key].ts, o.ts);
    });
    return out.sort(function (a, b) { return b.ts - a.ts; });
  }

  function billHtml(b) {
    var total = b.orders.reduce(function (a, o) { return a + num(o.total); }, 0);
    var first = b.head;
    var where = first.mode === "pickup" ? "استلام من الفرع"
      : first.mode === "delivery" ? "توصيل"
      : first.table ? "ترابيزة " + num(first.table) : "في المحل";
    var cu = first.customer || {};
    var cust = (cu.name || cu.phone) ? " · " + esc(cu.name || "") + (cu.phone ? " · " + esc(cu.phone) : "") : "";
    var lines = b.orders.map(function (o) {
      return '<div class="bill__o"><span class="pill" data-s="' + esc(o.status) + '">' + esc(LABEL[o.status] || o.status) + "</span>" +
        "<b>" + esc(o.id) + "</b><em>" + num(o.total) + " ج.م</em></div>";
    }).join("");
    return '<article class="card bill">' +
      '<div class="card__top"><div class="tno" data-kind="bill"><b>🧾</b><small>فاتورة</small></div>' +
      '<div class="card__meta"><b>' + esc(where) + "</b><span>" + esc(cust.replace(/^ · /, "")) + " · " + b.orders.length + " طلب</span></div>" +
      '<span class="pill" data-s="new">مفتوحة</span></div>' +
      '<div class="bill__orders">' + lines + "</div>" +
      '<div class="total">إجمالي الفاتورة: <b>' + num(total) + " ج.م</b></div>" +
      '<div class="acts"><button class="btn btn--go" data-close-bill="' + esc(b.key) + '">صفّي الفاتورة — تم التسليم</button></div>' +
      "</article>";
  }

  // يوم القاهرة بصيغة YYYY-MM-DD — التصفية بالتاريخ اللي المطبخ شايفه
  function cairoDay(ts) {
    try {
      return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ts));
    } catch (e) {
      var d = new Date(ts);
      return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
    }
  }
  function inRange(ts) {
    if (range === "all") return true;
    if (range === "7") return ts >= Date.now() - 7 * 86400000;
    return cairoDay(ts) === cairoDay(Date.now());
  }

  function render() {
    if (!sess) return;
    var list = $("#list");
    if (!list) return;
    var all = orders.filter(function (o) { return inRange(o.ts); })
      .sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
    var counts = { all: all.length, new: 0, cooking: 0, ready: 0, out: 0, done: 0, rejected: 0 };
    all.forEach(function (o) { counts[o.status] = (counts[o.status] || 0) + 1; });
    $$(".tab").forEach(function (t) {
      var b = t.querySelector("b");
      if (b) b.textContent = counts[t.getAttribute("data-f")] || 0;
    });

    if (filter === "bills") {
      var bills = billGroups();
      list.innerHTML = bills.length ? bills.map(billHtml).join("")
        : '<div class="empty"><span>🧾</span>مفيش فواتير مفتوحة.</div>';
    } else {
      var shown = filter === "all" ? all : all.filter(function (o) { return o.status === filter; });
      list.innerHTML = shown.length ? shown.map(cardHtml).join("")
        : '<div class="empty"><span>🍽️</span>' + (all.length
          ? "مفيش طلبات في الحالة دي."
          : "مفيش طلبات لسه.<br>أول ما حد يطلب (من ترابيزة أو توصيل أو استلام) هيظهر هنا لوحده.") + "</div>";
    }

    var c = $("#count");
    if (c) c.textContent = pluralOrders(all.length);
    var live = $("#live"), lt = $("#liveTxt");
    if (live) live.setAttribute("data-off", lastOk === false ? "1" : "0");
    if (lt) lt.textContent = lastOk === false ? "الاتصال واقف" : "متصل";
  }

  /* ---------- الأحداث ---------- */
  document.addEventListener("click", function (e) {
    var cb = e.target.closest ? e.target.closest("[data-close-bill]") : null;
    if (cb) {
      var key = cb.getAttribute("data-close-bill");
      var grp = billGroups().filter(function (b) { return b.key === key; })[0];
      if (!grp) return;
      if (!window.confirm("تصفية الفاتورة (" + grp.orders.length + " طلب)؟ هتتقفل كلها كـ«تم».")) return;
      cb.disabled = true;
      var seq = Promise.resolve();
      grp.orders.forEach(function (o) {
        seq = seq.then(function () { return setStatus(o.uuid, "done"); });
      });
      seq.then(loadOrders).catch(function (err) {
        cb.disabled = false;
        window.alert("مش قادر أقفل الفاتورة: " + (err && err.message ? err.message : err));
      });
      return;
    }
    var b = e.target.closest ? e.target.closest("[data-act]") : null;
    if (!b) return;
    var uuid = b.getAttribute("data-id"), st = b.getAttribute("data-act");
    b.disabled = true;
    orders.forEach(function (o) { if (o.uuid === uuid) o.status = st; });
    render();
    setStatus(uuid, st).then(loadOrders).catch(function (err) {
      window.alert("الحالة ما اتغيرتش: " + (err && err.message ? err.message : err));
      loadOrders();
    });
  });

  $$(".range__b").forEach(function (b) {
    b.addEventListener("click", function () {
      range = b.getAttribute("data-d");
      $$(".range__b").forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
      render();
    });
  });

  $$(".tab").forEach(function (t) {
    t.addEventListener("click", function () {
      filter = t.getAttribute("data-f");
      $$(".tab").forEach(function (x) { x.setAttribute("aria-pressed", x === t ? "true" : "false"); });
      render();
    });
  });

  /* ---------- الدخول والخروج ---------- */
  function showLogin(msg) {
    stopPoll();
    var board = $("#board"), login = $("#login");
    if (board) board.hidden = true;
    if (login) login.hidden = false;
    var err = $("#loginErr");
    if (err) err.textContent = msg || "";
    var em = $("#email");
    if (em && !em.value && sess && sess.email) em.value = sess.email;
  }

  function showBoard() {
    var board = $("#board"), login = $("#login");
    if (login) login.hidden = true;
    if (board) board.hidden = false;
    var who = $("#who");
    if (who) who.textContent = sess.email || "موظف";
    known = null;
    pollDelay = POLL_MS;
    loadOrders();
    schedulePoll();
  }

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState !== "visible" || !sess) return;
    pollDelay = POLL_MS;
    loadOrders();
    schedulePoll();
  });

  function logout(msg) {
    sess = null;
    saveSess(null);
    orders = [];
    known = null;
    showLogin(msg || "");
    return Promise.resolve();
  }

  var form = $("#loginForm");
  if (form) form.addEventListener("submit", function (e) {
    e.preventDefault();
    var email = String(($("#email") || {}).value || "").trim();
    var pass = String(($("#pass") || {}).value || "");
    var err = $("#loginErr"), btn = $("#loginBtn");
    if (!email || !pass) { if (err) err.textContent = "اكتب الإيميل والباسورد."; return; }
    if (err) err.textContent = "";
    if (btn) { btn.disabled = true; btn.textContent = "بيدخل…"; }
    signIn(email, pass).then(function (s) {
      sess = s;
      saveSess(s);
      var p = $("#pass");
      if (p) p.value = "";
      showBoard();
    }).catch(function (ex) {
      var m = String(ex && ex.message || ex);
      if (/Invalid login credentials|invalid_grant/i.test(m)) m = "الإيميل أو الباسورد غلط.";
      else if (/Email not confirmed/i.test(m)) m = "الحساب مش متأكد منه.";
      if (err) err.textContent = m;
    }).then(function () {
      if (btn) { btn.disabled = false; btn.textContent = "دخول"; }
    });
  });

  var out = $("#logout");
  if (out) out.addEventListener("click", function () {
    if (!window.confirm("تسجيل خروج من اللوحة؟")) return;
    logout("");
  });

  var rf = $("#refresh");
  if (rf) rf.addEventListener("click", function () { loadOrders(); });

  document.addEventListener("click", function once() {
    try { if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {}
    document.removeEventListener("click", once);
  });

  /* ---------- البداية ---------- */
  sess = loadSess();
  if (sess) showBoard(); else showLogin("");
})();
