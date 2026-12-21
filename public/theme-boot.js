// Paints the saved theme before first render (no flash). Kept tiny on purpose.
(function () {
  var c = null;
  try { c = localStorage.getItem('kodeboom:theme'); } catch (e) {}
  var ok = ['papel', 'noche', 'menta', 'matrix', 'uva', 'chicle', 'oceano'];
  var dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = ok.indexOf(c) >= 0 ? c : dark ? 'noche' : 'papel';
})();
// Language: same order as src/i18n.ts (?lang= > saved > browser > en). Hides the page
// for a moment when it isn't Spanish so nobody sees the Spanish HTML flash.
(function () {
  var ok = ['es', 'en', 'pt', 'fr', 'de', 'it'];
  var norm = function (t) { t = String(t || '').toLowerCase().split(/[-_]/)[0]; return ok.indexOf(t) >= 0 ? t : null; };
  var q = null, s = null;
  try { q = new URLSearchParams(location.search).get('lang'); } catch (e) {}
  try { s = localStorage.getItem('kodeboom:lang'); } catch (e) {}
  var l = norm(q) || norm(s);
  if (!l) { var b = navigator.languages || [navigator.language]; for (var i = 0; i < b.length && !l; i++) l = norm(b[i]); }
  l = l || 'en';
  var h = document.documentElement;
  h.lang = l;
  if (l !== 'es') { h.setAttribute('data-i18n-wait', ''); setTimeout(function () { h.removeAttribute('data-i18n-wait'); }, 1500); }
})();
