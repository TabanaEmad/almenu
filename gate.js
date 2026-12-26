/* بوابة دخول الموظفين على لوحة الطلبات وأكواد الترابيزات.
   ملاحظة أمنية: ده حاجز واجهة (تحقق محلي) مش مصادقة سيرفر — الحماية الحقيقية محتاجة باك إند. */
(function () {
  "use strict";
  var SALT = "/7YO5tENTAlM5sPU0oo40g==", ITER = 150000, HASH = "B1p5OfcB+Pa8YZ6Zs22o8zhR+rh/10OXffon8Kz/N7A=";
  var me = document.currentScript;
  var files = (me && me.getAttribute("data-scripts") || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean);
  var KEY = "almenu.staff.v1";
  function loadScripts() {
    files.forEach(function (src) {
      var s = document.createElement("script");
      s.src = src;
      document.body.appendChild(s);
    });
  }
  function b64(buf) {
    var b = new Uint8Array(buf), out = "";
    for (var i = 0; i < b.length; i++) out += String.fromCharCode(b[i]);
    return btoa(out);
  }
  function unlock() {
    var g = document.getElementById("staff-gate");
    if (g) g.parentNode.removeChild(g);
    loadScripts();
  }
  if (sessionStorage.getItem(KEY) === "1") { loadScripts(); return; }
  var wrap = document.createElement("div");
  wrap.id = "staff-gate";
  wrap.setAttribute("dir", "rtl");
  wrap.style.cssText = "position:fixed;top:0;right:0;bottom:0;left:0;z-index:99999;background:#17110e;color:#f3e7d6;display:flex;align-items:center;justify-content:center;font:16px/1.7 system-ui,Tahoma,sans-serif;padding:24px";
  wrap.innerHTML =
    '<form id="staff-form" style="background:#221a15;border:1px solid #4a3a2c;border-radius:16px;padding:24px;max-width:380px;width:100%">' +
    '<h1 style="margin:0 0 6px;font-size:20px">دخول الموظفين</h1>' +
    '<p style="margin:0 0 14px;color:#c9b7a3;font-size:14px">الصفحة دي فيها بيانات طلبات العملاء. اكتب كود الدخول.</p>' +
    '<input id="staff-pw" type="password" autocomplete="current-password" placeholder="كود الدخول" style="width:100%;padding:12px;border-radius:10px;border:1px solid #4a3a2c;background:#17110e;color:#f3e7d6;font-size:16px">' +
    '<div id="staff-err" style="color:#ff9b8a;font-size:13px;min-height:20px;margin:8px 0"></div>' +
    '<button type="submit" style="width:100%;padding:12px;border-radius:10px;border:0;background:#c8912f;color:#17110e;font-weight:700;font-size:16px">دخول</button>' +
    '</form>';
  document.documentElement.appendChild(wrap);
  var inp = document.getElementById("staff-pw");
  if (inp) inp.focus();
  document.getElementById("staff-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var v = document.getElementById("staff-pw").value || "";
    var err = document.getElementById("staff-err");
    if (!window.crypto || !crypto.subtle) { err.textContent = "المتصفح مش بيدعم التحقق هنا."; return; }
    var enc = new TextEncoder();
    var saltBytes = Uint8Array.from(atob(SALT), function (c) { return c.charCodeAt(0); });
    crypto.subtle.importKey("raw", enc.encode(v), "PBKDF2", false, ["deriveBits"])
      .then(function (k) { return crypto.subtle.deriveBits({ name: "PBKDF2", salt: saltBytes, iterations: ITER, hash: "SHA-256" }, k, 256); })
      .then(function (bits) {
        if (b64(bits) === HASH) { sessionStorage.setItem(KEY, "1"); unlock(); }
        else { err.textContent = "الكود غلط."; document.getElementById("staff-pw").value = ""; }
      })
      .catch(function () { err.textContent = "حصل خطأ في التحقق — جرّب تحديث الصفحة."; });
  });
})();
