var cache = {},
  range = THIS_MONTH;
var TAGS = { save: 'Save', watch: 'Watch', win: 'Win', tip: 'Tip' };
function skeleton() {
  return (
    '<div class="ai-top"><div class="sk" style="width:92px;height:92px;border-radius:50%"></div><div style="flex:1">' +
    '<div class="sk" style="height:26px;width:70%"></div><div class="sk" style="height:16px;margin-top:12px"></div>' +
    '<div class="sk" style="height:16px;width:85%;margin-top:8px"></div></div></div>' +
    '<div class="ai-stats">' +
    '<div class="sk" style="height:76px"></div>'.repeat(4) +
    '</div>' +
    '<div class="sk" style="height:84px;margin-top:14px"></div><div class="sk" style="height:84px;margin-top:10px"></div>'
  );
}
function render(d) {
  var s = d.stats,
    ch = s.change_pct;
  var tiles = [
    ['Spent', inr(s.spent, 0), s.count + ' purchase' + (s.count === 1 ? '' : 's')],
    ['Change', ch == null ? '-' : (ch > 0 ? '+' : '') + ch + '%', 'vs ' + s.prev_label],
    ['Top category', s.top_category || '-', s.top_category ? s.top_share + '% of spend' : 'nothing yet'],
    s.used_pct != null
      ? ['Budget used', s.used_pct + '%', 'of ' + inr(s.budget, 0)]
      : ['Daily average', inr(s.avg_daily, 0), 'per day'],
  ];
  $('#ai-body').innerHTML =
    '<div class="ai-top"><div class="ring" style="--p:' +
    d.score +
    '"><b>' +
    d.score +
    '</b><small>score</small></div>' +
    '<div><h3 class="ai-h">' +
    esc(d.headline) +
    '</h3><p class="ai-p">' +
    esc(d.summary) +
    '</p></div></div>' +
    '<div class="ai-stats">' +
    tiles
      .map(function (t) {
        return (
          '<div class="tile"><small class="mute-t">' +
          t[0] +
          '</small><b>' +
          esc(t[1]) +
          '</b><small class="mute-t">' +
          esc(t[2]) +
          '</small></div>'
        );
      })
      .join('') +
    '</div>' +
    '<h4 class="sg-h">How to spend less</h4><div class="sg-list">' +
    d.suggestions
      .map(function (g) {
        return (
          '<div class="sg ' +
          g.tag +
          '"><span class="tagchip">' +
          TAGS[g.tag] +
          '</span><div><h5>' +
          esc(g.title) +
          '</h5><p>' +
          esc(g.detail) +
          '</p></div>' +
          (g.amount
            ? '<div class="amt-save"><small>up to</small><b>' + inr(g.amount, 0) + '</b></div>'
            : '') +
          '</div>'
        );
      })
      .join('') +
    '</div>' +
    '<div class="ai-foot"><span class="mute-t small">' +
    (d.source === 'groq' ? '&Written by AI' : '⚙ Smart analysis') +
    ' · ' +
    esc(d.label) +
    '</span>' +
    '<button class="btn soft sm" type="button" id="ai-refresh">Refresh</button></div>';
  $('#ai-refresh').addEventListener('click', function () {
    loadInsight(true);
  });
}

function periodFor() {
  var key = range.join();
  if (key === THIS_MONTH.join()) return 'monthly';
  if (key === TODAY + ',' + TODAY) return 'daily';
  if (key === TY + '-01-01,' + TY + '-12-31') return 'yearly';
  return 'custom';
}
function ckey() {
  var p = periodFor();
  return p === 'custom' ? 'custom:' + range[0] + '_' + range[1] : p;
}
function loadInsight(refresh) {
  var p = periodFor(),
    k = ckey(),
    qs = [];
  function show(d) {
    if (ckey() !== k) return;
    render(d);
    $('#ai-teaser').textContent = d.headline;
  }
  if (cache[k] && !refresh) return show(cache[k]);
  $('#ai-body').innerHTML = skeleton();
  $('#ai-teaser').textContent = 'Reading your spending…';
  if (p === 'custom') qs.push('from=' + range[0], 'to=' + range[1]);
  if (refresh) qs.push('refresh=1');
  fetch('/api/insights/' + p + (qs.length ? '?' + qs.join('&') : ''), {
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
  })
    .then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    })
    .then(function (d) {
      cache[k] = d;
      show(d);
    })
    .catch(function () {
      if (ckey() !== k) return;
      $('#ai-teaser').textContent = 'Open the full report to try again.';
      $('#ai-body').innerHTML =
        '<div class="empty"><p>We could not build this report. Check your connection and try again.</p><button class="btn or" type="button" id="ai-retry">Try again</button></div>';
      $('#ai-retry').addEventListener('click', function () {
        loadInsight(true);
      });
    });
}
function applyRange(f, t) {
  range = [f, t];
  try {
    sessionStorage.setItem('ovRange', JSON.stringify(range));
  } catch (e) {}
  var name = phrase(f, t);
  drawMain(f, t);
  drawWhere(f, t);
  $('#ai-label').textContent = ' &AI insight · ' + name;
  $('#ai-period').textContent = 'Period: ' + name;
  loadInsight();
}
var saved = null;
try {
  saved = JSON.parse(sessionStorage.getItem('ovRange'));
} catch (e) {}
var ovDates = dateRange($('#ov-date'), THIS_MONTH, applyRange);
ovDates.set.apply(null, saved || THIS_MONTH);

showTab((location.hash || '#overview').slice(1));
