// Cart page: shows what is in the cart.
// The cart itself (adding, removing, saving) lives in cart.js.

const cartList = document.querySelector("#cart-list");
const cartSummary = document.querySelector("#cart-summary");
const cartMessage = document.querySelector("#cart-message");

const checkoutForm = document.querySelector("#checkout-form");
const checkoutCustomer = document.querySelector("#checkout-customer");
const checkoutFee = document.querySelector("#checkout-fee");
const checkoutMessage = document.querySelector("#checkout-message");
const checkoutButton = document.querySelector("#checkout-button");
const orderResult = document.querySelector("#order-result");

function roundButton(label, text, disabled, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "qty-btn";
    button.setAttribute("aria-label", label);
    button.textContent = text;
    button.disabled = disabled;
    button.addEventListener("click", onClick);
    return button;
}

function cartItemImage(item) {
    const box = document.createElement("div");
    box.className = "product-image cart-image";
    function showPlaceholder() {
        box.classList.add("no-image");
        box.replaceChildren("No image");
    }
    if (!item.image_url) {
        showPlaceholder();
        return box;
    }
    const img = document.createElement("img");
    img.src = item.image_url.startsWith("/") ? item.image_url.slice(1) : item.image_url;
    img.alt = item.name;
    img.addEventListener("error", showPlaceholder);
    box.append(img);
    return box;
}

function cartRow(item) {
    const row = document.createElement("li");
    row.className = "cart-row";

    const info = document.createElement("div");
    info.className = "cart-info";
    const name = document.createElement("h3");
    name.textContent = item.name;
    const each = document.createElement("p");
    each.textContent = `${cartPrice(item.unit_price)} each`;
    info.append(name, each);
    if (item.quantity >= item.stock) {
        const limit = document.createElement("p");
        limit.className = "stock low";
        limit.textContent = `Only ${item.stock} in stock`;
        info.append(limit);
    }

    const quantity = document.createElement("div");
    quantity.className = "cart-qty";
    const count = document.createElement("span");
    count.textContent = item.quantity;
    quantity.append(
        roundButton(`One less ${item.name}`, "−", item.quantity <= 1, () =>
            setCartQuantity(item.product_id, item.quantity - 1)),
        count,
        roundButton(`One more ${item.name}`, "+", item.quantity >= item.stock, () =>
            setCartQuantity(item.product_id, item.quantity + 1))
    );

    const lineTotal = document.createElement("p");
    lineTotal.className = "price";
    lineTotal.textContent = cartPrice(cartLineCents(item) / 100);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "danger";
    remove.textContent = "Remove";
    remove.addEventListener("click", () => removeFromCart(item.product_id));

    row.append(cartItemImage(item), info, quantity, lineTotal, remove);
    return row;
}

function showCart() {
    const items = readCart();
    cartList.replaceChildren(...items.map(cartRow));
    cartSummary.hidden = items.length === 0;
    checkoutForm.hidden = items.length === 0;

    if (items.length === 0) {
        cartMessage.replaceChildren("Your cart is empty. ");
        const link = document.createElement("a");
        link.href = "products.html";
        link.textContent = "Browse the products";
        cartMessage.append(link);
        return;
    }

    const count = cartCount();
    cartMessage.textContent = `${count} ${count === 1 ? "item" : "items"} in your cart`;
    document.querySelector("#cart-total").textContent = cartPrice(cartTotalCents() / 100);
    updateCheckoutTotal();
}

// ----- Place the order -----

function checkoutFeeCents() {
    return Math.max(0, Math.round(Number(checkoutFee.value || 0) * 100));
}

// The cart total plus the delivery fee typed in the form
function updateCheckoutTotal() {
    document.querySelector("#checkout-total").textContent = cartPrice(
        (cartTotalCents() + checkoutFeeCents()) / 100
    );
}

// Turns an API error into a sentence for the person using the page
function checkoutErrorText(error) {
    if (error.detail) {
        return error.detail; // for example "Only 3 of Sugar 1 kg left."
    }
    if (error.status === 422) {
        return "Some values are not valid. Check the customer and the delivery fee.";
    }
    return `Couldn't place the order. ${error.message}`;
}

function showOrderResult(order) {
    const total =
        (Math.round(Number(order.items_total) * 100) +
            Math.round(Number(order.delivery_fee) * 100)) / 100;

    const link = document.createElement("a");
    link.href = "orders.html";
    link.textContent = "View orders";

    orderResult.replaceChildren(
        `Order #${order.order_id} was placed. Total: ${cartPrice(total)}. `,
        link
    );
    orderResult.hidden = false;
}

async function placeOrder(event) {
    event.preventDefault();
    const items = readCart().map((item) => ({
        product_id: item.product_id,
        quantity: item.quantity,
    }));
    if (items.length === 0) {
        return;
    }

    const body = {
        customer_id: Number(checkoutCustomer.value),
        items,
        delivery_fee: checkoutFee.value || "0",
    };

    checkoutButton.disabled = true; // stops a double click from placing two orders
    checkoutMessage.textContent = "";
    orderResult.hidden = true;
    try {
        const created = await sendJson("POST", "/orders", body);
        clearCart(); // the order is placed, so the cart starts again empty
        checkoutForm.reset();
        showOrderResult(created);
    } catch (error) {
        // The cart stays as it is, so the person can fix it (for example lower a quantity)
        checkoutMessage.textContent = checkoutErrorText(error);
    } finally {
        checkoutButton.disabled = false;
    }
}

async function loadCustomers() {
    try {
        const customers = await getAllRows("/customers?is_active=true");
        fillSelect(
            checkoutCustomer,
            customers.map((c) => ({ value: c.customer_id, text: c.full_name })),
            "Choose a customer"
        );
    } catch (error) {
        fillSelect(checkoutCustomer, [], "Couldn't load customers");
        checkoutMessage.textContent = `Couldn't load customers. ${error.message}`;
    }
}

checkoutForm.addEventListener("submit", placeOrder);
checkoutFee.addEventListener("input", updateCheckoutTotal);

document.querySelector("#clear-cart").addEventListener("click", () => {
    if (confirm("Remove everything from your cart?")) {
        clearCart();
    }
});

// cart.js announces every change, so the page always shows the newest cart
window.addEventListener("cart:changed", showCart);
showCart();
loadCustomers();