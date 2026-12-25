/* الوضع الليلي: زرار + حفظ + احترام إعداد الجهاز */
(function () {
  "use strict";
  var KEY = "almenu.theme";
  var root = document.documentElement;

  function stored() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function deviceDark() {
    try { return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches; } catch (e) { return false; }
  }
  var mode = stored() || (deviceDark() ? "dark" : "light");

  function apply() {
    root.setAttribute("data-theme", mode);
    var b = document.querySelector(".ui-toggle");
    if (b) {
      b.textContent = mode === "dark" ? "☀️" : "🌙";
      b.setAttribute("aria-label", mode === "dark" ? "الوضع النهاري" : "الوضع الليلي");
      b.setAttribute("title", mode === "dark" ? "الوضع النهاري" : "الوضع الليلي");
    }
  }
  function toggle() {
    mode = mode === "dark" ? "light" : "dark";
    try { localStorage.setItem(KEY, mode); } catch (e) {}
    apply();
  }
  function makeBtn(cls) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "ui-toggle" + (cls ? " " + cls : "");
    b.addEventListener("click", toggle);
    return b;
  }
  function mount() {
    if (document.querySelector(".ui-toggle")) { apply(); return; }
    var b = null;
    var navTop = document.querySelector(".tb-nav__top");
    var hdRow = document.querySelector(".hd__row");
    var top = document.querySelector(".top");
    if (navTop) { b = makeBtn(); navTop.insertBefore(b, navTop.firstChild); }
    else if (hdRow) { b = makeBtn(); hdRow.appendChild(b); }
    else if (top) { b = makeBtn(); top.appendChild(b); }
    else { b = makeBtn("ui-toggle--float"); document.body.appendChild(b); }
    apply();
  }
  apply();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
  // المنيو React — لو أعاد رسم الهيدر نرجّع الزرار
  var tries = 0;
  var iv = setInterval(function () {
    if (document.querySelector(".ui-toggle") || tries > 40) { clearInterval(iv); return; }
    tries++; mount();
  }, 400);
  try {
    new MutationObserver(function () {
      if (!document.querySelector(".ui-toggle")) mount();
    }).observe(document.body, { childList: true, subtree: true });
  } catch (e) {}
  // لو الجهاز غيّر الإعداد ومفيش اختيار محفوظ
  try {
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function (e) {
      if (stored()) return;
      mode = e.matches ? "dark" : "light";
      apply();
    });
  } catch (e) {}
})();
