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

function isAdmin() {
  return Boolean(ghToken);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function splitLines(text) {
  return text
    .split(String.fromCharCode(10))
    .map(function(line) { return line.replace(String.fromCharCode(13), '').trim(); })
    .filter(function(line) { return line.length > 0; });
}

async function loadData() {
  const url = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH;
  const res = await fetch(url, { cache: 'no-store' });
  const json = await res.json();

  fileSha = json.sha;
  const content = decodeURIComponent(escape(atob(json.content)));
  appData = JSON.parse(content);

  if (!Array.isArray(appData.tabs)) {
    appData.tabs = [];
  }

  if (appData.tabs.length > 0 && !activeTabId) {
    activeTabId = appData.tabs[0].id;
  }
  render();
}

async function saveData(statusMsg) {
  const statusEl = document.getElementById('statusText');
  statusEl.textContent = statusMsg || 'Сохранение...';

  const contentBase64 = btoa(unescape(encodeURIComponent(JSON.stringify(appData, null, 2))));
  const url = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH;

  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      'Authorization': 'Bearer ' + ghToken,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      message: 'Update game tracker',
      content: contentBase64,
      sha: fileSha
    })
  });

  if (res.ok) {
    const result = await res.json();
    fileSha = result.content.sha;
    statusEl.textContent = 'Сохранено!';
    setTimeout(function() { statusEl.textContent = ''; }, 3000);
  } else {
    statusEl.textContent = '';
    alert('Ошибка сохранения! Проверь права GitHub токена.');
  }
}

function updateGlobalStats() {
  let total = 0;
  let done = 0;
  appData.tabs.forEach(function(tab) {
    if (Array.isArray(tab.games)) {
      total += tab.games.length;
      done += tab.games.filter(function(g) { return g.completed; }).length;
    }
  });
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  document.getElementById('statsText').textContent = 'Общий прогресс: ' + done + ' из ' + total + ' игр';
  document.getElementById('statsPercent').textContent = pct + '%';
  document.getElementById('statsFill').style.width = pct + '%';
}

function render() {
  const admin = isAdmin();
  document.getElementById('adminPanel').classList.toggle('visible', admin);
  document.getElementById('loginBtn').textContent = admin ? 'Выйти' : 'Вход для автора';

  updateGlobalStats();

  const tabsEl = document.getElementById('tabs');
  tabsEl.innerHTML = '';

  appData.tabs.forEach(function(tab) {
    const btn = document.createElement('button');
    btn.className = 'tab' + (tab.id === activeTabId ? ' active' : '');
    const doneCount = tab.games.filter(function(g) { return g.completed; }).length;
    btn.textContent = tab.title + ' (' + doneCount + '/' + tab.games.length + ')';
    btn.onclick = function() {
      activeTabId = tab.id;
      render();
    };
    tabsEl.appendChild(btn);
  });

  const currentTab = appData.tabs.find(function(t) { return t.id === activeTabId; });
  const toolbar = document.getElementById('toolbar');
  const gridEl = document.getElementById('gamesGrid');
  gridEl.innerHTML = '';

  if (appData.tabs.length === 0) {
    toolbar.style.display = 'none';
    return;
  }

  toolbar.style.display = 'flex';
  const tabAdminActions = document.getElementById('tabAdminActions');
  tabAdminActions.style.display = (admin && currentTab) ? 'flex' : 'none';

  const addSingleRow = document.getElementById('addSingleRow');
  if (addSingleRow) {
    addSingleRow.style.display = currentTab ? 'flex' : 'none';
  }

  const searchQuery = document.getElementById('searchInput').value.trim().toLowerCase();
  const isGlobal = document.getElementById('globalSearchCheck').checked;
  const filter = document.getElementById('filterSelect').value;
  const sortMode = document.getElementById('sortSelect').value;

  let items = [];
  if (isGlobal) {
    appData.tabs.forEach(function(tab) {
      tab.games.forEach(function(game, idx) {
        items.push({ game: game, tabId: tab.id, tabTitle: tab.title, gameIndex: idx });
      });
    });
  } else if (currentTab) {
    currentTab.games.forEach(function(game, idx) {
      items.push({ game: game, tabId: currentTab.id, tabTitle: currentTab.title, gameIndex: idx });
    });
  }

  items = items.filter(function(item) {
    const g = item.game;
    if (filter === 'todo' && g.completed) return false;
    if (filter === 'done' && !g.completed) return false;
    if (searchQuery) {
      const hay = [g.name, g.platform, g.year, g.comment].join(' ').toLowerCase();
      if (hay.indexOf(searchQuery) === -1) return false;
    }
    return true;
  });

  if (sortMode !== 'default') {
    items.sort(function(a, b) {
      if (sortMode === 'name_asc') return a.game.name.localeCompare(b.game.name);
      if (sortMode === 'name_desc') return b.game.name.localeCompare(a.game.name);
      const yA = parseInt(a.game.year, 10) || 0;
      const yB = parseInt(b.game.year, 10) || 0;
      if (sortMode === 'year_desc') return yB - yA;
      if (sortMode === 'year_asc') return yA - yB;
      return 0;
    });
  }

  items.forEach(function(item) {
    const game = item.game;
    const card = document.createElement('div');
    card.className = 'card' + (game.completed ? ' completed' : '');

    const metaParts = [];
    if (game.platform) metaParts.push('<span class="meta-tag">' + escapeHtml(game.platform) + '</span>');
    if (game.year) metaParts.push('<span class="meta-tag">' + escapeHtml(game.year) + '</span>');
    if (game.comment) metaParts.push('<span class="comment-indicator" title="Есть комментарий">💬 Заметка</span>');

    const commentOverlayHtml = game.comment
      ? '<div class="comment-overlay"><div class="comment-overlay-title">Комментарий</div><div>' + escapeHtml(game.comment) + '</div></div>'
      : '';

    const completedBadgeHtml = game.completed ? '<div class="completed-badge">✓ ПРОЙДЕНО</div>' : '';
    const tabBadgeHtml = isGlobal ? '<div class="tab-badge">' + escapeHtml(item.tabTitle) + '</div>' : '';

    const actionsHtml = admin ? (
      '<div class="card-actions">' +
        '<button class="icon-btn check-btn" title="Отметить пройденной" onclick="toggleGame('' + item.tabId + '',' + item.gameIndex + ')">✓</button>' +
        '<button class="icon-btn" title="Комментарий" onclick="editComment('' + item.tabId + '',' + item.gameIndex + ')">💬</button>' +
        '<button class="icon-btn" title="Платформа и год" onclick="editMeta('' + item.tabId + '',' + item.gameIndex + ')">📅</button>' +
        '<button class="icon-btn" title="Заменить обложку" onclick="editCover('' + item.tabId + '',' + item.gameIndex + ')">🖼️</button>' +
        '<button class="icon-btn del-btn" title="Удалить игру" onclick="deleteGame('' + item.tabId + '',' + item.gameIndex + ')">🗑️</button>' +
      '</div>'
    ) : '';

    card.innerHTML =
      '<div class="cover-wrap">' +
        completedBadgeHtml +
        tabBadgeHtml +
        commentOverlayHtml +
        '<img src="' + escapeHtml(game.cover) + '" alt="' + escapeHtml(game.name) + '" loading="lazy">' +
      '</div>' +
      '<div class="card-body">' +
        '<div>' +
          '<div class="game-title">' + escapeHtml(game.name) + '</div>' +
          (metaParts.length ? '<div class="game-meta" style="margin-top:5px;">' + metaParts.join('') + '</div>' : '') +
        '</div>' +
        actionsHtml +
      '</div>';

    gridEl.appendChild(card);
  });
}

function getGame(tabId, gameIndex) {
  const tab = appData.tabs.find(function(t) { return t.id === tabId; });
  return tab ? tab.games[gameIndex] : null;
}

window.toggleGame = async function(tabId, gameIndex) {
  const game = getGame(tabId, gameIndex);
  if (!game) return;
  game.completed = !game.completed;
  render();
  await saveData('Обновляем статус...');
};

window.editComment = async function(tabId, gameIndex) {
  const game = getGame(tabId, gameIndex);
  if (!game) return;
  const val = prompt('Комментарий к игре (оставь пустым, чтобы удалить):', game.comment || '');
  if (val !== null) {
    game.comment = val.trim();
    render();
    await saveData('Сохраняем комментарий...');
  }
};

window.editMeta = async function(tabId, gameIndex) {
  const game = getGame(tabId, gameIndex);
  if (!game) return;
  const newPlatform = prompt('Платформа (например: PC, Sega, PS2):', game.platform || '');
  if (newPlatform === null) return;
  const newYear = prompt('Год выпуска (например: 2005):', game.year || '');
  if (newYear === null) return;
  game.platform = newPlatform.trim();
  game.year = newYear.trim();
  render();
  await saveData('Обновляем платформу и год...');
};

window.editCover = async function(tabId, gameIndex) {
  const game = getGame(tabId, gameIndex);
  if (!game) return;
  const newUrl = prompt('Прямая ссылка на новую обложку:', game.cover);
  if (newUrl && newUrl.trim()) {
    game.cover = newUrl.trim();
    render();
    await saveData('Обновляем обложку...');
  }
};

window.deleteGame = async function(tabId, gameIndex) {
  const tab = appData.tabs.find(function(t) { return t.id === tabId; });
  if (!tab || !tab.games[gameIndex]) return;
  if (!confirm('Удалить игру «' + tab.games[gameIndex].name + '» из списка?')) return;
  tab.games.splice(gameIndex, 1);
  render();
  await saveData('Игра удалена...');
};

document.getElementById('renameTabBtn').onclick = async function() {
  const currentTab = appData.tabs.find(function(t) { return t.id === activeTabId; });
  if (!currentTab) return;
  const newTitle = prompt('Новое название списка:', currentTab.title);
  if (newTitle && newTitle.trim()) {
    currentTab.title = newTitle.trim();
    render();
    await saveData('Переименовываем список...');
  }
};

document.getElementById('deleteTabBtn').onclick = async function() {
  const currentTab = appData.tabs.find(function(t) { return t.id === activeTabId; });
  if (!currentTab) return;
  if (!confirm('Точно удалить список «' + currentTab.title + '» целиком?')) return;
  appData.tabs = appData.tabs.filter(function(t) { return t.id !== activeTabId; });
  activeTabId = appData.tabs[0] ? appData.tabs[0].id : null;
  render();
  await saveData('Список удален...');
};

document.getElementById('moveLeftBtn').onclick = async function() {
  const idx = appData.tabs.findIndex(function(t) { return t.id === activeTabId; });
  if (idx > 0) {
    const temp = appData.tabs[idx - 1];
    appData.tabs[idx - 1] = appData.tabs[idx];
    appData.tabs[idx] = temp;
    render();
    await saveData('Порядок вкладок обновлен...');
  }
};

document.getElementById('moveRightBtn').onclick = async function() {
  const idx = appData.tabs.findIndex(function(t) { return t.id === activeTabId; });
  if (idx !== -1 && idx < appData.tabs.length - 1) {
    const temp = appData.tabs[idx + 1];
    appData.tabs[idx + 1] = appData.tabs[idx];
    appData.tabs[idx] = temp;
    render();
    await saveData('Порядок вкладок обновлен...');
  }
};

async function fetchGameInfo(rawName, defaultPlatform) {
  try {
    const res = await fetch(CONFIG.SGDB_PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameName: rawName })
    });
    const data = await res.json();
    return {
      name: rawName,
      cover: data.cover || 'https://placehold.co/600x900/1e1e1e/aaaaaa?text=No+Cover',
      year: data.year || '',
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

document.getElementById('addSingleBtn').onclick = async function() {
  const currentTab = appData.tabs.find(function(t) { return t.id === activeTabId; });
  if (!currentTab) return alert('Сначала выбери или создай список.');

  const nameInput = document.getElementById('singleGameName');
  const platInput = document.getElementById('singleGamePlatform');
  const statusEl = document.getElementById('statusText');

  const gameName = nameInput.value.trim();
  if (!gameName) return alert('Введи название игры');

  const platform = platInput.value.trim() || currentTab.title;
  statusEl.textContent = 'Ищем обложку для «' + gameName + '»...';

  const gameObj = await fetchGameInfo(gameName, platform);
  currentTab.games.push(gameObj);

  nameInput.value = '';
  platInput.value = '';
  render();
  await saveData('Игра добавлена в список!');
};

document.getElementById('uploadBtn').onclick = async function() {
  const title = document.getElementById('tabTitle').value.trim();
  const fileInput = document.getElementById('txtFile');
  const statusEl = document.getElementById('statusText');

  if (!title || !fileInput.files[0]) {
    return alert('Укажи название списка и выбери .txt файл');
  }

  const text = await fileInput.files[0].text();
  const lines = splitLines(text);
  const games = [];

  for (let i = 0; i < lines.length; i++) {
    statusEl.textContent = 'Поиск обложек: ' + (i + 1) + ' из ' + lines.length + ' (' + lines[i] + ')...';
    const gameObj = await fetchGameInfo(lines[i], title);
    games.push(gameObj);
  }

  const newTabId = 'tab_' + Date.now();
  appData.tabs.push({ id: newTabId, title: title, games: games });
  activeTabId = newTabId;

  render();
  await saveData('Сохраняем список в GitHub...');
  document.getElementById('tabTitle').value = '';
  fileInput.value = '';
};

document.getElementById('exportBtn').onclick = function() {
  const dataStr = JSON.stringify(appData, null, 2);
  const blob = new Blob([dataStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const date = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = 'games-backup-' + date + '.json';
  a.click();
  URL.revokeObjectURL(url);
};

document.getElementById('searchInput').oninput = render;
document.getElementById('globalSearchCheck').onchange = render;
document.getElementById('filterSelect').onchange = render;
document.getElementById('sortSelect').onchange = render;

document.getElementById('loginBtn').onclick = function() {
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
