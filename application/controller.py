import calendar
import json
import secrets
from datetime import date, datetime, timedelta
from functools import wraps

from flask import abort, flash, g, jsonify, redirect, render_template, request, session
from flask import current_app as app
from werkzeug.security import check_password_hash, generate_password_hash

from application import insights as ai
from application.database import db
from application.model import GoalDeposits, Goals, Insights, Transactions, Users

EXPENSE_CATEGORIES = [('Food', '🍔'), ('Travel', '🚕'), ('Shopping', '🛍️'), ('Bills', '💡'),
                      ('Health', '💊'), ('Education', '🎓'), ('Entertainment', '🎬'), ('Other', '✨')]
INCOME_CATEGORIES = [('Salary', '💼'), ('Freelance', '💻'), ('Business', '🏪'),
                     ('Investments', '📈'), ('Other', '✨')]
PAYMENT_METHODS = ['UPI', 'Card', 'Cash', 'Net Banking', 'Other']
EMOJI = {**dict(INCOME_CATEGORIES), **dict(EXPENSE_CATEGORIES)}


app.add_template_filter(ai.money, 'money')


@app.template_filter('friendly')
def friendly(d):
    diff = (date.today() - d).days
    if diff == 0:
        return 'Today'
    if diff == 1:
        return 'Yesterday'
    return d.strftime('%d %b' if d.year == date.today().year else '%d %b %Y')


def csrf_token():
    if '_csrf' not in session:
        session['_csrf'] = secrets.token_hex(16)
    return session['_csrf']


app.add_template_global(csrf_token, 'csrf_token')


@app.before_request
def protect_forms():
    if request.method == 'POST':
        sent = request.form.get('csrf_token', '')
        if not sent or not secrets.compare_digest(sent, session.get('_csrf', '')):
            abort(400, 'Your session expired. Go back, refresh the page and try again.')


def login_required(func):
    @wraps(func)
    def wrapper(*args, **kwargs):
        user = db.session.get(Users, session['user_id']) if 'user_id' in session else None
        if user is None:
            session.pop('user_id', None)
            flash('Please sign in to continue.', 'err')
            return redirect('/login')
        g.user = user
        return func(*args, **kwargs)
    return wrapper


def user_transactions(user_id):
    return db.session.execute(
        db.select(Transactions).filter_by(user_id=user_id)
        .order_by(Transactions.date.desc(), Transactions.id.desc())).scalars().all()


def user_goals(user_id):
    return db.session.execute(
        db.select(Goals).filter_by(user_id=user_id).order_by(Goals.created_at)).scalars().all()


def user_deposits(user_id):
    return db.session.execute(db.select(GoalDeposits).filter_by(user_id=user_id)).scalars().all()


def positive_float(value, maximum=1e9):
    number = round(float(value), 2)
    if not 0 < number <= maximum:
        raise ValueError
    return number


def parse_transaction(form):
    kind = form.get('kind')
    if kind not in ('expense', 'income'):
        return None, 'Choose expense or income.'
    try:
        amount = positive_float(form.get('amount', ''))
        when = datetime.strptime(form.get('date', ''), '%Y-%m-%d').date()
    except ValueError:
        return None, 'Enter a valid amount and date.'
    valid = [c for c, _ in (EXPENSE_CATEGORIES if kind == 'expense' else INCOME_CATEGORIES)]
    category = form.get('category')
    if category not in valid:
        return None, 'Pick a category.'
    method = form.get('payment_method')
    return {
        'kind': kind, 'amount': amount, 'date': when, 'category': category,
        'title': (form.get('title') or '').strip()[:80] or category,
        'note': (form.get('note') or '').strip()[:200] or None,
        'payment_method': method if kind == 'expense' and method in PAYMENT_METHODS else None,
    }, None


@app.route('/')
def home():
    return render_template('home.html')


@app.route('/register', methods=['GET', 'POST'])
def register():
    if session.get('user_id'):
        return redirect('/dashboard')
    if request.method == 'POST':
        name = (request.form.get('name') or '').strip()[:80]
        email = (request.form.get('email') or '').strip().lower()
        password = request.form.get('password') or ''
        try:
            budget = positive_float(request.form.get('monthly_budget', ''))
        except ValueError:
            flash('Enter a monthly budget greater than zero.', 'err')
            return redirect('/register')
        if not name or '@' not in email:
            flash('Enter your name and a valid email.', 'err')
            return redirect('/register')
        if len(password) < 6:
            flash('Use a password with at least 6 characters.', 'err')
            return redirect('/register')
        if db.session.execute(db.select(Users).filter_by(email=email)).scalars().first():
            flash('That email is already registered. Try signing in.', 'err')
            return redirect('/register')
        user = Users(name=name, email=email, monthly_budget=budget,
                     password=generate_password_hash(password))
        db.session.add(user)
        db.session.commit()
        session.clear()
        session['user_id'] = user.id
        flash(f'Welcome, {name.split()[0]}! Add your first transaction to get started.', 'ok')
        return redirect('/dashboard')
    return render_template('register.html')


@app.route('/login', methods=['GET', 'POST'])
def login():
    if session.get('user_id'):
        return redirect('/dashboard')
    if request.method == 'POST':
        email = (request.form.get('email') or '').strip().lower()
        user = db.session.execute(db.select(Users).filter_by(email=email)).scalars().first()
        if user and check_password_hash(user.password, request.form.get('password') or ''):
            session.clear()
            session['user_id'] = user.id
            return redirect('/dashboard')
        flash('Incorrect email or password.', 'err')
    return render_template('login.html')


@app.route('/logout', methods=['POST'])
def logout():
    session.clear()
    return redirect('/login')


def pct(cur, prev):
    return round((cur - prev) / prev * 100, 1) if prev else None


@app.route('/dashboard')
@login_required
def dashboard():
    user, today = g.user, date.today()
    txns = user_transactions(user.id)
    goals = user_goals(user.id)
    deposits = user_deposits(user.id)

    m_start = today.replace(day=1)
    m_end = (m_start + timedelta(days=32)).replace(day=1)
    p_start = (m_start - timedelta(days=1)).replace(day=1)
    days_in = calendar.monthrange(today.year, today.month)[1]

    def total(kind, start=date.min, end=date.max):
        return round(sum(t.amount for t in txns if t.kind == kind and start <= t.date < end), 2)

    income_m, spent_m = total('income', m_start, m_end), total('expense', m_start, m_end)
    income_p, spent_p = total('income', p_start, m_start), total('expense', p_start, m_start)
    set_aside = round(sum(d.amount for d in deposits), 2)
    set_aside_m = round(sum(d.amount for d in deposits if m_start <= d.date < m_end), 2)
    balance = total('income') - total('expense') - set_aside
    budget = user.monthly_budget
    left = budget - spent_m - set_aside_m
    days_left = days_in - today.day + 1

    months_exp, months_inc = [0] * 12, [0] * 12
    day_exp, day_inc = [0] * days_in, [0] * days_in
    cats = {}
    for t in txns:
        if t.date.year == today.year:
            (months_exp if t.kind == 'expense' else months_inc)[t.date.month - 1] += t.amount
        if m_start <= t.date < m_end:
            (day_exp if t.kind == 'expense' else day_inc)[t.date.day - 1] += t.amount
            if t.kind == 'expense':
                cats[t.category] = cats.get(t.category, 0) + t.amount
    r = lambda xs: [round(x, 2) for x in xs]
    categories = [{'name': n, 'emoji': EMOJI.get(n, '✨'), 'amount': round(a, 2),
                   'share': round(a / spent_m * 100)} for n, a in sorted(cats.items(), key=lambda x: -x[1])]

    month_exp = [t for t in txns if t.kind == 'expense' and m_start <= t.date < m_end]
    biggest = max(month_exp, key=lambda t: t.amount) if month_exp else None
    avg_daily = spent_m / today.day
    projected = avg_daily * days_in

    hour = datetime.now().hour
    boot = {
        'chart': {'months': [calendar.month_abbr[i] for i in range(1, 13)], 'monthExp': r(months_exp),
                  'monthInc': r(months_inc), 'days': list(range(1, days_in + 1)),
                  'dayExp': r(day_exp), 'dayInc': r(day_inc), 'cats': categories},
        'cats': {'expense': EXPENSE_CATEGORIES, 'income': INCOME_CATEGORIES},
        'today': today.isoformat(),
        'budget': user.monthly_budget,
        'tx': [[t.date.isoformat(), t.kind, t.category, t.amount, t.title] for t in txns],
        'aiEnabled': ai.ai_enabled(),
    }
    return render_template(
        'dashboard.html', user=user, today=today, boot=boot, emoji=EMOJI,
        txns=txns[:400], goals=goals, categories=categories,
        expense_cats=EXPENSE_CATEGORIES, income_cats=INCOME_CATEGORIES, methods=PAYMENT_METHODS,
        greeting='Good morning' if hour < 12 else 'Good afternoon' if hour < 17 else 'Good evening',
        balance=balance, income_m=income_m, spent_m=spent_m, net_m=income_m - spent_m,
        d_income=pct(income_m, income_p), d_spent=pct(spent_m, spent_p),
        budget=budget, left=left, used_pct=min(100, round((spent_m + set_aside_m) / budget * 100)) if budget else 0,
        set_aside=set_aside, set_aside_m=set_aside_m,
        biggest=biggest, avg_daily=avg_daily, projected=projected, tx_count=len(month_exp),
        over=left < 0, days_left=days_left, safe_daily=left / days_left if left > 0 else 0)


@app.route('/transaction/add', methods=['POST'])
@login_required
def add_transaction():
    data, error = parse_transaction(request.form)
    if error:
        flash(error, 'err')
    else:
        db.session.add(Transactions(user_id=g.user.id, **data))
        db.session.commit()
        flash(f"{'Expense' if data['kind'] == 'expense' else 'Income'} saved.", 'ok')
    return redirect('/dashboard')


def owned_transaction(txn_id):
    return db.first_or_404(db.select(Transactions).filter_by(id=txn_id, user_id=g.user.id))


@app.route('/transaction/<int:txn_id>/edit', methods=['POST'])
@login_required
def edit_transaction(txn_id):
    txn = owned_transaction(txn_id)
    data, error = parse_transaction(request.form)
    if error:
        flash(error, 'err')
    else:
        for key, value in data.items():
            setattr(txn, key, value)
        db.session.commit()
        flash('Changes saved.', 'ok')
    return redirect('/dashboard#transactions')


@app.route('/transaction/<int:txn_id>/delete', methods=['POST'])
@login_required
def delete_transaction(txn_id):
    db.session.delete(owned_transaction(txn_id))
    db.session.commit()
    flash('Transaction deleted.', 'ok')
    return redirect('/dashboard#transactions')


@app.route('/settings/budget', methods=['POST'])
@login_required
def update_budget():
    try:
        g.user.monthly_budget = positive_float(request.form.get('monthly_budget', ''))
        db.session.commit()
        flash('Monthly budget updated.', 'ok')
    except ValueError:
        flash('Enter a budget greater than zero.', 'err')
    return redirect('/dashboard')


@app.route('/goal/add', methods=['POST'])
@login_required
def add_goal():
    name = (request.form.get('name') or '').strip()[:60]
    try:
        target = positive_float(request.form.get('target', ''))
        saved = float(request.form.get('saved') or 0)
        deadline = request.form.get('deadline')
        deadline = datetime.strptime(deadline, '%Y-%m-%d').date() if deadline else None
        if not name or saved < 0:
            raise ValueError
    except ValueError:
        flash('Give the goal a name and a target amount.', 'err')
        return redirect('/dashboard')
    db.session.add(Goals(user_id=g.user.id, name=name, target=target,
                         saved=min(saved, target), deadline=deadline))
    db.session.commit()
    flash('Goal created.', 'ok')
    return redirect('/dashboard')


def owned_goal(goal_id):
    return db.first_or_404(db.select(Goals).filter_by(id=goal_id, user_id=g.user.id))


@app.route('/goal/<int:goal_id>/contribute', methods=['POST'])
@login_required
def contribute_goal(goal_id):
    goal = owned_goal(goal_id)
    try:
        before = goal.saved
        goal.saved = min(goal.target, goal.saved + positive_float(request.form.get('amount', '')))
        added = round(goal.saved - before, 2)
        if added > 0:
            db.session.add(GoalDeposits(user_id=g.user.id, goal_id=goal.id, amount=added, date=date.today()))
        db.session.commit()
        flash('Goal reached! 🎉' if goal.saved >= goal.target else 'Savings added to your goal.', 'ok')
    except ValueError:
        flash('Enter an amount greater than zero.', 'err')
    return redirect('/dashboard')


@app.route('/goal/<int:goal_id>/delete', methods=['POST'])
@login_required
def delete_goal(goal_id):
    db.session.delete(owned_goal(goal_id))
    db.session.commit()
    flash('Goal removed.', 'ok')
    return redirect('/dashboard')


def _iso_date(value):
    return datetime.strptime(value, '%Y-%m-%d').date() if value else None


@app.route('/api/insights/<period>')
@login_required
def api_insights(period):
    if period not in ('daily', 'monthly', 'yearly', 'custom'):
        abort(404)
    user = g.user
    txns = user_transactions(user.id)
    custom = None
    if period == 'custom':
        try:
            first, last = _iso_date(request.args.get('from')), _iso_date(request.args.get('to'))
        except ValueError:
            abort(400, 'Dates must look like 2026-12-31.')
        first = first or (txns[-1].date if txns else date.today())
        last = last or date.today()
        if first > last:
            first, last = last, first
        if (last - first).days > 3660:
            abort(400, 'Choose a range of 10 years or less.')
        custom = (first, last)
    ctx = ai.build_context(user, txns, user_goals(user.id), period, date.today(),
                           user_deposits(user.id), custom)
    fp = ai.fingerprint(ctx)
    row = db.session.execute(db.select(Insights).filter_by(
        user_id=user.id, period=period, period_key=ctx['period_key'])).scalars().first()
    fresh = (row and row.data_hash == fp and request.args.get('refresh') != '1'
             and (row.source in ('groq',) or not ai.ai_enabled()))
    if fresh:
        return jsonify(json.loads(row.payload))

    payload = ai.generate(ctx)
    if row is None:
        row = Insights(user_id=user.id, period=period, period_key=ctx['period_key'])
        db.session.add(row)
    row.data_hash, row.source, row.payload = fp, payload['source'], json.dumps(payload)
    row.created_at = datetime.utcnow()
    db.session.commit()
    return jsonify(payload)
