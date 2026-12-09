# Customer & Supplier Management System (Flask + Firebase Firestore)

Flask serves the pages; all data is stored in **Cloud Firestore** and accessed from the browser with the Firebase JS SDK.
No SQLite and no server-side Firebase credentials are used.

## Setup
1. Create a Firebase project, add a Web app, and create a Firestore database (Build > Firestore Database).
2. Paste the web app config into `static/firebase-config.js`.
3. Choose and publish security rules (`firestore.rules`, Firestore > Rules). Until you do, Firestore denies all access.
4. Run:
```bash
python -m venv venv
venv\Scripts\activate          # Mac/Linux: source venv/bin/activate
pip install -r requirements.txt
python app.py                  # open http://127.0.0.1:5000
```

## Data model
- `products`: one document per product record (customerName, productName, pprice, supplierName, sprice, diff, pct, ids, timestamps)
- `customers` / `suppliers`: one document per unique name (document id = lower-cased name), so repeated names never duplicate

Never put a service-account JSON or admin key in this project.
