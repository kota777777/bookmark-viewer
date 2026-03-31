'use strict';

// ---- Icons ----
const ICON_FOLDER   = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`;
const ICON_CHEVRON  = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>`;
const ICON_KEBAB    = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>`;
const ICON_BM_SM    = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>`;
const ICON_RENAME   = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`;
const ICON_DELETE   = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`;
const ICON_EMPTY    = `<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`;

// ---- DOM refs ----
const tabListEl = document.getElementById('tab-list');
const gridEl    = document.getElementById('bookmark-grid');
const searchEl  = document.getElementById('search');
const clearBtn  = document.getElementById('search-clear');
const countEl   = document.getElementById('result-count');

// ---- State ----
let treeData          = [];
let activeTabIndex    = 0;
let searchQuery       = '';
const collapsedFolders = new Set();
let dragState         = null;  // { id, parentId, index }
let menuEl            = null;

// ---- Init ----
function loadBookmarks() {
  chrome.bookmarks.getTree((tree) => {
    const root = tree[0];
    treeData = (root.children || []).filter(n => !n.url);
    renderTabs();
    renderGrid();
  });
}

loadBookmarks();

// ---- Sidebar tabs ----
function renderTabs() {
  tabListEl.innerHTML = '';
  treeData.forEach((folder, i) => {
    const total = countBookmarks(folder);
    const btn = document.createElement('button');
    btn.className = 'tab-btn' + (i === activeTabIndex ? ' active' : '');
    btn.innerHTML = `${ICON_FOLDER}<span>${escapeHtml(normalizeFolderName(folder.title))}</span><span class="tab-count">${total}</span>`;
    btn.addEventListener('click', () => {
      activeTabIndex = i;
      searchEl.value = '';
      searchQuery = '';
      clearBtn.classList.remove('visible');
      renderTabs();
      renderGrid();
    });
    tabListEl.appendChild(btn);
  });
}

// ---- Main grid ----
function renderGrid() {
  gridEl.innerHTML = '';
  hideContextMenu();

  const folder = treeData[activeTabIndex];
  if (!folder) return;

  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    const results = flatSearch(folder, q);
    countEl.textContent = `${results.length} 件`;
    if (results.length === 0) { renderEmpty('一致するブックマークがありません'); return; }
    const grid = buildCardGrid(null);
    results.forEach(n => grid.appendChild(createCard(n)));
    gridEl.appendChild(grid);
  } else {
    countEl.textContent = `${countBookmarks(folder)} 件`;
    renderNodes(folder.children || [], folder.id, gridEl, 0);
  }
}

// ---- Recursive node renderer ----
function renderNodes(nodes, parentId, container, depth) {
  const bookmarks = nodes.filter(n => n.url);
  const folders   = nodes.filter(n => !n.url && Array.isArray(n.children));

  if (bookmarks.length > 0) {
    const grid = buildCardGrid(parentId);
    bookmarks.forEach(n => grid.appendChild(createCard(n)));
    container.appendChild(grid);
  } else if (folders.length === 0) {
    // Empty folder – still a valid drop target
    const grid = buildCardGrid(parentId);
    container.appendChild(grid);
  }

  folders.forEach(f => container.appendChild(createFolderSection(f, depth)));
}

// ---- Card grid (drop zone for empty area) ----
function buildCardGrid(parentId) {
  const grid = document.createElement('div');
  grid.className = 'card-grid';
  if (!parentId) return grid;

  grid.dataset.parentId = parentId;

  grid.addEventListener('dragover', (e) => {
    if (!dragState) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    grid.classList.add('drag-over');
  });
  grid.addEventListener('dragleave', (e) => {
    if (!grid.contains(e.relatedTarget)) grid.classList.remove('drag-over');
  });
  grid.addEventListener('drop', (e) => {
    if (!dragState) return;
    e.preventDefault();
    grid.classList.remove('drag-over');
    if (dragState.id !== parentId) {
      chrome.bookmarks.move(dragState.id, { parentId }, () => loadBookmarks());
    }
    dragState = null;
  });

  return grid;
}

// ---- Bookmark card ----
function createCard(node) {
  const card = document.createElement('div');
  card.className = 'bookmark-card';
  card.draggable = true;
  card.dataset.id = node.id;

  // Favicon
  const faviconSrc = getFaviconUrl(node.url);
  if (faviconSrc) {
    const img = document.createElement('img');
    img.className = 'favicon';
    img.src = faviconSrc;
    img.alt = '';
    img.width = 18;
    img.height = 18;
    img.addEventListener('error', () => img.replaceWith(makeFaviconPH()));
    card.appendChild(img);
  } else {
    card.appendChild(makeFaviconPH());
  }

  // Title link
  const a = document.createElement('a');
  a.className = 'card-title';
  a.href = node.url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.title = node.url;
  a.textContent = node.title;
  card.appendChild(a);

  // Kebab button
  const kebab = document.createElement('button');
  kebab.className = 'kebab-btn';
  kebab.setAttribute('aria-label', 'メニュー');
  kebab.innerHTML = ICON_KEBAB;
  kebab.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); showContextMenu(node, kebab); });
  card.appendChild(kebab);

  // ---- Drag events ----
  card.addEventListener('dragstart', (e) => {
    dragState = { id: node.id, parentId: node.parentId, index: node.index };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', node.id);
    setTimeout(() => card.classList.add('dragging'), 0);
  });

  card.addEventListener('dragend', () => {
    card.classList.remove('dragging');
    clearDropIndicators();
    dragState = null;
  });

  card.addEventListener('dragover', (e) => {
    if (!dragState || dragState.id === node.id) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    clearDropIndicators();
    const { left, width } = card.getBoundingClientRect();
    card.classList.add(e.clientX < left + width / 2 ? 'drop-before' : 'drop-after');
  });

  card.addEventListener('dragleave', (e) => {
    if (!card.contains(e.relatedTarget)) card.classList.remove('drop-before', 'drop-after');
  });

  card.addEventListener('drop', (e) => {
    if (!dragState || dragState.id === node.id) return;
    e.preventDefault();
    e.stopPropagation();
    card.classList.remove('drop-before', 'drop-after');
    const { left, width } = card.getBoundingClientRect();
    const after = e.clientX >= left + width / 2;
    chrome.bookmarks.move(dragState.id, {
      parentId: node.parentId,
      index: after ? node.index + 1 : node.index
    }, () => loadBookmarks());
    dragState = null;
  });

  return card;
}

// ---- Folder section (collapsible) ----
function createFolderSection(folder, depth) {
  const section = document.createElement('div');
  section.className = 'folder-section' + (depth > 0 ? ' nested' : '');

  // Heading
  const heading = document.createElement('div');
  heading.className = 'folder-heading';

  const chevronEl = document.createElement('span');
  chevronEl.className = 'chevron' + (collapsedFolders.has(folder.id) ? '' : ' open');
  chevronEl.innerHTML = ICON_CHEVRON;

  const folderIconEl = document.createElement('span');
  folderIconEl.innerHTML = ICON_FOLDER;

  const nameEl = document.createElement('span');
  nameEl.className = 'folder-name';
  nameEl.textContent = folder.title;

  const cntEl = document.createElement('span');
  cntEl.className = 'folder-count';
  cntEl.textContent = countBookmarks(folder);

  heading.append(chevronEl, folderIconEl, nameEl, cntEl);
  section.appendChild(heading);

  // Content
  const content = document.createElement('div');
  content.className = 'folder-content';
  if (collapsedFolders.has(folder.id)) content.classList.add('collapsed');
  renderNodes(folder.children || [], folder.id, content, depth + 1);
  section.appendChild(content);

  // Toggle collapse on heading click
  heading.addEventListener('click', () => {
    if (collapsedFolders.has(folder.id)) {
      collapsedFolders.delete(folder.id);
      content.classList.remove('collapsed');
      chevronEl.classList.add('open');
    } else {
      collapsedFolders.add(folder.id);
      content.classList.add('collapsed');
      chevronEl.classList.remove('open');
    }
  });

  // Drop onto folder heading → move into folder
  heading.addEventListener('dragover', (e) => {
    if (!dragState) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    clearDropIndicators();
    heading.classList.add('folder-drop-target');
  });
  heading.addEventListener('dragleave', (e) => {
    if (!heading.contains(e.relatedTarget)) heading.classList.remove('folder-drop-target');
  });
  heading.addEventListener('drop', (e) => {
    if (!dragState) return;
    e.preventDefault();
    e.stopPropagation();
    heading.classList.remove('folder-drop-target');
    chrome.bookmarks.move(dragState.id, { parentId: folder.id }, () => loadBookmarks());
    dragState = null;
  });

  return section;
}

// ---- Context menu ----
function showContextMenu(node, anchor) {
  hideContextMenu();

  menuEl = document.createElement('div');
  menuEl.className = 'context-menu';

  const renameBtn = document.createElement('button');
  renameBtn.className = 'context-menu-item';
  renameBtn.innerHTML = `${ICON_RENAME}<span>名前を変更</span>`;
  renameBtn.addEventListener('click', () => { hideContextMenu(); startInlineRename(node); });

  const sep = document.createElement('div');
  sep.className = 'context-menu-sep';

  const deleteBtn = document.createElement('button');
  deleteBtn.className = 'context-menu-item danger';
  deleteBtn.innerHTML = `${ICON_DELETE}<span>削除</span>`;
  deleteBtn.addEventListener('click', () => {
    hideContextMenu();
    if (confirm(`「${node.title}」を削除しますか？`)) {
      chrome.bookmarks.remove(node.id, () => loadBookmarks());
    }
  });

  menuEl.append(renameBtn, sep, deleteBtn);
  document.body.appendChild(menuEl);

  // Position
  const r = anchor.getBoundingClientRect();
  const mw = 168, mh = 90;
  let top  = r.bottom + 4;
  let left = r.right - mw;
  if (top + mh > window.innerHeight) top = r.top - mh - 4;
  if (left < 8) left = 8;
  menuEl.style.cssText = `top:${top}px;left:${left}px`;

  setTimeout(() => document.addEventListener('click', hideContextMenu, { once: true }), 0);
}

function hideContextMenu() {
  if (menuEl) { menuEl.remove(); menuEl = null; }
}

// ---- Inline rename ----
function startInlineRename(node) {
  const card = document.querySelector(`.bookmark-card[data-id="${CSS.escape(node.id)}"]`);
  if (!card) return;
  const titleEl = card.querySelector('.card-title');
  if (!titleEl) return;

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'rename-input';
  input.value = node.title;

  let done = false;
  const commit = () => {
    if (done) return; done = true;
    const t = input.value.trim();
    if (t && t !== node.title) {
      chrome.bookmarks.update(node.id, { title: t }, () => loadBookmarks());
    } else {
      input.replaceWith(titleEl);
    }
  };
  const cancel = () => { if (done) return; done = true; input.replaceWith(titleEl); };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter')  { e.preventDefault(); commit(); }
    if (e.key === 'Escape') { e.preventDefault(); cancel(); }
    e.stopPropagation();
  });
  input.addEventListener('blur', commit);

  titleEl.replaceWith(input);
  input.focus();
  input.select();
}

// ---- Utilities ----
function clearDropIndicators() {
  document.querySelectorAll('.drop-before, .drop-after').forEach(el => el.classList.remove('drop-before', 'drop-after'));
  document.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
  document.querySelectorAll('.folder-drop-target').forEach(el => el.classList.remove('folder-drop-target'));
}

function flatSearch(folder, q) {
  const res = [];
  (function walk(nodes) {
    for (const n of nodes) {
      if (n.url) {
        if (n.title.toLowerCase().includes(q) || n.url.toLowerCase().includes(q)) res.push(n);
      } else if (n.children) walk(n.children);
    }
  })(folder.children || []);
  return res;
}

function countBookmarks(node) {
  if (node.url) return 1;
  return (node.children || []).reduce((s, c) => s + countBookmarks(c), 0);
}

function normalizeFolderName(t) {
  return ({ 'Bookmarks bar': 'ブックマークバー', 'Other bookmarks': 'その他', 'Mobile bookmarks': 'モバイル' })[t] || t || 'その他';
}

function getFaviconUrl(url) {
  try { return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(new URL(url).origin)}&sz=16`; }
  catch { return ''; }
}

function makeFaviconPH() {
  const s = document.createElement('span');
  s.className = 'favicon-placeholder';
  s.innerHTML = ICON_BM_SM;
  return s;
}

function renderEmpty(msg) {
  gridEl.innerHTML = `<div class="empty-msg">${ICON_EMPTY}<span>${escapeHtml(msg)}</span></div>`;
}

function escapeHtml(s) {
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ---- Search ----
searchEl.addEventListener('input', () => {
  searchQuery = searchEl.value.trim();
  clearBtn.classList.toggle('visible', searchQuery.length > 0);
  renderGrid();
});
searchEl.addEventListener('keydown', (e) => { if (e.key === 'Escape') clearSearch(); });
clearBtn.addEventListener('click', clearSearch);

function clearSearch() {
  searchEl.value = '';
  searchQuery = '';
  clearBtn.classList.remove('visible');
  renderGrid();
  searchEl.focus();
}
