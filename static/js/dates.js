var MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
function pad(n) {
  return n < 10 ? '0' + n : '' + n;
}
function mk(y, m, d) {
  var t = new Date(Date.UTC(y, m, d));
  return t.getUTCFullYear() + '-' + pad(t.getUTCMonth() + 1) + '-' + pad(t.getUTCDate());
}
function parts(s) {
  var p = s.split('-');
  return { y: +p[0], m: +p[1] - 1, d: +p[2] };
}
function shift(s, n) {
  var p = parts(s);
  return mk(p.y, p.m, p.d + n);
}
function monthStart(s) {
  var p = parts(s);
  return mk(p.y, p.m, 1);
}
function monthEnd(s) {
  var p = parts(s);
  return mk(p.y, p.m + 1, 0);
}
function dayDiff(a, b) {
  var x = parts(a),
    y = parts(b);
  return Math.round((Date.UTC(y.y, y.m, y.d) - Date.UTC(x.y, x.m, x.d)) / 864e5);
}
function pretty(s, withYear) {
  var p = parts(s);
  return pad(p.d) + ' ' + MONTHS[p.m].slice(0, 3) + (withYear ? ' ' + p.y : '');
}

var TODAY = boot.today,
  TY = parts(TODAY).y;

function rangeText(f, t) {
  if (!f && !t) return 'all time';
  if (!f) return 'up to ' + pretty(t, true);
  if (!t) return 'from ' + pretty(f, true);
  if (f === t) return pretty(f, parts(f).y !== TY);
  var a = parts(f).y,
    z = parts(t).y;
  if (a === TY && z === TY) return pretty(f) + ' – ' + pretty(t);
  return pretty(f, a !== z) + ' – ' + pretty(t, true);
}
var TX = boot.tx || [];
var EMO = {};
boot.cats.expense.concat(boot.cats.income).forEach(function (c) {
  EMO[c[0]] = c[1];
});
var THIS_MONTH = [monthStart(TODAY), monthEnd(TODAY)];
var minDate = TODAY,
  maxDate = TODAY;
TX.forEach(function (t) {
  if (t[0] < minDate) minDate = t[0];
  if (t[0] > maxDate) maxDate = t[0];
});

function dateRange(host, start, onChange) {
  var from = $('[name=from]', host),
    to = $('[name=to]', host);
  function set(f, t) {
    if (f && t && f > t) return set(t, f);
    from.value = f;
    to.value = t;
    onChange(f, t);
  }
  [from, to].forEach(function (input) {
    input.addEventListener('change', function () {
      set(from.value, to.value);
    });
  });
  $('button', host).addEventListener('click', function () {
    set(start[0], start[1]);
  });
  document.addEventListener('click', function (e) {
    if (!host.contains(e.target)) host.open = false;
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') host.open = false;
  });
  return { set: set };
}
