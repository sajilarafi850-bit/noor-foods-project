// Shopping cart, shared by every page.
// The cart is saved in the browser (localStorage), so it is still there after
// the page is reloaded. Load this file on every page:
//   <script src="cart.js" defer></script>
//
// What it gives the other scripts:
//   makeAddToCartButton(product)   a ready "Add to cart" button for a product card
//   addToCart(product, quantity)   add a product to the cart
//   readCart(), cartCount(), setCartQuantity(), removeFromCart(), clearCart()

const CART_KEY = "noor-cart";

// If the browser blocks localStorage, the cart still works until the page closes
let cartInMemory = [];

function readCart() {
    try {
        const items = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
        return Array.isArray(items) ? items : [];
    } catch {
        return cartInMemory;
    }
}

function writeCart(items) {
    cartInMemory = items;
    try {
        localStorage.setItem(CART_KEY, JSON.stringify(items));
    } catch {
        // storage is blocked, the in-memory copy is used instead
    }
    refreshCartBadges();
    window.dispatchEvent(new CustomEvent("cart:changed"));
}

function cartCount() {
    return readCart().reduce((sum, item) => sum + item.quantity, 0);
}

// Prices are added up in paisa (whole numbers) so 0.1 + 0.2 style mistakes can't happen
function cartLineCents(item) {
    return Math.round(Number(item.unit_price) * 100) * item.quantity;
}

function cartTotalCents() {
    return readCart().reduce((sum, item) => sum + cartLineCents(item), 0);
}

function cartPrice(value) {
    return `Rs ${Number(value).toLocaleString("en-PK")}`;
}

// Returns { ok, message } so the page can tell the person what happened
function addToCart(product, quantity = 1) {
    if (product.is_discontinued) {
        return { ok: false, message: "No longer sold" };
    }
    if (product.stock_quantity <= 0) {
        return { ok: false, message: "Out of stock" };
    }

    const items = readCart();
    const existing = items.find((item) => item.product_id === product.product_id);
    const inCart = existing ? existing.quantity : 0;
    const wanted = inCart + quantity;
    const allowed = Math.min(wanted, product.stock_quantity);

    if (allowed === inCart) {
        return { ok: false, message: `Only ${product.stock_quantity} in stock` };
    }

    if (existing) {
        existing.quantity = allowed;
        existing.stock = product.stock_quantity; // keep the newest stock number
        existing.unit_price = product.unit_price;
    } else {
        items.push({
            product_id: product.product_id,
            name: product.name,
            unit_price: product.unit_price,
            image_url: product.image_url ?? null,
            stock: product.stock_quantity,
            quantity: allowed,
        });
    }
    writeCart(items);

    if (allowed < wanted) {
        return { ok: true, message: `Added. That is all we have (${product.stock_quantity})` };
    }
    return { ok: true, message: "Added to cart" };
}

function setCartQuantity(productId, quantity) {
    const items = readCart();
    const item = items.find((entry) => entry.product_id === productId);
    if (!item) {
        return;
    }
    item.quantity = Math.max(1, Math.min(quantity, item.stock));
    writeCart(items);
}

function removeFromCart(productId) {
    writeCart(readCart().filter((item) => item.product_id !== productId));
}

function clearCart() {
    writeCart([]);
}

// The "Add to cart" button for a product card.
// Usage in products.js, inside productCard(): card.append(makeAddToCartButton(product));
function makeAddToCartButton(product) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "primary-btn add-to-cart";
    button.textContent = "Add to cart";

    if (product.is_discontinued || product.stock_quantity <= 0) {
        button.disabled = true;
        button.textContent = product.is_discontinued ? "No longer sold" : "Out of stock";
        return button;
    }

    let resetTimer = null;
    button.addEventListener("click", () => {
        const result = addToCart(product);
        button.textContent = result.ok ? "Added ✓" : result.message;
        clearTimeout(resetTimer);
        resetTimer = setTimeout(() => {
            button.textContent = "Add to cart";
        }, 1500);
    });
    return button;
}

// ----- The cart count shown in the menu -----

// Any element with data-cart-count shows the number of items in the cart
function refreshCartBadges() {
    const count = cartCount();
    for (const badge of document.querySelectorAll("[data-cart-count]")) {
        badge.textContent = count;
        badge.hidden = count === 0;
    }
}

// Pages that don't have a Cart link yet (products, categories, orders) get one.
// It copies an existing menu link, so it always matches that page's own style.
function addCartLinkToMenu() {
    const list = document.querySelector("nav ul");
    if (!list || list.querySelector('a[href="cart.html"]')) {
        return;
    }
    const sample = list.querySelector("a:not([aria-current])");
    if (!sample) {
        return;
    }

    const item = sample.parentElement.cloneNode(true);
    const link = item.querySelector("a");
    link.href = "cart.html";
    link.textContent = "Cart ";
    link.classList.remove("active");

    const badge = document.createElement("span");
    badge.setAttribute("data-cart-count", "");
    badge.style.cssText =
        "display:inline-block;min-width:22px;padding:0 7px;border-radius:999px;" +
        "background:#34d399;color:#04140c;font-size:13px;font-weight:700;" +
        "line-height:22px;text-align:center";
    link.append(badge);
    list.append(item);
}

function startCart() {
    addCartLinkToMenu();
    refreshCartBadges();
}

// If the cart changes in another tab, this tab's number follows
window.addEventListener("storage", (event) => {
    if (event.key === CART_KEY) {
        refreshCartBadges();
        window.dispatchEvent(new CustomEvent("cart:changed"));
    }
});

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startCart);
} else {
    startCart();
}