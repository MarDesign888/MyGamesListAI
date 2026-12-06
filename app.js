const CONFIG = {
  GITHUB_USER: 'MarDesign888',
  GITHUB_REPO: 'MyGamesListAI',
  FILE_PATH: 'games.json',
  SGDB_PROXY_URL: 'https://mygameslistai.mario888.workers.dev'
};

let appData = { navLinks: [], tabs: [] };
let currentTabId = null;
let fileSha = null;
let activeGameplayKey = null;
let gameplayResetTimer = null;

function getToken() {
  return localStorage.getItem('gh_pat');
}

function isAdmin() {
  return Boolean(getToken());
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toggleAuth() {
  if (isAdmin()) {
    localStorage.removeItem('gh_pat');
    render();
  } else {
    const token = prompt('Введите ваш GitHub Personal Access Token:');
    if (token && token.trim()) {
      localStorage.setItem('gh_pat', token.trim());
      render();
    }
  }
}

async function loadData() {
  const url = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH;
  const headers = { 'Accept': 'application/vnd.github.v3+json' };
  if (isAdmin()) headers['Authorization'] = 'token ' + getToken();

  try {
    const res = await fetch(url + '?t=' + Date.now(), { headers });
    if (res.ok) {
      const json = await res.json();
      fileSha = json.sha;
      const decoded = decodeURIComponent(escape(atob(json.content)));
      const parsed = JSON.parse(decoded);
      appData = {
        navLinks: Array.isArray(parsed.navLinks) ? parsed.navLinks : [],
        tabs: Array.isArray(parsed.tabs) ? parsed.tabs : []
      };
      if (appData.tabs.length > 0 && !appData.tabs.some(t => t.id === currentTabId)) {
        currentTabId = appData.tabs[0].id;
      }
    }
  } catch (e) {
    console.error('Ошибка загрузки базы:', e);
  }
  render();
}

async function saveData() {
  if (!isAdmin()) return false;
  const url = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH;
  const content = btoa(unescape(encodeURIComponent(JSON.stringify(appData, null, 2))));

  const body = {
    message: 'Update games list',
    content: content
  };
  if (fileSha) body.sha = fileSha;

  try {
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        'Authorization': 'token ' + getToken(),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    if (res.ok) {
      const data = await res.json();
      fileSha = data.content.sha;
      return true;
    } else {
      alert('Ошибка сохранения (' + res.status + '). Проверьте права токена GitHub.');
      return false;
    }
  } catch (e) {
    alert('Ошибка сети при сохранении в GitHub.');
    return false;
  }
}

function renderTopNav() {
  const navEl = document.getElementById('topNav');
  if (!navEl) return;

  let html = '<a href="./" class="nav-link active">🎮 Игры</a>';

  appData.navLinks.forEach((link, idx) => {
    if (isAdmin()) {
      html += '<span class="nav-item-wrap">' +
        '<a href="' + escapeHtml(link.url) + '" class="nav-link">' + escapeHtml(link.title) + '</a>' +
        '<button type="button" class="nav-del-btn" title="Удалить ссылку" data-action="delNav" data-idx="' + idx + '">✕</button>' +
        '</span>';
    } else {
      html += '<a href="' + escapeHtml(link.url) + '" class="nav-link">' + escapeHtml(link.title) + '</a>';
    }
  });

  if (isAdmin()) {
    html += '<button type="button" class="nav-add-btn" onclick="addNavLink()">+ В меню</button>';
  }

  navEl.innerHTML = html;
}

async function addNavLink() {
  const title = prompt('Название пункта меню (например: 📚 Книги):');
  if (!title || !title.trim()) return;
  const url = prompt('Ссылка (например: https://mardesign888.github.io/MyBooksList/):');
  if (!url || !url.trim()) return;

  appData.navLinks.push({ title: title.trim(), url: url.trim() });
  renderTopNav();
  await saveData();
}

async function deleteNavLink(idx) {
  if (!confirm('Удалить пункт "' + appData.navLinks[idx].title + '" из меню?')) return;
  appData.navLinks.splice(idx, 1);
  renderTopNav();
  await saveData();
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

function resetActiveGameplay() {
  if (gameplayResetTimer) {
    clearTimeout(gameplayResetTimer);
    gameplayResetTimer = null;
  }
  if (!activeGameplayKey) return;
  const prevImg = document.querySelector('img[data-gameplay-key="' + activeGameplayKey + '"]');
  if (prevImg && prevImg.dataset.cover) {
    prevImg.src = prevImg.dataset.cover;
  }
  activeGameplayKey = null;
}

function scheduleGameplayReset(key) {
  if (gameplayResetTimer) {
    clearTimeout(gameplayResetTimer);
  }
  gameplayResetTimer = setTimeout(() => {
    if (activeGameplayKey === key) {
      resetActiveGameplay();
    }
  }, 2500);
}

function render() {
  resetActiveGameplay();

  const adminPanel = document.getElementById('adminPanel');
  const loginBtn = document.getElementById('loginBtn');
  if (adminPanel) adminPanel.classList.toggle('visible', isAdmin());
  if (loginBtn) loginBtn.textContent = isAdmin() ? 'Выйти' : 'Вход для автора';

  renderTopNav();
  renderStats();

  const tabsContainer = document.getElementById('tabsContainer');
  tabsContainer.innerHTML = '';

  appData.tabs.forEach(tab => {
    const doneCount = tab.games.filter(g => g.completed).length;
    const btn = document.createElement('div');
    btn.className = 'tab' + (tab.id === currentTabId ? ' active' : '');
    btn.textContent = tab.name + ' (' + doneCount + '/' + tab.games.length + ')';
    btn.onclick = () => {
      currentTabId = tab.id;
      render();
    };
    tabsContainer.appendChild(btn);
  });

  const controlsBar = document.getElementById('controlsBar');
  const tabAdminControls = document.getElementById('tabAdminControls');

  if (appData.tabs.length > 0) {
    controlsBar.style.display = 'flex';
    tabAdminControls.style.display = isAdmin() ? 'flex' : 'none';
  } else {
    controlsBar.style.display = 'none';
  }

  renderGames();
}

function renderGames() {
  resetActiveGameplay();

  const gamesContainer = document.getElementById('gamesContainer');
  gamesContainer.innerHTML = '';

  if (appData.tabs.length === 0) return;

  const searchInput = document.getElementById('searchInput');
  const globalSearchCheck = document.getElementById('globalSearchCheck');
  const filterSelect = document.getElementById('filterSelect');
  const sortSelect = document.getElementById('sortSelect');

  const query = searchInput ? searchInput.value.trim().toLowerCase() : '';
  const isGlobal = globalSearchCheck ? globalSearchCheck.checked : false;
  const filterVal = filterSelect ? filterSelect.value : 'all';
  const sortVal = sortSelect ? sortSelect.value : 'default';

  let list = [];

  if (isGlobal && query) {
    appData.tabs.forEach(tab => {
      tab.games.forEach((game, idx) => {
        list.push({ game, originalIndex: idx, tabId: tab.id, tabName: tab.name });
      });
    });
  } else {
    const currentTab = appData.tabs.find(t => t.id === currentTabId) || appData.tabs[0];
    if (!currentTab) return;
    currentTabId = currentTab.id;
    currentTab.games.forEach((game, idx) => {
      list.push({ game, originalIndex: idx, tabId: currentTab.id, tabName: currentTab.name });
    });
  }

  list = list.filter(item => {
    const g = item.game;
    if (filterVal === 'completed' && !g.completed) return false;
    if (filterVal === 'uncompleted' && g.completed) return false;

    if (query) {
      const matchName = (g.name || '').toLowerCase().includes(query);
      const matchNote = (g.note || '').toLowerCase().includes(query);
      const matchPlat = (g.platform || '').toLowerCase().includes(query);
      const matchYear = String(g.year || '').includes(query);
      return matchName || matchNote || matchPlat || matchYear;
    }
    return true;
  });

  if (sortVal === 'name-asc') {
    list.sort((a, b) => (a.game.name || '').localeCompare(b.game.name || ''));
  } else if (sortVal === 'name-desc') {
    list.sort((a, b) => (b.game.name || '').localeCompare(a.game.name || ''));
  } else if (sortVal === 'year-desc') {
    list.sort((a, b) => (parseInt(b.game.year) || 0) - (parseInt(a.game.year) || 0));
  } else if (sortVal === 'year-asc') {
    list.sort((a, b) => (parseInt(a.game.year) || 9999) - (parseInt(b.game.year) || 9999));
  }

  list.forEach(item => {
    const { game, originalIndex, tabId, tabName } = item;
    const card = document.createElement('div');
    card.className = 'game-card' + (game.completed ? ' completed' : '');

    const hasGameplay = !game.completed && game.gameplay && game.gameplay.trim();
    const gameplayKey = tabId + '_' + originalIndex;

    let metaHtml = '';
    if (isGlobal && query) {
      metaHtml += '<span class="meta-badge tab-badge">' + escapeHtml(tabName) + '</span>';
    }
    if (game.platform) {
      metaHtml += '<span class="meta-badge">' + escapeHtml(game.platform) + '</span>';
    }
    if (game.year) {
      metaHtml += '<span class="meta-badge">' + escapeHtml(game.year) + '</span>';
    }

    const noteHtml = game.note ? '<div class="note-indicator">💬 Заметка</div>' : '';
    const commentOverlay = game.note ? '<div class="comment-overlay">' + escapeHtml(game.note) + '</div>' : '';
    const linkHtml = game.link
      ? '<a href="' + escapeHtml(game.link) + '" target="_blank" rel="noopener noreferrer" class="game-link">🔗 Ссылка</a>'
      : '';

    let adminButtons = '';
    if (isAdmin()) {
      adminButtons =
        '<div class="actions">' +
          '<button type="button" class="icon-btn" title="Редактировать название" data-action="editName" data-tab="' + tabId + '" data-idx="' + originalIndex + '">✏️</button>' +
          '<button type="button" class="icon-btn" title="Заменить обложку" data-action="editCover" data-tab="' + tabId + '" data-idx="' + originalIndex + '">🖼️</button>' +
          '<button type="button" class="icon-btn" title="Скриншот геймплея" data-action="editGameplay" data-tab="' + tabId + '" data-idx="' + originalIndex + '">🎮</button>' +
          '<button type="button" class="icon-btn" title="Платформа и год" data-action="editMeta" data-tab="' + tabId + '" data-idx="' + originalIndex + '">📅</button>' +
          '<button type="button" class="icon-btn" title="Заметка" data-action="editComment" data-tab="' + tabId + '" data-idx="' + originalIndex + '">💬</button>' +
          '<button type="button" class="icon-btn" title="Ссылка" data-action="editLink" data-tab="' + tabId + '" data-idx="' + originalIndex + '">🔗</button>' +
          '<button type="button" class="icon-btn danger-btn" title="Удалить игру" data-action="deleteGame" data-tab="' + tabId + '" data-idx="' + originalIndex + '">🗑️</button>' +
          '<button type="button" class="icon-btn check-btn" title="Пройдено" data-action="toggleGame" data-tab="' + tabId + '" data-idx="' + originalIndex + '">✓</button>' +
        '</div>';
    }

    card.innerHTML =
      '<div class="cover-wrap' + (hasGameplay ? ' has-gameplay' : '') + '">' +
        '<img src="' + escapeHtml(game.cover) + '" alt="' + escapeHtml(game.name) + '" loading="lazy"' +
          ' data-gameplay-key="' + gameplayKey + '"' +
          ' data-cover="' + escapeHtml(game.cover) + '"' +
          (hasGameplay ? ' data-gameplay="' + escapeHtml(game.gameplay.trim()) + '"' : '') +
        '>' +
        (game.completed ? '<div class="completed-badge">✓ ПРОЙДЕНО</div>' : '') +
        commentOverlay +
      '</div>' +
      '<div class="card-info">' +
        '<div>' +
          '<div class="game-title">' + escapeHtml(game.name) + '</div>' +
          (metaHtml ? '<div class="game-meta">' + metaHtml + '</div>' : '') +
          noteHtml +
          linkHtml +
        '</div>' +
        adminButtons +
      '</div>';

    if (hasGameplay) {
      const coverWrap = card.querySelector('.cover-wrap');
      const imgEl = card.querySelector('img');

      coverWrap.addEventListener('click', (e) => {
        e.stopPropagation();
        if (activeGameplayKey === gameplayKey) {
          resetActiveGameplay();
        } else {
          resetActiveGameplay();
          imgEl.src = imgEl.dataset.gameplay;
          activeGameplayKey = gameplayKey;
        }
      });

      card.addEventListener('mouseleave', () => {
        if (activeGameplayKey === gameplayKey) {
          scheduleGameplayReset(gameplayKey);
        }
      });

      card.addEventListener('mouseenter', () => {
        if (activeGameplayKey === gameplayKey && gameplayResetTimer) {
          clearTimeout(gameplayResetTimer);
          gameplayResetTimer = null;
        }
      });
    }

    gamesContainer.appendChild(card);
  });
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action]');
  if (btn) {
    const action = btn.dataset.action;
    const idx = parseInt(btn.dataset.idx, 10);

    if (action === 'delNav') {
      deleteNavLink(idx);
      return;
    }

    const tabId = btn.dataset.tab;
    if (action === 'editName') editGameName(tabId, idx);
    else if (action === 'editCover') editCover(tabId, idx);
    else if (action === 'editGameplay') editGameplay(tabId, idx);
    else if (action === 'editMeta') editMeta(tabId, idx);
    else if (action === 'editComment') editComment(tabId, idx);
    else if (action === 'editLink') editLink(tabId, idx);
    else if (action === 'deleteGame') deleteGame(tabId, idx);
    else if (action === 'toggleGame') toggleGame(tabId, idx);
    return;
  }

  if (activeGameplayKey && !e.target.closest('.cover-wrap.has-gameplay')) {
    resetActiveGameplay();
  }
});

async function fetchGameCover(gameName) {
  try {
    const res = await fetch(CONFIG.SGDB_PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameName })
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (e) {
    console.error('Ошибка воркера:', e);
  }
  return {
    name: gameName,
    cover: 'https://placehold.co/600x900/1e1e1e/aaaaaa?text=No+Cover',
    year: ''
  };
}

async function processTxtUpload() {
  const tabName = document.getElementById('tabNameInput').value.trim();
  const fileInput = document.getElementById('txtFileInput');
  const statusEl = document.getElementById('uploadStatus');

  if (!tabName) {
    alert('Введите название списка!');
    return;
  }
  if (!fileInput.files.length) {
    alert('Выберите .txt файл!');
    return;
  }

  const text = await fileInput.files[0].text();
  const lines = text.split(String.fromCharCode(10)).map(l => l.trim()).filter(l => l.length > 0);

  if (!lines.length) {
    alert('Файл пуст!');
    return;
  }

  const newGames = [];
  for (let i = 0; i < lines.length; i++) {
    statusEl.textContent = 'Поиск обложки: ' + (i + 1) + ' из ' + lines.length + '...';
    const info = await fetchGameCover(lines[i]);
    newGames.push({
      name: lines[i],
      cover: info.cover,
      gameplay: '',
      platform: tabName,
      year: info.year || '',
      note: '',
      link: '',
      completed: false
    });
  }

  statusEl.textContent = 'Сохранение в GitHub...';
  const newTab = {
    id: 'tab_' + Date.now(),
    name: tabName,
    games: newGames
  };

  appData.tabs.push(newTab);
  currentTabId = newTab.id;

  const saved = await saveData();
  statusEl.textContent = saved ? 'Список сохранён!' : 'Ошибка сохранения!';
  document.getElementById('tabNameInput').value = '';
  fileInput.value = '';
  render();
}

async function addSingleGame() {
  const nameInput = document.getElementById('singleGameName');
  const platInput = document.getElementById('singleGamePlatform');
  const statusEl = document.getElementById('uploadStatus');

  const gameName = nameInput.value.trim();
  if (!gameName) {
    alert('Введите название игры!');
    return;
  }

  const currentTab = appData.tabs.find(t => t.id === currentTabId);
  if (!currentTab) {
    alert('Сначала создайте или выберите список!');
    return;
  }

  statusEl.textContent = 'Поиск обложки для "' + gameName + '"...';
  const info = await fetchGameCover(gameName);
  const platform = platInput.value.trim() || currentTab.name;

  currentTab.games.push({
    name: gameName,
    cover: info.cover,
    gameplay: '',
    platform: platform,
    year: info.year || '',
    note: '',
    link: '',
    completed: false
  });

  statusEl.textContent = 'Сохранение...';
  const saved = await saveData();
  statusEl.textContent = saved ? 'Игра добавлена!' : 'Ошибка сохранения!';
  nameInput.value = '';
  platInput.value = '';
  render();
}

async function toggleGame(tabId, index) {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab) return;
  tab.games[index].completed = !tab.games[index].completed;
  render();
  await saveData();
}

async function editGameName(tabId, index) {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab) return;
  const newName = prompt('Новое название игры:', tab.games[index].name);
  if (newName && newName.trim()) {
    tab.games[index].name = newName.trim();
    render();
    await saveData();
  }
}

async function editCover(tabId, index) {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab) return;
  const newUrl = prompt('Вставьте прямую ссылку на новую обложку:', tab.games[index].cover);
  if (newUrl && newUrl.trim()) {
    tab.games[index].cover = newUrl.trim();
    render();
    await saveData();
  }
}

async function editGameplay(tabId, index) {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab) return;
  const current = tab.games[index].gameplay || '';
  const newUrl = prompt('Вставьте ссылку на скриншот геймплея (оставьте пустым, чтобы убрать):', current);
  if (newUrl !== null) {
    tab.games[index].gameplay = newUrl.trim();
    render();
    await saveData();
  }
}

async function editMeta(tabId, index) {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab) return;
  const game = tab.games[index];
  const newPlat = prompt('Платформа:', game.platform || '');
  if (newPlat === null) return;
  const newYear = prompt('Год выпуска:', game.year || '');
  if (newYear === null) return;

  game.platform = newPlat.trim();
  game.year = newYear.trim();
  render();
  await saveData();
}

async function editComment(tabId, index) {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab) return;
  const current = tab.games[index].note || '';
  const newNote = prompt('Заметка к игре (появится при наведении):', current);
  if (newNote !== null) {
    tab.games[index].note = newNote.trim();
    render();
    await saveData();
  }
}

async function editLink(tabId, index) {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab) return;
  const current = tab.games[index].link || '';
  const newLink = prompt('Ссылка (отображается под заметкой):', current);
  if (newLink !== null) {
    tab.games[index].link = newLink.trim();
    render();
    await saveData();
  }
}

async function deleteGame(tabId, index) {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab) return;
  if (!confirm('Удалить игру "' + tab.games[index].name + '" из списка?')) return;
  tab.games.splice(index, 1);
  render();
  await saveData();
}

async function renameCurrentTab() {
  const tab = appData.tabs.find(t => t.id === currentTabId);
  if (!tab) return;
  const newName = prompt('Новое название списка:', tab.name);
  if (newName && newName.trim()) {
    tab.name = newName.trim();
    render();
    await saveData();
  }
}

async function moveTab(direction) {
  const idx = appData.tabs.findIndex(t => t.id === currentTabId);
  if (idx === -1) return;
  const targetIdx = idx + direction;
  if (targetIdx < 0 || targetIdx >= appData.tabs.length) return;

  const temp = appData.tabs[idx];
  appData.tabs[idx] = appData.tabs[targetIdx];
  appData.tabs[targetIdx] = temp;

  render();
  await saveData();
}

async function deleteCurrentTab() {
  const tab = appData.tabs.find(t => t.id === currentTabId);
  if (!tab) return;
  if (!confirm('Удалить весь список "' + tab.name + '"?')) return;

  appData.tabs = appData.tabs.filter(t => t.id !== currentTabId);
  currentTabId = appData.tabs.length ? appData.tabs[0].id : null;
  render();
  await saveData();
}

function downloadBackup() {
  const blob = new Blob([JSON.stringify(appData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const today = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = 'games-backup-' + today + '.json';
  a.click();
  URL.revokeObjectURL(url);
}

loadData();
