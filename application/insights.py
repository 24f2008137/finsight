import calendar
import hashlib
import json
import os
import urllib.request
from datetime import timedelta

CURRENCY = '₹'
GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions'
DISCRETIONARY = {'Food', 'Shopping', 'Entertainment', 'Travel'}
WHEN = {'daily': 'today', 'monthly': 'this month', 'yearly': 'this year', 'custom': 'in this period'}
TIPS = {
    'Food': 'Plan a few home-cooked meals a week and do one planned grocery run instead of ordering in.',
    'Shopping': 'Park wishlist items for 48 hours before buying; most impulse buys do not survive the wait.',
    'Entertainment': 'Rotate subscriptions and pick one paid outing a week over several small ones.',
    'Travel': 'Share rides or use passes on regular routes, and bundle errands into a single trip.',
    'Bills': 'Review plans and subscriptions, and renegotiate or switch your largest bill.',
    'Health': 'Compare generic options and use preventive care to avoid larger costs later.',
    'Education': 'Look for free or bundled alternatives before paying for another course.',
    'Other': 'Review the uncategorised spend; it often hides forgotten subscriptions.',
}
SYSTEM = (
    "You are a concise, friendly personal-finance coach inside a budgeting app. "
    "Currency is INR (₹). Using ONLY the JSON data the user sends, reply with ONLY valid JSON: "
    '{"headline": str (max 80 chars), "summary": str (2-3 plain sentences), '
    '"suggestions": [3 to 4 items {"title": str (max 50 chars), "detail": str (1-2 sentences, '
    'specific, with numbers from the data), "tag": "save"|"watch"|"win"|"tip", '
    '"amount": number or null (estimated saving in INR)}]}. '
    "\"saved\" is money already moved into savings goals in this period: never suggest saving it again, "
    "and count it against free budget. "
    "\"period\" may be daily, monthly, yearly or custom (a date range the user picked; \"label\" names it). "
    "No markdown, no extra keys, never invent numbers that cannot be derived from the data."
)


def money(value, decimals=2):
    value = float(value or 0)
    sign = '-' if value < 0 else ''
    whole, _, frac = f"{abs(value):.{decimals}f}".partition('.')
    if len(whole) > 3:
        head, tail, parts = whole[:-3], whole[-3:], []
        while len(head) > 2:
            parts.insert(0, head[-2:])
            head = head[:-2]
        if head:
            parts.insert(0, head)
        whole = ','.join(parts + [tail])
    return f"{sign}{CURRENCY}{whole}" + (f".{frac}" if decimals else '')


def ai_enabled():
    return bool(os.getenv('GROQ_API_KEY'))


def pct(cur, prev):
    return round((cur - prev) / prev * 100) if prev else None


def range_label(a, b):
    if a == b:
        return a.strftime('%d %b %Y')
    if a.year == b.year:
        return f"{a.strftime('%d %b')} – {b.strftime('%d %b %Y')}"
    return f"{a.strftime('%d %b %Y')} – {b.strftime('%d %b %Y')}"


def period_window(period, today, custom=None):
    if period == 'custom':
        start, last = custom
        n = (last - start).days + 1
        end = last + timedelta(days=1)
        pstart, pend = start - timedelta(days=n), start
        label, key = range_label(start, last), 'custom'
        prev_label = 'the previous day' if n == 1 else f'the previous {n} days'
        elapsed, total = min(max((min(last, today) - start).days + 1, 1), n), n
    elif period == 'daily':
        start, end = today, today + timedelta(days=1)
        pstart, pend = today - timedelta(days=1), today
        label, key, prev_label = today.strftime('%d %b %Y'), today.isoformat(), 'yesterday'
        elapsed = total = 1
    elif period == 'monthly':
        start = today.replace(day=1)
        end = (start + timedelta(days=32)).replace(day=1)
        pstart, pend = (start - timedelta(days=1)).replace(day=1), start
        label, key = today.strftime('%B %Y'), today.strftime('%Y-%m')
        prev_label = 'the same days last month'
        elapsed, total = today.day, calendar.monthrange(today.year, today.month)[1]
    else:
        start, end = today.replace(month=1, day=1), today.replace(year=today.year + 1, month=1, day=1)
        pstart, pend = start.replace(year=start.year - 1), start
        label, key = str(today.year), str(today.year)
        prev_label = 'the same period last year'
        elapsed, total = (today - start).days + 1, (end - start).days
    pend = min(pend, pstart + timedelta(days=elapsed))
    return dict(start=start, end=end, pstart=pstart, pend=pend, label=label, key=key,
                prev_label=prev_label, elapsed=elapsed, total=total)


def build_context(user, txns, goals, period, today, deposits=(), custom=None):
    w = period_window(period, today, custom)
    expenses = [t for t in txns if t.kind == 'expense']
    rows = [t for t in expenses if w['start'] <= t.date < w['end']]
    spent = round(sum(t.amount for t in rows), 2)
    income = round(sum(t.amount for t in txns
                       if t.kind == 'income' and w['start'] <= t.date < w['end']), 2)
    prev_rows = [t for t in expenses if w['pstart'] <= t.date < w['pend']]
    prev_spent = round(sum(t.amount for t in prev_rows), 2)
    saved = round(sum(d.amount for d in deposits if w['start'] <= d.date < w['end']), 2)

    cats, counts, pcats = {}, {}, {}
    for t in rows:
        cats[t.category] = cats.get(t.category, 0) + t.amount
        counts[t.category] = counts.get(t.category, 0) + 1
    for t in prev_rows:
        pcats[t.category] = pcats.get(t.category, 0) + t.amount
    categories = [{
        'name': n, 'amount': round(a, 2), 'count': counts[n],
        'share': round(a / spent * 100) if spent else 0,
        'prev': round(pcats.get(n, 0), 2), 'change': pct(a, pcats.get(n, 0)),
    } for n, a in sorted(cats.items(), key=lambda x: -x[1])]

    big = max(rows, key=lambda t: t.amount) if rows else None
    dim = calendar.monthrange(today.year, today.month)[1]
    mb = float(user.monthly_budget or 0)
    if period == 'custom':
        budget = mb * 12 / 365 * w['total']
    else:
        budget = mb / dim if period == 'daily' else mb * (12 if period == 'yearly' else 1)
    avg_daily = spent / w['elapsed']
    projected = round(avg_daily * w['total'], 2) if period != 'daily' else spent
    open_goals = [g for g in goals if g.saved < g.target]
    goal = max(open_goals, key=lambda g: g.saved / g.target) if open_goals else None

    return {
        'period': period, 'period_key': w['key'], 'label': w['label'], 'prev_label': w['prev_label'],
        'currency': CURRENCY, 'spent': spent, 'income': income, 'count': len(rows), 'saved': saved,
        'prev_spent': prev_spent, 'change_pct': pct(spent, prev_spent),
        'avg_daily': round(avg_daily, 2), 'projected': projected,
        'budget': round(budget, 2), 'monthly_budget': mb,
        'used_pct': round(spent / budget * 100) if budget else None,
        'days_elapsed': w['elapsed'], 'days_total': w['total'], 'categories': categories,
        'biggest': {'title': big.title, 'amount': round(big.amount, 2), 'category': big.category,
                    'date': big.date.isoformat()} if big else None,
        'goal': {'name': goal.name, 'left': round(goal.target - goal.saved, 2)} if goal else None,
    }


def fingerprint(ctx):
    return hashlib.sha1(json.dumps(ctx, sort_keys=True, default=str).encode()).hexdigest()


def _s(title, detail, tag, amount=None):
    return {'title': title, 'detail': detail, 'tag': tag,
            'amount': round(amount) if amount else None}


def local_insight(ctx):
    p, cur = ctx['period'], money
    when, prev = WHEN[p], ctx['prev_label']
    spent, budget, proj = ctx['spent'], ctx['budget'], ctx['projected']
    ch, cats, n = ctx['change_pct'], ctx['categories'], ctx['count']

    if n == 0:
        return {'headline': f'No spending logged {when}', 'score': 100,
                'summary': f"Nothing is recorded for {ctx['label']} yet. Add expenses as they happen "
                           "and your report will show patterns and ways to save.",
                'suggestions': [_s('Log it while it is fresh',
                                   'Adding each expense within a minute keeps reports accurate. '
                                   'Press N anywhere in the app to add one.', 'tip')]}

    if not budget:
        headline = f'You spent {cur(spent, 0)} {when}'
    elif p == 'daily':
        headline = (f"{cur(spent, 0)} spent, above today's {cur(budget, 0)} pace" if spent > budget
                    else f"{cur(spent, 0)} spent, within today's {cur(budget, 0)} pace")
    elif spent > budget:
        headline = f'Budget exceeded by {cur(spent - budget, 0)} {when}'
    elif proj > budget:
        headline = f'On pace to overspend by {cur(proj - budget, 0)}'
    else:
        headline = f'On track, {cur(max(budget - spent - ctx["saved"], 0), 0)} of budget still free'

    first = f"You spent {cur(spent, 0)} across {n} purchase{'s' if n != 1 else ''} {when}"
    if ch is not None:
        first += f", {abs(ch)}% {'more' if ch > 0 else 'less'} than {prev}"
    parts = [first + '.']
    if len(cats) > 1 or n > 1:
        parts.append(f"{cats[0]['name']} led at {cats[0]['share']}% of the total.")
    if p != 'daily' and budget and proj > spent + 1:
        parts.append(f'At this pace you will finish near {cur(proj, 0)} against a {cur(budget, 0)} budget.')
    rate = (ctx['income'] - spent) / ctx['income'] if ctx['income'] else None
    if rate is not None and p != 'daily':
        parts.append(f'You kept {max(round(rate * 100), 0)}% of your income.')

    sug, used = [], set()
    left_days = ctx['days_total'] - ctx['days_elapsed']
    if budget and max(proj, spent) > budget:
        over = max(proj, spent) - budget
        if p == 'daily':
            d = f"Today ran {cur(over, 0)} above your daily pace. Keep tomorrow lighter to balance it."
        elif left_days > 0 and spent <= budget:
            d = (f"Spending about {cur(over / left_days, 0)} less per day for the remaining "
                 f"{left_days} days keeps you inside the budget.")
        else:
            d = f"You are {cur(over, 0)} past plan. Pause non-essential purchases until the next cycle."
        sug.append(_s('Close the budget gap', d, 'save', over))

    top = next((c for c in cats if c['name'] in DISCRETIONARY and c['share'] >= 25), None)
    cut = 0.15
    if not top and cats[0]['share'] >= 40:
        top, cut = cats[0], 0.10
    if top:
        used.add(top['name'])
        save = top['amount'] * cut
        sug.append(_s(f"Trim {top['name']} by {round(cut * 100)}%",
                      f"{top['name']} is {top['share']}% of spending. {TIPS.get(top['name'], '')} "
                      f"That would free about {cur(save, 0)}.", 'save', save))

    floor = max(200, 0.02 * ctx['monthly_budget'])
    rising = [c for c in cats if c['prev'] and c['change'] is not None
              and c['change'] >= 30 and c['amount'] - c['prev'] >= floor]
    if rising:
        c = max(rising, key=lambda c: c['amount'] - c['prev'])
        sug.append(_s(f"{c['name']} is up {c['change']}%",
                      f"It rose from {cur(c['prev'], 0)} to {cur(c['amount'], 0)} versus {prev}. "
                      "Check whether it was a one-off or a new habit.", 'watch', c['amount'] - c['prev']))

    min_n = {'daily': 3, 'monthly': 6, 'yearly': 30}.get(p) or max(3, min(30, round(ctx['days_total'] / 5)))
    limit = max(150, 0.02 * ctx['monthly_budget']) if ctx['monthly_budget'] else 300
    small = [c for c in cats if c['name'] in DISCRETIONARY | {'Other'} and c['name'] not in used
             and c['count'] >= min_n and c['amount'] / c['count'] <= limit]
    if small:
        c = max(small, key=lambda c: c['amount'])
        sug.append(_s(f"Small {c['name']} buys add up",
                      f"{c['count']} purchases averaging {cur(c['amount'] / c['count'], 0)} came to "
                      f"{cur(c['amount'], 0)}. A weekly cap or buying in bulk could trim 10-20%.",
                      'save', c['amount'] * 0.1))

    b = ctx['biggest']
    if b and n >= 3 and b['amount'] >= 0.3 * spent:
        sug.append(_s('One purchase drives the total',
                      f"{b['title']} was {round(b['amount'] / spent * 100)}% of spending. "
                      "For big buys, a 24-hour wait helps avoid regret.", 'watch'))

    if rate is not None and rate < 0.2 and p != 'daily':
        need = ctx['income'] * 0.2 - (ctx['income'] - spent)
        sug.append(_s('Lift your savings rate',
                      f"You kept {max(round(rate * 100), 0)}% of income {when}. Setting aside "
                      f"{cur(need, 0)} more reaches a healthy 20%.", 'save', need))

    if budget and spent <= budget * 0.85 and (ch is None or ch <= 0):
        spare = max(budget - max(proj, spent), 0)
        saved = ctx['saved']
        free = max(spare - saved, 0)
        if spare > 0:
            g = ctx['goal']
            if saved and free < max(spare * 0.1, 1):
                sug.append(_s('Spare budget already put to work',
                              f"You moved {cur(saved, 0)} into your goals {when}, which uses up the room you had "
                              "to spare. Keep the habit going.", 'win'))
            else:
                d = (f"Move {cur(free * 0.5, 0)} of the remaining spare budget into {g['name']}." if g
                     else 'Move part of the unused budget into savings before it gets spent.')
                if saved:
                    d = f"You have already moved {cur(saved, 0)} into goals {when}. " + d
                sug.append(_s('You are ahead of plan', d, 'win', free * 0.5))

    order = {'save': 0, 'watch': 1, 'win': 2, 'tip': 3}
    sug.sort(key=lambda s: (order[s['tag']], -(s['amount'] or 0)))
    sug = sug[:4] or [_s('Keep going', 'Your spending looks balanced. Keep logging to unlock sharper tips.', 'tip')]

    score = 80
    if budget and ctx['used_pct'] is not None:
        score += 10 if ctx['used_pct'] <= 70 else 0
        score -= min(40, max(0, ctx['used_pct'] - 100) * 0.8)
    if rate is not None and p != 'daily':
        score += min(10, rate * 30) if rate >= 0.2 else -min(20, (0.2 - rate) * 100)
    if ch is not None and ch > 25:
        score -= 10
    return {'headline': headline, 'summary': ' '.join(parts), 'suggestions': sug,
            'score': int(max(0, min(100, round(score))))}


def groq_insight(ctx):
    keys = ('period', 'label', 'currency', 'spent', 'income', 'prev_spent', 'prev_label', 'change_pct',
            'count', 'avg_daily', 'projected', 'budget', 'used_pct', 'days_elapsed', 'days_total',
            'biggest', 'goal', 'saved')
    data = {k: ctx[k] for k in keys}
    data['categories'] = ctx['categories'][:6]
    body = json.dumps({
        'model': os.getenv('GROQ_MODEL', 'openai/gpt-oss-20b'),
        'temperature': 0.3,
        'max_tokens': 1500,          
        'reasoning_effort': 'low',   
        'response_format': {'type': 'json_object'},
        'messages': [
            {'role': 'system', 'content': SYSTEM},
            {'role': 'user', 'content': json.dumps(data, ensure_ascii=False)},
        ],
    }).encode()
    req = urllib.request.Request(GROQ_URL, body, {
        'Authorization': 'Bearer ' + os.getenv('GROQ_API_KEY', ''),
        'Content-Type': 'application/json',
        'User-Agent': 'finsight/1.0',   
    })
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            resp = json.load(r)
        text = resp['choices'][0]['message']['content']
        obj = json.loads(text[text.find('{'):text.rfind('}') + 1])
        sugs = []
        for s in obj['suggestions'][:4]:
            try:
                amount = round(float(s['amount'])) if s.get('amount') else None
            except (TypeError, ValueError):
                amount = None
            tag = s.get('tag') if s.get('tag') in ('save', 'watch', 'win', 'tip') else 'tip'
            sugs.append({'title': str(s['title'])[:60], 'detail': str(s['detail'])[:300],
                         'tag': tag, 'amount': amount})
        if not sugs:
            return None
        return {'headline': str(obj['headline'])[:100], 'summary': str(obj['summary'])[:500],
                'suggestions': sugs}
    except Exception:
        return None


def generate(ctx):
    out, source = local_insight(ctx), 'local'
    if ai_enabled() and ctx['count'] > 0:
        better = groq_insight(ctx)
        if better:
            out.update(better)
            source = 'groq'
    top = ctx['categories'][0] if ctx['categories'] else None
    out.update({
        'source': source, 'period': ctx['period'], 'label': ctx['label'],
        'stats': {
            'spent': ctx['spent'], 'income': ctx['income'], 'count': ctx['count'],
            'change_pct': ctx['change_pct'], 'prev_label': ctx['prev_label'],
            'top_category': top['name'] if top else None, 'top_share': top['share'] if top else 0,
            'avg_daily': ctx['avg_daily'], 'projected': ctx['projected'],
            'budget': ctx['budget'], 'used_pct': ctx['used_pct'], 'saved': ctx['saved'],
        }})
    return out
