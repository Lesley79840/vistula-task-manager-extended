let db = null;
let categories = [];
let tasks = [];
let selectedCategoryId = "all"; // "all" or numeric category id
let selectedStatus = "all";     // "all" | "incomplete" | "completed"
let editingTaskId = null;
let pendingDeleteId = null;

// DOM references
const taskListEl = document.getElementById("task-list");
const categoryFiltersEl = document.getElementById("category-filters");
const statusFiltersEl = document.getElementById("status-filters");
const newCategoryForm = document.getElementById("new-category-form");
const newCategoryInput = document.getElementById("new-category-name");
const viewSummaryEl = document.getElementById("view-summary");
const resetFiltersBtn = document.getElementById("reset-filters");

const taskDialog = document.getElementById("task-dialog");
const taskForm = document.getElementById("task-form");
const taskDialogTitle = document.getElementById("task-dialog-title");
const taskTitleInput = document.getElementById("task-title");
const taskDescInput = document.getElementById("task-description");
const taskCategorySelect = document.getElementById("task-category");
const openTaskModalBtn = document.getElementById("open-task-modal");
const cancelTaskModalBtn = document.getElementById("cancel-task-modal");
const submitTaskBtn = document.getElementById("submit-task-btn");

const deleteDialog = document.getElementById("delete-dialog");
const deleteMessageEl = document.getElementById("delete-dialog-message");
const cancelDeleteBtn = document.getElementById("cancel-delete-btn");
const confirmDeleteBtn = document.getElementById("confirm-delete-btn");

function notifyError(msg, err) {
  console.error(msg, err);
  alert(msg);
}

async function initSupabase() {
  const res = await fetch("config.json");
  if (!res.ok) {
    throw new Error("Failed to load config.json");
  }
  const cfg = await res.json();
  db = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
}

/* ---------- REST API Operations ---------- */
async function fetchCategories() {
  const { data, error } = await db
    .from("categories")
    .select("*")
    .order("name", { ascending: true });

  if (error) throw error;
  categories = data ?? [];
}

async function createCategory(name) {
  const { data, error } = await db
    .from("categories")
    .insert({ name })
    .select("*")
    .single();

  if (error) throw error;
  categories.push(data);
  categories.sort((a, b) => a.name.localeCompare(b.name));
}

async function fetchFilteredTasks() {
  // Equivalent to GET /tasks?select=*,categories(name) with optional eq filters
  let query = db
    .from("tasks")
    .select("*, categories(name)")
    .order("id", { ascending: false });

  if (selectedCategoryId !== "all") {
    query = query.eq("category_id", Number(selectedCategoryId));
  }

  if (selectedStatus === "incomplete") {
    query = query.eq("completed", false);
  } else if (selectedStatus === "completed") {
    query = query.eq("completed", true);
  }

  const { data, error } = await query;
  if (error) throw error;
  tasks = data ?? [];
}

async function createTask(payload) {
  const { data, error } = await db
    .from("tasks")
    .insert(payload)
    .select("*, categories(name)")
    .single();

  if (error) throw error;
  tasks.unshift(data);
}

async function updateTask(id, changes) {
  const { data, error } = await db
    .from("tasks")
    .update(changes)
    .eq("id", id)
    .select("*, categories(name)")
    .single();

  if (error) throw error;
  tasks = tasks.map((t) => (t.id === id ? data : t));
}

async function deleteTask(id) {
  const { error } = await db.from("tasks").delete().eq("id", id);
  if (error) throw error;
  tasks = tasks.filter((t) => t.id !== id);
}

/* ---------- Rendering ---------- */
function renderCategoryFilters() {
  categoryFiltersEl.innerHTML = "";

  const allLi = document.createElement("li");
  const allBtn = document.createElement("button");
  allBtn.type = "button";
  allBtn.dataset.category = "all";
  allBtn.className = "filter-btn" + (selectedCategoryId === "all" ? " active" : "");
  allBtn.textContent = "All categories";
  allLi.append(allBtn);
  categoryFiltersEl.append(allLi);

  categories.forEach((cat) => {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.category = String(cat.id);
    btn.className =
      "filter-btn" + (String(selectedCategoryId) === String(cat.id) ? " active" : "");
    btn.textContent = cat.name;
    li.append(btn);
    categoryFiltersEl.append(li);
  });
}

function renderCategorySelectOptions() {
  taskCategorySelect.innerHTML = '<option value="">Uncategorized</option>';
  categories.forEach((cat) => {
    const opt = document.createElement("option");
    opt.value = String(cat.id);
    opt.textContent = cat.name;
    taskCategorySelect.append(opt);
  });
}

function updateSummaryText() {
  const catName =
    selectedCategoryId === "all"
      ? "all categories"
      : categories.find((c) => String(c.id) === String(selectedCategoryId))?.name ?? "selected category";

  const statusLabel =
    selectedStatus === "all" ? "all" : selectedStatus;

  viewSummaryEl.textContent = `${tasks.length} task(s) · ${statusLabel} · ${catName}`;
}

function buildCategoryDropdown(task) {
  const select = document.createElement("select");
  select.className = "category-select";
  select.setAttribute("aria-label", `Change category for ${task.title}`);

  const noneOpt = document.createElement("option");
  noneOpt.value = "";
  noneOpt.textContent = "No category";
  if (task.category_id === null || task.category_id === undefined) {
    noneOpt.selected = true;
  }
  select.append(noneOpt);

  categories.forEach((cat) => {
    const opt = document.createElement("option");
    opt.value = String(cat.id);
    opt.textContent = cat.name;
    if (Number(task.category_id) === Number(cat.id)) {
      opt.selected = true;
    }
    select.append(opt);
  });

  select.addEventListener("change", async () => {
    const nextCategoryId = select.value === "" ? null : Number(select.value);
    try {
      await updateTask(task.id, { category_id: nextCategoryId });
      await reloadTasksAndRender();
    } catch (err) {
      notifyError("Could not update task category.", err);
    }
  });

  return select;
}

function buildTaskRow(task) {
  const li = document.createElement("li");
  li.className = "task-row" + (task.completed ? " completed" : "");
  li.dataset.id = String(task.id);

  const main = document.createElement("div");
  main.className = "task-main";

  const topLine = document.createElement("div");
  topLine.className = "task-top-line";

  const title = document.createElement("h3");
  title.className = "task-title";
  title.textContent = task.title;

  const statusBadge = document.createElement("span");
  statusBadge.className = "badge " + (task.completed ? "badge-done" : "badge-open");
  statusBadge.textContent = task.completed ? "Completed" : "Incomplete";

  const catBadge = document.createElement("span");
  catBadge.className = "badge badge-category";
  catBadge.textContent = task.categories?.name ?? "Uncategorized";

  topLine.append(title, statusBadge, catBadge);
  main.append(topLine);

  if (task.description) {
    const desc = document.createElement("p");
    desc.className = "task-desc";
    desc.textContent = task.description;
    main.append(desc);
  }

  const controls = document.createElement("div");
  controls.className = "task-controls";

  const catDropdown = buildCategoryDropdown(task);

  const toggleBtn = document.createElement("button");
  toggleBtn.type = "button";
  toggleBtn.className = "btn btn-sm toggle-btn";
  toggleBtn.textContent = task.completed ? "Reopen" : "Complete";

  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.className = "btn btn-sm edit-btn";
  editBtn.textContent = "Edit";

  const deleteBtn = document.createElement("button");
  deleteBtn.type = "button";
  deleteBtn.className = "btn btn-sm btn-danger-outline delete-btn";
  deleteBtn.textContent = "Delete";

  controls.append(catDropdown, toggleBtn, editBtn, deleteBtn);
  li.append(main, controls);
  return li;
}

function renderTasks() {
  taskListEl.innerHTML = "";
  updateSummaryText();

  if (tasks.length === 0) {
    const empty = document.createElement("li");
    empty.className = "empty-state";
    empty.textContent = "No tasks match the current filter.";
    taskListEl.append(empty);
    return;
  }

  tasks.forEach((task) => taskListEl.append(buildTaskRow(task)));
}

async function reloadTasksAndRender() {
  await fetchFilteredTasks();
  renderTasks();
}

/* ---------- Events ---------- */
statusFiltersEl.addEventListener("click", async (e) => {
  const btn = e.target.closest(".filter-btn");
  if (!btn) return;

  selectedStatus = btn.dataset.status;
  statusFiltersEl.querySelectorAll(".filter-btn").forEach((b) => {
    b.classList.toggle("active", b === btn);
  });

  try {
    await reloadTasksAndRender();
  } catch (err) {
    notifyError("Could not filter tasks by status.", err);
  }
});

categoryFiltersEl.addEventListener("click", async (e) => {
  const btn = e.target.closest(".filter-btn");
  if (!btn) return;

  selectedCategoryId = btn.dataset.category;
  renderCategoryFilters();

  try {
    await reloadTasksAndRender();
  } catch (err) {
    notifyError("Could not filter tasks by category.", err);
  }
});

resetFiltersBtn.addEventListener("click", async () => {
  selectedCategoryId = "all";
  selectedStatus = "all";

  statusFiltersEl.querySelectorAll(".filter-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.status === "all");
  });
  renderCategoryFilters();

  try {
    await reloadTasksAndRender();
  } catch (err) {
    notifyError("Could not reset filters.", err);
  }
});

newCategoryForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = newCategoryInput.value.trim();
  if (!name) return;

  try {
    await createCategory(name);
    newCategoryInput.value = "";
    renderCategoryFilters();
    renderCategorySelectOptions();
  } catch (err) {
    notifyError("Could not create category (it may already exist).", err);
  }
});

function openCreateModal() {
  editingTaskId = null;
  taskDialogTitle.textContent = "New task";
  submitTaskBtn.textContent = "Create task";
  taskForm.reset();
  renderCategorySelectOptions();
  if (selectedCategoryId !== "all") {
    taskCategorySelect.value = String(selectedCategoryId);
  }
  taskDialog.showModal();
  taskTitleInput.focus();
}

function openEditModal(task) {
  editingTaskId = task.id;
  taskDialogTitle.textContent = "Edit task";
  submitTaskBtn.textContent = "Save changes";
  renderCategorySelectOptions();
  taskTitleInput.value = task.title;
  taskDescInput.value = task.description ?? "";
  taskCategorySelect.value = task.category_id ? String(task.category_id) : "";
  taskDialog.showModal();
  taskTitleInput.focus();
}

openTaskModalBtn.addEventListener("click", openCreateModal);
cancelTaskModalBtn.addEventListener("click", () => taskDialog.close());

taskDialog.addEventListener("click", (e) => {
  if (e.target === taskDialog) taskDialog.close();
});

taskForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = taskTitleInput.value.trim();
  if (!title) return;

  const description = taskDescInput.value.trim() || null;
  const category_id =
    taskCategorySelect.value === "" ? null : Number(taskCategorySelect.value);

  submitTaskBtn.disabled = true;
  try {
    if (editingTaskId === null) {
      await createTask({ title, description, completed: false, category_id });
    } else {
      await updateTask(editingTaskId, { title, description, category_id });
    }
    await reloadTasksAndRender();
    taskDialog.close();
  } catch (err) {
    notifyError("Could not save task.", err);
  } finally {
    submitTaskBtn.disabled = false;
  }
});

taskListEl.addEventListener("click", async (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;

  const row = btn.closest(".task-row");
  if (!row) return;

  const id = Number(row.dataset.id);
  const task = tasks.find((t) => Number(t.id) === id);
  if (!task) return;

  if (btn.classList.contains("toggle-btn")) {
    try {
      await updateTask(id, { completed: !task.completed });
      await reloadTasksAndRender();
    } catch (err) {
      notifyError("Could not update task status.", err);
    }
  } else if (btn.classList.contains("edit-btn")) {
    openEditModal(task);
  } else if (btn.classList.contains("delete-btn")) {
    pendingDeleteId = id;
    deleteMessageEl.textContent = `Remove "${task.title}" permanently?`;
    deleteDialog.showModal();
  }
});

cancelDeleteBtn.addEventListener("click", () => deleteDialog.close());
deleteDialog.addEventListener("click", (e) => {
  if (e.target === deleteDialog) deleteDialog.close();
});

confirmDeleteBtn.addEventListener("click", async () => {
  if (pendingDeleteId === null) return;
  confirmDeleteBtn.disabled = true;
  try {
    await deleteTask(pendingDeleteId);
    await reloadTasksAndRender();
    deleteDialog.close();
  } catch (err) {
    notifyError("Could not delete task.", err);
  } finally {
    confirmDeleteBtn.disabled = false;
    pendingDeleteId = null;
  }
});

/* ---------- Startup ---------- */
(async function bootstrap() {
  try {
    await initSupabase();
    await fetchCategories();
    renderCategoryFilters();
    renderCategorySelectOptions();
    await fetchFilteredTasks();
    renderTasks();
  } catch (err) {
    notifyError("Failed to initialize application.", err);
  }
})();