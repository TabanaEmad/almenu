/* تطبيق لقمة — عميل، كاشير، توصيل، مدير. ملف واحد، من غير أي مكتبات. */
(function () {
  "use strict";

  var SUPA = "https://tgduunwipsiqzkpgiqba.supabase.co";
  var KEY = "sb_publishable__trNksfS7sHHooCOvpdUgw_lfAFOulO";
  var SCHEMA = "almenu";
  var CART_KEY = "lokma.cart.v2";
  var SESS_KEY = "lokma.staff.v2";
  var LAST_KEY = "lokma.last.v1";
  var MENU_KEY = "lokma.menu.v2";
  var TABLE_KEY = "lokma.table.v1";
  /* أكواد الترابيزات — لازم تطابق almenu.table_codes في الداتابيز */
  var TBL_CODES = { 1: "bzFS2L", 2: "VLsFYp", 3: "SsAce4", 4: "cFRp22", 5: "xNqNTb", 6: "wYeNf3", 7: "ApM4eR", 8: "nUw98h", 9: "kiUM8A", 10: "gEDxXn", 11: "VQj5HX", 12: "zxVJY5" };
  var TBL_COUNT = 12;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function num(v) { var n = Number(v); return isFinite(n) ? Math.round(n) : 0; }
  function arNum(v) { return String(num(v)).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[+d]; }); }
  function money(n) { return num(n).toLocaleString("ar-EG-u-nu-latn") + " ج.م"; }
  function arTime(ts) {
    try {
      return new Date(ts).toLocaleTimeString("ar-EG-u-nu-latn", { hour: "2-digit", minute: "2-digit" });
    } catch (e) { return ""; }
  }
  function ago(ts) {
    var s = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
    if (s < 60) return "دلوقتي";
    var m = Math.floor(s / 60);
    if (m < 60) return "من " + m + " دقيقة";
    var h = Math.floor(m / 60);
    if (h < 24) return "من " + h + " ساعة";
    return "من " + Math.floor(h / 24) + " يوم";
  }
  function store(k, v) {
    try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
  }
  function load(k, d) {
    try { var raw = localStorage.getItem(k); return raw ? JSON.parse(raw) : d; } catch (e) { return d; }
  }
  function toast(msg) {
    var t = $("#toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("on");
    clearTimeout(t._t);
    t._t = setTimeout(function () { t.classList.remove("on"); }, 3200);
  }

  /* ---------- نداءات السيرفر ---------- */
  function api(path, opts) {
    opts = opts || {};
    var headers = { apikey: KEY, Authorization: "Bearer " + KEY, "Accept-Profile": SCHEMA };
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    if (opts.profile !== false) headers["Content-Profile"] = SCHEMA;
    return fetch(SUPA + "/rest/v1/" + path, {
      method: opts.method || "GET",
      headers: headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      cache: "no-store"
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null;
        try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
        if (!r.ok) {
          var code = (j && (j.message || j.hint || j.error_description || j.error)) || ("HTTP " + r.status);
          var err = new Error(String(code));
          err.status = r.status;
          throw err;
        }
        return j;
      });
    });
  }
  function rpc(fn, body) { return api("rpc/" + fn, { method: "POST", body: body || {} }); }

  var ERR = {
    BAD_PIN: "الكود غلط. جرّب تاني.",
    TOO_MANY: "محاولات كتير غلط. استنى ٥ دقايق وجرّب.",
    NO_SESSION: "الجلسة انتهت. ادخل الكود تاني.",
    NO_PERM: "مالكش صلاحية للحاجة دي.",
    BAD_PHONE: "رقم الموبايل مش صح. اكتبه زي 01012345678.",
    BAD_NAME: "اكتب الاسم (حرفين على الأقل).",
    BAD_ADDRESS: "اكتب العنوان بالتفصيل (٥ حروف على الأقل).",
    BAD_ITEMS: "السلة فاضية.",
    BAD_ITEM: "صنف في السلة مش موجود دلوقتي.",
    BAD_CHOICE: "اختيار في السلة مش متاح دلوقتي. شيله وجرّب.",
    BAD_QTY: "الكمية مش صح.",
    RATE_LIMIT_MINUTE: "استنى شوية قبل ما تبعت طلب تاني.",
    RATE_LIMIT_HOUR: "بعتّ طلبات كتير من الرقم ده. كلّمنا على 01093960624.",
    PIN_IN_USE: "الكود ده مستخدم لموظف تاني. اختار كود مختلف.",
    BAD_PIN_FORMAT: "الكود لازم يكون من ٤ لـ ٨ أرقام.",
    SHIFT_OPEN: "فيه وردية مفتوحة بالفعل.",
    NO_SHIFT: "مفيش وردية مفتوحة.",
    NOT_DRIVER: "الموظف ده مش سواق.",
    NOT_YOURS: "الطلب ده مش عليك.",
    BAD_PRICE: "السعر مش صح."
  };
  function msg(e) {
    var k = String((e && e.message) || "");
    for (var key in ERR) { if (k.indexOf(key) === 0) return ERR[key]; }
    if (e && e.status === 0) return "مفيش نت. جرّب تاني.";
    return "حصل خطأ. جرّب تاني. (" + k.slice(0, 60) + ")";
  }

  /* ---------- الحالة ---------- */
  var S = {
    menu: null, sections: [], items: [], byId: {},
    cart: load(CART_KEY, []) || [],
    staff: load(SESS_KEY, null),
    route: { name: "menu", arg: "" },
    section: "all",
    q: "",
    mode: "delivery",
    table: load(TABLE_KEY, null),
    orders: [],
    filter: "live",
    mgrTab: "home",
    dash: null,
    drivers: [],
    timer: null
  };

  /* ---------- المنيو ---------- */
  function menuUrl() { return "../data.json"; }

  function loadMenu() {
    var cached = load(MENU_KEY, null);
    var fetchFresh = fetch(menuUrl(), { cache: "default" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (d) { if (d && d.items && d.sections) { store(MENU_KEY, d); return d; } throw new Error("bad"); })
      .catch(function () { return cached; });

    var prices = api("menu_items?select=id,price,active")
      .then(function (rows) { var m = {}; (rows || []).forEach(function (r) { m[r.id] = r; }); return m; })
      .catch(function () { return {}; });

    return Promise.all([fetchFresh, prices]).then(function (out) {
      var d = out[0], db = out[1];
      if (!d) return false;
      S.menu = d;
      S.sections = d.sections || [];
      S.items = (d.items || []).map(function (it) {
        var row = db[it.id];
        var copy = {};
        for (var k in it) copy[k] = it[k];
        if (row) { copy.price = row.price; copy.hidden = !row.active; }
        return copy;
      });
      S.byId = {};
      S.items.forEach(function (it) { S.byId[it.id] = it; });
      return true;
    });
  }

  function itemOptions(it) {
    if (it.options && it.options.length) return it.options;
    if (it.option) return [it.option];
    return [];
  }
  function photo(it) {
    if (!it.photo) return "../img/placeholder-360.webp";
    if (it.photo.indexOf("http") === 0) return it.photo;
    return "../" + it.photo;
  }
  function visibleItems(sec) {
    return S.items.filter(function (it) {
      if (it.hidden) return false;
      if (sec && sec !== "all" && it.section !== sec) return false;
      if (S.q) {
        var q = S.q.toLowerCase();
        if ((it.name || "").toLowerCase().indexOf(q) < 0 && (it.latin || "").toLowerCase().indexOf(q) < 0) return false;
      }
      return true;
    });
  }

  /* ---------- السلة ---------- */
  function cartCount() { return S.cart.reduce(function (a, l) { return a + l.qty; }, 0); }
  function cartTotal() { return S.cart.reduce(function (a, l) { return a + l.unit * l.qty; }, 0); }
  function saveCart() { store(CART_KEY, S.cart); }
  function lineKey(id, choices) {
    return id + "|" + (choices || []).map(function (c) { return c.group + ":" + c.name; }).sort().join(",");
  }
  function addToCart(it, choices) {
    choices = choices || [];
    var key = lineKey(it.id, choices);
    var extra = choices.reduce(function (a, c) { return a + num(c.extra); }, 0);
    var found = null;
    for (var i = 0; i < S.cart.length; i++) if (S.cart[i].key === key) found = S.cart[i];
    if (found) found.qty += 1;
    else S.cart.push({
      key: key, id: it.id, name: it.name, base: num(it.price),
      unit: num(it.price) + extra, qty: 1,
      choices: choices.map(function (c) { return { group: c.group, name: c.name }; })
    });
    saveCart();
  }
  function setQty(key, delta) {
    S.cart = S.cart.map(function (l) { return l.key === key ? { key: l.key, id: l.id, name: l.name, base: l.base, unit: l.unit, qty: l.qty + delta, choices: l.choices } : l; })
      .filter(function (l) { return l.qty > 0; });
    saveCart();
  }

  /* ---------- الراوتر ---------- */
  function parseHash() {
    var h = (location.hash || "#/").replace(/^#\/?/, "");
    var parts = h.split("/").filter(Boolean);
    if (!parts.length) return { name: "menu", arg: "" };
    var map = { menu: "menu", cart: "cart", track: "track", staff: "staff", cashier: "cashier", driver: "driver", manager: "manager", install: "install", more: "more" };
    var n = map[parts[0]] || "menu";
    return { name: n, arg: parts[1] || "" };
  }
  /* ---------- الترابيزة من اللينك ---------- */
  function readTableParam() {
    var q;
    try { q = new URLSearchParams(location.search); } catch (e) { return; }
    var raw = q.get("table") || q.get("t");
    if (!raw) return;
    var n = parseInt(String(raw).replace(/[^0-9]/g, ""), 10);
    if (!n || n < 1 || n > 999) return;
    var code = q.get("k") || q.get("code") || TBL_CODES[n] || "";
    S.table = { no: n, code: code };
    S.mode = "table";
    store(TABLE_KEY, S.table);
  }
  function clearTable() {
    S.table = null;
    S.mode = "delivery";
    store(TABLE_KEY, null);
    try {
      var u = new URL(location.href);
      ["table", "t", "k", "code"].forEach(function (k) { u.searchParams.delete(k); });
      history.replaceState(null, "", u.pathname + u.search + u.hash);
    } catch (e) {}
    render();
  }
  function tableUrl(no) {
    var u = new URL(location.href);
    u.hash = "";
    u.search = "";
    return u.origin + u.pathname + "?table=" + no + "&k=" + (TBL_CODES[no] || "");
  }
  function qrSvg(text, px) {
    try {
      var q = qrcode(0, "M");
      q.addData(text);
      q.make();
      return q.createSvgTag({ cellSize: px || 8, margin: 2, scalable: true });
    } catch (e) { return ""; }
  }
  function qrDataUrl(text) {
    try {
      var q = qrcode(0, "M");
      q.addData(text);
      q.make();
      return q.createDataURL(8, 4);
    } catch (e) { return ""; }
  }
  function qrCardHtml(no) {
    var url = tableUrl(no);
    return '<div class="qrcard">' +
      '<div class="qrcard__brand">مطعم لقمة</div>' +
      '<div class="qrcard__no">ترابيزة <b>' + arNum(no) + '</b></div>' +
      '<div class="qrcard__qr">' + qrSvg(url, 10) + '</div>' +
      '<div class="qrcard__hint">امسح واطلب</div>' +
      '<div class="qrcard__url" dir="ltr">' + esc(url.replace(/^https?:\/\//, "")) + '</div>' +
      '</div>';
  }
  function setPageSize(css) {
    var el = document.getElementById("__pagesize");
    if (!el) { el = document.createElement("style"); el.id = "__pagesize"; document.head.appendChild(el); }
    el.textContent = css;
  }
  function showTableQr(no) {
    var url = tableUrl(no);
    var img = qrDataUrl(url);
    openSheet('<div class="sheet__h"><h3>ترابيزة ' + arNum(no) + '</h3>' +
      '<button class="iconbtn" data-act="close-sheet" aria-label="إغلاق">✕</button></div>' +
      '<div class="qrcard">' +
      '<div class="qrcard__brand">مطعم لقمة</div>' +
      '<div class="qrcard__no">ترابيزة <b>' + arNum(no) + '</b></div>' +
      '<div class="qrcard__qr"><img alt="QR" src="' + img + '"></div>' +
      '<div class="qrcard__hint">امسح واطلب</div>' +
      '<div class="qrcard__url" dir="ltr">' + esc(url.replace(/^https?:\/\//, "")) + '</div>' +
      '</div>' +
      '<div class="row" style="margin-top:12px">' +
      '<button class="btn btn--main" data-act="print-qr" data-no="' + num(no) + '">🖨️ اطبع</button>' +
      '<a class="btn" download="lokma-table-' + num(no) + '.gif" href="' + img + '">⬇️ تحميل الصورة</a></div>' +
      '<p class="hint center" style="margin:8px 0 0">الكارت مقاس A6 بالعرض. اطبعه وحطه على الترابيزة.</p>');
  }
  function printQr(no) {
    $("#print").innerHTML = qrCardHtml(no);
    setPageSize("@page{size:A6 landscape;margin:0}");
    document.body.classList.add("printing-qr");
    setTimeout(function () {
      window.print();
      setTimeout(function () { document.body.classList.remove("printing-qr"); }, 1200);
    }, 150);
  }

  function go(hash) {
    if (location.hash === hash) { render(); } else { location.hash = hash; }
  }
  window.addEventListener("hashchange", function () { S.route = parseHash(); render(); });


  /* ---------- هيكل الصفحة ---------- */
  function header(title, sub, right) {
    return '<header class="hd"><div class="hd__row">' +
      '<div class="hd__mark">ل</div>' +
      '<div class="hd__t"><h1>' + esc(title) + '</h1><p>' + esc(sub || "") + '</p></div>' +
      '<div class="hd__b">' + (right || "") + '</div>' +
      '</div>' + (S.table && !S.staff ? '<div class="tblbar">🍽️ طلبك على ترابيزة <b>' + arNum(S.table.no) + '</b></div>' : "") + '</header>';
  }
  function navCustomer(active) {
    var n = cartCount();
    return '<nav class="nav">' +
      navBtn("menu", "🍽️", "المنيو", active) +
      navBtn("cart", "🧺", "السلة", active, n) +
      navBtn("track", "🕒", "طلباتي", active) +
      navBtn("more", "⋯", "أكتر", active) +
      '</nav>';
  }
  function navBtn(name, ic, label, active, count) {
    return '<button data-go="#/' + name + '" aria-current="' + (active === name ? "true" : "false") + '">' +
      '<span class="ic">' + ic + '</span>' + esc(label) +
      (count ? '<span class="cnt">' + count + '</span>' : "") + '</button>';
  }
  function setApp(html) { $("#app").innerHTML = html; }
  function isStaffRoute(n) { return n === "cashier" || n === "driver" || n === "manager"; }

  /* ---------- شيت الصنف ---------- */
  var sheetState = null;
  function openSheet(html) {
    var el = $("#sheet");
    el.innerHTML = '<div class="sheet__b" data-sheet-body>' + html + '</div>';
    el.hidden = false;
    el.onclick = function (e) { if (e.target === el) closeSheet(); };
  }
  function closeSheet() { var el = $("#sheet"); el.hidden = true; el.innerHTML = ""; sheetState = null; }

  function openItem(id) {
    var it = S.byId[id];
    if (!it) return;
    var groups = itemOptions(it);
    sheetState = { id: id, picks: {}, qty: 1 };
    groups.forEach(function (g) {
      sheetState.picks[g.label] = (g.choices && g.choices[0]) ? g.choices[0].name : null;
    });
    drawItemSheet();
  }
  function drawItemSheet() {
    var it = S.byId[sheetState.id];
    var groups = itemOptions(it);
    var extra = 0;
    groups.forEach(function (g) {
      var pick = sheetState.picks[g.label];
      (g.choices || []).forEach(function (c) { if (c.name === pick) extra += num(c.extra); });
    });
    var unit = num(it.price) + extra;
    var html = '<div class="sheet__h"><h3>' + esc(it.name) + '</h3>' +
      '<button class="iconbtn" data-act="close-sheet" aria-label="إغلاق">✕</button></div>';
    if (it.desc) html += '<p class="hint" style="margin:0 0 12px">' + esc(it.desc) + '</p>';
    groups.forEach(function (g) {
      html += '<div class="opt"><div class="opt__l">' + esc(g.label) + '</div><div class="opt__c">';
      (g.choices || []).forEach(function (c) {
        var on = sheetState.picks[g.label] === c.name;
        html += '<button data-act="pick" data-g="' + esc(g.label) + '" data-n="' + esc(c.name) + '" data-x="' + num(c.extra) + '" aria-pressed="' + on + '">' +
          esc(c.name) + (num(c.extra) ? ' <small>+' + num(c.extra) + '</small>' : "") + '</button>';
      });
      html += '</div></div>';
    });
    html += '<div class="row" style="align-items:center;margin-top:14px">' +
      '<div class="qty" style="flex:0 0 auto">' +
      '<button data-act="qty" data-d="-1" aria-label="أقل">−</button><b>' + sheetState.qty + '</b>' +
      '<button data-act="qty" data-d="1" aria-label="أكتر">+</button></div>' +
      '<button class="btn btn--main" data-act="add-item" style="flex:1">أضف للسلة · ' + money(unit * sheetState.qty) + '</button>' +
      '</div>';
    openSheet(html);
  }

  /* ---------- المنيو ---------- */
  function renderMenu() {
    var open = S.menu && S.menu.brand && S.menu.brand.hours ? "" : "";
    var right = '<button class="iconbtn" data-act="search" aria-label="بحث">🔍</button>' +
      '<button class="iconbtn" data-go="#/staff" aria-label="الموظفين">🔐</button>';
    var html = header("لقمة", "مطبخ مصري وكافيه · شبين الكوم", right);
    html += '<div class="chips">' +
      '<button class="chip" data-sec="all" aria-pressed="' + (S.section === "all") + '">الكل</button>' +
      S.sections.map(function (s) {
        return '<button class="chip" data-sec="' + esc(s.id) + '" aria-pressed="' + (S.section === s.id) + '">' + esc(s.name) + '</button>';
      }).join("") + '</div>';
    html += '<main class="main">';
    if (S.q !== "" || $("#qbox")) {
      html += '<div class="field" style="margin-bottom:10px"><input id="qbox" type="search" inputmode="search" placeholder="دوّر على صنف…" value="' + esc(S.q) + '"></div>';
    }
    var secs = S.section === "all" ? S.sections : S.sections.filter(function (s) { return s.id === S.section; });
    var total = 0;
    secs.forEach(function (s) {
      var items = visibleItems(s.id);
      total += items.length;
      if (!items.length) return;
      html += '<div class="sec-h"><h2>' + esc(s.name) + '</h2><span>' + esc(s.latin || "") + '</span></div>';
      if (s.note) html += '<p class="hint" style="margin:-4px 2px 8px">' + esc(s.note) + '</p>';
      html += '<div class="list">' + items.map(itemCard).join("") + '</div>';
    });
    if (!total) html += '<div class="empty"><div>🔎</div>مفيش صنف بالاسم ده.</div>';
    html += '<p class="hint center" style="margin:18px 0 0">' + esc((S.menu && S.menu.brand && S.menu.brand.address) || "") + '</p>';
    html += '</main>' + navCustomer("menu");
    setApp(html);
  }
  function itemCard(it) {
    return '<article class="card item" data-item="' + esc(it.id) + '">' +
      '<img class="item__ph" src="' + esc(photo(it)) + '" alt="" loading="lazy" decoding="async" width="74" height="74">' +
      '<div class="item__b"><div class="item__n">' + esc(it.name) + '</div>' +
      '<div class="item__d">' + esc(it.desc || "") + '</div>' +
      '<div class="item__f"><span class="item__p">' + money(it.price) + '</span>' +
      (itemOptions(it).length ? '<span class="badge badge--dim">فيه اختيارات</span>' : "") +
      '<button class="add" data-act="open-item" data-id="' + esc(it.id) + '">أضف</button></div></div></article>';
  }

  /* ---------- السلة ---------- */
  function renderCart() {
    var html = header("السلة", cartCount() ? cartCount() + " صنف" : "فاضية", '<button class="iconbtn" data-go="#/menu" aria-label="المنيو">🍽️</button>');
    html += '<main class="main">';
    if (!S.cart.length) {
      html += '<div class="empty"><div>🧺</div>السلة فاضية.<br>اختار من المنيو الأول.</div>' +
        '<button class="btn btn--main" data-go="#/menu" style="margin-top:10px">افتح المنيو</button>';
    } else {
      html += '<div class="card">' + S.cart.map(function (l) {
        return '<div class="line"><div class="line__b"><div class="line__n">' + esc(l.name) + '</div>' +
          (l.choices && l.choices.length ? '<div class="line__o">' + l.choices.map(function (c) { return esc(c.name); }).join(" · ") + '</div>' : "") +
          '<div class="line__o">' + money(l.unit) + ' للواحد</div></div>' +
          '<div class="qty"><button data-act="cart-qty" data-key="' + esc(l.key) + '" data-d="-1">−</button><b>' + l.qty + '</b>' +
          '<button data-act="cart-qty" data-key="' + esc(l.key) + '" data-d="1">+</button></div></div>';
      }).join("") + '</div>';

      html += '<div class="card" style="margin-top:10px"><div class="pad">' +
        (S.table
          ? '<div class="tblbar" style="margin-bottom:8px">🍽️ الطلب على ترابيزة <b>' + arNum(S.table.no) + '</b></div>' +
            '<button class="linkbtn" data-act="clear-table">مش قاعد على الترابيزة؟ اطلب توصيل</button>'
          : '<div class="seg" style="margin-bottom:12px">' +
            '<button data-mode="delivery" aria-pressed="' + (S.mode === "delivery") + '">توصيل</button>' +
            '<button data-mode="pickup" aria-pressed="' + (S.mode === "pickup") + '">استلام من المحل</button></div>' +
            '<div class="field"><label for="cname">الاسم</label><input id="cname" autocomplete="name" placeholder="اسمك"></div>' +
            '<div class="field"><label for="cphone">الموبايل</label><input id="cphone" type="tel" inputmode="tel" autocomplete="tel" placeholder="01xxxxxxxxx"></div>' +
            '<div class="field" id="addrField"' + (S.mode === "pickup" ? ' hidden' : '') + '><label for="caddr">العنوان</label>' +
            '<textarea id="caddr" placeholder="الشارع، رقم العمارة، الدور، علامة مميزة"></textarea></div>') +
        '<div class="field"><label for="cnote">ملاحظات (اختياري)</label><input id="cnote" placeholder="مثلاً: من غير شطة"></div>' +
        '</div>' +
        '<div class="tot"><span>الأصناف</span><span>' + money(cartTotal()) + '</span></div>' +
        (S.mode === "delivery" ? '<div class="tot"><span>التوصيل</span><span>١٥ ج.م</span></div>' : "") +
        '<div class="tot" style="border-top:1px solid var(--line)"><span>الإجمالي</span><b>' + money(cartTotal() + (S.mode === "delivery" ? 15 : 0)) + '</b></div>' +
        '<div class="pad"><button class="btn btn--main" data-act="submit-order">' + (S.table ? "ابعت الطلب للترابيزة" : "ابعت الطلب") + '</button>' +
        '<p class="hint center" style="margin:8px 0 0">الدفع كاش عند التسليم. الطلب بيوصل المطبخ على طول.</p></div>' +
        '</div>';
    }
    html += '</main>' + navCustomer("cart");
    setApp(html);
  }

  /* ---------- متابعة الطلب ---------- */
  var STATUS = { new: "وصل للمطبخ", cooking: "بيتجهّز", ready: "جاهز", out: "في الطريق", done: "تم التسليم", rejected: "مرفوض" };
  function renderTrack(code) {
    var last = load(LAST_KEY, null);
    if (!code && last && last.code) code = last.code;
    var html = header("طلباتي", "تابع طلبك خطوة بخطوة", '<button class="iconbtn" data-go="#/menu" aria-label="المنيو">🍽️</button>');
    html += '<main class="main">';
    if (!code) {
      html += '<div class="card pad"><p class="hint" style="margin-top:0">اكتب كود الطلب اللي ظهر لك بعد ما بعتّ (شكله TB-XXXXXXXX).</p>' +
        '<div class="field"><label for="tcode">كود الطلب</label><input id="tcode" dir="ltr" placeholder="TB-XXXXXXXX" autocapitalize="characters"></div>' +
        '<button class="btn btn--main" data-act="track-code">اعرض الطلب</button></div>';
    } else {
      html += '<div id="trackBox" data-code="' + esc(code) + '"><div class="empty">بنجيب حالة الطلب…</div></div>';
    }
    html += '</main>' + navCustomer("track");
    setApp(html);
    if (code) loadTrack(code);
  }
  function loadTrack(code) {
    rpc("get_order_status", { p_code: code }).then(function (rows) {
      var o = rows && rows[0];
      var box = $("#trackBox");
      if (!box) return;
      if (!o) {
        box.innerHTML = '<div class="empty"><div>🤔</div>مفيش طلب بالكود ده.<br>اتأكد من الكود وجرّب تاني.</div>' +
          '<button class="btn" data-act="forget-order">اكتب كود تاني</button>';
        return;
      }
      var order = ["new", "cooking", "ready", "out", "done"];
      var idx = order.indexOf(o.status);
      var steps = order.map(function (k, i) {
        var on = o.status === "rejected" ? false : i <= idx;
        return '<div class="step" data-on="' + (on ? 1 : 0) + '"><div class="step__d">' + (on ? "✓" : (i + 1)) + '</div>' +
          '<div><div class="step__t">' + STATUS[k] + '</div><div class="step__s">' +
          (k === "out" && o.mode === "table" ? "على الترابيزة" : k === "out" && o.mode !== "delivery" ? "استلام من المحل" : "") + '</div></div></div>';
      }).join("");
      var items = (o.items || []).map(function (it) {
        return '<div class="ticket__r"><span>' + esc(it.name) + ' × ' + num(it.qty) + '</span><span>' + money(num(it.price) * num(it.qty)) + '</span></div>';
      }).join("");
      box.innerHTML = '<div class="card pad">' +
        (o.status === "rejected" ? '<div class="badge badge--red" style="margin-bottom:8px">الطلب اترفض — كلّمنا على 01093960624</div>' : "") +
        '<div class="code">' + esc(o.code) + '</div>' +
        '<p class="center hint" style="margin:8px 0 0">' + (o.mode === "delivery" ? "توصيل" : o.mode === "pickup" ? "استلام من المحل" : (o.table_no ? "ترابيزة " + arNum(o.table_no) : "طلب ترابيزة")) + ' · ' + arTime(o.created_at) + '</p>' +
        '<div class="steps">' + steps + '</div>' +
        '<div class="ticket" style="margin-top:8px"><div class="ticket__h">الطلب</div>' + items +
        '<div class="ticket__d"></div>' +
        '<div class="ticket__r"><span>الأصناف</span><span>' + money(o.subtotal) + '</span></div>' +
        (num(o.fee) ? '<div class="ticket__r"><span>التوصيل</span><span>' + money(o.fee) + '</span></div>' : "") +
        '<div class="ticket__r"><b>الإجمالي</b><b>' + money(o.total) + '</b></div></div>' +
        '<button class="btn" data-act="forget-order" style="margin-top:10px">طلب تاني</button>' +
        '</div>';
      if (o.status !== "done" && o.status !== "rejected") {
        clearTimeout(S.timer);
        S.timer = setTimeout(function () { if ($("#trackBox")) loadTrack(code); }, 20000);
      }
    }).catch(function (e) {
      var box = $("#trackBox");
      if (box) box.innerHTML = '<div class="empty">' + esc(msg(e)) + '</div><button class="btn" data-act="retry-track" data-code="' + esc(code) + '">جرّب تاني</button>';
    });
  }

  /* ---------- إرسال الطلب ---------- */
  function submitOrder() {
    var name = ($("#cname") || {}).value || "";
    var phone = ($("#cphone") || {}).value || "";
    var addr = ($("#caddr") || {}).value || "";
    var note = ($("#cnote") || {}).value || "";
    name = name.trim(); phone = phone.trim(); addr = addr.trim(); note = note.trim();
    if (!S.cart.length) { toast(ERR.BAD_ITEMS); return; }
    if (S.mode === "table") {
      if (!S.table || !S.table.no) { toast("مفيش ترابيزة محددة — امسح الكود من على الترابيزة"); return; }
      if (!S.table.code) { toast("كود الترابيزة ناقص — امسح الكود من على الترابيزة"); return; }
    } else {
      if (name.length < 2) { toast(ERR.BAD_NAME); return; }
      if (!/^0?1[0-9]{9}$/.test(phone)) { toast(ERR.BAD_PHONE); return; }
      if (S.mode === "delivery" && addr.length < 5) { toast(ERR.BAD_ADDRESS); return; }
    }
    var btn = $('[data-act="submit-order"]');
    if (btn) { btn.disabled = true; btn.textContent = "بنبعت…"; }
    var items = S.cart.map(function (l) {
      return { id: l.id, qty: l.qty, name: l.name, price: num(l.unit), choices: (l.choices || []).map(function (c) { return { group: c.group, name: c.name }; }) };
    });
    var req = S.mode === "table"
      ? rpc("place_order", {
          p_table: S.table.no, p_code: S.table.code, p_items: items, p_note: note,
          p_client_ref: "app-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8)
        })
      : rpc("place_delivery_order", {
          p_mode: S.mode, p_items: items, p_name: name, p_phone: phone,
          p_address: S.mode === "delivery" ? addr : null, p_note: note, p_slot: null, p_code: null
        });
    req.then(function (rows) {
      var r = rows && rows[0];
      if (!r || !r.code) throw new Error("NO_CODE");
      store(LAST_KEY, { code: r.code, at: Date.now(), total: r.total });
      S.cart = []; saveCart();
      toast("وصل طلبك للمطبخ · " + r.code);
      go("#/track/" + r.code);
    }).catch(function (e) {
      if (btn) { btn.disabled = false; btn.textContent = "ابعت الطلب"; }
      toast(msg(e));
    });
  }

  /* ---------- دخول الموظفين ---------- */
  var pin = "";
  function renderStaff() {
    var html = header("دخول الموظفين", "كاشير · توصيل · إدارة", '<button class="iconbtn" data-go="#/menu" aria-label="رجوع">→</button>');
    html += '<main class="main"><div class="card pad center" style="margin-top:6px">' +
      '<p class="hint" style="margin:0 0 4px">اكتب الكود بتاعك</p>' +
      '<div class="pin">' + [0, 1, 2, 3, 4, 5].map(function (i) {
        return '<i data-on="' + (i < pin.length ? 1 : 0) + '"></i>';
      }).join("") + '</div>' +
      '<div class="pinpad">' +
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (d) { return '<button data-pin="' + d + '">' + d + '</button>'; }).join("") +
      '<button data-pin="del" aria-label="مسح">⌫</button>' +
      '<button data-pin="0">0</button>' +
      '<button data-pin="ok" class="btn--main" style="background:var(--gold);color:#17110e">دخول</button>' +
      '</div>' +
      '<p class="hint" style="margin:14px 0 0">نسيت الكود؟ صاحب المحل بيغيّره من شاشة الإدارة.</p>' +
      '</div></main>';
    setApp(html);
  }
  function pinPress(v) {
    if (v === "del") { pin = pin.slice(0, -1); renderStaff(); return; }
    if (v === "ok") { doLogin(); return; }
    if (pin.length >= 8) return;
    pin += v;
    renderStaff();
    if (pin.length >= 4) { /* المستخدم بيدوس دخول */ }
  }
  function doLogin() {
    if (pin.length < 4) { toast("الكود ٤ أرقام على الأقل"); return; }
    var p = pin;
    pin = "";
    rpc("staff_login", { p_pin: p }).then(function (rows) {
      var r = rows && rows[0];
      if (!r) throw new Error("BAD_PIN");
      S.staff = { token: r.token, role: r.role, name: r.name, branch: r.branch_id };
      store(SESS_KEY, S.staff);
      toast("أهلاً " + (r.name || ""));
      routeForRole();
    }).catch(function (e) { renderStaff(); toast(msg(e)); });
  }
  function routeForRole() {
    if (!S.staff) return go("#/staff");
    if (S.staff.role === "driver") return go("#/driver");
    if (S.staff.role === "owner" || S.staff.role === "manager") return go("#/manager");
    return go("#/cashier");
  }
  function staffOut() {
    if (S.staff) rpc("staff_logout", { p_token: S.staff.token }).catch(function () {});
    S.staff = null; store(SESS_KEY, null); go("#/staff");
  }
  function needStaff(roles) {
    if (!S.staff || !S.staff.token) { go("#/staff"); return false; }
    if (roles && roles.indexOf(S.staff.role) < 0) { toast("مالكش صلاحية هنا"); return false; }
    return true;
  }

  /* ---------- الكاشير ---------- */
  var ROLE_AR = { owner: "صاحب المحل", manager: "مدير", cashier: "كاشير", driver: "توصيل" };
  var MODE_AR = { delivery: "توصيل", pickup: "استلام", table: "ترابيزة" };
  function modeLabel(o) {
    if (o.mode === "table") return o.table_no ? "ترابيزة " + arNum(o.table_no) : "ترابيزة";
    return (MODE_AR[o.mode] || o.mode) + (o.table_no ? " · ترابيزة " + arNum(o.table_no) : "");
  }
  function liveList() {
    return S.orders.filter(function (o) { return ["new", "cooking", "ready", "out"].indexOf(o.status) >= 0; });
  }
  function filteredOrders() {
    var f = S.filter;
    if (f === "live") return liveList();
    if (f === "all") return S.orders;
    return S.orders.filter(function (o) { return o.status === f; });
  }
  function renderCashier() {
    if (!needStaff(["owner", "manager", "cashier"])) return;
    var live = liveList();
    var newN = S.orders.filter(function (o) { return o.status === "new"; }).length;
    var html = header("الكاشير", (S.staff.name || ROLE_AR[S.staff.role]) + " · " + live.length + " طلب شغّال",
      '<button class="iconbtn" data-act="refresh" aria-label="تحديث">↻</button>' +
      '<button class="iconbtn" data-act="staff-out" aria-label="خروج">⎋</button>');
    html += '<main class="main">';
    html += '<div id="shiftBox"></div>';
    html += '<div class="tabs">' +
      tabBtn("live", "الشغّال", live.length) + tabBtn("new", "جديد", newN) + tabBtn("cooking", "بيتجهّز") +
      tabBtn("ready", "جاهز") + tabBtn("out", "في الطريق") + tabBtn("done", "تم") + tabBtn("rejected", "مرفوض") +
      '</div><div id="orders" class="list"></div>';
    html += '</main>';
    html += '<nav class="nav">' +
      navBtn("cashier", "🧾", "الطلبات", "cashier") +
      navBtn("manager", "📊", "الإدارة", "") +
      navBtn("driver", "🛵", "التوصيل", "") +
      '</nav>';
    setApp(html);
    drawOrders();
    loadShift();
    loadOrders();
    loadDrivers();
  }
  function tabBtn(f, label, n) {
    return '<button data-filter="' + f + '" aria-pressed="' + (S.filter === f) + '">' + esc(label) + (n ? " <b>" + n + "</b>" : "") + '</button>';
  }
  function drawOrders() {
    var box = $("#orders");
    if (!box) return;
    var list = filteredOrders();
    if (!list.length) {
      box.innerHTML = '<div class="empty"><div>🍽️</div>' + (S.filter === "live" ? "مفيش طلبات شغّالة دلوقتي." : "مفيش طلبات في القسم ده.") + '</div>';
      return;
    }
    box.innerHTML = list.map(orderCard).join("");
  }
  function itemsLine(o) {
    return (o.items || []).map(function (it) {
      var ch = (it.choices || []).map(function (c) { return c.name; }).filter(Boolean).join(" · ");
      return '<div><b>' + num(it.qty) + '×</b> ' + esc(it.name) + (ch ? ' <span style="color:var(--dim)">(' + esc(ch) + ')</span>' : "") +
        ' <span style="float:left">' + money(num(it.price) * num(it.qty)) + '</span></div>';
    }).join("");
  }
  function orderCard(o) {
    var badge = o.status === "new" ? "badge--gold" : o.status === "cooking" ? "badge--blue" : o.status === "ready" ? "badge--green" : o.status === "out" ? "badge--blue" : o.status === "rejected" ? "badge--red" : "badge--dim";
    var acts = "";
    if (o.status === "new") acts = '<button class="btn btn--main btn--sm" data-act="set-status" data-id="' + o.id + '" data-st="cooking">قبول وابدأ التحضير</button>' +
      '<button class="btn btn--red btn--sm" data-act="set-status" data-id="' + o.id + '" data-st="rejected">رفض</button>';
    else if (o.status === "cooking") acts = '<button class="btn btn--main btn--sm" data-act="set-status" data-id="' + o.id + '" data-st="ready">جاهز</button>';
    else if (o.status === "ready") acts = '<button class="btn btn--main btn--sm" data-act="set-status" data-id="' + o.id + '" data-st="' + (o.mode === "delivery" ? "out" : "done") + '">' + (o.mode === "delivery" ? "خرج مع السواق" : "تم التسليم") + '</button>';
    else if (o.status === "out") acts = '<button class="btn btn--green btn--sm" data-act="set-status" data-id="' + o.id + '" data-st="done">تم التسليم</button>';
    var driverSel = "";
    if (o.mode === "delivery" && ["new", "cooking", "ready"].indexOf(o.status) >= 0 && S.drivers.length) {
      driverSel = '<div class="field" style="margin:10px 0 0"><label>السواق</label><select data-assign="' + o.id + '">' +
        '<option value="">— اختار سواق —</option>' +
        S.drivers.map(function (d) { return '<option value="' + d.id + '"' + (o.driver_id === d.id ? " selected" : "") + '>' + esc(d.name || "سواق") + '</option>'; }).join("") +
        '</select></div>';
    }
    return '<article class="card ord" data-order="' + o.id + '">' +
      '<div class="ord__h"><span class="badge ' + badge + '">' + STATUS[o.status] + '</span>' +
      '<span class="ord__c">' + esc(o.code) + '</span>' +
      '<span class="ord__t">' + ago(o.created_at) + '</span></div>' +
      '<div class="ord__meta"><span class="badge badge--dim">' + (MODE_AR[o.mode] || o.mode) + '</span>' +
      (o.mode === "table" && o.table_no ? '<span>ترابيزة ' + arNum(o.table_no) + '</span>' : "") +
      (o.customer_name ? '<span>👤 ' + esc(o.customer_name) + '</span>' : "") +
      (o.customer_phone ? '<a href="tel:' + esc(o.customer_phone) + '">📞 ' + esc(o.customer_phone) + '</a>' : "") +
      '</div>' +
      (o.customer_address ? '<div class="hint" style="margin-top:4px">📍 ' + esc(o.customer_address) + '</div>' : "") +
      '<div class="ord__i">' + itemsLine(o) + (o.note ? '<div style="color:var(--gold2);margin-top:4px">📝 ' + esc(o.note) + '</div>' : "") + '</div>' +
      '<div class="tot" style="padding:8px 0 0"><span>الإجمالي</span><b>' + money(o.total) + '</b></div>' +
      driverSel +
      '<div class="ord__f">' + acts +
      '<button class="btn btn--ghost btn--sm" data-act="print" data-id="' + o.id + '">🖨️ تذكرة</button></div>' +
      '</article>';
  }
  function loadOrders() {
    if (!S.staff) return Promise.resolve();
    return rpc("staff_orders", { p_token: S.staff.token, p_days: 2 }).then(function (rows) {
      S.orders = rows || [];
      drawOrders();
      var h = $(".hd__t p");
      if (h) h.textContent = (S.staff.name || ROLE_AR[S.staff.role]) + " · " + liveList().length + " طلب شغّال";
    }).catch(function (e) {
      if (String(e.message).indexOf("NO_SESSION") === 0) staffOut();
    });
  }
  function loadDrivers() {
    if (!S.staff) return Promise.resolve();
    if (["owner", "manager", "cashier"].indexOf(S.staff.role) < 0) return Promise.resolve();
    return rpc("staff_drivers", { p_token: S.staff.token }).then(function (rows) {
      S.drivers = rows || [];
      drawOrders();
    }).catch(function () {});
  }
  function setStatus(id, st) {
    rpc("cashier_set_status", { p_token: S.staff.token, p_order: id, p_status: st })
      .then(function () { return loadOrders(); })
      .catch(function (e) { toast(msg(e)); });
  }
  function assignDriver(id, driver) {
    rpc("cashier_assign", { p_token: S.staff.token, p_order: id, p_driver: driver || null })
      .then(function () { toast(driver ? "اتسجّل السواق" : "اتشال السواق"); return loadOrders(); })
      .catch(function (e) { toast(msg(e)); });
  }
  /* ---------- التذكرة ---------- */
  var SHOP = { name: "مطعم لقمة", addr: "شارع الشبان المسلمين، أمام الغرفة التجارية، شبين الكوم", phone: "0109 396 0624" };

  function ticketRows(o) {
    return (o.items || []).map(function (it) {
      var ch = (it.choices || []).map(function (c) { return c.name; }).join(" · ");
      return { qty: num(it.qty), name: it.name, opt: ch, total: num(it.price) * num(it.qty) };
    });
  }

  function ticketHtml(o) {
    var lines = ticketRows(o).map(function (r) {
      return '<div class="tk-item"><div class="tk-item__n">' + r.qty + ' × ' + esc(r.name) + '</div>' +
        (r.opt ? '<div class="tk-item__o">' + esc(r.opt) + '</div>' : '') +
        '<div class="tk-item__p">' + money(r.total) + '</div></div>';
    }).join("");
    return '<div class="tk">' +
      '<div class="tk__shop">' + esc(SHOP.name) + '</div>' +
      '<div class="tk__sub">' + esc(SHOP.addr) + '</div>' +
      '<div class="tk__sub" dir="ltr">' + esc(SHOP.phone) + '</div>' +
      '<div class="tk__hr"></div>' +
      '<div class="tk__code">' + esc(o.code) + '</div>' +
      '<div class="tk__meta">' + arTime(o.created_at) + ' · ' + modeLabel(o) + '</div>' +
      (o.customer_name ? '<div class="tk__row"><span>الاسم</span><b>' + esc(o.customer_name) + '</b></div>' : '') +
      (o.customer_phone ? '<div class="tk__row"><span>تليفون</span><b dir="ltr">' + esc(o.customer_phone) + '</b></div>' : '') +
      (o.customer_address ? '<div class="tk__addr">' + esc(o.customer_address) + '</div>' : '') +
      '<div class="tk__hr"></div>' + lines + '<div class="tk__hr"></div>' +
      (num(o.fee) ? '<div class="tk__row"><span>الأصناف</span><span>' + money(o.subtotal) + '</span></div>' +
        '<div class="tk__row"><span>التوصيل</span><span>' + money(o.fee) + '</span></div>' : '') +
      '<div class="tk__row tk__total"><span>الإجمالي</span><span>' + money(o.total) + '</span></div>' +
      (o.note ? '<div class="tk__note">ملاحظات: ' + esc(o.note) + '</div>' : '') +
      '<div class="tk__hr"></div><div class="tk__foot">شكرًا لطلبك من لقمة</div></div>';
  }

  function printTicket(id) {
    var o = S.orders.filter(function (x) { return x.id === id; })[0];
    if (!o) { toast("مش لاقي الطلب"); return; }
    var html = ticketHtml(o);
    $("#print").innerHTML = html;
    openSheet('<div class="sheet__h"><h3>تذكرة ' + esc(o.code) + '</h3>' +
      '<button class="iconbtn" data-act="close-sheet" aria-label="إغلاق">✕</button></div>' +
      '<div class="paper">' + html + '</div>' +
      '<div class="row" style="margin-top:12px">' +
      '<button class="btn btn--main" data-act="do-print">🖨️ اطبع</button>' +
      (nativePrint() ? '' : '<button class="btn" data-act="share-ticket" data-id="' + esc(o.id) + '">📤 مشاركة</button>') + '</div>' +
      '<p class="hint center" style="margin:8px 0 0">' + (nativePrint()
        ? 'هتفتح نافذة الطباعة بتاعة أندرويد — اختار الطابعة أو «حفظ PDF».'
        : 'للطابعة الحرارية ٥٨ مم: اختار مقاس ورق 58mm والهامش صفر.') + '</p>');
  }

  function nativePrint() { return !!(window.AndroidPrint && typeof window.AndroidPrint.print === "function"); }

  function doPrint() {
    if (nativePrint()) { try { window.AndroidPrint.print(); return; } catch (e) {} }
    setPageSize("@page{size:58mm auto;margin:0}");
    document.body.classList.remove("printing-qr");
    setTimeout(function () { window.print(); }, 150);
  }

  function wrapLines(ctx, text, maxW) {
    var words = String(text).split(/\s+/), out = [], line = "";
    words.forEach(function (w) {
      var test = line ? line + " " + w : w;
      if (ctx.measureText(test).width > maxW && line) { out.push(line); line = w; }
      else { line = test; }
    });
    if (line) out.push(line);
    return out;
  }

  function ticketCanvas(o) {
    var W = 384, pad = 18, scale = 2;
    var items = ticketRows(o);
    var blocks = [];
    blocks.push({ t: SHOP.name, s: 22, b: 1, a: "c" });
    blocks.push({ t: SHOP.addr, s: 13, a: "c", wrap: 1 });
    blocks.push({ t: SHOP.phone, s: 13, a: "c" });
    blocks.push({ hr: 1 });
    blocks.push({ t: o.code, s: 20, b: 1, a: "c", ltr: 1 });
    blocks.push({ t: arTime(o.created_at) + " · " + modeLabel(o), s: 13, a: "c" });
    if (o.customer_name) blocks.push({ l: "الاسم", r: o.customer_name, s: 14 });
    if (o.customer_phone) blocks.push({ l: "تليفون", r: o.customer_phone, s: 14, ltrR: 1 });
    if (o.customer_address) blocks.push({ t: o.customer_address, s: 13, wrap: 1 });
    blocks.push({ hr: 1 });
    items.forEach(function (it) {
      blocks.push({ l: it.qty + " × " + it.name, r: money(it.total), s: 14, b: 1 });
      if (it.opt) blocks.push({ t: it.opt, s: 12, dim: 1 });
    });
    blocks.push({ hr: 1 });
    if (num(o.fee)) {
      blocks.push({ l: "الأصناف", r: money(o.subtotal), s: 13 });
      blocks.push({ l: "التوصيل", r: money(o.fee), s: 13 });
    }
    blocks.push({ l: "الإجمالي", r: money(o.total), s: 18, b: 1 });
    if (o.note) blocks.push({ t: "ملاحظات: " + o.note, s: 12, wrap: 1 });
    blocks.push({ hr: 1 });
    blocks.push({ t: "شكرًا لطلبك من لقمة", s: 13, a: "c" });

    var meas = document.createElement("canvas").getContext("2d");
    function fnt(s, b) { return (b ? "700 " : "400 ") + s + "px Cairo, Tahoma, sans-serif"; }
    var H = pad;
    blocks.forEach(function (b) {
      if (b.hr) { b.h = 14; }
      else {
        meas.font = fnt(b.s, b.b);
        var lines = b.wrap ? wrapLines(meas, b.t, W - pad * 2) : [b.t];
        b.lines = lines;
        b.h = lines.length * Math.round(b.s * 1.55) + 4;
      }
      H += b.h;
    });
    H += pad;

    var c = document.createElement("canvas");
    c.width = W * scale; c.height = H * scale;
    var ctx = c.getContext("2d");
    ctx.scale(scale, scale);
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = "top";
    var y = pad;
    blocks.forEach(function (b) {
      if (b.hr) {
        ctx.strokeStyle = "#888"; ctx.setLineDash([4, 3]); ctx.beginPath();
        ctx.moveTo(pad, y + 6); ctx.lineTo(W - pad, y + 6); ctx.stroke(); ctx.setLineDash([]);
        y += b.h; return;
      }
      ctx.font = fnt(b.s, b.b);
      ctx.fillStyle = b.dim ? "#555" : "#000";
      if (b.l !== undefined) {
        ctx.textAlign = "right"; ctx.fillText(b.l, W - pad, y + 2);
        ctx.textAlign = "left"; ctx.fillText(b.r, pad, y + 2);
      } else {
        var align = b.a === "c" ? "center" : "right";
        ctx.textAlign = align;
        var x = align === "center" ? W / 2 : W - pad;
        b.lines.forEach(function (ln, i) { ctx.fillText(ln, x, y + 2 + i * Math.round(b.s * 1.55)); });
      }
      y += b.h;
    });
    return c;
  }

  function shareTicket(id) {
    var o = S.orders.filter(function (x) { return x.id === id; })[0];
    if (!o) return;
    var c = ticketCanvas(o);
    c.toBlob(function (blob) {
      if (!blob) { toast("مش قادر أجهّز الصورة"); return; }
      var file = new File([blob], "ticket-" + o.code + ".png", { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: "تذكرة " + o.code }).catch(function () {});
      } else {
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "ticket-" + o.code + ".png";
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
        toast("اتحفظت صورة التذكرة");
      }
    }, "image/png");
  }

  /* ---------- الوردية ---------- */
  function loadShift() {
    if (!S.staff) return;
    rpc("shift_current", { p_token: S.staff.token }).then(drawShift).catch(function () {});
  }
  function drawShift(sh) {
    var box = $("#shiftBox");
    if (!box) return;
    if (!sh) {
      box.innerHTML = '<div class="card pad" style="margin-bottom:10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">' +
        '<div style="flex:1;min-width:140px"><b>الوردية مقفولة</b><div class="hint">افتح وردية عشان تتسجل مبيعاتك.</div></div>' +
        '<input id="openCash" type="number" inputmode="numeric" placeholder="نقدية البداية" style="width:120px;background:var(--bg2);border:1px solid var(--line);border-radius:10px;padding:10px">' +
        '<button class="btn btn--main btn--sm" data-act="shift-open">افتح</button></div>';
    } else {
      box.innerHTML = '<div class="card pad" style="margin-bottom:10px">' +
        '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">' +
        '<div style="flex:1;min-width:120px"><b>وردية مفتوحة</b><div class="hint">من ' + arTime(sh.opened_at) + ' · ' + num(sh.orders_count) + ' طلب</div></div>' +
        '<div style="text-align:left"><div class="hint">مبيعات الوردية</div><b style="color:var(--gold2);font-size:18px">' + money(sh.sales_total) + '</b></div>' +
        '</div>' +
        '<div class="row" style="margin-top:10px"><input id="closeCash" type="number" inputmode="numeric" placeholder="النقدية في الدرج" style="background:var(--bg2);border:1px solid var(--line);border-radius:10px;padding:10px">' +
        '<button class="btn btn--sm" data-act="shift-close" style="flex:0 0 auto">اقفل الوردية</button></div>' +
        '</div>';
    }
  }
  function shiftOpen() {
    var v = num(($("#openCash") || {}).value);
    rpc("shift_open", { p_token: S.staff.token, p_cash: v }).then(function () { toast("اتفتحت الوردية"); loadShift(); })
      .catch(function (e) { toast(msg(e)); });
  }
  function shiftClose() {
    var v = num(($("#closeCash") || {}).value);
    rpc("shift_close", { p_token: S.staff.token, p_counted: v }).then(function (r) {
      var diff = num(r.difference);
      openSheet('<div class="sheet__h"><h3>الوردية اتقفلت</h3><button class="iconbtn" data-act="close-sheet">✕</button></div>' +
        '<div class="ticket"><div class="ticket__r"><span>عدد الطلبات</span><b>' + num(r.orders_count) + '</b></div>' +
        '<div class="ticket__r"><span>المبيعات</span><b>' + money(r.sales_total) + '</b></div>' +
        '<div class="ticket__r"><span>نقدية البداية</span><span>' + money(r.opening_cash) + '</span></div>' +
        '<div class="ticket__r"><span>المعدود</span><span>' + money(r.counted_cash) + '</span></div>' +
        '<div class="ticket__d"></div>' +
        '<div class="ticket__r"><b>الفرق</b><b style="color:' + (diff === 0 ? "var(--gold2)" : diff < 0 ? "#f0968a" : "#7dd3a0") + '">' + money(diff) + '</b></div></div>' +
        '<button class="btn btn--main" data-act="close-sheet" style="margin-top:12px">تمام</button>');
      loadShift();
    }).catch(function (e) { toast(msg(e)); });
  }

  /* ---------- التوصيل ---------- */
  function renderDriver() {
    if (!needStaff(["owner", "manager", "driver"])) return;
    var html = header("التوصيل", (S.staff.name || "سواق") + " · طلباتك", 
      '<button class="iconbtn" data-act="refresh" aria-label="تحديث">↻</button>' +
      '<button class="iconbtn" data-act="staff-out" aria-label="خروج">⎋</button>');
    html += '<main class="main"><div id="driverList" class="list"><div class="empty">بنجيب طلباتك…</div></div></main>';
    html += '<nav class="nav">' + navBtn("driver", "🛵", "طلباتي", "driver") + navBtn("cashier", "🧾", "الكاشير", "") + '</nav>';
    setApp(html);
    loadDriverOrders();
  }
  function loadDriverOrders() {
    if (!S.staff) return;
    rpc("driver_my_orders", { p_token: S.staff.token }).then(function (rows) {
      S.orders = rows || [];
      var box = $("#driverList");
      if (!box) return;
      if (!S.orders.length) { box.innerHTML = '<div class="empty"><div>🛵</div>مفيش طلبات عليك دلوقتي.<br>استنى لما الكاشير يسندلك طلب.</div>'; return; }
      box.innerHTML = S.orders.map(function (o) {
        var done = o.status === "done";
        var maps = o.customer_address ? "https://maps.google.com/?q=" + encodeURIComponent(o.customer_address + " شبين الكوم") : "";
        return '<article class="card ord">' +
          '<div class="ord__h"><span class="badge ' + (done ? "badge--dim" : o.status === "out" ? "badge--blue" : "badge--green") + '">' + (done ? "تم التسليم" : o.status === "out" ? "في الطريق" : "جاهز للخروج") + '</span>' +
          '<span class="ord__c">' + esc(o.code) + '</span><span class="ord__t">' + ago(o.created_at) + '</span></div>' +
          '<div style="font-weight:700;margin:2px 0">' + esc(o.customer_name || "عميل") + '</div>' +
          (o.customer_address ? '<div class="hint">📍 ' + esc(o.customer_address) + '</div>' : "") +
          '<div class="row" style="margin:8px 0">' +
          (o.customer_phone ? '<a class="btn btn--sm" href="tel:' + esc(o.customer_phone) + '">📞 اتصل</a>' : "") +
          (maps ? '<a class="btn btn--sm" href="' + esc(maps) + '" target="_blank" rel="noopener">🗺️ الخريطة</a>' : "") +
          '</div>' +
          '<div class="ord__i">' + itemsLine(o) + (o.note ? '<div style="color:var(--gold2)">📝 ' + esc(o.note) + '</div>' : "") + '</div>' +
          '<div class="tot" style="padding:8px 0 0"><span>التحصيل</span><b>' + money(o.total) + '</b></div>' +
          '<div class="ord__f">' + (done ? "" :
            (o.status !== "out" ? '<button class="btn btn--sm" data-act="driver-out" data-id="' + o.id + '">خرجت بالطلب</button>' : "") +
            '<button class="btn btn--green btn--sm" data-act="driver-done" data-id="' + o.id + '">تم التسليم</button>') +
          '</div></article>';
      }).join("");
    }).catch(function (e) {
      var box = $("#driverList");
      if (box) box.innerHTML = '<div class="empty">' + esc(msg(e)) + '</div>';
    });
  }
  function driverAction(act, id) {
    var call = act === "driver-done"
      ? rpc("driver_done", { p_token: S.staff.token, p_order: id })
      : rpc("cashier_set_status", { p_token: S.staff.token, p_order: id, p_status: "out" });
    call.then(function () { toast(act === "driver-done" ? "اتسجل التسليم" : "يلا بينا"); loadDriverOrders(); })
      .catch(function (e) { toast(msg(e)); });
  }

  /* ---------- المدير ---------- */
  function renderManager() {
    if (!needStaff(["owner", "manager"])) return;
    var html = header("الإدارة", (S.staff.name || ROLE_AR[S.staff.role]), 
      '<button class="iconbtn" data-act="refresh" aria-label="تحديث">↻</button>' +
      '<button class="iconbtn" data-act="staff-out" aria-label="خروج">⎋</button>');
    html += '<main class="main">' +
      '<div class="tabs">' +
      mgrTab("home", "نظرة عامة") + mgrTab("orders", "الطلبات") + mgrTab("items", "الأصناف والأسعار") +
      mgrTab("staff", "الموظفين") + mgrTab("branches", "الفروع") + mgrTab("shifts", "الورديات") + mgrTab("tables", "الترابيزات") +
      '</div><div id="mgrBody"></div></main>';
    html += '<nav class="nav">' + navBtn("manager", "📊", "الإدارة", "manager") + navBtn("cashier", "🧾", "الكاشير", "") + '</nav>';
    setApp(html);
    drawMgr();
  }
  function mgrTab(id, label) {
    return '<button data-mgr="' + id + '" aria-pressed="' + (S.mgrTab === id) + '">' + esc(label) + '</button>';
  }
  function drawMgr() {
    var box = $("#mgrBody");
    if (!box) return;
    if (S.mgrTab === "home") return drawDash(box);
    if (S.mgrTab === "orders") return drawMgrOrders(box);
    if (S.mgrTab === "items") return drawMgrItems(box);
    if (S.mgrTab === "staff") return drawMgrStaff(box);
    if (S.mgrTab === "branches") return drawMgrBranches(box);
    if (S.mgrTab === "shifts") return drawMgrShifts(box);
    if (S.mgrTab === "tables") return drawMgrTables(box);
  }
  function drawDash(box) {
    box.innerHTML = '<div class="empty">بنحسب الأرقام…</div>';
    rpc("mgr_dashboard", { p_token: S.staff.token, p_days: 1 }).then(function (d) {
      S.dash = d;
      var top = (d.top || []).map(function (t) {
        return '<div class="ticket__r"><span>' + esc(t.name) + '</span><span>' + num(t.qty) + ' × · ' + money(t.total) + '</span></div>';
      }).join("") || '<div class="hint">مفيش مبيعات لسه.</div>';
      var days = (d.by_day || []);
      var max = Math.max.apply(null, days.map(function (x) { return num(x.total); }).concat([1]));
      box.innerHTML =
        '<div class="kpi">' +
        kpi("طلبات النهاردة", num(d.orders)) + kpi("مبيعات (تم تسليمها)", money(d.revenue)) +
        kpi("متوسط الفاتورة", money(d.avg)) + kpi("شغّال دلوقتي", num(d.new) + num(d.cooking) + num(d.ready) + num(d.out)) +
        '</div>' +
        '<div class="card pad" style="margin-bottom:10px"><b>توزيع الطلبات</b>' +
        '<div class="ticket" style="margin-top:8px">' +
        '<div class="ticket__r"><span>توصيل</span><b>' + num(d.delivery) + '</b></div>' +
        '<div class="ticket__r"><span>استلام</span><b>' + num(d.pickup) + '</b></div>' +
        '<div class="ticket__r"><span>ترابيزات</span><b>' + num(d.table) + '</b></div>' +
        '</div></div>' +
        '<div class="card pad" style="margin-bottom:10px"><b>آخر ٧ أيام</b>' +
        days.map(function (x) {
          return '<div style="margin-top:6px"><div class="hint" style="display:flex;justify-content:space-between"><span>' + esc(x.day) + '</span><span>' + money(x.total) + ' · ' + num(x.n) + ' طلب</span></div>' +
            '<div class="bar"><i style="width:' + Math.round(num(x.total) / max * 100) + '%"></i></div></div>';
        }).join("") + '</div>' +
        '<div class="card pad"><b>الأكثر طلبًا</b><div class="ticket" style="margin-top:8px">' + top + '</div></div>';
    }).catch(function (e) { box.innerHTML = '<div class="empty">' + esc(msg(e)) + '</div>'; });
  }
  function kpi(label, val) { return '<div class="kpi__c"><span>' + esc(label) + '</span><b>' + esc(val) + '</b></div>'; }
  function drawMgrOrders(box) {
    S.filter = "all";
    box.innerHTML = '<p class="hint" style="margin:0 0 8px">آخر الطلبات (٢٤ ساعة)</p><div id="orders" class="list"></div>';
    if (!S.orders.length) { loadOrders().then(drawOrders); } else { drawOrders(); }
    setTimeout(function () { if ($("#orders")) drawOrders(); }, 50);
  }
  function drawMgrItems(box) {
    box.innerHTML = '<div class="empty">بنجيب الأصناف…</div>';
    rpc("mgr_items", { p_token: S.staff.token }).then(function (rows) {
      box.innerHTML = '<p class="hint" style="margin-top:0">غيّر السعر واكتب الرقم الجديد. السعر ده هو اللي بيتحسب في الطلبات الجديدة على طول.</p>' +
        '<div class="list">' + (rows || []).map(function (it) {
          return '<div class="card pad" style="padding:10px">' +
            '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">' +
            '<div style="flex:1;min-width:120px"><b>' + esc(it.name) + '</b>' + (it.active ? "" : ' <span class="badge badge--red">موقوف</span>') + '</div>' +
            '<input type="number" inputmode="numeric" value="' + num(it.price) + '" data-price="' + esc(it.id) + '" style="width:92px;background:var(--bg2);border:1px solid var(--line);border-radius:10px;padding:9px">' +
            '<button class="btn btn--sm" data-act="save-price" data-id="' + esc(it.id) + '">حفظ</button>' +
            '<button class="btn btn--sm" data-act="toggle-item" data-id="' + esc(it.id) + '" data-active="' + (it.active ? 0 : 1) + '">' + (it.active ? "إيقاف" : "تشغيل") + '</button>' +
            '</div></div>';
        }).join("") + '</div>';
    }).catch(function (e) { box.innerHTML = '<div class="empty">' + esc(msg(e)) + '</div>'; });
  }
  function drawMgrStaff(box) {
    box.innerHTML = '<div class="empty">بنجيب الموظفين…</div>';
    rpc("mgr_staff_list", { p_token: S.staff.token }).then(function (rows) {
      box.innerHTML = '<div class="card pad" style="margin-bottom:10px"><b>موظف جديد</b>' +
        '<div class="field" style="margin-top:8px"><label>الاسم</label><input id="sName" placeholder="اسم الموظف"></div>' +
        '<div class="field"><label>الوظيفة</label><select id="sRole"><option value="cashier">كاشير</option><option value="driver">توصيل</option><option value="manager">مدير</option><option value="owner">صاحب المحل</option></select></div>' +
        '<div class="field"><label>كود الدخول (٤-٨ أرقام)</label><input id="sPin" type="tel" inputmode="numeric" placeholder="مثلاً 4821"></div>' +
        '<div class="field"><label>الموبايل (اختياري)</label><input id="sPhone" type="tel" inputmode="tel" placeholder="01xxxxxxxxx"></div>' +
        '<button class="btn btn--main" data-act="save-staff">أضف الموظف</button></div>' +
        '<div class="list">' + (rows || []).map(function (st) {
          return '<div class="card pad" style="padding:10px"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">' +
            '<div style="flex:1;min-width:120px"><b>' + esc(st.name || "بدون اسم") + '</b>' +
            '<div class="hint">' + ROLE_AR[st.role] + (st.has_pin ? "" : " · مفيش كود") + (st.active ? "" : " · موقوف") + '</div></div>' +
            '<button class="btn btn--sm" data-act="edit-staff" data-id="' + st.id + '" data-name="' + esc(st.name || "") + '" data-role="' + st.role + '" data-phone="' + esc(st.phone || "") + '">تعديل</button>' +
            '<button class="btn btn--sm" data-act="toggle-staff" data-id="' + st.id + '" data-name="' + esc(st.name || "") + '" data-role="' + st.role + '" data-phone="' + esc(st.phone || "") + '" data-active="' + (st.active ? 0 : 1) + '">' + (st.active ? "إيقاف" : "تشغيل") + '</button>' +
            '</div></div>';
        }).join("") + '</div>';
    }).catch(function (e) { box.innerHTML = '<div class="empty">' + esc(msg(e)) + '</div>'; });
  }
  function drawMgrBranches(box) {
    box.innerHTML = '<div class="empty">بنجيب الفروع…</div>';
    rpc("mgr_branches", { p_token: S.staff.token }).then(function (rows) {
      box.innerHTML = '<div class="card pad" style="margin-bottom:10px"><b>فرع جديد</b>' +
        '<div class="field" style="margin-top:8px"><label>اسم الفرع</label><input id="bName" placeholder="مثلاً: فرع شبين الكوم"></div>' +
        '<div class="field"><label>العنوان</label><input id="bAddr" placeholder="الشارع والعلامة"></div>' +
        '<div class="field"><label>التليفون</label><input id="bPhone" type="tel" placeholder="01xxxxxxxxx"></div>' +
        '<button class="btn btn--main" data-act="save-branch">أضف الفرع</button></div>' +
        '<div class="list">' + (rows || []).map(function (b) {
          return '<div class="card pad" style="padding:10px"><b>' + esc(b.name) + '</b>' +
            '<div class="hint">' + esc(b.address || "") + (b.phone ? " · " + esc(b.phone) : "") + '</div></div>';
        }).join("") + '</div>';
    }).catch(function (e) { box.innerHTML = '<div class="empty">' + esc(msg(e)) + '</div>'; });
  }
  function drawMgrTables(box) {
    var html = '<div class="card pad" style="margin-bottom:10px">' +
      '<b>ترابيزات المحل</b>' +
      '<p class="hint" style="margin:6px 0 0">كل ترابيزة ليها كود QR ثابت. اطبع الكارت وحطه على الترابيزة، وأول ما العميل يمسحه الطلب بيوصل الكاشير مربوط بالترابيزة.</p>' +
      '</div><div class="list">';
    for (var i = 1; i <= TBL_COUNT; i++) {
      var code = TBL_CODES[i] || "";
      html += '<div class="card pad" style="padding:10px">' +
        '<div style="display:flex;gap:8px;align-items:center">' +
        '<b style="flex:1">ترابيزة ' + arNum(i) + '</b>' +
        '<span class="badge badge--green">مفعّلة</span></div>' +
        '<div class="hint" dir="ltr" style="font-family:ui-monospace,monospace">' + esc(code) + '</div>' +
        '<div class="row" style="margin-top:8px">' +
        '<button class="btn btn--sm btn--main" data-act="qr-table" data-no="' + num(i) + '">📱 الكود</button>' +
        '<button class="btn btn--sm" data-act="print-qr" data-no="' + num(i) + '">🖨️ اطبع</button>' +
        '</div></div>';
    }
    html += '</div>';
    box.innerHTML = html;
  }
  function drawMgrShifts(box) {
    box.innerHTML = '<div class="empty">بنجيب الورديات…</div>';
    rpc("mgr_shifts", { p_token: S.staff.token }).then(function (rows) {
      if (!rows || !rows.length) { box.innerHTML = '<div class="empty">مفيش ورديات مسجلة لسه.</div>'; return; }
      box.innerHTML = '<div class="list">' + rows.map(function (s) {
        var open = !s.closed_at;
        var diff = num(s.counted_cash) - (num(s.opening_cash) + num(s.sales_total));
        return '<div class="card pad" style="padding:10px">' +
          '<div style="display:flex;gap:8px;align-items:center"><b style="flex:1">' + esc(s.staff_name || "موظف") + '</b>' +
          '<span class="badge ' + (open ? "badge--green" : "badge--dim") + '">' + (open ? "مفتوحة" : "مقفولة") + '</span></div>' +
          '<div class="hint">' + arTime(s.opened_at) + (s.closed_at ? " → " + arTime(s.closed_at) : "") + ' · ' + num(s.orders_count) + ' طلب</div>' +
          '<div class="ticket__r" style="font-size:13px"><span>مبيعات</span><b>' + money(s.sales_total) + '</b></div>' +
          (!open ? '<div class="ticket__r" style="font-size:13px"><span>الفرق في الدرج</span><b style="color:' + (diff === 0 ? "var(--gold2)" : diff < 0 ? "#f0968a" : "#7dd3a0") + '">' + money(diff) + '</b></div>' : "") +
          '</div>';
      }).join("") + '</div>';
    }).catch(function (e) { box.innerHTML = '<div class="empty">' + esc(msg(e)) + '</div>'; });
  }

  /* ---------- أكتر / التثبيت ---------- */
  var installEvt = null;
  function renderMore() {
    var html = header("أكتر", "لقمة · شبين الكوم", '<button class="iconbtn" data-go="#/menu" aria-label="المنيو">🍽️</button>');
    html += '<main class="main">' +
      '<div class="card pad" style="margin-bottom:10px">' +
      '<b>ثبّت التطبيق على تليفونك</b>' +
      '<p class="hint" style="margin:6px 0 10px">التطبيق بيشتغل من غير متجر ومن غير رسوم. بيتثبت في ثانية، وبياخد أيقونة على الشاشة.</p>' +
      (installEvt ? '<button class="btn btn--main" data-act="install" style="margin-bottom:10px">ثبّت دلوقتي</button>' : "") +
      '<details><summary style="font-size:14px;color:var(--gold2)">أندرويد (كروم)</summary>' +
      '<p class="hint">افتح اللينك في كروم ← دوس على الثلاث نقط فوق على اليمين ← «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».</p></details>' +
      '<details style="margin-top:8px"><summary style="font-size:14px;color:var(--gold2)">آيفون (سفاري)</summary>' +
      '<p class="hint">افتح اللينك في سفاري ← دوس على زرار المشاركة (المربع اللي فيه سهم لفوق) ← «إضافة إلى الشاشة الرئيسية» ← «إضافة».</p></details>' +
      '</div>' +
      '<div class="card pad" style="margin-bottom:10px"><b>كلّمنا</b>' +
      '<div class="row" style="margin-top:8px"><a class="btn btn--sm" href="tel:+201093960624">📞 اتصل</a>' +
      '<a class="btn btn--sm" href="https://wa.me/201093960624" target="_blank" rel="noopener">💬 واتساب</a></div>' +
      '<p class="hint" style="margin:10px 0 0">' + esc((S.menu && S.menu.brand && S.menu.brand.address) || "شارع الشبان المسلمين، شبين الكوم") + '</p></div>' +
      '<div class="card pad" style="margin-bottom:10px"><b>للموظفين</b>' +
      '<p class="hint" style="margin:6px 0 10px">الكاشير والتوصيل والإدارة بيدخلوا بكود من شاشة واحدة.</p>' +
      '<button class="btn" data-go="#/staff">دخول الموظفين</button></div>' +
      '<p class="hint center">لقمة · نسخة ٢ · الطلب بيتأكد في المطبخ على طول</p>' +
      '</main>' + navCustomer("more");
    setApp(html);
  }

  /* ---------- الرسم ---------- */
  function render() {
    clearTimeout(S.timer);
    var r = S.route;
    if (r.name === "cart") return renderCart();
    if (r.name === "track") return renderTrack(r.arg);
    if (r.name === "staff") { if (S.staff) return routeForRole(); return renderStaff(); }
    if (r.name === "cashier") return renderCashier();
    if (r.name === "driver") return renderDriver();
    if (r.name === "manager") return renderManager();
    if (r.name === "more") return renderMore();
    return renderMenu();
  }

  /* ---------- الأحداث ---------- */
  document.addEventListener("click", function (e) {
    var t = e.target.closest("[data-act],[data-go],[data-sec],[data-item],[data-mode],[data-pin],[data-filter],[data-mgr]");
    if (!t) return;
    var act = t.getAttribute("data-act");
    var goTo = t.getAttribute("data-go");
    if (goTo) { e.preventDefault(); go(goTo); return; }
    var sec = t.getAttribute("data-sec");
    if (sec) { S.section = sec; renderMenu(); return; }
    var mgr = t.getAttribute("data-mgr");
    if (mgr) { S.mgrTab = mgr; renderManager(); return; }
    var f = t.getAttribute("data-filter");
    if (f) { S.filter = f; renderCashier(); return; }
    var mode = t.getAttribute("data-mode");
    if (mode) { S.mode = mode; renderCart(); return; }
    var p = t.getAttribute("data-pin");
    if (p) { pinPress(p); return; }
    if (!act) return;

    if (act === "open-item") return openItem(t.getAttribute("data-id"));
    if (act === "close-sheet") return closeSheet();
    if (act === "pick") {
      sheetState.picks[t.getAttribute("data-g")] = t.getAttribute("data-n");
      return drawItemSheet();
    }
    if (act === "qty") {
      sheetState.qty = Math.max(1, Math.min(20, sheetState.qty + Number(t.getAttribute("data-d"))));
      return drawItemSheet();
    }
    if (act === "add-item") {
      var it = S.byId[sheetState.id];
      var choices = [];
      itemOptions(it).forEach(function (g) {
        var pick = sheetState.picks[g.label];
        (g.choices || []).forEach(function (c) { if (c.name === pick) choices.push({ group: g.label, name: c.name, extra: num(c.extra) }); });
      });
      for (var i = 0; i < sheetState.qty; i++) addToCart(it, choices);
      closeSheet(); toast("اتضاف للسلة"); renderMenu();
      return;
    }
    if (act === "cart-qty") return (setQty(t.getAttribute("data-key"), Number(t.getAttribute("data-d"))), renderCart());
    if (act === "submit-order") return submitOrder();
    if (act === "track-code") {
      var code = (($("#tcode") || {}).value || "").trim().toUpperCase();
      if (!code) { toast("اكتب كود الطلب"); return; }
      return go("#/track/" + encodeURIComponent(code));
    }
    if (act === "forget-order") { store(LAST_KEY, null); return go("#/track"); }
    if (act === "retry-track") return loadTrack(t.getAttribute("data-code"));
    if (act === "search") {
      if (!$("#qbox")) { S.q = ""; renderMenu(); }
      var qb = $("#qbox"); if (qb) qb.focus();
      return;
    }
    if (act === "staff-out") return staffOut();
    if (act === "refresh") {
      if (S.route.name === "driver") loadDriverOrders();
      else if (S.route.name === "manager") drawMgr();
      else loadOrders();
      toast("بنحدّث…");
      return;
    }
    if (act === "set-status") return setStatus(t.getAttribute("data-id"), t.getAttribute("data-st"));
    if (act === "print") return printTicket(t.getAttribute("data-id"));
    if (act === "do-print") return doPrint();
    if (act === "clear-table") return clearTable();
    if (act === "qr-table") return showTableQr(num(t.getAttribute("data-no")));
    if (act === "print-qr") return printQr(num(t.getAttribute("data-no")));
    if (act === "share-ticket") return shareTicket(t.getAttribute("data-id"));
    if (act === "driver-out") return driverAction("driver-out", t.getAttribute("data-id"));
    if (act === "driver-done") return driverAction("driver-done", t.getAttribute("data-id"));
    if (act === "shift-open") return shiftOpen();
    if (act === "shift-close") return shiftClose();
    if (act === "save-price") {
      var inp = $('[data-price="' + t.getAttribute("data-id") + '"]');
      var v = num(inp && inp.value);
      return rpc("mgr_set_price", { p_token: S.staff.token, p_item: t.getAttribute("data-id"), p_price: v })
        .then(function () { toast("اتحفظ السعر"); drawMgr(); })
        .catch(function (er) { toast(msg(er)); });
    }
    if (act === "toggle-item") {
      var on = t.getAttribute("data-active") === "1";
      return rpc("mgr_set_active", { p_token: S.staff.token, p_item: t.getAttribute("data-id"), p_active: on })
        .then(function () { toast(on ? "اتشغّل الصنف" : "اتوقف الصنف"); drawMgr(); })
        .catch(function (er) { toast(msg(er)); });
    }
    if (act === "save-staff") {
      var body = {
        p_token: S.staff.token, p_id: null,
        p_name: (($("#sName") || {}).value || "").trim(),
        p_role: ($("#sRole") || {}).value || "cashier",
        p_pin: (($("#sPin") || {}).value || "").trim(),
        p_phone: (($("#sPhone") || {}).value || "").trim() || null,
        p_branch: 1, p_active: true
      };
      if (body.p_name.length < 2) { toast(ERR.BAD_NAME); return; }
      if (!/^[0-9]{4,8}$/.test(body.p_pin)) { toast(ERR.BAD_PIN_FORMAT); return; }
      return rpc("mgr_staff_save", body).then(function () { toast("اتضاف الموظف"); drawMgr(); })
        .catch(function (er) { toast(msg(er)); });
    }
    if (act === "edit-staff") {
      var id = t.getAttribute("data-id");
      openSheet('<div class="sheet__h"><h3>تعديل موظف</h3><button class="iconbtn" data-act="close-sheet">✕</button></div>' +
        '<div class="field"><label>الاسم</label><input id="eName" value="' + esc(t.getAttribute("data-name")) + '"></div>' +
        '<div class="field"><label>الوظيفة</label><select id="eRole">' +
        ["cashier", "driver", "manager", "owner"].map(function (r) {
          return '<option value="' + r + '"' + (t.getAttribute("data-role") === r ? " selected" : "") + '>' + ROLE_AR[r] + '</option>';
        }).join("") + '</select></div>' +
        '<div class="field"><label>كود جديد (سيبه فاضي لو مش عايز تغييره)</label><input id="ePin" type="tel" inputmode="numeric" placeholder="٤-٨ أرقام"></div>' +
        '<div class="field"><label>الموبايل</label><input id="ePhone" type="tel" value="' + esc(t.getAttribute("data-phone")) + '"></div>' +
        '<button class="btn btn--main" data-act="save-edit-staff" data-id="' + id + '">حفظ</button>');
      return;
    }
    if (act === "save-edit-staff") {
      var b2 = {
        p_token: S.staff.token, p_id: t.getAttribute("data-id"),
        p_name: (($("#eName") || {}).value || "").trim(),
        p_role: ($("#eRole") || {}).value,
        p_pin: (($("#ePin") || {}).value || "").trim() || null,
        p_phone: (($("#ePhone") || {}).value || "").trim() || null,
        p_branch: 1, p_active: true
      };
      if (b2.p_name.length < 2) { toast(ERR.BAD_NAME); return; }
      return rpc("mgr_staff_save", b2).then(function () { closeSheet(); toast("اتحفظ"); drawMgr(); })
        .catch(function (er) { toast(msg(er)); });
    }
    if (act === "toggle-staff") {
      var b3 = {
        p_token: S.staff.token, p_id: t.getAttribute("data-id"),
        p_name: t.getAttribute("data-name"), p_role: t.getAttribute("data-role"),
        p_pin: null, p_phone: t.getAttribute("data-phone") || null, p_branch: 1,
        p_active: t.getAttribute("data-active") === "1"
      };
      return rpc("mgr_staff_save", b3).then(function () { toast("اتحفظ"); drawMgr(); })
        .catch(function (er) { toast(msg(er)); });
    }
    if (act === "save-branch") {
      var bb = {
        p_token: S.staff.token, p_id: null,
        p_name: (($("#bName") || {}).value || "").trim(),
        p_address: (($("#bAddr") || {}).value || "").trim() || null,
        p_phone: (($("#bPhone") || {}).value || "").trim() || null,
        p_active: true
      };
      if (bb.p_name.length < 2) { toast("اكتب اسم الفرع"); return; }
      return rpc("mgr_branch_save", bb).then(function () { toast("اتضاف الفرع"); drawMgr(); })
        .catch(function (er) { toast(msg(er)); });
    }
    if (act === "install") {
      if (installEvt) { installEvt.prompt(); installEvt = null; }
      return;
    }
  });

  document.addEventListener("change", function (e) {
    var sel = e.target.closest("[data-assign]");
    if (sel) { assignDriver(sel.getAttribute("data-assign"), sel.value); }
  });

  var qTimer = null;
  document.addEventListener("input", function (e) {
    if (e.target.id !== "qbox") return;
    S.q = e.target.value;
    clearTimeout(qTimer);
    qTimer = setTimeout(function () {
      var pos = (($("#qbox") || {}).value || "").length;
      renderMenu();
      var qb = $("#qbox");
      if (qb) { qb.focus(); try { qb.setSelectionRange(pos, pos); } catch (er) {} }
    }, 180);
  });

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    installEvt = e;
    if (S.route.name === "more") renderMore();
  });

  /* ---------- تشغيل ---------- */
  function start() {
    readTableParam();
    S.route = parseHash();
    if (S.route.name === "cashier" || S.route.name === "driver") {
      setInterval(function () {
        if (document.hidden) return;
        if (S.route.name === "driver") loadDriverOrders();
        else { loadOrders(); loadDrivers(); }
      }, 20000);
    }
    render();
    if (S.route.name === "cashier") { loadOrders(); loadDrivers(); }
    if (S.route.name === "driver") loadDriverOrders();
  }

  loadMenu().then(function (ok) {
    if (!ok) {
      setApp('<div class="empty" style="padding-top:40vh"><div>📡</div>مش قادر أحمّل المنيو.<br>اتأكد من النت وجرّب تاني.<br><br><button class="btn btn--main" onclick="location.reload()">جرّب تاني</button></div>');
      return;
    }
    start();
  });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("./sw.js").catch(function () {});
    });
  }
})();
