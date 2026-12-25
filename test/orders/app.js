/* لوحة طلبات لقمة — ترابيزة / توصيل / استلام فرع */
(function () {
  "use strict";

  var T = window.TBL || {};
  var CFG = {
    bus: T.bus || "https://ntfy.hostux.net/tablia-tbl-4k7q2m9x",
    busTest: T.busTest || "https://ntfy.hostux.net/tablia-test-only-7k2",
    pollMs: 6000
  };


  // ?env=test يودّي القناة لقناة الاختبار (عشان لوحة المطعم تفضل نضيفة)
  // بيئة الاختبار على مسار منفصل (/test/orders/) — مفيش بارامتر
  function isTestEnv() {
    if (T.env === "test") return true;
    return /\/test(\/|$)/.test(location.pathname);
  }
  function pickBus(def, test) {
    return isTestEnv() && test ? test : def;
  }

  CFG.bus = pickBus(CFG.bus, CFG.busTest);
  var orders = [];
  var knownIds = null;
  var filter = "all";
  var lastFetchOk = null;
  var audioCtx = null;

  var LABEL = { new: "جديد", cooking: "بيتجهّز", ready: "جاهز", out: "خرج للتوصيل", done: "تم", rejected: "مرفوض" };

  function pluralOrders(n) {
    if (n === 1) return "طلب واحد";
    if (n === 2) return "طلبتين";
    if (n >= 3 && n <= 10) return n + " طلبات";
    return n + " طلب";
  }

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function h(tag, cls, html) {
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
  function num(v) {
    var n = Number(v);
    return isFinite(n) ? Math.round(n * 100) / 100 : 0;
  }
  var OK_STATUS = { new: 1, cooking: 1, ready: 1, out: 1, done: 1, rejected: 1 };
  function okStatus(s) { return OK_STATUS[String(s || "")] ? String(s) : "new"; }
  function okId(id) { return /^TB-[A-Z0-9]{1,12}$/.test(String(id || "")); }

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

  /* ---------- القناة ---------- */
  var lastEventTs = 0;
  function fetchEvents() {
    var since = lastEventTs ? Math.max(1, Math.floor(lastEventTs / 1000) - 30) + "s" : "12h";
    return fetch(CFG.bus + "/json?poll=1&since=" + since, { cache: "no-store" })
      .then(function (r) { lastFetchOk = r.ok; return r.ok ? r.text() : ""; })
      .then(function (txt) {
        var out = [];
        (txt || "").split("\n").forEach(function (line) {
          if (!line.trim()) return;
          var ev; try { ev = JSON.parse(line); } catch (e) { return; }
          if (ev.event !== "message" || !ev.message) return;
          var d; try { d = JSON.parse(ev.message); } catch (e) { return; }
          d._t = ev.time * 1000;
          if (d._t > lastEventTs) lastEventTs = d._t;
          out.push(d);
        });
        return out;
      })
      .catch(function () { lastFetchOk = false; return []; });
  }
  function publish(payload) {
    return fetch(CFG.bus, { method: "POST", body: JSON.stringify(payload), mode: "cors" })
      .then(function (r) { return r.ok; })
      .catch(function () { return false; });
  }
  function setStatus(id, status) {
    var payload = { v: 1, type: "status", id: id, status: status, ts: Date.now() };
    return publish(payload).then(function (ok) {
      if (ok) return true;
      return new Promise(function (r) { setTimeout(r, 700); }).then(function () { return publish(payload); });
    });
  }

  var closedBills = {};
  var askBills = {};
  var autoClosed = {};
  var IDLE_BILL_MS = 75 * 60000;      // فاتورة من غير نشاط ٧٥ دقيقة تتقفل لوحدها
  function fold(evs) {
    var byId = {};
    closedBills = {};
    askBills = {};
    autoClosed = {};
    evs.sort(function (a, b) { return (a._t || 0) - (b._t || 0); });
    var resetTs = 0;
    var nowMs = Date.now();
    evs.forEach(function (e) {
      if (e.type !== "reset") return;
      var t = Number(e.ts || e._t) || 0;
      if (t > nowMs + 60000) return;          // وقت في المستقبل = مش موثوق، نرفضه
      if (t > resetTs) resetTs = t;
    });
    try {
      var localReset = Number(localStorage.getItem("tbl.board.reset") || 0);
      if (localReset > resetTs) resetTs = localReset;
    } catch (e2) {}

    // ١) الأوردرات
    evs.forEach(function (e) {
      if (e.type === "order" && e.id) {
        if (!okId(e.id)) return;                        // معرّف مش على الشكل = نرفضه
        if (resetTs && (e.ts || e._t) < resetTs) return;
        if (!byId[e.id]) {
          byId[e.id] = {
            id: e.id, billId: e.billId || null,
            mode: e.mode || (e.table ? "table" : "delivery"), table: e.table,
            customer: e.customer || null, ts: e.ts || e._t, items: e.items || [],
            total: e.total, fee: e.fee, note: e.note || "", text: e.text || "",
            slot: e.slot || null, etaAt: e.etaAt || null, status: e.status || "new"
          };
        }
      }
    });

    // ٢) الحالات + الفواتير المقفولة
    evs.forEach(function (e) {
      if (e.type === "status" && e.id && byId[e.id]) {
        var o = byId[e.id];
        o.status = okStatus(e.status);
        o.statusAt = e.ts || e._t;
        if (e.status !== "new" && !o.lockAt) o.lockAt = e.ts || e._t;  // أول لحظة خرج فيها من «جديد»
      } else if (e.type === "bill.close" && e.billId) {
        closedBills[e.billId] = e.ts || e._t;
        if (e.auto) autoClosed[e.billId] = true;
      } else if (e.type === "bill.ask" && e.billId) {
        askBills[e.billId] = Math.max(askBills[e.billId] || 0, e.ts || e._t || 0);
      }
    });

    // ٣) تأكيد الكاشير على تعديل وصل بعد القفل
    var acks = {};
    evs.forEach(function (e) {
      if (e.type === "order.edit.ack" && e.id) acks[e.id] = { at: e.ts || e._t, accepted: !!e.accepted };
    });

    // ٤) التعديلات
    evs.forEach(function (e) {
      if (e.type !== "order.edit" || !e.id || !byId[e.id]) return;
      var tgt = byId[e.id], ts = e.ts || e._t;
      var apply = function () {
        if (Array.isArray(e.items)) tgt.items = e.items;
        if (e.fee != null) tgt.fee = num(e.fee);
        tgt.total = e.total != null ? num(e.total) : tgt.total;
        tgt.note = e.note || "";
        tgt.text = e.text || tgt.text;
        tgt.edited = true;
        tgt.editedAt = ts;
        tgt.rev = e.rev || (tgt.rev || 1) + 1;
        tgt.pendingEdit = null;
        tgt.editWarn = false;
      };
      // التعديل قبل ما الطلب يخرج من «جديد» = عادي
      if (tgt.status === "new" || !tgt.lockAt || ts < tgt.lockAt) { apply(); return; }
      var ack = acks[e.id];
      if (ack && ack.at >= ts) {
        if (ack.accepted) { apply(); tgt.editAckAt = ack.at; }
        else { tgt.editRejected = ts; tgt.pendingEdit = null; }
        return;
      }
      // وصل بعد القفل ومحتاج تأكيد الكاشير
      tgt.pendingEdit = { items: e.items || [], total: e.total, fee: e.fee, note: e.note || "", ts: ts, rev: e.rev };
      tgt.editWarn = true;
    });

    // انتهاء تلقائي: أي فاتورة من غير نشاط ٧٥ دقيقة تعتبر مقفولة
    var nowMs2 = Date.now();
    var billLast = {};
    Object.keys(byId).forEach(function (k) {
      var o = byId[k];
      var bid = o.billId || ("single-" + o.id);
      var t = Math.max(o.ts || 0, o.statusAt || 0, o.editedAt || 0, askBills[bid] || 0);
      billLast[bid] = Math.max(billLast[bid] || 0, t);
    });
    Object.keys(billLast).forEach(function (bid) {
      if (closedBills[bid]) return;
      if (billLast[bid] && nowMs2 - billLast[bid] > IDLE_BILL_MS) {
        closedBills[bid] = billLast[bid];
        autoClosed[bid] = true;
      }
    });

    return Object.keys(byId).map(function (k) { return byId[k]; });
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
    var t = h("div", "toast", "🔔 طلب جديد" + (n > 1 ? " × " + n : "") + " — تحت في اللوحة");
    document.body.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 5000);
  }

  /* ---------- الرسم ---------- */
  function kindBadge(o) {
    if (o.mode === "pickup") {
      return '<div class="tno" data-kind="pickup"><b>🛍️</b><small>استلام ' +
        (o.etaAt ? timeStr(o.etaAt) : "فرع") + "</small></div>";
    }
    if (o.mode === "delivery") {
      return '<div class="tno" data-kind="delivery"><b>🛵</b><small>توصيل</small></div>';
    }
    return o.table
      ? '<div class="tno"><b>' + o.table + "</b><small>ترابيزة</small></div>"
      : '<div class="tno" data-none="1">بدون<br>ترابيزة</div>';
  }

  function cardHtml(o) {
    var items = (Array.isArray(o.items) ? o.items : []).map(function (it) {
      return '<div class="item"><i>' + num(it.qty || 1) + "×</i><span>" + esc(it.name) +
        (it.opt ? '<em class="item__opt">' + esc(it.opt) + "</em>" : "") + "</span>" +
        (it.price != null ? "<em>" + num(it.price) + " ج.م</em>" : "") + "</div>";
    }).join("");
    if (!items) items = '<div class="item"><span>' + esc(String(o.text || "").split("\n").slice(1, 3).join(" ")) + "</span></div>";

    var who = "";
    var cu = o.customer || {};
    if (cu.name || cu.phone) {
      who = '<div class="cust">👤 ' + esc(cu.name || "بدون اسم") +
        (cu.phone ? ' · <a href="tel:' + esc(String(cu.phone).replace(/[^\d+]/g, "")) + '">' + esc(cu.phone) + "</a>" : "") +
        (cu.address ? '<div class="cust__addr">📍 ' + esc(cu.address) + "</div>" : "") + "</div>";
    } else if (o.mode === "delivery") {
      who = '<div class="cust">🛵 توصيل — العنوان مع العميل، كلّمه على رقمه.</div>';
    }

    var total = o.total != null ? '<div class="total">الإجمالي: <b>' + num(o.total) + " ج.م</b></div>" : "";
    if (o.fee) total += '<div class="total">منها توصيل: <b>' + num(o.fee) + " ج.م</b></div>";
    var note = o.note ? '<div class="total">ملاحظات: ' + esc(o.note) + "</div>" : "";

    var warn = "";
    if (o.pendingEdit) {
      var pe = o.pendingEdit;
      var peItems = (Array.isArray(pe.items) ? pe.items : []).map(function (it) {
        return '<div class="item"><i>' + num(it.qty || 1) + "×</i><span>" + esc(it.name) +
          (it.opt ? '<em class="item__opt">' + esc(it.opt) + "</em>" : "") + "</span>" +
          (it.price != null ? "<em>" + num(it.price) + " ج.م</em>" : "") + "</div>";
      }).join("");
      warn = '<div class="card__warn"><b>⚠️ تعديل وصل بعد ما الطلب خرج من «جديد»</b>' +
        "<span>العميل عدّل الطلب الساعة " + esc(timeStr(pe.ts)) + " والحالة دلوقتي «" + esc(LABEL[o.status] || o.status) +
        "». راجع التعديل واعتمده أو ارفضه.</span>" +
        '<div class="items">' + peItems + "</div>" +
        (pe.note ? '<div class="total">ملاحظات التعديل: ' + esc(pe.note) + "</div>" : "") +
        '<div class="total">إجمالي التعديل: <b>' + (pe.total != null ? num(pe.total) : "—") + " ج.م</b></div>" +
        '<div class="acts"><button class="btn btn--main" data-ack="1" data-id="' + esc(o.id) + '">اعتمد التعديل</button>' +
        '<button class="btn btn--no" data-ack="0" data-id="' + esc(o.id) + '">ارفض التعديل</button></div></div>';
    }

    var acts = "";
    if (o.status === "new") {
      acts = '<button class="btn btn--main" data-act="cooking" data-id="' + esc(o.id) + '">ابدأ التحضير</button>' +
             '<button class="btn btn--no" data-act="rejected" data-id="' + esc(o.id) + '">رفض</button>';
    } else if (o.status === "cooking") {
      acts = '<button class="btn btn--go" data-act="ready" data-id="' + esc(o.id) + '">جاهز</button>' +
             '<button class="btn btn--no" data-act="rejected" data-id="' + esc(o.id) + '">رفض</button>';
    } else if (o.status === "ready") {
      acts = o.mode === "delivery"
        ? '<button class="btn btn--main" data-act="out" data-id="' + esc(o.id) + '">خرج للتوصيل</button>'
        : '<button class="btn btn--go" data-act="done" data-id="' + esc(o.id) + '">تم التسليم</button>';
    } else if (o.status === "out") {
      acts = '<button class="btn btn--go" data-act="done" data-id="' + esc(o.id) + '">تم التسليم</button>';
    } else {
      acts = '<button class="btn" data-act="new" data-id="' + esc(o.id) + '">رجّعه كطلب جديد</button>';
    }

    return (
      '<article class="card" data-status="' + esc(o.status) + '">' +
      '<div class="card__top">' + kindBadge(o) +
      '<div class="card__meta"><b>' + esc(o.id) + "</b><span>" + esc(timeStr(o.ts)) + " · " + esc(ago(o.ts)) + "</span></div>" +
      '<span class="pill" data-s="' + esc(o.status) + '">' + esc(LABEL[o.status] || o.status) + "</span>" +
      (o.edited ? '<span class="pill" data-s="edited" title="اتعدّل">✏️ معدّل ' + esc(timeStr(o.editedAt || o.ts)) + "</span>" : "") +
      "</div>" +
      who +
      '<div class="items">' + items + "</div>" + total + note + warn +
      "<details><summary>الرسالة زي ما وصلت</summary><pre>" + esc(o.text) + "</pre></details>" +
      '<div class="acts">' + acts + "</div>" +
      "</article>"
    );
  }

  function billGroups() {
    var groups = {};
    orders.forEach(function (o) {
      var k = o.billId || ("single-" + o.id);
      if (!groups[k]) groups[k] = { id: k, orders: [], ts: o.ts, closed: !!closedBills[k] };
      groups[k].orders.push(o);
      groups[k].ts = Math.min(groups[k].ts || o.ts, o.ts);
    });
    return Object.keys(groups).map(function (k) { return groups[k]; })
      .sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
  }

  function billHtml(b, idx, sameKeyCount) {
    var total = b.orders.reduce(function (a, o) { return a + num(o.total); }, 0);
    var feeSum = b.orders.reduce(function (a, o) { return a + num(o.fee); }, 0);
    var first = b.orders[0] || {};
    var who = first.mode === "pickup" ? "استلام من الفرع"
      : first.mode === "delivery" ? "توصيل"
      : first.table ? "ترابيزة " + num(first.table) : "في المحل";
    var cu = first.customer || {};
    var cust = (cu.name || cu.phone)
      ? " · " + esc(cu.name || "") + (cu.phone ? " · " + esc(cu.phone) : "")
      : "";
    var addr = cu.address ? '<div class="cust__addr">📍 ' + esc(cu.address) + "</div>" : "";
    var lines = b.orders.map(function (o) {
      return '<div class="bill__o"><span class="pill" data-s="' + esc(o.status) + '">' + esc(LABEL[o.status] || o.status) + "</span>" +
        "<b>" + esc(o.id) + "</b><em>" + num(o.total) + " ج.م</em></div>";
    }).join("");
    return '<article class="card bill" data-closed="' + (b.closed ? "1" : "0") + '">' +
      '<div class="card__top"><div class="tno" data-kind="bill"><b>🧾</b><small>فاتورة</small></div>' +
      '<div class="card__meta"><b>' + esc(b.id) + "</b><span>" + who + cust + " · " + esc(timeStr(b.ts)) + "</span>" + addr + "</div>" +
      (b.closed
        ? '<span class="pill" data-s="done">' + (autoClosed[b.id] ? "مقفولة تلقائيًا" : "مقفولة") + "</span>"
        : (askBills[b.id]
          ? '<span class="pill" data-s="ask">مستنية تصفية</span>'
          : '<span class="pill" data-s="new">مفتوحة</span>')) +
      (sameKeyCount > 1 ? '<span class="pill" data-s="edited">' + (idx + 1) + " من " + sameKeyCount + "</span>" : "") + "</div>" +
      '<div class="bill__orders">' + lines + "</div>" +
      '<div class="total">إجمالي الفاتورة: <b>' + num(total) + " ج.م</b></div>" +
      (feeSum ? '<div class="total">منها توصيل: <b>' + num(feeSum) + " ج.م</b></div>" : "") +
      '<div class="acts">' + (b.closed ? "" :
        (askBills[b.id]
          ? '<button class="btn btn--main" data-close-bill="' + esc(b.id) + '">صفّي الفاتورة — العميل خلص</button>'
          : '<button class="btn btn--go" data-close-bill="' + esc(b.id) + '">تصفية الفاتورة</button>')) + "</div>" +
      "</article>";
  }

  function render() {
    var list = $("#list");
    var all = orders.slice().sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });

    var counts = { all: all.length, new: 0, cooking: 0, ready: 0, out: 0, done: 0, rejected: 0 };
    all.forEach(function (o) { counts[o.status] = (counts[o.status] || 0) + 1; });
    $$(".tab").forEach(function (t) {
      var b = t.querySelector("b");
      if (b) b.textContent = counts[t.getAttribute("data-f")] || 0;
    });

    if (filter === "bills") {
      var bills = billGroups();
      var keys = {};
      bills.forEach(function (b) {
        var f = b.orders[0] || {};
        var k = f.table ? "t" + f.table : (f.customer && f.customer.phone ? "p" + f.customer.phone : b.id);
        keys[k] = (keys[k] || 0) + 1;
      });
      list.innerHTML = bills.length ? bills.map(function (b) {
        var f = b.orders[0] || {};
        var k = f.table ? "t" + f.table : (f.customer && f.customer.phone ? "p" + f.customer.phone : b.id);
        return billHtml(b, 0, keys[k]);
      }).join("")
        : '<div class="empty"><span>🧾</span>مفيش فواتير لسه.</div>';
      $("#count").textContent = pluralOrders(all.length);
      $("#live").setAttribute("data-off", lastFetchOk === false ? "1" : "0");
      $("#liveTxt").textContent = lastFetchOk === false ? "الاتصال واقف" : "متصل";
      return;
    }
    var shown = filter === "all" ? all : all.filter(function (o) { return o.status === filter; });
    if (!shown.length) {
      list.innerHTML = '<div class="empty"><span>🍽️</span>' +
        (all.length ? "مفيش طلبات في الحالة دي." :
          "مفيش طلبات لسه.<br>أول ما حد يطلب (من ترابيزة أو توصيل أو استلام) هيظهر هنا لوحده.") + "</div>";
    } else {
      list.innerHTML = shown.map(cardHtml).join("");
    }
    $("#count").textContent = pluralOrders(all.length);
    $("#live").setAttribute("data-off", lastFetchOk === false ? "1" : "0");
    $("#liveTxt").textContent = lastFetchOk === false ? "الاتصال واقف" : "متصل";
  }

  /* ---------- الأحداث ---------- */
  document.addEventListener("click", function (e) {
    var cb = e.target.closest ? e.target.closest("[data-close-bill]") : null;
    if (cb) {
      var bid = cb.getAttribute("data-close-bill");
      var target = orders.filter(function (o) { return (o.billId || ("single-" + o.id)) === bid; })[0] || {};
      var siblings = billGroups().filter(function (b) {
        if (b.closed || b.id === bid) return false;
        var f = b.orders[0] || {};
        if (target.table && f.table) return f.table === target.table;
        if (target.customer && f.customer && target.customer.phone) return f.customer.phone === target.customer.phone;
        return false;
      });
      var msg = "تصفية الفاتورة " + bid + "؟ هتتقفل وتتثبت بإجماليها.";
      if (siblings.length) msg = "في " + siblings.length + " فاتورة تانية مفتوحة على نفس " +
        (target.table ? "الترابيزة" : "العميل") + ". متأكد إنك عايز تقفل الفاتورة دي بس؟";
      if (!window.confirm(msg)) return;
      var mine = orders.filter(function (o) { return (o.billId || ("single-" + o.id)) === bid; });
      publish({ v: 1, type: "bill.close", billId: bid, ts: Date.now() }).then(function () {
        var seq = Promise.resolve();
        mine.forEach(function (o) {
          seq = seq.then(function () { return setStatus(o.id, "done"); });
        });
        return seq;
      }).then(function () { tick(); });
      return;
    }
    var ab = e.target.closest ? e.target.closest("[data-ack]") : null;
    if (ab) {
      var aid = ab.getAttribute("data-id");
      var yes = ab.getAttribute("data-ack") === "1";
      if (!window.confirm(yes ? "تعتمد التعديل اللي وصل بعد القفل؟" : "ترفض التعديل وترجع الطلب زي ما كان؟")) return;
      publish({ v: 1, type: "order.edit.ack", id: aid, accepted: yes, ts: Date.now() }).then(function () { tick(); });
      return;
    }
    var b = e.target.closest("[data-act]");
    if (!b) return;
    var id = b.getAttribute("data-id"), st = b.getAttribute("data-act");
    orders.forEach(function (o) { if (o.id === id) o.status = st; });
    render();
    setStatus(id, st).then(function (ok) { if (!ok) tick(); });
  });

  $$(".tab").forEach(function (t) {
    t.addEventListener("click", function () {
      filter = t.getAttribute("data-f");
      $$(".tab").forEach(function (x) { x.setAttribute("aria-pressed", x === t ? "true" : "false"); });
      render();
    });
  });

  $("#refresh").addEventListener("click", tick);

  var clearBtn = $("#clearAll");
  if (clearBtn) clearBtn.addEventListener("click", function () {
    if (!window.confirm("تمسح الطلبات المعروضة من الشاشة دي بس؟ (الطلبات نفسها مش بتتمسح من القناة)")) return;
    // محلي على الجهاز ده بس — مفيش reset بيتبعت للقناة
    try { localStorage.setItem("tbl.board.reset", String(Date.now())); } catch (e) {}
    orders = [];
    knownIds = {};
    render();
    tick();
  });

  document.addEventListener("click", function once() {
    try { if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {}
    document.removeEventListener("click", once);
  });

  function tick() {
    return fetchEvents().then(function (evs) {
      var list = fold(evs);
      var fresh = [];
      if (knownIds === null) {
        knownIds = {};
        list.forEach(function (o) { knownIds[o.id] = true; });
      } else {
        list.forEach(function (o) { if (!knownIds[o.id]) { knownIds[o.id] = true; fresh.push(o); } });
      }
      orders = list;
      if (fresh.length) alertNew(fresh.length);
      render();
    });
  }

  render();
  tick();
  setInterval(tick, CFG.pollMs);
  setInterval(render, 30000);
})();
