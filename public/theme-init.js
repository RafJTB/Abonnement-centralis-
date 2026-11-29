// Applique le thème avant le premier affichage pour éviter un flash (sans script en ligne : CSP stricte).
(function () {
  var pref = 'system';
  try { pref = localStorage.getItem('abonnements.theme') || 'system'; } catch (e) {}
  var light = pref === 'light' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.setAttribute('data-theme', light ? 'light' : 'dark');
})();
