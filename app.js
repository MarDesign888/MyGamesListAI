const CONFIG = {
  GITHUB_USER: 'MarDesign888',
  GITHUB_REPO: 'MyGamesListAI',
  FILE_PATH: 'games.json',
  SGDB_PROXY_URL: 'https://mygameslistai.mario888.workers.dev'
};

let appData = {
  tabs: [],
  navLinks: [],
  heroSettings: {
    defaultUrl: '',
    brightness: 0.35,
    height: 460
  }
};

let activeTabId = null;
let fileSha = null;
let githubToken = localStorage.getItem('gh_game_tracker_token') || '';
let returnTimers = {};

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function isAdmin() {
  return Boolean(githubToken && githubToken.trim().length > 0);
}

function setStatus(msg, isError) {
  const el = document.getElementById('statusMessage');
  if (!el) return;
  el.textContent = msg || '';
  el.style.color = isError ? '#ff6b6b' : '#66c0f4';
}

function updateAuthUI() {
  const authBtn = document.getElementById('authBtn');
  const adminPanel = document.getElementById('adminPanel');
  const addNavBtn = document.getElementById('addNavBtn');
  const tabAdminControls = document.getElementById('tabAdminControls');

  if (isAdmin()) {
    if (authBtn) authBtn.textContent = '🔓 Выйти (Автор)';
    if (adminPanel) adminPanel.style.display = 'block';
    if (addNavBtn) addNavBtn.style.display = 'inline-flex';
    if (tabAdminControls) tabAdminControls.style.display = 'flex';
  } else {
    if (authBtn) authBtn.textContent = '🔒 Вход для автора';
    if (adminPanel) adminPanel.style.display = 'none';
    if (addNavBtn) addNavBtn.style.display = 'none';
    if (tabAdminControls) tabAdminControls.style.display = 'none';
  }
}

function toggleAuth() {
  if (isAdmin()) {
    if (confirm('Выйти из режима автора?')) {
      githubToken = '';
      localStorage.removeItem('gh_game_tracker_token');
      updateAuthUI();
      renderAll();
    }
  } else {
    const token = prompt('Введите ваш GitHub Personal Access Token (с правом repo):');
    if (token && token.trim()) {
      githubToken = token.trim();
      localStorage.setItem('gh_game_tracker_token', githubToken);
      updateAuthUI();
      renderAll();
    }
  }
}

function switchAdminTab(tabName) {
  const listsTab = document.getElementById('adminTabLists');
  const bgTab = document.getElementById('adminTabBg');
  const btnLists = document.getElementById('tabBtnLists');
  const btnBg = document.getElementById('tabBtnBg');

  if (!listsTab || !bgTab) return;

  if (tabName === 'bg') {
    listsTab.style.display = 'none';
    bgTab.style.display = 'flex';
    if (btnLists) btnLists.classList.remove('active');
    if (btnBg) btnBg.classList.add('active');
  } else {
    listsTab.style.display = 'flex';
    bgTab.style.display = 'none';
    if (btnLists) btnLists.classList.add('active');
    if (btnBg) btnBg.classList.remove('active');
  }
}

function toggleAdminCollapse() {
  const body = document.getElementById('adminPanelBody');
  const btn = document.getElementById('collapseAdminBtn');
  if (!body || !btn) return;
  if (body.style.display === 'none') {
    body.style.display = 'block';
    btn.textContent = '▲ Свернуть';
  } else {
    body.style.display = 'none';
    btn.textContent = '▼ Развернуть';
  }
}

async function loadData() {
  setStatus('Загрузка списков...');
  try {
    const apiUrl = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH + '?t=' + Date.now();
    const res = await fetch(apiUrl);
    if (res.ok) {
      const json = await res.json();
      fileSha = json.sha;
      const decoded = decodeURIComponent(escape(atob(json.content.replace(/\s/g, ''))));
      const parsed = JSON.parse(decoded);

      if (Array.isArray(parsed)) {
        appData.tabs = parsed;
      } else if (parsed && typeof parsed === 'object') {
        appData.tabs = Array.isArray(parsed.tabs) ? parsed.tabs : (Array.isArray(parsed.lists) ? parsed.lists : []);
        appData.navLinks = Array.isArray(parsed.navLinks) ? parsed.navLinks : [];
        if (parsed.heroSettings) {
          appData.heroSettings = Object.assign({}, appData.heroSettings, parsed.heroSettings);
        }
      }
    } else if (res.status === 404) {
      appData.tabs = [];
    } else {
      throw new Error('HTTP ' + res.status);
    }

    if (appData.tabs.length > 0 && !appData.tabs.some(t => t.id === activeTabId)) {
      activeTabId = appData.tabs[0].id;
    }

    setStatus('');
    syncHeroInputs();
    renderAll();
  } catch (err) {
    setStatus('Ошибка загрузки данных: ' + err.message, true);
  }
}

async function saveData(commitMsg) {
  if (!isAdmin()) {
    alert('Для сохранения изменений необходимо войти как автор.');
    return false;
  }
  setStatus('Сохранение в GitHub...');
  try {
    const apiUrl = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH;

    if (!fileSha) {
      const checkRes = await fetch(apiUrl + '?t=' + Date.now(), {
        headers: { 'Authorization': 'token ' + githubToken }
      });
      if (checkRes.ok) {
        const checkJson = await checkRes.json();
        fileSha = checkJson.sha;
      }
    }

    const contentStr = JSON.stringify(appData, null, 2);
    const encodedContent = btoa(unescape(encodeURIComponent(contentStr)));

    const body = {
      message: commitMsg || 'Update games list',
      content: encodedContent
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

    const resJson = await res.json();
    if (resJson.content && resJson.content.sha) {
      fileSha = resJson.content.sha;
    }

    setStatus('Сохранено!');
    setTimeout(() => setStatus(''), 2500);
    return true;
  } catch (err) {
    setStatus('Ошибка сохранения: ' + err.message, true);
    alert('Не удалось сохранить изменения: ' + err.message);
    return false;
  }
}

function getActiveTab() {
  return appData.tabs.find(t => t.id === activeTabId) || null;
}

function applyHeroBackground() {
  const banner = document.getElementById('heroBanner');
  if (!banner) return;
  const tab = getActiveTab();
  const url = (tab && tab.hero) ? tab.hero : (appData.heroSettings.defaultUrl || '');
  const brightness = appData.heroSettings.brightness !== undefined ? appData.heroSettings.brightness : 0.35;
  const height = appData.heroSettings.height || 460;

  banner.style.height = height + 'px';
  if (url) {
    banner.style.backgroundImage = 'url("' + url + '")';
    banner.style.opacity = brightness;
  } else {
    banner.style.backgroundImage = 'none';
    banner.style.opacity = 0;
  }
}

function syncHeroInputs() {
  const brInput = document.getElementById('heroBrightnessInput');
  const hInput = document.getElementById('heroHeightInput');
  if (brInput) brInput.value = appData.heroSettings.brightness !== undefined ? appData.heroSettings.brightness : 0.35;
  if (hInput) hInput.value = appData.heroSettings.height || 460;
}

async function changeTabHero() {
  const tab = getActiveTab();
  if (!tab) return alert('Сначала выберите список.');
  const current = tab.hero || '';
  const url = prompt('Вставьте ссылку на широкую картинку (Hero) для списка "' + (tab.title || tab.name) + '" (оставьте пустым, чтобы сбросить):', current);
  if (url === null) return;
  tab.hero = url.trim();
  applyHeroBackground();
  await saveData('Update tab hero background');
}

async function changeDefaultHero() {
  const current = appData.heroSettings.defaultUrl || '';
  const url = prompt('Вставьте ссылку на общий Hero-фон по умолчанию для всех списков:', current);
  if (url === null) return;
  appData.heroSettings.defaultUrl = url.trim();
  applyHeroBackground();
  await saveData('Update default hero background');
}

async function updateHeroStyle() {
  const brInput = document.getElementById('heroBrightnessInput');
  const hInput = document.getElementById('heroHeightInput');
  if (brInput) appData.heroSettings.brightness = parseFloat(brInput.value);
  if (hInput) appData.heroSettings.height = parseInt(hInput.value, 10);
  applyHeroBackground();
  await saveData('Update hero style settings');
}

function renderNav() {
  const navContainer = document.getElementById('topNavLinks');
  if (!navContainer) return;

  let html = '<a href="./" class="nav-pill active">🎮 Игры</a>';
  (appData.navLinks || []).forEach((item, idx) => {
    html += '<div class="nav-item-wrap">';
    html += '<a href="' + escapeHtml(item.url) + '" class="nav-pill" target="_blank" rel="noopener">' + escapeHtml(item.title) + '</a>';
    if (isAdmin()) {
      html += '<button type="button" class="nav-del-btn" data-nav-idx="' + idx + '" title="Удалить ссылку">×</button>';
    }
    html += '</div>';
  });

  navContainer.innerHTML = html;

  navContainer.querySelectorAll('.nav-del-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const idx = parseInt(btn.getAttribute('data-nav-idx'), 10);
      if (confirm('Удалить ссылку "' + appData.navLinks[idx].title + '" из меню?')) {
        appData.navLinks.splice(idx, 1);
        renderNav();
        await saveData('Remove nav link');
      }
    });
  });
}

async function addNavLink() {
  const title = prompt('Название пункта меню (например: 📚 Книги или 🎬 Фильмы):');
  if (!title || !title.trim()) return;
  const url = prompt('Ссылка (URL) на трекер:');
  if (!url || !url.trim()) return;

  if (!Array.isArray(appData.navLinks)) appData.navLinks = [];
  appData.navLinks.push({ title: title.trim(), url: url.trim() });
  renderNav();
  await saveData('Add nav link');
}

function renderGlobalProgress() {
  const el = document.getElementById('globalProgressText');
  const bar = document.getElementById('globalProgressBar');
  if (!el) return;

  let total = 0;
  let completed = 0;
  appData.tabs.forEach(t => {
    const games = t.games || [];
    total += games.length;
    completed += games.filter(g => g.completed).length;
  });

  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  el.textContent = 'Общий прогресс: ' + completed + ' из ' + total + ' игр (' + pct + '%)';
  if (bar) bar.style.width = pct + '%';
}

function renderTabs() {
  const container = document.getElementById('tabsContainer');
  if (!container) return;

  if (appData.tabs.length === 0) {
    container.innerHTML = '';
    return;
  }

  let html = '';
  appData.tabs.forEach(tab => {
    const games = tab.games || [];
    const done = games.filter(g => g.completed).length;
    const isActive = tab.id === activeTabId;
    const title = tab.title || tab.name || 'Без названия';

    html += '<button type="button" class="tab-btn' + (isActive ? ' active' : '') + '" data-tab-id="' + escapeHtml(tab.id) + '">';
    html += escapeHtml(title) + ' (' + done + '/' + games.length + ')';
    html += '</button>';
  });

  container.innerHTML = html;

  container.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      activeTabId = btn.getAttribute('data-tab-id');
      renderAll();
    });
  });
}

function getFilteredGames() {
  const searchInput = document.getElementById('searchInput');
  const searchAllCb = document.getElementById('searchAllCheckbox');
  const statusSelect = document.getElementById('statusFilter');
  const sortSelect = document.getElementById('sortSelect');

  const query = searchInput ? searchInput.value.trim().toLowerCase() : '';
  const searchAll = searchAllCb ? searchAllCb.checked : false;
  const statusFilter = statusSelect ? statusSelect.value : 'all';
  const sortMode = sortSelect ? sortSelect.value : 'default';

  let pool = [];

  if (searchAll && query) {
    appData.tabs.forEach(t => {
      (t.games || []).forEach((g, idx) => {
        pool.push({ game: g, tabId: t.id, tabTitle: t.title || t.name || '', origIndex: idx });
      });
    });
  } else {
    const tab = getActiveTab();
    if (tab && Array.isArray(tab.games)) {
      tab.games.forEach((g, idx) => {
        pool.push({ game: g, tabId: tab.id, tabTitle: tab.title || tab.name || '', origIndex: idx });
      });
    }
  }

  pool = pool.filter(item => {
    const g = item.game;
    if (statusFilter === 'completed' && !g.completed) return false;
    if (statusFilter === 'uncompleted' && g.completed) return false;

    if (query) {
      const hay = [g.name, g.comment, g.platform, g.year].filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  if (sortMode === 'name-asc') {
    pool.sort((a, b) => (a.game.name || '').localeCompare(b.game.name || ''));
  } else if (sortMode === 'name-desc') {
    pool.sort((a, b) => (b.game.name || '').localeCompare(a.game.name || ''));
  } else if (sortMode === 'year-desc') {
    pool.sort((a, b) => (parseInt(b.game.year, 10) || 0) - (parseInt(a.game.year, 10) || 0));
  } else if (sortMode === 'year-asc') {
    pool.sort((a, b) => (parseInt(a.game.year, 10) || 9999) - (parseInt(b.game.year, 10) || 9999));
  }

  return { pool, showTabBadge: Boolean(searchAll && query) };
}

function renderGames() {
  const grid = document.getElementById('gamesGrid');
  if (!grid) return;

  const { pool, showTabBadge } = getFilteredGames();

  if (pool.length === 0) {
    grid.innerHTML = '<div class="empty-msg">Игры не найдены</div>';
    return;
  }

  let html = '';
  pool.forEach(item => {
    const g = item.game;
    const cardKey = item.tabId + '__' + item.origIndex;
    const hasGameplay = Boolean(g.gameplay && g.gameplay.trim());
    const hasComment = Boolean(g.comment && g.comment.trim());
    const hasLink = Boolean(g.link && g.link.trim());
    const coverSrc = g.cover || 'https://placehold.co/600x900/16202d/66c0f4?text=No+Cover';

    html += '<div class="game-card' + (g.completed ? ' completed' : '') + '" data-card-key="' + escapeHtml(cardKey) + '" data-tab-id="' + escapeHtml(item.tabId) + '" data-game-idx="' + item.origIndex + '" data-side="cover">';

    html += '<div class="card-media" title="Нажмите, чтобы переключить сторону карточки">';
    html += '<img class="card-cover-img" src="' + escapeHtml(coverSrc) + '" alt="' + escapeHtml(g.name) + '" loading="lazy">';

    if (hasGameplay) {
      html += '<img class="card-gameplay-img" src="' + escapeHtml(g.gameplay) + '" alt="Gameplay" loading="lazy">';
    }

    html += '<div class="card-notes-face">';
    html += '<div class="notes-face-title">📝 Заметка</div>';
    html += '<div class="notes-face-text">' + (hasComment ? escapeHtml(g.comment) : 'Заметка пока не добавлена.') + '</div>';
    html += '</div>';

    if (g.completed) {
      html += '<div class="completed-badge">✓ ПРОЙДЕНО</div>';
    }

    const sidesCount = 2 + (hasGameplay && !g.completed ? 1 : 0);
    html += '<div class="side-dots">';
    html += '<span class="side-dot active" data-dot="cover"></span>';
    if (hasGameplay && !g.completed) {
      html += '<span class="side-dot" data-dot="gameplay"></span>';
    }
    html += '<span class="side-dot" data-dot="notes"></span>';
    html += '</div>';

    html += '</div>';

    html += '<div class="card-body">';
    if (showTabBadge) {
      html += '<div class="search-tab-badge">' + escapeHtml(item.tabTitle) + '</div>';
    }
    html += '<div class="card-title">' + escapeHtml(g.name) + '</div>';

    if (g.platform || g.year) {
      html += '<div class="card-meta">';
      if (g.platform) html += '<span class="meta-tag">' + escapeHtml(g.platform) + '</span>';
      if (g.year) html += '<span class="meta-tag">' + escapeHtml(g.year) + '</span>';
      html += '</div>';
    }

    if (hasComment) {
      html += '<div class="card-comment-hint">💬 Заметка</div>';
    }

    if (hasLink) {
      html += '<a class="card-link" href="' + escapeHtml(g.link) + '" target="_blank" rel="noopener">🔗 Ссылка</a>';
    }

    if (isAdmin()) {
      html += '<div class="card-actions">';
      html += '<button type="button" class="act-btn act-name" title="Редактировать название">✏️</button>';
      html += '<button type="button" class="act-btn act-cover" title="Изменить обложку">🖼️</button>';
      html += '<button type="button" class="act-btn act-gameplay" title="Скриншот геймплея">🎮</button>';
      html += '<button type="button" class="act-btn act-meta" title="Платформа и год">📅</button>';
      html += '<button type="button" class="act-btn act-comment" title="Заметка">💬</button>';
      html += '<button type="button" class="act-btn act-link" title="Ссылка">🔗</button>';
      html += '<button type="button" class="act-btn act-del" title="Удалить игру">🗑️</button>';
      html += '<button type="button" class="act-btn act-done' + (g.completed ? ' is-done' : '') + '" title="Отметить пройденной">✓</button>';
      html += '</div>';
    }

    html += '</div>';
    html += '</div>';
  });

  grid.innerHTML = html;
  bindCardEvents();
}

function setCardSide(card, targetSide) {
  card.setAttribute('data-side', targetSide);
  card.querySelectorAll('.side-dot').forEach(dot => {
    dot.classList.toggle('active', dot.getAttribute('data-dot') === targetSide);
  });
}

function bindCardEvents() {
  document.querySelectorAll('.game-card').forEach(card => {
    const key = card.getAttribute('data-card-key');
    const tabId = card.getAttribute('data-tab-id');
    const gameIdx = parseInt(card.getAttribute('data-game-idx'), 10);
    const tab = appData.tabs.find(t => t.id === tabId);
    if (!tab || !tab.games[gameIdx]) return;
    const game = tab.games[gameIdx];

    const media = card.querySelector('.card-media');
    if (media) {
      media.addEventListener('click', () => {
        const hasGameplay = Boolean(game.gameplay && game.gameplay.trim()) && !game.completed;
        const currentSide = card.getAttribute('data-side') || 'cover';

        let nextSide = 'cover';
        if (currentSide === 'cover') {
          nextSide = hasGameplay ? 'gameplay' : 'notes';
        } else if (currentSide === 'gameplay') {
          nextSide = 'notes';
        } else {
          nextSide = 'cover';
        }

        card.classList.add('flipping');
        setTimeout(() => {
          setCardSide(card, nextSide);
          card.classList.remove('flipping');
        }, 160);
      });
    }

    card.addEventListener('mouseleave', () => {
      if (returnTimers[key]) clearTimeout(returnTimers[key]);
      returnTimers[key] = setTimeout(() => {
        if (card.getAttribute('data-side') !== 'cover') {
          card.classList.add('flipping');
          setTimeout(() => {
            setCardSide(card, 'cover');
            card.classList.remove('flipping');
          }, 160);
        }
      }, 2500);
    });

    card.addEventListener('mouseenter', () => {
      if (returnTimers[key]) {
        clearTimeout(returnTimers[key]);
        delete returnTimers[key];
      }
    });

    if (!isAdmin()) return;

    const bindBtn = (selector, handler) => {
      const btn = card.querySelector(selector);
      if (btn) btn.addEventListener('click', (e) => { e.stopPropagation(); handler(); });
    };

    bindBtn('.act-name', async () => {
      const val = prompt('Новое название игры:', game.name || '');
      if (val !== null && val.trim()) {
        game.name = val.trim();
        renderAll();
        await saveData('Rename game: ' + game.name);
      }
    });

    bindBtn('.act-cover', async () => {
      const val = prompt('Новая ссылка на обложку:', game.cover || '');
      if (val !== null) {
        game.cover = val.trim();
        renderAll();
        await saveData('Update cover: ' + game.name);
      }
    });

    bindBtn('.act-gameplay', async () => {
      const val = prompt('Ссылка на скриншот геймплея (оставьте пустым, чтобы убрать):', game.gameplay || '');
      if (val !== null) {
        game.gameplay = val.trim();
        renderAll();
        await saveData('Update gameplay: ' + game.name);
      }
    });

    bindBtn('.act-meta', async () => {
      const plat = prompt('Платформа (например: Nes, Sega, PC):', game.platform || '');
      if (plat === null) return;
      const yr = prompt('Год выпуска:', game.year || '');
      if (yr === null) return;
      game.platform = plat.trim();
      game.year = yr.trim();
      renderAll();
      await saveData('Update meta: ' + game.name);
    });

    bindBtn('.act-comment', async () => {
      const val = prompt('Заметка к игре (отображается на 3-й стороне карточки):', game.comment || '');
      if (val !== null) {
        game.comment = val.trim();
        renderAll();
        await saveData('Update comment: ' + game.name);
      }
    });

    bindBtn('.act-link', async () => {
      const val = prompt('Ссылка (на прохождение, русификатор и т.д.):', game.link || '');
      if (val !== null) {
        game.link = val.trim();
        renderAll();
        await saveData('Update link: ' + game.name);
      }
    });

    bindBtn('.act-del', async () => {
      if (confirm('Удалить игру "' + game.name + '" из списка?')) {
        tab.games.splice(gameIdx, 1);
        renderAll();
        await saveData('Delete game: ' + game.name);
      }
    });

    bindBtn('.act-done', async () => {
      game.completed = !game.completed;
      renderAll();
      await saveData('Toggle completed: ' + game.name);
    });
  });
}

function renderAll() {
  applyHeroBackground();
  renderNav();
  renderGlobalProgress();
  renderTabs();
  renderGames();
}

async function fetchGameCover(gameName) {
  try {
    const res = await fetch(CONFIG.SGDB_PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameName })
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } catch (err) {
    return {
      name: gameName,
      cover: 'https://placehold.co/600x900/16202d/66c0f4?text=No+Cover',
      year: ''
    };
  }
}

async function handleTxtUpload() {
  if (!isAdmin()) return alert('Сначала войдите как автор.');
  const titleInput = document.getElementById('newListTitle');
  const fileInput = document.getElementById('txtFileInput');

  const title = titleInput ? titleInput.value.trim() : '';
  const file = fileInput && fileInput.files ? fileInput.files[0] : null;

  if (!title) return alert('Введите название нового списка!');
  if (!file) return alert('Выберите .txt файл со списком игр!');

  const text = await file.text();
  const lines = text.split('\n').map(l => l.replace(/\r/g, '').trim()).filter(Boolean);

  if (lines.length === 0) return alert('Файл пустой!');

  const newGames = [];
  for (let i = 0; i < lines.length; i++) {
    const rawName = lines[i];
    setStatus('Поиск обложки (' + (i + 1) + '/' + lines.length + '): ' + rawName);
    const info = await fetchGameCover(rawName);
    newGames.push({
      name: rawName,
      cover: info.cover || '',
      year: info.year || '',
      platform: title,
      comment: '',
      completed: false,
      gameplay: '',
      link: ''
    });
  }

  const newTab = {
    id: 'tab_' + Date.now(),
    title: title,
    hero: '',
    games: newGames
  };

  appData.tabs.push(newTab);
  activeTabId = newTab.id;
  if (titleInput) titleInput.value = '';
  if (fileInput) fileInput.value = '';

  renderAll();
  await saveData('Add list: ' + title);
}

async function handleAddSingleGame() {
  if (!isAdmin()) return alert('Сначала войдите как автор.');
  const tab = getActiveTab();
  if (!tab) return alert('Сначала выберите или создайте список!');

  const nameInput = document.getElementById('singleGameName');
  const platInput = document.getElementById('singleGamePlatform');

  const gameName = nameInput ? nameInput.value.trim() : '';
  const platform = platInput && platInput.value.trim() ? platInput.value.trim() : (tab.title || tab.name || '');

  if (!gameName) return alert('Введите название игры!');

  setStatus('Поиск обложки для: ' + gameName);
  const info = await fetchGameCover(gameName);

  if (!Array.isArray(tab.games)) tab.games = [];
  tab.games.push({
    name: gameName,
    cover: info.cover || '',
    year: info.year || '',
    platform: platform,
    comment: '',
    completed: false,
    gameplay: '',
    link: ''
  });

  if (nameInput) nameInput.value = '';
  if (platInput) platInput.value = '';

  renderAll();
  await saveData('Add game: ' + gameName);
}

async function renameActiveTab() {
  const tab = getActiveTab();
  if (!tab) return;
  const current = tab.title || tab.name || '';
  const newName = prompt('Новое название списка:', current);
  if (newName !== null && newName.trim()) {
    tab.title = newName.trim();
    if (tab.name) delete tab.name;
    renderAll();
    await saveData('Rename list to: ' + tab.title);
  }
}

async function deleteActiveTab() {
  const tab = getActiveTab();
  if (!tab) return;
  const title = tab.title || tab.name || '';
  if (confirm('Вы уверены, что хотите удалить список "' + title + '" со всеми играми?')) {
    appData.tabs = appData.tabs.filter(t => t.id !== tab.id);
    activeTabId = appData.tabs.length > 0 ? appData.tabs[0].id : null;
    renderAll();
    await saveData('Delete list: ' + title);
  }
}

async function moveActiveTab(dir) {
  const idx = appData.tabs.findIndex(t => t.id === activeTabId);
  if (idx === -1) return;
  const targetIdx = idx + dir;
  if (targetIdx < 0 || targetIdx >= appData.tabs.length) return;

  const temp = appData.tabs[idx];
  appData.tabs[idx] = appData.tabs[targetIdx];
  appData.tabs[targetIdx] = temp;

  renderAll();
  await saveData('Reorder tabs');
}

function downloadBackup() {
  const dataStr = JSON.stringify(appData, null, 2);
  const blob = new Blob([dataStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const today = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = 'games-backup-' + today + '.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

document.addEventListener('DOMContentLoaded', () => {
  const on = (id, ev, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener(ev, fn);
  };

  on('authBtn', 'click', toggleAuth);
  on('backupBtn', 'click', downloadBackup);
  on('addNavBtn', 'click', addNavLink);

  on('tabBtnLists', 'click', () => switchAdminTab('lists'));
  on('tabBtnBg', 'click', () => switchAdminTab('bg'));
  on('collapseAdminBtn', 'click', toggleAdminCollapse);

  on('uploadTxtBtn', 'click', handleTxtUpload);
  on('addSingleGameBtn', 'click', handleAddSingleGame);

  on('changeTabHeroBtn', 'click', changeTabHero);
  on('changeDefaultHeroBtn', 'click', changeDefaultHero);
  on('heroBrightnessInput', 'change', updateHeroStyle);
  on('heroHeightInput', 'change', updateHeroStyle);

  on('moveTabLeftBtn', 'click', () => moveActiveTab(-1));
  on('moveTabRightBtn', 'click', () => moveActiveTab(1));
  on('renameTabBtn', 'click', renameActiveTab);
  on('deleteTabBtn', 'click', deleteActiveTab);

  on('searchInput', 'input', renderGames);
  on('searchAllCheckbox', 'change', renderGames);
  on('statusFilter', 'change', renderGames);
  on('sortSelect', 'change', renderGames);

  updateAuthUI();
  loadData();
});
