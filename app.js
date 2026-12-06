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
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// 1. Загрузка данных из репозитория
async function loadData() {
  const url = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH;
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();

    fileSha = json.sha;
    const content = decodeURIComponent(escape(atob(json.content)));
    appData = JSON.parse(content);

    if (appData.tabs.length > 0 && !activeTabId) {
      activeTabId = appData.tabs[0].id;
    }
    render();
  } catch (err) {
    console.error('Ошибка загрузки games.json:', err);
    render();
  }
}

// 2. Сохранение в GitHub
async function saveData(statusMsg = 'Сохранение...') {
  const statusEl = document.getElementById('statusText');
  if (statusEl) statusEl.textContent = statusMsg;

  const contentBase64 = btoa(unescape(encodeURIComponent(JSON.stringify(appData, null, 2))));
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
    alert('Ошибка сохранения! Проверь права GitHub токена.');
  }
}

// 3. Общая статистика по всем спискам
function renderGlobalStats() {
  const totalGames = appData.tabs.reduce((sum, tab) => sum + tab.games.length, 0);
  const completedGames = appData.tabs.reduce((sum, tab) => sum + tab.games.filter(g => g.completed).length, 0);
  const percent = totalGames > 0 ? Math.round((completedGames / totalGames) * 100) : 0;

  const statsEl = document.getElementById('globalStats');
  if (!statsEl) return;

  if (totalGames === 0) {
    statsEl.style.display = 'none';
    return;
  }

  statsEl.style.display = 'block';
  statsEl.innerHTML =
    '<div class="stats-header">' +
      '<span>Общий прогресс по всем спискам: <strong>' + completedGames + ' из ' + totalGames + '</strong> (' + percent + '%)</span>' +
      '<span>Списков: ' + appData.tabs.length + '</span>' +
    '</div>' +
    '<div class="progress-bar"><div class="progress-fill" style="width: ' + percent + '%"></div></div>';
}

// 4. Отрисовка интерфейса
function render() {
  const adminPanel = document.getElementById('adminPanel');
  const loginBtn = document.getElementById('loginBtn');
  if (adminPanel) adminPanel.classList.toggle('visible', isAdmin());
  if (loginBtn) loginBtn.textContent = isAdmin() ? 'Выйти' : 'Вход для автора';

  renderGlobalStats();

  const tabsEl = document.getElementById('tabs');
  if (!tabsEl) return;
  tabsEl.innerHTML = '';

  const currentTabIndex = appData.tabs.findIndex(t => t.id === activeTabId);

  appData.tabs.forEach(tab => {
    const btn = document.createElement('button');
    btn.className = 'tab' + (tab.id === activeTabId ? ' active' : '');
    const doneCount = tab.games.filter(g => g.completed).length;
    btn.textContent = tab.title + ' (' + doneCount + '/' + tab.games.length + ')';
    btn.onclick = () => { activeTabId = tab.id; render(); };
    tabsEl.appendChild(btn);
  });

  const currentTab = appData.tabs[currentTabIndex];
  const toolbar = document.getElementById('toolbar');
  const gridEl = document.getElementById('gamesGrid');
  gridEl.innerHTML = '';

  const searchGlobal = document.getElementById('searchGlobalCheckbox')?.checked || false;

  if (!currentTab && !searchGlobal) {
    if (toolbar) toolbar.style.display = 'none';
    return;
  }

  if (toolbar) toolbar.style.display = 'flex';

  const adminTabControls = document.getElementById('adminTabControls');
  if (adminTabControls) {
    adminTabControls.style.display = (isAdmin() && currentTab) ? 'flex' : 'none';
  }

  const moveLeftBtn = document.getElementById('moveTabLeftBtn');
  const moveRightBtn = document.getElementById('moveTabRightBtn');
  if (moveLeftBtn) moveLeftBtn.disabled = currentTabIndex <= 0;
  if (moveRightBtn) moveRightBtn.disabled = currentTabIndex === -1 || currentTabIndex >= appData.tabs.length - 1;

  const filter = document.getElementById('filterSelect')?.value || 'all';
  const sortMode = document.getElementById('sortSelect')?.value || 'default';
  const searchQuery = (document.getElementById('searchInput')?.value || '').trim().toLowerCase();

  let items = [];
  if (searchGlobal && searchQuery) {
    appData.tabs.forEach(tab => {
      tab.games.forEach((game, idx) => {
        items.push({ game, tabId: tab.id, tabTitle: tab.title, originalIndex: idx });
      });
    });
  } else if (currentTab) {
    items = currentTab.games.map((game, idx) => ({
      game,
      tabId: currentTab.id,
      tabTitle: currentTab.title,
      originalIndex: idx
    }));
  }

  items = items.filter(({ game }) => {
    if (filter === 'todo' && game.completed) return false;
    if (filter === 'done' && !game.completed) return false;
    if (searchQuery) {
      const hay = ((game.name || '') + ' ' + (game.comment || '') + ' ' + (game.platform || '') + ' ' + (game.year || '')).toLowerCase();
      if (!hay.includes(searchQuery)) return false;
    }
    return true;
  });

  if (sortMode === 'name_asc') {
    items.sort((a, b) => (a.game.name || '').localeCompare(b.game.name || ''));
  } else if (sortMode === 'name_desc') {
    items.sort((a, b) => (b.game.name || '').localeCompare(a.game.name || ''));
  } else if (sortMode === 'year_desc') {
    items.sort((a, b) => (parseInt(b.game.year) || 0) - (parseInt(a.game.year) || 0));
  } else if (sortMode === 'year_asc') {
    items.sort((a, b) => (parseInt(a.game.year) || 9999) - (parseInt(b.game.year) || 9999));
  }

  items.forEach(({ game, tabId, tabTitle, originalIndex }) => {
    const card = document.createElement('div');
    card.className = 'card' + (game.completed ? ' completed' : '');

    const metaParts = [];
    if (game.platform) metaParts.push(escapeHtml(game.platform));
    if (game.year) metaParts.push(escapeHtml(game.year));
    const metaHtml = metaParts.length > 0 ? '<div class="card-meta">' + metaParts.join(' • ') + '</div>' : '';

    const tabBadgeHtml = (searchGlobal && searchQuery)
      ? '<div class="tab-badge">' + escapeHtml(tabTitle) + '</div>'
      : '';

    const commentHtml = game.comment
      ? '<div class="card-comment">💬 ' + escapeHtml(game.comment) + '</div>'
      : '';

    const adminActionsHtml = isAdmin()
      ? '<div class="actions">' +
          '<button class="icon-btn" title="Платформа и год" onclick="editMeta(\'' + tabId + '\', ' + originalIndex + ')">📅</button>' +
          '<button class="icon-btn" title="Комментарий" onclick="editComment(\'' + tabId + '\', ' + originalIndex + ')">💬</button>' +
          '<button class="icon-btn" title="Заменить обложку" onclick="editCover(\'' + tabId + '\', ' + originalIndex + ')">🖼️</button>' +
          '<button class="icon-btn check-btn" title="Отметить пройденной" onclick="toggleGame(\'' + tabId + '\', ' + originalIndex + ')">✓</button>' +
          '<button class="icon-btn del-btn" title="Удалить игру" onclick="deleteGame(\'' + tabId + '\', ' + originalIndex + ')">🗑️</button>' +
        '</div>'
      : '';

    card.innerHTML =
      '<div class="cover-wrap">' +
        '<img src="' + escapeHtml(game.cover) + '" alt="' + escapeHtml(game.name) + '" loading="lazy">' +
        '<div class="completed-badge">✓ ПРОЙДЕНО</div>' +
        tabBadgeHtml +
      '</div>' +
      '<div class="card-body">' +
        '<div class="card-title">' + escapeHtml(game.name) + '</div>' +
        metaHtml +
        commentHtml +
        adminActionsHtml +
      '</div>';

    gridEl.appendChild(card);
  });
}

function getGame(tabId, gameIndex) {
  const tab = appData.tabs.find(t => t.id === tabId);
  return tab ? tab.games[gameIndex] : null;
}

// 5. Действия админа с играми
window.toggleGame = async (tabId, gameIndex) => {
  const game = getGame(tabId, gameIndex);
  if (!game) return;
  game.completed = !game.completed;
  render();
  await saveData('Обновляем статус...');
};

window.editCover = async (tabId, gameIndex) => {
  const game = getGame(tabId, gameIndex);
  if (!game) return;
  const newUrl = prompt('Вставь прямую ссылку на новую обложку:', game.cover);
  if (newUrl && newUrl.trim()) {
    game.cover = newUrl.trim();
    render();
    await saveData('Обновляем обложку...');
  }
};

window.editComment = async (tabId, gameIndex) => {
  const game = getGame(tabId, gameIndex);
  if (!game) return;
  const newComment = prompt('Комментарий к игре (оставь пустым, чтобы удалить):', game.comment || '');
  if (newComment !== null) {
    game.comment = newComment.trim();
    render();
    await saveData('Сохраняем комментарий...');
  }
};

window.editMeta = async (tabId, gameIndex) => {
  const game = getGame(tabId, gameIndex);
  if (!game) return;
  const newPlatform = prompt('Платформа (например: PC, Sega, PS2, Steam):', game.platform || '');
  if (newPlatform === null) return;
  const newYear = prompt('Год выпуска (например: 2005):', game.year || '');
  if (newYear === null) return;

  game.platform = newPlatform.trim();
  game.year = newYear.trim();
  render();
  await saveData('Обновляем платформу и год...');
};

window.deleteGame = async (tabId, gameIndex) => {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab) return;
  const game = tab.games[gameIndex];
  if (!confirm('Удалить игру «' + game.name + '» из списка?')) return;
  tab.games.splice(gameIndex, 1);
  render();
  await saveData('Игра удалена...');
};

// 6. Управление вкладками (переименование, порядок, удаление)
document.getElementById('renameTabBtn').onclick = async () => {
  const currentTab = appData.tabs.find(t => t.id === activeTabId);
  if (!currentTab) return;
  const newTitle = prompt('Новое название списка:', currentTab.title);
  if (newTitle && newTitle.trim()) {
    currentTab.title = newTitle.trim();
    render();
    await saveData('Список переименован...');
  }
};

document.getElementById('moveTabLeftBtn').onclick = async () => {
  const idx = appData.tabs.findIndex(t => t.id === activeTabId);
  if (idx <= 0) return;
  const temp = appData.tabs[idx - 1];
  appData.tabs[idx - 1] = appData.tabs[idx];
  appData.tabs[idx] = temp;
  render();
  await saveData('Порядок вкладок сохранён...');
};

document.getElementById('moveTabRightBtn').onclick = async () => {
  const idx = appData.tabs.findIndex(t => t.id === activeTabId);
  if (idx === -1 || idx >= appData.tabs.length - 1) return;
  const temp = appData.tabs[idx + 1];
  appData.tabs[idx + 1] = appData.tabs[idx];
  appData.tabs[idx] = temp;
  render();
  await saveData('Порядок вкладок сохранён...');
};

document.getElementById('deleteTabBtn').onclick = async () => {
  if (!confirm('Точно удалить этот список целиком?')) return;
  appData.tabs = appData.tabs.filter(t => t.id !== activeTabId);
  activeTabId = appData.tabs[0]?.id || null;
  render();
  await saveData('Список удален...');
};

// 7. Фильтры, поиск и сортировка
document.getElementById('filterSelect').onchange = render;
document.getElementById('sortSelect').onchange = render;
document.getElementById('searchInput').oninput = render;
document.getElementById('searchGlobalCheckbox').onchange = render;

// 8. Добавление одиночной игры в текущий список
document.getElementById('addSingleBtn').onclick = async () => {
  const currentTab = appData.tabs.find(t => t.id === activeTabId);
  if (!currentTab) return alert('Сначала выбери или создай список!');

  const nameInput = document.getElementById('singleGameName');
  const platformInput = document.getElementById('singleGamePlatform');
  const yearInput = document.getElementById('singleGameYear');
  const statusEl = document.getElementById('statusText');

  const gameName = nameInput.value.trim();
  if (!gameName) return alert('Введи название игры');

  statusEl.textContent = 'Ищем обложку для ' + gameName + '...';
  try {
    const res = await fetch(CONFIG.SGDB_PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameName })
    });
    const gameData = await res.json();
    currentTab.games.push({
      name: gameData.name || gameName,
      cover: gameData.cover,
      platform: platformInput.value.trim() || currentTab.title,
      year: yearInput.value.trim() || gameData.year || '',
      comment: '',
      completed: false
    });
  } catch {
    currentTab.games.push({
      name: gameName,
      cover: 'https://placehold.co/600x900/1e1e1e/ffffff?text=No+Cover',
      platform: platformInput.value.trim() || currentTab.title,
      year: yearInput.value.trim() || '',
      comment: '',
      completed: false
    });
  }

  nameInput.value = '';
  platformInput.value = '';
  yearInput.value = '';
  render();
  await saveData('Игра добавлена!');
};

// 9. Импорт списка из .txt файла
document.getElementById('uploadBtn').onclick = async () => {
  const title = document.getElementById('tabTitle').value.trim();
  const fileInput = document.getElementById('txtFile');
  const statusEl = document.getElementById('statusText');

  if (!title || !fileInput.files[0]) {
    return alert('Укажи название списка и выбери .txt файл');
  }

  const text = await fileInput.files[0].text();
  const lines = text.replace(/\r/g, '').split('\n').map(l => l.trim()).filter(Boolean);
  const games = [];

  for (let i = 0; i < lines.length; i++) {
    statusEl.textContent = 'Поиск обложек: ' + (i + 1) + ' из ' + lines.length + ' (' + lines[i] + ')...';
    try {
      const res = await fetch(CONFIG.SGDB_PROXY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameName: lines[i] })
      });
      const gameData = await res.json();
      games.push({
        name: gameData.name || lines[i],
        cover: gameData.cover,
        platform: title,
        year: gameData.year || '',
        comment: '',
        completed: false
      });
    } catch {
      games.push({
        name: lines[i],
        cover: 'https://placehold.co/600x900/1e1e1e/ffffff?text=No+Cover',
        platform: title,
        year: '',
        comment: '',
        completed: false
      });
    }
  }

  const newTabId = 'tab_' + Date.now();
  appData.tabs.push({ id: newTabId, title, games });
  activeTabId = newTabId;

  render();
  await saveData('Сохраняем список в GitHub...');
  document.getElementById('tabTitle').value = '';
  fileInput.value = '';
};

// 10. Экспорт резервной копии JSON
document.getElementById('exportBtn').onclick = () => {
  const dataStr = JSON.stringify(appData, null, 2);
  const blob = new Blob([dataStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = 'games-backup-' + dateStr + '.json';
  a.click();
  URL.revokeObjectURL(url);
};

// 11. Вход/Выход по GitHub Token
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
