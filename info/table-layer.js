/* ============================================================
   طبقة الطلب — منيو لقمة
   ثلاث مسارات: ترابيزة (QR) / توصيل للمنزل / استلام من الفرع
   + متابعة الطلب للعميل (رقم طلب + لينك ?order=)
   ============================================================ */
(function () {
  "use strict";

  var T = window.TBL || {};
  var CFG = {
    tables: T.tables || 12,
    phone: T.phone || "201093960624",
    bus: T.bus || "",          // القناة اتشالت من الإعدادات — الطلبات بقت على الداتابيز
    busTest: T.busTest || "",
    cartKey: T.cartKey || "almenu.preview.cart",
    codes: T.codes || null,
    brand: T.brand || "لقمة",
    pollMs: 8000
  };

  var K_TABLE = "tbl.preview.table";
  var K_ORDER = "tbl.preview.order";
  var K_MODE = "tbl.preview.mode";

  var SLOTS = [20, 40, 60];              // دقايق الاستلام من الفرع
  var BRANCH = "الفرع الرئيسي";

  CFG.bus = pickBus(CFG.bus, CFG.busTest);
  var K_BILL = "tbl.preview.bill";
  var K_BILL_TS = "tbl.preview.billts";
  var K_HIST = "tbl.preview.history";

  function billId() {
    var b = null;
    try { b = sessionStorage.getItem(K_BILL); } catch (e) {}
    if (!b) {
      b = "BL-" + Date.now().toString(36).slice(-4).toUpperCase() + Math.random().toString(36).slice(2, 4).toUpperCase();
      try { sessionStorage.setItem(K_BILL, b); } catch (e) {}
      try { sessionStorage.setItem(K_BILL_TS, String(Date.now())); } catch (e) {}
    }
    return b;
  }
  function billStartedAt() {
    var t = 0;
    try { t = Number(sessionStorage.getItem(K_BILL_TS) || 0); } catch (e) {}
    return t || 0;
  }
  // فاتورة فاضية (ولا طلب) بتتقفل لوحدها بعد ١٥ دقيقة
  var EMPTY_BILL_MS = 15 * 60000;
  // فاتورة من غير أي نشاط ٧٥ دقيقة (بين ٦٠ و٩٠) بتتقفل لوحدها
  var IDLE_BILL_MS = 75 * 60000;
  function dropEmptyBill() {
    var b = null;
    try { b = sessionStorage.getItem(K_BILL); } catch (e) {}
    if (!b) return;
    var t = billStartedAt();
    if (!t || Date.now() - t < EMPTY_BILL_MS) return;
    var h = readHistory();
    var has = false;
    for (var i = 0; i < h.length; i++) if (h[i].id === b) { has = true; break; }
    if (has) return;                       // فيها طلبات — مش فاضية
    try { sessionStorage.removeItem(K_BILL); } catch (e) {}
    try { sessionStorage.removeItem(K_BILL_TS); } catch (e) {}
  }
  function readHistory() {
    try { var h = JSON.parse(localStorage.getItem(K_HIST) || "[]"); return Array.isArray(h) ? h : []; } catch (e) { return []; }
  }
  function recordHistory(p, addr) {
    try {
      var h = readHistory();
      var bill = null;
      for (var i = 0; i < h.length; i++) if (h[i].id === p.billId) { bill = h[i]; break; }
      var cu = p.customer ? { name: p.customer.name || "", phone: p.customer.phone || "" } : null;
      if (cu && addr) cu.address = addr;      // العنوان محلي على جهاز العميل بس
      var line = {
        orderId: p.id, ts: p.ts, mode: p.mode, table: p.table, total: p.total,
        items: p.items, slot: p.slot, etaAt: p.etaAt, status: "new",
        customer: cu
      };
      if (!bill) {
        bill = { id: p.billId, ts: p.ts, mode: p.mode, table: p.table, orders: [], closed: false, customer: cu };
        h.unshift(bill);
      }
      bill.orders.push(line);
      bill.total = bill.orders.reduce(function (a, o) { return a + (o.total || 0); }, 0);
      localStorage.setItem(K_HIST, JSON.stringify(h.slice(0, 30)));
    } catch (e) {}
  }
  function updateHistoryStatus(orderId, status) {
    try {
      var h = readHistory(); var changed = false;
      h.forEach(function (b) {
        b.orders.forEach(function (o) { if (o.orderId === orderId) { o.status = status; changed = true; } });
      });
      if (changed) localStorage.setItem(K_HIST, JSON.stringify(h));
    } catch (e) {}
  }

  var table = null;
  var mode = null;        // 'table' | 'delivery' | 'pickup'
  var tableAsked = false;
  var pollTimer = null;

  var STATUS_TXT = {
    new: "المطبخ استلم الطلب",
    cooking: "بيتجهّز دلوقتي",
    ready: "جاهز",
    out: "خارج للتوصيل",
    done: "تم التسليم",
    rejected: "المطبخ رفض الطلب — كلّم الكاشير"
  };


  // ?env=test يودّي القناة لقناة الاختبار (عشان لوحة المطعم تفضل نضيفة)
  // بيئة الاختبار على مسار منفصل (/test/) — مفيش بارامتر في نفس الصفحة
  function isTestEnv() {
    if (T.env === "test") return true;
    return /\/test(\/|$)/.test(location.pathname);
  }
  function pickBus(def, test) {
    return isTestEnv() && test ? test : def;
  }

  /* ---------- أدوات ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function money(n) { return (Math.round(n * 100) / 100).toString(); }
  // اسم الصنف زي ما المطبخ لازم يشوفه: الصنف + اختياراته
  function disp(it) {
    var n = it && it.name ? it.name : "";
    var o = it && (it.opt || it.option) ? (it.opt || it.option) : "";
    return o ? n + " · " + o : n;
  }
  function ssGet(k) { try { return JSON.parse(sessionStorage.getItem(k) || "null"); } catch (e) { return null; } }
  function ssSet(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function ssDel(k) { try { sessionStorage.removeItem(k); } catch (e) {} }
  function hhmm(ts) {
    try {
      return new Date(ts).toLocaleTimeString("ar-EG-u-nu-latn", { hour: "2-digit", minute: "2-digit" });
    } catch (e) { return ""; }
  }

  /* ---------- السلة (مع احتياطي في الذاكرة) ---------- */
  var memCart = null, storageBroken = false;
  // سلة واحدة لكل المسارات — عشان السلة متضيعش لما العميل يختار طريقة الطلب
  function ctxKey() { return CFG.cartKey; }
  // نقل السلة بين مسار ومسار: القديمة تتحفظ، والجديدة تتحمّل
  function swapCart(fromKey, toKey) {
    try {
      var cur = localStorage.getItem(CFG.cartKey) || "[]";
      localStorage.setItem(fromKey, cur);
      var next = localStorage.getItem(toKey);
      localStorage.setItem(CFG.cartKey, next || "[]");
    } catch (e) {}
  }
  function getCart() {
    if (memCart) return memCart.slice();
    try {
      var c = JSON.parse(localStorage.getItem(CFG.cartKey) || "null");
      return Array.isArray(c) ? c : [];
    } catch (e) { return []; }
  }
  function setCart(c) {
    if (storageBroken) memCart = c.slice();
    try { localStorage.setItem(CFG.cartKey, JSON.stringify(c)); }
    catch (e) { memCart = c.slice(); storageBroken = true; }
    var qty = c.reduce(function (s, it) { return s + (it.qty || 0); }, 0);
    var badge = $(".tb-nav__cart");
    if (badge) badge.textContent = "طلبك (" + qty + ")";
    try { window.dispatchEvent(new StorageEvent("storage", { key: CFG.cartKey, newValue: JSON.stringify(c) })); } catch (e) {}
  }
  function cartTotal(c) { return c.reduce(function (s, it) { return s + (it.unit || 0) * (it.qty || 0); }, 0); }

  /* ---------- قناة المطبخ ---------- */
  function publish(payload) {
    if (!CFG.bus) return Promise.resolve(false);   // مفيش قناة — الطلبات على الداتابيز
    var body = JSON.stringify(payload);
    return fetch(CFG.bus, { method: "POST", body: body, keepalive: true, mode: "cors" })
      .then(function (r) { return r.ok; })
      .catch(function () {
        try { return navigator.sendBeacon(CFG.bus, new Blob([body], { type: "text/plain;charset=utf-8" })); }
        catch (e) { return false; }
      });
  }
  /* ---------- مرآة Supabase (ntfy هو المسار الأساسي — أي خطأ هنا ميتوقفش الطلب) ---------- */
  function supaCfg() {
    var S = (window.TBL && window.TBL.supa) || {};
    if (!S.url || !S.key) return null;
    return S;
  }
  function choicesFor(itemId, optStr) {
    if (!optStr) return [];
    var it = null, all = menuItems();
    for (var i = 0; i < all.length; i++) if (all[i].id === itemId) { it = all[i]; break; }
    if (!it) return null;
    var gs = itemGroups(it);
    var parts = String(optStr).split(" \u00b7 ").map(function (s) { return s.trim(); }).filter(Boolean);
    var out = [];
    for (var p = 0; p < parts.length; p++) {
      var names = parts[p].split(" + ").map(function (s) { return s.trim(); }).filter(Boolean);
      var g = null;
      for (var j = 0; j < gs.length; j++) {
        var all_ok = names.length > 0 && names.every(function (n) {
          return gs[j].choices.some(function (c) { return String(c.name).trim() === n; });
        });
        if (all_ok) { g = gs[j]; break; }
      }
      if (!g) return null;
      for (var k = 0; k < names.length; k++) out.push({ group: g.label, name: names[k] });
    }
    return out;
  }
  // نفس الطلب (نفس client_ref) بيتنادى مرة واحدة بس — أي نداء تاني بيرجع نفس الوعد
  var mirrorInflight = {};
  function mirrorOrder(payload) {
    var k = payload && payload.type === "order" && payload.id ? String(payload.id) : null;
    if (!k) return mirrorOrderNow(payload);
    if (mirrorInflight[k]) return mirrorInflight[k];
    var pr = mirrorOrderNow(payload);
    mirrorInflight[k] = pr;
    var done = function () { setTimeout(function () { delete mirrorInflight[k]; }, 20000); };
    pr.then(done, done);
    return pr;
  }
  function mirrorOrderNow(payload) {
    function fail(reason, detail) { return { ok: false, reason: reason, detail: detail || "" }; }
    try {
      if (!payload || payload.type !== "order") return Promise.resolve(fail("not_order"));
      var md = payload.mode;
      if (md !== "table" && md !== "delivery" && md !== "pickup") return Promise.resolve(fail("bad_mode"));
      var S = supaCfg();
      if (!S || typeof fetch !== "function") return Promise.resolve(fail("no_cfg"));
      var rpc, extra = {};
      if (md === "table") {
        var tn = payload.table;
        var tcode = tn ? tableCode(tn) : null;
        if (!tn || !tcode) return Promise.resolve(fail("bad_table"));
        rpc = "place_order";
        // نفس السلة = نفس client_ref → الداتابيز بترجّع نفس الطلب لو اتبعت مرتين
        extra = { p_table: Number(tn), p_code: String(tcode), p_client_ref: String(payload.id || "") };
      } else {
        var cu = payload.customer || {};
        var nm = String(cu.name || "").trim();
        var ph = String(cu.phone || "").replace(/\s/g, "");
        var ad = String(cu.address || "").trim();
        if (nm.length < 2 || !/^0?1[0-9]{9}$/.test(ph)) return Promise.resolve(fail("bad_customer"));
        if (md === "delivery" && ad.length < 5) return Promise.resolve(fail("bad_address"));
        rpc = "place_delivery_order";
        extra = { p_mode: md, p_name: nm, p_phone: ph, p_address: md === "delivery" ? ad : null, p_slot: payload.slot || null, p_code: String(payload.id || "") };
      }
      var items = [], bad = false;
      (payload.items || []).forEach(function (ln) {
        if (!ln || !ln.id) { bad = true; return; }
        var ch = choicesFor(ln.id, ln.opt);
        if (ch === null) { bad = true; return; }
        items.push({ id: String(ln.id), qty: ln.qty || 1, choices: ch, name: String(ln.name || ""), opt: String(ln.opt || ""), price: Number(ln.price) || 0 });
      });
      if (bad || !items.length) return Promise.resolve(fail("bad_items"));
      extra.p_items = items;
      extra.p_note = String(payload.note || "").slice(0, 300);
      return fetch(String(S.url).replace(/\/+$/, "") + "/rest/v1/rpc/" + rpc, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": S.key,
          "Authorization": "Bearer " + S.key,
          "Accept-Profile": "almenu",
          "Content-Profile": "almenu"
        },
        body: JSON.stringify(extra)
      }).then(function (r) {
        return r.text().then(function (t) {
          var j = null;
          try { j = t ? JSON.parse(t) : null; } catch (e) {}
          if (!r.ok) {
            try { console.warn("[supa] order " + r.status + " " + String(t).slice(0, 200)); } catch (x) {}
            return fail("http_" + r.status, String(t).slice(0, 160));
          }
          var row = Array.isArray(j) ? j[0] : j;
          if (!row || !row.code) return fail("no_row");
          try { console.info("[supa] order " + row.code + " " + row.total); } catch (x) {}
          return { ok: true, id: row.id || null, code: String(row.code), total: row.total };
        });
      }).catch(function (e) { return fail("net", (e && e.message) || ""); });
    } catch (e) {
      return Promise.resolve(fail("exception", (e && e.message) || ""));
    }
  }

  function parseEvents(txt) {
    var out = [];
    (txt || "").split("\n").forEach(function (line) {
      if (!line.trim()) return;
      var ev; try { ev = JSON.parse(line); } catch (e) { return; }
      if (ev.event !== "message" || !ev.message) return;
      var d; try { d = JSON.parse(ev.message); } catch (e) { return; }
      d._t = ev.time * 1000;
      out.push(d);
    });
    return out;
  }
  // نفس القراءة بس بتقولنا الشبكة واقفة ولا لأ (ok=false)
  function fetchEventsR() {
    if (!CFG.bus) return Promise.resolve({ ok: false, events: [] });
    return fetch(CFG.bus + "/json?poll=1&since=12h", { mode: "cors", cache: "no-store" })
      .then(function (r) {
        if (!r.ok) return { ok: false, events: [] };
        return r.text().then(function (txt) { return { ok: true, events: parseEvents(txt) }; });
      })
      .catch(function () { return { ok: false, events: [] }; });
  }
  function fetchEvents() {
    return fetchEventsR().then(function (r) { return r.events; });
  }
  // معرّف عشوائي بحت (مش فيه وقت) — صعب يتخمّن
  function newOrderId() {
    var AB = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", out = "";
    var buf = null;
    try { buf = new Uint32Array(8); window.crypto.getRandomValues(buf); } catch (e) { buf = null; }
    for (var i = 0; i < 8; i++) {
      var r = buf ? buf[i] : Math.floor(Math.random() * 4294967296);
      out += AB.charAt(r % AB.length);
    }
    return "TB-" + out;
  }
  // توكن طويل عشوائي للينك المتابعة — مينفعش يتخمّن من رقم الأوردر
  function newToken() {
    var AB = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", out = "";
    var buf = null;
    try { buf = new Uint32Array(24); window.crypto.getRandomValues(buf); } catch (e) { buf = null; }
    for (var i = 0; i < 24; i++) {
      var r = buf ? buf[i] : Math.floor(Math.random() * 4294967296);
      out += AB.charAt(r % AB.length);
    }
    return out;
  }
  // معرّف ثابت لنفس السلة: لو اتبعت مرتين (دوسة مزدوجة أو رجوع) اللوحة تعتبره نفس الأوردر
  var inFlight = false;
  function cartSignature(cart, kind, extra) {
    var sig = cart.map(function (it) { return (it.key || it.name) + "x" + (it.qty || 1); }).join("|");
    return kind + "#" + (extra || "") + "#" + sig + "#" + cartTotal(cart);
  }
  function stableOrderId(sig) {
    var saved = ssGet("tbl.preview.pending");
    if (saved && saved.sig === sig && saved.id) return saved.id;
    var id = newOrderId();
    ssSet("tbl.preview.pending", { sig: sig, id: id, tok: newToken() });
    return id;
  }
  function stableToken(sig) {
    var saved = ssGet("tbl.preview.pending");
    if (saved && saved.sig === sig && saved.tok) return saved.tok;
    return newToken();
  }
  function clearPending() { ssDel("tbl.preview.pending"); }

  /* ---------- الوضع ---------- */
  function setMode(m, keepCart) {
    removePathBar();
    var oldKey = ctxKey();
    var oldMode = mode;
    if (m && oldMode && m !== oldMode) {
      try { sessionStorage.removeItem(K_BILL); } catch (e) {}   // مسار جديد = فاتورة جديدة
    }
    mode = m;
    try { if (m) sessionStorage.setItem(K_MODE, m); else sessionStorage.removeItem(K_MODE); } catch (e) {}
    if (m !== "table") { table = null; ssDel(K_TABLE); }
    var newKey = ctxKey();
    if (!keepCart && newKey !== oldKey) {
      var has = false;
      try {
        has = (JSON.parse(localStorage.getItem(CFG.cartKey) || "[]") || []).length > 0 ||
              (JSON.parse(localStorage.getItem(newKey) || "[]") || []).length > 0;
      } catch (e) {}
      swapCart(oldKey, newKey);
      if (has) { location.reload(); return; }
    }
    renderBar();
    renderPill();
  }
  function getMode() { try { return sessionStorage.getItem(K_MODE) || null; } catch (e) { return mode; } }

  /* ---------- اختيار المسار (أول شاشة) ---------- */
  var chooser = null;
  // فتح سلة الطلب حسب المسار: توصيل = شيت الموقع، ترابيزة/استلام = شيتنا
  var skipCartIntercept = false;
  function openCartSheet() {
    if (mode === "delivery") {
      skipCartIntercept = true;
      var btn = document.querySelector(".tb-nav__cart") || document.querySelector(".tb-cartbar");
      if (btn) btn.click();
      setTimeout(function () { skipCartIntercept = false; }, 500);
      return;
    }
    openSheet();
  }

  // شريط رفيع تحت الناف بار — مش نافذة بتحجب المنيو
  var pathBar = null;
  function removePathBar() {
    if (pathBar && pathBar.parentNode) pathBar.parentNode.removeChild(pathBar);
    pathBar = null;
  }
  function showBadCode() {
    var b = el("div", "tbl-badcode");
    b.innerHTML = '<b>الكود مش مقروء — اسكان كود الترابيزة تاني</b>' +
      "<span>الكود اللي في اللينك مش مطابق لرقم الترابيزة. امسح الكود اللي على الترابيزة بكاميرا الموبايل من جديد.</span>";
    document.body.insertBefore(b, document.body.firstChild);
    // لو الشريط رندر بعدنا، ننقلها تحته
    setTimeout(function () {
      var nav = document.querySelector(".tb-nav");
      if (nav && nav.parentNode && b.parentNode) nav.parentNode.insertBefore(b, nav.nextSibling);
    }, 700);
  }

  function renderPathBar() {
    if (pathBar || table || mode) return;
    pathBar = el("div", "tbl-pathbar");
    pathBar.innerHTML =
      '<span class="tbl-pathbar__t">إزاي تحب تطلب؟</span>' +
      '<button type="button" class="tbl-pathbar__b" data-m="delivery">توصيل</button>' +
      '<button type="button" class="tbl-pathbar__b" data-m="pickup">استلام من الفرع</button>';
    var host = document.querySelector(".tb-nav") || document.querySelector(".tb-app") || document.body;
    if (host.parentNode) host.parentNode.insertBefore(pathBar, host.nextSibling);
    else document.body.appendChild(pathBar);
    pathBar.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("[data-m]") : null;
      if (!b) { openChooser(); return; }
      var m = b.getAttribute("data-m");
      if (m === "table") { tableAsked = true; removePathBar(); openPicker(); return; }
      setMode(m);
      removePathBar();
      renderBar();
      renderPill();
      var cart = getCart();
      if (cart.length) openCartSheet();
    });
  }

  // لينكات صاحب المحل — على صفحة لوحة التحكم بس (/admin)
  function mountOwnerLinks() {
    if (!/(^|\/)(admin|qr)\/?$/.test(location.pathname)) return;
    // لينكات مطلقة من جذر الموقع (صفحات صاحب المحل جوّه فولدر)
    var base = document.documentElement.getAttribute("data-base");
    if (base == null) base = "";
    var root = base.replace(/\/$/, "") + "/";
    var box = el("div", "tbl-owner");
    box.innerHTML =
      '<h3>لوحة الطلبات والأكواد</h3>' +
      "<p>اللينكات دي ليك إنت — مش ظاهرة للعميل في المنيو.</p>" +
      '<a class="tbl-btn tbl-btn--go" href="' + root + 'orders/">لوحة الطلبات</a>' +
      '<a class="tbl-btn tbl-btn--ghost" href="' + root + 'tables/">أكواد ترابيزات للطباعة</a>';
    document.body.appendChild(box);
  }

  function openChooser(hint) {
    if (chooser) return;
    chooser = el("div", "tbl-choose");
    chooser.innerHTML =
      '<div class="tbl-choose__card" role="dialog" aria-label="إزاي تحب تطلب؟">' +
      '<div class="tbl-choose__head"><h2>إزاي تحب تطلب؟</h2>' +
      '<button type="button" class="tbl-sheet__x" aria-label="إغلاق">✕</button></div>' +
      (hint ? '<p class="tbl-choose__hint">' + esc(hint) + "</p>" : "") +
      '<p class="tbl-choose__hint">قاعد على ترابيزة؟ امسح الكود اللي على الترابيزة بكاميرا الموبايل — الطلب بيرتبط بالترابيزة لوحده.</p>' +
      '<button type="button" class="tbl-opt" data-m="delivery"><span class="tbl-opt__ic">' + '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M3 7h5l2 8h6l3-6h2" fill="none" stroke="#7a2a1d" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="7" cy="17.5" r="2" fill="none" stroke="#7a2a1d" stroke-width="1.8"/><circle cx="17" cy="17.5" r="2" fill="none" stroke="#7a2a1d" stroke-width="1.8"/></svg>' + '</span>' +
      "<span><b>توصيل للمنزل</b><small>الطلب يوصلك على العنوان · رسوم التوصيل تظهر في السلة</small></span></button>" +
      '<button type="button" class="tbl-opt" data-m="pickup"><span class="tbl-opt__ic">🛍️</span>' +
      "<span><b>استلام من الفرع</b><small>تجهّزه وتستلمه من " + BRANCH + " · الدفع في الفرع</small></span></button>" +
      "</div>";
    document.body.appendChild(chooser);
    $(".tbl-sheet__x", chooser).addEventListener("click", closeChooser);
    chooser.addEventListener("click", function (e) { if (e.target === chooser) closeChooser(); });
    $$("[data-m]", chooser).forEach(function (b) {
      b.addEventListener("click", function () {
        var m = b.getAttribute("data-m");
        closeChooser();
        if (m === "table") { tableAsked = true; openPicker(); return; }
        setMode(m);
        renderBar();
        renderPill();
        var cart = getCart();
        if (cart.length) openCartSheet();
      });
    });
  }
  function closeChooser() {
    if (chooser && chooser.parentNode) chooser.parentNode.removeChild(chooser);
    chooser = null;
  }

  /* ---------- الشريط ---------- */
  var bar = null;
  function removeBar() {
    if (bar && bar.parentNode) bar.parentNode.removeChild(bar);
    bar = null;
  }
  function modeLabel() {
    if (mode === "pickup") return { t: "استلام من " + BRANCH, s: "طلبك هيتجهّز وتستلمه من الفرع" };
    if (mode === "delivery") return { t: "توصيل للمنزل", s: "طلبك هيوصلك على العنوان" };
    return null;
  }
  function renderBar() {
    var ml = table ? null : modeLabel();
    if (!table && !ml && !tableAsked) { removeBar(); return; }
    if (!bar) {
      bar = el("div", "tbl-bar");
      document.body.insertBefore(bar, document.body.firstChild);
      bar.style.cursor = "pointer";
      bar.setAttribute("role", "button");
      bar.setAttribute("tabindex", "0");
      bar.addEventListener("click", function () { if (table) openPicker(); else openChooser(); });
      bar.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { if (table) openPicker(); else openChooser(); }
      });
    }
    if (table) {
      bar.setAttribute("data-state", "known");
      bar.innerHTML =
        '<div class="tbl-bar__icon">🪑</div>' +
        '<div class="tbl-bar__txt"><strong>إنت قاعد على ترابيزة ' + table + "</strong>" +
        "<span>طلبك هيوصل للمطبخ مربوط بالترابيزة دي</span></div>";
    } else if (ml) {
      bar.setAttribute("data-state", "known");
      bar.innerHTML =
        '<div class="tbl-bar__icon">' + (mode === "pickup" ? "🛍️" : '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M3 7h5l2 8h6l3-6h2" fill="none" stroke="#7a2a1d" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="7" cy="17.5" r="2" fill="none" stroke="#7a2a1d" stroke-width="1.8"/><circle cx="17" cy="17.5" r="2" fill="none" stroke="#7a2a1d" stroke-width="1.8"/></svg>') + "</div>" +
        '<div class="tbl-bar__txt"><strong>' + ml.t + "</strong><span>" + ml.s + "</span></div>" +
        '<button type="button" class="tbl-bar__btn">تغيير</button>';
    } else {
      bar.setAttribute("data-state", "unknown");
      bar.innerHTML =
        '<div class="tbl-bar__icon">🍽️</div>' +
        '<div class="tbl-bar__txt"><strong>اختار ترابيزتك</strong>' +
        "<span>عشان طلبك يوصل للمطبخ على الترابيزة الصح</span></div>" +
        '<button type="button" class="tbl-bar__btn">اختار</button>';
    }
  }

  /* ---------- زرار «طلب في المحل» ---------- */
  var pill = null;
  // كود الترابيزة: بيتطابق مع الرقم، ومن غيره مفيش ربط بترابيزة
  function tableCode(n) {
    if (!CFG.codes) return null;
    var c = CFG.codes[String(n)];
    return c ? String(c) : null;
  }
  function codeOk(n, k) {
    var want = tableCode(n);
    if (!want || !k) return false;
    return String(k).trim() === want;
  }

  // الشريط اللي فوق بيقوم بالدور — شيلنا الزرار العايم اللي كان بيغطي المنيو
  function renderPill() {
    if (pill && pill.parentNode) pill.parentNode.removeChild(pill);
    pill = null;
  }

  /* ---------- اختيار الترابيزة ---------- */
  var picker = null;
  function openPicker() {
    if (picker) return;
    picker = el("div", "tbl-picker");
    var nums = "";
    for (var i = 1; i <= CFG.tables; i++) {
      nums += '<button type="button" class="tbl-picker__t" data-n="' + i + '" aria-pressed="' +
        (table === i ? "true" : "false") + '"><b>' + i + "</b><small>ترابيزة</small></button>";
    }
    picker.innerHTML =
      '<div class="tbl-picker__card" role="dialog" aria-label="اختار ترابيزتك">' +
      '<div class="tbl-picker__head"><h2>إنت قاعد على ترابيزة رقم كام؟</h2>' +
      '<button type="button" class="tbl-picker__x" aria-label="إغلاق">✕</button></div>' +
      '<p class="tbl-picker__hint">اختار الرقم المكتوب على الترابيزة، وهنربط طلبك بيها تلقائي.</p>' +
      '<div class="tbl-picker__grid">' + nums + "</div>" +
      '<button type="button" class="tbl-picker__clear" data-clear="1">مش على ترابيزة — رجّعني لاختيار طريقة الطلب</button>' +
      "</div>";
    document.body.appendChild(picker);
    $(".tbl-picker__x", picker).addEventListener("click", closePicker);
    $("[data-clear]", picker).addEventListener("click", function () { clearTable(); closePicker(); openChooser(); });
    picker.addEventListener("click", function (e) { if (e.target === picker) closePicker(); });
    $$(".tbl-picker__t", picker).forEach(function (b) {
      b.addEventListener("click", function () {
        setTable(parseInt(b.getAttribute("data-n"), 10));
        closePicker();
      });
    });
  }
  function closePicker() {
    if (picker && picker.parentNode) picker.parentNode.removeChild(picker);
    picker = null;
  }
  function clearTable() {
    table = null;
    tableAsked = false;
    ssDel(K_TABLE);
    ssDel(K_ORDER);
    removeTracker();
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    try {
      var u = new URL(location.href);
      u.searchParams.delete("t");
      u.searchParams.delete("table");
      history.replaceState(null, "", u.toString());
    } catch (e) {}
    renderBar();
    renderPill();
  }
  function setTable(n) {
    var oldKey = ctxKey();
    if (table !== n) { ssDel(K_ORDER); removeTracker(); if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } }
    table = n;
    tableAsked = true;
    mode = "table";
    try { sessionStorage.setItem(K_MODE, "table"); } catch (e) {}
    ssSet(K_TABLE, n);
    var newKey = ctxKey();
    if (newKey !== oldKey) {
      var has = false;
      try {
        has = (JSON.parse(localStorage.getItem(CFG.cartKey) || "[]") || []).length > 0 ||
              (JSON.parse(localStorage.getItem(newKey) || "[]") || []).length > 0;
      } catch (e) {}
      swapCart(oldKey, newKey);
      if (has) {
        try {
          var u0 = new URL(location.href);
          u0.searchParams.set("t", String(n));
          location.replace(u0.toString());
        } catch (e) {}
        return;
      }
    }
    renderBar();
    renderPill();
    try {
      var u = new URL(location.href);
      u.searchParams.set("t", String(n));
      history.replaceState(null, "", u.toString());
    } catch (e) {}
  }

  /* ---------- شيت الطلب (ترابيزة / استلام) ---------- */
  var sheet = null;
  var notes = "";
  var pickupName = "", pickupPhone = "";

  function orderText(kind, cart, n, note, extra) {
    var lines = ["أهلًا " + CFG.brand + " 👋"];
    if (kind === "table") lines.push("🪑 ترابيزة " + n + " — الطلب جاي من QR الترابيزة");
    if (kind === "pickup") lines.push("🛍️ استلام من " + BRANCH + (extra && extra.slot ? " — بعد " + extra.slot + " دقيقة" : ""));
    lines.push("عايز أطلب:");
    cart.forEach(function (it) {
      lines.push((it.qty || 1) + " × " + disp(it) + (it.unit != null ? " — " + money(it.unit * (it.qty || 1)) : ""));
    });
    lines.push("الإجمالي: " + money(cartTotal(cart)) + " ج.م");
    if (kind === "table") lines.push("أكل في المحل — ترابيزة " + n + " (الدفع في الكاشير)");
    if (kind === "pickup") lines.push("الدفع في الفرع");
    if (note) lines.push("ملاحظات: " + note);
    return lines.join("\n");
  }

  function renderSheet() {
    if (!sheet) return;
    var cart = getCart();
    var card = $(".tbl-sheet__card", sheet);
    if (!cart.length) {
      card.innerHTML =
        '<div class="tbl-sheet__head"><h2>طلبك</h2><button type="button" class="tbl-sheet__x" aria-label="إغلاق">✕</button></div>' +
        '<div class="tbl-sheet__empty"><span>🍽️</span>طلبك فاضي لسه.<br>اختار من المنيو الأول وبعدين ارجع هنا.</div>' +
        '<div class="tbl-sheet__foot"><button type="button" class="tbl-btn tbl-btn--ghost" data-close="1">اختار من المنيو</button></div>';
      bindSheet();
      return;
    }
    var items = cart.map(function (it, i) {
      return '<div class="tbl-li"><div class="tbl-li__n"><strong>' + esc(it.name) + "</strong>" +
        (it.option || it.opt ? '<span class="tbl-li__opt">' + esc(it.option || it.opt) + "</span>" : "") +
        "<span>" + money((it.unit || 0) * (it.qty || 0)) + " ج.م</span></div>" +
        '<div class="tbl-qty"><button type="button" data-i="' + i + '" data-d="-1" aria-label="أقل">−</button>' +
        "<span>" + (it.qty || 1) + "</span>" +
        '<button type="button" data-i="' + i + '" data-d="1" aria-label="أكتر">+</button></div></div>';
    }).join("");

    var head = mode === "pickup" ? "طلبك · استلام من الفرع" : "طلبك" + (table ? " · ترابيزة " + table : "");
    var note = mode === "pickup"
      ? "مفيش توصيل ولا رسوم — الطلب بيتجهّز وتستلمه من " + BRANCH + "، والدفع في الفرع."
      : "إنت قاعد في المحل — مفيش توصيل ولا حد أدنى. الدفع في الكاشير.";

    var slots = mode === "pickup"
      ? '<div class="tbl-field"><span>وقت الاستلام التقريبي</span><div class="tbl-slots">' +
        SLOTS.map(function (m, i) {
          return '<button type="button" class="tbl-slot" data-slot="' + m + '" aria-pressed="' + (i === 1 ? "true" : "false") + '">بعد ' + m + " دقيقة</button>";
        }).join("") + "</div></div>"
      : "";

    card.innerHTML =
      '<div class="tbl-sheet__head"><h2>' + head + "</h2>" +
      '<button type="button" class="tbl-sheet__x" aria-label="إغلاق">✕</button></div>' +
      '<p class="tbl-sheet__note">' + note + "</p>" +
      '<div class="tbl-sheet__items">' + items + "</div>" +
      slots +
      (mode === "pickup"
        ? '<label class="tbl-field"><span>الاسم</span><input id="tbl-name" placeholder="اسمك" value="' + esc(pickupName) + '"></label>' +
          '<label class="tbl-field"><span>رقم الموبايل</span><input id="tbl-phone" dir="ltr" inputmode="tel" placeholder="01xxxxxxxxx" value="' + esc(pickupPhone) + '"></label>'
        : "") +
      '<label class="tbl-field"><span>ملاحظات (اختياري)</span>' +
      '<input id="tbl-notes" placeholder="مثلًا: من غير شطة" value="' + esc(notes) + '"></label>' +
      '<div class="tbl-sum"><span>الإجمالي</span><strong>' + money(cartTotal(cart)) + " ج.م</strong></div>" +
      '<div class="tbl-sheet__foot"><button type="button" class="tbl-btn tbl-btn--go" data-send="1">ابعت الطلب للمطبخ</button>' +
      '<button type="button" class="tbl-btn tbl-btn--ghost" data-close="1">زوّد من المنيو</button></div>' +
      '<p class="tbl-sheet__fine">الطلب بيوصل للمطبخ' +
      (mode === "pickup" ? " كاستلام من الفرع" : " مربوط بترابيزة " + (table || "—")) + "، والكاشير بيأكده.</p>";
    bindSheet();
  }

  function bindSheet() {
    if (!sheet) return;
    $$("[data-close]", sheet).forEach(function (b) { b.addEventListener("click", closeSheet); });
    var x = $(".tbl-sheet__x", sheet);
    if (x) x.addEventListener("click", closeSheet);
    $$(".tbl-qty button", sheet).forEach(function (b) {
      b.addEventListener("click", function () {
        var cart = getCart();
        var i = parseInt(b.getAttribute("data-i"), 10);
        var d = parseInt(b.getAttribute("data-d"), 10);
        if (!cart[i]) return;
        cart[i].qty = Math.max(0, (cart[i].qty || 1) + d);
        if (cart[i].qty === 0) cart.splice(i, 1);
        setCart(cart);
        var inp = $("#tbl-notes", sheet);
        if (inp) notes = inp.value;
        renderSheet();
      });
    });
    $$(".tbl-slot", sheet).forEach(function (b) {
      b.addEventListener("click", function () {
        $$(".tbl-slot", sheet).forEach(function (o) { o.setAttribute("aria-pressed", o === b ? "true" : "false"); });
      });
    });
    var send = $("[data-send]", sheet);
    if (send) send.addEventListener("click", function () {
      if (send.getAttribute("data-busy") === "1") return;
      send.setAttribute("data-busy", "1");
      send.setAttribute("disabled", "disabled");
      sendFromSheet();
    });
  }

  function openSheet() {
    if (!sheet) {
      sheet = el("div", "tbl-sheet");
      sheet.innerHTML = '<div class="tbl-sheet__card"></div>';
      document.body.appendChild(sheet);
      sheet.addEventListener("click", function (e) { if (e.target === sheet) closeSheet(); });
    }
    notes = "";
    renderSheet();
  }
  function closeSheet() {
    if (sheet && sheet.parentNode) sheet.parentNode.removeChild(sheet);
    sheet = null;
  }

  function sheetErr(msg) {
    if (!sheet) return;
    var card = $(".tbl-sheet__card", sheet);
    if (!card) return;
    var p = $(".tbl-edit__err", card);
    if (!p) {
      p = el("p", "tbl-edit__err");
      var foot = $(".tbl-sheet__foot", card);
      if (foot && foot.parentNode) foot.parentNode.insertBefore(p, foot);
      else card.appendChild(p);
    }
    p.textContent = msg;
  }

  function slotPicked() {
    var on = sheet ? $('.tbl-slot[aria-pressed="true"]', sheet) : null;
    return on ? parseInt(on.getAttribute("data-slot"), 10) : SLOTS[1];
  }

  function sendFromSheet() {
    if (inFlight) return;                 // دوسة مزدوجة = طلب واحد
    var cart = getCart();
    if (!cart.length) return;
    var inp = $("#tbl-notes", sheet);
    var note = inp ? inp.value.trim() : "";
    if (inFlight) return;
    var kind = mode === "pickup" ? "pickup" : "table";
    if (kind === "pickup") {
      var nEl = $("#tbl-name", sheet), pEl = $("#tbl-phone", sheet);
      pickupName = nEl ? nEl.value.trim() : "";
      pickupPhone = pEl ? pEl.value.trim().replace(/\s/g, "") : "";
      var err = "";
      if (pickupName.length < 2) err = "لازم تكتب اسمك عشان نجهّز الطلب باسمك.";
      else if (!/^0?1[0-9]{9}$/.test(pickupPhone)) err = "رقم الموبايل ناقص أو مش مظبوط — 01xxxxxxxxx.";
      if (err) { sheetErr(err); return; }
    }
    var slot = kind === "pickup" ? slotPicked() : null;
    var sig = cartSignature(cart, kind, (table || "") + "/" + (slot || ""));
    var id = stableOrderId(sig);
    var tok = stableToken(sig);
    var payload = {
      v: 1, type: "order", mode: kind, id: id, tok: tok, table: kind === "table" ? table : null,
      ts: Date.now(), status: "new", billId: billId(),
      items: cart.map(function (it) { return { id: it.id || "", qty: it.qty || 1, name: it.name, opt: it.option || it.opt || "", price: (it.unit || 0) * (it.qty || 1) }; }),
      total: cartTotal(cart), note: note, slot: slot,
      customer: kind === "pickup" ? { name: pickupName, phone: pickupPhone } : null,
      etaAt: slot ? Date.now() + slot * 60000 : null,
      text: orderText(kind, cart, table, note, { slot: slot })
    };
    submitOrder(payload);
  }

  /* ---------- إرسال + متابعة ---------- */
  function submitOrder(payload) {
    if (inFlight) return;
    inFlight = true;
    billClosed(payload.billId).then(function (isClosed) {
      if (!isClosed) return false;
      inFlight = false;
      closeSheet();
      showBillClosed();
      return true;
    }).then(function (blocked) {
      if (blocked) return;
      return submitOrderNow(payload);
    });
  }

  function submitOrderNow(payload) {
    var card = sheet ? $(".tbl-sheet__card", sheet) : null;
    if (card) card.innerHTML =
      '<div class="tbl-done"><div class="tbl-wait"><span class="tbl-spin"></span></div>' +
      "<h2>بنبعت طلبك للمطبخ…</h2><p class=\"tbl-done__note\">ثانية واحدة.</p></div>";

    // الطلب بيتسجل في الداتابيز، وكودها هو كود الطلب اللي العميل يشوفه ويتابعه
    mirrorOrder(payload).then(function (res) {
      inFlight = false;
      if (!res || !res.ok) { showSendError(payload); return; }
      if (res.code) payload.id = res.code;
      if (res.total != null) payload.total = res.total;
      clearPending();
      recordHistory(payload);
      setCart([]);
      ssSet(K_ORDER, { id: payload.id, tok: payload.tok || "", table: payload.table, mode: payload.mode, status: "new", at: Date.now(), etaAt: payload.etaAt });
      showTracker(payload);
      showSent(payload);
      // رجوع لصفحة متابعة نضيفة: بيصفّر سلة التطبيق من الذاكرة كمان
      setTimeout(function () { location.replace(trackingUrl(payload.id, payload.tok)); }, 900);
    });
  }

  function showSent(p) {
    var card = sheet ? $(".tbl-sheet__card", sheet) : null;
    if (!card) return;
    var where = p.mode === "pickup"
      ? "استلام من " + BRANCH + (p.slot ? " · بعد " + p.slot + " دقيقة" : "")
      : p.mode === "delivery" ? "توصيل للمنزل" : "ترابيزة " + p.table;
    var url = trackingUrl(p.id, p.tok);
    card.innerHTML =
      '<div class="tbl-done"><div class="tbl-done__ic">' +
      '<svg viewBox="0 0 24 24" width="46" height="46" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#2f6b4f"/><path d="M7 12.4l3.2 3.2L17 9" fill="none" stroke="#fffdf8" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
      "</div><h2>طلبك وصل المطبخ</h2>" +
      '<p class="tbl-done__id">رقم الطلب <b>' + p.id + "</b> · " + where + "</p>" +
      '<p class="tbl-done__note">تقدر تتابع الحالة من هنا في أي وقت — اللينك تحت شغال بعد ما تقفل الصفحة.</p>' +
      '<a class="tbl-btn tbl-btn--go" href="' + url + '">تابع طلبك</a>' +
      '<button type="button" class="tbl-btn tbl-btn--ghost" data-close="1">تمام</button></div>';
    bindSheet();
  }

  function showSendError(p) {
    var card = sheet ? $(".tbl-sheet__card", sheet) : null;
    if (!card) return;
    card.innerHTML =
      '<div class="tbl-done"><div class="tbl-done__ic">' +
      '<svg viewBox="0 0 24 24" width="46" height="46" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#b3402c"/><path d="M12 6.5v7.5M12 17.4v.2" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>' +
      "</div><h2>الطلب ما وصلش للمطبخ</h2>" +
      '<p class="tbl-done__note">النت فصل أو حصلت مشكلة في الإرسال. سلة طلبك لسه موجودة — جرّب تاني، أو ابعته على واتساب.</p>' +
      '<button type="button" class="tbl-btn tbl-btn--go" data-retry="1">جرّب تاني</button>' +
      '<a class="tbl-btn tbl-btn--wa" target="_blank" rel="noopener" href="https://wa.me/' + CFG.phone +
      "?text=" + encodeURIComponent(p.text) + '">ابعته على واتساب</a>' +
      '<button type="button" class="tbl-btn tbl-btn--ghost" data-close="1">رجّعني للمنيو</button></div>';
    var r = $("[data-retry]", card);
    if (r) r.addEventListener("click", function () { submitOrder(p); });
    bindSheet();
  }

  // صفحة المتابعة بقت صفحة مستقلة بتقرأ من الداتابيز بكود الطلب (/track/)
  function trackingUrl(id, tok) {
    try {
      var b = document.documentElement.getAttribute("data-base");
      if (b == null) b = "";
      var u = new URL(b.replace(/\/$/, "") + "/track/", location.origin);
      u.searchParams.set("order", id);
      // الترابيزة تفضل مع العميل في اللينك — ميفقدهاش لما يرجع للمنيو
      var tn = table;
      if (tn && tableCode(tn)) { u.searchParams.set("t", String(tn)); u.searchParams.set("k", tableCode(tn)); }
      return u.toString();
    } catch (e) { return "track/?order=" + id; }
  }
  // لينك المنيو مع الترابيزة (t + k) — عشان العميل ميفقدش الترابيزة
  function menuUrl(n) {
    try {
      var u = new URL(location.href);
      u.searchParams.delete("order");
      u.searchParams.delete("o");
      if (n && tableCode(n)) {
        u.searchParams.set("t", String(n));
        u.searchParams.set("k", tableCode(n));
      } else {
        u.searchParams.delete("t");
        u.searchParams.delete("k");
      }
      return u.toString();
    } catch (e) { return "./"; }
  }

  /* ---------- شريط المتابعة ---------- */
  var tracker = null;
  function removeTracker() {
    if (tracker && tracker.parentNode) tracker.parentNode.removeChild(tracker);
    tracker = null;
    document.body.classList.remove("has-tbl-track");
  }
  function statusLine(o) {
    var st = o.status || "new";
    if (st === "rejected") return STATUS_TXT.rejected;
    if (st === "out") return "طلبك خارج للتوصيل";
    if (st === "ready" && o.mode === "delivery") return "جاهز — بيتحضّر للتوصيل";
    if (st === "ready" && o.mode === "pickup") return "جاهز — تقدر تستلمه من " + BRANCH;
    if (st === "done") return o.mode === "pickup" ? "اترفع من الفرع — بالهنا والشفا" : "تم التسليم — بالهنا والشفا";
    return STATUS_TXT[st] || STATUS_TXT.new;
  }
  function showTracker(o) {
    if (!tracker) {
      tracker = el("div", "tbl-track");
      document.body.appendChild(tracker);
      document.body.classList.add("has-tbl-track");
    }
    var where = o.mode === "pickup" ? "استلام" : o.mode === "delivery" ? "توصيل" : (o.table ? "ترابيزة " + o.table : "");
    var eta = o.mode === "pickup" && o.etaAt && o.status !== "done" ? " · الاستلام حوالي " + hhmm(o.etaAt) : "";
    tracker.setAttribute("data-status", o.status || "new");
    tracker.innerHTML =
      '<span class="tbl-track__dot"></span>' +
      '<div class="tbl-track__txt"><b>طلبك ' + o.id + (where ? " · " + where : "") + "</b>" +
      "<span>" + statusLine(o) + eta + "</span></div>" +
      '<a class="tbl-track__go" href="' + trackingUrl(o.id, o.tok) + '">متابعة</a>' +
      '<button type="button" class="tbl-track__x" aria-label="إغلاق">✕</button>';
    $(".tbl-track__x", tracker).addEventListener("click", function () { removeTracker(); ssDel(K_ORDER); });
  }
  function startPolling() {
    if (pollTimer) return;
    pollTimer = setInterval(function () {
      var saved = ssGet(K_ORDER);
      if (!saved || !saved.id) { clearInterval(pollTimer); pollTimer = null; return; }
      fetchEvents().then(function (evs) {
        var ord = null, latest = null;
        evs.forEach(function (e) {
          if (e.type === "order" && e.id === saved.id) ord = e;
          if (e.type === "status" && e.id === saved.id) latest = e.status;
        });
        if (latest && latest !== saved.status) {
          saved.status = latest;
          ssSet(K_ORDER, saved);
          updateHistoryStatus(saved.id, latest);
        }
        if (ord || latest) {
          var merged = ord || { id: saved.id, tok: saved.tok, table: saved.table, mode: saved.mode, etaAt: saved.etaAt };
          if (!merged.tok && saved.tok) merged.tok = saved.tok;
          merged.status = latest || saved.status;
          showTracker(merged);
          if (latest === "done") { setTimeout(function () { removeTracker(); ssDel(K_ORDER); }, 18000); }
        }
      });
    }, CFG.pollMs);
  }

  /* ---------- شاشة المتابعة (?order=) ---------- */
  /* ---------- تعديل الأوردر قبل تأكيد المطبخ ---------- */
  function editKey(id) { return "tbl.preview.edit." + id; }
  // الستاك لكل تاب لوحده (sessionStorage) — تابات تانية مش بتشوفه
  function readEdits(id) {
    try { var v = JSON.parse(sessionStorage.getItem(editKey(id)) || "null"); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function writeEdits(id, arr) {
    try { sessionStorage.setItem(editKey(id), JSON.stringify(arr.slice(-10))); } catch (e) {}
  }
  function hasUndo(id) { return readEdits(id).length > 0; }

  function phonePretty() {
    var p = String(CFG.phone || "").replace(/\D/g, "");
    if (p.length === 12 && p.indexOf("20") === 0) p = "0" + p.slice(2);
    return p.replace(/(\d{4})(\d{3})(\d{4})/, "$1 $2 $3");
  }
  // رسالة القفل بتختلف حسب حالة الطلب
  function lockText(st) {
    if (st === "rejected") return "المطبخ رفض الطلب — مينفعش تعدّل. كلّم الكاشير على " + phonePretty();
    if (st === "out") return "الطلب خرج للتوصيل — مينفعش تعدّل. كلّم الكاشير على " + phonePretty();
    if (st === "done") return "الطلب خلص — مينفعش تعدّل.";
    return "المطبخ بدأ التحضير — مينفعش تعدّل. كلّم الكاشير على " + phonePretty();
  }
  function showLocked(st) {
    if (editSheet && editSheet.parentNode) editSheet.parentNode.removeChild(editSheet);
    editSheet = null;
    var s = el("div", "tbl-sheet");
    s.innerHTML = '<div class="tbl-sheet__card"><div class="tbl-done">' +
      '<div class="tbl-done__ic">🔒</div><h2>مينفعش تعدّل دلوقتي</h2>' +
      '<p class="tbl-done__note">' + esc(lockText(st)) + "</p>" +
      '<button type="button" class="tbl-btn tbl-btn--ghost" data-x="1">تمام</button></div></div>';
    document.body.appendChild(s);
    s.addEventListener("click", function (e) {
      if (e.target === s || (e.target.closest && e.target.closest("[data-x]"))) {
        if (s.parentNode) s.parentNode.removeChild(s);
      }
    });
    if (window.__tblRefresh) setTimeout(window.__tblRefresh, 400);
  }
  function showEditErr(msg) {
    if (!editSheet) return;
    var card = $(".tbl-sheet__card", editSheet);
    if (!card) return;
    var p = $(".tbl-edit__err", card);
    if (!p) {
      p = el("p", "tbl-edit__err");
      var foot = $(".tbl-sheet__foot", card);
      if (foot && foot.parentNode) foot.parentNode.insertBefore(p, foot);
      else card.appendChild(p);
    }
    p.textContent = msg;
  }

  var editSheet = null;
  function openEdit(order) {
    var draft = {
      id: order.id,
      items: (order.items || []).map(function (it) { return { qty: it.qty || 1, name: it.name, opt: it.opt || "", price: it.price || 0 }; }),
      note: order.note || ""
    };
    if (editSheet) { if (editSheet.parentNode) editSheet.parentNode.removeChild(editSheet); editSheet = null; }
    editSheet = el("div", "tbl-sheet");
    editSheet.innerHTML = '<div class="tbl-sheet__card"></div>';
    document.body.appendChild(editSheet);
    editSheet.addEventListener("click", function (e) { if (e.target === editSheet) closeEdit(); });

    function draftTotal() { return draft.items.reduce(function (a, it) { return a + (it.price || 0); }, 0); }

    function draw() {
      var card = $(".tbl-sheet__card", editSheet);
      var rows = draft.items.map(function (it, i) {
        var unit = it.qty ? (it.price || 0) / it.qty : it.price || 0;
        return '<div class="tbl-li"><div class="tbl-li__n"><strong>' + esc(it.name) + "</strong>" +
          (it.opt ? '<span class="tbl-li__opt">' + esc(it.opt) + "</span>" : "") +
          "<span>" + money(unit) + " ج.م × " + it.qty + " = " + money(it.price) + " ج.م</span></div>" +
          '<div class="tbl-qty"><button type="button" data-q="' + i + '" data-d="-1">−</button>' +
          "<span>" + it.qty + "</span>" +
          '<button type="button" data-q="' + i + '" data-d="1">+</button>' +
          '<button type="button" class="tbl-del" data-del="' + i + '" aria-label="شيل">✕</button></div></div>';
      }).join("");
      card.innerHTML =
        '<div class="tbl-sheet__head"><h2>تعديل الطلب ' + esc(order.id) + "</h2>" +
        '<button type="button" class="tbl-sheet__x" aria-label="إغلاق">✕</button></div>' +
        '<p class="tbl-sheet__note">التعديل مسموح طول ما المطبخ لسه ما أكّدش.</p>' +
        '<div class="tbl-sheet__items">' + (rows || '<p class="tbl-sheet__empty">مفيش أصناف.</p>') + "</div>" +
        '<button type="button" class="tbl-btn tbl-btn--ghost" data-add="1">+ زوّد صنف من المنيو</button>' +
        '<label class="tbl-field"><span>ملاحظات</span><input id="tbl-edit-note" placeholder="مثلًا: من غير شطة" value="' + esc(draft.note) + '"></label>' +
        '<div class="tbl-sum"><span>إجمالي الطلب</span><strong>' + money(draftTotal()) + " ج.م</strong></div>" +
        '<div class="tbl-sheet__foot">' +
        '<button type="button" class="tbl-btn tbl-btn--go" data-save="1">حفظ التعديل</button>' +
        '<button type="button" class="tbl-btn tbl-btn--ghost" data-close="1">إلغاء</button></div>';

      $(".tbl-sheet__x", card).addEventListener("click", closeEdit);
      $$("[data-close]", card).forEach(function (b) { b.addEventListener("click", closeEdit); });
      $$(".tbl-qty button[data-q]", card).forEach(function (b) {
        b.addEventListener("click", function () {
          var i = parseInt(b.getAttribute("data-q"), 10), d = parseInt(b.getAttribute("data-d"), 10);
          var it = draft.items[i];
          if (!it) return;
          var unit = it.qty ? it.price / it.qty : it.price;
          var q = Math.max(0, it.qty + d);
          if (q === 0) draft.items.splice(i, 1);
          else { it.qty = q; it.price = Math.round(unit * q * 100) / 100; }
          draw();
        });
      });
      $$("[data-del]", card).forEach(function (b) {
        b.addEventListener("click", function () {
          draft.items.splice(parseInt(b.getAttribute("data-del"), 10), 1);
          draw();
        });
      });
      $("[data-add]", card).addEventListener("click", function () { openAddPicker(draft, draw); });
      var saveBtn = $("[data-save]", card);
      if (!draft.items.length) {
        saveBtn.setAttribute("disabled", "disabled");
        saveBtn.textContent = "لازم صنف واحد على الأقل";
      }
      saveBtn.addEventListener("click", function () {
        var n = $("#tbl-edit-note", card);
        draft.note = n ? n.value.trim() : "";
        if (!draft.items.length) {
          showEditErr("لازم صنف واحد على الأقل — زوّد صنف أو اقفل الشيت وسيب الطلب زي ما هو.");
          return;
        }
        saveBtn.setAttribute("disabled", "disabled");
        saveBtn.textContent = "بنحفظ…";
        saveEdit(order, draft).then(function (res) {
          if (res && res.keep) { saveBtn.removeAttribute("disabled"); saveBtn.textContent = "حفظ التعديل"; }
        });
      });
    }
    draw();
  }
  function closeEdit() {
    if (editSheet && editSheet.parentNode) editSheet.parentNode.removeChild(editSheet);
    editSheet = null;
  }

  /* ---------- زوّد صنف: نفس شيت الصنف بالاختيارات والإضافات ---------- */
  function menuItems() {
    var md = window.__MENU_DATA__ || {};
    var out = [];
    (md.items || []).forEach(function (it) { if (it && !it.hidden && it.id) out.push(it); });
    return out;
  }
  function itemGroups(it) {
    if (!it) return [];
    if (it.options && it.options.length) {
      return it.options.map(function (g) {
        return { label: g.label || "", required: g.required !== false, multiple: !!g.multiple, choices: (g.choices || []).slice() };
      });
    }
    if (it.option && it.option.choices) {
      return [{ label: it.option.label || "", required: true, multiple: false, choices: it.option.choices.slice() }];
    }
    return [];
  }
  function initSel(gs) {
    return gs.map(function (g) { return (!g.multiple && g.required && g.choices.length) ? [0] : []; });
  }
  function selExtra(gs, sel) {
    var t = 0;
    gs.forEach(function (g, gi) {
      (sel[gi] || []).forEach(function (ci) { var ch = g.choices[ci]; if (ch) t += Number(ch.extra) || 0; });
    });
    return t;
  }
  function selLabel(gs, sel) {
    var parts = [];
    gs.forEach(function (g, gi) {
      var n = (sel[gi] || []).map(function (ci) { var ch = g.choices[ci]; return ch ? ch.name : ""; }).filter(Boolean);
      if (n.length) parts.push(n.join(" + "));
    });
    return parts.join(" · ");
  }
  function selOk(gs, sel) {
    for (var i = 0; i < gs.length; i++) if (gs[i].required && !(sel[i] && sel[i].length)) return false;
    return true;
  }
  function addHead(title) {
    return '<div class="tbl-sheet__head"><h2>' + esc(title) + "</h2>" +
      '<button type="button" class="tbl-sheet__x" aria-label="إغلاق">✕</button></div>';
  }

  function openAddPicker(draft, redraw) {
    var card = $(".tbl-sheet__card", editSheet);
    var items = menuItems();

    function closeX() {
      var x = $(".tbl-sheet__x", card);
      if (x) x.addEventListener("click", function () { redraw(); });
    }

    function listView() {
      card.innerHTML = addHead("زوّد صنف") +
        '<label class="tbl-field"><span>دوّر على صنف</span><input id="tbl-add-q" placeholder="اسم الصنف…" autocomplete="off"></label>' +
        '<div class="tbl-sheet__items" id="tbl-add-list">' +
        (items.length ? items.map(function (it, i) {
          var gs = itemGroups(it);
          return '<div class="tbl-li" data-row="1" data-name="' + esc((it.name || "") + " " + (it.latin || "")) + '">' +
            '<div class="tbl-li__n"><strong>' + esc(it.name) + "</strong>" +
            (gs.length ? '<span class="tbl-li__opt">' + esc(gs.map(function (g) { return g.label; }).filter(Boolean).join(" · ")) + "</span>" : "") +
            "<span>" + money(it.price) + " ج.م</span></div>" +
            '<button type="button" class="tbl-btn tbl-btn--ghost tbl-addbtn" data-pick="' + i + '">' +
            (gs.length ? "اختار" : "أضف") + "</button></div>";
        }).join("") : '<p class="tbl-sheet__empty">المنيو لسه ما اتحمّلش — اقفل الشيت وجرّب تاني.</p>') +
        "</div>" +
        '<div class="tbl-sheet__foot"><button type="button" class="tbl-btn tbl-btn--ghost" data-back="1">رجوع للتعديل</button></div>';
      closeX();
      var inp = $("#tbl-add-q", card);
      if (inp) {
        inp.addEventListener("input", function () {
          var q = inp.value.trim().toLowerCase();
          $$("[data-row]", card).forEach(function (row) {
            var hay = (row.getAttribute("data-name") || "").toLowerCase();
            row.style.display = (!q || hay.indexOf(q) !== -1) ? "" : "none";
          });
        });
      }
      var back = $("[data-back]", card);
      if (back) back.addEventListener("click", function () { redraw(); });
      $$("[data-pick]", card).forEach(function (b) {
        b.addEventListener("click", function () { detailView(items[parseInt(b.getAttribute("data-pick"), 10)]); });
      });
    }

    function detailView(it) {
      var gs = itemGroups(it);
      var sel = initSel(gs);
      var qty = 1;

      function draw() {
        var ex = selExtra(gs, sel);
        var unit = (Number(it.price) || 0) + ex;
        card.innerHTML = addHead(it.name) +
          (it.desc ? '<p class="tbl-sheet__note">' + esc(it.desc) + "</p>" : "") +
          (gs.length ? '<div class="tbl-sheet__items">' + gs.map(function (g, gi) {
            return '<div class="tb-choice"><span class="tb-choice__label">' + esc(g.label) +
              (g.multiple ? " (اختار أكتر من واحد)" : "") + (g.required ? "" : " (اختياري)") + "</span>" +
              '<div class="tb-choice__row">' + g.choices.map(function (ch, ci) {
                var on = (sel[gi] || []).indexOf(ci) >= 0;
                return '<button type="button" class="tb-chip ' + (on ? "is-on" : "") + '" data-g="' + gi + '" data-c="' + ci + '">' +
                  esc(ch.name) + (Number(ch.extra) > 0 ? " +" + ch.extra : "") + "</button>";
              }).join("") + "</div></div>";
          }).join("") + "</div>" : "") +
          '<div class="tb-qty"><span>الكمية</span>' +
          '<div class="tb-qty__controls">' +
          '<button type="button" data-q="-1" aria-label="أقل">−</button><span>' + qty + "</span>" +
          '<button type="button" data-q="1" aria-label="أكتر">+</button></div>' +
          '<strong class="tb-price">' + money(unit * qty) + " ج.م</strong></div>" +
          '<div class="tbl-sheet__foot">' +
          '<button type="button" class="tbl-btn tbl-btn--go" data-addnow="1"' + (selOk(gs, sel) ? "" : " disabled") + ">أضف للتعديل</button>" +
          '<button type="button" class="tbl-btn tbl-btn--ghost" data-back2="1">رجوع</button></div>';
        closeX();
        $$("[data-g]", card).forEach(function (b) {
          b.addEventListener("click", function () {
            var gi = parseInt(b.getAttribute("data-g"), 10), ci = parseInt(b.getAttribute("data-c"), 10);
            var g = gs[gi];
            if (!sel[gi]) sel[gi] = [];
            if (g.multiple) {
              var k = sel[gi].indexOf(ci);
              if (k >= 0) sel[gi].splice(k, 1); else sel[gi].push(ci);
            } else {
              sel[gi] = [ci];
            }
            draw();
          });
        });
        $$("[data-q]", card).forEach(function (b) {
          b.addEventListener("click", function () {
            qty = Math.max(1, Math.min(20, qty + parseInt(b.getAttribute("data-q"), 10)));
            draw();
          });
        });
        var back2 = $("[data-back2]", card);
        if (back2) back2.addEventListener("click", function () { listView(); });
        var addNow = $("[data-addnow]", card);
        if (addNow) addNow.addEventListener("click", function () {
          if (!selOk(gs, sel)) return;
          var label = selLabel(gs, sel);
          var unit = (Number(it.price) || 0) + selExtra(gs, sel);
          var found = null;
          draft.items.forEach(function (x) { if (x.name === it.name && (x.opt || "") === label) found = x; });
          if (found) {
            found.qty += qty;
            found.price = Math.round((found.price + unit * qty) * 100) / 100;
          } else {
            draft.items.push({ qty: qty, name: it.name, opt: label, price: Math.round(unit * qty * 100) / 100 });
          }
          redraw();
        });
      }
      draw();
    }

    listView();
  }

  function saveEdit(order, draft) {
    var itemsT = draft.items.reduce(function (a, it) { return a + (it.price || 0); }, 0);
    var fee = feeOf(order);                       // التوصيل بيفضل على الطلب زي ما هو
    var total = Math.round((itemsT + fee) * 100) / 100;
    // القفل حقيقي: نسأل القناة قبل ما نحفظ، مش نعتمد على الواجهة
    return fetchEventsR().then(function (res) {
      if (!res.ok) { showEditErr("مفيش اتصال — التعديل ما اتحفظش. جرّب تاني."); return { keep: true }; }
      var st = "new";
      res.events.forEach(function (e) { if (e.type === "status" && e.id === order.id) st = e.status; });
      if (st !== "new") { showLocked(st); return { keep: false }; }

      var prev = {
        items: (order.items || []).map(function (i) { return { qty: i.qty, name: i.name, price: i.price }; }),
        note: order.note || "", total: order.total, fee: fee
      };
      var stack = readEdits(order.id);
      stack.push(prev);
      writeEdits(order.id, stack);

      var lines = ["أهلًا " + CFG.brand + " 👋", "تعديل على الطلب " + order.id + ":"];
      draft.items.forEach(function (it) { lines.push((it.qty || 1) + " × " + it.name + " — " + money(it.price)); });
      if (fee) lines.push("التوصيل: " + money(fee) + " ج.م");
      lines.push("الإجمالي: " + money(total) + " ج.م");
      if (draft.note) lines.push("ملاحظات: " + draft.note);

      return publish({
        v: 1, type: "order.edit", id: order.id, billId: order.billId || null,
        ts: Date.now(), items: draft.items, fee: fee, total: total, note: draft.note,
        rev: (order.rev || 1) + 1, text: lines.join("\n")
      }).then(function (ok) {
        if (!ok) { showEditErr("التعديل ما وصلش للمطبخ. جرّب تاني."); return { keep: true }; }
        closeEdit();
        if (window.__tblRefresh) window.__tblRefresh();
        return { keep: false };
      });
    });
  }

  function undoEdit(order) {
    var stack = readEdits(order.id);
    if (!stack.length) return;
    var prev = stack[stack.length - 1];
    var fee = prev.fee != null ? prev.fee : feeOf(order);
    var itemsT = prev.items.reduce(function (a, it) { return a + (it.price || 0); }, 0);
    var total = Math.round((itemsT + fee) * 100) / 100;
    fetchEventsR().then(function (res) {
      if (!res.ok) { window.alert("مفيش اتصال — التعديل ما اترجعش. جرّب تاني."); return; }
      var st = "new";
      res.events.forEach(function (e) { if (e.type === "status" && e.id === order.id) st = e.status; });
      if (st !== "new") { showLocked(st); return; }
      writeEdits(order.id, stack.slice(0, -1));
      publish({
        v: 1, type: "order.edit", id: order.id, billId: order.billId || null,
        ts: Date.now(), items: prev.items, fee: fee, total: total, note: prev.note || "",
        rev: (order.rev || 1) + 1, text: "تعديل على الطلب " + order.id
      }).then(function () { if (window.__tblRefresh) setTimeout(window.__tblRefresh, 600); });
    });
  }

  function itemsSum(billOrders) {
    return billOrders.reduce(function (a, o) {
      return a + (o.items || []).reduce(function (x, it) { return x + (it.price || 0); }, 0);
    }, 0);
  }
  // رسوم الأوردر نفسه (لو مش متسجلة، بنحسبها من الفرق زي القديم)
  function feeOf(o) {
    if (o && o.fee != null) return Math.round((o.fee || 0) * 100) / 100;
    var s = (o && o.items ? o.items : []).reduce(function (a, it) { return a + (it.price || 0); }, 0);
    var d = (o && o.total != null ? o.total : s) - s;
    return d > 0.004 ? Math.round(d * 100) / 100 : 0;
  }
  function billMath(billOrders) {
    var items = Math.round(itemsSum(billOrders) * 100) / 100;
    var fee = Math.round(billOrders.reduce(function (a, o) { return a + feeOf(o); }, 0) * 100) / 100;
    return { items: items, fee: fee, total: Math.round((items + fee) * 100) / 100 };
  }

  function pluralOrders(n) {
    if (n === 1) return "طلب واحد";
    if (n === 2) return "طلبتين";
    if (n >= 3 && n <= 10) return n + " طلبات";
    return n + " طلب";
  }

  function invoiceText(billOrders, total, closed) {
    var lines = ["فاتورة " + CFG.brand, ""];
    billOrders.forEach(function (o) {
      (o.items || []).forEach(function (it) {
        lines.push((it.qty || 1) + " × " + disp(it) + " — " + (it.price || 0) + " ج.م");
      });
    });
    var m = billMath(billOrders);
    if (m.fee) lines.push("", "الأصناف: " + m.items + " ج.م", "التوصيل: " + m.fee + " ج.م");
    lines.push("", "الإجمالي: " + m.total + " ج.م");
    lines.push(closed ? "الفاتورة مقفولة" : "الفاتورة مفتوحة");
    return lines.join("\n");
  }

  function renderTrackingPage(id, tok) {
    tok = String(tok || "").toUpperCase();
    var wrap = el("div", "tbl-trackpage");
    document.body.appendChild(wrap);
    document.body.classList.add("tbl-on-trackpage");
    var bill = null;
    var tN = null;      // رقم الترابيزة بتاع الأوردر ده (لو الطلب على ترابيزة)

    function money2(n) { var v = Number(n); if (!isFinite(v)) v = 0; return (Math.round(v * 100) / 100).toString(); }
    function kindLabel(o) {
      if (o.mode === "pickup") return "استلام من الفرع";
      if (o.mode === "delivery") return "توصيل";
      return o.table ? "ترابيزة " + o.table : "في المحل";
    }
    function dateStr(ts) {
      try {
        return new Date(ts).toLocaleString("ar-EG-u-nu-latn", {
          day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"
        });
      } catch (e) { return ""; }
    }

    function historyHtml(currentBillId) {
      var h = readHistory().filter(function (b) { return b.id !== currentBillId; });
      if (!h.length) return '<p class="tbl-hist__empty">مفيش طلبات قديمة على الجهاز ده.</p>';
      return h.map(function (b) {
        var lines = b.orders.map(function (o) {
          var its = (o.items || []).map(function (it) {
            return '<div class="tbl-hist__li">' + (it.qty || 1) + "× " + esc(it.name) +
              (it.opt || it.option ? '<span class="tbl-hist__opt">' + esc(it.opt || it.option) + "</span>" : "") +
              '<em>' + money2(it.price) + " ج.م</em></div>";
          }).join("");
          var st = o.status || "new";
          return '<div class="tbl-hist__order"><div class="tbl-hist__ohead">' +
            "<b>" + o.orderId + "</b><span>" + (STATUS_TXT[st] || STATUS_TXT.new) + "</span>" +
            '<em>' + money2(o.total) + " ج.م</em></div>" + its + "</div>";
        }).join("");
        return '<details class="tbl-hist__bill"><summary>' +
          '<span>' + dateStr(b.ts) + "</span><b>" + money2(b.total) + " ج.م</b></summary>" +
          '<div class="tbl-hist__meta">' + kindLabel(b) + " · " + pluralOrders(b.orders.length) + " · " + b.id + "</div>" +
          lines + "</details>";
      }).join("");
    }

    function render(o, billOrders) {
      offlineEl = null;
      var bm = billMath(billOrders);
      var total = bm.total;
      var closed = !!bill && !!closedBills[bill.id];
      var ordersHtml = billOrders.map(function (x) {
        var its = (x.items || []).map(function (it) {
          var unit = it.qty ? (it.price || 0) / it.qty : (it.price || 0);
          return '<div class="tbl-hist__li">' + (it.qty || 1) + "× " + esc(it.name) +
            (it.opt || it.option ? '<span class="tbl-hist__opt">' + esc(it.opt || it.option) + "</span>" : "") +
            '<em>' + money2(unit) + " × " + (it.qty || 1) + " = " + money2(it.price) + " ج.م</em></div>";
        }).join("");
        var editable = (x.status || "new") === "new";
        var acts = editable
          ? '<div class="tbl-edit__acts">' +
            '<button type="button" class="tbl-btn tbl-btn--ghost" data-edit="' + esc(x.id) + '">عدّل الطلب</button>' +
            (hasUndo(x.id) ? '<button type="button" class="tbl-btn tbl-btn--ghost" data-undo="' + esc(x.id) + '">رجّع التعديل الأخير</button>' : "") +
            "</div>"
          : '<p class="tbl-lock">' + esc(lockText(x.status)) + "</p>";
        return '<div class="tbl-bill__order" data-status="' + (x.status || "new") + '">' +
          '<div class="tbl-bill__ohead"><b>' + esc(x.id) + (x.edited ? " ✏️" : "") + "</b><span>" + (STATUS_TXT[x.status] || STATUS_TXT.new) + "</span></div>" +
          its +
          (x.note ? '<div class="tbl-bill__note">📝 ' + esc(x.note) + "</div>" : "") +
          '<div class="tbl-bill__osum">إجمالي الطلب: <b>' + money2(x.total) + " ج.م</b>" +
          (feeOf(x) ? " (منها " + money2(feeOf(x)) + " توصيل)" : "") + "</div>" +
          acts + "</div>";
      }).join("");

      wrap.innerHTML =
        '<div class="tbl-trackpage__card">' +
        '<div class="tbl-trackpage__top"><h1>' + (o ? "طلبك " + esc(o.id) : "طلباتك") + "</h1>" +
        "<p>" + (o ? statusLine(o) + (o.mode === "pickup" && o.etaAt ? " · الاستلام حوالي " + hhmm(o.etaAt) : "") : "") + "</p></div>" +
        '<div class="tbl-inv__brand">' + CFG.brand + " · " + dateStr(o ? o.ts : Date.now()) + "</div>" +
        '<p class="tbl-inv__kind">' + kindLabel(o || {}) +
        (o && o.mode === "delivery" && o.customer && o.customer.address ? " · " + esc(o.customer.address) : "") +
        "</p>" +
        '<div class="tbl-bill">' +
        '<div class="tbl-bill__head"><span>' + (closed ? "فاتورتك اتقفلت" : "فاتورتك الحالية") + "</span><b>" + money2(total) + " ج.م</b></div>" +
        (bm.fee
          ? '<div class="tbl-bill__fee"><span>الأصناف</span><span>' + money2(bm.items) + " ج.م</span></div>" +
            '<div class="tbl-bill__fee"><span>التوصيل</span><span>' + money2(bm.fee) + " ج.م</span></div>"
          : "") +
        (ordersHtml || '<p class="tbl-hist__empty">مفيش أوردرات في الفاتورة دي.</p>') +
        "</div>" +
        (closed
          ? '<a class="tbl-btn tbl-btn--go" href="' + esc(menuUrl(tN)) + '" data-newbill="1">ابدأ فاتورة جديدة</a>'
          : '<a class="tbl-btn tbl-btn--go" href="' + esc(menuUrl(tN)) + '">أضف طلب تاني</a>') +
        (closed ? "" :
          (askedTs
            ? '<p class="tbl-trackpage__fine" data-askdone="1">✅ بعتنا للكاشير إنك خلصت — الفاتورة مستنية التصفية.</p>'
            : '<button type="button" class="tbl-btn tbl-btn--ask" data-ask="1">خلصت — اقفل فاتورتي</button>')) +
        '<div class="tbl-inv__acts">' +
        '<button type="button" class="tbl-btn tbl-btn--ghost" data-print="1">اطبع الفاتورة / احفظ PDF</button>' +
        '<a class="tbl-btn tbl-btn--wa" target="_blank" rel="noopener" href="https://wa.me/?text=' +
        encodeURIComponent(invoiceText(billOrders, total, closed)) + '">شارك الفاتورة على واتساب</a>' +
        "</div>" +
        ((o && o.mode === "table")
          ? ""
          : '<h2 class="tbl-hist__title">طلباتك القديمة</h2>' +
            '<div class="tbl-hist">' + historyHtml(bill ? bill.id : null) + "</div>") +
        '<a class="tbl-btn tbl-btn--ghost" href="' + esc(menuUrl(tN)) + '">ارجع للمنيو</a></div>';
    }

    var closedBills = {};
    var askedTs = 0;
    var currentBillOrders = null;
    var offlineEl = null;
    function setOffline(on) {
      if (on) {
        if (!offlineEl || !offlineEl.parentNode) {
          offlineEl = el("div", "tbl-offline", "مفيش اتصال — بنحاول تاني…");
          wrap.insertBefore(offlineEl, wrap.firstChild);
        }
      } else if (offlineEl && offlineEl.parentNode) {
        offlineEl.parentNode.removeChild(offlineEl);
        offlineEl = null;
      }
    }
    function showOffline() {
      if (currentBillOrders) { setOffline(true); return; }   // سيب آخر نسخة معروضة زي ما هي
      wrap.innerHTML = '<div class="tbl-trackpage__card"><h1>مفيش اتصال</h1>' +
        '<p class="tbl-trackpage__fine">النت واقف عندنا دلوقتي — بنحاول تاني لوحدنا. سيب الصفحة مفتوحة.</p>' +
        '<a class="tbl-btn tbl-btn--ghost" href="' + esc(menuUrl(tN)) + '">ارجع للمنيو</a></div>';
      offlineEl = null;
      setOffline(true);
    }
    function poll() {
      return fetchEventsR().then(function (res) {
        if (!res.ok) { showOffline(); return; }
        var evs = res.events;
        var mine = null, statuses = {};
        evs.forEach(function (e) { if (e.type === "bill.close" && e.billId) closedBills[e.billId] = e.ts; });
        evs.forEach(function (e) {
          if (e.type === "order" && e.id === id) mine = e;
          if (e.type === "status" && e.id) statuses[e.id] = e.status;
        });
        setOffline(false);
        // توكن اللينك لازم يطابق — الرقم لوحده مش كفاية
        var wantTok = String((mine && mine.tok) || "").toUpperCase();
        if (!mine || (wantTok && wantTok !== tok)) {
          wrap.innerHTML = '<div class="tbl-trackpage__card"><h1>مش لاقيين الطلب ده</h1>' +
            '<p class="tbl-trackpage__fine">اللينك مش مظبوط. افتح لينك المتابعة اللي وصلك، أو ارجع للمنيو.</p>' +
            '<a class="tbl-btn tbl-btn--ghost" href="' + esc(menuUrl(tN)) + '">ارجع للمنيو</a></div>';
          return;
        }
        mine.status = statuses[id] || mine.status;
        tN = mine.table || null;
        bill = { id: mine.billId || "" };
        var billOrders = evs.filter(function (e) {
          return e.type === "order" && mine.billId && e.billId === mine.billId;
        }).map(function (e) {
          e.status = statuses[e.id] || e.status;
          return e;
        }).sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
        if (!billOrders.length) billOrders = [mine];
        askedTs = 0;
        evs.forEach(function (e) {
          if (e.type === "bill.ask" && e.billId && e.billId === mine.billId) askedTs = Math.max(askedTs, e.ts || 0);
        });
        var edits = {};
        evs.forEach(function (e) { if (e.type === "order.edit" && e.id) edits[e.id] = e; });
        billOrders.forEach(function (x) {
          var ed = edits[x.id];
          if (!ed) return;
          x.items = ed.items || x.items;
          if (ed.fee != null) x.fee = ed.fee;
          x.total = ed.total != null ? ed.total : x.total;
          x.note = ed.note || "";
          x.edited = true;
        });
        // انتهاء تلقائي: فاتورة من غير أي نشاط ٧٥ دقيقة تتقفل
        var lastAct = 0;
        billOrders.forEach(function (x) {
          lastAct = Math.max(lastAct, x.ts || 0, x.statusAt || 0, x.editedAt || 0);
        });
        if (askedTs > lastAct) lastAct = askedTs;
        if (lastAct && Date.now() - lastAct > IDLE_BILL_MS && !closedBills[bill.id]) {
          closedBills[bill.id] = Date.now();
          var flag = "tbl.preview.autoclosed." + bill.id;
          var done = false;
          try { done = sessionStorage.getItem(flag) === "1"; } catch (e) {}
          if (!done) {
            try { sessionStorage.setItem(flag, "1"); } catch (e) {}
            publish({ v: 1, type: "bill.close", billId: bill.id, ts: Date.now(), auto: true });
          }
        }
        currentBillOrders = billOrders;
        render(mine, billOrders);
      });
    }
    document.addEventListener("click", function (e) {
      if (e.target.closest && e.target.closest("[data-print]")) { window.print(); return; }
      var eb = e.target.closest ? e.target.closest("[data-edit]") : null;
      if (eb && currentBillOrders) {
        var oid2 = eb.getAttribute("data-edit");
        var found2 = null;
        currentBillOrders.forEach(function (x) { if (x.id === oid2) found2 = x; });
        if (found2) { openEdit(found2); return; }
      }
      var ub = e.target.closest ? e.target.closest("[data-undo]") : null;
      if (ub && currentBillOrders) {
        var oid3 = ub.getAttribute("data-undo");
        currentBillOrders.forEach(function (x) { if (x.id === oid3) undoEdit(x); });
        return;
      }
      var ask = e.target.closest ? e.target.closest("[data-ask]") : null;
      if (ask && currentBillOrders && bill && bill.id) {
        ask.setAttribute("disabled", "disabled");
        publish({ v: 1, type: "bill.ask", billId: bill.id, ts: Date.now(), mode: mode, table: table })
          .then(function (ok) {
            if (!ok) { ask.removeAttribute("disabled"); return; }
            askedTs = Date.now();
            poll();
          });
        return;
      }
      if (e.target.closest && e.target.closest("[data-newbill]")) {
        var cur = null;
        try { cur = sessionStorage.getItem(K_BILL); } catch (err) {}
        var viewing = bill ? bill.id : null;
        if (cur && viewing && cur !== viewing) {
          if (!window.confirm("عندك فاتورة مفتوحة تانية. تقفلها وتبدأ واحدة جديدة؟")) {
            e.preventDefault();
            return;
          }
        }
        try { sessionStorage.removeItem(K_BILL); } catch (err) {}
      }
    }, true);
    window.__tblRefresh = poll;
    poll();
    setInterval(poll, CFG.pollMs);
  }

  /* ---------- اعتراض شيت التوصيل (شيل «اطلب واتس») ---------- */
  // شيت سلة التوصيل بتاع الموقع (فيه سطور الطلب) — مش شيت الصنف
  // شيت الصنف فيه اختيارات/إضافة، ومينفعش نعترض زرار «أضف للطلب» بتاعه
  function isCartDlg(dlg) {
    if (!dlg) return false;
    if (dlg.querySelector(".tb-lines")) return true;
    return (dlg.getAttribute("aria-label") || "") === "طلبك";
  }

  function sheetValues() {
    var dlg = $("dialog.tb-sheet");
    if (!dlg) return null;
    var inputs = $$("input", dlg);
    var name = "", phone = "", addr = "";
    inputs.forEach(function (i) {
      var ph = (i.getAttribute("placeholder") || "");
      if (/اسمك/.test(ph)) name = i.value.trim();
      else if (/01x|موبايل|هاتف/i.test(ph)) phone = i.value.trim();
      else if (/الشارع|العنوان|عمارة/i.test(ph)) addr = i.value.trim();
    });
    var pickupChip = null;
    $$(".tb-choice__row button", dlg).forEach(function (b) {
      if (/استلام/.test(b.textContent) && b.classList.contains("is-on")) pickupChip = true;
    });
    var totalEl = $(".tb-total strong", dlg) || $(".tb-sum strong", dlg);
    var total = totalEl ? parseFloat(String(totalEl.textContent).replace(/[^\d.]/g, "")) || null : null;
    var note = "";
    inputs.forEach(function (i) {
      var ph = (i.getAttribute("placeholder") || "");
      if (/ملاحظات/.test(ph)) note = i.value.trim();
    });
    return { name: name, phone: phone, address: addr, note: note, total: total, pickup: !!pickupChip, dlg: dlg };
  }

  function billClosed(bid) {
    return fetchEventsR().then(function (res) {
      if (!res.ok) return false;
      var closed = false;
      res.events.forEach(function (e) { if (e.type === "bill.close" && e.billId === bid) closed = true; });
      return closed;
    });
  }
  function showBillClosed() {
    var s = el("div", "tbl-sheet");
    s.innerHTML = '<div class="tbl-sheet__card"><div class="tbl-done">' +
      '<div class="tbl-done__ic">🧾</div><h2>الفاتورة دي اتقفلت</h2>' +
      '<p class="tbl-done__note">فاتورتك القديمة اتصفت. سلة طلبك زي ما هي — ابدأ فاتورة جديدة وهنكمّل.</p>' +
      '<button type="button" class="tbl-btn tbl-btn--go" data-new="1">ابدأ فاتورة جديدة</button></div></div>';
    document.body.appendChild(s);
    s.addEventListener("click", function (e) {
      if (e.target === s || (e.target.closest && e.target.closest("[data-new]"))) {
        try { sessionStorage.removeItem(K_BILL); } catch (err) {}
        if (s.parentNode) s.parentNode.removeChild(s);
        openSheet();
      }
    });
  }

  function captureDelivery(btn) {
    if (inFlight) return false;
    var v = sheetValues();
    if (!v) return false;
    var cart = getCart();
    if (!cart.length) return false;
    var kind = v.pickup ? "pickup" : "delivery";
    var slot = kind === "pickup" ? SLOTS[1] : null;
    var sig = cartSignature(cart, kind, (v.phone || "") + "/" + (slot || ""));
    var id = stableOrderId(sig);
    var tok = stableToken(sig);
    var itemsT = Math.round(cartTotal(cart) * 100) / 100;
    var grand = v.total != null ? v.total : itemsT;
    var fee = Math.round(Math.max(0, grand - itemsT) * 100) / 100;   // رسوم التوصيل بتتحفظ على الطلب
    var payload = {
      v: 1, type: "order", mode: kind, id: id, tok: tok, table: null, ts: Date.now(), status: "new", billId: billId(),
      // بيانات العميل على القناة: التوصيل محتاج العنوان كامل، الاستلام اسم وموبايل بس
      customer: kind === "delivery"
        ? { name: v.name, phone: v.phone, address: v.address }
        : { name: v.name, phone: v.phone },
      items: cart.map(function (it) { return { id: it.id || "", qty: it.qty || 1, name: it.name, opt: it.option || it.opt || "", price: (it.unit || 0) * (it.qty || 1) }; }),
      fee: fee,
      total: Math.round((itemsT + fee) * 100) / 100,
      note: v.note, slot: slot, etaAt: slot ? Date.now() + slot * 60000 : null,
      text: orderText(kind, cart, null, v.note, { slot: slot })
    };
    try { v.dlg.close(); } catch (e) {}
    openSheet();
    var card = $(".tbl-sheet__card", sheet);
    if (card) card.innerHTML =
      '<div class="tbl-done"><div class="tbl-wait"><span class="tbl-spin"></span></div>' +
      "<h2>بنبعت طلبك للمطبخ…</h2><p class=\"tbl-done__note\">ثانية واحدة.</p></div>";
    inFlight = true;
    billClosed(payload.billId).then(function (isClosed) {
      if (!isClosed) return false;
      inFlight = false;
      try { v.dlg.close(); } catch (e) {}
      if (sheet && sheet.parentNode) sheet.parentNode.removeChild(sheet);
      sheet = null;
      showBillClosed();
      return true;
    }).then(function (blocked) {
      if (blocked) return;
      // الطلب بيتسجل في الداتابيز، وكودها هو كود الطلب
      return mirrorOrder(payload).then(function (res) {
        inFlight = false;
        if (!res || !res.ok) { showSendError(payload); return; }
        if (res.code) payload.id = res.code;
        if (res.total != null) payload.total = res.total;
        clearPending();
        recordHistory(payload, v.address);
        setCart([]);
        ssSet(K_ORDER, { id: payload.id, tok: tok, mode: kind, status: "new", at: Date.now(), etaAt: payload.etaAt });
        showTracker(payload);
        showSent(payload);
        setTimeout(function () { location.replace(trackingUrl(payload.id, tok)); }, 900);
      });
    });
    return true;
  }

  /* ---------- تعديل شيت التوصيل (شيل واتساب + استلام الفرع) ---------- */
  function relabelSheet() {
    var dlg = $("dialog.tb-sheet");
    if (!dlg || !dlg.open) return;
    $$("button, a", dlg).forEach(function (b) {
      var t = (b.textContent || "").trim();
      if (/واتساب/.test(t) && /ابعت/.test(t)) b.textContent = "ابعت الطلب للمطبخ";
    });
    $$("p, span, small", dlg).forEach(function (p) {
      var t = p.textContent || "";
      if (/واتساب/.test(t) && !p.children.length) p.textContent = "الطلب بيوصل للمطبخ، والكاشير بيأكده.";
    });
  }

  var sheetWatchTimer = null;
  function watchSheet() {
    var dlg = $("dialog.tb-sheet");
    if (!dlg) {
      if (!sheetWatchTimer) sheetWatchTimer = setInterval(watchSheet, 800);
      return;
    }
    if (sheetWatchTimer) { clearInterval(sheetWatchTimer); sheetWatchTimer = null; }
    if (dlg.getAttribute("data-watched")) return;
    dlg.setAttribute("data-watched", "1");
    new MutationObserver(function () { if (dlg.open) relabelSheet(); })
      .observe(dlg, { attributes: true, attributeFilter: ["open"], childList: true, subtree: true });
    setInterval(function () { if (dlg.open) relabelSheet(); }, 700);
    // شرائح «استلام من الفرع» جوه الشيت القديم
    dlg.addEventListener("click", function (e) {
      var chip = e.target.closest ? e.target.closest(".tb-choice__row button") : null;
      if (!chip) return;
      if (!/استلام/.test(chip.textContent || "")) return;
      e.preventDefault();
      e.stopPropagation();
      try { dlg.close(); } catch (err) {}
      setMode("pickup", true);
      openSheet();
    }, true);
  }

  /* ---------- التشغيل ---------- */
  function boot() {
    var params = new URLSearchParams(location.search);
    var orderParam = params.get("order");
    var raw = params.get("t") !== null ? params.get("t") : params.get("table");

    var kParam = params.get("k");
    var badCode = false;

    // صفحة متابعة طلب
    if (orderParam && /^TB-[A-Z0-9]+$/i.test(orderParam)) {
      removeBar();
      renderTrackingPage(orderParam.toUpperCase(), params.get("o") || "");
      return;
    }

    // صفحات جوه فولدر (المكان / الكيو آر / لوحة الأسعار) — مش صفحات طلب
    if (/\/(info|qr|admin)\/?$/i.test(location.pathname)) {
      mountOwnerLinks();
      return;
    }

    mode = getMode();
    if (raw !== null) {
      var n = /^\d{1,2}$/.test(String(raw).trim()) ? parseInt(raw, 10) : null;
      // الترابيزة بقت بكود موقّع: الرقم والكود لازم يتطابقوا
      if (n && n >= 1 && n <= CFG.tables && codeOk(n, kParam)) {
        table = n; tableAsked = true; mode = "table";
        ssSet(K_TABLE, n);
        try { sessionStorage.setItem(K_MODE, "table"); } catch (e) {}
      }
      else {
        badCode = true; tableAsked = false; mode = null;
        ssDel(K_TABLE);
        try { sessionStorage.removeItem(K_MODE); } catch (e) {}
      }
    } else if (mode === "table") {
      // نرجّع الترابيزة من الجلسة (الرجوع من صفحة المتابعة للمنيو بيفقد t و k)
      var savedT = ssGet(K_TABLE);
      if (typeof savedT === "number" && savedT >= 1 && savedT <= CFG.tables) { table = savedT; tableAsked = true; }
      else { mode = null; tableAsked = false; }
    }

    // رجوع بالباك من غير ?t ومن غير مسار = حالة نضيفة
    if (raw === null && !mode) { ssDel(K_TABLE); table = null; tableAsked = false; }

    dropEmptyBill();
    renderBar();
    renderPill();
    watchSheet();

    var last = ssGet(K_ORDER);
    if (last && last.status === "done") { ssDel(K_ORDER); }
    if (last && last.id && Date.now() - last.at < 6 * 3600 * 1000 && last.status !== "done") {
      showTracker(last);
      startPolling();
    }

    if (badCode) showBadCode();

    // أول شاشة: شريط اختيار المسار (مش نافذة بتحجب المنيو)
    if (!table && !mode) setTimeout(renderPathBar, 300);
    mountOwnerLinks();

    // اعتراض السلة وزرار الإرسال
    document.addEventListener("click", function (e) {
      var cartBtn = e.target.closest ? e.target.closest(".tb-nav__cart, .tb-cartbar") : null;
      if (cartBtn && skipCartIntercept) return;
      if (cartBtn) {
        if (table || mode === "pickup") { e.preventDefault(); e.stopPropagation(); openSheet(); return; }
        if (mode === "delivery") return; // شيت التوصيل بتاع الموقع
        e.preventDefault(); e.stopPropagation();
        var cc = getCart();
        openChooser(cc.length ? "عندك " + cc.length + " صنف في السلة — اختار طريقة الطلب وهنكمّل" : "");
        return;
      }
      // زرار الإرسال جوه شيت سلة التوصيل بس — شيت الصنف مالوش علاقة
      var sendBtn = e.target.closest ? e.target.closest(".tb-sheet__actions button, .tb-sheet__actions a") : null;
      var sendDlg = sendBtn && sendBtn.closest ? sendBtn.closest("dialog.tb-sheet") : null;
      if (sendBtn && isCartDlg(sendDlg)) {
        e.preventDefault(); e.stopPropagation();
        captureDelivery(sendBtn);
        return;
      }
      var a = e.target.closest ? e.target.closest('a[href*="wa.me"]') : null;
      if (a) {
        var inSheet = a.closest("dialog.tb-sheet");
        if (isCartDlg(inSheet)) {            // زرار الإرسال في شيت سلة التوصيل
          e.preventDefault(); e.stopPropagation();
          captureDelivery(a);
          return;
        }
        if (table) tagDirect(a);
      }
    }, true);
  }

  function tagDirect(anchor) {
    var href = anchor.getAttribute("href") || "";
    if (href.indexOf("wa.me") === -1 || !table) return;
    if (anchor.getAttribute("data-tbl-ok")) return;
    var u; try { u = new URL(href); } catch (e) { return; }
    var text = u.searchParams.get("text") || "";
    if (!text || text.indexOf("ترابيزة") !== -1) return;
    var lines = text.split("\n");
    lines.unshift("🪑 ترابيزة " + table + " — الطلب جاي من QR الترابيزة", "");
    u.searchParams.set("text", lines.join("\n"));
    anchor.setAttribute("href", u.toString());
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
