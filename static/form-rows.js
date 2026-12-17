// Product rows for the Add/Edit form. Plain script (no imports) so the rows
// work even if the Firebase library or script.js fails to load.
(function () {
  "use strict";
  var MAX = 50, editing = false;
  var rowsEl = document.getElementById("rows"), tpl = document.getElementById("row-tpl"),
      addBtn = document.getElementById("add-row"), form = document.querySelector("form.entry-form");
  if (!rowsEl || !tpl || !addBtn) return;

  var rows = function () { return Array.prototype.slice.call(rowsEl.querySelectorAll(".product-row")); };
  var field = function (row, n) { return row.querySelector('[name="' + n + '"]'); };

  function preview(row) {
    var out = row.querySelector(".row-preview"), a = field(row, "pprice").value.trim(), b = field(row, "sprice").value.trim();
    var p = Number(a), s = Number(b);
    if (a === "" || b === "" || isNaN(p) || isNaN(s)) { out.textContent = "Diff and % appear when both prices are entered."; return; }
    var d = Math.round((p - s) * 100) / 100;
    out.textContent = "Diff: " + d.toFixed(2) + "   |   %: " + (s === 0 ? "N/A" : (Math.round(d * 10000 / s) / 100).toFixed(2) + "%");
  }

  function refresh() {
    var rs = rows();
    rs.forEach(function (r, i) {
      r.querySelector(".row-title").textContent = editing ? "Product" : "Product " + (i + 1);
      r.querySelector(".remove-row").hidden = editing || rs.length === 1;
    });
    addBtn.hidden = editing;
    addBtn.disabled = rs.length >= MAX;
  }

  function setValues(row, vals) {
    ["prod", "supp", "pprice", "sprice", "note"].forEach(function (k) {
      if (vals && vals[k] != null) field(row, k).value = vals[k];
    });
    preview(row);
  }

  function add(vals, focus) {
    var row = tpl.content.firstElementChild.cloneNode(true);
    rowsEl.appendChild(row);
    setValues(row, vals);
    refresh();
    if (focus) field(row, "prod").focus();
    return row;
  }

  addBtn.addEventListener("click", function () { if (rows().length < MAX) add({}, true); });
  rowsEl.addEventListener("click", function (e) {
    var b = e.target.closest(".remove-row");
    if (b && rows().length > 1) { b.closest(".product-row").remove(); refresh(); }
  });
  rowsEl.addEventListener("input", function (e) {
    var r = e.target.closest(".product-row");
    if (r) preview(r);
  });
  // If the main script (Firebase) did not load, never submit the form natively.
  if (form) form.addEventListener("submit", function (e) {
    if (!window.__appReady) {
      e.preventDefault();
      if (window.showLoadError) window.showLoadError("Cannot save: the Firebase library did not load. Check your internet connection and reload the page.");
    }
  });

  if (!rows().length) add();
  refresh();
  rows().forEach(preview);

  window.ProductRows = {
    add: add,
    reset: function () { rowsEl.innerHTML = ""; add({}, true); },
    setEditing: function (v) { editing = !!v; refresh(); },
    fillFirst: function (vals) { setValues(rows()[0], vals); }
  };
})();
