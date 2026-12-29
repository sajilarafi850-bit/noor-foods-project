// Categories page

const categoryForm = document.querySelector("#category-form");
const categoryDialog = document.querySelector("#category-dialog");
const nameInput = document.querySelector("#category-name");
const formMessage = document.querySelector("#form-message"); // page messages
const dialogMessage = document.querySelector("#dialog-message"); // inside the form

function categoryCard(category) {
  const card = document.createElement("li");
  card.className = "product-card category-card";

  const link = document.createElement("a");
  link.href = `products.html?category_id=${category.category_id}`;

  const name = document.createElement("h3");
  name.textContent = category.name;

  const hint = document.createElement("p");
  hint.textContent = "View products";

  link.append(name, hint);
  card.append(link);
  return card;
}

async function loadCategories() {
  showMessage("Loading categories...");
  try {
    const categories = await getJson("/categories");
    const list = document.querySelector("#category-list");
    list.replaceChildren();
    for (const category of categories) {
      list.append(categoryCard(category));
    }
    showMessage(`${categories.length} categories`);
  } catch (error) {
    showMessage(`Couldn't load categories. ${error.message}`);
  }
}

// ----- Add a category (the form is in a pop-up) -----

function resetForm() {
  categoryForm.reset();
  dialogMessage.textContent = "";
}

async function addCategory(event) {
  event.preventDefault();
  const button = document.querySelector("#category-save");

  const name = nameInput.value.trim();
  if (name.length < 2) {
    dialogMessage.textContent = "Type at least 2 letters.";
    return;
  }

  button.disabled = true; // stops a double click from saving twice
  dialogMessage.textContent = "Saving...";
  try {
    const created = await sendJson("POST", "/categories", { name });
    resetForm();
    categoryDialog.close();
    formMessage.textContent = `Added "${created.name}".`;
    await loadCategories();
  } catch (error) {
    if (error.status === 409) {
      dialogMessage.textContent = error.detail || "That category already exists.";
    } else if (error.status === 422) {
      dialogMessage.textContent = "That name is not valid.";
    } else {
      dialogMessage.textContent = `Couldn't add the category. ${error.message}`;
    }
  } finally {
    button.disabled = false;
  }
}

// ----- Open and close the pop-up -----

document.querySelector("#new-category-btn").addEventListener("click", () => {
  resetForm();
  formMessage.textContent = "";
  categoryDialog.showModal();
});

document.querySelector("#category-cancel").addEventListener("click", () => {
  resetForm();
  categoryDialog.close();
});

// A click on the dark area around the pop-up closes it
categoryDialog.addEventListener("click", (event) => {
  if (event.target === categoryDialog) {
    categoryDialog.close();
  }
});

categoryForm.addEventListener("submit", addCategory);

loadCategories();