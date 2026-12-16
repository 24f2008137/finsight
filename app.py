import os

from flask import Flask

from application.database import db

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass


def create_app():
    app = Flask(__name__, template_folder='templates', static_folder='static')
    url = os.getenv('DATABASE_URL', '').replace('mysql://', 'mysql+pymysql://', 1)
    app.config.update(
        SECRET_KEY=os.getenv('SECRET_KEY'),
        SQLALCHEMY_DATABASE_URI=url,
        SQLALCHEMY_ENGINE_OPTIONS={'pool_pre_ping': True},
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE='Lax',
    )
    db.init_app(app)

    with app.app_context():
        from application import controller
        db.create_all()
    return app


app = create_app()

if __name__ == '__main__':
    app.run(debug=True)