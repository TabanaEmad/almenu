/* متابعة الطلب للعميل — الحالة بتيجي من الداتابيز عن طريق get_order_status بكود الطلب */
(function () {
  "use strict";

  var T = window.TBL || {};
  var S = T.supa || {};
  var BASE = String(S.url || "").replace(/\/+$/, "");
  var KEY = String(S.key || "");
  var POLL_MS = 10000;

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

  function $(s) { return document.querySelector(s); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function num(v) { var n = Number(v); return isFinite(n) ? Math.round(n * 100) / 100 : 0; }
  function params() { try { return new URL(location.href).searchParams; } catch (e) { return { get: function () { return null; } }; } }
  function base() {
    var b = document.documentElement.getAttribute("data-base");
    if (b == null) {
      b = location.pathname.replace(/\/track\/?(index\.html?)?$/i, "").replace(/\/+$/, "");
    }
    return b.replace(/\/$/, "");
  }
  function menuUrl() {
    var p = params();
    var u = base() + "/";
    var t = p.get("t"), k = p.get("k");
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

  function fetchStatus(c) {
    return fetch(BASE + "/rest/v1/rpc/get_order_status", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": KEY,
        "Authorization": "Bearer " + KEY,
        "Content-Profile": "almenu"
      },
      body: JSON.stringify({ p_code: c })
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null;
        try { j = t ? JSON.parse(t) : null; } catch (e) {}
        if (!r.ok) throw new Error("HTTP " + r.status + " " + String(t || "").slice(0, 140));
        return Array.isArray(j) ? j[0] || null : (j || null);
      });
    });
  }

  function itemsHtml(items) {
    return (Array.isArray(items) ? items : []).map(function (it) {
      var unit = num(it.price);
      return '<div class="tp-li"><span class="tp-li__q">' + num(it.qty || 1) + "×</span>" +
        '<span class="tp-li__n">' + esc(it.name || it.id) +
        (it.opt ? '<em class="tp-li__o">' + esc(it.opt) + "</em>" : "") + "</span>" +
        (unit ? "<em>" + num(unit * num(it.qty || 1)) + " ج.م</em>" : "") + "</div>";
    }).join("") || '<div class="tp-li"><span class="tp-li__n">تفاصيل الأصناف مش متاحة.</span></div>';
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
    var st = STATUS[o.status] || STATUS.new;
    var total = num(o.total);
    var fee = num(o.fee);
    var sub = total - fee;
    v.innerHTML = '<div class="tp-card">' +
      '<div class="tp-top"><div><h1>طلبك ' + esc(o.code) + "</h1>" +
      '<p class="tp-sub">' + esc(where(o)) + " · " + esc(timeStr(o.created_at)) + "</p></div>" +
      '<span class="tp-pill" data-s="' + esc(o.status) + '">' + esc(st.t) + "</span></div>" +
      stepsHtml(o.status) +
      '<p class="tp-note">' + esc(st.d) + "</p>" +
      '<div class="tp-items">' + itemsHtml(o.items) + "</div>" +
      '<div class="tp-sum"><span>الأصناف</span><b>' + num(sub) + " ج.م</b></div>" +
      (fee ? '<div class="tp-sum"><span>التوصيل</span><b>' + num(fee) + " ج.م</b></div>" : "") +
      '<div class="tp-sum tp-sum--total"><span>الإجمالي</span><b>' + num(total) + " ج.م</b></div>" +
      '<a class="tp-btn tp-btn--go" href="' + esc(menuUrl()) + '">أضف طلب تاني</a>' +
      '<a class="tp-btn tp-btn--ghost" href="' + esc(menuUrl()) + '">ارجع للمنيو</a>' +
      "</div>";
  }

  function load(silent) {
    if (!code) return Promise.resolve();
    return fetchStatus(code).then(function (o) {
      setLive(true);
      render(o);
    }).catch(function (e) {
      setLive(false);
      if (!silent) {
        var v = $("#view");
        if (v && !v.hidden) return;
        var err = $("#askErr");
        if (err) err.textContent = "مش قادرين نجيب حالة الطلب دلوقتي. جرّب تاني.";
      }
    });
  }

  function start(c) {
    code = c;
    var v = $("#view");
    if (v) v.hidden = true;
    load(false);
    if (timer) clearInterval(timer);
    timer = setInterval(function () { if (document.visibilityState !== "hidden") load(true); }, POLL_MS);
  }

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
