import * as DB from "./db.js";

window.__appReady = true;

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = v => (v == null ? "–" : Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const signed = v => (v == null ? "–" : (v < 0 ? "-" : "+") + money(Math.abs(v)));
const pctText = r => (r.pct != null ? signed(r.pct) + "%" : r.sprice === 0 && r.pprice != null ? "N/A" : "–");
const tone = v => (v == null || v === 0 ? "flat" : v > 0 ? "up" : "down");
const params = new URLSearchParams(location.search);
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const byName = (a, b) => a.customerName.localeCompare(b.customerName) || a.productName.localeCompare(b.productName);

// ---- shared UI ----
$("#menuBtn")?.addEventListener("click", () => $("#sidebar").classList.toggle("open"));

function flash(msg, kind = "success") {
  const d = document.createElement("div");
  d.className = "flash " + kind; d.setAttribute("role", "status"); d.textContent = msg;
  $("#flash-area").append(d);
  if (kind === "success") setTimeout(() => d.remove(), 5000);
}

function showError(err) {
  console.error(err);
  const denied = err && err.code === "permission-denied";
  flash(denied ? "Firestore refused the request (permission denied). Check your Firestore security rules."
               : "Something went wrong: " + (err.message || err), "error");
}

const actions = r => `<td class="actions"><a class="btn small" href="/edit?id=${encodeURIComponent(r.id)}">Edit</a>
  <button class="btn small danger" data-del="${esc(r.id)}">Delete</button></td>`;
const wrap = (head, body) => `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
const th = (t, c = "") => `<th class="${c}">${t}</th>`;

// flat table (customer repeated per row): dashboard, all records, searches
function tableHTML(rows) {
  return wrap(th("Customer Name") + th("Product Name") + th("Customer Price", "num") + th("Supplier Name") + th("Supplier Price", "num") +
    th("Diff", "num") + th("%", "num") + th("Note") + th("Actions", "actions"),
    rows.map(r => `<tr><td>${esc(r.customerName)}</td><td>${esc(r.productName)}</td><td class="num">${money(r.pprice)}</td>
    <td>${esc(r.supplierName)}</td><td class="num">${money(r.sprice)}</td>
    <td class="num ${tone(r.diff)}">${signed(r.diff)}</td><td class="num ${tone(r.pct)}">${pctText(r)}</td><td>${esc(r.note || "")}</td>${actions(r)}</tr>`).join(""));
}

// one customer's products, each product next to its own supplier
function detailHTML(rows) {
  return wrap(th("Product Name") + th("Customer Price", "num") + th("Supplier Name") + th("Supplier Price", "num") + th("Diff", "num") +
    th("%", "num") + th("Note") + th("Actions", "actions"),
    rows.map(r => `<tr><td>${esc(r.productName)}</td><td class="num">${money(r.pprice)}</td>
    <td>${esc(r.supplierName)}</td><td class="num">${money(r.sprice)}</td>
    <td class="num ${tone(r.diff)}">${signed(r.diff)}</td><td class="num ${tone(r.pct)}">${pctText(r)}</td><td>${esc(r.note || "")}</td>${actions(r)}</tr>`).join(""));
}

// Delete one product record without confirmation
function wireDelete(getRows, rerender) {
  $("#table-area").addEventListener("click", async e => {
    const btn = e.target.closest("[data-del]");
    if (!btn) return;

    const rec = getRows().find(r => r.id === btn.dataset.del);
    if (!rec) return;

    btn.disabled = true;

    try {
      await DB.deleteProduct(rec.id);
      rerender(getRows().filter(r => r.id !== rec.id));
      flash("Record deleted.");
    } catch (err) {
      btn.disabled = false;
      showError(err);
    }
  });
}

// ---- Dashboard ----
async function dashboardPage() {
  let rows = await DB.listProducts();
  const draw = list => {
    rows = list;
    $("#stat-customers").textContent = new Set(rows.map(r => r.customerId)).size;
    $("#stat-products").textContent = new Set(rows.map(r => r.productName.toLowerCase())).size;
    $("#stat-suppliers").textContent = new Set(rows.map(r => r.supplierId)).size;
    $("#stat-records").textContent = rows.length;
    const recent = [...rows].sort((a, b) => b.createdAt - a.createdAt).slice(0, 5);
    $("#table-area").innerHTML = recent.length ? tableHTML(recent)
      : '<p class="empty">No records yet. <a href="/add">Add your first record</a>.</p>';
  };
  draw(rows);
  wireDelete(() => rows, draw);
}

// ---- All records / Customer search / Supplier search / Universal Search ----
async function recordsPage() {
  const mode = document.body.dataset.mode;
  const rawQuery = (params.get("q") || "").trim();
  const q = rawQuery.toLowerCase();

  const requestedField = params.get("field") || "all";

  const fields = {
    customer: "customerName",
    supplier: "supplierName",
    product: "productName"
  };

  const selectedField = fields[requestedField] ? requestedField : "all";

  const input = $("input[name=q]");
  const dropdown = $("select[name=field]");

  if (input) input.value = rawQuery;
  if (dropdown) dropdown.value = selectedField;

  if (q) $("#clear-btn")?.removeAttribute("hidden");

  let all = await DB.listProducts();

  const draw = list => {
    all = list;

    const rows = all.filter(r => {
      if (!q) return true;

      if (mode === "search") {
        if (selectedField === "all") {
          return [
            r.customerName,
            r.supplierName,
            r.productName
          ].some(value =>
            String(value || "").toLowerCase().includes(q)
          );
        }

        return String(r[fields[selectedField]] || "")
          .toLowerCase().includes(q);
      }

      if (mode === "customer") {
        return String(r.customerName || "").toLowerCase().includes(q);
      }

      if (mode === "supplier") {
        return String(r.supplierName || "").toLowerCase().includes(q);
      }

      return true;
    }).sort(byName);

    $("#count").textContent =
      plural(rows.length, "record") +
      (q ? ` matching "${rawQuery}"` : "");

    $("#table-area").innerHTML = rows.length
      ? tableHTML(rows)
      : '<p class="empty">No matching records found. Try another search.</p>';
  };

  draw(all);
  wireDelete(() => all, draw);
}// ---- Customers list: each customer appears once ----
async function customersPage() {
  const rows = await DB.listProducts(), m = new Map();
  rows.forEach(r => {
    const e = m.get(r.customerId) || { id: r.customerId, name: r.customerName, n: 0, s: new Set() };
    e.n++; e.s.add(r.supplierId); m.set(r.customerId, e);
  });
  const list = [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
  $("#count").textContent = plural(list.length, "customer");
  $("#table-area").innerHTML = list.length
    ? wrap(th("Customer") + th("Products", "num") + th("Suppliers", "num") + th("Actions", "actions"),
        list.map(c => `<tr><td>${esc(c.name)}</td><td class="num">${c.n}</td><td class="num">${c.s.size}</td>
        <td class="actions"><a class="btn small" href="/customer?id=${encodeURIComponent(c.id)}">Open</a>
        <a class="btn small" href="/add?cust=${encodeURIComponent(c.name)}">Add products</a></td></tr>`).join(""))
    : '<p class="empty">No customers yet. <a href="/add">Add a record</a>.</p>';
}

// ---- One customer with all of their products ----
async function customerPage() {
  const id = params.get("id");
  let rows = (await DB.listProducts()).filter(r => r.customerId === id);
  const draw = list => {
    rows = list;
    if (!rows.length) {
      $("#count").textContent = "";
      $("#add-link").hidden = true;
      $("#table-area").innerHTML = '<p class="empty">This customer has no products. <a href="/customers">Back to customers</a>.</p>';
      return;
    }
    rows.sort((a, b) => a.createdAt - b.createdAt);
    $("#cust-name").textContent = rows[0].customerName;
    $("#add-link").href = "/add?cust=" + encodeURIComponent(rows[0].customerName);
    $("#count").textContent = `${plural(rows.length, "product")} from ${plural(new Set(rows.map(r => r.supplierId)).size, "supplier")}`;
    $("#table-area").innerHTML = detailHTML(rows);
  };
  draw(rows);
  wireDelete(() => rows, draw);
}

// ---- Add (one customer, many products) / Edit (one product) ----
const MAX_ROWS = 50;

function parseForm() {
  const errors = [], cust = DB.cleanName($("input[name=cust]").value);
  if (!cust) errors.push("Customer name is required.");
  else if (cust.length > 100) errors.push("Customer name must be 100 characters or fewer.");
  const items = [], seen = new Set();
  document.querySelectorAll(".product-row").forEach((row, i) => {
    const g = n => row.querySelector(`[name=${n}]`).value, tag = `Product ${i + 1}: `;
    const prod = DB.cleanName(g("prod")), supp = DB.cleanName(g("supp"));
    if (!prod) errors.push(tag + "product name is required.");
    else if (prod.length > 100) errors.push(tag + "product name must be 100 characters or fewer.");
    if (!supp) errors.push(tag + "supplier name is required.");
    else if (supp.length > 100) errors.push(tag + "supplier name must be 100 characters or fewer.");
    const price = (n, label) => {
      const raw = g(n).trim().replace(/,/g, "");
      if (raw === "") return null;
      const v = Number(raw);
      if (!Number.isFinite(v) || v < 0 || v > 1e12) { errors.push(tag + `${label} must be a number between 0 and 1,000,000,000,000.`); return NaN; }
      return Math.round(v * 100) / 100;
    };
    const note = g("note").trim();
    if (note.length > 500) errors.push(tag + "note must be 500 characters or fewer.");
    const pprice = price("pprice", "customer price"), sprice = price("sprice", "supplier price");
    if (!Number.isNaN(pprice) && !Number.isNaN(sprice) && (pprice === null) !== (sprice === null))
      errors.push(tag + "enter both prices or leave both blank.");
    if (prod && supp) {
      const k = prod.toLowerCase() + "|" + supp.toLowerCase();
      if (seen.has(k)) errors.push(tag + `${prod} from ${supp} is already listed in this form.`);
      seen.add(k);
    }
    items.push({ prod, supp, pprice, sprice, note });
  });
  return { cust, items, errors };
}

async function formPage() {
  const f = $("form.entry-form"), PR = window.ProductRows, id = params.get("id"), editing = !!id;
  if (!PR) { flash("The product rows script failed to load. Press Ctrl+F5 to reload.", "error"); return; }

  const fillLists = async () => {
    const opts = list => list.map(n => `<option value="${esc(n)}">`).join("");
    $("#custs").innerHTML = opts(await DB.listNames("customers"));
    $("#supps").innerHTML = opts(await DB.listNames("suppliers"));
  };
  fillLists().catch(() => {});

  if (editing) {
    PR.setEditing(true);
    const rec = await DB.getProduct(id);
    if (!rec) { flash("Record not found.", "error"); f.hidden = true; return; }
    f.cust.value = rec.customerName;
    PR.fillFirst({ prod: rec.productName, supp: rec.supplierName, pprice: rec.pprice, sprice: rec.sprice, note: rec.note || "" });
    $("#form-title").textContent = "Edit record"; $("#save-btn").textContent = "Save changes";
    $("#form-hint").textContent = "Editing one product record. Other products are not affected.";
    $("#cancel-btn").hidden = false; document.title = "Edit record · Customer & Supplier Management";
  } else {
    f.cust.value = params.get("cust") || "";
    if (f.cust.value) $("input[name=prod]").focus();
  }

  f.addEventListener("submit", async e => {
    e.preventDefault();
    $("#flash-area").querySelectorAll(".error").forEach(x => x.remove());
    const { cust, items, errors } = parseForm();
    if (errors.length) { errors.forEach(m => flash(m, "error")); scrollTo({ top: 0, behavior: "smooth" }); return; }
    const btn = $("#save-btn"); btn.disabled = true;
    try {
      if (editing) {
        await DB.saveProduct({ cust, ...items[0] }, id);
        location.href = `/customer?id=${encodeURIComponent(DB.keyFor(cust))}&msg=updated`; return;
      }
      const r = await DB.saveProducts(cust, items);
      flash(`Saved ${plural(r.count, "product")} for ${r.customerName}.`);
      f.cust.value = r.customerName; PR.reset();
      fillLists().catch(() => {});
    } catch (err) { showError(err); }
    btn.disabled = false;
  });
}

// ---- Supplier Quotes Page ----

async function productQuotesPage() {
  const form = $("#quotes-form");
  const rows = $("#supplier-rows");
  const addBtn = $("#add-supplier");
  const display = $("#quotes-display");
  const count = $("#quotes-count");

  let quotes = await DB.listProductQuotes();
  const searchBox = $("#quote-search");
  const searchClear = $("#quote-search-clear");

  // Display saved quotes grouped by product (filtered by the search box)
  function renderQuotes() {
    const groups = {};
    const term = (searchBox ? searchBox.value : "").trim().toLowerCase();
    if (searchClear) searchClear.hidden = !term;
    const shown = term
      ? quotes.filter(q =>
          String(q.productName || "").toLowerCase().includes(term) ||
          String(q.supplierName || "").toLowerCase().includes(term) ||
          String(q.note || "").toLowerCase().includes(term))
      : quotes;

    shown.forEach(q => {
      const key = String(q.productName).trim().toLowerCase();

      if (!groups[key]) {
        groups[key] = {
          name: q.productName,
          items: []
        };
      }

      groups[key].items.push(q);
    });

    const products = Object.values(groups);

    count.textContent = term
      ? `${plural(shown.length, "supplier price")} across ${plural(products.length, "product")} matching "${searchBox.value.trim()}"`
      : `${plural(quotes.length, "supplier price")} across ${plural(products.length, "product")}`;

    if (!products.length) {
      display.innerHTML = term
        ? '<p class="empty">No matching supplier prices found. Try another search.</p>'
        : '<p class="empty">No supplier prices saved yet.</p>';
      return;
    }

    display.innerHTML = products
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(product => {
        const lowest = Math.min(
          ...product.items.map(q => Number(q.price))
        );

        return `
          <section class="quote-card">
            <h2>${esc(product.name)}</h2>

            <table>
              <thead>
                <tr>
                  <th>Supplier</th>
                  <th>Price</th>
                  <th>Note</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>

              <tbody>
                ${product.items
                  .sort((a, b) => Number(a.price) - Number(b.price))
                  .map(q => {
                    const isLowest = Number(q.price) === lowest;

                    return `
                      <tr class="${isLowest ? "lowest-price" : ""}">
                        <td>${esc(q.supplierName)}</td>
                        <td>${money(q.price)}</td>
                        <td>${esc(q.note || "")}</td>
                        <td>${isLowest ? "★ Lowest" : "—"}</td>
                        <td>
                          <button
                            class="btn danger small"
                            data-quote-del="${esc(q.id)}">
                            Delete
                          </button>
                        </td>
                      </tr>
                    `;
                  }).join("")}
              </tbody>
            </table>
          </section>
        `;
      }).join("");
  }

  // Add supplier row
  addBtn.addEventListener("click", () => {
    const row = document.createElement("div");

    row.className = "quote-row";

    row.innerHTML = `
      <input type="text" name="supplier"
             placeholder="Supplier name" required>

      <input type="number" name="price"
             placeholder="Price" min="0"
             step="0.01" required>

      <input type="text" name="note" maxlength="500"
             placeholder="Note (optional)">

      <button type="button"
              class="btn danger remove-supplier">
        Remove
      </button>
    `;

    rows.appendChild(row);
  });

  // Remove supplier row
  rows.addEventListener("click", e => {
    const btn = e.target.closest(".remove-supplier");

    if (btn) {
      btn.closest(".quote-row").remove();
    }
  });

  // Save quotes
  form.addEventListener("submit", async e => {
    e.preventDefault();

    const productName = $("#product-name").value.trim();

    const items = [...rows.querySelectorAll(".quote-row")].map(row => ({
      supplier: row.querySelector('[name="supplier"]').value.trim(),
      price: row.querySelector('[name="price"]').value,
      note: row.querySelector('[name="note"]').value.trim()
    }));

    const button = $("#save-quotes");
    button.disabled = true;

    try {
      await DB.saveProductQuotes(productName, items);

      quotes = await DB.listProductQuotes();

      renderQuotes();

      form.reset();

      rows.innerHTML = `
        <div class="quote-row">
          <input type="text" name="supplier"
                 placeholder="Supplier name" required>

          <input type="number" name="price"
                 placeholder="Price" min="0"
                 step="0.01" required>

      <input type="text" name="note" maxlength="500"
             placeholder="Note (optional)">

          <button type="button"
                  class="btn danger remove-supplier" hidden>
            Remove
          </button>
        </div>
      `;

      flash("Supplier quotes saved successfully!");

    } catch (err) {
      showError(err);
    } finally {
      button.disabled = false;
    }
  });

  // Delete individual supplier quote
  display.addEventListener("click", async e => {
    const btn = e.target.closest("[data-quote-del]");

    if (!btn) return;

    const id = btn.dataset.quoteDel;

    btn.disabled = true;

    try {
      await DB.deleteProductQuote(id);

      quotes = quotes.filter(q => q.id !== id);

      renderQuotes();

      flash("Supplier quote deleted.");
    } catch (err) {
      btn.disabled = false;
      showError(err);
    }
  });

  // Search saved supplier prices by product name or supplier name
  searchBox?.addEventListener("input", renderQuotes);
  $("#quote-search-btn")?.addEventListener("click", renderQuotes);
  searchClear?.addEventListener("click", () => {
    searchBox.value = "";
    renderQuotes();
    searchBox.focus();
  });

  // Show existing saved quotes when page opens
  renderQuotes();
}
// ---- start ----
if (params.get("msg") === "updated") {
  flash("Record updated.");
  params.delete("msg");
  history.replaceState(null, "", location.pathname + (params.toString() ? "?" + params : ""));
}
const pages = { dashboard: dashboardPage, records: recordsPage, form: formPage, customers: customersPage, customer: customerPage,product_quotes: productQuotesPage };
const page = document.body.dataset.page;
if (!DB.configured) $("#cfg-warning").hidden = false;
// The form stays usable even before Firebase is configured; saving then explains what is missing.
if (DB.configured || page === "form") pages[page]?.().catch(showError);
