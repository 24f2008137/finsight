var rows = $$('#tx-list .tx');
var txFrom = '',
  txTo = '';
function filterTx() {
  var q = $('#tx-search').value.trim().toLowerCase(),
    k = $('#tx-kind').value,
    c = $('#tx-cat').value;
  var n = 0,
    spent = 0,
    income = 0;
  rows.forEach(function (r) {
    var d = r.dataset.date;
    var ok =
      (!q || r.dataset.q.indexOf(q) > -1) &&
      (!k || r.dataset.kind === k) &&
      (!c || r.dataset.cat === c) &&
      (!txFrom || d >= txFrom) &&
      (!txTo || d <= txTo);
    r.hidden = !ok;
    if (ok) {
      n++;
      if (r.dataset.kind === 'income') income += +r.dataset.amt;
      else spent += +r.dataset.amt;
    }
  });
  if ($('#tx-none')) $('#tx-none').hidden = n > 0;
  var sum = $('#tx-sum');
  if (sum) {
    sum.hidden = !rows.length || !n;
    sum.innerHTML =
      '<span><b>' +
      n +
      '</b> of ' +
      rows.length +
      ' transaction' +
      (rows.length === 1 ? '' : 's') +
      '</span>' +
      '<span class="sp">Spent <b>' +
      inr(spent, 2) +
      '</b></span><span class="in">Income <b>' +
      inr(income, 2) +
      '</b></span>';
  }
}
['input', 'change'].forEach(function (ev) {
  ['#tx-search', '#tx-kind', '#tx-cat'].forEach(function (s) {
    $(s).addEventListener(ev, filterTx);
  });
});
var txDates = dateRange($('#tx-date'), ['', ''], function (f, t) {
  txFrom = f;
  txTo = t;
  filterTx();
});
if ($('#tx-reset'))
  $('#tx-reset').addEventListener('click', function () {
    $('#tx-search').value = '';
    $('#tx-kind').value = '';
    $('#tx-cat').value = '';
    txDates.set('', '');
  });
filterTx();

var mainChart = null,
  pie = null;
var PALETTE = ['#f26a1b', '#1c1c1f', '#ffb067', '#6b6b73', '#ffd2b0', '#ae4a0c', '#a3a3ab', '#3d3d44'];
function phrase(f, t) {
  if (f === THIS_MONTH[0] && t === THIS_MONTH[1]) return 'this month';
  return rangeText(f, t);
}
function inRange(d, f, t) {
  return (!f || d >= f) && (!t || d <= t);
}

function buckets(f, t) {
  var lo = f || minDate,
    hi = t || (maxDate > TODAY ? maxDate : TODAY);
  var n = dayDiff(lo, hi) + 1,
    daily = n <= 62,
    labels = [],
    idx = {},
    i;
  if (daily) {
    var sameMonth = lo.slice(0, 7) === hi.slice(0, 7);
    for (i = 0; i < n; i++) {
      var d = shift(lo, i),
        p = parts(d);
      idx[d] = i;
      labels.push(sameMonth ? p.d : p.d + ' ' + MONTHS[p.m].slice(0, 3));
    }
  } else {
    var a = parts(lo),
      z = parts(hi),
      multi = a.y !== z.y;
    for (var y = a.y, m = a.m, k = 0; y < z.y || (y === z.y && m <= z.m); k++) {
      idx[y + '-' + pad(m + 1)] = k;
      labels.push(MONTHS[m].slice(0, 3) + (multi ? " '" + String(y).slice(2) : ''));
      if (++m > 11) {
        m = 0;
        y++;
      }
    }
  }
  var exp = labels.map(function () {
      return 0;
    }),
    inc = exp.slice();
  TX.forEach(function (t) {
    if (t[0] < lo || t[0] > hi) return;
    var j = idx[daily ? t[0] : t[0].slice(0, 7)];
    if (j == null) return;
    if (t[1] === 'expense') exp[j] += t[3];
    else inc[j] += t[3];
  });
  var r2 = function (v) {
    return Math.round(v * 100) / 100;
  };
  return { labels: labels, exp: exp.map(r2), inc: inc.map(r2), daily: daily };
}
function drawMain(f, t) {
  var bk = buckets(f, t),
    spent = bk.exp.reduce(function (a, b) {
      return a + b;
    }, 0);
  var tot = $('#ov-total');
  tot.classList.remove('count');
  tot.textContent = inr(spent, 2);
  $('#ov-label').textContent = 'spent, ' + phrase(f, t);
  if (!window.Chart) return;
  var peak = bk.exp.indexOf(Math.max.apply(null, bk.exp));
  if (mainChart) mainChart.destroy();
  mainChart = new Chart($('#mainChart'), {
    type: 'bar',
    data: {
      labels: bk.labels,
      datasets: [
        {
          label: 'Expenses',
          data: bk.exp,
          borderRadius: 8,
          borderSkipped: false,
          maxBarThickness: 26,
          backgroundColor: bk.exp.map(function (v, i) {
            return i === peak && v > 0 ? '#f26a1b' : '#fbdcc8';
          }),
        },
        {
          label: 'Income',
          data: bk.inc,
          borderRadius: 8,
          borderSkipped: false,
          maxBarThickness: 26,
          backgroundColor: '#e8e8ec',
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: reduce ? false : { duration: 600 },
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          display: true,
          position: 'bottom',
          labels: { usePointStyle: true, boxWidth: 8, color: '#8b8b92' },
        },
        tooltip: {
          callbacks: {
            label: function (x) {
              return ' ' + x.dataset.label + ': ' + inr(x.parsed.y, 0);
            },
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          border: { display: false },
          ticks: { color: '#8b8b92', maxTicksLimit: bk.daily ? 10 : 12, autoSkip: true },
        },
        y: {
          beginAtZero: true,
          grid: { color: '#f0f0f2' },
          border: { display: false },
          ticks: {
            color: '#8b8b92',
            callback: function (v) {
              return '₹' + short(v);
            },
          },
        },
      },
    },
  });
}
if (window.Chart) {
  Chart.defaults.font.family = 'Manrope, system-ui, sans-serif';
  Chart.defaults.font.weight = 600;
}

function drawWhere(f, t) {
  $('#wh-label').textContent = phrase(f, t);
  var inR = TX.filter(function (x) {
    return inRange(x[0], f, t);
  });
  var exps = inR.filter(function (x) {
    return x[1] === 'expense';
  });
  var spent = exps.reduce(function (a, x) {
    return a + x[3];
  }, 0);
  var empty = !exps.length;
  $('#wh-grid').hidden = empty;
  $('#wh-empty').hidden = !empty;
  if (empty) {
    if (pie) {
      pie = null;
    }
    return;
  }

  var map = {};
  exps.forEach(function (x) {
    map[x[2]] = (map[x[2]] || 0) + x[3];
  });
  var cats = Object.keys(map)
    .map(function (n) {
      return {
        name: n,
        emoji: EMO[n] || '✨',
        amount: Math.round(map[n] * 100) / 100,
        share: Math.round((map[n] / spent) * 100),
      };
    })
    .sort(function (a, b) {
      return b.amount - a.amount;
    });
  $('#wh-total').textContent = inr(spent, 0);

  $('#legend').innerHTML = cats
    .map(function (c, i) {
      return (
        '<li data-i="' +
        i +
        '" tabindex="0"><div class="lg-top"><span class="dot" style="background:' +
        PALETTE[i % PALETTE.length] +
        '"></span>' +
        '<span class="lg-n">' +
        c.emoji +
        ' ' +
        esc(c.name) +
        '</span><b>' +
        inr(c.amount, 0) +
        '</b><small class="mute-t">' +
        c.share +
        '%</small></div>' +
        '<div class="lg-bar"><i style="--w:' +
        c.share +
        '%;background:' +
        PALETTE[i % PALETTE.length] +
        '"></i></div></li>'
      );
    })
    .join('');

  var lo = f || minDate,
    hi = t && t < TODAY ? t : TODAY,
    days = Math.max(1, dayDiff(lo, hi) + 1);
  var big = exps.reduce(function (m, x) {
    return !m || x[3] > m[3] ? x : m;
  }, null);
  var curMonth = f === monthStart(TODAY) && t === monthEnd(TODAY),
    tile = function (a, b, c) {
      return (
        '<div class="tile"><small class="mute-t">' +
        a +
        '</small><b>' +
        b +
        '</b><small class="mute-t">' +
        c +
        '</small></div>'
      );
    };
  var third;
  if (curMonth) {
    var dim = parts(monthEnd(TODAY)).d,
      proj = (spent / parts(TODAY).d) * dim,
      bud = boot.budget;
    third = tile(
      'Month-end pace',
      inr(proj, 0),
      bud ? (proj > bud ? 'above' : 'within') + ' your ' + inr(bud, 0) + ' budget' : 'at this rate',
    );
  } else {
    third = tile('Purchases', exps.length, 'avg ' + inr(spent / exps.length, 0) + ' each');
  }
  $('#wh-tiles').innerHTML =
    tile('Top category', cats[0].emoji + ' ' + esc(cats[0].name), cats[0].share + '% of spending') +
    tile('Daily average', inr(spent / days, 0), 'over ' + days + ' day' + (days === 1 ? '' : 's')) +
    third +
    tile(
      'Largest expense',
      esc(big[4]),
      inr(big[3], 0) + ' · ' + exps.length + ' purchase' + (exps.length === 1 ? '' : 's'),
    );

  $('#wh-recent').innerHTML = inR
    .slice(0, 4)
    .map(function (x) {
      var inc = x[1] === 'income',
        p = parts(x[0]),
        when = x[0] === TODAY ? 'Today' : x[0] === shift(TODAY, -1) ? 'Yesterday' : pretty(x[0], p.y !== TY);
      return (
        '<div class="rc"><span class="tx-ico">' +
        (EMO[x[2]] || '✨') +
        '</span><div class="rc-main"><b>' +
        esc(x[4]) +
        '</b><small class="mute-t">' +
        when +
        '</small></div>' +
        '<b class="tx-amt ' +
        (inc ? 'in' : '') +
        '">' +
        (inc ? '+' : '−') +
        inr(x[3], 0) +
        '</b></div>'
      );
    })
    .join('');

  var old = $('#pie3d'),
    cv = document.createElement('canvas'),
    tip = $('#pie-tip'),
    lis = $$('#legend li');
  cv.id = 'pie3d';
  cv.setAttribute('role', 'img');
  cv.setAttribute('aria-label', '3D pie chart of spending by category');
  old.parentNode.replaceChild(cv, old);
  tip.hidden = true;
  if (!window.Pie3D) return;
  function setRow(i) {
    lis.forEach(function (r, k) {
      r.classList.toggle('on', k === i);
    });
  }
  pie = new Pie3D(
    cv,
    cats.map(function (c, i) {
      return { name: c.name, value: c.amount, color: PALETTE[i % PALETTE.length] };
    }),
    {
      reduceMotion: reduce,
      onHover: function (i, x, y) {
        setRow(i);
        if (i < 0) {
          tip.hidden = true;
          return;
        }
        var c = cats[i];
        tip.innerHTML =
          '<b>' +
          esc(c.emoji + ' ' + c.name) +
          '</b><span>' +
          inr(c.amount, 0) +
          ' · ' +
          c.share +
          '%</span>';
        tip.hidden = false;
        if (x != null) {
          tip.style.left = Math.min(x + 14, cv.clientWidth - 150) + 'px';
          tip.style.top = Math.max(y - 46, 4) + 'px';
        }
      },
    },
  );
  var thisPie = pie;
  lis.forEach(function (r, i) {
    ['mouseenter', 'focus'].forEach(function (ev) {
      r.addEventListener(ev, function () {
        thisPie.setTarget(i);
      });
    });
    ['mouseleave', 'blur'].forEach(function (ev) {
      r.addEventListener(ev, function () {
        thisPie.setTarget(-1);
      });
    });
  });
}

window.addEventListener('resize', function () {
  if (pie) pie.resize();
});
