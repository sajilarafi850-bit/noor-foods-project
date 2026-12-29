// Orders page: tabs for each status (with the number of orders), a search box,
// city and customer filters, and rows that open to show the products, the totals,
// and the buttons to change the status or assign a rider.
// Orders are placed from the cart, so this page only shows and manages them.

const PAGE_SIZE = 20; // orders shown at a time

const STATUS_TABS = [
  { value: "", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "confirmed", label: "Confirmed" },
  { value: "out_for_delivery", label: "Out for delivery" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
];

// Which status an order can move to next.
// The API has the same rules; this only decides what the page offers.
const NEXT_STATUSES = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["out_for_delivery", "cancelled"],
  out_for_delivery: ["delivered", "cancelled"],
  delivered: [],
  cancelled: [],
};
const DELETABLE_STATUSES = ["pending", "cancelled"];

const BADGE_BASE =
  "rounded-full px-3 py-1 text-[13px] font-semibold whitespace-nowrap capitalize";
const BADGE_CLASSES = {
  pending: "bg-amber-400/20 text-amber-300",
  confirmed: "bg-blue-400/20 text-blue-300",
  out_for_delivery: "bg-violet-400/20 text-violet-300",
  delivered: "bg-green-400/20 text-green-300",
  cancelled: "bg-red-400/20 text-red-300",
};

const TAB_BASE =
  "inline-flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold";
const TAB_ACTIVE = "border-transparent bg-ink text-stone-900";
const TAB_IDLE = "border-white/20 bg-white/10 text-ink hover:bg-white/20";

const FIELD_CLASS =
  "rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-[15px] text-ink " +
  "focus:outline-2 focus:outline-offset-1 focus:outline-accent " +
  "[&_option]:bg-[#2a2520] [&_option]:text-white";
const PILL_BUTTON =
  "cursor-pointer rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-sm " +
  "font-semibold hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-50";
const DANGER_BUTTON =
  "cursor-pointer rounded-full border border-red-400/50 bg-red-400/10 px-4 py-1.5 text-sm " +
  "font-semibold text-red-300 hover:bg-red-400/25 disabled:cursor-not-allowed disabled:opacity-50";

const orderList = document.querySelector("#order-list");
const statusTabs = document.querySelector("#status-tabs");
const searchInput = document.querySelector("#order-search");
const cityFilter = document.querySelector("#filter-city");
const customerFilter = document.querySelector("#filter-customer");
const clearButton = document.querySelector("#clear-filters");
const moreButton = document.querySelector("#load-more");
const notice = document.querySelector("#notice");

const state = {
  status: "", // the tab that is selected ("" means All)
  search: "",
  city: "",
  customerId: "",
  shown: 0, // how many rows are on the page
  hasMore: false, // the last page was full, so there may be more
  loaded: false, // the first page has arrived
  counts: null, // { pending: 3, ... } for the tabs
};

let latestLoad = 0; // a slow answer for old filters is ignored
let latestCounts = 0;
let riders = [];
let ridersReady = Promise.resolve(); // resolves when the riders have been fetched

// ----- Small helpers -----

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function statusText(status) {
  return status.replaceAll("_", " ");
}

// Prices are added in paisa (whole numbers), so 0.1 + 0.2 style mistakes can't happen
function cents(value) {
  return Math.round(Number(value) * 100);
}

function orderTotal(order) {
  return formatPrice((cents(order.items_total) + cents(order.delivery_fee)) / 100);
}

// Turns an API error into a sentence for the person using the page
function errorText(error, fallback) {
  if (error.detail) {
    return error.detail;
  }
  if (error.status === 422) {
    return "Some values are not valid. Check them and try again.";
  }
  return `${fallback} ${error.message}`;
}

function showNotice(text) {
  notice.textContent = text;
}

function hasFilters() {
  return Boolean(state.search || state.city || state.customerId);
}

function riderName(riderId) {
  if (riderId === null || riderId === undefined) {
    return "Not assigned yet";
  }
  const rider = riders.find((r) => r.rider_id === riderId);
  return rider ? `${rider.full_name} · ${rider.vehicle}` : `Rider #${riderId}`;
}

// ----- Status tabs -----

function totalForStatus() {
  if (!state.counts) {
    return null;
  }
  if (state.status) {
    return state.counts[state.status] ?? 0;
  }
  return Object.values(state.counts).reduce((sum, n) => sum + n, 0);
}

function renderTabs() {
  statusTabs.replaceChildren(
    ...STATUS_TABS.map((tab) => {
      const active = tab.value === state.status;
      const button = el("button", `${TAB_BASE} ${active ? TAB_ACTIVE : TAB_IDLE}`, tab.label);
      button.type = "button";
      button.setAttribute("aria-pressed", String(active));

      if (state.counts) {
        const count = tab.value
          ? (state.counts[tab.value] ?? 0)
          : Object.values(state.counts).reduce((sum, n) => sum + n, 0);
        button.append(
          el(
            "span",
            `rounded-full px-2 py-0.5 text-xs ${active ? "bg-black/15" : "bg-white/15"}`,
            String(count)
          )
        );
      }

      button.addEventListener("click", () => {
        state.status = tab.value;
        renderTabs();
        loadOrders();
      });
      return button;
    })
  );
}

async function loadCounts() {
  const loadId = ++latestCounts;
  try {
    const counts = await getJson(`/orders/status-counts?${filterParams()}`);
    if (loadId !== latestCounts) {
      return;
    }
    state.counts = counts;
  } catch {
    if (loadId !== latestCounts) {
      return;
    }
    state.counts = null; // the tabs still work, they just show no numbers
  }
  renderTabs();
  if (state.loaded) {
    updateSummary();
  }
}

// ----- The list -----

function filterParams() {
  const params = new URLSearchParams();
  if (state.customerId) {
    params.set("customer_id", state.customerId);
  }
  if (state.city) {
    params.set("city", state.city);
  }
  if (state.search) {
    params.set("search", state.search);
  }
  return params;
}

function updateSummary() {
  const total = totalForStatus();
  if (state.shown === 0) {
    showMessage(hasFilters() ? "No orders match these filters." : "No orders here.");
  } else if (total === null) {
    showMessage(`Showing ${state.shown} orders`);
  } else {
    showMessage(`Showing ${state.shown} of ${total} orders`);
  }
  moreButton.hidden = !state.hasMore || (total !== null && state.shown >= total);
}

// more = true adds the next page under the rows already shown.
// Otherwise the list starts again from the newest order.
async function loadOrders({ more = false } = {}) {
  const loadId = ++latestLoad;
  moreButton.hidden = true;
  if (!more) {
    showMessage("Loading orders...");
  }

  try {
    const params = filterParams();
    if (state.status) {
      params.set("status", state.status);
    }
    params.set("limit", PAGE_SIZE);
    params.set("offset", more ? state.shown : 0);
    const orders = await getJson(`/orders?${params}`);
    if (loadId !== latestLoad) {
      return; // a newer search is already running
    }

    if (!more) {
      orderList.replaceChildren();
      state.shown = 0;
    }
    for (const order of orders) {
      orderList.append(orderRow(order));
    }
    state.shown += orders.length;
    state.hasMore = orders.length === PAGE_SIZE;
    state.loaded = true;
    updateSummary();
  } catch (error) {
    if (loadId === latestLoad) {
      showMessage(`Couldn't load orders. ${error.message}`);
    }
  }
}

function refresh() {
  return Promise.all([loadCounts(), loadOrders()]);
}

// ----- One row of the list -----

function totalLine(label, value, isGrand) {
  const row = el("div", isGrand ? "flex justify-between text-[17px] font-bold" : "flex justify-between");
  row.append(el("span", "", label), el("span", "", value));
  return row;
}

function infoLine(label, value) {
  const row = el("p", "");
  row.append(el("span", "text-white/60", `${label}: `), el("span", "", value));
  return row;
}

// Fills the opened part of a row: the products, the totals and the buttons
function renderDetails(panel, item, detail) {
  panel.replaceChildren();

  const lines = el("ul", "grid gap-1.5");
  for (const line of detail.items) {
    const row = el("li", "grid grid-cols-[1fr_auto_auto] items-baseline gap-3");
    row.append(
      el("span", "", line.product_name),
      el("span", "text-white/80", `× ${line.quantity}`),
      el("span", "min-w-24 text-right font-semibold", formatPrice(line.line_total))
    );
    lines.append(row);
  }
  panel.append(lines);

  const totals = el(
    "div",
    "mt-3 grid gap-1 border-t border-dashed border-white/20 pt-3 text-[15px]"
  );
  totals.append(
    totalLine("Items total", formatPrice(detail.items_total)),
    totalLine("Delivery fee", formatPrice(detail.delivery_fee))
  );
  if (detail.discount_code) {
    totals.append(totalLine("Discount code", detail.discount_code));
  }
  totals.append(totalLine("Total", orderTotal(detail), true));
  panel.append(totals);

  const info = el("div", "mt-3 grid gap-1 text-sm");
  info.append(infoLine("Ordered", formatDate(detail.ordered_at)));
  if (detail.delivered_at) {
    info.append(infoLine("Delivered", formatDate(detail.delivered_at)));
  }
  info.append(infoLine("Rider", riderName(detail.rider_id)));
  panel.append(info);

  const note = el("p", "text-sm text-red-300 empty:hidden");
  note.setAttribute("role", "alert");

  const controls = el("div", "mt-4 grid gap-3 border-t border-white/15 pt-4");
  const nextStatuses = NEXT_STATUSES[detail.status] ?? [];

  if (nextStatuses.length > 0) {
    const statusRow = el("div", "flex flex-wrap items-center gap-2");
    const statusSelect = el("select", FIELD_CLASS);
    statusSelect.setAttribute("aria-label", `New status for order ${detail.order_id}`);
    fillSelect(
      statusSelect,
      nextStatuses.map((s) => ({ value: s, text: statusText(s) }))
    );
    const statusButton = el("button", PILL_BUTTON, "Update status");
    statusButton.type = "button";
    statusButton.addEventListener("click", () => {
      const newStatus = statusSelect.value;
      if (
        newStatus === "cancelled" &&
        !confirm(`Cancel order #${detail.order_id}? Its items go back into stock.`)
      ) {
        return;
      }
      saveChange(detail, item, { status: newStatus }, statusButton, note,
        `Order #${detail.order_id} is now ${statusText(newStatus)}.`);
    });
    statusRow.append(el("span", "w-28 text-sm text-white/70", "Change status"), statusSelect, statusButton);
    controls.append(statusRow);

    if (riders.length > 0) {
      const riderRow = el("div", "flex flex-wrap items-center gap-2");
      const riderSelect = el("select", FIELD_CLASS);
      riderSelect.setAttribute("aria-label", `Rider for order ${detail.order_id}`);
      fillSelect(
        riderSelect,
        riders.map((r) => ({ value: r.rider_id, text: `${r.full_name} · ${r.vehicle}` })),
        "No rider"
      );
      riderSelect.value = detail.rider_id == null ? "" : String(detail.rider_id);
      const riderButton = el("button", PILL_BUTTON, "Save rider");
      riderButton.type = "button";
      riderButton.addEventListener("click", () => {
        const riderId = riderSelect.value === "" ? null : Number(riderSelect.value);
        saveChange(detail, item, { rider_id: riderId }, riderButton, note,
          `Rider saved for order #${detail.order_id}.`);
      });
      riderRow.append(el("span", "w-28 text-sm text-white/70", "Rider"), riderSelect, riderButton);
      controls.append(riderRow);
    }
  } else {
    controls.append(
      el("p", "text-sm text-white/70", `A ${detail.status} order can't be changed.`)
    );
  }

  if (DELETABLE_STATUSES.includes(detail.status)) {
    const deleteButton = el("button", `${DANGER_BUTTON} justify-self-start`, "Delete order");
    deleteButton.type = "button";
    deleteButton.addEventListener("click", () => deleteOrder(detail, item, deleteButton, note));
    controls.append(deleteButton);
  }

  panel.append(controls, note);
}

function orderRow(order, { open = false, detail = null } = {}) {
  const item = el("li", "overflow-hidden rounded-2xl border border-white/20 bg-card");
  item.dataset.orderId = order.order_id;

  const header = el(
    "button",
    "flex w-full cursor-pointer flex-wrap items-center gap-x-4 gap-y-2 p-4 text-left hover:bg-white/5"
  );
  header.type = "button";
  header.setAttribute("aria-expanded", String(open));

  const who = el("span", "block min-w-40 flex-1");
  who.append(
    el("span", "block font-semibold", order.customer_name),
    el("span", "block text-sm text-white/80", formatDate(order.ordered_at))
  );
  const chevron = el(
    "span",
    `text-white/70 transition-transform ${open ? "rotate-180" : ""}`,
    "▾"
  );
  chevron.setAttribute("aria-hidden", "true");

  header.append(
    el("span", "w-24 text-lg font-bold", `#${order.order_id}`),
    who,
    el("span", `${BADGE_BASE} ${BADGE_CLASSES[order.status] ?? ""}`, statusText(order.status)),
    el("span", "w-28 text-right text-lg font-bold", orderTotal(order)),
    chevron
  );

  const panel = el("div", "border-t border-white/15 p-4");
  panel.hidden = !open;
  item.append(header, panel);

  let loaded = false;
  let loading = false;

  // The list only has the total of each order, so the products are asked for when it opens
  async function ensureDetails() {
    if (loaded || loading) {
      return;
    }
    loading = true;
    panel.textContent = "Loading products...";
    try {
      const [full] = await Promise.all([getJson(`/orders/${order.order_id}`), ridersReady]);
      renderDetails(panel, item, full);
      loaded = true;
    } catch {
      panel.textContent = "Couldn't load this order. Close the row and open it again.";
    } finally {
      loading = false;
    }
  }

  if (detail) {
    renderDetails(panel, item, detail);
    loaded = true;
  } else if (open) {
    ensureDetails();
  }

  header.addEventListener("click", () => {
    const opening = panel.hidden;
    panel.hidden = !opening;
    header.setAttribute("aria-expanded", String(opening));
    chevron.classList.toggle("rotate-180", opening);
    if (opening) {
      ensureDetails();
    }
  });

  return item;
}

// ----- Change the status or the rider, or delete an order -----

// The row is rebuilt from the answer. If the order no longer belongs under the
// selected tab (for example it was just confirmed, and the tab is Pending), it leaves the list.
function replaceRow(item, updated) {
  if (state.status && updated.status !== state.status) {
    item.remove();
    state.shown = Math.max(0, state.shown - 1);
    updateSummary();
    return;
  }
  item.replaceWith(orderRow(updated, { open: true, detail: updated }));
}

async function saveChange(detail, item, body, button, note, successText) {
  button.disabled = true;
  note.textContent = "";
  try {
    const updated = await sendJson("PATCH", `/orders/${detail.order_id}`, body);
    showNotice(successText);
    replaceRow(item, updated);
    loadCounts();
  } catch (error) {
    button.disabled = false;
    note.textContent = errorText(error, "Couldn't update the order.");
    if (error.status === 409 || error.status === 404) {
      showNotice(note.textContent); // the order changed since this page was loaded
      await refresh();
    }
  }
}

async function deleteOrder(detail, item, button, note) {
  if (!confirm(`Delete order #${detail.order_id}? It will be hidden from the list.`)) {
    return;
  }
  button.disabled = true;
  note.textContent = "";
  try {
    await sendJson("DELETE", `/orders/${detail.order_id}`);
    showNotice(`Order #${detail.order_id} was deleted.`);
    item.remove();
    state.shown = Math.max(0, state.shown - 1);
    if (state.shown === 0 && state.hasMore) {
      await refresh(); // this page ran out, so fetch the next orders
    } else {
      updateSummary();
      loadCounts();
    }
  } catch (error) {
    button.disabled = false;
    note.textContent = errorText(error, "Couldn't delete the order.");
    if (error.status === 409 || error.status === 404) {
      showNotice(note.textContent);
      await refresh();
    }
  }
}

// ----- Search and filters -----

function filtersChanged() {
  clearButton.hidden = !hasFilters();
  refresh();
}

let searchTimer = null;
searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  // wait until the person stops typing, so each letter doesn't ask the API
  searchTimer = setTimeout(() => {
    state.search = searchInput.value.trim();
    filtersChanged();
  }, 300);
});

cityFilter.addEventListener("change", () => {
  state.city = cityFilter.value;
  filtersChanged();
});

customerFilter.addEventListener("change", () => {
  state.customerId = customerFilter.value;
  filtersChanged();
});

clearButton.addEventListener("click", () => {
  clearTimeout(searchTimer);
  state.search = "";
  state.city = "";
  state.customerId = "";
  searchInput.value = "";
  cityFilter.value = "";
  customerFilter.value = "";
  filtersChanged();
});

moreButton.addEventListener("click", () => loadOrders({ more: true }));

async function loadFilterChoices() {
  const [cities, customers] = await Promise.allSettled([
    getAllRows("/cities"),
    getAllRows("/customers"),
  ]);
  if (cities.status === "fulfilled") {
    fillSelect(
      cityFilter,
      cities.value.map((c) => ({ value: c.name, text: c.name })),
      "All cities"
    );
  }
  if (customers.status === "fulfilled") {
    fillSelect(
      customerFilter,
      customers.value.map((c) => ({ value: c.customer_id, text: c.full_name })),
      "All customers"
    );
  }
}

async function loadRiders() {
  try {
    riders = await getAllRows("/riders");
  } catch {
    riders = []; // the rows still open, they just can't assign a rider
  }
}

renderTabs();
ridersReady = loadRiders();
loadFilterChoices();
refresh();