// Firestore data layer. Collections:
//   products   one document per product record (customer + product + supplier + prices + diff + pct)
//   customers  one document per unique customer  (id = lower-cased name, so no duplicates)
//   suppliers  one document per unique supplier  (id = lower-cased name, so no duplicates)
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getFirestore, collection, doc, getDoc, getDocs, deleteDoc, query, where,
         limit, writeBatch } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

export const configured = !Object.values(firebaseConfig).some(v => !v || String(v).includes("PASTE_"));
const db = configured ? getFirestore(initializeApp(firebaseConfig)) : null;

export const cleanName = s => (s || "").trim().replace(/\s+/g, " ");
const idOf = name => "k_" + encodeURIComponent(cleanName(name).toLowerCase());
const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;

// Diff = CUSTPRICE - SPRICE ; % = Diff / SPRICE x 100 (null when SPRICE is 0)
export function calc(p, s) {
  if (p == null || s == null) return { diff: null, pct: null };
  const diff = r2(p - s);
  return { diff, pct: s === 0 ? null : r2(diff * 100 / s) };
}
export const keyFor = idOf;  // customer/supplier document id for a name

const need = () => { if (!db) throw new Error("Firebase is not configured."); };

export async function listProducts() {
  need();
  const snap = await getDocs(collection(db, "products"));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

export async function getProduct(id) {
  need();
  const s = await getDoc(doc(db, "products", id));
  return s.exists() ? { id: s.id, ...s.data() } : null;
}

export async function listNames(kind) {
  need();
  const s = await getDocs(collection(db, kind));
  return s.docs.map(d => d.data().name).sort((a, b) => a.localeCompare(b));
}

// Reuse the existing customer/supplier (case-insensitive) or flag it as new.
async function canonical(kind, name) {
  const id = idOf(name), s = await getDoc(doc(db, kind, id));
  return { id, name: s.exists() ? s.data().name : cleanName(name), isNew: !s.exists() };
}

// Remove a customer/supplier document once no product references it any more.
async function prune(kind, field, id) {
  const q = query(collection(db, "products"), where(field, "==", id), limit(1));
  if ((await getDocs(q)).empty) await deleteDoc(doc(db, kind, id));
}

// Add (id = null) or update one product record. Never touches other records.
export async function saveProduct(d, id = null) {
  need();
  const [c, s] = await Promise.all([canonical("customers", d.cust), canonical("suppliers", d.supp)]);
  const old = id ? await getProduct(id) : null;
  if (id && !old) throw new Error("That record no longer exists.");
  const ref = id ? doc(db, "products", id) : doc(collection(db, "products"));
  const rec = {
    customerId: c.id, customerName: c.name, productName: cleanName(d.prod), pprice: d.pprice,
    supplierId: s.id, supplierName: s.name, sprice: d.sprice, ...calc(d.pprice, d.sprice),
    note: (d.note || "").trim(),
    updatedAt: Date.now(),
  };
  const batch = writeBatch(db);
  if (c.isNew) batch.set(doc(db, "customers", c.id), { name: c.name });
  if (s.isNew) batch.set(doc(db, "suppliers", s.id), { name: s.name });
  if (old) batch.update(ref, rec); else batch.set(ref, { ...rec, createdAt: Date.now() });
  await batch.commit();
  if (old && old.customerId !== c.id) await prune("customers", "customerId", old.customerId);
  if (old && old.supplierId !== s.id) await prune("suppliers", "supplierId", old.supplierId);
  return ref.id;
}

export async function deleteProduct(id) {
  const old = await getProduct(id);
  if (!old) return;
  await deleteDoc(doc(db, "products", id));
  await prune("customers", "customerId", old.customerId);
  await prune("suppliers", "supplierId", old.supplierId);
}

// Save ONE customer with MANY products in a single atomic batch.
// The customer document is created only if it does not exist yet; each product
// becomes its own new document linked by customerId, so nothing is overwritten.
export async function saveProducts(custName, items) {
  need();
  const c = await canonical("customers", custName);
  const sup = new Map();                       // each distinct supplier looked up once
  for (const it of items) {
    const id = idOf(it.supp);
    if (!sup.has(id)) sup.set(id, await canonical("suppliers", it.supp));
  }
  const now = Date.now(), batch = writeBatch(db);
  if (c.isNew) batch.set(doc(db, "customers", c.id), { name: c.name, createdAt: now });
  sup.forEach(s => { if (s.isNew) batch.set(doc(db, "suppliers", s.id), { name: s.name }); });
  items.forEach((it, i) => {
    const s = sup.get(idOf(it.supp));
    batch.set(doc(collection(db, "products")), {
      customerId: c.id, customerName: c.name, productName: cleanName(it.prod), pprice: it.pprice,
      supplierId: s.id, supplierName: s.name, sprice: it.sprice, ...calc(it.pprice, it.sprice),
      note: (it.note || "").trim(),
      createdAt: now + i, updatedAt: now,
    });
  });
  await batch.commit();
  return { customerId: c.id, customerName: c.name, count: items.length };
}
// ---- Product with Multiple Suppliers and Prices ----

export async function saveProductQuotes(productName, items) {
  need();

  const product = cleanName(productName);

  if (!product) {
    throw new Error("Product name is required.");
  }

  if (!items.length) {
    throw new Error("Add at least one supplier.");
  }

  const batch = writeBatch(db);
  const now = Date.now();

  items.forEach((item, index) => {
    const supplier = cleanName(item.supplier);
    const price = Number(item.price);

    if (!supplier) {
      throw new Error(`Supplier ${index + 1} name is required.`);
    }

    if (!Number.isFinite(price) || price < 0) {
      throw new Error(`Enter a valid price for ${supplier}.`);
    }

    const ref = doc(collection(db, "product_quotes"));

    batch.set(ref, {
      productName: product,
      supplierName: supplier,
      price: Math.round(price * 100) / 100,
      note: String(item.note || "").trim().slice(0, 500),
      createdAt: now + index
    });
  });

  await batch.commit();
}

export async function listProductQuotes() {
  need();

  const snap = await getDocs(collection(db, "product_quotes"));

  return snap.docs.map(d => ({
    id: d.id,
    ...d.data()
  }));
}

export async function deleteProductQuote(id) {
  need();

  await deleteDoc(doc(db, "product_quotes", id));
}