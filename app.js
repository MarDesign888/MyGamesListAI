const CONFIG = {
  GITHUB_USER: 'MarDesign888',
  GITHUB_REPO: 'MyGamesListAI',
  FILE_PATH: 'games.json',
  SGDB_PROXY_URL: 'https://mygameslistai.mario888.workers.dev'
};

let appData = { tabs: [], navLinks: [] };
let activeTabId = null;
let fileSha = '';
let ghToken = localStorage.getItem('gh_tracker_token') || '';
let activeGameplayKey = null;

const isAdmin = () => Boolean(ghToken);

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resetActiveGameplay() {
  if (!activeGameplayKey) return;
  const prevImg = document.querySelector('img[data-gameplay-key="' + activeGameplayKey + '"]');
  if (prevImg && prevImg.dataset.cover) {
    prevImg.src = prevImg.dataset.cover;
  }
  activeGameplayKey = null;
}

async function loadData() {
  const url = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH;
  try {
    const res = await fetch(url, { cache: 'no-store' });
    const json = await res.json();

    fileSha = json.sha;
    const content = decodeURIComponent(escape(atob(json.content)));
    const parsed = JSON.parse(content);
    appData = {
      tabs: Array.isArray(parsed.tabs) ? parsed.tabs : [],
      navLinks: Array.isArray(parsed.navLinks) ? parsed.navLinks : []
    };

    if (appData.tabs.length > 0 && !activeTabId) {
      activeTabId = appData.tabs[0].id;
    }
    render();
  } catch (err) {
    console.error('Ошибка загрузки games.json:', err);
  }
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
    return true;
  } else {
    if (statusEl) statusEl.textContent = '';
    alert('Ошибка сохранения! Проверь права GitHub токена.');
    return false;
  }
}

function renderNav() {
  const navEl = document.getElementById('topNav');
  if (!navEl) return;

  let html = '<a href="./" class="nav-item active">🎮 Игры</a>';

  appData.navLinks.forEach((link, idx) => {
    html += '<div class="nav-link-wrap">';
    html += '<a href="' + escapeHtml(link.url) + '" class="nav-item" target="_blank" rel="noopener noreferrer">' + escapeHtml(link.title) + '</a>';
    if (isAdmin()) {
      html += '<button type="button" class="nav-mini-btn" title="Редактировать" onclick="editNavLink(' + idx + ')">✏️</button>';
      html += '<button type="button" class="nav-mini-btn danger" title="Удалить" onclick="deleteNavLink(' + idx + ')">×</button>';
    }
    html += '</div>';
  });

  if (isAdmin()) {
    html += '<button type="button" class="nav-add-btn" onclick="addNavLink()">+ В меню</button>';
  }

  navEl.innerHTML = html;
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

  renderNav();
  renderStats();

  const tabsEl = document.getElementById('tabs');
  tabsEl.innerHTML = '';

  appData.tabs.forEach(tab => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tab' + (tab.id === activeTabId ? ' active' : '');
    const doneCount = tab.games.filter(g => g.completed).length;
    btn.textContent = tab.title + ' (' + doneCount + '/' + tab.games.length + ')';
    btn.onclick = () => {
      activeTabId = tab.id;
      render();
    };
    tabsEl.appendChild(btn);
  });

  const toolbar = document.getElementById('toolbar');
  const gridEl = document.getElementById('gamesGrid');
  gridEl.innerHTML = '';

  const globalSearch = document.getElementById('globalSearchCheck')?.checked;
  const query = (document.getElementById('searchInput')?.value || '').trim().toLowerCase();
  const filter = document.getElementById('filterSelect')?.value || 'all';
  const sortMode = document.getElementById('sortSelect')?.value || 'default';

  const currentTab = appData.tabs.find(t => t.id === activeTabId);

  if (!currentTab && !globalSearch) {
    if (toolbar) toolbar.style.display = 'none';
    return;
  }

  if (toolbar) toolbar.style.display = 'flex';

  const adminTabControls = document.getElementById('adminTabControls');
  if (adminTabControls) {
    adminTabControls.style.display = (isAdmin() && !globalSearch && currentTab) ? 'flex' : 'none';
  }

  let items = [];
  if (globalSearch) {
    appData.tabs.forEach(tab => {
      tab.games.forEach((game, idx) => {
        items.push({ game, tabId: tab.id, tabTitle: tab.title, originalIndex: idx });
      });
    });
  } else if (currentTab) {
    currentTab.games.forEach((game, idx) => {
      items.push({ game, tabId: currentTab.id, tabTitle: currentTab.title, originalIndex: idx });
    });
  }

  items = items.filter(({ game }) => {
    if (filter === 'todo' && game.completed) return false;
    if (filter === 'done' && !game.completed) return false;
    if (query) {
      const hay = [game.name, game.comment, game.platform, game.year].join(' ').toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  if (sortMode === 'name-asc') {
    items.sort((a, b) => a.game.name.localeCompare(b.game.name, 'ru'));
  } else if (sortMode === 'name-desc') {
    items.sort((a, b) => b.game.name.localeCompare(a.game.name, 'ru'));
  } else if (sortMode === 'year-desc') {
    items.sort((a, b) => (parseInt(b.game.year, 10) || 0) - (parseInt(a.game.year, 10) || 0));
  } else if (sortMode === 'year-asc') {
    items.sort((a, b) => (parseInt(a.game.year, 10) || 9999) - (parseInt(b.game.year, 10) || 9999));
  }

  items.forEach(({ game, tabId, tabTitle, originalIndex }) => {
    const card = document.createElement('div');
    card.className = 'card' + (game.completed ? ' completed' : '');

    const hasGameplay = Boolean(game.gameplay && game.gameplay.trim() && !game.completed);
    const gameplayKey = tabId + '_' + originalIndex;

    let badgesHtml = '';
    if (globalSearch) {
      badgesHtml += '<span class="badge tab-badge">' + escapeHtml(tabTitle) + '</span>';
    }
    if (game.platform) {
      badgesHtml += '<span class="badge">' + escapeHtml(game.platform) + '</span>';
    }
    if (game.year) {
      badgesHtml += '<span class="badge">' + escapeHtml(game.year) + '</span>';
    }

    let commentIndicator = '';
    let commentOverlay = '';
    if (game.comment && game.comment.trim()) {
      commentIndicator = '<div class="comment-indicator">💬 Заметка</div>';
      commentOverlay = '<div class="comment-overlay">' + escapeHtml(game.comment) + '</div>';
    }

    let linkHtml = '';
    if (game.link && game.link.trim()) {
      linkHtml = '<a class="game-link" href="' + escapeHtml(game.link.trim()) + '" target="_blank" rel="noopener noreferrer">🔗 Ссылка</a>';
    }

    let adminButtons = '';
    if (isAdmin()) {
      adminButtons =
        '<div class="actions">' +
          '<button type="button" class="icon-btn" title="Редактировать название" onclick="editGameName('' + tabId + '',' + originalIndex + ')">✏️</button>' +
          '<button type="button" class="icon-btn" title="Заменить обложку" onclick="editCover('' + tabId + '',' + originalIndex + ')">🖼️</button>' +
          '<button type="button" class="icon-btn" title="Скриншот геймплея" onclick="editGameplay('' + tabId + '',' + originalIndex + ')">🎮</button>' +
          '<button type="button" class="icon-btn" title="Платформа и год" onclick="editMeta('' + tabId + '',' + originalIndex + ')">📅</button>' +
          '<button type="button" class="icon-btn" title="Заметка" onclick="editComment('' + tabId + '',' + originalIndex + ')">💬</button>' +
          '<button type="button" class="icon-btn" title="Ссылка" onclick="editLink('' + tabId + '',' + originalIndex + ')">🔗</button>' +
          '<button type="button" class="icon-btn danger-btn" title="Удалить игру" onclick="deleteGame('' + tabId + '',' + originalIndex + ')">🗑️</button>' +
          '<button type="button" class="icon-btn check-btn" title="Пройдено" onclick="toggleGame('' + tabId + '',' + originalIndex + ')">✓</button>' +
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
        '<div class="game-title">' + escapeHtml(game.name) + '</div>' +
        (badgesHtml ? '<div class="meta-row">' + badgesHtml + '</div>' : '') +
        commentIndicator +
        linkHtml +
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
    }

    gridEl.appendChild(card);
  });
}

document.addEventListener('click', (e) => {
  if (activeGameplayKey && !e.target.closest('.cover-wrap')) {
    resetActiveGameplay();
  }
});

window.addNavLink = async () => {
  const title = prompt('Название пункта меню (например, 📚 Книги):');
  if (!title || !title.trim()) return;
  const url = prompt('Ссылка (URL):');
  if (!url || !url.trim()) return;
  appData.navLinks.push({ title: title.trim(), url: url.trim() });
  render();
  await saveData('Меню обновлено...');
};

window.editNavLink = async (idx) => {
  const item = appData.navLinks[idx];
  if (!item) return;
  const title = prompt('Название пункта меню:', item.title);
  if (!title || !title.trim()) return;
  const url = prompt('Ссылка (URL):', item.url);
  if (!url || !url.trim()) return;
  appData.navLinks[idx] = { title: title.trim(), url: url.trim() };
  render();
  await saveData('Меню обновлено...');
};

window.deleteNavLink = async (idx) => {
  if (!confirm('Удалить этот пункт из меню?')) return;
  appData.navLinks.splice(idx, 1);
  render();
  await saveData('Пункт меню удалён...');
};

function findGame(tabId, idx) {
  const tab = appData.tabs.find(t => t.id === tabId);
  return tab ? tab.games[idx] : null;
}

window.toggleGame = async (tabId, idx) => {
  const game = findGame(tabId, idx);
  if (!game) return;
  game.completed = !game.completed;
  render();
  await saveData('Обновляем статус...');
};

window.editGameName = async (tabId, idx) => {
  const game = findGame(tabId, idx);
  if (!game) return;
  const newName = prompt('Новое название игры:', game.name);
  if (newName && newName.trim()) {
    game.name = newName.trim();
    render();
    await saveData('Название обновлено...');
  }
};

window.editCover = async (tabId, idx) => {
  const game = findGame(tabId, idx);
  if (!game) return;
  const newUrl = prompt('Прямая ссылка на обложку:', game.cover);
  if (newUrl && newUrl.trim()) {
    game.cover = newUrl.trim();
    render();
    await saveData('Обложка обновлена...');
  }
};

window.editGameplay = async (tabId, idx) => {
  const game = findGame(tabId, idx);
  if (!game) return;
  const newUrl = prompt('Прямая ссылка на скриншот геймплея (оставьте пустым, чтобы убрать):', game.gameplay || '');
  if (newUrl !== null) {
    game.gameplay = newUrl.trim();
    render();
    await saveData('Скриншот геймплея обновлён...');
  }
};

window.editMeta = async (tabId, idx) => {
  const game = findGame(tabId, idx);
  if (!game) return;
  const platform = prompt('Платформа (например, PC, Sega, PS2):', game.platform || '');
  if (platform === null) return;
  const year = prompt('Год выпуска:', game.year || '');
  if (year === null) return;
  game.platform = platform.trim();
  game.year = year.trim();
  render();
  await saveData('Данные обновлены...');
};

window.editComment = async (tabId, idx) => {
  const game = findGame(tabId, idx);
  if (!game) return;
  const comment = prompt('Заметка к игре (оставьте пустым, чтобы удалить):', game.comment || '');
  if (comment !== null) {
    game.comment = comment.trim();
    render();
    await saveData('Заметка сохранена...');
  }
};

window.editLink = async (tabId, idx) => {
  const game = findGame(tabId, idx);
  if (!game) return;
  const link = prompt('Ссылка (оставьте пустым, чтобы удалить):', game.link || '');
  if (link !== null) {
    game.link = link.trim();
    render();
    await saveData('Ссылка сохранена...');
  }
};

window.deleteGame = async (tabId, idx) => {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab || !tab.games[idx]) return;
  if (!confirm('Удалить игру «' + tab.games[idx].name + '»?')) return;
  tab.games.splice(idx, 1);
  render();
  await saveData('Игра удалена...');
};

async function fetchGameInfo(gameName, defaultPlatform) {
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
      year: data.year ? String(data.year) : '',
      platform: defaultPlatform || '',
      comment: '',
      link: '',
      completed: false
    };
  } catch {
    return {
      name: gameName,
      cover: 'https://placehold.co/600x900/1e1e1e/aaaaaa?text=No+Cover',
      gameplay: '',
      year: '',
      platform: defaultPlatform || '',
      comment: '',
      link: '',
      completed: false
    };
  }
}

document.getElementById('uploadBtn').onclick = async () => {
  const title = document.getElementById('tabTitle').value.trim();
  const fileInput = document.getElementById('txtFile');
  const statusEl = document.getElementById('statusText');

  if (!title || !fileInput.files[0]) {
    return alert('Укажи название списка и выбери .txt файл');
  }

  const text = await fileInput.files[0].text();
  const lines = text.split(String.fromCharCode(10)).map(l => l.replace(String.fromCharCode(13), '').trim()).filter(Boolean);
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
  await saveData('Сохраняем список в GitHub...');
  document.getElementById('tabTitle').value = '';
  fileInput.value = '';
};

document.getElementById('addSingleGameBtn').onclick = async () => {
  const currentTab = appData.tabs.find(t => t.id === activeTabId);
  if (!currentTab) return alert('Сначала выбери или создай список');

  const nameInput = document.getElementById('singleGameName');
  const platformInput = document.getElementById('singleGamePlatform');
  const gameName = nameInput.value.trim();
  if (!gameName) return alert('Введи название игры');

  const platform = platformInput.value.trim() || currentTab.title;
  document.getElementById('statusText').textContent = 'Ищем обложку для ' + gameName + '...';

  const gameObj = await fetchGameInfo(gameName, platform);
  currentTab.games.push(gameObj);

  nameInput.value = '';
  platformInput.value = '';
  render();
  await saveData('Игра добавлена...');
};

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

document.getElementById('deleteTabBtn').onclick = async () => {
  if (!confirm('Точно удалить этот список целиком?')) return;
  appData.tabs = appData.tabs.filter(t => t.id !== activeTabId);
  activeTabId = appData.tabs[0] ? appData.tabs[0].id : null;
  render();
  await saveData('Список удалён...');
};

document.getElementById('moveTabLeftBtn').onclick = async () => {
  const idx = appData.tabs.findIndex(t => t.id === activeTabId);
  if (idx > 0) {
    const tmp = appData.tabs[idx - 1];
    appData.tabs[idx - 1] = appData.tabs[idx];
    appData.tabs[idx] = tmp;
    render();
    await saveData('Порядок вкладок сохранён...');
  }
};

document.getElementById('moveTabRightBtn').onclick = async () => {
  const idx = appData.tabs.findIndex(t => t.id === activeTabId);
  if (idx >= 0 && idx < appData.tabs.length - 1) {
    const tmp = appData.tabs[idx + 1];
    appData.tabs[idx + 1] = appData.tabs[idx];
    appData.tabs[idx] = tmp;
    render();
    await saveData('Порядок вкладок сохранён...');
  }
};

document.getElementById('searchInput').oninput = render;
document.getElementById('globalSearchCheck').onchange = render;
document.getElementById('filterSelect').onchange = render;
document.getElementById('sortSelect').onchange = render;

document.getElementById('backupBtn').onclick = () => {
  const blob = new Blob([JSON.stringify(appData, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  a.href = URL.createObjectURL(blob);
  a.download = 'games-backup-' + dateStr + '.json';
  a.click();
};

document.getElementById('loginBtn').onclick = () => {
  if (isAdmin()) {
    localStorage.removeItem('gh_tracker_token');
    ghToken = '';
    render();
  } else {
    const token = prompt('Введи GitHub Personal Access Token:');
    if (token) {
      localStorage.setItem('gh_tracker_token', token.trim());
      ghToken = token.trim();
      render();
    }
  }
};

loadData();
