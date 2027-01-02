/* لقمة — عدّاد زيارات خفيف + قمع الطلب.
   قواعد: ميعطّلش الصفحة، ولو النداء فشل الصفحة تكمّل عادي من غير أي أثر.
   اللي بيتسجل: فتحة صفحة، أول حاجة تتضاف للسلة، فتح شيت الطلب، والطلب لما يتبعت فعلًا.
   مفيش IP ومفيش كوكيز إعلانية — معرّف عشوائي في المتصفح بس. */
(function () {
  "use strict";
  var RPC = "https://tgduunwipsiqzkpgiqba.supabase.co/rest/v1/rpc/log_event";
  var KEY = "sb_publishable__trNksfS7sHHooCOvpdUgw_lfAFOulO";
  var VID_KEY = "almenu.vid";
  var vid = "";
  var sent = {};

  function uuid() {
    var b = new Uint8Array(16), i;
    try { (window.crypto || window.msCrypto).getRandomValues(b); }
    catch (e) { for (i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256); }
    b[6] = (b[6] & 15) | 64;
    b[8] = (b[8] & 63) | 128;
    var h = [];
    for (i = 0; i < 16; i++) h.push((b[i] + 256).toString(16).slice(1));
    return h.slice(0, 4).join("") + "-" + h.slice(4, 6).join("") + "-" + h.slice(6, 8).join("") + "-" + h.slice(8, 10).join("") + "-" + h.slice(10).join("");
  }

  try { vid = localStorage.getItem(VID_KEY) || ""; } catch (e) {}
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(vid)) {
    vid = uuid();
    try { localStorage.setItem(VID_KEY, vid); } catch (e) {}
  }

  function pageName() {
    var p = location.pathname.replace(/\/+$/, "");
    if (/\/track$/.test(p)) return "track";
    if (/\/info$/.test(p)) return "info";
    if (/\/qr$/.test(p)) return "qr";
    return "menu";
  }

  function track(kind, meta) {
    try {
      if (!kind || sent[kind]) return;
      sent[kind] = 1;
      fetch(RPC, {
        method: "POST",
        keepalive: true,
        headers: {
          "Content-Type": "application/json",
          "apikey": KEY,
          "Authorization": "Bearer " + KEY,
          "Accept-Profile": "almenu",
          "Content-Profile": "almenu"
        },
        body: JSON.stringify({
          p_kind: kind,
          p_visitor: vid,
          p_page: pageName(),
          p_path: (location.pathname + location.search).slice(0, 200),
          p_referrer: document.referrer ? String(document.referrer).slice(0, 300) : null,
          p_meta: meta || null
        })
      })["catch"](function () {});
    } catch (e) {}
  }
  window.LKTRACK = track;

  /* ١) فتحة صفحة */
  track("view");

  /* ٢) حط في السلة — أول مرة السلة تبقى فيها حاجة */
  var cartDone = false;
  try {
    var origSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      try {
        if (!cartDone && /cart/i.test(String(k))) {
          var arr = JSON.parse(String(v));
          if (arr && arr.length) {
            var q = 0;
            for (var i = 0; i < arr.length; i++) q += (arr[i] && arr[i].qty) || 1;
            cartDone = true;
            track("cart", { lines: arr.length, qty: q });
          }
        }
      } catch (e) {}
      return origSet.apply(this, arguments);
    };
  } catch (e) {}

  /* ٣) بدأ الطلب — شيت الطلب اللي فيه خانة الملاحظات */
  var checkoutDone = false;
  function checkSheet() {
    try {
      if (checkoutDone) return;
      if (document.querySelector(".tbl-sheet #tbl-notes, .tbl-sheet .tbl-slots")) {
        checkoutDone = true;
        track("checkout");
      }
    } catch (e) {}
  }
  try {
    new MutationObserver(checkSheet).observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) {}

  /* ٤) الطلب اتبعت فعلًا — من رد place_order نفسه */
  try {
    var origFetch = window.fetch;
    if (typeof origFetch === "function") {
      window.fetch = function (input, init) {
        var url = "";
        try { url = typeof input === "string" ? input : (input && input.url) || ""; } catch (e) {}
        var pr = origFetch.apply(this, arguments);
        try {
          if (!sent.order && /\/rpc\/(place_order|place_delivery_order)(\?|$)/.test(url)) {
            pr.then(function (r) {
              if (!r || !r.ok) return;
              r.clone().text().then(function (t) {
                var j = null;
                try { j = JSON.parse(t); } catch (e) {}
                var row = Array.isArray(j) ? j[0] : j;
                if (row && row.code) track("order", { code: String(row.code).slice(0, 24), total: row.total || null });
              })["catch"](function () {});
            }, function () {});
          }
        } catch (e) {}
        return pr;
      };
    }
  } catch (e) {}
})();
