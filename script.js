/* CloakVault Next
   Change your real passcode here.
   The fake screen acts like 4 digits. Only the correct first 4 digits lets the hidden full passcode continue.
*/
const REAL_PASSCODE = "2338346420";
const STORAGE_KEY = "cloakvault_next_v1";

const state = {
  unlocked: false,
  pin: "",
  activePage: "dashboard",
  folders: loadVault(),
  currentFolderId: null,
  pendingFolderId: null,
  currentGallery: [],
  galleryIndex: 0,
  pendingPhotoEditId: null
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const authScreen = $("#authScreen");
const appScreen = $("#appScreen");
const authCard = $(".auth-card");
const authMessage = $("#authMessage");
const pinDots = $$("#pinDots span");
const folderModal = $("#folderModal");
const formModal = $("#formModal");
const reauthModal = $("#reauthModal");
const toast = $("#toast");

document.addEventListener("DOMContentLoaded", init);

function installMobileZoomGuard() {
  let lastTouchEnd = 0;

  document.addEventListener("touchend", function (event) {
    const now = Date.now();
    if (now - lastTouchEnd <= 320) {
      event.preventDefault();
    }
    lastTouchEnd = now;
  }, { passive: false });

  document.addEventListener("dblclick", function (event) {
    event.preventDefault();
  }, { passive: false });

  document.addEventListener("gesturestart", function (event) {
    event.preventDefault();
  }, { passive: false });

  document.addEventListener("gesturechange", function (event) {
    event.preventDefault();
  }, { passive: false });

  document.addEventListener("gestureend", function (event) {
    event.preventDefault();
  }, { passive: false });
}


function init() {
  installMobileZoomGuard();
  bindAuth();
  bindNavigation();
  bindModals();
  bindFolderActions();
  renderAll();
}

function bindAuth() {
  $$(".keypad [data-key]").forEach(btn => {
    btn.addEventListener("click", () => pushPin(btn.dataset.key));
  });

  $("#clearPin").addEventListener("click", () => {
    state.pin = "";
    renderPin();
  });

  $("#backspacePin").addEventListener("click", () => {
    state.pin = state.pin.slice(0, -1);
    renderPin();
  });

  $("#lockBtn").addEventListener("click", lockApp);

  $("#wipeBtn").addEventListener("click", () => {
    $("#wipeInput").value = "";
    $("#wipeMsg").textContent = "";
    $("#wipeModal").classList.add("active");
  });

  $("#wipeCancel").addEventListener("click", () => {
    $("#wipeModal").classList.remove("active");
  });

  $("#wipeConfirm").addEventListener("click", emergencyWipe);

  $("#wipeInput").addEventListener("keydown", e => {
    if (e.key === "Enter") emergencyWipe();
  });
}

function pushPin(num) {
  if (state.pin.length >= REAL_PASSCODE.length) return;
  state.pin += num;
  renderPin();

  if (state.pin.length === 4 && state.pin !== REAL_PASSCODE.slice(0, 4)) {
    setTimeout(() => failAuth(), 90);
    return;
  }

  if (state.pin.length === REAL_PASSCODE.length) {
    if (state.pin === REAL_PASSCODE) passAuth();
    else failAuth();
  }
}

function renderPin() {
  const visibleCount = Math.min(state.pin.length, 4);
  pinDots.forEach((dot, i) => dot.classList.toggle("filled", i < visibleCount));
  authMessage.textContent = state.pin.length >= 4 && REAL_PASSCODE.startsWith(state.pin)
    ? "Verifying…"
    : "Protected session locked";
}

function failAuth() {
  authCard.classList.remove("success");
  authCard.classList.add("error");
  authMessage.textContent = "Incorrect passcode";
  setTimeout(() => {
    state.pin = "";
    renderPin();
    authCard.classList.remove("error");
  }, 650);
}

function passAuth() {
  authCard.classList.remove("error");
  authCard.classList.add("success");
  authMessage.textContent = "Access granted";
  setTimeout(() => {
    state.unlocked = true;
    state.pin = "";
    renderPin();
    authCard.classList.remove("success");
    authScreen.classList.remove("active");
    appScreen.classList.add("active");
    showToast("Vault unlocked");
  }, 350);
}

function lockApp() {
  state.unlocked = false;
  state.currentFolderId = null;
  closeAllModals();
  appScreen.classList.remove("active");
  authScreen.classList.add("active");
}

function emergencyWipe() {
  const input = $("#wipeInput");
  const msg = $("#wipeMsg");

  if (input.value !== REAL_PASSCODE) {
    msg.textContent = "Incorrect passcode";
    $("#wipeModal .mini-auth").classList.add("error");
    setTimeout(() => $("#wipeModal .mini-auth").classList.remove("error"), 450);
    return;
  }

  localStorage.removeItem(STORAGE_KEY);

  state.folders = [];
  state.currentFolderId = null;
  state.pendingFolderId = null;
  state.currentGallery = [];
  state.galleryIndex = 0;
  state.pin = "";

  renderAll();

  $("#wipeModal").classList.remove("active");
  lockApp();

  setTimeout(() => showToast("Vault wiped"), 200);
}

function bindNavigation() {
  $$(".rail-btn").forEach(btn => {
    btn.addEventListener("click", () => setPage(btn.dataset.page));
  });

  $("#quickFolderBtn").addEventListener("click", () => createFolderPrompt("photos"));
  $$(".create-folder").forEach(btn => {
    btn.addEventListener("click", () => createFolderPrompt(btn.dataset.type));
  });
}

function setPage(page) {
  state.activePage = page;
  $$(".rail-btn").forEach(b => b.classList.toggle("active", b.dataset.page === page));
  $$(".page").forEach(p => p.classList.remove("active"));
  $(`#${page}Page`).classList.add("active");

  const labels = { dashboard: "Vault", photos: "Photos", contacts: "Phone", notes: "Notes", links: "Links" };
  $("#pageTitle").textContent = labels[page] || "Vault";
}

function createFolderPrompt(type) {
  const name = prompt(`New ${type} folder name:`);
  if (!name || !name.trim()) return;

  const folder = {
    id: crypto.randomUUID(),
    type,
    name: name.trim(),
    thumbnail: "",
    createdAt: Date.now(),
    items: []
  };

  state.folders.unshift(folder);
  saveVault();
  renderAll();
  showToast("Folder created");
}

function bindFolderActions() {
  $("#addItemBtn").addEventListener("click", openAddItemForm);

  $("#addLinkBtn").addEventListener("click", () => {
    openItemForm("links");
  });

  $("#thumbBtn").addEventListener("click", () => {
    $("#hiddenThumbInput").value = "";
    $("#hiddenThumbInput").click();
  });

  $("#hiddenThumbInput").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    const folder = getCurrentFolder();
    if (!file || !folder) return;

    folder.thumbnail = await compressImage(file, 480, 0.72);
    saveVault();
    renderAll();
    openFolder(folder.id, false);
    showToast("Thumbnail updated");
  });

  $("#renameFolderBtn").addEventListener("click", () => {
    const folder = getCurrentFolder();
    if (!folder) return;
    const name = prompt("Rename folder:", folder.name);
    if (!name || !name.trim()) return;
    folder.name = name.trim();
    saveVault();
    renderAll();
    openFolder(folder.id, false);
  });

  $("#deleteFolderBtn").addEventListener("click", () => {
    const folder = getCurrentFolder();
    if (!folder) return;
    if (!confirm(`Delete "${folder.name}" and everything inside?`)) return;
    state.folders = state.folders.filter(f => f.id !== folder.id);
    saveVault();
    folderModal.classList.remove("active");
    state.currentFolderId = null;
    renderAll();
    showToast("Folder deleted");
  });

  $("#hiddenImageInput").addEventListener("change", handlePhotoUpload);
}

function bindModals() {
  $$(".close-modal").forEach(btn => btn.addEventListener("click", () => folderModal.classList.remove("active")));
  $$(".close-form").forEach(btn => btn.addEventListener("click", () => formModal.classList.remove("active")));

  $("#reauthCancel").addEventListener("click", () => {
    reauthModal.classList.remove("active");
    state.pendingFolderId = null;
    $("#reauthInput").value = "";
  });

  $("#reauthSubmit").addEventListener("click", submitReauth);
  $("#reauthInput").addEventListener("keydown", e => {
    if (e.key === "Enter") submitReauth();
  });

  $("#galleryClose").addEventListener("click", closeGallery);
  $("#galleryPrev").addEventListener("click", () => moveGallery(-1));
  $("#galleryNext").addEventListener("click", () => moveGallery(1));

  let touchStartX = 0;
  $("#galleryModal").addEventListener("touchstart", e => {
    touchStartX = e.changedTouches[0].clientX;
  }, { passive: true });

  $("#galleryModal").addEventListener("touchend", e => {
    const dx = e.changedTouches[0].clientX - touchStartX;
    if (Math.abs(dx) > 45) moveGallery(dx > 0 ? -1 : 1);
  }, { passive: true });
}

function submitReauth() {
  const input = $("#reauthInput");
  const msg = $("#reauthMsg");

  if (input.value === REAL_PASSCODE) {
    const id = state.pendingFolderId;
    state.pendingFolderId = null;
    input.value = "";
    msg.textContent = "";
    reauthModal.classList.remove("active");
    openFolder(id, false);
  } else {
    msg.textContent = "Incorrect passcode";
    $(".mini-auth").classList.add("error");
    setTimeout(() => $(".mini-auth").classList.remove("error"), 450);
  }
}

function requireFolderAuth(folderId) {
  state.pendingFolderId = folderId;
  $("#reauthInput").value = "";
  $("#reauthMsg").textContent = "";
  reauthModal.classList.add("active");
  setTimeout(() => $("#reauthInput").focus(), 150);
}

function openFolder(folderId, needsAuth = true) {
  if (needsAuth) {
    requireFolderAuth(folderId);
    return;
  }

  const folder = state.folders.find(f => f.id === folderId);
  if (!folder) return;

  state.currentFolderId = folderId;
  $("#folderTitle").textContent = folder.name;
  $("#folderTypeLabel").textContent = `${folder.type} folder`;
  renderFolderItems(folder);
  folderModal.classList.add("active");
}

function renderAll() {
  renderFolders("photos", $("#photoFolders"));
  renderFolders("contacts", $("#contactFolders"));
  renderFolders("notes", $("#noteFolders"));
  renderFolders("links", $("#linkFolders"));
  renderStats();
}

function renderFolders(type, container) {
  const folders = state.folders.filter(f => f.type === type);

  if (!folders.length) {
    container.innerHTML = `<div class="empty-state">No folders yet. Tap + Folder to create one.</div>`;
    return;
  }

  container.innerHTML = folders.map(folder => `
    <button class="folder-card" data-folder-id="${folder.id}">
      <div class="folder-thumb">
        ${folder.thumbnail ? `<img src="${folder.thumbnail}" alt="">` : `<span>${folderIcon(folder.type)}</span>`}
      </div>
      <h3>${escapeHTML(folder.name)}</h3>
      <p>${folder.items.length} item${folder.items.length === 1 ? "" : "s"}</p>
    </button>
  `).join("");

  container.querySelectorAll("[data-folder-id]").forEach(card => {
    card.addEventListener("click", () => openFolder(card.dataset.folderId, true));
  });
}

function folderIcon(type) {
  return { photos: "▧", contacts: "☎", notes: "✎", links: "↗" }[type] || "⌂";
}

function renderStats() {
  $("#statFolders").textContent = state.folders.length;
  $("#statPhotos").textContent = state.folders.flatMap(f => f.items).filter(i => i.kind === "photo").length;
  $("#statItems").textContent = state.folders.reduce((n, f) => n + f.items.length, 0);
}

function renderFolderItems(folder) {
  const box = $("#folderItems");

  if (!folder.items.length) {
    box.innerHTML = `<div class="empty-state">Nothing saved here yet.</div>`;
    return;
  }

  box.innerHTML = folder.items.map(item => itemTemplate(item, folder.type)).join("");

  box.querySelectorAll("[data-open-photo]").forEach(btn => {
    btn.addEventListener("click", () => openGallery(btn.dataset.openPhoto));
  });

  box.querySelectorAll("[data-copy-link]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const item = findItem(btn.dataset.copyLink);
      if (!item) return;
      await copyText(item.url);
      showToast("Link copied");
    });
  });

  box.querySelectorAll("[data-edit-item]").forEach(btn => {
    btn.addEventListener("click", () => editItem(btn.dataset.editItem));
  });

  box.querySelectorAll("[data-delete-item]").forEach(btn => {
    btn.addEventListener("click", () => deleteItem(btn.dataset.deleteItem));
  });
}

function itemTemplate(item) {
  if (item.kind === "photo") {
    return `
      <article class="item-card">
        <img class="photo-item" src="${item.data}" alt="${escapeHTML(item.name)}" data-open-photo="${item.id}">
        <h3>${escapeHTML(item.name || "Photo")}</h3>
        <div class="item-actions">
          <button class="secondary-btn" data-open-photo="${item.id}">View</button>
          <button class="secondary-btn" data-edit-item="${item.id}">Rename</button>
          <button class="danger-btn" data-delete-item="${item.id}">Delete</button>
        </div>
      </article>`;
  }

  if (item.kind === "contact") {
    return `
      <article class="item-card">
        <h3>${escapeHTML(item.name || "Contact")}</h3>
        <p>${escapeHTML(item.phone || "")}</p>
        <p>${escapeHTML(item.details || "")}</p>
        <div class="item-actions">
          <button class="secondary-btn" data-edit-item="${item.id}">Edit</button>
          <button class="danger-btn" data-delete-item="${item.id}">Delete</button>
        </div>
      </article>`;
  }

  if (item.kind === "link") {
    return `
      <article class="item-card">
        <h3>${escapeHTML(item.title || "Link")}</h3>
        <p>${escapeHTML(item.url || "")}</p>
        <div class="item-actions">
          <button class="primary-btn" data-copy-link="${item.id}">Copy Link</button>
          <button class="secondary-btn" data-edit-item="${item.id}">Edit</button>
          <button class="danger-btn" data-delete-item="${item.id}">Delete</button>
        </div>
      </article>`;
  }

  return `
    <article class="item-card">
      <h3>${escapeHTML(item.title || "Note")}</h3>
      <p>${escapeHTML(item.body || "")}</p>
      <div class="item-actions">
        <button class="secondary-btn" data-edit-item="${item.id}">Edit</button>
        <button class="danger-btn" data-delete-item="${item.id}">Delete</button>
      </div>
    </article>`;
}

function openAddItemForm() {
  const folder = getCurrentFolder();
  if (!folder) return;

  if (folder.type === "photos") {
    state.pendingPhotoEditId = null;
    $("#hiddenImageInput").value = "";
    $("#hiddenImageInput").click();
    return;
  }

  openItemForm(folder.type);
}

function openItemForm(type, item = null) {
  const isEdit = Boolean(item);
  $("#formTitle").textContent = `${isEdit ? "Edit" : "Add"} ${typeLabel(type)}`;

  const saveText = isEdit ? "Save Changes" : "Save Item";

  if (type === "contacts") {
    $("#dynamicForm").innerHTML = `
      <input id="contactName" class="text-input" placeholder="Name / Label" value="${escapeAttr(item?.name || "")}">
      <input id="contactPhone" class="text-input" placeholder="Phone / Handle / Email" value="${escapeAttr(item?.phone || "")}">
      <textarea id="contactDetails" placeholder="Details">${escapeHTML(item?.details || "")}</textarea>
      <button id="saveDynamicItem" class="primary-btn">${saveText}</button>`;
  } else if (type === "links") {
    $("#dynamicForm").innerHTML = `
      <input id="linkTitle" class="text-input" placeholder="Title" value="${escapeAttr(item?.title || "")}">
      <input id="linkUrl" class="text-input" placeholder="https://example.com" value="${escapeAttr(item?.url || "")}">
      <button id="saveDynamicItem" class="primary-btn">${saveText}</button>`;
  } else {
    $("#dynamicForm").innerHTML = `
      <input id="noteTitle" class="text-input" placeholder="Title" value="${escapeAttr(item?.title || "")}">
      <textarea id="noteBody" placeholder="Write note...">${escapeHTML(item?.body || "")}</textarea>
      <button id="saveDynamicItem" class="primary-btn">${saveText}</button>`;
  }

  $("#saveDynamicItem").addEventListener("click", () => saveDynamicItem(type, item?.id || null));
  formModal.classList.add("active");
}

function typeLabel(type) {
  return { contacts: "Contact", links: "Link", notes: "Note", photos: "Photo" }[type] || "Item";
}

function saveDynamicItem(type, editingId = null) {
  const folder = getCurrentFolder();
  if (!folder) return;

  let payload;
  if (type === "contacts") {
    payload = {
      kind: "contact",
      name: $("#contactName").value.trim(),
      phone: $("#contactPhone").value.trim(),
      details: $("#contactDetails").value.trim()
    };
  } else if (type === "links") {
    payload = {
      kind: "link",
      title: $("#linkTitle").value.trim(),
      url: $("#linkUrl").value.trim()
    };
    if (payload.url && !/^https?:\/\//i.test(payload.url)) payload.url = "https://" + payload.url;
  } else {
    payload = {
      kind: "note",
      title: $("#noteTitle").value.trim(),
      body: $("#noteBody").value.trim()
    };
  }

  if (editingId) {
    const idx = folder.items.findIndex(i => i.id === editingId);
    if (idx > -1) folder.items[idx] = { ...folder.items[idx], ...payload, updatedAt: Date.now() };
  } else {
    folder.items.unshift({ id: crypto.randomUUID(), createdAt: Date.now(), ...payload });
  }

  saveVault();
  renderAll();
  renderFolderItems(folder);
  formModal.classList.remove("active");
  showToast("Saved");
}

async function handlePhotoUpload(e) {
  const file = e.target.files?.[0];
  const folder = getCurrentFolder();
  if (!file || !folder) return;

  showToast("Compressing photo...");
  const data = await compressImage(file, 1400, 0.76);
  const item = {
    id: crypto.randomUUID(),
    kind: "photo",
    name: file.name.replace(/\.[^/.]+$/, ""),
    data,
    createdAt: Date.now()
  };

  folder.items.unshift(item);
  if (!folder.thumbnail) folder.thumbnail = await compressImage(file, 480, 0.68);

  saveVault();
  renderAll();
  renderFolderItems(folder);
  showToast("Photo saved");
}

function editItem(itemId) {
  const folder = getCurrentFolder();
  if (!folder) return;
  const item = folder.items.find(i => i.id === itemId);
  if (!item) return;

  if (item.kind === "photo") {
    const name = prompt("Photo name:", item.name || "Photo");
    if (!name || !name.trim()) return;
    item.name = name.trim();
    saveVault();
    renderFolderItems(folder);
    renderAll();
    return;
  }

  const type = item.kind === "contact" ? "contacts" : item.kind === "link" ? "links" : "notes";
  openItemForm(type, item);
}

function deleteItem(itemId) {
  const folder = getCurrentFolder();
  if (!folder) return;
  if (!confirm("Delete this item?")) return;

  folder.items = folder.items.filter(i => i.id !== itemId);
  saveVault();
  renderAll();
  renderFolderItems(folder);
  showToast("Deleted");
}

function openGallery(photoId) {
  const folder = getCurrentFolder();
  if (!folder) return;

  state.currentGallery = folder.items.filter(i => i.kind === "photo");
  state.galleryIndex = Math.max(0, state.currentGallery.findIndex(i => i.id === photoId));
  renderGallery();
  $("#galleryModal").classList.add("active");
}

function renderGallery() {
  const item = state.currentGallery[state.galleryIndex];
  if (!item) return;
  $("#galleryImage").src = item.data;
  $("#galleryCounter").textContent = `${state.galleryIndex + 1} / ${state.currentGallery.length}`;
}

function moveGallery(dir) {
  if (!state.currentGallery.length) return;
  state.galleryIndex = (state.galleryIndex + dir + state.currentGallery.length) % state.currentGallery.length;
  renderGallery();
}

function closeGallery() {
  $("#galleryModal").classList.remove("active");
  $("#galleryImage").src = "";
}

function getCurrentFolder() {
  return state.folders.find(f => f.id === state.currentFolderId);
}

function findItem(itemId) {
  for (const folder of state.folders) {
    const found = folder.items.find(i => i.id === itemId);
    if (found) return found;
  }
  return null;
}

async function compressImage(file, maxSize = 1200, quality = 0.75) {
  const img = await fileToImage(file);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);

  const ctx = canvas.getContext("2d", { alpha: false });
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  return canvas.toDataURL("image/jpeg", quality);
}

function fileToImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = reject;
    img.src = url;
  });
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const temp = document.createElement("textarea");
    temp.value = text;
    document.body.appendChild(temp);
    temp.select();
    document.execCommand("copy");
    temp.remove();
  }
}

function closeAllModals() {
  $$(".modal").forEach(m => m.classList.remove("active"));
  $("#galleryModal").classList.remove("active");
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 1800);
}

function loadVault() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveVault() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.folders));
  } catch (err) {
    alert("Storage is full. Delete some photos or folders, then try again.");
    console.error(err);
  }
}

function escapeHTML(str = "") {
  return String(str).replace(/[&<>"']/g, s => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  }[s]));
}

function escapeAttr(str = "") {
  return escapeHTML(str).replace(/`/g, "&#096;");
}
