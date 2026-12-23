/* يحمّل بيانات المنيو (data.json) الأول، وبعدين يشغّل التطبيق.
   كده كل الأسعار والأصناف بتتغير من غير ما نلمس الكود. */
(function () {
  var p = location.pathname;
  p = p.replace(/index\.html?$/i, '');
  p = p.replace(/\/(info|qr)\/$/i, '/');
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

  fetch(p + '/data.json', { cache: 'no-store' })
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function (d) {
      if (!d || !d.sections || !d.sections.length) throw new Error('bad data');
      window.__MENU_DATA__ = d;
      var s = document.createElement('script');
      s.src = p + '/main.js';
      s.onerror = fail;
      document.body.appendChild(s);
    })
    .catch(fail);
})();
