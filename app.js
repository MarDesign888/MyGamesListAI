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
  return text.split('\n').map(function(line) {
    return line.replace('\r', '').trim();
  }).filter(function(line) {
    return line.length > 0;
  });
}

function setStatus(msg) {
  const el = document.getElementById('statusText');
  if (el) el.textContent = msg;
}

async function loadData() {
  try {
    const url = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH + '?t=' + Date.now();
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();

    fileSha = json.sha;
    const rawBase64 = json.content.split('\n').join('').split('\r').join('');
    const content = decodeURIComponent(escape(atob(rawBase64)));
    appData = JSON.parse(content);

    if (!Array.isArray(appData.tabs)) {
      appData.tabs = [];
    }

    if (appData.tabs.length > 0 && !appData.tabs.some(function(t) { return t.id === activeTabId; })) {
      activeTabId = appData.tabs[0].id;
    }
    render();
  } catch (err) {
    console.error('Ошибка загрузки:', err);
    setStatus('Не удалось загрузить базу из GitHub: ' + err.message);
  }
}

async function saveData(statusMsg) {
  setStatus(statusMsg || 'Сохранение в GitHub...');

  try {
    const jsonStr = JSON.stringify(appData, null, 2);
    const contentBase64 = btoa(unescape(encodeURIComponent(jsonStr)));
    const url = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH;

    const bodyPayload = {
      message: 'Update games list',
      content: contentBase64
    };
    if (fileSha) {
      bodyPayload.sha = fileSha;
    }

    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        'Authorization': 'Bearer ' + ghToken,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(bodyPayload)
    });

    if (res.ok) {
      const result = await res.json();
      fileSha = result.content.sha;
      setStatus('Сохранено!');
      setTimeout(function() { setStatus(''); }, 2500);
      return true;
    } else {
      const errData = await res.json().catch(function() { return {}; });
      setStatus('');
      alert('Ошибка сохранения (' + res.status + '): ' + (errData.message || 'Проверь токен GitHub'));
      return false;
    }
  } catch (err) {
    setStatus('');
    alert('Ошибка сети при сохранении: ' + err.message);
    return false;
  }
}

async function fetchGameInfo(gameName, defaultPlatform) {
  try {
    const res = await fetch(CONFIG.SGDB_PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameName: gameName })
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    return {
      name: data.name || gameName,
      cover: data.cover || 'https://placehold.co/600x900/1e1e1e/aaaaaa?text=No+Cover',
      year: data.year ? String(data.year) : '',
      platform: defaultPlatform || (data.platforms ? String(data.platforms) : ''),
      comment: '',
      completed: false
    };
  } catch (err) {
    return {
      name: gameName,
      cover: 'https://placehold.co/600x900/1e1e1e/ff5555?text=Worker+Error',
      year: '',
      platform: defaultPlatform || '',
      comment: '',
      completed: false
    };
  }
}

function updateGlobalStats() {
  let totalGames = 0;
  let completedGames = 0;

  appData.tabs.forEach(function(tab) {
    if (Array.isArray(tab.games)) {
      totalGames += tab.games.length;
      completedGames += tab.games.filter(function(g) { return g.completed; }).length;
    }
  });

  const percent = totalGames > 0 ? Math.round((completedGames / totalGames) * 100) : 0;
  document.getElementById('globalStatsText').textContent = 'Общий прогресс: ' + completedGames + ' из ' + totalGames + ' игр';
  document.getElementById('globalStatsPercent').textContent = percent + '%';
  document.getElementById('globalProgressFill').style.width = percent + '%';
}

function render() {
  updateGlobalStats();

  const admin = isAdmin();
  document.getElementById('adminPanel').classList.toggle('visible', admin);
  document.getElementById('loginBtn').textContent = admin ? 'Выйти' : 'Вход для автора';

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
      document.getElementById('globalSearchCheck').checked = false;
      render();
    };
    tabsEl.appendChild(btn);
  });

  const currentTab = appData.tabs.find(function(t) { return t.id === activeTabId; });
  const adminControls = document.getElementById('adminTabControls');
  adminControls.style.display = (admin && currentTab) ? 'flex' : 'none';

  const gridEl = document.getElementById('gamesGrid');
  gridEl.innerHTML = '';

  const searchQuery = document.getElementById('searchInput').value.trim().toLowerCase();
  const isGlobalSearch = document.getElementById('globalSearchCheck').checked;
  const filter = document.getElementById('filterSelect').value;
  const sort = document.getElementById('sortSelect').value;

  let itemsToRender = [];

  if (isGlobalSearch) {
    appData.tabs.forEach(function(tab) {
      tab.games.forEach(function(game, idx) {
        itemsToRender.push({ game: game, tabId: tab.id, tabTitle: tab.title, gameIndex: idx });
      });
    });
  } else if (currentTab) {
    currentTab.games.forEach(function(game, idx) {
      itemsToRender.push({ game: game, tabId: currentTab.id, tabTitle: currentTab.title, gameIndex: idx });
    });
  }

  itemsToRender = itemsToRender.filter(function(item) {
    const g = item.game;
    if (filter === 'todo' && g.completed) return false;
    if (filter === 'done' && !g.completed) return false;
    if (searchQuery) {
      const hay = [g.name, g.platform, g.year, g.comment].join(' ').toLowerCase();
      if (hay.indexOf(searchQuery) === -1) return false;
    }
    return true;
  });

  if (sort === 'name_asc') {
    itemsToRender.sort(function(a, b) { return a.game.name.localeCompare(b.game.name); });
  } else if (sort === 'name_desc') {
    itemsToRender.sort(function(a, b) { return b.game.name.localeCompare(a.game.name); });
  } else if (sort === 'year_desc') {
    itemsToRender.sort(function(a, b) { return (parseInt(b.game.year) || 0) - (parseInt(a.game.year) || 0); });
  } else if (sort === 'year_asc') {
    itemsToRender.sort(function(a, b) {
      const ya = parseInt(a.game.year) || 9999;
      const yb = parseInt(b.game.year) || 9999;
      return ya - yb;
    });
  }

  itemsToRender.forEach(function(item) {
    const g = item.game;
    const card = document.createElement('div');
    card.className = 'card' + (g.completed ? ' completed' : '');

    const safeName = escapeHtml(g.name);
    const safeCover = escapeHtml(g.cover);
    const safeComment = escapeHtml(g.comment);
    const safePlatform = escapeHtml(g.platform);
    const safeYear = escapeHtml(g.year);
    const safeTabTitle = escapeHtml(item.tabTitle);

    let html = '<div class="cover-wrap">';
    html += '<img src="' + safeCover + '" alt="' + safeName + '" loading="lazy">';
    if (g.completed) {
      html += '<div class="done-badge">✓ ПРОЙДЕНО</div>';
    }
    if (isGlobalSearch) {
      html += '<div class="tab-badge">' + safeTabTitle + '</div>';
    }
    if (g.comment) {
      html += '<div class="comment-overlay">💬 ' + safeComment + '</div>';
    }
    html += '</div>';

    html += '<div class="card-body">';
    html += '<div>';
    html += '<div class="game-title">' + safeName + '</div>';
    html += '<div class="meta-row" style="margin-top: 6px;">';
    if (g.platform) html += '<span class="meta-tag">' + safePlatform + '</span>';
    if (g.year) html += '<span class="meta-tag">' + safeYear + '</span>';
    if (g.comment) html += '<span class="note-hint">💬 Заметка</span>';
    html += '</div>';
    html += '</div>';

    if (admin) {
      html += '<div class="actions">';
      html += '<button type="button" class="icon-btn check-btn" title="Отметить пройденной" onclick="toggleGame(\'' + item.tabId + '\', ' + item.gameIndex + ')">✓</button>';
      html += '<button type="button" class="icon-btn" title="Изменить название игры" onclick="editTitle(\'' + item.tabId + '\', ' + item.gameIndex + ')">✏️</button>';
      html += '<button type="button" class="icon-btn" title="Заметка к игре" onclick="editComment(\'' + item.tabId + '\', ' + item.gameIndex + ')">💬</button>';
      html += '<button type="button" class="icon-btn" title="Платформа и год" onclick="editMeta(\'' + item.tabId + '\', ' + item.gameIndex + ')">📅</button>';
      html += '<button type="button" class="icon-btn" title="Заменить обложку" onclick="editCover(\'' + item.tabId + '\', ' + item.gameIndex + ')">🖼️</button>';
      html += '<button type="button" class="icon-btn del-btn" title="Удалить игру" onclick="deleteGame(\'' + item.tabId + '\', ' + item.gameIndex + ')">🗑️</button>';
      html += '</div>';
    }

    html += '</div>';
    card.innerHTML = html;
    gridEl.appendChild(card);
  });
}

function findGame(tabId, gameIndex) {
  const tab = appData.tabs.find(function(t) { return t.id === tabId; });
  if (!tab || !tab.games[gameIndex]) return null;
  return { tab: tab, game: tab.games[gameIndex] };
}

window.toggleGame = async function(tabId, gameIndex) {
  const found = findGame(tabId, gameIndex);
  if (!found) return;
  found.game.completed = !found.game.completed;
  render();
  await saveData('Обновляем статус...');
};

window.editTitle = async function(tabId, gameIndex) {
  const found = findGame(tabId, gameIndex);
  if (!found) return;
  const newName = prompt('Новое название игры:', found.game.name);
  if (newName !== null && newName.trim() !== '') {
    found.game.name = newName.trim();
    render();
    await saveData('Обновляем название игры...');
  }
};

window.editComment = async function(tabId, gameIndex) {
  const found = findGame(tabId, gameIndex);
  if (!found) return;
  const next = prompt('Комментарий к игре (оставь пустым, чтобы удалить):', found.game.comment || '');
  if (next !== null) {
    found.game.comment = next.trim();
    render();
    await saveData('Сохраняем заметку...');
  }
};

window.editMeta = async function(tabId, gameIndex) {
  const found = findGame(tabId, gameIndex);
  if (!found) return;
  const nextPlatform = prompt('Платформа (например: PC, Sega, PS2):', found.game.platform || '');
  if (nextPlatform === null) return;
  const nextYear = prompt('Год выпуска:', found.game.year || '');
  if (nextYear === null) return;

  found.game.platform = nextPlatform.trim();
  found.game.year = nextYear.trim();
  render();
  await saveData('Обновляем данные игры...');
};

window.editCover = async function(tabId, gameIndex) {
  const found = findGame(tabId, gameIndex);
  if (!found) return;
  const newUrl = prompt('Вставь прямую ссылку на новую обложку:', found.game.cover);
  if (newUrl && newUrl.trim()) {
    found.game.cover = newUrl.trim();
    render();
    await saveData('Обновляем обложку...');
  }
};

window.deleteGame = async function(tabId, gameIndex) {
  const found = findGame(tabId, gameIndex);
  if (!found) return;
  if (!confirm('Удалить игру «' + found.game.name + '» из списка?')) return;
  found.tab.games.splice(gameIndex, 1);
  render();
  await saveData('Игра удалена...');
};

document.getElementById('addSingleGameBtn').onclick = async function() {
  const currentTab = appData.tabs.find(function(t) { return t.id === activeTabId; });
  if (!currentTab) {
    alert('Сначала выбери или создай список (вкладку)!');
    return;
  }

  const nameInput = document.getElementById('singleGameName');
  const platInput = document.getElementById('singleGamePlatform');
  const gameName = nameInput.value.trim();

  if (!gameName) {
    alert('Введи название игры!');
    return;
  }

  const platform = platInput.value.trim() || currentTab.title;
  setStatus('Ищем обложку для «' + gameName + '»...');

  const gameObj = await fetchGameInfo(gameName, platform);
  currentTab.games.push(gameObj);

  nameInput.value = '';
  platInput.value = '';
  render();
  await saveData('Сохраняем добавленную игру...');
};

document.getElementById('uploadBtn').onclick = async function() {
  const titleInput = document.getElementById('tabTitle');
  const fileInput = document.getElementById('txtFile');
  const title = titleInput.value.trim();

  if (!title || !fileInput.files[0]) {
    alert('Укажи название списка и выбери .txt файл');
    return;
  }

  const text = await fileInput.files[0].text();
  const lines = splitLines(text);
  const games = [];

  for (let i = 0; i < lines.length; i++) {
    setStatus('Поиск обложек: ' + (i + 1) + ' из ' + lines.length + ' (' + lines[i] + ')...');
    const gameObj = await fetchGameInfo(lines[i], title);
    games.push(gameObj);
  }

  const newTabId = 'tab_' + Date.now();
  appData.tabs.push({ id: newTabId, title: title, games: games });
  activeTabId = newTabId;

  render();
  await saveData('Сохраняем новый список в GitHub...');
  titleInput.value = '';
  fileInput.value = '';
};

document.getElementById('renameTabBtn').onclick = async function() {
  const currentTab = appData.tabs.find(function(t) { return t.id === activeTabId; });
  if (!currentTab) return;
  const newTitle = prompt('Новое название списка:', currentTab.title);
  if (newTitle !== null && newTitle.trim() !== '') {
    currentTab.title = newTitle.trim();
    render();
    await saveData('Список переименован...');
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
  if (idx <= 0) return;
  const temp = appData.tabs[idx - 1];
  appData.tabs[idx - 1] = appData.tabs[idx];
  appData.tabs[idx] = temp;
  render();
  await saveData('Порядок вкладок обновлен...');
};

document.getElementById('moveRightBtn').onclick = async function() {
  const idx = appData.tabs.findIndex(function(t) { return t.id === activeTabId; });
  if (idx === -1 || idx >= appData.tabs.length - 1) return;
  const temp = appData.tabs[idx + 1];
  appData.tabs[idx + 1] = appData.tabs[idx];
  appData.tabs[idx] = temp;
  render();
  await saveData('Порядок вкладок обновлен...');
};

document.getElementById('searchInput').oninput = render;
document.getElementById('globalSearchCheck').onchange = render;
document.getElementById('filterSelect').onchange = render;
document.getElementById('sortSelect').onchange = render;

document.getElementById('backupBtn').onclick = function() {
  const blob = new Blob([JSON.stringify(appData, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  const dateStr = new Date().toISOString().slice(0, 10);
  a.download = 'games-backup-' + dateStr + '.json';
  a.click();
};

document.getElementById('loginBtn').onclick = function() {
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
