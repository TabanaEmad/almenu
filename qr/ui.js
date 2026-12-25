/* ===== الوضع الليلي + اللغة (عربي/إنجليزي) — لكل الصفحات ===== */
(function () {
  "use strict";
  var root = document.documentElement;
  var K_THEME = "almenu.theme";
  var K_LANG = "almenu.lang";

  /* ---------- الوضع الليلي ---------- */
  function storedTheme() { try { return localStorage.getItem(K_THEME); } catch (e) { return null; } }
  function deviceDark() {
    try { return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches; } catch (e) { return false; }
  }
  var theme = storedTheme() || (deviceDark() ? "dark" : "light");

  /* ---------- اللغة ---------- */
  function storedLang() { try { return localStorage.getItem(K_LANG); } catch (e) { return null; } }
  var lang = storedLang() === "en" ? "en" : "ar";

  /* قاموس الواجهة: عربي ← إنجليزي. الأصناف والأقسام من data.json بتفضل عربي. */
  var D = {
    "المنيو": "Menu", "المكان": "Info", "كيو آر": "QR", "طلبك": "Your order",
    "الأكثر طلبًا": "Most ordered", "اتصل بينا": "Call us", "واتساب": "WhatsApp",
    "دوّر على صنف… كشري، شاورما، لاتيه": "Search a dish… koshary, shawarma, latte",
    "كل المنيو": "All menu", "أضف للطلب": "Add to order", "اختار وأضف": "Choose & add",
    "اطلب على واتساب": "Order on WhatsApp", "اطلب": "Order", "الكمية": "Quantity",
    "طريقة الاستلام": "How to get it", "توصيل": "Delivery", "استلام من الفرع": "Pickup",
    "الاسم": "Name", "رقم الموبايل": "Mobile number", "العنوان": "Address",
    "ملاحظات (اختياري)": "Notes (optional)", "الأصناف": "Items", "التوصيل": "Delivery",
    "المطلوب": "Total", "ابعت الطلب للمطبخ": "Send order to kitchen",
    "ابعت الطلب على واتساب": "Send order on WhatsApp", "اسمك": "Your name",
    "الشارع، رقم العمارة، علامة مميزة": "Street, building no., landmark",
    "مثلًا: من غير شطة": "e.g. no chili", "طلبك فاضي. اختار من المنيو الأول، وبعدها ابعته على واتساب في رسالة واحدة.":
      "Your order is empty. Pick from the menu first, then send it in one message.",
    "محتاج نعرف:": "We need:", "أقل قيمة أوردر": "Minimum order",
    "أقل قيمة أوردر للتوصيل": "Minimum delivery order", "أو اختار «استلام من الفرع».": "or choose pickup.",
    "(اختياري)": "(optional)", "(اختار أكتر من واحد)": "(choose more than one)",
    "إغلاق": "Close", "تمام": "OK", "إلغاء": "Cancel", "رجوع": "Back",
    "زوّد صنف": "Add an item", "زوّد من المنيو": "Add from menu", "+ زوّد صنف من المنيو": "+ Add an item from the menu",
    "دوّر على صنف": "Search a dish", "اسم الصنف…": "Dish name…", "أضف": "Add", "اختار": "Choose",
    "أضف للتعديل": "Add to edit", "رجوع للتعديل": "Back to edit",
    "الطلب بيوصل للمطبخ، والكاشير بيأكده.": "Your order goes to the kitchen and the cashier confirms it.",
    "طلبك · استلام من الفرع": "Your order · Pickup",
    "إنت قاعد في المحل — مفيش توصيل ولا حد أدنى. الدفع في الكاشير.":
      "You're at the restaurant — no delivery, no minimum. Pay at the cashier.",
    "مفيش توصيل ولا رسوم — الطلب بيتجهّز وتستلمه من": "No delivery fee — we prepare it and you pick it up from",
    "، والدفع في الفرع.": ", pay at the branch.",
    "وقت الاستلام التقريبي": "Approximate pickup time", "بعد": "after", "دقيقة": "min",
    "الاسم": "Name", "رقم الموبايل (اختياري)": "Mobile (optional)",
    "ملاحظات": "Notes", "الإجمالي": "Total", "اختار من المنيو": "Pick from the menu",
    "طلبك فاضي لسه.": "Your order is empty.", "اختار من المنيو الأول وبعدين ارجع هنا.":
      "Pick from the menu first, then come back here.",
    "بنبعت طلبك للمطبخ…": "Sending your order to the kitchen…", "ثانية واحدة.": "One second.",
    "طلبك وصل المطبخ": "Your order reached the kitchen", "رقم الطلب": "Order number",
    "تابع طلبك": "Track your order", "متابعة": "Track",
    "الطلب ما وصلش للمطبخ": "Your order didn't reach the kitchen",
    "جرّب تاني": "Try again", "ابعته على واتساب": "Send it on WhatsApp", "رجّعني للمنيو": "Back to menu",
    "إنت قاعد على ترابيزة": "You're at table", "طلبك هيوصل للمطبخ مربوط بالترابيزة دي":
      "Your order goes to the kitchen linked to this table",
    "اختار ترابيزتك": "Choose your table", "تغيير": "Change", "اختار": "Choose",
    "عشان طلبك يوصل للمطبخ على الترابيزة الصح": "So your order reaches the right table",
    "إزاي تحب تطلب؟": "How would you like to order?", "توصيل للمنزل": "Home delivery",
    "الطلب يوصلك على العنوان · رسوم التوصيل تظهر في السلة": "We deliver to your address · delivery fee shows in the cart",
    "تجهّزه وتستلمه من": "we prepare it, you pick it up from", "الدفع في الفرع": "Pay at the branch",
    "مش على ترابيزة — رجّعني لاختيار طريقة الطلب": "Not at a table — back to ordering options",
    "اختار الرقم المكتوب على الترابيزة، وهنربط طلبك بيها تلقائي.": "Pick the number on the table; we link your order to it automatically.",
    "إنت قاعد على ترابيزة رقم كام؟": "Which table are you at?",
    "الكود مش مقروء — اسكان كود الترابيزة تاني": "Code unreadable — scan the table code again",
    "الكود اللي في اللينك مش مطابق لرقم الترابيزة. امسح الكود اللي على الترابيزة بكاميرا الموبايل من جديد.":
      "The code in the link doesn't match the table number. Scan the table code again with your phone camera.",
    "المطبخ استلم الطلب": "The kitchen received your order", "بيتجهّز دلوقتي": "Being prepared",
    "جاهز": "Ready", "خارج للتوصيل": "Out for delivery", "تم التسليم": "Delivered",
    "المطبخ رفض الطلب — كلّم الكاشير": "The kitchen rejected the order — talk to the cashier",
    "طلبك خارج للتوصيل": "Your order is out for delivery", "جاهز — بيتحضّر للتوصيل": "Ready — being packed for delivery",
    "جاهز — تقدر تستلمه من": "Ready — you can pick it up from", "تم التسليم — بالهنا والشفا": "Delivered — enjoy",
    "اترفع من الفرع — بالهنا والشفا": "Picked up — enjoy",
    "فاتورتك الحالية": "Your current bill", "فاتورتك اتقفلت": "Your bill is closed",
    "أضف طلب تاني": "Add another order", "ابدأ فاتورة جديدة": "Start a new bill",
    "اطبع الفاتورة / احفظ PDF": "Print bill / save PDF", "شارك الفاتورة على واتساب": "Share bill on WhatsApp",
    "ارجع للمنيو": "Back to menu", "طلباتك القديمة": "Your old orders",
    "خلصت — اقفل فاتورتي": "I'm done — close my bill",
    "✅ بعتنا للكاشير إنك خلصت — الفاتورة مستنية التصفية.": "✅ Sent to the cashier — your bill is waiting to be settled.",
    "الفاتورة دي اتقفلت": "This bill is closed",
    "فاتورتك القديمة اتصفت. سلة طلبك زي ما هي — ابدأ فاتورة جديدة وهنكمّل.":
      "Your old bill was settled. Your cart is untouched — start a new bill and we'll continue.",
    "عدّل الطلب": "Edit order", "رجّع التعديل الأخير": "Undo last edit",
    "حفظ التعديل": "Save changes", "تعديل الطلب": "Edit order",
    "التعديل مسموح طول ما المطبخ لسه ما أكّدش.": "You can edit until the kitchen confirms.",
    "إجمالي الطلب": "Order total", "لازم صنف واحد على الأقل": "At least one item",
    "مينفعش تعدّل دلوقتي": "You can't edit now",
    "مش لاقيين الطلب ده": "We can't find this order",
    "اللينك مش مظبوط. افتح لينك المتابعة اللي وصلك، أو ارجع للمنيو.":
      "This link isn't right. Open the tracking link you received, or go back to the menu.",
    "مفيش اتصال": "No connection", "مفيش اتصال — بنحاول تاني…": "No connection — retrying…",
    "النت واقف عندنا دلوقتي — بنحاول تاني لوحدنا. سيب الصفحة مفتوحة.":
      "The network is down — we're retrying on our own. Keep this page open.",
    "مفيش طلبات قديمة على الجهاز ده.": "No old orders on this device.",
    "مفيش أوردرات في الفاتورة دي.": "No orders in this bill.",
    "مفيش أصناف.": "No items.", "شيل": "Remove", "أقل": "Less", "أكتر": "More",
    "المنيو لسه ما اتحمّلش — اقفل الشيت وجرّب تاني.": "The menu hasn't loaded — close this sheet and try again.",
    "مفيش صنف بالاسم ده.": "No dish with that name.",
    /* لوحة الطلبات */
    "طلبات الترابيزات": "Table orders", "الكل": "All", "الفواتير": "Bills", "جديد": "New",
    "بيتجهّز": "Preparing", "جاهز": "Ready", "خرج للتوصيل": "Out for delivery", "تم": "Done",
    "مرفوض": "Rejected", "التحديث التلقائي كل ٥ ثواني": "Auto-refresh every 5 seconds",
    "تحديث دلوقتي": "Refresh now", "مسح كل الطلبات": "Clear all orders", "متصل": "Live",
    "الاتصال واقف": "Offline", "ترابيزة": "Table", "فاتورة": "Bill", "بدون": "No",
    "بدون اسم": "No name", "ابدأ التحضير": "Start preparing", "رفض": "Reject",
    "جاهز": "Ready", "خرج للتوصيل": "Out for delivery", "تم التسليم": "Delivered",
    "رجّعه كطلب جديد": "Back to new", "تصفية الفاتورة": "Settle bill",
    "صفّي الفاتورة — العميل خلص": "Settle bill — customer is done",
    "مستنية تصفية": "Waiting to settle", "مفتوحة": "Open", "مقفولة": "Closed",
    "مقفولة تلقائيًا": "Auto-closed", "الإجمالي:": "Total:", "منها توصيل:": "incl. delivery:",
    "ملاحظات:": "Notes:", "الرسالة زي ما وصلت": "Message as received",
    "مفيش فواتير لسه.": "No bills yet.", "مفيش طلبات لسه.": "No orders yet.",
    "مفيش طلبات في الحالة دي.": "No orders in this state.",
    "اعتمد التعديل": "Accept edit", "ارفض التعديل": "Reject edit",
    "إجمالي الفاتورة:": "Bill total:", "إجمالي التعديل:": "Edited total:",
    "ملاحظات التعديل:": "Edit notes:", "العميل": "Customer", "طلب واحد": "1 order",
    "طلبتين": "2 orders", "🛵 توصيل — العنوان مع العميل، كلّمه على رقمه.": "🛵 Delivery — address is with the customer, call them.",
    /* الأكواد */
    "أكواد ترابيزات لقمة": "Lokma table codes", "العدد": "Count", "اللينك": "Link",
    "اطبع الأكواد": "Print codes", "كل كود بيفتح المنيو مربوط برقم الترابيزة":
      "Each code opens the menu linked to its table", "لقمة · شبين الكوم، المنوفية": "Lokma · Shibin El Kom, Menoufia",
    /* لوحة الأسعار */
    "لوحة التحكم": "Control panel",
    "غيّر سعر، وقّف صنف خلص، أو زوّد صنف جديد — من الموبايل وفي ثانية.":
      "Change a price, mark a dish as sold out, or add a new one — from your phone in seconds.",
    "زوّد صنف": "Add a dish", "اسم الصنف": "Dish name", "القسم": "Section", "السعر": "Price",
    "وصف قصير": "Short description", "ضيف للمنيو": "Add to menu", "متاح": "Available",
    "خلّص — رجّعه": "Sold out — restore", "رجّع كل حاجة زي الأصل": "Reset everything",
    "لوحة الطلبات": "Orders board", "أكواد ترابيزات للطباعة": "Printable table codes",
    "لوحة الطلبات والأكواد": "Orders board & codes",
    "اللينكات دي ليك إنت — مش ظاهرة للعميل في المنيو.": "These links are yours — customers don't see them.",

    /* نصوص فاضلة من تقرير التيستر */
    "قاعد على ترابيزة؟ امسح الكود اللي على الترابيزة بكاميرا الموبايل — الطلب بيرتبط بالترابيزة لوحده.":
      "Sitting at a table? Scan the code on the table with your phone camera — your order links to that table automatically.",
    "لقمة ·": "Lokma ·", "لقمة": "Lokma", "الفرع الرئيسي": "the main branch",
    "أول ما حد يطلب (من ترابيزة أو توصيل أو استلام) هيظهر هنا لوحده.":
      "As soon as someone orders (table, delivery or pickup) it shows up here.",
    "من غير فلتر": "No filter", "ترتيب بالسعر": "Sort by price",
    "الأرخص الأول": "Cheapest first", "الأغلى الأول": "Most expensive first",
    "الأسعار اتحدّثت": "Prices updated",
    ". الطلب بيتأكد على واتساب — مفيش دفع على الصفحة.": ". Orders are confirmed on WhatsApp — no payment on this page.",
    "الطلب بيتأكد على واتساب مع الكاشير. مفيش دفع أونلاين على الصفحة دي.":
      "Orders are confirmed with the cashier on WhatsApp. No online payment on this page.",
    "طلبك فاضي. اختار من المنيو الأول، وبعدها ابعته على واتساب في رسالة واحدة.":
      "Your order is empty. Pick from the menu first, then send it in one message.",
    "امسح الكود واطلب من موبايلك": "Scan the code and order from your phone",
    "اطبع الورقة دي، قص كل كارت، وحطّه على الترابيزة أو على الاستاند. الكود بيفتح منيو لقمة\n  ومكتوب فيه رقم الترابيزة، فأول ما العميل يطلب الطلب بيوصل لوحة الطلبات مربوط بالترابيزة الصح.":
      "Print this sheet, cut each card, and place it on the table or stand. The code opens the Lokma menu with the table number inside, so the order reaches the board linked to the right table.",
    "مفيش طلبات لسه.": "No orders yet.",
    "أقل قيمة أوردر للتوصيل": "Minimum delivery order",
    "لازم تكتب اسمك عشان نجهّز الطلب باسمك.": "Please enter your name so we prepare the order under it.",
    "رقم الموبايل ناقص أو مش مظبوط — 01xxxxxxxxx.": "Mobile number missing or invalid — 01xxxxxxxxx.",
  };

  /* عبارات بتتكرر جوه نصوص مركّبة (وقت · من دقيقة) */
  var PHRASES = [
    ["من دقيقتين", "2 min ago"], ["من دقيقة", "1 min ago"], ["دلوقتي", "now"],
    ["من ساعتين", "2 h ago"], ["من ساعة", "1 h ago"], ["من يومين", "2 d ago"], ["من يوم", "1 d ago"],
    ["تجهّزه وتستلمه من", "we prepare it, you pick it up from"],
    ["· الدفع في الفرع", "· pay at the branch"], ["الفرع الرئيسي", "the main branch"],
    ["الطلب جاي من QR الترابيزة", "order from the table QR"]
  ];

  var PATTERNS = [
    [/^طلبك \((\d+)\)$/, "Your order ($1)"],
    [/^طلبك · ترابيزة (\d+)$/, "Your order · Table $1"],
    [/^إنت قاعد على ترابيزة (\d+)$/, "You're at table $1"],
    [/^ترابيزة (\d+) · /, "Table $1 · "],
    [/^(\d+) ترابيزة$/, "$1 tables"],
    [/^(\d+) طلبات$/, "$1 orders"], [/^(\d+) صنف$/, "$1 items"],
    [/^ترابيزة (\d+)$/, "Table $1"],
    [/^ترابيزة (\d+) — الطلب جاي من QR الترابيزة$/, "Table $1 — order from the table QR"],
    [/^(\d+) طلب$/, "$1 orders"],
    [/^من (\d+) دقيقة$/, "$1 min ago"],
    [/^من (\d+) ساعة$/, "$1 h ago"],
    [/^من (\d+) يوم$/, "$1 d ago"]
  ];

  function translate(text) {
    var t = text.trim();
    if (!t) return null;
    if (D[t]) return text.replace(t, D[t]);
    for (var i = 0; i < PATTERNS.length; i++) {
      if (PATTERNS[i][0].test(t)) return text.replace(t, t.replace(PATTERNS[i][0], PATTERNS[i][1]));
    }
    // عبارات جوه نص مركّب
    var out = text, hit = false;
    for (var j = 0; j < PHRASES.length; j++) {
      if (out.indexOf(PHRASES[j][0]) !== -1) { out = out.split(PHRASES[j][0]).join(PHRASES[j][1]); hit = true; }
    }
    return hit ? out : null;
  }

  var orig = new WeakMap();
  var busy = false;

  function walk(node) {
    var kids = node.childNodes;
    for (var i = 0; i < kids.length; i++) {
      var n = kids[i];
      if (n.nodeType === 3) {
        if (n.parentNode && /^(SCRIPT|STYLE|TEXTAREA)$/.test(n.parentNode.nodeName)) continue;
        if (!orig.has(n)) orig.set(n, n.nodeValue);
        var base = orig.get(n);
        var out = lang === "en" ? (translate(base) || base) : base;
        if (n.nodeValue !== out) n.nodeValue = out;
      } else if (n.nodeType === 1) {
        var ph = n.getAttribute && n.getAttribute("placeholder");
        if (ph) {
          if (!n.hasAttribute("data-ph-ar")) n.setAttribute("data-ph-ar", ph);
          var src = n.getAttribute("data-ph-ar");
          n.setAttribute("placeholder", lang === "en" ? (translate(src) || src) : src);
        }
        walk(n);
      }
    }
  }
  function applyText() {
    if (busy) return;
    busy = true;
    // التطبيق بيفرض rtl — نرجّع الاتجاه واللغة كل مرة
    if (root.getAttribute("dir") !== (lang === "en" ? "ltr" : "rtl")) root.setAttribute("dir", lang === "en" ? "ltr" : "rtl");
    if (root.getAttribute("lang") !== (lang === "en" ? "en" : "ar")) root.setAttribute("lang", lang === "en" ? "en" : "ar");
    try { walk(document.body); } catch (e) {}
    busy = false;
  }

  function apply() {
    root.setAttribute("data-theme", theme);
    root.setAttribute("lang", lang === "en" ? "en" : "ar");
    root.setAttribute("dir", lang === "en" ? "ltr" : "rtl");
    var tb = document.querySelector(".ui-toggle--theme");
    if (tb) {
      tb.textContent = theme === "dark" ? "☀️" : "🌙";
      tb.setAttribute("aria-label", theme === "dark" ? "الوضع النهاري" : "الوضع الليلي");
    }
    var lb = document.querySelector(".ui-toggle--lang");
    if (lb) {
      lb.textContent = lang === "en" ? "ع" : "EN";
      lb.setAttribute("aria-label", lang === "en" ? "العربية" : "English");
      lb.setAttribute("title", lang === "en" ? "العربية" : "English");
    }
    applyText();
  }
  function toggleTheme() {
    theme = theme === "dark" ? "light" : "dark";
    try { localStorage.setItem(K_THEME, theme); } catch (e) {}
    apply();
  }
  function toggleLang() {
    lang = lang === "en" ? "ar" : "en";
    try { localStorage.setItem(K_LANG, lang); } catch (e) {}
    apply();
  }

  function mk(cls, fn) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "ui-toggle " + cls;
    b.addEventListener("click", fn);
    return b;
  }
  function relocate() {
    var navTop = document.querySelector(".tb-nav__top");
    var hdRow = document.querySelector(".hd__row");
    var host = navTop || hdRow;
    if (!host) return;
    var fl = document.querySelector(".ui-toggle--float");
    if (!fl) return;
    var tb = document.querySelector(".ui-toggle--theme");
    var lb = document.querySelector(".ui-toggle--lang");
    if (!tb || !lb) return;
    tb.classList.remove("ui-toggle--float");
    lb.classList.remove("ui-toggle--float");
    if (navTop) { navTop.insertBefore(lb, navTop.firstChild); navTop.insertBefore(tb, navTop.firstChild); }
    else { hdRow.appendChild(lb); hdRow.appendChild(tb); }
  }

  function mount() {
    if (!document.querySelector(".ui-toggle--theme")) {
      var tb = mk("ui-toggle--theme", toggleTheme);
      var lb = mk("ui-toggle--lang", toggleLang);
      var navTop = document.querySelector(".tb-nav__top");
      var hdRow = document.querySelector(".hd__row");
      var top = document.querySelector(".top");
      if (navTop) { navTop.insertBefore(lb, navTop.firstChild); navTop.insertBefore(tb, navTop.firstChild); }
      else if (hdRow) { hdRow.appendChild(lb); hdRow.appendChild(tb); }
      else if (top) { top.appendChild(lb); top.appendChild(tb); }
      else { tb.className += " ui-toggle--float"; document.body.appendChild(lb); document.body.appendChild(tb); }
    }
    apply();
  }

  apply();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();

  var tries = 0;
  var iv = setInterval(function () {
    if (document.querySelector(".ui-toggle--theme") || tries > 40) { clearInterval(iv); return; }
    tries++; mount();
  }, 400);

  try {
    var mo = new MutationObserver(function () {
      if (!document.querySelector(".ui-toggle--theme")) mount();
      relocate();
      if (lang === "en") { clearTimeout(mo._t); mo._t = setTimeout(applyText, 60); }
    });
    mo.observe(document.body, { childList: true, subtree: true, characterData: true });
  } catch (e) {}
  try {
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function (e) {
      if (storedTheme()) return;
      theme = e.matches ? "dark" : "light";
      apply();
    });
  } catch (e) {}
})();
