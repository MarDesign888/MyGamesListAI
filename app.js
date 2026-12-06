const CONFIG = {
  GITHUB_USER: 'MarDesign888',
  GITHUB_REPO: 'MyGamesListAI',
  FILE_PATH: 'games.json',
  SGDB_PROXY_URL: 'https://mygameslistai.mario888.workers.dev'
};

let appData = { navLinks: [], tabs: [] };
let activeTabId = null;
let fileSha = '';
let ghToken = localStorage.getItem('gh_tracker_token') || '';
let gameplayPreviewSet = new Set();

const isAdmin = () => Boolean(ghToken);

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

// 1. Загрузка данных
async function loadData() {
  const url = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH;
  const res = await fetch(url, { cache: 'no-store' });
  const json = await res.json();

  fileSha = json.sha;
  const content = decodeURIComponent(escape(atob(json.content)));
  appData = JSON.parse(content);

  if (!Array.isArray(appData.tabs)) appData.tabs = [];
  if (!Array.isArray(appData.navLinks)) {
    appData.navLinks = [
      { title: '🎮 Игры', url: 'https://mardesign888.github.io/MyGamesListAI/', active: true }
    ];
  }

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
  const url = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH;

  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      'Authorization': 'Bearer ' + ghToken,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      message: 'Update games tracker',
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
    alert('Ошибка сохранения! Проверь права GitHub токена.');
  }
}

// 3. Отрисовка верхнего меню навигации
function renderNav() {
  const navEl = document.getElementById('topNav');
  navEl.innerHTML = '';

  appData.navLinks.forEach((link, idx) => {
    const wrap = document.createElement('div');
    wrap.className = 'nav-item-wrap';

    const a = document.createElement('a');
    a.className = 'nav-link' + (link.active ? ' active' : '');
    a.href = link.url;
    a.textContent = link.title;
    if (!link.active) {
      a.target = '_blank';
      a.rel = 'noopener';
    }
    wrap.appendChild(a);

    if (isAdmin()) {
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'nav-admin-btn';
      editBtn.title = 'Редактировать пункт меню';
      editBtn.textContent = '✏️';
      editBtn.onclick = () => editNavLink(idx);
      wrap.appendChild(editBtn);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'nav-admin-btn';
      delBtn.title = 'Удалить пункт меню';
      delBtn.textContent = '×';
      delBtn.onclick = () => deleteNavLink(idx);
      wrap.appendChild(delBtn);
    }

    navEl.appendChild(wrap);
  });

  if (isAdmin()) {
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'add-nav-btn';
    addBtn.textContent = '+ Добавить ссылку';
    addBtn.onclick = addNavLink;
    navEl.appendChild(addBtn);
  }
}

async function addNavLink() {
  const title = prompt('Название пункта меню (например, 📚 Книги или 🎬 Фильмы):');
  if (!title || !title.trim()) return;
  const url = prompt('Вставь ссылку (URL) на трекер:');
  if (!url || !url.trim()) return;

  appData.navLinks.push({ title: title.trim(), url: url.trim(), active: false });
  render();
  await saveData('Меню обновлено...');
}

async function editNavLink(idx) {
  const item = appData.navLinks[idx];
  const newTitle = prompt('Новое название пункта меню:', item.title);
  if (newTitle === null || !newTitle.trim()) return;
  const newUrl = prompt('Новая ссылка (URL):', item.url);
  if (newUrl === null || !newUrl.trim()) return;

  item.title = newTitle.trim();
  item.url = newUrl.trim();
  render();
  await saveData('Пункт меню обновлён...');
}

async function deleteNavLink(idx) {
  if (!confirm('Удалить пункт «' + appData.navLinks[idx].title + '» из меню?')) return;
  appData.navLinks.splice(idx, 1);
  render();
  await saveData('Пункт меню удалён...');
}

// 4. Общий прогресс
function renderOverallProgress() {
  let total = 0;
  let done = 0;
  appData.tabs.forEach(t => {
    total += t.games.length;
    done += t.games.filter(g => g.completed).length;
  });
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  document.getElementById('overallText').textContent = 'Общий прогресс: ' + done + ' из ' + total + ' игр';
  document.getElementById('overallPercent').textContent = percent + '%';
  document.getElementById('overallBar').style.width = percent + '%';
}

// 5. Основная отрисовка
function render() {
  document.getElementById('adminPanel').classList.toggle('visible', isAdmin());
  document.getElementById('loginBtn').textContent = isAdmin() ? 'Выйти' : 'Вход для автора';

  renderNav();
  renderOverallProgress();

  const tabsEl = document.getElementById('tabs');
  tabsEl.innerHTML = '';

  appData.tabs.forEach(tab => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tab' + (tab.id === activeTabId ? ' active' : '');
    const doneCount = tab.games.filter(g => g.completed).length;
    btn.textContent = tab.title + ' (' + doneCount + '/' + tab.games.length + ')';
    btn.onclick = () => { activeTabId = tab.id; render(); };
    tabsEl.appendChild(btn);
  });

  const toolbar = document.getElementById('toolbar');
  const gridEl = document.getElementById('gamesGrid');
  gridEl.innerHTML = '';

  if (appData.tabs.length === 0) {
    toolbar.style.display = 'none';
    return;
  }

  toolbar.style.display = 'flex';
  document.getElementById('tabAdminActions').style.display = isAdmin() ? 'flex' : 'none';

  const searchQuery = document.getElementById('searchInput').value.trim().toLowerCase();
  const isGlobal = document.getElementById('globalSearchCheck').checked;
  const filter = document.getElementById('filterSelect').value;
  const sortMode = document.getElementById('sortSelect').value;

  let items = [];
  if (isGlobal && searchQuery) {
    appData.tabs.forEach(tab => {
      tab.games.forEach((game, idx) => {
        items.push({ game, tabId: tab.id, tabTitle: tab.title, gameIndex: idx });
      });
    });
  } else {
    const currentTab = appData.tabs.find(t => t.id === activeTabId) || appData.tabs[0];
    if (!currentTab) return;
    currentTab.games.forEach((game, idx) => {
      items.push({ game, tabId: currentTab.id, tabTitle: currentTab.title, gameIndex: idx });
    });
  }

  // Фильтрация
  items = items.filter(({ game }) => {
    if (filter === 'todo' && game.completed) return false;
    if (filter === 'done' && !game.completed) return false;
    if (searchQuery) {
      const hay = [game.name, game.comment, game.platform, game.year].filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(searchQuery)) return false;
    }
    return true;
  });

  // Сортировка
  if (sortMode === 'name_asc') {
    items.sort((a, b) => a.game.name.localeCompare(b.game.name));
  } else if (sortMode === 'name_desc') {
    items.sort((a, b) => b.game.name.localeCompare(a.game.name));
  } else if (sortMode === 'year_desc') {
    items.sort((a, b) => (parseInt(b.game.year) || 0) - (parseInt(a.game.year) || 0));
  } else if (sortMode === 'year_asc') {
    items.sort((a, b) => (parseInt(a.game.year) || 9999) - (parseInt(b.game.year) || 9999));
  }

  items.forEach(({ game, tabId, tabTitle, gameIndex }) => {
    const cardKey = tabId + '_' + gameIndex;
    const hasGameplay = Boolean(game.gameplay && game.gameplay.trim());
    const showGameplay = !game.completed && hasGameplay && gameplayPreviewSet.has(cardKey);
    const displayImg = showGameplay ? game.gameplay : game.cover;
    const canToggleImg = !game.completed && hasGameplay;

    const card = document.createElement('div');
    card.className = 'card' + (game.completed ? ' completed' : '');

    let metaHtml = '';
    if (game.platform || game.year) {
      metaHtml += '<div class="game-meta">';
      if (game.platform) metaHtml += '<span class="meta-tag">' + escapeHtml(game.platform) + '</span>';
      if (game.year) metaHtml += '<span class="meta-tag">' + escapeHtml(game.year) + '</span>';
      metaHtml += '</div>';
    }

    const noteHtml = game.comment ? '<div class="note-indicator">💬 Заметка</div>' : '';
    const linkHtml = game.link
      ? '<a class="game-link" href="' + escapeHtml(game.link) + '" target="_blank" rel="noopener">🔗 ' + escapeHtml(game.link) + '</a>'
      : '';

    const adminBtns = isAdmin() ? (
      '<div class="card-actions">' +
        '<button type="button" class="icon-btn check-btn" title="Отметить пройденной" onclick="toggleGame(\'' + tabId + '\', ' + gameIndex + ')">✓</button>' +
        '<button type="button" class="icon-btn" title="Редактировать название" onclick="editTitle(\'' + tabId + '\', ' + gameIndex + ')">✏️</button>' +
        '<button type="button" class="icon-btn" title="Заменить обложку" onclick="editCover(\'' + tabId + '\', ' + gameIndex + ')">🖼️</button>' +
        '<button type="button" class="icon-btn" title="Скриншот геймплея" onclick="editGameplay(\'' + tabId + '\', ' + gameIndex + ')">🎮</button>' +
        '<button type="button" class="icon-btn" title="Заметка при наведении" onclick="editComment(\'' + tabId + '\', ' + gameIndex + ')">💬</button>' +
        '<button type="button" class="icon-btn" title="Добавить ссылку" onclick="editLink(\'' + tabId + '\', ' + gameIndex + ')">🔗</button>' +
        '<button type="button" class="icon-btn" title="Платформа и год" onclick="editMeta(\'' + tabId + '\', ' + gameIndex + ')">📅</button>' +
        '<button type="button" class="icon-btn del-btn" title="Удалить игру" onclick="deleteGame(\'' + tabId + '\', ' + gameIndex + ')">🗑️</button>' +
      '</div>'
    ) : '';

    card.innerHTML =
      '<div class="cover-wrap' + (canToggleImg ? ' clickable' : '') + '"' +
        (canToggleImg ? ' onclick="toggleGameplayPreview(\'' + cardKey + '\')" title="Нажми, чтобы переключить обложку / геймплей"' : '') + '>' +
        (game.completed ? '<div class="badge-completed">✓ ПРОЙДЕНО</div>' : '') +
        (showGameplay ? '<div class="badge-gameplay">🎮 ГЕЙМПЛЕЙ</div>' : '') +
        (isGlobal && searchQuery ? '<div class="badge-tab">' + escapeHtml(tabTitle) + '</div>' : '') +
        (game.comment ? '<div class="comment-overlay">' + escapeHtml(game.comment) + '</div>' : '') +
        '<img src="' + escapeHtml(displayImg) + '" alt="' + escapeHtml(game.name) + '" loading="lazy">' +
      '</div>' +
      '<div class="card-body">' +
        '<div>' +
          '<div class="game-title">' + escapeHtml(game.name) + '</div>' +
          metaHtml +
          noteHtml +
          linkHtml +
        '</div>' +
        adminBtns +
      '</div>';

    gridEl.appendChild(card);
  });
}

// 6. Действия с карточками
window.toggleGameplayPreview = (cardKey) => {
  if (gameplayPreviewSet.has(cardKey)) {
    gameplayPreviewSet.delete(cardKey);
  } else {
    gameplayPreviewSet.add(cardKey);
  }
  render();
};

window.toggleGame = async (tabId, gameIndex) => {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab) return;
  tab.games[gameIndex].completed = !tab.games[gameIndex].completed;
  render();
  await saveData('Статус обновлён...');
};

window.editTitle = async (tabId, gameIndex) => {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab) return;
  const newName = prompt('Новое название игры:', tab.games[gameIndex].name);
  if (newName !== null && newName.trim()) {
    tab.games[gameIndex].name = newName.trim();
    render();
    await saveData('Название обновлено...');
  }
};

window.editCover = async (tabId, gameIndex) => {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab) return;
  const newUrl = prompt('Вставь прямую ссылку на обложку:', tab.games[gameIndex].cover);
  if (newUrl !== null && newUrl.trim()) {
    tab.games[gameIndex].cover = newUrl.trim();
    render();
    await saveData('Обложка обновлена...');
  }
};

window.editGameplay = async (tabId, gameIndex) => {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab) return;
  const current = tab.games[gameIndex].gameplay || '';
  const newUrl = prompt('Вставь ссылку на скриншот геймплея (оставь пустым, чтобы убрать):', current);
  if (newUrl !== null) {
    tab.games[gameIndex].gameplay = newUrl.trim();
    render();
    await saveData('Скриншот геймплея обновлён...');
  }
};

window.editComment = async (tabId, gameIndex) => {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab) return;
  const current = tab.games[gameIndex].comment || '';
  const newComment = prompt('Заметка к игре (появится при наведении на обложку):', current);
  if (newComment !== null) {
    tab.games[gameIndex].comment = newComment.trim();
    render();
    await saveData('Заметка сохранена...');
  }
};

window.editLink = async (tabId, gameIndex) => {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab) return;
  const current = tab.games[gameIndex].link || '';
  const newLink = prompt('Вставь ссылку для карточки (оставь пустым, чтобы удалить):', current);
  if (newLink !== null) {
    tab.games[gameIndex].link = newLink.trim();
    render();
    await saveData('Ссылка сохранена...');
  }
};

window.editMeta = async (tabId, gameIndex) => {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab) return;
  const game = tab.games[gameIndex];
  const newPlatform = prompt('Платформа (например, PC, Sega, PS2):', game.platform || '');
  if (newPlatform === null) return;
  const newYear = prompt('Год выпуска:', game.year || '');
  if (newYear === null) return;

  game.platform = newPlatform.trim();
  game.year = newYear.trim();
  render();
  await saveData('Данные обновлены...');
};

window.deleteGame = async (tabId, gameIndex) => {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab) return;
  if (!confirm('Удалить игру «' + tab.games[gameIndex].name + '» из списка?')) return;
  tab.games.splice(gameIndex, 1);
  render();
  await saveData('Игра удалена...');
};

// 7. Управление списками (вкладками)
document.getElementById('renameTabBtn').onclick = async () => {
  const tab = appData.tabs.find(t => t.id === activeTabId);
  if (!tab) return;
  const newTitle = prompt('Новое название списка:', tab.title);
  if (newTitle !== null && newTitle.trim()) {
    tab.title = newTitle.trim();
    render();
    await saveData('Список переименован...');
  }
};

document.getElementById('deleteTabBtn').onclick = async () => {
  const tab = appData.tabs.find(t => t.id === activeTabId);
  if (!tab) return;
  if (!confirm('Точно удалить список «' + tab.title + '» целиком?')) return;
  appData.tabs = appData.tabs.filter(t => t.id !== activeTabId);
  activeTabId = appData.tabs[0] ? appData.tabs[0].id : null;
  render();
  await saveData('Список удалён...');
};

document.getElementById('moveTabLeftBtn').onclick = async () => {
  const idx = appData.tabs.findIndex(t => t.id === activeTabId);
  if (idx > 0) {
    const temp = appData.tabs[idx - 1];
    appData.tabs[idx - 1] = appData.tabs[idx];
    appData.tabs[idx] = temp;
    render();
    await saveData('Порядок вкладок сохранён...');
  }
};

document.getElementById('moveTabRightBtn').onclick = async () => {
  const idx = appData.tabs.findIndex(t => t.id === activeTabId);
  if (idx !== -1 && idx < appData.tabs.length - 1) {
    const temp = appData.tabs[idx + 1];
    appData.tabs[idx + 1] = appData.tabs[idx];
    appData.tabs[idx] = temp;
    render();
    await saveData('Порядок вкладок сохранён...');
  }
};

// 8. Поиск информации об игре через воркер
async function fetchGameInfo(gameName, fallbackPlatform) {
  try {
    const res = await fetch(CONFIG.SGDB_PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameName })
    });
    const data = await res.json();
    return {
      name: data.name || gameName,
      cover: data.cover || 'https://placehold.co/600x900/1e1e1e/aaaaaa?text=No+Cover',
      gameplay: '',
      comment: '',
      link: '',
      platform: fallbackPlatform || '',
      year: data.year ? String(data.year) : '',
      completed: false
    };
  } catch {
    return {
      name: gameName,
      cover: 'https://placehold.co/600x900/1e1e1e/ff5555?text=Error',
      gameplay: '',
      comment: '',
      link: '',
      platform: fallbackPlatform || '',
      year: '',
      completed: false
    };
  }
}

// 9. Добавление одной игры в активный список
document.getElementById('addSingleGameBtn').onclick = async () => {
  const nameInput = document.getElementById('singleGameName');
  const platInput = document.getElementById('singleGamePlatform');
  const statusEl = document.getElementById('statusText');

  const gameName = nameInput.value.trim();
  if (!gameName) return alert('Введи название игры');

  let currentTab = appData.tabs.find(t => t.id === activeTabId);
  if (!currentTab) {
    const newTab = { id: 'tab_' + Date.now(), title: 'Основной список', games: [] };
    appData.tabs.push(newTab);
    activeTabId = newTab.id;
    currentTab = newTab;
  }

  statusEl.textContent = 'Ищем игру «' + gameName + '»...';
  const platform = platInput.value.trim() || currentTab.title;
  const gameObj = await fetchGameInfo(gameName, platform);

  currentTab.games.push(gameObj);
  nameInput.value = '';
  platInput.value = '';
  render();
  await saveData('Игра добавлена!');
};

// 10. Импорт из .txt файла (без регулярных выражений со слэшами)
document.getElementById('uploadBtn').onclick = async () => {
  const titleInput = document.getElementById('tabTitle');
  const fileInput = document.getElementById('txtFile');
  const statusEl = document.getElementById('statusText');

  const title = titleInput.value.trim();
  if (!title || !fileInput.files[0]) {
    return alert('Укажи название списка и выбери .txt файл');
  }

  const text = await fileInput.files[0].text();
  const lines = text.split(String.fromCharCode(10)).map(l => l.trim()).filter(Boolean);
  const games = [];

  for (let i = 0; i < lines.length; i++) {
    statusEl.textContent = 'Поиск обложек: ' + (i + 1) + ' из ' + lines.length + ' (' + lines[i] + ')...';
    const gameObj = await fetchGameInfo(lines[i], title);
    games.push(gameObj);
  }

  const newTabId = 'tab_' + Date.now();
  appData.tabs.push({ id: newTabId, title, games });
  activeTabId = newTabId;

  render();
  await saveData('Список сохранён в GitHub!');
  titleInput.value = '';
  fileInput.value = '';
};

// 11. Скачивание бэкапа
document.getElementById('backupBtn').onclick = () => {
  const blob = new Blob([JSON.stringify(appData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = 'games-backup-' + dateStr + '.json';
  a.click();
  URL.revokeObjectURL(url);
};

// 12. Фильтры и поиск
document.getElementById('searchInput').oninput = render;
document.getElementById('globalSearchCheck').onchange = render;
document.getElementById('filterSelect').onchange = render;
document.getElementById('sortSelect').onchange = render;

// 13. Авторизация
document.getElementById('loginBtn').onclick = () => {
  if (isAdmin()) {
    localStorage.removeItem('gh_tracker_token');
    ghToken = '';
    render();
  } else {
    const token = prompt('Введи GitHub Personal Access Token:');
    if (token && token.trim()) {
      localStorage.setItem('gh_tracker_token', token.trim());
      ghToken = token.trim();
      render();
    }
  }
};

loadData();
