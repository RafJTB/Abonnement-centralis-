// Appliqué avant le premier affichage (sans script en ligne : CSP stricte) :
// thème, menu ouvert/réduit et opacité des panneaux, pour éviter tout flash ou saut.
(function () {
  var root = document.documentElement;
  var get = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var pref = get('abonnements.theme') || 'system';
  var light = pref === 'light' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: light)').matches);
  root.setAttribute('data-theme', light ? 'light' : 'dark');
  if (get('abonnements.nav') === 'collapsed') root.setAttribute('data-nav', 'collapsed');
  var k = parseFloat(get('abonnements.panelK') || '');
  if (k >= 0.4 && k <= 1.6) root.style.setProperty('--panel-k', String(k));
})();
