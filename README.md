# FinSight

A personal finance tracker built with Flask. Track income and expenses, set a monthly budget,
save towards goals and get spending insights for any date range.

## Setup

```bash
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env            # then fill in your values
python app.py
```

Create the MySQL database named in `DATABASE_URL` first, then open http://127.0.0.1:5000.
`GROQ_API_KEY` is optional. Without it, the built-in analysis is used.

## Structure

```
app.py          app setup
application/    models, routes, insights
templates/      pages
static/         styles, scripts, images
```
