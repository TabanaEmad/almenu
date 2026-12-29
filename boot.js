/* يحمّل بيانات المنيو (data.json) الأول، وبعدين يشغّل التطبيق.
   كده كل الأسعار والأصناف بتتغير من غير ما نلمس الكود. */
(function () {
  var CART_KEY = 'almenu.cart.v1';
  var p = location.pathname;
  p = p.replace(/index\.html?$/i, '');
  /* صفحات جوه فولدر (info / qr / admin) بتحمّل نفس الملفات — الجذر هو جذر الموقع */
  p = p.replace(/\/(info|qr|admin)\/?$/i, '');
  p = p.replace(/\/+$/, '');
  document.documentElement.setAttribute('data-base', p);

  var root = document.getElementById('root');

  function fail() {
    if (!root) return;
    root.innerHTML =
      '<div style="max-width:520px;margin:48px auto;padding:22px;border:1px solid #e7ddcb;' +
      'border-radius:16px;background:#fbf5ea;color:#17110e;font:15px/1.8 Cairo,Tahoma,sans-serif;text-align:center">' +
      'مش قادر أحمّل بيانات المنيو دلوقتي.<br>جرّب تحديث الصفحة، ولو المشكلة كملت كلّمنا.</div>';
  }

  function money(n) {
    return (Number(n) || 0) + ' ج.م';
  }

  function quote(names) {
    return names.map(function (n) { return '«' + n + '»'; }).join(' و');
  }

  /* رسالة مرة واحدة: بتربط السلة بالمنيو الحالي */
  function showNotice(removed, repriced) {
    if (!removed.length && !repriced.length) return;
    var box = document.createElement('div');
    box.setAttribute('role', 'status');
    box.setAttribute('dir', 'rtl');
    box.style.cssText =
      'position:fixed;inset-inline:10px;bottom:14px;z-index:9999;max-width:420px;margin:0 auto;' +
      'background:#fffdf8;border:1px solid #e7ddcb;border-right:4px solid #7a2a1d;border-radius:14px;' +
      'box-shadow:0 10px 28px rgba(23,17,14,.18);padding:12px 14px;' +
      'font:14px/1.65 Cairo,Tahoma,"Segoe UI",sans-serif;color:#17110e;text-align:right';

    var html = '<div style="display:flex;gap:10px;align-items:flex-start">';
    html += '<div style="flex:1;min-width:0">';
    if (removed.length) {
      html += '<div style="font-weight:700;margin-bottom:2px">' +
        (removed.length === 1
          ? quote(removed) + ' مبقاش متاح واتشال من طلبك.'
          : quote(removed) + ' مبقوش متاحين واتشالوا من طلبك.') +
        '</div>';
    }
    if (repriced.length) {
      html += '<div style="font-size:13px;color:#5f5148">' +
        'اتحدّث سعر ' + repriced.map(function (r) { return quote([r.name]) + ' لـ ' + money(r.price); }).join('، ') +
        ' زي ما هو في المنيو.</div>';
    }
    html += '</div>';
    html += '<button type="button" aria-label="إغلاق" style="border:1px solid #e7ddcb;background:#fbf5ea;' +
      'color:#5f5148;border-radius:9px;width:30px;height:30px;font:16px/1 Cairo,sans-serif;cursor:pointer;flex:0 0 auto">&times;</button>';
    html += '</div>';
    box.innerHTML = html;

    function close() {
      if (box.parentNode) box.parentNode.removeChild(box);
    }
    box.querySelector('button').addEventListener('click', close);
    setTimeout(close, 9000);
    document.body.appendChild(box);
  }

  /* أي صنف اتشال من المنيو أو اتوقف يتشال من السلة، وأي سعر اتغير يتحدّث */
  function reconcileCart(d) {
    var raw;
    try { raw = localStorage.getItem(CART_KEY); } catch (e) { return; }
    if (!raw) return;
    var cart;
    try { cart = JSON.parse(raw); } catch (e) { return; }
    if (!cart || !cart.length || !Array.isArray(cart)) return;

    var live = {};
    (d.items || []).forEach(function (it) { if (it && !it.hidden) live[it.id] = it; });

    var removed = [], repriced = [], kept = [];
    cart.forEach(function (line) {
      if (!line) return;
      var it = live[line.id];
      if (!it) { removed.push(line.name || line.id); return; }
      /* لو الصنف عليه اختيار (حجم/إضافة) بنحافظ على الفرق ونحدّث السعر الأساسي بس */
      var extra = null;
      if (line.base != null) extra = Number(line.unit) - Number(line.base);
      else if (!line.option) extra = 0;
      if (extra != null) {
        var target = Number(it.price) + extra;
        if (Number(line.unit) !== target) {
          repriced.push({ name: it.name, price: target });
          line.unit = target;
        }
      }
      line.base = it.price;
      line.name = it.name;
      kept.push(line);
    });

    if (!removed.length && !repriced.length) return;
    try { localStorage.setItem(CART_KEY, JSON.stringify(kept)); } catch (e) {}
    showNotice(removed, repriced);
  }

  /* كاش المنيو على جهاز الزائر.
     أول زيارة بتحمّل data.json من الشبكة، والزيارات بعد كده بتفتح من الكاش
     فورًا (ومش بتعمل طلب شبكة أصلًا لو الكاش لسه طازة)، والطلب في الخلفية
     بحدّث الكاش للزيارة الجاية. لو الشبكة وقعت، الكاش هو اللي بيفتح المنيو.
     الأسعار والأسماء بتتحسب تاني على السيرفر وقت الطلب (place_order)،
     فمنيو قديم على الجهاز مش بيغيّر أي مبلغ اتدفع. */
  var MENU_CACHE_KEY = 'almenu.menu.cache.v1';
  var MENU_TTL = 5 * 60 * 1000;

  function readMenuCache() {
    try {
      var raw = localStorage.getItem(MENU_CACHE_KEY);
      if (!raw) return null;
      var box = JSON.parse(raw);
      if (!box || !box.at || !box.data || !box.data.sections) return null;
      return box;
    } catch (e) { return null; }
  }

  function saveMenuCache(d) {
    try { localStorage.setItem(MENU_CACHE_KEY, JSON.stringify({ at: Date.now(), data: d })); } catch (e) {}
  }

  function start(d) {
    if (!d || !d.sections || !d.sections.length) return false;
    window.__MENU_DATA__ = d;
    try { reconcileCart(d); } catch (e) {}
    var s = document.createElement('script');
    s.src = p + '/main.js';
    s.onerror = fail;
    document.body.appendChild(s);
    return true;
  }

  function loadMenu(cb) {
    /* cache: 'default' بيخلي المتصفح يستخدم ETag بتاع GitHub Pages
       ويرجّع 304 بدل ما ينزّل الملف كله كل مرة. */
    fetch(p + '/data.json', { cache: 'default' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(cb)
      .catch(function () { cb(null); });
  }

  /* مصدر الأسعار الحقيقي: الداتابيز (نفس اللي التطبيق والكاشير بيقروا منها).
     data.json بيفضل أساس المنيو (الأسماء والوصف والصور والاختيارات) ونسخة احتياطية
     للسعر لو الداتابيز مش متاحة لحظيًا. */
  var SUPA = 'https://tgduunwipsiqzkpgiqba.supabase.co';
  var SUPA_KEY = 'sb_publishable__trNksfS7sHHooCOvpdUgw_lfAFOulO';

  function applyDbPrices(d) {
    if (!d || !d.items || !d.items.length) return Promise.resolve(d);
    var ctrl = ('AbortController' in window) ? new AbortController() : null;
    var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, 4000);
    return fetch(SUPA + '/rest/v1/menu_items?select=id,price,active', {
      headers: { apikey: SUPA_KEY, 'Accept-Profile': 'almenu' },
      cache: 'no-store',
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (rows) {
      clearTimeout(t);
      if (!rows || !rows.length) return d;
      var by = {};
      rows.forEach(function (row) { by[row.id] = row; });
      var changed = false;
      d.items.forEach(function (it) {
        var row = by[it.id];
        if (!row) return;
        if (Number(it.price) !== Number(row.price)) { it.price = Number(row.price); changed = true; }
        if (row.active === false && !it.hidden) { it.hidden = true; changed = true; }
        if (row.active === true && it.hidden) { it.hidden = false; changed = true; }
      });
      d.__pricesFromDb = true;
      d.__pricesChanged = changed;
      return d;
    }).catch(function () {
      clearTimeout(t);
      d.__pricesFromDb = false;
      return d;
    });
  }

  function startWithDb(d) {
    applyDbPrices(d).then(function (dd) { start(dd || d); });
  }

  var cached = readMenuCache();
  if (cached && (Date.now() - cached.at) < MENU_TTL) {
    /* كاش طازة للمنيو، والسعر بيتجاب من الداتابيز */
    startWithDb(cached.data);
  } else {
    loadMenu(function (d) {
      if (d && d.sections && d.sections.length) {
        saveMenuCache(d);
        startWithDb(d);
      } else if (cached) {
        startWithDb(cached.data);
      } else {
        fail();
      }
    });
  }
})();
