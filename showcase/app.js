// Shared: persist + apply the light/dark theme (the app ships both).
(function () {
  var KEY = 'lifeos-showcase-theme';
  var saved = localStorage.getItem(KEY);
  if (saved) document.documentElement.setAttribute('data-theme', saved);

  function current() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }
  function sync() {
    var btn = document.getElementById('theme-toggle');
    if (btn) btn.textContent = current() === 'dark' ? '☀' : '☾';
  }
  window.toggleTheme = function () {
    var next = current() === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem(KEY, next);
    sync();
  };
  document.addEventListener('DOMContentLoaded', sync);
})();
