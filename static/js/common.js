var $ = function (s, r) {
  return (r || document).querySelector(s);
};
var $$ = function (s, r) {
  return Array.prototype.slice.call((r || document).querySelectorAll(s));
};
var boot = JSON.parse($('#boot').textContent);
var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function inr(v, d) {
  d = d || 0;
  return (
    (v < 0 ? '-' : '') +
    '₹' +
    Math.abs(v).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d })
  );
}
function short(v) {
  return v >= 1e5 ? (v / 1e5).toFixed(v % 1e5 ? 1 : 0) + 'L' : v >= 1e3 ? v / 1e3 + 'k' : v;
}
function esc(s) {
  var d = document.createElement('div');
  d.textContent = s == null ? '' : s;
  return d.innerHTML;
}

var tabs = $$('.tab'),
  panels = $$('.panel');
function showTab(name) {
  if (!$('#panel-' + name)) name = 'overview';
  tabs.forEach(function (b) {
    b.classList.toggle('on', b.dataset.tab === name);
  });
  panels.forEach(function (p) {
    p.hidden = p.id !== 'panel-' + name;
  });
  history.replaceState(null, '', '#' + name);
  if (name === 'overview')
    setTimeout(function () {
      if (pie) pie.resize();
    }, 30);
}
tabs.forEach(function (b) {
  b.addEventListener('click', function () {
    showTab(b.dataset.tab);
  });
});
$$('[data-goto]').forEach(function (b) {
  b.addEventListener('click', function () {
    showTab(b.dataset.goto);
    window.scrollTo({ top: 0 });
  });
});
