/* ثيمات فاتحة ملونة — تُطبق قبل رسم الصفحة وتُحفظ في متصفح المستخدم */
(function () {
  'use strict';
  var THEMES = ['sand', 'mint', 'sky', 'navy'];
  function valid(theme) { return THEMES.indexOf(theme) >= 0 ? theme : 'sand'; }
  function current() {
    try { return valid(localStorage.getItem('fm-theme')); } catch (e) { return 'sand'; }
  }
  function apply(theme) {
    var next = valid(theme);
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('fm-theme', next); } catch (e) { /* الثيم يعمل للجلسة الحالية */ }
    var select = document.getElementById('themeSelect');
    if (select) select.value = next;
    return next;
  }
  document.documentElement.setAttribute('data-theme', current());
  window.FinanceTheme = { themes: THEMES, current: current, apply: apply };
})();
