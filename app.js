const CONFIG = {
  GITHUB_USER: 'MarDesign888',
  GITHUB_REPO: 'MyGamesListAI',
  FILE_PATH: 'games.json',
  SGDB_PROXY_URL: 'https://mygameslistai.mario888.workers.dev'
};

let appData = {
  navLinks: [
    { title: '🎮 Игры', url: 'https://mardesign888.github.io/MyGamesListAI/', active: true }
  ],
  tabs: []
};
let activeTabId = null;
let fileSha = null;
let searchQuery = '';
let statusFilter = 'all';
let sortBy = 'default';
let searchAllTabs = false;
let activeGameplayKey = null;

function getToken() {
  return localStorage.getItem('gh_tracker_token') || '';
}

function isAdmin() {
  return Boolean(getToken());
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function showStatus(msg, isError) {
  const el = document.getElementById('statusMsg');
  if (!el) return;
  el.textContent = msg;
  el.style.color = isError ? '#ff6b6b' : '#4ade80';
  if (msg) {
    setTimeout(() => {
      if (el.textContent === msg) el.textContent = '';
    }, 5000);
  }
}

function toggleAuth() {
  if (isAdmin()) {
    localStorage.removeItem('gh_tracker_token');
    render();
    showStatus('Вы вышли из режима автора', false);
  } else {
    const token = prompt('Вставь GitHub Personal Access Token:');
    if (token && token.trim()) {
      localStorage.setItem('gh_tracker_token', token.trim());
      render();
      showStatus('Вход выполнен', false);
    }
  }
}

async function loadData() {
  try {
    const url = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH + '?t=' + Date.now();
    const headers = { 'Accept': 'application/vnd.github.v3+json' };
    if (getToken()) {
      headers['Authorization'] = 'token ' + getToken();
    }
    const res = await fetch(url, { headers });
    if (res.ok) {
      const json = await res.json();
      fileSha = json.sha;
      const decoded = decodeURIComponent(escape(atob(json.content.replace(/\n/g, ''))));
      const parsed = JSON.parse(decoded);
      if (parsed && Array.isArray(parsed.tabs)) {
        appData.tabs = parsed.tabs;
      }
      if (parsed && Array.isArray(parsed.navLinks) && parsed.navLinks.length > 0) {
        appData.navLinks = parsed.navLinks;
      }
    } else {
      const fallback = await fetch(CONFIG.FILE_PATH + '?t=' + Date.now());
      if (fallback.ok) {
        const parsed = await fallback.json();
        if (parsed && Array.isArray(parsed.tabs)) appData.tabs = parsed.tabs;
        if (parsed && Array.isArray(parsed.navLinks) && parsed.navLinks.length > 0) appData.navLinks = parsed.navLinks;
      }
    }
  } catch (e) {
    console.error('Ошибка загрузки:', e);
  }

  if (appData.tabs.length > 0 && !activeTabId) {
    activeTabId = appData.tabs[0].id;
  }
  render();
}

async function saveData(commitMsg) {
  if (!isAdmin()) {
    alert('Сначала выполни вход для автора!');
    return false;
  }
  showStatus('Сохранение на GitHub...', false);
  try {
    const url = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH;
    const headers = {
      'Authorization': 'token ' + getToken(),
      'Accept': 'application/vnd.github.v3+json',
      'Content-Type': 'application/json'
    };

    if (!fileSha) {
      const checkRes = await fetch(url + '?t=' + Date.now(), { headers });
      if (checkRes.ok) {
        const checkJson = await checkRes.json();
        fileSha = checkJson.sha;
      }
    }

    const contentStr = JSON.stringify(appData, null, 2);
    const encoded = btoa(unescape(encodeURIComponent(contentStr)));

    const body = {
      message: commitMsg || 'Update games tracker',
      content: encoded
    };
    if (fileSha) body.sha = fileSha;

    const putRes = await fetch(url, {
      method: 'PUT',
      headers,
      body: JSON.stringify(body)
    });

    if (!putRes.ok) {
      const errData = await putRes.json().catch(() => ({}));
      throw new Error(errData.message || 'HTTP ' + putRes.status);
    }

    const putJson = await putRes.json();
    if (putJson.content && putJson.content.sha) {
      fileSha = putJson.content.sha;
    }
    showStatus('Сохранено!', false);
    return true;
  } catch (err) {
    console.error(err);
    showStatus('Ошибка сохранения: ' + err.message, true);
    alert('Ошибка сохранения на GitHub: ' + err.message);
    return false;
  }
}

async function fetchGameMeta(gameName) {
  try {
    const res = await fetch(CONFIG.SGDB_PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameName })
    });
    if (!res.ok) throw new Error('Worker HTTP ' + res.status);
    const data = await res.json();
    return {
      name: data.name || gameName,
      cover: data.cover || 'https://placehold.co/600x900/1e1e1e/aaaaaa?text=No+Cover',
      year: data.year || ''
    };
  } catch (e) {
    return {
      name: gameName,
      cover: 'https://placehold.co/600x900/1e1e1e/aaaaaa?text=No+Cover',
      year: ''
    };
  }
}

function renderNav() {
  const navEl = document.getElementById('topNav');
  if (!navEl) return;
  let html = '';
  appData.navLinks.forEach((link, idx) => {
    const isCurrent = link.url && window.location.href.indexOf(link.url.replace(/\/+$/, '')) === 0;
    html += '<div class="nav-item-wrap">';
    html += '<a href="' + escapeHtml(link.url) + '" class="nav-link' + (isCurrent ? ' active' : '') + '">' + escapeHtml(link.title) + '</a>';
    if (isAdmin()) {
      html += '<button type="button" class="nav-del-btn" title="Удалить ссылку" onclick="deleteNavLink(' + idx + ')">×</button>';
    }
    html += '</div>';
  });
  if (isAdmin()) {
    html += '<button type="button" class="nav-add-btn" onclick="addNavLink()">+ В меню</button>';
  }
  navEl.innerHTML = html;
}

async function addNavLink() {
  const title = prompt('Название пункта меню (например: 📚 Книги):');
  if (!title || !title.trim()) return;
  const url = prompt('Ссылка (URL):', 'https://');
  if (!url || !url.trim()) return;
  appData.navLinks.push({ title: title.trim(), url: url.trim() });
  renderNav();
  await saveData('Add navigation link');
}

async function deleteNavLink(idx) {
  if (!confirm('Удалить этот пункт из меню?')) return;
  appData.navLinks.splice(idx, 1);
  renderNav();
  await saveData('Remove navigation link');
}

function renderStats() {
  let total = 0;
  let completed = 0;
  appData.tabs.forEach(tab => {
    total += tab.games.length;
    completed += tab.games.filter(g => g.completed).length;
  });

  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  const textEl = document.getElementById('globalStatsText');
  const pctEl = document.getElementById('globalStatsPercent');
  const barEl = document.getElementById('globalProgressFill');

  if (textEl) textEl.textContent = 'Общий прогресс: ' + completed + ' из ' + total + ' игр';
  if (pctEl) pctEl.textContent = percent + '%';
  if (barEl) barEl.style.width = percent + '%';
}

function render() {
  activeGameplayKey = null;

  const adminPanel = document.getElementById('adminPanel');
  const loginBtn = document.getElementById('loginBtn');
  if (adminPanel) adminPanel.classList.toggle('visible', isAdmin());
  if (loginBtn) loginBtn.textContent = isAdmin() ? 'Выйти' : 'Вход для автора';

  const tabAdminActions = document.getElementById('tabAdminActions');
  if (tabAdminActions) {
    tabAdminActions.style.display = (isAdmin() && appData.tabs.length > 0 && !searchAllTabs) ? 'flex' : 'none';
  }

  renderNav();
  renderStats();
  renderTabs();
  renderGrid();
}

function renderTabs() {
  const container = document.getElementById('tabsContainer');
  if (!container) return;
  container.innerHTML = '';

  appData.tabs.forEach(tab => {
    const doneCount = tab.games.filter(g => g.completed).length;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tab-btn' + (!searchAllTabs && tab.id === activeTabId ? ' active' : '');
    btn.textContent = tab.title + ' (' + doneCount + '/' + tab.games.length + ')';
    btn.onclick = () => {
      searchAllTabs = false;
      const globalCheck = document.getElementById('globalSearchCheck');
      if (globalCheck) globalCheck.checked = false;
      activeTabId = tab.id;
      render();
    };
    container.appendChild(btn);
  });
}

function setGameplayImage(imgEl, key) {
  if (!imgEl) return;
  const gameplayUrl = imgEl.getAttribute('data-gameplay');
  if (!gameplayUrl) return;
  imgEl.src = gameplayUrl;
  imgEl.classList.add('showing-gameplay');
  activeGameplayKey = key;
}

function restoreCoverImage(imgEl) {
  if (!imgEl) return;
  const coverUrl = imgEl.getAttribute('data-cover');
  if (coverUrl) {
    imgEl.src = coverUrl;
  }
  imgEl.classList.remove('showing-gameplay');
}

function restoreAllGameplayImages() {
  document.querySelectorAll('img.showing-gameplay').forEach(img => {
    restoreCoverImage(img);
  });
  activeGameplayKey = null;
}

function renderGrid() {
  const grid = document.getElementById('gamesGrid');
  if (!grid) return;
  grid.innerHTML = '';

  if (appData.tabs.length === 0) {
    grid.innerHTML = '<div class="empty-state">Списков пока нет. Войдите как автор и загрузите первый список игр.</div>';
    return;
  }

  let items = [];
  if (searchAllTabs) {
    appData.tabs.forEach(tab => {
      tab.games.forEach((game, idx) => {
        items.push({ game, tabId: tab.id, tabTitle: tab.title, originalIndex: idx });
      });
    });
  } else {
    const currentTab = appData.tabs.find(t => t.id === activeTabId) || appData.tabs[0];
    if (!currentTab) return;
    activeTabId = currentTab.id;
    currentTab.games.forEach((game, idx) => {
      items.push({ game, tabId: currentTab.id, tabTitle: currentTab.title, originalIndex: idx });
    });
  }

  const q = searchQuery.trim().toLowerCase();
  if (q) {
    items = items.filter(item => {
      const g = item.game;
      return (g.name && g.name.toLowerCase().indexOf(q) !== -1) ||
             (g.comment && g.comment.toLowerCase().indexOf(q) !== -1) ||
             (g.platforms && g.platforms.toLowerCase().indexOf(q) !== -1);
    });
  }

  if (statusFilter === 'completed') {
    items = items.filter(item => Boolean(item.game.completed));
  } else if (statusFilter === 'uncompleted') {
    items = items.filter(item => !item.game.completed);
  }

  if (sortBy === 'name-asc') {
    items.sort((a, b) => (a.game.name || '').localeCompare(b.game.name || '', 'ru'));
  } else if (sortBy === 'name-desc') {
    items.sort((a, b) => (b.game.name || '').localeCompare(a.game.name || '', 'ru'));
  } else if (sortBy === 'year-desc') {
    items.sort((a, b) => (parseInt(b.game.year, 10) || 0) - (parseInt(a.game.year, 10) || 0));
  } else if (sortBy === 'year-asc') {
    items.sort((a, b) => (parseInt(a.game.year, 10) || 9999) - (parseInt(b.game.year, 10) || 9999));
  }

  if (items.length === 0) {
    grid.innerHTML = '<div class="empty-state">Игры по заданным фильтрам не найдены.</div>';
    return;
  }

  items.forEach(item => {
    const { game, tabId, tabTitle, originalIndex } = item;
    const card = document.createElement('div');
    card.className = 'game-card' + (game.completed ? ' completed' : '');

    const hasGameplay = !game.completed && Boolean(game.gameplay && game.gameplay.trim());
    const gameplayKey = tabId + '::' + originalIndex;

    let metaHtml = '';
    if (searchAllTabs) {
      metaHtml += '<span class="meta-badge tab-badge">' + escapeHtml(tabTitle) + '</span>';
    }
    if (game.platforms) {
      metaHtml += '<span class="meta-badge">' + escapeHtml(game.platforms) + '</span>';
    }
    if (game.year) {
      metaHtml += '<span class="meta-badge">' + escapeHtml(game.year) + '</span>';
    }

    let commentBadge = '';
    let commentOverlay = '';
    if (game.comment && game.comment.trim()) {
      commentBadge = '<div class="comment-indicator">💬 Заметка</div>';
      commentOverlay = '<div class="comment-hover-overlay">' + escapeHtml(game.comment.trim()) + '</div>';
    }

    let linkHtml = '';
    if (game.link && game.link.trim()) {
      const cleanUrl = game.link.trim();
      const shortLabel = cleanUrl.replace(/^https?:\/\/(www\.)?/, '').slice(0, 32);
      linkHtml = '<a class="game-link" href="' + escapeHtml(cleanUrl) + '" target="_blank" rel="noopener noreferrer">🔗 ' + escapeHtml(shortLabel) + '</a>';
    }

    let adminButtons = '';
    if (isAdmin()) {
      adminButtons =
        '<div class="actions">' +
          '<button type="button" class="icon-btn" title="Редактировать название" data-action="name" data-tab="' + escapeHtml(tabId) + '" data-idx="' + originalIndex + '">✏️</button>' +
          '<button type="button" class="icon-btn" title="Заменить обложку" data-action="cover" data-tab="' + escapeHtml(tabId) + '" data-idx="' + originalIndex + '">🖼️</button>' +
          '<button type="button" class="icon-btn" title="Скриншот геймплея" data-action="gameplay" data-tab="' + escapeHtml(tabId) + '" data-idx="' + originalIndex + '">🎮</button>' +
          '<button type="button" class="icon-btn" title="Платформа и год" data-action="meta" data-tab="' + escapeHtml(tabId) + '" data-idx="' + originalIndex + '">📅</button>' +
          '<button type="button" class="icon-btn" title="Заметка" data-action="comment" data-tab="' + escapeHtml(tabId) + '" data-idx="' + originalIndex + '">💬</button>' +
          '<button type="button" class="icon-btn" title="Ссылка" data-action="link" data-tab="' + escapeHtml(tabId) + '" data-idx="' + originalIndex + '">🔗</button>' +
          '<button type="button" class="icon-btn danger-btn" title="Удалить игру" data-action="delete" data-tab="' + escapeHtml(tabId) + '" data-idx="' + originalIndex + '">🗑️</button>' +
          '<button type="button" class="icon-btn check-btn" title="Пройдено" data-action="toggle" data-tab="' + escapeHtml(tabId) + '" data-idx="' + originalIndex + '">✓</button>' +
        '</div>';
    }

    card.innerHTML =
      '<div class="cover-wrap' + (hasGameplay ? ' has-gameplay' : '') + '">' +
        '<img src="' + escapeHtml(game.cover) + '" alt="' + escapeHtml(game.name) + '" loading="lazy"' +
          ' data-gameplay-key="' + escapeHtml(gameplayKey) + '"' +
          ' data-cover="' + escapeHtml(game.cover) + '"' +
          (hasGameplay ? ' data-gameplay="' + escapeHtml(game.gameplay.trim()) + '"' : '') +
        '>' +
        (game.completed ? '<div class="completed-badge">✓ ПРОЙДЕНО</div>' : '') +
        commentOverlay +
      '</div>' +
      '<div class="card-info">' +
        '<div class="game-title">' + escapeHtml(game.name) + '</div>' +
        (metaHtml ? '<div class="game-meta">' + metaHtml + '</div>' : '') +
        commentBadge +
        linkHtml +
        adminButtons +
      '</div>';

    if (hasGameplay) {
      const coverWrap = card.querySelector('.cover-wrap');
      const imgEl = coverWrap.querySelector('img');
      coverWrap.addEventListener('click', (e) => {
        e.stopPropagation();
        if (activeGameplayKey === gameplayKey) {
          restoreCoverImage(imgEl);
          activeGameplayKey = null;
        } else {
          restoreAllGameplayImages();
          setGameplayImage(imgEl, gameplayKey);
        }
      });
    }

    grid.appendChild(card);
  });
}

document.addEventListener('click', (e) => {
  const actionBtn = e.target.closest('button[data-action]');
  if (actionBtn) {
    const action = actionBtn.getAttribute('data-action');
    const tabId = actionBtn.getAttribute('data-tab');
    const idx = parseInt(actionBtn.getAttribute('data-idx'), 10);
    if (action === 'name') editGameName(tabId, idx);
    else if (action === 'cover') editCover(tabId, idx);
    else if (action === 'gameplay') editGameplay(tabId, idx);
    else if (action === 'meta') editMeta(tabId, idx);
    else if (action === 'comment') editComment(tabId, idx);
    else if (action === 'link') editLink(tabId, idx);
    else if (action === 'delete') deleteGame(tabId, idx);
    else if (action === 'toggle') toggleGame(tabId, idx);
    return;
  }

  if (activeGameplayKey && !e.target.closest('.cover-wrap.has-gameplay')) {
    restoreAllGameplayImages();
  }
});

function getGameRef(tabId, index) {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab || !tab.games[index]) return null;
  return { tab, game: tab.games[index] };
}

async function toggleGame(tabId, index) {
  const ref = getGameRef(tabId, index);
  if (!ref) return;
  ref.game.completed = !ref.game.completed;
  render();
  await saveData('Toggle completed: ' + ref.game.name);
}

async function editGameName(tabId, index) {
  const ref = getGameRef(tabId, index);
  if (!ref) return;
  const newName = prompt('Новое название игры:', ref.game.name);
  if (newName === null || !newName.trim()) return;
  ref.game.name = newName.trim();
  render();
  await saveData('Rename game: ' + ref.game.name);
}

async function editCover(tabId, index) {
  const ref = getGameRef(tabId, index);
  if (!ref) return;
  const url = prompt('Прямая ссылка на обложку (600x900):', ref.game.cover);
  if (url === null || !url.trim()) return;
  ref.game.cover = url.trim();
  render();
  await saveData('Update cover: ' + ref.game.name);
}

async function editGameplay(tabId, index) {
  const ref = getGameRef(tabId, index);
  if (!ref) return;
  const url = prompt('Прямая ссылка на скриншот геймплея (оставьте пустым, чтобы убрать):', ref.game.gameplay || '');
  if (url === null) return;
  ref.game.gameplay = url.trim();
  render();
  await saveData('Update gameplay screenshot: ' + ref.game.name);
}

async function editMeta(tabId, index) {
  const ref = getGameRef(tabId, index);
  if (!ref) return;
  const plat = prompt('Платформа (например: PC, Sega, PS1):', ref.game.platforms || '');
  if (plat === null) return;
  const yr = prompt('Год выпуска:', ref.game.year || '');
  if (yr === null) return;
  ref.game.platforms = plat.trim();
  ref.game.year = yr.trim();
  render();
  await saveData('Update meta: ' + ref.game.name);
}

async function editComment(tabId, index) {
  const ref = getGameRef(tabId, index);
  if (!ref) return;
  const text = prompt('Заметка к игре (оставьте пустым, чтобы удалить):', ref.game.comment || '');
  if (text === null) return;
  ref.game.comment = text.trim();
  render();
  await saveData('Update comment: ' + ref.game.name);
}

async function editLink(tabId, index) {
  const ref = getGameRef(tabId, index);
  if (!ref) return;
  const link = prompt('Ссылка (прохождение, русификатор и т.д.):', ref.game.link || '');
  if (link === null) return;
  ref.game.link = link.trim();
  render();
  await saveData('Update link: ' + ref.game.name);
}

async function deleteGame(tabId, index) {
  const ref = getGameRef(tabId, index);
  if (!ref) return;
  if (!confirm('Удалить игру «' + ref.game.name + '» из списка?')) return;
  ref.tab.games.splice(index, 1);
  render();
  await saveData('Delete game: ' + ref.game.name);
}

async function addSingleGame() {
  if (!isAdmin()) return;
  const currentTab = appData.tabs.find(t => t.id === activeTabId);
  if (!currentTab) {
    alert('Сначала создайте хотя бы один список!');
    return;
  }
  const nameInput = document.getElementById('singleGameName');
  const platInput = document.getElementById('singleGamePlatform');
  const rawName = nameInput ? nameInput.value.trim() : '';
  const platform = platInput ? platInput.value.trim() : '';

  if (!rawName) {
    alert('Введите название игры!');
    return;
  }

  showStatus('Поиск обложки для «' + rawName + '»...', false);
  const meta = await fetchGameMeta(rawName);
  currentTab.games.push({
    name: meta.name,
    cover: meta.cover,
    gameplay: '',
    year: meta.year,
    platforms: platform || currentTab.title,
    comment: '',
    link: '',
    completed: false
  });

  if (nameInput) nameInput.value = '';
  if (platInput) platInput.value = '';
  render();
  await saveData('Add game: ' + rawName);
}

async function handleTxtUpload() {
  if (!isAdmin()) return;
  const titleInput = document.getElementById('newTabTitle');
  const fileInput = document.getElementById('txtFileInput');
  const title = titleInput ? titleInput.value.trim() : '';
  const file = fileInput && fileInput.files ? fileInput.files[0] : null;

  if (!title) {
    alert('Введите название нового списка!');
    return;
  }
  if (!file) {
    alert('Выберите .txt файл со списком игр!');
    return;
  }

  const text = await file.text();
  const lines = text
    .split('\n')
    .map(l => l.replace(/\r/g, '').trim())
    .filter(l => l.length > 0);

  if (lines.length === 0) {
    alert('Файл пуст!');
    return;
  }

  const newGames = [];
  for (let i = 0; i < lines.length; i++) {
    const gameTitle = lines[i];
    showStatus('Загрузка обложек: ' + (i + 1) + ' из ' + lines.length + ' (' + gameTitle + ')', false);
    const meta = await fetchGameMeta(gameTitle);
    newGames.push({
      name: meta.name,
      cover: meta.cover,
      gameplay: '',
      year: meta.year,
      platforms: title,
      comment: '',
      link: '',
      completed: false
    });
  }

  const newTab = {
    id: 'tab_' + Date.now(),
    title: title,
    games: newGames
  };

  appData.tabs.push(newTab);
  activeTabId = newTab.id;
  if (titleInput) titleInput.value = '';
  if (fileInput) fileInput.value = '';
  render();
  await saveData('Import list: ' + title);
}

async function renameCurrentTab() {
  if (!isAdmin()) return;
  const currentTab = appData.tabs.find(t => t.id === activeTabId);
  if (!currentTab) return;
  const newTitle = prompt('Новое название списка:', currentTab.title);
  if (!newTitle || !newTitle.trim()) return;
  currentTab.title = newTitle.trim();
  render();
  await saveData('Rename list: ' + currentTab.title);
}

async function deleteCurrentTab() {
  if (!isAdmin()) return;
  const idx = appData.tabs.findIndex(t => t.id === activeTabId);
  if (idx === -1) return;
  const tab = appData.tabs[idx];
  if (!confirm('Удалить весь список «' + tab.title + '» (' + tab.games.length + ' игр)?')) return;
  appData.tabs.splice(idx, 1);
  activeTabId = appData.tabs.length > 0 ? appData.tabs[Math.max(0, idx - 1)].id : null;
  render();
  await saveData('Delete list: ' + tab.title);
}

async function moveTab(direction) {
  if (!isAdmin()) return;
  const idx = appData.tabs.findIndex(t => t.id === activeTabId);
  if (idx === -1) return;
  const newIdx = idx + direction;
  if (newIdx < 0 || newIdx >= appData.tabs.length) return;
  const temp = appData.tabs[idx];
  appData.tabs[idx] = appData.tabs[newIdx];
  appData.tabs[newIdx] = temp;
  render();
  await saveData('Reorder tabs');
}

function downloadBackup() {
  const blob = new Blob([JSON.stringify(appData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = 'games-backup-' + dateStr + '.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function onSearchInput() {
  const el = document.getElementById('searchInput');
  searchQuery = el ? el.value : '';
  renderGrid();
}

function onStatusFilterChange() {
  const el = document.getElementById('statusFilter');
  statusFilter = el ? el.value : 'all';
  renderGrid();
}

function onSortChange() {
  const el = document.getElementById('sortSelect');
  sortBy = el ? el.value : 'default';
  renderGrid();
}

function onGlobalSearchToggle() {
  const el = document.getElementById('globalSearchCheck');
  searchAllTabs = el ? el.checked : false;
  render();
}

document.addEventListener('DOMContentLoaded', loadData);
