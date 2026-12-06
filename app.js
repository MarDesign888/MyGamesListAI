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

// 1. Загрузка данных из репозитория
async function loadData() {
  const url = `https://api.github.com/repos/${CONFIG.GITHUB_USER}/${CONFIG.GITHUB_REPO}/contents/${CONFIG.FILE_PATH}`;
  const res = await fetch(url, { cache: 'no-store' });
  const json = await res.json();

  fileSha = json.sha;
  const content = decodeURIComponent(escape(atob(json.content)));
  appData = JSON.parse(content);

  if (appData.tabs.length > 0 && !activeTabId) {
    activeTabId = appData.tabs[0].id;
  }
  render();
}

// 2. Сохранение в GitHub
async function saveData(statusMsg = 'Сохранение...') {
  const statusEl = document.getElementById('statusText');
  if (statusEl) statusEl.textContent = statusMsg;

  const contentBase64 = btoa(unescape(encodeURIComponent(JSON.stringify(appData, null, 2))));
  const url = `https://api.github.com/repos/${CONFIG.GITHUB_USER}/${CONFIG.GITHUB_REPO}/contents/${CONFIG.FILE_PATH}`;

  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      'Authorization': `Bearer ${ghToken}`,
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
      setTimeout(() => statusEl.textContent = '', 3000);
    }
  } else {
    alert('Ошибка сохранения! Проверь права GitHub токена.');
  }
}

// Экспорт резервной копии
document.getElementById('exportBtn').onclick = () => {
  const dataStr = JSON.stringify(appData, null, 2);
  const blob = new Blob([dataStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const date = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `games-backup-${date}.json`;
  a.click();
  URL.revokeObjectURL(url);
};

// Обновление общей статистики
function renderGlobalStats() {
  const statsBox = document.getElementById('globalStats');
  if (!appData.tabs || appData.tabs.length === 0) {
    statsBox.style.display = 'none';
    return;
  }

  let totalGames = 0;
  let completedGames = 0;

  appData.tabs.forEach(tab => {
    totalGames += tab.games.length;
    completedGames += tab.games.filter(g => g.completed).length;
  });

  const percent = totalGames > 0 ? Math.round((completedGames / totalGames) * 100) : 0;
  statsBox.style.display = 'flex';
  document.getElementById('statsText').innerHTML =
    `Общий прогресс: <strong>${completedGames} из ${totalGames}</strong> (${percent}%) • Списков: ${appData.tabs.length}`;
  document.getElementById('progressBar').style.width = `${percent}%`;
}

// 3. Отрисовка интерфейса
function render() {
  document.getElementById('adminPanel').classList.toggle('visible', isAdmin());
  document.getElementById('loginBtn').textContent = isAdmin() ? 'Выйти' : 'Вход для автора';

  renderGlobalStats();

  const tabsEl = document.getElementById('tabs');
  tabsEl.innerHTML = '';

  const isGlobalSearch = document.getElementById('globalSearchCheck').checked;

  appData.tabs.forEach(tab => {
    const btn = document.createElement('button');
    btn.className = `tab ${(!isGlobalSearch && tab.id === activeTabId) ? 'active' : ''}`;
    const doneCount = tab.games.filter(g => g.completed).length;
    btn.textContent = `${tab.title} (${doneCount}/${tab.games.length})`;
    btn.onclick = () => {
      document.getElementById('globalSearchCheck').checked = false;
      activeTabId = tab.id;
      render();
    };
    tabsEl.appendChild(btn);
  });

  const currentTabIndex = appData.tabs.findIndex(t => t.id === activeTabId);
  const currentTab = appData.tabs[currentTabIndex];
  const toolbar = document.getElementById('toolbar');
  const gridEl = document.getElementById('gamesGrid');
  const singleGameRow = document.getElementById('singleGameRow');
  gridEl.innerHTML = '';

  if (appData.tabs.length === 0) {
    toolbar.style.display = 'none';
    singleGameRow.style.display = 'none';
    return;
  }

  toolbar.style.display = 'flex';
  singleGameRow.style.display = (isAdmin() && !isGlobalSearch && currentTab) ? 'flex' : 'none';

  const tabAdminActions = document.getElementById('tabAdminActions');
  if (isAdmin() && !isGlobalSearch && currentTab) {
    tabAdminActions.style.display = 'flex';
    document.getElementById('moveTabLeftBtn').disabled = currentTabIndex <= 0;
    document.getElementById('moveTabRightBtn').disabled = currentTabIndex >= appData.tabs.length - 1;
  } else {
    tabAdminActions.style.display = 'none';
  }

  const filter = document.getElementById('filterSelect').value;
  const searchQuery = document.getElementById('searchInput').value.trim().toLowerCase();
  const sortMode = document.getElementById('sortSelect').value;

  // Собираем список игр (либо из текущего таба, либо из всех табов при глобальном поиске)
  let items = [];
  if (isGlobalSearch) {
    appData.tabs.forEach(tab => {
      tab.games.forEach((game, index) => {
        items.push({ game, tabId: tab.id, tabTitle: tab.title, originalIndex: index });
      });
    });
  } else if (currentTab) {
    items = currentTab.games.map((game, index) => ({
      game,
      tabId: currentTab.id,
      tabTitle: currentTab.title,
      originalIndex: index
    }));
  }

  // Фильтрация по статусу и поисковому запросу
  items = items.filter(({ game, tabTitle }) => {
    if (filter === 'todo' && game.completed) return false;
    if (filter === 'done' && !game.completed) return false;
    if (searchQuery) {
      const inName = (game.name || '').toLowerCase().includes(searchQuery);
      const inComment = (game.comment || '').toLowerCase().includes(searchQuery);
      const inPlatform = (game.platform || '').toLowerCase().includes(searchQuery);
      const inTab = isGlobalSearch && (tabTitle || '').toLowerCase().includes(searchQuery);
      return inName || inComment || inPlatform || inTab;
    }
    return true;
  });

  // Сортировка
  if (sortMode === 'name_asc') {
    items.sort((a, b) => (a.game.name || '').localeCompare(b.game.name || '', 'ru'));
  } else if (sortMode === 'name_desc') {
    items.sort((a, b) => (b.game.name || '').localeCompare(a.game.name || '', 'ru'));
  } else if (sortMode === 'year_desc') {
    items.sort((a, b) => (parseInt(b.game.year) || 0) - (parseInt(a.game.year) || 0));
  } else if (sortMode === 'year_asc') {
    items.sort((a, b) => (parseInt(a.game.year) || 9999) - (parseInt(b.game.year) || 9999));
  }

  if (items.length === 0) {
    gridEl.innerHTML = '<div class="empty-msg">Игры не найдены.</div>';
    return;
  }

  items.forEach(({ game, tabId, tabTitle, originalIndex }) => {
    const card = document.createElement('div');
    card.className = `card ${game.completed ? 'completed' : ''}`;

    const metaParts = [];
    if (game.platform) metaParts.push(escapeHtml(game.platform));
    if (game.year) metaParts.push(escapeHtml(String(game.year)));
    const metaText = metaParts.join(' • ');

    card.innerHTML = `
      <div class="cover-wrap">
        ${game.completed ? '<div class="completed-badge">✓ ПРОЙДЕНО</div>' : ''}
        ${isGlobalSearch ? `<div class="tab-badge">${escapeHtml(tabTitle)}</div>` : ''}
        <img src="${game.cover}" alt="${escapeHtml(game.name)}" loading="lazy">
      </div>
      <div class="card-body">
        <div class="card-title">${escapeHtml(game.name)}</div>
        ${metaText ? `<div class="card-meta">${metaText}</div>` : ''}
        ${game.comment ? `<div class="card-comment">${escapeHtml(game.comment)}</div>` : ''}
        ${isAdmin() ? `
          <div class="card-actions">
            <button class="icon-btn check-btn" title="Отметить пройденной" onclick="toggleGame('${tabId}', ${originalIndex})">✓</button>
            <button class="icon-btn" title="Комментарий" onclick="editComment('${tabId}', ${originalIndex})">💬</button>
            <button class="icon-btn" title="Платформа и год" onclick="editMeta('${tabId}', ${originalIndex})">📅</button>
            <button class="icon-btn" title="Заменить обложку" onclick="editCover('${tabId}', ${originalIndex})">🖼️</button>
            <button class="icon-btn del-btn" title="Удалить игру" onclick="deleteGame('${tabId}', ${originalIndex})">🗑️</button>
          </div>
        ` : ''}
      </div>
    `;
    gridEl.appendChild(card);
  });
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getTabById(tabId) {
  return appData.tabs.find(t => t.id === tabId);
}

// 4. Действия админа с играми
window.toggleGame = async (tabId, gameIndex) => {
  const tab = getTabById(tabId);
  if (!tab) return;
  tab.games[gameIndex].completed = !tab.games[gameIndex].completed;
  render();
  await saveData('Обновляем статус...');
};

window.editComment = async (tabId, gameIndex) => {
  const tab = getTabById(tabId);
  if (!tab) return;
  const game = tab.games[gameIndex];
  const newComment = prompt('Комментарий к игре (оставь пустым, чтобы удалить):', game.comment || '');
  if (newComment !== null) {
    game.comment = newComment.trim();
    render();
    await saveData('Сохраняем комментарий...');
  }
};

window.editMeta = async (tabId, gameIndex) => {
  const tab = getTabById(tabId);
  if (!tab) return;
  const game = tab.games[gameIndex];
  const newPlatform = prompt('Платформа (например, Sega, PC, PS2):', game.platform || '');
  if (newPlatform === null) return;
  const newYear = prompt('Год выпуска:', game.year || '');
  if (newYear === null) return;

  game.platform = newPlatform.trim();
  game.year = newYear.trim();
  render();
  await saveData('Обновляем данные...');
};

window.editCover = async (tabId, gameIndex) => {
  const tab = getTabById(tabId);
  if (!tab) return;
  const newUrl = prompt('Вставь прямую ссылку на новую обложку:', tab.games[gameIndex].cover);
  if (newUrl && newUrl.trim()) {
    tab.games[gameIndex].cover = newUrl.trim();
    render();
    await saveData('Обновляем обложку...');
  }
};

window.deleteGame = async (tabId, gameIndex) => {
  const tab = getTabById(tabId);
  if (!tab) return;
  const game = tab.games[gameIndex];
  if (!confirm(`Удалить игру «${game.name}» из списка?`)) return;
  tab.games.splice(gameIndex, 1);
  render();
  await saveData('Игра удалена...');
};

// Перемещение вкладок влево/вправо
document.getElementById('moveTabLeftBtn').onclick = async () => {
  const idx = appData.tabs.findIndex(t => t.id === activeTabId);
  if (idx <= 0) return;
  [appData.tabs[idx - 1], appData.tabs[idx]] = [appData.tabs[idx], appData.tabs[idx - 1]];
  render();
  await saveData('Порядок вкладок обновлен...');
};

document.getElementById('moveTabRightBtn').onclick = async () => {
  const idx = appData.tabs.findIndex(t => t.id === activeTabId);
  if (idx === -1 || idx >= appData.tabs.length - 1) return;
  [appData.tabs[idx], appData.tabs[idx + 1]] = [appData.tabs[idx + 1], appData.tabs[idx]];
  render();
  await saveData('Порядок вкладок обновлен...');
};

// Переименование активного списка
document.getElementById('renameTabBtn').onclick = async () => {
  const currentTab = getTabById(activeTabId);
  if (!currentTab) return;
  const newTitle = prompt('Новое название списка:', currentTab.title);
  if (newTitle && newTitle.trim() && newTitle.trim() !== currentTab.title) {
    currentTab.title = newTitle.trim();
    render();
    await saveData('Список переименован...');
  }
};

// Удаление списка
document.getElementById('deleteTabBtn').onclick = async () => {
  if (!confirm('Точно удалить этот список целиком?')) return;
  appData.tabs = appData.tabs.filter(t => t.id !== activeTabId);
  activeTabId = appData.tabs[0]?.id || null;
  render();
  await saveData('Список удален...');
};

document.getElementById('filterSelect').onchange = render;
document.getElementById('sortSelect').onchange = render;
document.getElementById('searchInput').oninput = render;
document.getElementById('globalSearchCheck').onchange = render;

// Поиск информации об игре через воркер
async function fetchGameInfo(gameName, defaultPlatform) {
  try {
    const res = await fetch(CONFIG.SGDB_PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameName })
    });
    const gameData = await res.json();
    return {
      name: gameData.name || gameName,
      cover: gameData.cover || 'https://placehold.co/600x900/1e1e1e/aaaaaa?text=No+Cover',
      year: gameData.year || '',
      platform: defaultPlatform || '',
      comment: '',
      completed: false
    };
  } catch {
    return {
      name: gameName,
      cover: 'https://placehold.co/600x900/1e1e1e/ff5555?text=Error',
      year: '',
      platform: defaultPlatform || '',
      comment: '',
      completed: false
    };
  }
}

// Добавление одной игры в текущий список
document.getElementById('addSingleGameBtn').onclick = async () => {
  const nameInput = document.getElementById('singleGameName');
  const platformInput = document.getElementById('singleGamePlatform');
  const statusEl = document.getElementById('statusText');
  const currentTab = getTabById(activeTabId);

  const gameName = nameInput.value.trim();
  if (!currentTab || !gameName) {
    return alert('Введи название игры');
  }

  const platform = platformInput.value.trim() || currentTab.title;
  statusEl.textContent = `Ищем обложку для «${gameName}»...`;

  const newGame = await fetchGameInfo(gameName, platform);
  currentTab.games.push(newGame);

  nameInput.value = '';
  render();
  await saveData('Игра добавлена!');
};

// 5. Импорт из .txt файла
document.getElementById('uploadBtn').onclick = async () => {
  const title = document.getElementById('tabTitle').value.trim();
  const fileInput = document.getElementById('txtFile');
  const statusEl = document.getElementById('statusText');

  if (!title || !fileInput.files[0]) {
    return alert('Укажи название списка и выбери .txt файл');
  }

  const text = await fileInput.files[0].text();
  const lines = text.split(/?
/).map(l => l.trim()).filter(Boolean);
  const games = [];

  for (let i = 0; i < lines.length; i++) {
    statusEl.textContent = `Поиск обложек: ${i + 1} из ${lines.length} (${lines[i]})...`;
    const gameObj = await fetchGameInfo(lines[i], title);
    games.push(gameObj);
  }

  const newTabId = 'tab_' + Date.now();
  appData.tabs.push({ id: newTabId, title, games });
  activeTabId = newTabId;
  document.getElementById('globalSearchCheck').checked = false;

  render();
  await saveData('Сохраняем список в GitHub...');
  document.getElementById('tabTitle').value = '';
  fileInput.value = '';
};

// 6. Вход/Выход по GitHub Token
document.getElementById('loginBtn').onclick = () => {
  if (isAdmin()) {
    localStorage.removeItem('gh_tracker_token');
    ghToken = '';
    render();
  } else {
    const token = prompt('Введи GitHub Token:');
    if (token) {
      localStorage.setItem('gh_tracker_token', token.trim());
      ghToken = token.trim();
      render();
    }
  }
};

loadData();
