/* متابعة الطلب للعميل — الحالة والتعديل وقفل الفاتورة كلهم من الداتابيز بكود الترابيزة */
(function () {
  "use strict";

  var T = window.TBL || {};
  var S = T.supa || {};
  var BASE = String(S.url || "").replace(/\/+$/, "");
  var KEY = String(S.key || "");
  var POLL_MS = 30000;        // كان ١٠ ثواني — الطلب بياخد دقايق مش ثواني
  var POLL_MAX_MS = 60000;    // أقصى تباعد لو الشبكة أو الداتابيز وقعت

  var STATUS = {
    new: { t: "المطبخ استلم طلبك", d: "الطلب وصل واتسجل عندنا." },
    cooking: { t: "بيتجهّز دلوقتي", d: "المطبخ شغّال على طلبك." },
    ready: { t: "جاهز", d: "طلبك جاهز." },
    out: { t: "خرج للتوصيل", d: "الطلب في السكة عليك." },
    done: { t: "تم التسليم", d: "بالهنا والشفا." },
    rejected: { t: "الطلب اترفض", d: "كلّم الكاشير على رقم الفرع." }
  };
  var STEPS = ["new", "cooking", "ready", "done"];

  var code = "";
  var timer = null;
  var pollDelay = 0;
  var current = null;
  var draft = null;       // نسخة الأصناف وقت التعديل
  var busy = false;
  var msg = "";

  function $(s) { return document.querySelector(s); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function num(v) { var n = Number(v); return isFinite(n) ? Math.round(n * 100) / 100 : 0; }
  function params() { try { return new URL(location.href).searchParams; } catch (e) { return { get: function () { return null; } }; } }
  function tableNo() { var t = Number(params().get("t")); return isFinite(t) && t > 0 ? t : null; }
  function tableKey() { return String(params().get("k") || ""); }
  function canAct() { return !!tableNo() && /^[A-Za-z0-9]{4,12}$/.test(tableKey()); }
  function base() {
    var b = document.documentElement.getAttribute("data-base");
    if (b == null) b = location.pathname.replace(/\/track\/?(index\.html?)?$/i, "").replace(/\/+$/, "");
    return b.replace(/\/$/, "");
  }
  function menuUrl() {
    var p = params(), u = base() + "/", t = p.get("t"), k = p.get("k");
    if (t && k) u += "?t=" + encodeURIComponent(t) + "&k=" + encodeURIComponent(k);
    return u;
  }
  function timeStr(ts) {
    try {
      return new Date(ts).toLocaleString("ar-EG-u-nu-latn", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
    } catch (e) { return ""; }
  }
  function where(o) {
    if (o.mode === "pickup") return "استلام من الفرع";
    if (o.mode === "delivery") return "توصيل";
    return o.table_no ? "ترابيزة " + o.table_no : "في المحل";
  }
  function setLive(ok) {
    var d = $("#live"), t = $("#liveTxt");
    if (d) d.setAttribute("data-off", ok ? "0" : "1");
    if (t) t.textContent = ok ? "متصل" : "بنحاول نوصّل…";
  }

  function rpc(fn, body) {
    return fetch(BASE + "/rest/v1/rpc/" + fn, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": KEY,
        "Authorization": "Bearer " + KEY,
        "Content-Profile": "almenu"
      },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null;
        try { j = t ? JSON.parse(t) : null; } catch (e) {}
        if (!r.ok) {
          var m = (j && (j.message || j.error)) || ("HTTP " + r.status);
          var err = new Error(m);
          err.code = m;
          throw err;
        }
        return j;
      });
    });
  }

  function fetchStatus(c) { return rpc("get_order_status", { p_code: c }).then(function (j) { return Array.isArray(j) ? j[0] || null : (j || null); }); }

  function itemsHtml(items) {
    return (Array.isArray(items) ? items : []).map(function (it) {
      var unit = num(it.price);
      return '<div class="tp-li"><span class="tp-li__q">' + num(it.qty || 1) + "×</span>" +
        '<span class="tp-li__n">' + esc(it.name || it.id) +
        (it.opt ? '<em class="tp-li__o">' + esc(it.opt) + "</em>" : "") + "</span>" +
        (unit ? "<em>" + num(unit * num(it.qty || 1)) + " ج.م</em>" : "") + "</div>";
    }).join("") || '<div class="tp-li"><span class="tp-li__n">تفاصيل الأصناف مش متاحة.</span></div>';
  }

  function draftHtml() {
    var total = 0;
    var rows = draft.map(function (it, i) {
      total += num(it.price) * num(it.qty || 1);
      return '<div class="tp-edit__row">' +
        '<span class="tp-edit__n">' + esc(it.name || it.id) +
        (it.opt ? '<em class="tp-li__o">' + esc(it.opt) + "</em>" : "") + "</span>" +
        '<span class="tp-edit__q">' +
        '<button type="button" class="tp-q" data-dec="' + i + '" aria-label="أقل">−</button>' +
        '<b>' + num(it.qty || 1) + "</b>" +
        '<button type="button" class="tp-q" data-inc="' + i + '" aria-label="أكتر">+</button>' +
        "</span></div>";
    }).join("");
    return '<div class="tp-edit">' + rows +
      '<div class="tp-sum tp-sum--total"><span>الإجمالي بعد التعديل</span><b>' + num(total) + " ج.م</b></div>" +
      '<p class="tp-edit__hint">السعر النهائي بيتحسب في المطبخ من المنيو.</p>' +
      '<button type="button" class="tp-btn tp-btn--go" id="saveEdit">احفظ التعديل</button>' +
      '<button type="button" class="tp-btn tp-btn--ghost" id="cancelEdit">إلغاء</button>' +
      "</div>";
  }

  function stepsHtml(status) {
    if (status === "rejected") {
      return '<div class="tp-steps tp-steps--bad"><span class="tp-step" data-on="1">الطلب اترفض — كلّم الكاشير</span></div>';
    }
    var list = STEPS.slice();
    if (status === "out") list = ["new", "cooking", "ready", "out", "done"];
    var idx = list.indexOf(status);
    if (idx < 0) idx = 0;
    return '<div class="tp-steps">' + list.map(function (s, i) {
      var label = s === "out" ? "خرج للتوصيل" : (STATUS[s] ? STATUS[s].t : s);
      return '<span class="tp-step" data-on="' + (i <= idx ? "1" : "0") + '">' + esc(label) + "</span>";
    }).join("") + "</div>";
  }

  function render(o) {
    var v = $("#view");
    if (!v) return;
    $("#askCard").hidden = true;
    v.hidden = false;
    if (!o) {
      v.innerHTML = '<div class="tp-card"><h1>مش لاقيين الطلب ده</h1>' +
        '<p class="tp-sub">الكود مش مظبوط. راجع الكود اللي وصلك بعد الطلب، أو اسأل الكاشير.</p>' +
        '<a class="tp-btn" href="' + esc(menuUrl()) + '">ارجع للمنيو</a></div>';
      return;
    }
    current = o;
    var st = STATUS[o.status] || STATUS.new;
    var total = num(o.total);
    var fee = num(o.fee);
    var sub = total - fee;
    var editable = o.status === "new" && canAct();
    var closable = o.mode === "table" && canAct() && o.status !== "done" && o.status !== "rejected";

    var actions = "";
    if (draft) {
      actions = draftHtml();
    } else {
      if (editable) actions += '<button type="button" class="tp-btn tp-btn--ghost" id="startEdit">عدّل الطلب</button>';
      if (closable) actions += '<button type="button" class="tp-btn tp-btn--ask" id="closeBill">خلصت — اقفل الفاتورة</button>';
      actions += '<a class="tp-btn tp-btn--go" href="' + esc(menuUrl()) + '">أضف طلب تاني</a>' +
        '<a class="tp-btn tp-btn--ghost" href="' + esc(menuUrl()) + '">ارجع للمنيو</a>';
    }

    v.innerHTML = '<div class="tp-card">' +
      '<div class="tp-top"><div><h1>طلبك ' + esc(o.code) + "</h1>" +
      '<p class="tp-sub">' + esc(where(o)) + " · " + esc(timeStr(o.created_at)) + "</p></div>" +
      '<span class="tp-pill" data-s="' + esc(o.status) + '">' + esc(st.t) + "</span></div>" +
      stepsHtml(o.status) +
      '<p class="tp-note">' + esc(st.d) + "</p>" +
      (msg ? '<p class="tp-msg" id="tpMsg">' + esc(msg) + "</p>" : "") +
      (draft ? "" : '<div class="tp-items">' + itemsHtml(o.items) + "</div>" +
        '<div class="tp-sum"><span>الأصناف</span><b>' + num(sub) + " ج.م</b></div>" +
        (fee ? '<div class="tp-sum"><span>التوصيل</span><b>' + num(fee) + " ج.م</b></div>" : "") +
        '<div class="tp-sum tp-sum--total"><span>الإجمالي</span><b>' + num(total) + " ج.م</b></div>") +
      actions + "</div>";
  }

  function fail(e) {
    var m = String((e && (e.code || e.message)) || e);
    if (m === "NOT_EDITABLE") return "المطبخ بدأ التحضير — مفيش تعديل بعد كده. كلّم الكاشير.";
    if (m === "BAD_CODE") return "كود الترابيزة مش مظبوط — افتح لينك المتابعة من المنيو تاني.";
    if (m === "ORDER_NOT_FOUND") return "الطلب مش موجود على الترابيزة دي.";
    if (m === "BAD_ITEMS" || m === "BAD_QTY" || m === "BAD_ITEM" || m === "BAD_CHOICE") return "فيه صنف مش مظبوط في التعديل. جرّب تاني.";
    return "مش قادرين نكمّل دلوقتي: " + m;
  }

  function load(silent) {
    if (!code) return Promise.resolve(true);
    return fetchStatus(code).then(function (o) {
      setLive(true);
      if (o) saveCache(code, o);
      render(o);
      return true;
    }).catch(function () {
      setLive(false);
      if (!silent && !current) {
        var err = $("#askErr");
        if (err) err.textContent = "مش قادرين نجيب حالة الطلب دلوقتي. جرّب تاني.";
      }
      return false;
    });
  }

  /* ---------- النداء الدوري ----------
     كل ٣٠ ثانية بدل ١٠، ولو الطلب فشل بيبعد تدريجي (٤٠، ٥٠… لحد ٦٠ ثانية)
     عشان ما نغرقش الداتابيز بمحاولات فاشلة، وأول ما التاب يرجع ظاهر
     بنجيب الحالة على طول. التاب المخفي مش بيبعت أي طلب. */
  function stopPoll() { if (timer) { clearTimeout(timer); clearInterval(timer); timer = null; } }

  function schedulePoll() {
    stopPoll();
    timer = setTimeout(function () {
      if (!code) return;
      if (document.visibilityState === "hidden") { schedulePoll(); return; }
      if (draft) { schedulePoll(); return; }
      load(true).then(function (ok) {
        pollDelay = ok ? POLL_MS : Math.min(Math.max(pollDelay, POLL_MS) + 10000, POLL_MAX_MS);
        schedulePoll();
      });
    }, pollDelay || POLL_MS);
  }

  /* آخر حالة شافها العميل بتتحفظ على جهازه — بتتعرض فورًا في الزيارة الجاية
     قبل ما نستنى الشبكة (ووقت الشبكة الضعيفة كمان). */
  function cacheKey(c) { return "almenu.track.v1." + c; }
  function readCache(c) {
    try {
      var raw = localStorage.getItem(cacheKey(c));
      if (!raw) return null;
      var box = JSON.parse(raw);
      if (!box || !box.at || !box.data) return null;
      if (Date.now() - box.at > 24 * 60 * 60 * 1000) return null;
      return box.data;
    } catch (e) { return null; }
  }
  function saveCache(c, o) {
    try { localStorage.setItem(cacheKey(c), JSON.stringify({ at: Date.now(), data: o })); } catch (e) {}
  }

  function start(c) {
    code = c;
    /* الحالة المحفوظة بتظهر فورًا، والطلب الجديد بيجيب الفريش في الخلفية */
    var cached = readCache(c);
    var v = $("#view");
    if (cached) render(cached);
    else if (v) v.hidden = true;
    pollDelay = POLL_MS;
    load(!!cached);
    schedulePoll();
  }

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState !== "visible" || !code) return;
    pollDelay = POLL_MS;
    if (!draft) load(true);
    schedulePoll();
  });

  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t || !t.closest) return;

    if (t.closest("#startEdit")) {
      draft = (current && Array.isArray(current.items) ? current.items : []).map(function (it) {
        var c = {};
        Object.keys(it).forEach(function (k) { c[k] = it[k]; });
        c.qty = num(it.qty || 1);
        return c;
      });
      msg = "";
      render(current);
      return;
    }
    if (t.closest("#cancelEdit")) { draft = null; msg = ""; render(current); return; }
    if (t.closest("[data-inc]")) {
      var i = Number(t.closest("[data-inc]").getAttribute("data-inc"));
      if (draft[i] && draft[i].qty < 20) draft[i].qty += 1;
      render(current); return;
    }
    if (t.closest("[data-dec]")) {
      var j = Number(t.closest("[data-dec]").getAttribute("data-dec"));
      if (draft[j] && draft[j].qty > 1) draft[j].qty -= 1;
      render(current); return;
    }
    if (t.closest("#saveEdit")) {
      if (busy || !draft) return;
      busy = true;
      var payload = draft.map(function (it) {
        return { id: it.id, qty: it.qty, choices: it.choices || [], name: it.name || "", opt: it.opt || "", price: num(it.price) };
      });
      rpc("edit_order", { p_order_code: code, p_table: tableNo(), p_items: payload }).then(function () {
        busy = false; draft = null; msg = "التعديل وصل المطبخ ✅";
        return load(true);
      }).catch(function (err) { busy = false; msg = fail(err); render(current); });
      return;
    }
    if (t.closest("#closeBill")) {
      if (busy) return;
      if (!window.confirm("تقفل الفاتورة؟ هتتقفل كل طلبات الترابيزة المفتوحة.")) return;
      busy = true;
      rpc("close_table_orders", { p_table: tableNo(), p_code: tableKey() }).then(function (n) {
        busy = false;
        msg = "الفاتورة اتقفلت" + (Number(n) ? " (" + Number(n) + " طلب)" : "") + " ✅ بالهنا والشفا.";
        return load(true);
      }).catch(function (err) { busy = false; msg = fail(err); render(current); });
      return;
    }
  });

  var f = $("#askForm");
  if (f) f.addEventListener("submit", function (e) {
    e.preventDefault();
    var raw = String(($("#code") || {}).value || "").trim().toUpperCase();
    var err = $("#askErr");
    if (!/^TB-[A-Z0-9]{4,14}$/.test(raw)) {
      if (err) err.textContent = "الكود شكله مش مظبوط — لازم يبدأ بـTB-";
      return;
    }
    if (err) err.textContent = "";
    try {
      var u = new URL(location.href);
      u.searchParams.set("order", raw);
      history.replaceState(null, "", u.toString());
    } catch (x) {}
    start(raw);
  });

  var q = params().get("order");
  if (q && /^TB-[A-Z0-9]{4,14}$/i.test(q)) {
    start(String(q).toUpperCase());
  } else {
    $("#askCard").hidden = false;
  }
})();
