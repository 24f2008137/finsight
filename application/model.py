from datetime import datetime

from .database import db


class Users(db.Model):
    __tablename__ = 'users'

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(80), nullable=False)
    email = db.Column(db.String(120), nullable=False, unique=True, index=True)
    password = db.Column(db.String(255), nullable=False)
    monthly_budget = db.Column(db.Float, nullable=False, default=0)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    transactions = db.relationship('Transactions', backref='user', lazy=True,
                                   cascade='all, delete-orphan')
    goals = db.relationship('Goals', backref='user', lazy=True,
                            cascade='all, delete-orphan')
    deposits = db.relationship('GoalDeposits', backref='user', lazy=True,
                               cascade='all, delete-orphan')
    insights = db.relationship('Insights', backref='user', lazy=True,
                               cascade='all, delete-orphan')


class Transactions(db.Model):
    __tablename__ = 'transactions'

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False, index=True)
    kind = db.Column(db.String(10), nullable=False, default='expense')
    title = db.Column(db.String(80), nullable=False)
    amount = db.Column(db.Float, nullable=False)
    category = db.Column(db.String(30), nullable=False)
    date = db.Column(db.Date, nullable=False, index=True)
    payment_method = db.Column(db.String(20))
    note = db.Column(db.String(200))
    created_at = db.Column(db.DateTime, default=datetime.utcnow)


class Goals(db.Model):
    __tablename__ = 'goals'

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False, index=True)
    name = db.Column(db.String(60), nullable=False)
    target = db.Column(db.Float, nullable=False)
    saved = db.Column(db.Float, nullable=False, default=0)
    deadline = db.Column(db.Date)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    deposits = db.relationship('GoalDeposits', backref='goal', lazy=True,
                               cascade='all, delete-orphan')

    @property
    def progress(self):
        return min(100, round(self.saved / self.target * 100)) if self.target else 0


class Insights(db.Model):
    __tablename__ = 'insights'

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False, index=True)
    period = db.Column(db.String(10), nullable=False)
    period_key = db.Column(db.String(10), nullable=False)
    data_hash = db.Column(db.String(40), nullable=False)
    source = db.Column(db.String(10), nullable=False)
    payload = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    __table_args__ = (db.UniqueConstraint('user_id', 'period', 'period_key'),)


class GoalDeposits(db.Model):
    __tablename__ = 'goal_deposits'

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False, index=True)
    goal_id = db.Column(db.Integer, db.ForeignKey('goals.id'), nullable=False, index=True)
    amount = db.Column(db.Float, nullable=False)
    date = db.Column(db.Date, nullable=False, index=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
