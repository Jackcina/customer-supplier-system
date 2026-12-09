"""Customer & Supplier Management System.

Flask only serves the pages. All data lives in Firebase Cloud Firestore and is
read/written by the browser through static/db.js (Firebase JS SDK).
No database or Firebase admin credentials are used on this server.
"""
import os

from flask import Flask, render_template

app = Flask(__name__)
app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 0  # never serve stale JS/CSS


@app.context_processor
def static_version():
    def v(name):  # cache-busting number that changes whenever the file changes
        try:
            return int(os.path.getmtime(os.path.join(app.static_folder, name)))
        except OSError:
            return 0
    return {"v": v}


@app.route("/")
def dashboard():
    return render_template("index.html", active="dashboard", page="dashboard")


@app.route("/add")
def add_record():
    return render_template("add_record.html", active="add", page="form")


@app.route("/edit")  # /edit?id=<product document id>
def edit_record():
    return render_template("add_record.html", active="records", page="form")


@app.route("/records")
def records():
    return render_template("records.html", active="records", page="records", mode="all")


@app.route("/search/customer")
def search_customer():
    return render_template("records.html", active="customer", page="records", mode="customer")


@app.route("/search/supplier")
def search_supplier():
    return render_template("records.html", active="supplier", page="records", mode="supplier")

@app.route("/search")
def search_records():
    return render_template("records.html", active="search", page="records", mode="search")

@app.route("/customers")
def customers():
    return render_template("customers.html", active="customers", page="customers")


@app.route("/customer")  # /customer?id=<customer id>
def customer_detail():
    return render_template("customer.html", active="customers", page="customer")

@app.route("/product-quotes")
def product_quotes():
    return render_template(
        "product_quotes.html",
        active="product_quotes",
        page="product_quotes"
    )
@app.route("/product-quotes/list")
def product_quotes_list():
    return render_template(
        "product_quotes_list.html",
        active="product_quotes",
        page="product_quotes_list"
    )
if __name__ == "__main__":
    app.run(debug=True)
