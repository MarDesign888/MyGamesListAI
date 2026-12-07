const CONFIG = {
  GITHUB_USER: 'MarDesign888',
  GITHUB_REPO: 'MyGamesListAI',
  FILE_PATH: 'games.json',
  SGDB_PROXY_URL: 'https://mygameslistai.mario888.workers.dev'
};

let state = {
  tabs: [],
  navLinks: [],
  activeTabId: null,
  globalHero: '',
  heroOpacity: 0.35,
  heroHeight: 420
};

let githubToken = localStorage.getItem('gh_token') || '';
let fileSha = '';
let searchQuery = '';
let searchAllTabs = false;
let statusFilter = 'all';
let sortOrder = 'default';
let cardTimers = {};

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getEl(ids) {
  for (let i = 0; i < ids.length; i++) {
    const el = document.getElementById(ids[i]);
    if (el) return el;
  }
  return null;
}

function showStatus(msg, isError = false) {
  const el = getEl(['statusMsg', 'statusBar', 'status']);
  if (!el) return;
  el.textContent = msg;
  el.style.color = isError ? '#ff6b6b' : '#66c0f4';
  if (msg) {
    setTimeout(() => {
      if (el.textContent === msg) el.textContent = '';
    }, 5000);
  }
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToUtf8(b64) {
  const clean = b64.split('\n').join('').split('\r').join('');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

async function loadData() {
  try {
    const url = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH + '?t=' + Date.now();
    const headers = { 'Accept': 'application/vnd.github.v3+json' };
    if (githubToken) {
      headers['Authorization'] = 'token ' + githubToken;
    }
    const res = await fetch(url, { headers });
    if (res.ok) {
      const data = await res.json();
      fileSha = data.sha;
      const parsed = JSON.parse(base64ToUtf8(data.content));
      normalizeLoadedData(parsed);
    } else {
      const rawUrl = 'https://raw.githubusercontent.com/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/main/' + CONFIG.FILE_PATH + '?t=' + Date.now();
      const rawRes = await fetch(rawUrl);
      if (rawRes.ok) {
        const parsed = await rawRes.json();
        normalizeLoadedData(parsed);
      }
    }
  } catch (e) {
    console.error(e);
    showStatus('Ошибка загрузки данных: ' + e.message, true);
  }
  renderAll();
}

function normalizeLoadedData(parsed) {
  if (Array.isArray(parsed)) {
    state.tabs = parsed;
    state.navLinks = [];
  } else if (parsed && typeof parsed === 'object') {
    state.tabs = Array.isArray(parsed.tabs) ? parsed.tabs : (Array.isArray(parsed.lists) ? parsed.lists : []);
    state.navLinks = Array.isArray(parsed.navLinks) ? parsed.navLinks : [];
    state.globalHero = parsed.globalHero || '';
    state.heroOpacity = parsed.heroOpacity !== undefined ? parsed.heroOpacity : 0.35;
    state.heroHeight = parsed.heroHeight !== undefined ? parsed.heroHeight : 420;
  }
  state.tabs = state.tabs.map((t, idx) => ({
    id: t.id || ('tab_' + Date.now() + '_' + idx),
    title: t.title || t.name || ('Список ' + (idx + 1)),
    hero: t.hero || '',
    games: Array.isArray(t.games) ? t.games.map((g, gIdx) => ({
      id: g.id || ('game_' + Date.now() + '_' + idx + '_' + gIdx),
      name: g.name || 'Без названия',
      cover: g.cover || 'https://placehold.co/600x900/16202d/66c0f4?text=No+Cover',
      gameplay: g.gameplay || '',
      year: g.year || '',
      platform: g.platform || '',
      comment: g.comment || '',
      link: g.link || '',
      completed: Boolean(g.completed)
    })) : []
  }));
  if (state.tabs.length > 0) {
    const exists = state.tabs.some(t => t.id === state.activeTabId);
    if (!exists) state.activeTabId = state.tabs[0].id;
  } else {
    state.activeTabId = null;
  }
}

async function saveData(commitMsg) {
  if (!githubToken) {
    showStatus('Войдите в режим автора для сохранения изменений', true);
    return false;
  }
  showStatus('Сохранение на GitHub...');
  try {
    const apiUrl = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH;
    if (!fileSha) {
      const checkRes = await fetch(apiUrl + '?t=' + Date.now(), {
        headers: { 'Authorization': 'token ' + githubToken }
      });
      if (checkRes.ok) {
        const checkData = await checkRes.json();
        fileSha = checkData.sha;
      }
    }
    const payload = {
      tabs: state.tabs,
      navLinks: state.navLinks,
      globalHero: state.globalHero,
      heroOpacity: state.heroOpacity,
      heroHeight: state.heroHeight
    };
    const body = {
      message: commitMsg || 'Update games list',
      content: utf8ToBase64(JSON.stringify(payload, null, 2))
    };
    if (fileSha) body.sha = fileSha;

    const res = await fetch(apiUrl, {
      method: 'PUT',
      headers: {
        'Authorization': 'token ' + githubToken,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.message || ('HTTP ' + res.status));
    }
    const resData = await res.json();
    fileSha = resData.content.sha;
    showStatus('Сохранено!');
    return true;
  } catch (e) {
    console.error(e);
    showStatus('Ошибка сохранения: ' + e.message, true);
    return false;
  }
}

function getActiveTab() {
  return state.tabs.find(t => t.id === state.activeTabId) || null;
}

function renderAll() {
  updateAuthUI();
  applyHeroBackground();
  renderNavMenu();
  renderOverallProgress();
  renderTabs();
  renderGames();
}

function updateAuthUI() {
  const isAuthor = Boolean(githubToken);
  document.body.classList.toggle('is-author', isAuthor);
  const authBtn = getEl(['authBtn', 'loginBtn']);
  if (authBtn) {
    authBtn.textContent = isAuthor ? '🔓 Выйти (Автор)' : '🔐 Вход для автора';
  }
  const adminPanel = getEl(['adminPanel', 'authorPanel', 'settingsPanel']);
  if (adminPanel) {
    adminPanel.style.display = isAuthor ? 'block' : 'none';
  }
  const listControls = getEl(['listAdminControls', 'tabActionsBar']);
  if (listControls) {
    listControls.style.display = isAuthor ? 'flex' : 'none';
  }
}

function applyHeroBackground() {
  const activeTab = getActiveTab();
  const heroUrl = (activeTab && activeTab.hero) ? activeTab.hero : state.globalHero;
  const heroEl = getEl(['heroBg', 'heroBanner', 'heroBackground']);
  if (heroEl) {
    if (heroUrl) {
      heroEl.style.backgroundImage = 'url("' + heroUrl.replace(/"/g, '%22') + '")';
      heroEl.style.opacity = String(state.heroOpacity);
      heroEl.style.height = state.heroHeight + 'px';
      heroEl.style.display = 'block';
    } else {
      heroEl.style.backgroundImage = 'none';
    }
  }
  const opInput = getEl(['heroOpacityInput', 'bgOpacity']);
  if (opInput) opInput.value = state.heroOpacity;
  const hInput = getEl(['heroHeightInput', 'bgHeight']);
  if (hInput) hInput.value = state.heroHeight;
}

function renderNavMenu() {
  const container = getEl(['topNav', 'navMenu', 'headerNav']);
  if (!container) return;
  const isAuthor = Boolean(githubToken);
  let html = '<a href="./" class="nav-link active">🎮 Игры</a>';
  state.navLinks.forEach((item, idx) => {
    html += '<span class="nav-item-wrap">' +
      '<a href="' + escapeHtml(item.url) + '" class="nav-link" target="_blank" rel="noopener">' + escapeHtml(item.title) + '</a>' +
      (isAuthor ? '<button type="button" class="nav-del-btn" data-nav-idx="' + idx + '" title="Удалить ссылку">×</button>' : '') +
      '</span>';
  });
  if (isAuthor) {
    html += '<button type="button" id="addNavLinkBtn" class="btn-nav-add">+ Ссылка</button>';
  }
  container.innerHTML = html;

  const addBtn = document.getElementById('addNavLinkBtn');
  if (addBtn) {
    addBtn.onclick = async () => {
      const title = prompt('Название пункта меню (например: 📚 Книги):');
      if (!title || !title.trim()) return;
      const url = prompt('Ссылка (URL):');
      if (!url || !url.trim()) return;
      state.navLinks.push({ title: title.trim(), url: url.trim() });
      renderNavMenu();
      await saveData('Add nav link');
    };
  }
  container.querySelectorAll('.nav-del-btn').forEach(btn => {
    btn.onclick = async () => {
      const idx = parseInt(btn.getAttribute('data-nav-idx'), 10);
      if (confirm('Удалить ссылку из меню?')) {
        state.navLinks.splice(idx, 1);
        renderNavMenu();
        await saveData('Remove nav link');
      }
    };
  });
}

function renderOverallProgress() {
  let total = 0;
  let completed = 0;
  state.tabs.forEach(t => {
    if (Array.isArray(t.games)) {
      total += t.games.length;
      completed += t.games.filter(g => g.completed).length;
    }
  });
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  const textEl = getEl(['overallProgressText', 'progressText', 'statsText']);
  if (textEl) {
    textEl.textContent = 'Общий прогресс: ' + completed + ' из ' + total + ' игр (' + pct + '%)';
  }
  const barEl = getEl(['overallProgressFill', 'progressFill', 'progressBarFill']);
  if (barEl) {
    barEl.style.width = pct + '%';
  }
}

function renderTabs() {
  const container = getEl(['tabsContainer', 'tabsBar', 'tabs']);
  if (!container) return;
  if (state.tabs.length === 0) {
    container.innerHTML = '';
    return;
  }
  let html = '';
  state.tabs.forEach(tab => {
    const isActive = tab.id === state.activeTabId;
    const doneCount = tab.games.filter(g => g.completed).length;
    html += '<button type="button" class="tab-btn' + (isActive ? ' active' : '') + '" data-tab-id="' + escapeHtml(tab.id) + '">' +
      escapeHtml(tab.title) + ' <span class="tab-count">(' + doneCount + '/' + tab.games.length + ')</span>' +
      '</button>';
  });
  container.innerHTML = html;

  container.querySelectorAll('.tab-btn').forEach(btn => {
    btn.onclick = () => {
      state.activeTabId = btn.getAttribute('data-tab-id');
      applyHeroBackground();
      renderTabs();
      renderGames();
    };
  });
}

function renderGames() {
  const grid = getEl(['gamesGrid', 'cardsGrid', 'gamesContainer']);
  if (!grid) return;

  let items = [];
  if (searchAllTabs && searchQuery.trim()) {
    state.tabs.forEach(tab => {
      tab.games.forEach((game, idx) => {
        items.push({ game, tabId: tab.id, tabTitle: tab.title, origIdx: idx });
      });
    });
  } else {
    const activeTab = getActiveTab();
    if (!activeTab) {
      grid.innerHTML = '<div class="empty-msg">Списки пока не созданы</div>';
      return;
    }
    activeTab.games.forEach((game, idx) => {
      items.push({ game, tabId: activeTab.id, tabTitle: activeTab.title, origIdx: idx });
    });
  }

  const q = searchQuery.trim().toLowerCase();
  if (q) {
    items = items.filter(it => {
      const g = it.game;
      return (g.name && g.name.toLowerCase().includes(q)) ||
        (g.comment && g.comment.toLowerCase().includes(q)) ||
        (g.platform && g.platform.toLowerCase().includes(q));
    });
  }

  if (statusFilter === 'completed') {
    items = items.filter(it => it.game.completed);
  } else if (statusFilter === 'uncompleted') {
    items = items.filter(it => !it.game.completed);
  }

  if (sortOrder === 'name-asc') {
    items.sort((a, b) => a.game.name.localeCompare(b.game.name));
  } else if (sortOrder === 'name-desc') {
    items.sort((a, b) => b.game.name.localeCompare(a.game.name));
  } else if (sortOrder === 'year-desc') {
    items.sort((a, b) => (parseInt(b.game.year, 10) || 0) - (parseInt(a.game.year, 10) || 0));
  } else if (sortOrder === 'year-asc') {
    items.sort((a, b) => (parseInt(a.game.year, 10) || 9999) - (parseInt(b.game.year, 10) || 9999));
  }

  if (items.length === 0) {
    grid.innerHTML = '<div class="empty-msg">Игры не найдены</div>';
    return;
  }

  const isAuthor = Boolean(githubToken);
  let html = '';
  items.forEach(it => {
    const g = it.game;
    const cardKey = it.tabId + '__' + g.id;
    const hasGameplay = Boolean(g.gameplay && g.gameplay.trim());
    const hasComment = Boolean(g.comment && g.comment.trim());

    html += '<div class="game-card' + (g.completed ? ' completed' : '') + '" data-card-key="' + escapeHtml(cardKey) + '" data-tab-id="' + escapeHtml(it.tabId) + '" data-game-id="' + escapeHtml(g.id) + '" data-side="0">';

    html += '<div class="card-media" title="Нажмите, чтобы переключить сторону карточки">';
    if (g.completed) {
      html += '<div class="completed-badge">✓ ПРОЙДЕНО</div>';
    }
    if (searchAllTabs && q) {
      html += '<div class="tab-source-badge">' + escapeHtml(it.tabTitle) + '</div>';
    }

    html += '<div class="card-side side-cover active">' +
      '<img src="' + escapeHtml(g.cover) + '" alt="' + escapeHtml(g.name) + '" loading="lazy">' +
      '</div>';

    if (hasGameplay) {
      html += '<div class="card-side side-gameplay">' +
        '<img src="' + escapeHtml(g.gameplay) + '" alt="Gameplay" loading="lazy">' +
        '</div>';
    }

    html += '<div class="card-side side-notes">' +
      '<div class="notes-box">' +
      '<div class="notes-header">📝 Заметки</div>' +
      '<div class="notes-body">' + (hasComment ? escapeHtml(g.comment) : '<span class="notes-empty">Заметок пока нет</span>') + '</div>' +
      '</div>' +
      '</div>';

    html += '<div class="side-dots">' +
      '<span class="dot active" data-dot="0"></span>' +
      (hasGameplay ? '<span class="dot" data-dot="1"></span>' : '') +
      '<span class="dot" data-dot="2"></span>' +
      '</div>';

    html += '</div>'; // end card-media

    html += '<div class="card-info">' +
      '<div class="game-title" title="' + escapeHtml(g.name) + '">' + escapeHtml(g.name) + '</div>' +
      '<div class="game-meta">' +
      (g.platform ? '<span class="meta-badge platform-badge">' + escapeHtml(g.platform) + '</span>' : '') +
      (g.year ? '<span class="meta-badge year-badge">' + escapeHtml(g.year) + '</span>' : '') +
      '</div>';

    if (hasComment) {
      html += '<div class="game-note-indicator" title="' + escapeHtml(g.comment) + '">💬 Заметка</div>';
    }
    if (g.link) {
      html += '<div class="game-link-row"><a href="' + escapeHtml(g.link) + '" target="_blank" rel="noopener">🔗 Ссылка</a></div>';
    }

    if (isAuthor) {
      html += '<div class="card-actions">' +
        '<button type="button" class="act-btn act-complete' + (g.completed ? ' is-done' : '') + '" data-act="complete" title="Отметить пройденной">✓</button>' +
        '<button type="button" class="act-btn" data-act="edit-name" title="Изменить название">✏️</button>' +
        '<button type="button" class="act-btn" data-act="edit-cover" title="Заменить обложку">🖼️</button>' +
        '<button type="button" class="act-btn" data-act="edit-gameplay" title="Скриншот геймплея">🎮</button>' +
        '<button type="button" class="act-btn" data-act="edit-meta" title="Платформа и год">📅</button>' +
        '<button type="button" class="act-btn" data-act="edit-comment" title="Заметка">💬</button>' +
        '<button type="button" class="act-btn" data-act="edit-link" title="Ссылка">🔗</button>' +
        '<button type="button" class="act-btn act-del" data-act="delete" title="Удалить игру">🗑️</button>' +
        '</div>';
    }

    html += '</div></div>';
  });

  grid.innerHTML = html;
  bindCardEvents(grid);
}

function setCardSide(card, nextSide) {
  card.setAttribute('data-side', String(nextSide));
  const coverEl = card.querySelector('.side-cover');
  const gpEl = card.querySelector('.side-gameplay');
  const notesEl = card.querySelector('.side-notes');

  if (coverEl) coverEl.classList.toggle('active', nextSide === 0);
  if (gpEl) gpEl.classList.toggle('active', nextSide === 1);
  if (notesEl) notesEl.classList.toggle('active', nextSide === 2);

  card.querySelectorAll('.dot').forEach(d => {
    d.classList.toggle('active', parseInt(d.getAttribute('data-dot'), 10) === nextSide);
  });
}

function bindCardEvents(grid) {
  grid.querySelectorAll('.game-card').forEach(card => {
    const cardKey = card.getAttribute('data-card-key');
    const tabId = card.getAttribute('data-tab-id');
    const gameId = card.getAttribute('data-game-id');
    const media = card.querySelector('.card-media');

    if (media) {
      media.onclick = () => {
        const isCompleted = card.classList.contains('completed');
        const hasGameplay = Boolean(card.querySelector('.side-gameplay'));
        const curSide = parseInt(card.getAttribute('data-side') || '0', 10);

        let sides = [0];
        if (!isCompleted && hasGameplay) sides.push(1);
        sides.push(2);

        const curPos = sides.indexOf(curSide);
        const nextSide = sides[(curPos + 1) % sides.length];
        setCardSide(card, nextSide);
      };
    }

    card.addEventListener('mouseleave', () => {
      const curSide = parseInt(card.getAttribute('data-side') || '0', 10);
      if (curSide !== 0) {
        if (cardTimers[cardKey]) clearTimeout(cardTimers[cardKey]);
        cardTimers[cardKey] = setTimeout(() => {
          setCardSide(card, 0);
        }, 2500);
      }
    });

    card.addEventListener('mouseenter', () => {
      if (cardTimers[cardKey]) {
        clearTimeout(cardTimers[cardKey]);
        delete cardTimers[cardKey];
      }
    });

    card.querySelectorAll('.act-btn').forEach(btn => {
      btn.onclick = async (e) => {
        e.stopPropagation();
        const act = btn.getAttribute('data-act');
        await handleGameAction(tabId, gameId, act);
      };
    });
  });
}

async function handleGameAction(tabId, gameId, act) {
  const tab = state.tabs.find(t => t.id === tabId);
  if (!tab) return;
  const idx = tab.games.findIndex(g => g.id === gameId);
  if (idx === -1) return;
  const game = tab.games[idx];

  if (act === 'complete') {
    game.completed = !game.completed;
    renderAll();
    await saveData('Toggle completed: ' + game.name);
  } else if (act === 'edit-name') {
    const val = prompt('Новое название игры:', game.name);
    if (val && val.trim()) {
      game.name = val.trim();
      renderGames();
      await saveData('Rename game: ' + game.name);
    }
  } else if (act === 'edit-cover') {
    const val = prompt('Ссылка на новую обложку:', game.cover);
    if (val !== null && val.trim()) {
      game.cover = val.trim();
      renderGames();
      await saveData('Update cover: ' + game.name);
    }
  } else if (act === 'edit-gameplay') {
    const val = prompt('Ссылка на скриншот геймплея (оставьте пустым, чтобы убрать):', game.gameplay || '');
    if (val !== null) {
      game.gameplay = val.trim();
      renderGames();
      await saveData('Update gameplay: ' + game.name);
    }
  } else if (act === 'edit-meta') {
    const plat = prompt('Платформа:', game.platform || '');
    if (plat === null) return;
    const yr = prompt('Год выпуска:', game.year || '');
    if (yr === null) return;
    game.platform = plat.trim();
    game.year = yr.trim();
    renderGames();
    await saveData('Update meta: ' + game.name);
  } else if (act === 'edit-comment') {
    const val = prompt('Заметка к игре (оставьте пустым, чтобы удалить):', game.comment || '');
    if (val !== null) {
      game.comment = val.trim();
      renderGames();
      await saveData('Update comment: ' + game.name);
    }
  } else if (act === 'edit-link') {
    const val = prompt('Ссылка (на прохождение, русификатор и т.д.):', game.link || '');
    if (val !== null) {
      game.link = val.trim();
      renderGames();
      await saveData('Update link: ' + game.name);
    }
  } else if (act === 'delete') {
    if (confirm('Удалить игру «' + game.name + '» из списка?')) {
      tab.games.splice(idx, 1);
      renderAll();
      await saveData('Delete game: ' + game.name);
    }
  }
}

async function fetchGameMetaFromWorker(gameName) {
  try {
    const res = await fetch(CONFIG.SGDB_PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameName })
    });
    if (res.ok) {
      const data = await res.json();
      return {
        cover: data.cover || 'https://placehold.co/600x900/16202d/66c0f4?text=No+Cover',
        year: data.year ? String(data.year) : ''
      };
    }
  } catch (e) {
    console.error(e);
  }
  return {
    cover: 'https://placehold.co/600x900/16202d/66c0f4?text=No+Cover',
    year: ''
  };
}

function initUIEvents() {
  const authBtn = getEl(['authBtn', 'loginBtn']);
  if (authBtn) {
    authBtn.onclick = () => {
      if (githubToken) {
        githubToken = '';
        localStorage.removeItem('gh_token');
        renderAll();
      } else {
        const tok = prompt('Введите GitHub Personal Access Token (ghp_...):');
        if (tok && tok.trim()) {
          githubToken = tok.trim();
          localStorage.setItem('gh_token', githubToken);
          loadData();
        }
      }
    };
  }

  const backupBtn = getEl(['backupBtn', 'downloadBackupBtn']);
  if (backupBtn) {
    backupBtn.onclick = () => {
      const payload = {
        tabs: state.tabs,
        navLinks: state.navLinks,
        globalHero: state.globalHero,
        heroOpacity: state.heroOpacity,
        heroHeight: state.heroHeight
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      const d = new Date().toISOString().slice(0, 10);
      a.download = 'games-backup-' + d + '.json';
      a.click();
    };
  }

  // Settings collapse & sub-tabs
  const toggleSettingsBtn = getEl(['toggleSettingsBtn', 'collapseSettingsBtn']);
  const settingsBody = getEl(['settingsBody', 'adminPanelBody']);
  if (toggleSettingsBtn && settingsBody) {
    toggleSettingsBtn.onclick = () => {
      const isHidden = settingsBody.style.display === 'none';
      settingsBody.style.display = isHidden ? 'block' : 'none';
      toggleSettingsBtn.textContent = isHidden ? '▲ Свернуть' : '▼ Развернуть';
    };
  }

  document.querySelectorAll('[data-settings-tab]').forEach(btn => {
    btn.onclick = () => {
      const target = btn.getAttribute('data-settings-tab');
      document.querySelectorAll('[data-settings-tab]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const paneLists = getEl(['settingsTabLists', 'tabListsPane']);
      const paneBg = getEl(['settingsTabBg', 'tabBgPane']);
      if (paneLists) paneLists.style.display = target === 'lists' ? 'block' : 'none';
      if (paneBg) paneBg.style.display = target === 'bg' ? 'block' : 'none';
    };
  });

  // Upload TXT list
  const uploadTxtBtn = getEl(['uploadTxtBtn', 'importTxtBtn']);
  if (uploadTxtBtn) {
    uploadTxtBtn.onclick = async () => {
      const titleInput = getEl(['newListTitle', 'listNameInput']);
      const fileInput = getEl(['txtFileInput', 'fileInput']);
      const title = titleInput ? titleInput.value.trim() : '';
      if (!title) {
        alert('Введите название нового списка!');
        return;
      }
      if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
        alert('Выберите .txt файл со списком игр!');
        return;
      }
      const file = fileInput.files[0];
      const text = await file.text();
      const lines = text.split('\n').map(l => l.split('\r').join('').trim()).filter(Boolean);
      if (lines.length === 0) {
        alert('Файл пустой!');
        return;
      }

      const newGames = [];
      for (let i = 0; i < lines.length; i++) {
        showStatus('Поиск обложек: ' + (i + 1) + ' из ' + lines.length + ' (' + lines[i] + ')...');
        const meta = await fetchGameMetaFromWorker(lines[i]);
        newGames.push({
          id: 'game_' + Date.now() + '_' + i,
          name: lines[i],
          cover: meta.cover,
          gameplay: '',
          year: meta.year,
          platform: title,
          comment: '',
          link: '',
          completed: false
        });
      }

      const newTab = {
        id: 'tab_' + Date.now(),
        title,
        hero: '',
        games: newGames
      };
      state.tabs.push(newTab);
      state.activeTabId = newTab.id;
      if (titleInput) titleInput.value = '';
      if (fileInput) fileInput.value = '';
      renderAll();
      await saveData('Add list: ' + title);
    };
  }

  // Add single game
  const addSingleBtn = getEl(['addSingleGameBtn', 'addGameBtn']);
  if (addSingleBtn) {
    addSingleBtn.onclick = async () => {
      let activeTab = getActiveTab();
      if (!activeTab) {
        const firstTitle = prompt('У вас пока нет списков. Введите название первого списка:');
        if (!firstTitle || !firstTitle.trim()) return;
        activeTab = { id: 'tab_' + Date.now(), title: firstTitle.trim(), hero: '', games: [] };
        state.tabs.push(activeTab);
        state.activeTabId = activeTab.id;
      }
      const nameInput = getEl(['singleGameName', 'newGameName']);
      const platInput = getEl(['singleGamePlatform', 'newGamePlatform']);
      const name = nameInput ? nameInput.value.trim() : '';
      if (!name) {
        alert('Введите название игры!');
        return;
      }
      const plat = platInput && platInput.value.trim() ? platInput.value.trim() : activeTab.title;
      showStatus('Поиск обложки для «' + name + '»...');
      const meta = await fetchGameMetaFromWorker(name);
      activeTab.games.push({
        id: 'game_' + Date.now(),
        name,
        cover: meta.cover,
        gameplay: '',
        year: meta.year,
        platform: plat,
        comment: '',
        link: '',
        completed: false
      });
      if (nameInput) nameInput.value = '';
      if (platInput) platInput.value = '';
      renderAll();
      await saveData('Add game: ' + name);
    };
  }

  // List actions: rename, delete, move left/right
  const renameListBtn = getEl(['renameListBtn', 'renameTabBtn']);
  if (renameListBtn) {
    renameListBtn.onclick = async () => {
      const tab = getActiveTab();
      if (!tab) return;
      const newTitle = prompt('Новое название списка:', tab.title);
      if (newTitle && newTitle.trim()) {
        tab.title = newTitle.trim();
        renderTabs();
        await saveData('Rename list: ' + tab.title);
      }
    };
  }

  const deleteListBtn = getEl(['deleteListBtn', 'deleteTabBtn']);
  if (deleteListBtn) {
    deleteListBtn.onclick = async () => {
      const tab = getActiveTab();
      if (!tab) return;
      if (confirm('Удалить весь список «' + tab.title + '» (' + tab.games.length + ' игр)?')) {
        state.tabs = state.tabs.filter(t => t.id !== tab.id);
        state.activeTabId = state.tabs.length > 0 ? state.tabs[0].id : null;
        renderAll();
        await saveData('Delete list: ' + tab.title);
      }
    };
  }

  const moveLeftBtn = getEl(['moveTabLeftBtn', 'moveLeftBtn']);
  if (moveLeftBtn) {
    moveLeftBtn.onclick = async () => {
      const idx = state.tabs.findIndex(t => t.id === state.activeTabId);
      if (idx > 0) {
        const tmp = state.tabs[idx - 1];
        state.tabs[idx - 1] = state.tabs[idx];
        state.tabs[idx] = tmp;
        renderTabs();
        await saveData('Reorder tabs');
      }
    };
  }

  const moveRightBtn = getEl(['moveTabRightBtn', 'moveRightBtn']);
  if (moveRightBtn) {
    moveRightBtn.onclick = async () => {
      const idx = state.tabs.findIndex(t => t.id === state.activeTabId);
      if (idx !== -1 && idx < state.tabs.length - 1) {
        const tmp = state.tabs[idx + 1];
        state.tabs[idx + 1] = state.tabs[idx];
        state.tabs[idx] = tmp;
        renderTabs();
        await saveData('Reorder tabs');
      }
    };
  }

  // Hero background controls
  const changeTabHeroBtn = getEl(['changeTabHeroBtn', 'changeHeroBtn']);
  if (changeTabHeroBtn) {
    changeTabHeroBtn.onclick = async () => {
      const tab = getActiveTab();
      if (!tab) {
        alert('Сначала выберите или создайте список!');
        return;
      }
      const url = prompt('Ссылка на Hero-картинку для списка «' + tab.title + '» (оставьте пустым, чтобы использовать общий фон):', tab.hero || '');
      if (url !== null) {
        tab.hero = url.trim();
        applyHeroBackground();
        await saveData('Update tab hero: ' + tab.title);
      }
    };
  }

  const changeGlobalHeroBtn = getEl(['changeGlobalHeroBtn']);
  if (changeGlobalHeroBtn) {
    changeGlobalHeroBtn.onclick = async () => {
      const url = prompt('Ссылка на общий Hero-фон по умолчанию:', state.globalHero || '');
      if (url !== null) {
        state.globalHero = url.trim();
        applyHeroBackground();
        await saveData('Update global hero');
      }
    };
  }

  const opInput = getEl(['heroOpacityInput', 'bgOpacity']);
  if (opInput) {
    opInput.oninput = () => {
      state.heroOpacity = parseFloat(opInput.value);
      applyHeroBackground();
    };
    opInput.onchange = () => saveData('Update hero opacity');
  }

  const hInput = getEl(['heroHeightInput', 'bgHeight']);
  if (hInput) {
    hInput.oninput = () => {
      state.heroHeight = parseInt(hInput.value, 10);
      applyHeroBackground();
    };
    hInput.onchange = () => saveData('Update hero height');
  }

  // Search, filter & sort
  const searchInput = getEl(['searchInput']);
  if (searchInput) {
    searchInput.oninput = () => {
      searchQuery = searchInput.value;
      renderGames();
    };
  }

  const searchAllCb = getEl(['searchAllCheckbox', 'searchAllTabs']);
  if (searchAllCb) {
    searchAllCb.onchange = () => {
      searchAllTabs = searchAllCb.checked;
      renderGames();
    };
  }

  const statusSel = getEl(['statusFilter', 'filterSelect']);
  if (statusSel) {
    statusSel.onchange = () => {
      statusFilter = statusSel.value;
      renderGames();
    };
  }

  const sortSel = getEl(['sortSelect', 'sortOrder']);
  if (sortSel) {
    sortSel.onchange = () => {
      sortOrder = sortSel.value;
      renderGames();
    };
  }
}

document.addEventListener('DOMContentLoaded', () => {
  initUIEvents();
  loadData();
});
