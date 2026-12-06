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

function isAdmin() {
  return Boolean(ghToken);
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function loadData() {
  const url = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH;
  const res = await fetch(url, { cache: 'no-store' });
  const json = await res.json();

  fileSha = json.sha;
  const content = decodeURIComponent(escape(atob(json.content)));
  const parsed = JSON.parse(content);

  appData = {
    navLinks: Array.isArray(parsed.navLinks) ? parsed.navLinks : [],
    tabs: Array.isArray(parsed.tabs) ? parsed.tabs : []
  };

  if (appData.tabs.length > 0 && !activeTabId) {
    activeTabId = appData.tabs[0].id;
  }
  render();
}

async function saveData(statusMsg) {
  const statusEl = document.getElementById('statusText');
  if (statusEl) statusEl.textContent = statusMsg || 'Сохранение...';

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
      setTimeout(function() { statusEl.textContent = ''; }, 3000);
    }
  } else {
    alert('Ошибка сохранения! Проверь права GitHub токена.');
  }
}

function renderNav() {
  const navContainer = document.getElementById('navLinks');
  const addNavBtn = document.getElementById('addNavBtn');
  addNavBtn.style.display = isAdmin() ? 'inline-block' : 'none';

  navContainer.innerHTML = '<div class="nav-item"><a href="#" class="nav-link current">🎮 Игры</a></div>';

  appData.navLinks.forEach(function(link, idx) {
    const item = document.createElement('div');
    item.className = 'nav-item';

    const a = document.createElement('a');
    a.className = 'nav-link';
    a.href = link.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = link.title;
    item.appendChild(a);

    if (isAdmin()) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'nav-del-btn';
      delBtn.title = 'Удалить ссылку';
      delBtn.textContent = '✕';
      delBtn.onclick = async function() {
        if (!confirm('Удалить ссылку «' + link.title + '» из меню?')) return;
        appData.navLinks.splice(idx, 1);
        renderNav();
        await saveData('Меню обновлено...');
      };
      item.appendChild(delBtn);
    }

    navContainer.appendChild(item);
  });
}

function renderGlobalStats() {
  let total = 0;
  let done = 0;
  appData.tabs.forEach(function(tab) {
    total += tab.games.length;
    done += tab.games.filter(function(g) { return g.completed; }).length;
  });
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  document.getElementById('globalStatsText').textContent = 'Общий прогресс: ' + done + ' из ' + total + ' игр';
  document.getElementById('globalStatsPercent').textContent = pct + '%';
  document.getElementById('globalProgressFill').style.width = pct + '%';
}

function render() {
  renderNav();
  renderGlobalStats();

  document.getElementById('adminPanel').classList.toggle('visible', isAdmin());
  document.getElementById('loginBtn').textContent = isAdmin() ? 'Выйти' : 'Вход для автора';

  const tabsEl = document.getElementById('tabs');
  tabsEl.innerHTML = '';

  appData.tabs.forEach(function(tab) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tab' + (tab.id === activeTabId ? ' active' : '');
    const doneCount = tab.games.filter(function(g) { return g.completed; }).length;
    btn.textContent = tab.title + ' (' + doneCount + '/' + tab.games.length + ')';
    btn.onclick = function() {
      activeTabId = tab.id;
      render();
    };
    tabsEl.appendChild(btn);
  });

  const toolbar = document.getElementById('toolbar');
  const adminTabControls = document.getElementById('adminTabControls');
  const gridEl = document.getElementById('gamesGrid');
  gridEl.innerHTML = '';

  const globalSearch = document.getElementById('globalSearchCheck').checked;
  const currentTab = appData.tabs.find(function(t) { return t.id === activeTabId; });

  if (!currentTab && !globalSearch) {
    toolbar.style.display = 'none';
    return;
  }

  toolbar.style.display = 'flex';
  adminTabControls.style.display = (isAdmin() && currentTab && !globalSearch) ? 'flex' : 'none';

  const query = document.getElementById('searchInput').value.trim().toLowerCase();
  const filter = document.getElementById('filterSelect').value;
  const sort = document.getElementById('sortSelect').value;

  let items = [];
  if (globalSearch) {
    appData.tabs.forEach(function(tab) {
      tab.games.forEach(function(game, index) {
        items.push({ game: game, index: index, tabId: tab.id, tabTitle: tab.title });
      });
    });
  } else if (currentTab) {
    currentTab.games.forEach(function(game, index) {
      items.push({ game: game, index: index, tabId: currentTab.id, tabTitle: currentTab.title });
    });
  }

  items = items.filter(function(item) {
    const g = item.game;
    if (filter === 'todo' && g.completed) return false;
    if (filter === 'done' && !g.completed) return false;
    if (query) {
      const hay = (g.name + ' ' + (g.comment || '') + ' ' + (g.platform || '') + ' ' + (g.year || '')).toLowerCase();
      if (hay.indexOf(query) === -1) return false;
    }
    return true;
  });

  if (sort === 'name_asc') {
    items.sort(function(a, b) { return a.game.name.localeCompare(b.game.name); });
  } else if (sort === 'name_desc') {
    items.sort(function(a, b) { return b.game.name.localeCompare(a.game.name); });
  } else if (sort === 'year_desc') {
    items.sort(function(a, b) { return (parseInt(b.game.year) || 0) - (parseInt(a.game.year) || 0); });
  } else if (sort === 'year_asc') {
    items.sort(function(a, b) { return (parseInt(a.game.year) || 9999) - (parseInt(b.game.year) || 9999); });
  }

  items.forEach(function(item) {
    const game = item.game;
    const gameKey = item.tabId + '_' + item.index;
    const canToggleGameplay = !game.completed && Boolean(game.gameplay);
    const showingGameplay = canToggleGameplay && gameplayPreviewSet.has(gameKey);
    const displayImg = showingGameplay ? game.gameplay : game.cover;

    const card = document.createElement('div');
    card.className = 'card' + (game.completed ? ' completed' : '');

    let metaHtml = '';
    if (globalSearch) {
      metaHtml += '<span class="tab-badge">' + escapeHtml(item.tabTitle) + '</span>';
    }
    if (game.platform) {
      metaHtml += '<span class="meta-badge">' + escapeHtml(game.platform) + '</span>';
    }
    if (game.year) {
      metaHtml += '<span class="meta-badge">' + escapeHtml(game.year) + '</span>';
    }

    let linkHtml = '';
    if (game.link) {
      linkHtml = '<a class="game-link" href="' + escapeHtml(game.link) + '" target="_blank" rel="noopener noreferrer">🔗 ' + escapeHtml(game.link) + '</a>';
    }

    let adminButtonsHtml = '';
    if (isAdmin()) {
      adminButtonsHtml =
        '<div class="card-actions">' +
          '<button type="button" class="icon-btn check-btn" title="Отметить пройденной" onclick="toggleGame('' + item.tabId + '',' + item.index + ')">✓</button>' +
          '<button type="button" class="icon-btn" title="Редактировать название" onclick="editName('' + item.tabId + '',' + item.index + ')">✏️</button>' +
          '<button type="button" class="icon-btn" title="Заменить обложку" onclick="editCover('' + item.tabId + '',' + item.index + ')">🖼️</button>' +
          '<button type="button" class="icon-btn" title="Скриншот геймплея" onclick="editGameplay('' + item.tabId + '',' + item.index + ')">🎮</button>' +
          '<button type="button" class="icon-btn" title="Комментарий" onclick="editComment('' + item.tabId + '',' + item.index + ')">💬</button>' +
          '<button type="button" class="icon-btn" title="Ссылка" onclick="editLink('' + item.tabId + '',' + item.index + ')">🔗</button>' +
          '<button type="button" class="icon-btn" title="Платформа и год" onclick="editMeta('' + item.tabId + '',' + item.index + ')">📅</button>' +
          '<button type="button" class="icon-btn" title="Удалить игру" onclick="deleteGame('' + item.tabId + '',' + item.index + ')">🗑️</button>' +
        '</div>';
    }

    card.innerHTML =
      '<div class="cover-wrap' + (canToggleGameplay ? ' has-gameplay' : '') + '" onclick="toggleGameplayPreview('' + item.tabId + '',' + item.index + ')">' +
        (game.completed ? '<div class="done-badge">✓ ПРОЙДЕНО</div>' : '') +
        (showingGameplay ? '<div class="gameplay-badge">🎮 ГЕЙМПЛЕЙ</div>' : '') +
        '<img src="' + escapeHtml(displayImg) + '" alt="' + escapeHtml(game.name) + '" loading="lazy">' +
        (game.comment ? '<div class="comment-overlay">' + escapeHtml(game.comment) + '</div>' : '') +
      '</div>' +
      '<div class="card-body">' +
        '<div class="game-title">' + escapeHtml(game.name) + '</div>' +
        (metaHtml ? '<div class="meta-row">' + metaHtml + '</div>' : '') +
        (game.comment ? '<div class="note-indicator">💬 Заметка</div>' : '') +
        linkHtml +
        adminButtonsHtml +
      '</div>';

    gridEl.appendChild(card);
  });
}

function getGame(tabId, index) {
  const tab = appData.tabs.find(function(t) { return t.id === tabId; });
  return tab ? tab.games[index] : null;
}

window.toggleGameplayPreview = function(tabId, index) {
  const game = getGame(tabId, index);
  if (!game || game.completed || !game.gameplay) return;
  const key = tabId + '_' + index;
  if (gameplayPreviewSet.has(key)) {
    gameplayPreviewSet.delete(key);
  } else {
    gameplayPreviewSet.add(key);
  }
  render();
};

window.toggleGame = async function(tabId, index) {
  const game = getGame(tabId, index);
  if (!game) return;
  game.completed = !game.completed;
  gameplayPreviewSet.delete(tabId + '_' + index);
  render();
  await saveData('Обновляем статус...');
};

window.editName = async function(tabId, index) {
  const game = getGame(tabId, index);
  if (!game) return;
  const val = prompt('Новое название игры:', game.name);
  if (val && val.trim()) {
    game.name = val.trim();
    render();
    await saveData('Название обновлено...');
  }
};

window.editCover = async function(tabId, index) {
  const game = getGame(tabId, index);
  if (!game) return;
  const val = prompt('Прямая ссылка на обложку:', game.cover);
  if (val && val.trim()) {
    game.cover = val.trim();
    render();
    await saveData('Обложка обновлена...');
  }
};

window.editGameplay = async function(tabId, index) {
  const game = getGame(tabId, index);
  if (!game) return;
  const val = prompt('Прямая ссылка на скриншот геймплея (оставь пустым, чтобы убрать):', game.gameplay || '');
  if (val !== null) {
    game.gameplay = val.trim();
    gameplayPreviewSet.delete(tabId + '_' + index);
    render();
    await saveData('Скриншот геймплея обновлён...');
  }
};

window.editComment = async function(tabId, index) {
  const game = getGame(tabId, index);
  if (!game) return;
  const val = prompt('Комментарий к игре (появится при наведении на обложку):', game.comment || '');
  if (val !== null) {
    game.comment = val.trim();
    render();
    await saveData('Комментарий сохранён...');
  }
};

window.editLink = async function(tabId, index) {
  const game = getGame(tabId, index);
  if (!game) return;
  const val = prompt('Ссылка (появится под заметкой, оставь пустым для удаления):', game.link || '');
  if (val !== null) {
    game.link = val.trim();
    render();
    await saveData('Ссылка обновлена...');
  }
};

window.editMeta = async function(tabId, index) {
  const game = getGame(tabId, index);
  if (!game) return;
  const plat = prompt('Платформа (например: PC, Sega, PS2):', game.platform || '');
  if (plat === null) return;
  const yr = prompt('Год выпуска:', game.year || '');
  if (yr === null) return;
  game.platform = plat.trim();
  game.year = yr.trim();
  render();
  await saveData('Данные обновлены...');
};

window.deleteGame = async function(tabId, index) {
  const tab = appData.tabs.find(function(t) { return t.id === tabId; });
  if (!tab) return;
  if (!confirm('Удалить игру «' + tab.games[index].name + '»?')) return;
  tab.games.splice(index, 1);
  render();
  await saveData('Игра удалена...');
};

document.getElementById('addNavBtn').onclick = async function() {
  const title = prompt('Название пункта меню (например: 📚 Книги или 🎬 Фильмы):');
  if (!title || !title.trim()) return;
  const url = prompt('Ссылка (например: https://mardesign888.github.io/MyBooksListAI/):');
  if (!url || !url.trim()) return;
  appData.navLinks.push({ title: title.trim(), url: url.trim() });
  renderNav();
  await saveData('Ссылка добавлена в меню...');
};

document.getElementById('renameTabBtn').onclick = async function() {
  const currentTab = appData.tabs.find(function(t) { return t.id === activeTabId; });
  if (!currentTab) return;
  const newTitle = prompt('Новое название списка:', currentTab.title);
  if (newTitle && newTitle.trim()) {
    currentTab.title = newTitle.trim();
    render();
    await saveData('Список переименован...');
  }
};

document.getElementById('deleteTabBtn').onclick = async function() {
  if (!confirm('Точно удалить этот список целиком?')) return;
  appData.tabs = appData.tabs.filter(function(t) { return t.id !== activeTabId; });
  activeTabId = appData.tabs[0] ? appData.tabs[0].id : null;
  render();
  await saveData('Список удалён...');
};

document.getElementById('moveLeftBtn').onclick = async function() {
  const idx = appData.tabs.findIndex(function(t) { return t.id === activeTabId; });
  if (idx > 0) {
    const temp = appData.tabs[idx - 1];
    appData.tabs[idx - 1] = appData.tabs[idx];
    appData.tabs[idx] = temp;
    render();
    await saveData('Порядок вкладок сохранён...');
  }
};

document.getElementById('moveRightBtn').onclick = async function() {
  const idx = appData.tabs.findIndex(function(t) { return t.id === activeTabId; });
  if (idx !== -1 && idx < appData.tabs.length - 1) {
    const temp = appData.tabs[idx + 1];
    appData.tabs[idx + 1] = appData.tabs[idx];
    appData.tabs[idx] = temp;
    render();
    await saveData('Порядок вкладок сохранён...');
  }
};

async function fetchGameInfo(gameName) {
  const res = await fetch(CONFIG.SGDB_PROXY_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ gameName: gameName })
  });
  return await res.json();
}

document.getElementById('addSingleGameBtn').onclick = async function() {
  const currentTab = appData.tabs.find(function(t) { return t.id === activeTabId; });
  if (!currentTab) return alert('Сначала создай или выбери список!');

  const nameInput = document.getElementById('singleGameName');
  const platInput = document.getElementById('singleGamePlatform');
  const statusEl = document.getElementById('statusText');

  const rawName = nameInput.value.trim();
  if (!rawName) return alert('Введи название игры!');

  statusEl.textContent = 'Ищем обложку для ' + rawName + '...';
  try {
    const info = await fetchGameInfo(rawName);
    currentTab.games.push({
      name: info.name || rawName,
      cover: info.cover || 'https://placehold.co/600x900/1e1e1e/aaaaaa?text=No+Cover',
      gameplay: '',
      platform: platInput.value.trim() || currentTab.title,
      year: info.year || '',
      comment: '',
      link: '',
      completed: false
    });
  } catch (e) {
    currentTab.games.push({
      name: rawName,
      cover: 'https://placehold.co/600x900/1e1e1e/aaaaaa?text=No+Cover',
      gameplay: '',
      platform: platInput.value.trim() || currentTab.title,
      year: '',
      comment: '',
      link: '',
      completed: false
    });
  }

  nameInput.value = '';
  platInput.value = '';
  render();
  await saveData('Игра добавлена!');
};

document.getElementById('uploadBtn').onclick = async function() {
  const title = document.getElementById('tabTitle').value.trim();
  const fileInput = document.getElementById('txtFile');
  const statusEl = document.getElementById('statusText');

  if (!title || !fileInput.files[0]) {
    return alert('Укажи название списка и выбери .txt файл');
  }

  const text = await fileInput.files[0].text();
  const normalized = text.split(String.fromCharCode(13)).join('');
  const lines = normalized.split(String.fromCharCode(10)).map(function(l) { return l.trim(); }).filter(Boolean);
  const games = [];

  for (let i = 0; i < lines.length; i++) {
    statusEl.textContent = 'Поиск обложек: ' + (i + 1) + ' из ' + lines.length + ' (' + lines[i] + ')...';
    try {
      const info = await fetchGameInfo(lines[i]);
      games.push({
        name: info.name || lines[i],
        cover: info.cover || 'https://placehold.co/600x900/1e1e1e/aaaaaa?text=No+Cover',
        gameplay: '',
        platform: title,
        year: info.year || '',
        comment: '',
        link: '',
        completed: false
      });
    } catch (e) {
      games.push({
        name: lines[i],
        cover: 'https://placehold.co/600x900/1e1e1e/aaaaaa?text=No+Cover',
        gameplay: '',
        platform: title,
        year: '',
        comment: '',
        link: '',
        completed: false
      });
    }
  }

  const newTabId = 'tab_' + Date.now();
  appData.tabs.push({ id: newTabId, title: title, games: games });
  activeTabId = newTabId;

  render();
  await saveData('Список сохранён в GitHub!');
  document.getElementById('tabTitle').value = '';
  fileInput.value = '';
};

document.getElementById('backupBtn').onclick = function() {
  const dataStr = JSON.stringify(appData, null, 2);
  const blob = new Blob([dataStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const today = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = 'games-backup-' + today + '.json';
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
    if (token && token.trim()) {
      localStorage.setItem('gh_tracker_token', token.trim());
      ghToken = token.trim();
      render();
    }
  }
};

loadData();
