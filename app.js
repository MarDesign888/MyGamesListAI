const CONFIG = {
  GITHUB_USER: 'MarDesign888',
  GITHUB_REPO: 'MyGamesListAI',
  FILE_PATH: 'games.json',
  SGDB_PROXY_URL: 'https://mygameslistai.mario888.workers.dev'
};

let appData = { tabs: [] };
let activeTabId = null;
let fileSha = '';
let ghToken = localStorage.getItem('gh_tracker_token') || '';

const isAdmin = () => Boolean(ghToken);

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// 1. Загрузка данных из репозитория
async function loadData() {
  try {
    const url = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();

    fileSha = json.sha;
    const binary = atob(json.content.replace(/\s/g, ''));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const content = new TextDecoder('utf-8').decode(bytes);
    appData = JSON.parse(content);

    if (!Array.isArray(appData.tabs)) {
      appData.tabs = [];
    }

    if (appData.tabs.length > 0 && !activeTabId) {
      activeTabId = appData.tabs[0].id;
    }
    render();
  } catch (err) {
    console.error('Ошибка загрузки games.json:', err);
  }
}

// 2. Сохранение в GitHub
async function saveData(statusMsg = 'Сохранение...') {
  const statusEl = document.getElementById('statusText');
  if (statusEl) statusEl.textContent = statusMsg;

  const jsonStr = JSON.stringify(appData, null, 2);
  const bytes = new TextEncoder().encode(jsonStr);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const contentBase64 = btoa(binary);

  const url = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH;

  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      'Authorization': 'Bearer ' + ghToken,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      message: 'Update games list',
      content: contentBase64,
      sha: fileSha
    })
  });

  if (res.ok) {
    const result = await res.json();
    fileSha = result.content.sha;
    if (statusEl) {
      statusEl.textContent = 'Сохранено!';
      setTimeout(() => { statusEl.textContent = ''; }, 3000);
    }
  } else {
    if (statusEl) statusEl.textContent = '';
    alert('Ошибка сохранения (' + res.status + ')! Проверь права GitHub токена.');
  }
}

// Обновление общей статистики
function updateGlobalStats() {
  const statsTextEl = document.getElementById('globalStatsText');
  const progressBarEl = document.getElementById('globalProgressBar');
  if (!statsTextEl || !progressBarEl) return;

  let total = 0;
  let done = 0;
  appData.tabs.forEach(tab => {
    if (Array.isArray(tab.games)) {
      total += tab.games.length;
      done += tab.games.filter(g => g.completed).length;
    }
  });

  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  statsTextEl.textContent = 'Общий прогресс: ' + done + ' из ' + total + ' (' + percent + '%)';
  progressBarEl.style.width = percent + '%';
}

// 3. Отрисовка интерфейса
function render() {
  const adminPanel = document.getElementById('adminPanel');
  const loginBtn = document.getElementById('loginBtn');
  if (adminPanel) adminPanel.classList.toggle('visible', isAdmin());
  if (loginBtn) loginBtn.textContent = isAdmin() ? 'Выйти' : 'Вход для автора';

  updateGlobalStats();

  const tabsEl = document.getElementById('tabs');
  if (!tabsEl) return;
  tabsEl.innerHTML = '';

  const globalSearchCheck = document.getElementById('globalSearchCheck');
  const isGlobalSearch = globalSearchCheck ? globalSearchCheck.checked : false;

  appData.tabs.forEach(tab => {
    const btn = document.createElement('button');
    btn.className = 'tab' + (!isGlobalSearch && tab.id === activeTabId ? ' active' : '');
    const doneCount = tab.games.filter(g => g.completed).length;
    btn.textContent = tab.title + ' (' + doneCount + '/' + tab.games.length + ')';
    btn.onclick = () => {
      if (globalSearchCheck) globalSearchCheck.checked = false;
      activeTabId = tab.id;
      render();
    };
    tabsEl.appendChild(btn);
  });

  const currentTabIndex = appData.tabs.findIndex(t => t.id === activeTabId);
  const currentTab = currentTabIndex !== -1 ? appData.tabs[currentTabIndex] : null;
  const toolbar = document.getElementById('toolbar');
  const gridEl = document.getElementById('gamesGrid');
  if (!gridEl) return;
  gridEl.innerHTML = '';

  if (!currentTab && !isGlobalSearch) {
    if (toolbar) toolbar.style.display = 'none';
    return;
  }

  if (toolbar) toolbar.style.display = 'flex';

  const adminTabControls = document.getElementById('adminTabControls');
  if (adminTabControls) {
    adminTabControls.style.display = (isAdmin() && !isGlobalSearch && currentTab) ? 'flex' : 'none';
  }

  const moveLeftBtn = document.getElementById('moveTabLeftBtn');
  const moveRightBtn = document.getElementById('moveTabRightBtn');
  if (moveLeftBtn) moveLeftBtn.disabled = currentTabIndex <= 0;
  if (moveRightBtn) moveRightBtn.disabled = currentTabIndex === -1 || currentTabIndex >= appData.tabs.length - 1;

  const filterSelect = document.getElementById('filterSelect');
  const sortSelect = document.getElementById('sortSelect');
  const searchInput = document.getElementById('searchInput');

  const filter = filterSelect ? filterSelect.value : 'all';
  const sortBy = sortSelect ? sortSelect.value : 'default';
  const query = searchInput ? searchInput.value.trim().toLowerCase() : '';

  let items = [];
  if (isGlobalSearch) {
    appData.tabs.forEach(tab => {
      tab.games.forEach((game, idx) => {
        items.push({ game, idx, tabId: tab.id, tabTitle: tab.title });
      });
    });
  } else if (currentTab) {
    items = currentTab.games.map((game, idx) => ({
      game,
      idx,
      tabId: currentTab.id,
      tabTitle: currentTab.title
    }));
  }

  // Фильтрация
  items = items.filter(item => {
    const g = item.game;
    if (filter === 'todo' && g.completed) return false;
    if (filter === 'done' && !g.completed) return false;
    if (query) {
      const hay = [g.name, g.platform, g.year, g.comment, isGlobalSearch ? item.tabTitle : '']
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  // Сортировка
  if (sortBy === 'name_asc') {
    items.sort((a, b) => a.game.name.localeCompare(b.game.name, 'ru'));
  } else if (sortBy === 'name_desc') {
    items.sort((a, b) => b.game.name.localeCompare(a.game.name, 'ru'));
  } else if (sortBy === 'year_desc') {
    items.sort((a, b) => (parseInt(b.game.year) || 0) - (parseInt(a.game.year) || 0));
  } else if (sortBy === 'year_asc') {
    items.sort((a, b) => (parseInt(a.game.year) || 9999) - (parseInt(b.game.year) || 9999));
  }

  items.forEach(item => {
    const g = item.game;
    const card = document.createElement('div');
    card.className = 'card' + (g.completed ? ' completed' : '');

    const metaParts = [];
    if (g.platform) metaParts.push(escapeHtml(g.platform));
    if (g.year) metaParts.push(escapeHtml(g.year));
    const metaHtml = metaParts.length > 0 ? '<div class="card-meta">' + metaParts.join(' • ') + '</div>' : '';

    const commentHtml = g.comment ? '<div class="card-comment">💬 ' + escapeHtml(g.comment) + '</div>' : '';
    const tabBadgeHtml = isGlobalSearch ? '<div class="tab-badge">' + escapeHtml(item.tabTitle) + '</div>' : '';
    const completedBadgeHtml = g.completed ? '<div class="completed-badge">✓ ПРОЙДЕНО</div>' : '';

    const safeTabId = escapeHtml(item.tabId);
    const adminBtnsHtml = isAdmin() ? (
      '<div class="actions">' +
        '<button class="icon-btn check-btn" title="Отметить пройденной" onclick="toggleGame(\'' + safeTabId + '\', ' + item.idx + ')">✓</button>' +
        '<button class="icon-btn" title="Комментарий" onclick="editComment(\'' + safeTabId + '\', ' + item.idx + ')">💬</button>' +
        '<button class="icon-btn" title="Платформа и год" onclick="editMeta(\'' + safeTabId + '\', ' + item.idx + ')">📅</button>' +
        '<button class="icon-btn" title="Заменить обложку" onclick="editCover(\'' + safeTabId + '\', ' + item.idx + ')">🖼️</button>' +
        '<button class="icon-btn del-btn" title="Удалить игру" onclick="deleteGame(\'' + safeTabId + '\', ' + item.idx + ')">🗑️</button>' +
      '</div>'
    ) : '';

    card.innerHTML =
      '<div class="cover-wrap">' +
        completedBadgeHtml +
        tabBadgeHtml +
        '<img src="' + escapeHtml(g.cover) + '" alt="' + escapeHtml(g.name) + '" loading="lazy">' +
      '</div>' +
      '<div class="card-body">' +
        '<div class="card-title">' + escapeHtml(g.name) + '</div>' +
        metaHtml +
        commentHtml +
        adminBtnsHtml +
      '</div>';

    gridEl.appendChild(card);
  });
}

function getGameRef(tabId, gameIndex) {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab || !tab.games[gameIndex]) return null;
  return { tab, game: tab.games[gameIndex] };
}

// 4. Действия админа над играми
window.toggleGame = async (tabId, gameIndex) => {
  const ref = getGameRef(tabId, gameIndex);
  if (!ref) return;
  ref.game.completed = !ref.game.completed;
  render();
  await saveData('Обновляем статус...');
};

window.editComment = async (tabId, gameIndex) => {
  const ref = getGameRef(tabId, gameIndex);
  if (!ref) return;
  const val = prompt('Комментарий к игре (оставь пустым, чтобы удалить):', ref.game.comment || '');
  if (val !== null) {
    ref.game.comment = val.trim();
    render();
    await saveData('Сохраняем комментарий...');
  }
};

window.editMeta = async (tabId, gameIndex) => {
  const ref = getGameRef(tabId, gameIndex);
  if (!ref) return;
  const newPlatform = prompt('Платформа (например, PC, Sega, PS2):', ref.game.platform || '');
  if (newPlatform === null) return;
  const newYear = prompt('Год выпуска:', ref.game.year || '');
  if (newYear === null) return;

  ref.game.platform = newPlatform.trim();
  ref.game.year = newYear.trim();
  render();
  await saveData('Обновляем данные...');
};

window.editCover = async (tabId, gameIndex) => {
  const ref = getGameRef(tabId, gameIndex);
  if (!ref) return;
  const newUrl = prompt('Вставь прямую ссылку на новую обложку:', ref.game.cover);
  if (newUrl && newUrl.trim()) {
    ref.game.cover = newUrl.trim();
    render();
    await saveData('Обновляем обложку...');
  }
};

window.deleteGame = async (tabId, gameIndex) => {
  const ref = getGameRef(tabId, gameIndex);
  if (!ref) return;
  if (!confirm('Удалить игру «' + ref.game.name + '» из списка?')) return;
  ref.tab.games.splice(gameIndex, 1);
  render();
  await saveData('Игра удалена...');
};

// Действия админа над списками (табами)
const renameTabBtn = document.getElementById('renameTabBtn');
if (renameTabBtn) {
  renameTabBtn.onclick = async () => {
    const currentTab = appData.tabs.find(t => t.id === activeTabId);
    if (!currentTab) return;
    const newTitle = prompt('Новое название списка:', currentTab.title);
    if (newTitle && newTitle.trim()) {
      currentTab.title = newTitle.trim();
      render();
      await saveData('Список переименован...');
    }
  };
}

const moveLeftBtn = document.getElementById('moveTabLeftBtn');
if (moveLeftBtn) {
  moveLeftBtn.onclick = async () => {
    const idx = appData.tabs.findIndex(t => t.id === activeTabId);
    if (idx <= 0) return;
    const temp = appData.tabs[idx - 1];
    appData.tabs[idx - 1] = appData.tabs[idx];
    appData.tabs[idx] = temp;
    render();
    await saveData('Порядок вкладок сохранён...');
  };
}

const moveRightBtn = document.getElementById('moveTabRightBtn');
if (moveRightBtn) {
  moveRightBtn.onclick = async () => {
    const idx = appData.tabs.findIndex(t => t.id === activeTabId);
    if (idx === -1 || idx >= appData.tabs.length - 1) return;
    const temp = appData.tabs[idx + 1];
    appData.tabs[idx + 1] = appData.tabs[idx];
    appData.tabs[idx] = temp;
    render();
    await saveData('Порядок вкладок сохранён...');
  };
}

const deleteTabBtn = document.getElementById('deleteTabBtn');
if (deleteTabBtn) {
  deleteTabBtn.onclick = async () => {
    if (!confirm('Точно удалить этот список целиком?')) return;
    appData.tabs = appData.tabs.filter(t => t.id !== activeTabId);
    activeTabId = appData.tabs[0] ? appData.tabs[0].id : null;
    render();
    await saveData('Список удален...');
  };
}

// События фильтрации и поиска
['filterSelect', 'sortSelect', 'globalSearchCheck'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.onchange = render;
});
const searchInputEl = document.getElementById('searchInput');
if (searchInputEl) searchInputEl.oninput = render;

// Поиск данных одной игры через воркер
async function fetchGameInfo(rawName, defaultPlatform) {
  try {
    const res = await fetch(CONFIG.SGDB_PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameName: rawName })
    });
    const data = await res.json();
    return {
      name: data.name || rawName,
      cover: data.cover || 'https://placehold.co/600x900/1e1e1e/aaaaaa?text=No+Cover',
      year: data.year ? String(data.year) : '',
      platform: defaultPlatform || '',
      comment: '',
      completed: false
    };
  } catch (e) {
    return {
      name: rawName,
      cover: 'https://placehold.co/600x900/1e1e1e/ff5555?text=Error',
      year: '',
      platform: defaultPlatform || '',
      comment: '',
      completed: false
    };
  }
}

// 5. Импорт из .txt файла
const uploadBtn = document.getElementById('uploadBtn');
if (uploadBtn) {
  uploadBtn.onclick = async () => {
    const titleInput = document.getElementById('tabTitle');
    const fileInput = document.getElementById('txtFile');
    const statusEl = document.getElementById('statusText');

    const title = titleInput ? titleInput.value.trim() : '';
    if (!title || !fileInput || !fileInput.files[0]) {
      return alert('Укажи название списка и выбери .txt файл');
    }

    const text = await fileInput.files[0].text();
    const lines = text.split(String.fromCharCode(10)).map(l => l.trim()).filter(Boolean);
    const games = [];

    for (let i = 0; i < lines.length; i++) {
      if (statusEl) statusEl.textContent = 'Поиск обложек: ' + (i + 1) + ' из ' + lines.length + ' (' + lines[i] + ')...';
      const gameObj = await fetchGameInfo(lines[i], title);
      games.push(gameObj);
    }

    const newTabId = 'tab_' + Date.now();
    appData.tabs.push({ id: newTabId, title: title, games: games });
    activeTabId = newTabId;

    render();
    await saveData('Сохраняем список в GitHub...');
    if (titleInput) titleInput.value = '';
    fileInput.value = '';
  };
}

// Добавление одной игры в текущий список
const addSingleGameBtn = document.getElementById('addSingleGameBtn');
if (addSingleGameBtn) {
  addSingleGameBtn.onclick = async () => {
    const currentTab = appData.tabs.find(t => t.id === activeTabId);
    if (!currentTab) return alert('Сначала выбери или создай список!');

    const nameInput = document.getElementById('singleGameName');
    const platformInput = document.getElementById('singleGamePlatform');
    const statusEl = document.getElementById('statusText');

    const rawName = nameInput ? nameInput.value.trim() : '';
    if (!rawName) return alert('Введи название игры');

    const platform = (platformInput && platformInput.value.trim()) ? platformInput.value.trim() : currentTab.title;
    if (statusEl) statusEl.textContent = 'Ищем обложку для «' + rawName + '»...';

    const gameObj = await fetchGameInfo(rawName, platform);
    currentTab.games.push(gameObj);

    render();
    await saveData('Игра добавлена!');
    if (nameInput) nameInput.value = '';
    if (platformInput) platformInput.value = '';
  };
}

// Экспорт резервной копии JSON
const exportBtn = document.getElementById('exportBtn');
if (exportBtn) {
  exportBtn.onclick = () => {
    const jsonStr = JSON.stringify(appData, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const today = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = 'games-backup-' + today + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };
}

// 6. Вход/Выход по GitHub Token
const loginBtn = document.getElementById('loginBtn');
if (loginBtn) {
  loginBtn.onclick = () => {
    if (isAdmin()) {
      localStorage.removeItem('gh_tracker_token');
      ghToken = '';
      render();
    } else {
      const token = prompt('Введи GitHub Token (с правом на запись в репозиторий):');
      if (token && token.trim()) {
        localStorage.setItem('gh_tracker_token', token.trim());
        ghToken = token.trim();
        render();
      }
    }
  };
}

loadData();
