const CONFIG = {
  GITHUB_USER: 'MarDesign888', 
  GITHUB_REPO: 'MyGamesListAI',
  FILE_PATH: 'games.json', 
  SGDB_PROXY_URL: 'https://mygameslistai.mario888.workers.dev'
};
   
let appData = {
  tabs: [],
  navLinks: [],
  heroBg: '',
  heroOpacity: 0.42,
  heroHeight: 480
};

let currentTabId = null;
let fileSha = null;
let gameplayTimers = {};
let activeAdminTab = 'lists';
let isAdminCollapsed = false;
let duplicateContext = null;
let statusContext = null;

function getGameStatus(game) {
  if (game && game.status) return game.status;
  if (game && game.completed) return 'completed';
  return '';
}

function getToken() {
  return localStorage.getItem('gh_pat_token') || '';
}

function isAdmin() {
  return Boolean(getToken());
}

function toggleAdmin() {
  if (isAdmin()) {
    localStorage.removeItem('gh_pat_token');
    render();
  } else {
    const token = prompt('Введите ваш GitHub Personal Access Token (с правами repo / Contents: Read and write):');
    if (token && token.trim()) {
      localStorage.setItem('gh_pat_token', token.trim());
      activeAdminTab = 'lists';
      render();
    }
  }
}

function setStatus(msg) {
  const el = document.getElementById('statusMsg');
  if (el) el.textContent = msg;
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .split('&').join('&amp;')
    .split('<').join('&lt;')
    .split('>').join('&gt;')
    .split('"').join('&quot;')
    .split("'").join('&#39;');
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
  const bin = atob(b64.split('\n').join('').split('\r').join(''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function getTabIdFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const listParam = params.get('list');
    if (listParam) return listParam;
  } catch (e) {
    console.error(e);
  }
  return null;
}

function syncUrlWithCurrentTab() {
  if (!currentTabId || !window.history || !window.history.replaceState) return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('list', currentTabId);
    window.history.replaceState({}, '', url.toString());
  } catch (e) {
    console.error(e);
  }
}

function copyCurrentTabLink() {
  const currentTab = appData.tabs.find(t => t.id === currentTabId);
  if (!currentTab) return;

  const url = new URL(window.location.href);
  url.searchParams.set('list', currentTab.id);
  const shareUrl = url.toString();

  const btn = document.getElementById('copyTabLinkBtn');
  const showCopiedFeedback = () => {
    if (!btn) return;
    btn.textContent = '✓';
    clearTimeout(window._copyLinkTimer);
    window._copyLinkTimer = setTimeout(() => {
      btn.textContent = '🔗';
    }, 1800);
  };

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(shareUrl)
      .then(showCopiedFeedback)
      .catch(() => {
        prompt('Скопируйте прямую ссылку на список «' + currentTab.name + '»:', shareUrl);
      });
  } else {
    prompt('Скопируйте прямую ссылку на список «' + currentTab.name + '»:', shareUrl);
  }
}

/* Скачивание текущего списка игр в формате .txt */
function downloadCurrentTabTxt() {
  const currentTab = appData.tabs.find(t => t.id === currentTabId);
  if (!currentTab) {
    alert('Сначала выберите список!');
    return;
  }

  if (!Array.isArray(currentTab.games) || currentTab.games.length === 0) {
    alert('В списке «' + currentTab.name + '» пока нет игр для скачивания.');
    return;
  }

  try {
    const lines = currentTab.games
      .map(g => (g.name || '').trim())
      .filter(Boolean);
    const txtContent = lines.join('\r\n');

    const safeFileName = (currentTab.name || 'games-list')
      .replace(/[\\/:*?"<>|]/g, '_')
      .trim() || 'games-list';

    const blob = new Blob([txtContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = url;
    a.download = safeFileName + '.txt';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
  } catch (err) {
    console.error('Ошибка выгрузки списка в TXT:', err);
    alert('Не удалось скачать список: ' + err.message);
  }
}

async function loadData() {
  try {
    const apiHost = 'https://' + 'api.github.com';
    const url = [apiHost, 'repos', CONFIG.GITHUB_USER, CONFIG.GITHUB_REPO, 'contents', CONFIG.FILE_PATH].join('/') + '?t=' + Date.now();
    const res = await fetch(url);
    if (!res.ok) throw new Error('Ошибка загрузки games.json: ' + res.status);
    const data = await res.json();
    fileSha = data.sha;
    const parsed = JSON.parse(base64ToUtf8(data.content));

    appData.tabs = Array.isArray(parsed.tabs) ? parsed.tabs : [];
    appData.navLinks = Array.isArray(parsed.navLinks) ? parsed.navLinks : [];
    appData.heroBg = parsed.heroBg || '';
    appData.heroOpacity = typeof parsed.heroOpacity === 'number' ? parsed.heroOpacity : 0.42;
    appData.heroHeight = typeof parsed.heroHeight === 'number' ? parsed.heroHeight : 480;

    const requestedTab = getTabIdFromUrl();
    if (requestedTab && appData.tabs.some(t => t.id === requestedTab)) {
      currentTabId = requestedTab;
    } else if (appData.tabs.length > 0 && !appData.tabs.some(t => t.id === currentTabId)) {
      currentTabId = appData.tabs[0].id;
    }

    syncUrlWithCurrentTab();
    render();
  } catch (err) {
    console.error(err);
    setStatus('Ошибка загрузки данных');
  }
}

async function saveData(commitMessage, retryCount = 0) {
  const token = getToken();
  if (!token) {
    alert('Для сохранения войдите как автор.');
    return false;
  }

  setStatus('Сохранение...');
  try {
    const apiHost = 'https://' + 'api.github.com';
    const url = [apiHost, 'repos', CONFIG.GITHUB_USER, CONFIG.GITHUB_REPO, 'contents', CONFIG.FILE_PATH].join('/');
    const body = {
      message: commitMessage || 'Update games list',
      content: utf8ToBase64(JSON.stringify(appData, null, 2)),
      sha: fileSha
    };

    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        'Authorization': 'Bearer ' + token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    if (res.status === 409 && retryCount < 2) {
      const freshRes = await fetch(url + '?t=' + Date.now());
      if (freshRes.ok) {
        const freshData = await freshRes.json();
        fileSha = freshData.sha;
        return saveData(commitMessage, retryCount + 1);
      }
    }

    if (!res.ok) {
      throw new Error('HTTP ' + res.status);
    }

    const result = await res.json();
    fileSha = result.content.sha;
    setStatus('Сохранено!');
    setTimeout(() => setStatus(''), 2500);
    return true;
  } catch (err) {
    console.error(err);
    setStatus('');
    alert('Ошибка сохранения! Проверьте права GitHub токена. (' + err.message + ')');
    return false;
  }
}

/* Управление табами панели настроек */
function toggleAdminCollapse() {
  isAdminCollapsed = !isAdminCollapsed;
  const adminPanel = document.getElementById('adminPanel');
  const btn = document.getElementById('toggleAdminCollapseBtn');
  if (adminPanel) {
    adminPanel.classList.toggle('collapsed', isAdminCollapsed);
  }
  if (btn) {
    btn.textContent = isAdminCollapsed ? '▼ Развернуть' : '▲ Свернуть';
  }
}

function switchAdminTab(tabName) {
  activeAdminTab = tabName === 'bg' ? 'bg' : 'lists';
  renderAdminPanelState();
}

function renderAdminPanelState() {
  const listsPane = document.getElementById('adminTabLists');
  const bgPane = document.getElementById('adminTabBg');
  const tabBtns = document.querySelectorAll('.admin-tab-btn');

  if (listsPane) {
    listsPane.classList.toggle('active', activeAdminTab === 'lists');
  }
  if (bgPane) {
    bgPane.classList.toggle('active', activeAdminTab === 'bg');
  }
  tabBtns.forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-admin-tab') === activeAdminTab);
  });
}

/* Управление фоновым Hero-изображением */
function applyHeroBackground() {
  const imgEl = document.getElementById('heroBgImg');
  const opacityRange = document.getElementById('heroOpacityRange');
  const heightRange = document.getElementById('heroHeightRange');
  const opacityVal = document.getElementById('heroOpacityVal');
  const heightVal = document.getElementById('heroHeightVal');

  const opacity = typeof appData.heroOpacity === 'number' ? appData.heroOpacity : 0.42;
  const height = typeof appData.heroHeight === 'number' ? appData.heroHeight : 480;

  document.documentElement.style.setProperty('--hero-opacity', String(opacity));
  document.documentElement.style.setProperty('--hero-height', height + 'px');

  if (opacityRange) opacityRange.value = Math.round(opacity * 100);
  if (heightRange) heightRange.value = height;
  if (opacityVal) opacityVal.textContent = Math.round(opacity * 100) + '%';
  if (heightVal) heightVal.textContent = height + 'px';

  const currentTab = appData.tabs.find(t => t.id === currentTabId);
  const activeHeroUrl = (currentTab && currentTab.heroBg) ? currentTab.heroBg : (appData.heroBg || '');

  if (imgEl) {
    if (activeHeroUrl) {
      imgEl.src = activeHeroUrl;
      imgEl.style.display = 'block';
    } else {
      imgEl.removeAttribute('src');
      imgEl.style.display = 'none';
    }
  }
}

function updateHeroSettings() {
  const opacityRange = document.getElementById('heroOpacityRange');
  const heightRange = document.getElementById('heroHeightRange');
  if (!opacityRange || !heightRange) return;

  appData.heroOpacity = Number(opacityRange.value) / 100;
  appData.heroHeight = Number(heightRange.value);
  applyHeroBackground();

  clearTimeout(window._heroSaveTimer);
  window._heroSaveTimer = setTimeout(() => {
    saveData('Update hero background settings');
  }, 700);
}

async function editHeroBackground() {
  const currentTab = appData.tabs.find(t => t.id === currentTabId);
  if (!currentTab) {
    return editGlobalHeroBackground();
  }
  const currentUrl = currentTab.heroBg || '';
  const url = prompt(
    'Вставьте прямую ссылку на широкую картинку (раздел Heroes на SteamGridDB) для списка «' + currentTab.name + '»:\n(Оставьте пустым, чтобы использовать общий фон)',
    currentUrl
  );
  if (url === null) return;
  currentTab.heroBg = url.trim();
  applyHeroBackground();
  await saveData('Update tab hero background');
}

async function editGlobalHeroBackground() {
  const url = prompt(
    'Вставьте прямую ссылку на ОБЩИЙ Hero-фон по умолчанию (используется для вкладок без своего фона):',
    appData.heroBg || ''
  );
  if (url === null) return;
  appData.heroBg = url.trim();
  applyHeroBackground();
  await saveData('Update global hero background');
}

async function clearCurrentHeroBackground() {
  const currentTab = appData.tabs.find(t => t.id === currentTabId);
  if (currentTab && currentTab.heroBg) {
    currentTab.heroBg = '';
    applyHeroBackground();
    await saveData('Clear tab hero background');
  } else if (appData.heroBg) {
    if (confirm('У текущей вкладки нет своего фона. Удалить общий фон?')) {
      appData.heroBg = '';
      applyHeroBackground();
      await saveData('Clear global hero background');
    }
  }
}

/* Верхнее меню навигации */
function renderNav() {
  const navEl = document.getElementById('topNav');
  if (!navEl) return;

  let html = '<a href="./" class="nav-item active">🎮 Игры</a>';

  appData.navLinks.forEach((link, idx) => {
    html += '<span class="nav-item">' +
      '<a href="' + escapeHtml(link.url) + '" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:none;">' + escapeHtml(link.title) + '</a>';
    if (isAdmin()) {
      html += '<button type="button" class="nav-mini-btn" data-nav-action="edit" data-idx="' + idx + '" title="Редактировать">✏️</button>' +
              '<button type="button" class="nav-mini-btn" data-nav-action="delete" data-idx="' + idx + '" title="Удалить">✕</button>';
    }
    html += '</span>';
  });

  if (isAdmin()) {
    html += '<button type="button" class="nav-item" data-nav-action="add">+ Добавить ссылку</button>';
  }

  navEl.innerHTML = html;
}

async function addNavLink() {
  const title = prompt('Название пункта меню (например: 📚 Книги или 🎬 Фильмы):');
  if (!title || !title.trim()) return;
  const url = prompt('Ссылка на трекер (например: https://mardesign888.github.io/books/):');
  if (!url || !url.trim()) return;

  appData.navLinks.push({ title: title.trim(), url: url.trim() });
  renderNav();
  await saveData('Add navigation link');
}

async function editNavLink(idx) {
  const item = appData.navLinks[idx];
  if (!item) return;
  const title = prompt('Новое название пункта меню:', item.title);
  if (title === null || !title.trim()) return;
  const url = prompt('Новая ссылка:', item.url);
  if (url === null || !url.trim()) return;

  appData.navLinks[idx] = { title: title.trim(), url: url.trim() };
  renderNav();
  await saveData('Edit navigation link');
}

async function deleteNavLink(idx) {
  if (!confirm('Удалить эту ссылку из верхнего меню?')) return;
  appData.navLinks.splice(idx, 1);
  renderNav();
  await saveData('Delete navigation link');
}

/* Статистика с дедупликацией игр и всплывающей подсказкой при наведении */
function renderStats() {
  const uniqueGames = new Map();

  appData.tabs.forEach(tab => {
    tab.games.forEach(g => {
      const key = (g.name || '').trim().toLowerCase();
      if (!key) return;
      const prev = uniqueGames.get(key) || false;
      uniqueGames.set(key, prev || getGameStatus(g) === 'completed');
    });
  });

  const total = uniqueGames.size;
  let completed = 0;
  uniqueGames.forEach(isDone => {
    if (isDone) completed += 1;
  });

  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  const summaryText = 'Общий прогресс: ' + completed + ' из ' + total + ' игр';

  const statsBar = document.getElementById('globalStatsBar');
  const textEl = document.getElementById('globalStatsText');
  const pctEl = document.getElementById('globalStatsPercent');
  const barEl = document.getElementById('globalProgressFill');

  if (statsBar) {
    statsBar.removeAttribute('title');
  }
  if (textEl) {
    textEl.textContent = summaryText;
    textEl.removeAttribute('title');
  }
  if (pctEl) pctEl.textContent = percent + '%';
  if (barEl) barEl.style.width = percent + '%';
}

/* Общий рендер */
function render() {
  const admin = isAdmin();
  const adminPanel = document.getElementById('adminPanel');
  const loginBtn = document.getElementById('loginBtn');
  const tabAdminControls = document.getElementById('tabAdminControls');

  if (adminPanel) adminPanel.classList.toggle('visible', admin);
  if (loginBtn) loginBtn.textContent = admin ? 'Выйти' : 'Вход для автора';
  if (document.getElementById('downloadBackupBtn')) document.getElementById('downloadBackupBtn').style.display = admin ? 'inline-flex' : 'none';
  if (tabAdminControls) tabAdminControls.style.display = (admin && appData.tabs.length > 0) ? 'flex' : 'none';

  renderAdminPanelState();
  renderNav();
  renderStats();
  renderTabs();
  applyHeroBackground();
  renderGrid();
}

function ensureTabsContainer() {
  let container = document.getElementById('tabsContainer');
  if (!container) {
    const toolbar = document.querySelector('.toolbar');
    if (toolbar && toolbar.parentNode) {
      container = document.createElement('div');
      container.id = 'tabsContainer';
      container.className = 'tabs';
      toolbar.parentNode.insertBefore(container, toolbar);
    }
  }
  return container;
}

function isTabsCollapsed() {
  return localStorage.getItem('tabs_bar_collapsed') === '1';
}

function toggleTabsCollapse() {
  const nextState = !isTabsCollapsed();
  localStorage.setItem('tabs_bar_collapsed', nextState ? '1' : '0');
  renderTabsCollapseState();
}

function renderTabsCollapseState() {
  const container = document.getElementById('tabsContainer');
  const btn = document.getElementById('tabsCollapseBtn');
  if (!container) return;

  const collapsed = isTabsCollapsed();
  container.classList.toggle('collapsed', collapsed);

  if (btn) {
    btn.textContent = collapsed ? '▼' : '▲';
    btn.title = collapsed ? 'Показать все списки' : 'Свернуть списки в одну строку';
  }
}

function renderTabs() {
  const container = ensureTabsContainer();
  if (!container) return;
  container.innerHTML = '';

  const listWrap = document.createElement('div');
  listWrap.className = 'tabs-list';

  appData.tabs.forEach(tab => {
    const done = tab.games.filter(g => getGameStatus(g) === 'completed').length;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tab' + (tab.id === currentTabId ? ' active' : '');
    btn.textContent = tab.name + ' (' + done + '/' + tab.games.length + ')';
    btn.addEventListener('click', () => {
      currentTabId = tab.id;
      syncUrlWithCurrentTab();
      render();
    });
    listWrap.appendChild(btn);
  });

  listWrap.addEventListener('wheel', (e) => {
    if (container.classList.contains('collapsed') && e.deltaY !== 0) {
      e.preventDefault();
      listWrap.scrollLeft += e.deltaY;
    }
  }, { passive: false });

  container.appendChild(listWrap);

  if (appData.tabs.length > 0) {
    const collapseBtn = document.createElement('button');
    collapseBtn.type = 'button';
    collapseBtn.id = 'tabsCollapseBtn';
    collapseBtn.className = 'tabs-collapse-btn';
    collapseBtn.setAttribute('data-action', 'toggle-tabs-collapse');
    container.appendChild(collapseBtn);
    renderTabsCollapseState();
  }

  const activeBtn = listWrap.querySelector('.tab.active');
  if (activeBtn && isTabsCollapsed()) {
    activeBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }
}

function renderGrid() {
  const grid = document.getElementById('gamesGrid');
  if (!grid) return;
  grid.innerHTML = '';

  const searchQuery = (document.getElementById('searchInput')?.value || '').trim().toLowerCase();
  const isGlobal = Boolean(document.getElementById('globalSearchCheck')?.checked);
  const filterVal = document.getElementById('filterSelect')?.value || 'all';
  const sortVal = document.getElementById('sortSelect')?.value || 'default';

  const isDuplicatesMode = filterVal === 'duplicates';
  const showTabBadges = isGlobal || isDuplicatesMode;

  let items = [];

  if (isDuplicatesMode) {
    const nameCounts = new Map();
    appData.tabs.forEach(tab => {
      tab.games.forEach(game => {
        const key = (game.name || '').trim().toLowerCase();
        if (!key) return;
        nameCounts.set(key, (nameCounts.get(key) || 0) + 1);
      });
    });

    appData.tabs.forEach(tab => {
      tab.games.forEach((game, idx) => {
        const key = (game.name || '').trim().toLowerCase();
        if (key && (nameCounts.get(key) || 0) > 1) {
          items.push({ game, tabId: tab.id, tabName: tab.name, originalIndex: idx });
        }
      });
    });
  } else if (isGlobal) {
    appData.tabs.forEach(tab => {
      tab.games.forEach((game, idx) => {
        items.push({ game, tabId: tab.id, tabName: tab.name, originalIndex: idx });
      });
    });
  } else {
    const currentTab = appData.tabs.find(t => t.id === currentTabId);
    if (!currentTab) return;
    currentTab.games.forEach((game, idx) => {
      items.push({ game, tabId: currentTab.id, tabName: currentTab.name, originalIndex: idx });
    });
  }

  items = items.filter(({ game }) => {
    const st = getGameStatus(game);
    if (filterVal === 'completed' && st !== 'completed') return false;
    if (filterVal === 'uncompleted' && st === 'completed') return false;
    if (filterVal === 'replay' && st !== 'replay') return false;
    if (filterVal === 'dropped' && st !== 'dropped') return false;
    if ((filterVal === 'planned' || filterVal === 'planned_no') && st !== 'planned' && st !== 'planned_no') return false;

    if (searchQuery) {
      const hay = [game.name, game.comment, game.platform, game.year].filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(searchQuery)) return false;
    }
    return true;
  });

  if (sortVal === 'name-asc' || (isDuplicatesMode && sortVal === 'default')) {
    items.sort((a, b) => a.game.name.localeCompare(b.game.name, 'ru'));
  } else if (sortVal === 'name-desc') {
    items.sort((a, b) => b.game.name.localeCompare(a.game.name, 'ru'));
  } else if (sortVal === 'year-desc') {
    items.sort((a, b) => (parseInt(b.game.year, 10) || 0) - (parseInt(a.game.year, 10) || 0));
  } else if (sortVal === 'year-asc') {
    items.sort((a, b) => (parseInt(a.game.year, 10) || 9999) - (parseInt(b.game.year, 10) || 9999));
  }

  if (items.length === 0) {
    const emptyMsg = document.createElement('div');
    emptyMsg.style.cssText = 'grid-column: 1 / -1; text-align: center; padding: 36px 16px; color: var(--steam-text-muted); font-size: 14px; background: rgba(23, 26, 33, 0.55); border: 1px dashed var(--steam-border); border-radius: 6px;';
    emptyMsg.textContent = isDuplicatesMode
      ? 'Дубликатов игр в списках не найдено.'
      : 'Игры по заданным условиям не найдены.';
    grid.appendChild(emptyMsg);
    return;
  }

  items.forEach(({ game, tabId, tabName, originalIndex }) => {
    const card = document.createElement('div');
    const gameStatus = getGameStatus(game);
    const isCompleted = gameStatus === 'completed';
    card.className = 'card' + (isCompleted ? ' completed' : '');

    const hasGameplay = Boolean(game.gameplay && game.gameplay.trim());

    const statusBadgeMap = {
      completed: '<div class="completed-badge">✓ ПРОЙДЕНО</div>',
      replay: '<div class="completed-badge status-replay">🔄 ДОПРОЙТИ</div>',
      dropped: '<div class="completed-badge status-dropped">⛔ ДРОПНУТО</div>',
      planned: '<div class="completed-badge status-planned">🚫 НЕ ПЛАНИРУЕТСЯ</div>',
      planned_no: '<div class="completed-badge status-planned">🚫 НЕ ПЛАНИРУЕТСЯ</div>'
    };
    const statusBadgeHtml = statusBadgeMap[gameStatus] || '';

    const cardKey = tabId + '_' + originalIndex;

    let metaHtml = '';
    if (showTabBadges) {
      metaHtml += '<span class="badge tab-badge">' + escapeHtml(tabName) + '</span>';
    }
    if (game.platform) {
      metaHtml += '<span class="badge">' + escapeHtml(game.platform) + '</span>';
    }
    if (game.year) {
      metaHtml += '<span class="badge">' + escapeHtml(game.year) + '</span>';
    }

    const commentOverlay = (game.comment && game.comment.trim())
      ? '<div class="comment-overlay">' + escapeHtml(game.comment) + '</div>'
      : '';

    const noteIndicator = (game.comment && game.comment.trim())
      ? '<div class="note-indicator">💬 Заметка</div>'
      : '';

    const linkHtml = (game.link && game.link.trim())
      ? '<a class="game-link" href="' + escapeHtml(game.link.trim()) + '" target="_blank" rel="noopener noreferrer">🔗 ' + escapeHtml(game.link.trim()) + '</a>'
      : '';

    let adminButtons = '';
    if (isAdmin()) {
      const hasName = Boolean(game.name && game.name.trim());
      const hasCover = Boolean(game.cover && game.cover.trim() && !game.cover.includes('placehold.co'));
      const hasGameplayData = Boolean(game.gameplay && game.gameplay.trim());
      const hasMeta = Boolean((game.platform && game.platform.trim()) || (game.year && String(game.year).trim()));
      const hasComment = Boolean(game.comment && game.comment.trim());
      const hasLink = Boolean(game.link && game.link.trim());

      adminButtons =
        '<div class="actions">' +
          '<button type="button" class="icon-btn' + (hasName ? ' has-data' : '') + '" data-card-action="name" data-tab="' + escapeHtml(tabId) + '" data-idx="' + originalIndex + '" title="Редактировать название">✏️</button>' +
          '<button type="button" class="icon-btn' + (hasCover ? ' has-data' : '') + '" data-card-action="cover" data-tab="' + escapeHtml(tabId) + '" data-idx="' + originalIndex + '" title="Заменить обложку">🖼️</button>' +
          '<button type="button" class="icon-btn' + (hasGameplayData ? ' has-data' : '') + '" data-card-action="gameplay" data-tab="' + escapeHtml(tabId) + '" data-idx="' + originalIndex + '" title="Скриншот геймплея">🎮</button>' +
          '<button type="button" class="icon-btn' + (hasMeta ? ' has-data' : '') + '" data-card-action="meta" data-tab="' + escapeHtml(tabId) + '" data-idx="' + originalIndex + '" title="Платформа и год">📅</button>' +
          '<button type="button" class="icon-btn' + (hasComment ? ' has-data' : '') + '" data-card-action="comment" data-tab="' + escapeHtml(tabId) + '" data-idx="' + originalIndex + '" title="Заметка">💬</button>' +
          '<button type="button" class="icon-btn' + (hasLink ? ' has-data' : '') + '" data-card-action="link" data-tab="' + escapeHtml(tabId) + '" data-idx="' + originalIndex + '" title="Ссылка">🔗</button>' +
          '<button type="button" class="icon-btn" data-card-action="duplicate" data-tab="' + escapeHtml(tabId) + '" data-idx="' + originalIndex + '" title="Дублировать в другой список">📋</button>' +
          '<button type="button" class="icon-btn danger-btn" data-card-action="delete" data-tab="' + escapeHtml(tabId) + '" data-idx="' + originalIndex + '" title="Удалить игру">🗑️</button>' +
          '<button type="button" class="icon-btn check-btn" data-card-action="toggle" data-tab="' + escapeHtml(tabId) + '" data-idx="' + originalIndex + '" title="Отметить пройденной">✓</button>' +
        '</div>';
    }

    const mediaInnerHtml = hasGameplay
      ? '<div class="cover-inner">' +
          '<div class="cover-front">' +
            '<img src="' + escapeHtml(game.cover) + '" alt="' + escapeHtml(game.name) + '" loading="lazy">' +
          '</div>' +
          '<div class="cover-back">' +
            '<img src="' + escapeHtml(game.gameplay.trim()) + '" alt="' + escapeHtml(game.name) + ' — геймплей" loading="lazy">' +
          '</div>' +
        '</div>'
      : '<img src="' + escapeHtml(game.cover) + '" alt="' + escapeHtml(game.name) + '" loading="lazy">';

    card.innerHTML =
      '<div class="cover-wrap' + (hasGameplay ? ' has-gameplay' : '') + '">' +
        mediaInnerHtml +
        statusBadgeHtml +
        commentOverlay +
      '</div>' +
      '<div class="card-info">' +
        '<div class="game-title">' + escapeHtml(game.name) + '</div>' +
        (metaHtml ? '<div class="meta-row">' + metaHtml + '</div>' : '') +
        noteIndicator +
        linkHtml +
      '</div>' +
      adminButtons;

    if (hasGameplay) {
      const coverWrap = card.querySelector('.cover-wrap');

      coverWrap.addEventListener('click', () => {
        if (gameplayTimers[cardKey]) {
          clearTimeout(gameplayTimers[cardKey]);
          delete gameplayTimers[cardKey];
        }
        coverWrap.classList.toggle('flipped');
      });

      card.addEventListener('mouseleave', () => {
        if (coverWrap.classList.contains('flipped')) {
          if (gameplayTimers[cardKey]) clearTimeout(gameplayTimers[cardKey]);
          gameplayTimers[cardKey] = setTimeout(() => {
            coverWrap.classList.remove('flipped');
            delete gameplayTimers[cardKey];
          }, 2500);
        }
      });

      card.addEventListener('mouseenter', () => {
        if (gameplayTimers[cardKey]) {
          clearTimeout(gameplayTimers[cardKey]);
          delete gameplayTimers[cardKey];
        }
      });
    }

    grid.appendChild(card);
  });
}

/* Блокнот ручного создания списка */
function getNotepadElements() {
  return {
    box: document.getElementById('notepadBox') || document.getElementById('notepadWrap') || document.getElementById('notepadModal'),
    textarea: document.getElementById('notepadTextarea'),
    counter: document.getElementById('notepadLineCount'),
    submitBtn: document.getElementById('createNotepadListBtn') || document.getElementById('createFromNotepadBtn')
  };
}

function updateNotepadCounter() {
  const { textarea, counter } = getNotepadElements();
  if (!textarea || !counter) return;
  const lines = textarea.value
    .split('\r').join('')
    .split('\n')
    .map(l => l.trim())
    .filter(l => l.length > 0);
  counter.textContent = 'Строк: ' + lines.length;
}

function toggleNotepad() {
  const { box, textarea } = getNotepadElements();
  if (!box) return;
  const isOpen = box.classList.contains('open') || box.classList.contains('visible') || box.style.display === 'flex' || box.style.display === 'block';
  if (isOpen) {
    box.classList.remove('open', 'visible');
    box.style.display = 'none';
  } else {
    box.classList.add('open', 'visible');
    box.style.display = 'flex';
    updateNotepadCounter();
    if (textarea) textarea.focus();
  }
}

function closeNotepad() {
  const { box } = getNotepadElements();
  if (!box) return;
  box.classList.remove('open', 'visible');
  box.style.display = 'none';
}

async function createListFromNotepad() {
  const tabNameInput = document.getElementById('tabNameInput');
  const { textarea, submitBtn } = getNotepadElements();

  if (!textarea) {
    alert('Поле блокнота не найдено на странице.');
    return;
  }

  let tabName = tabNameInput ? tabNameInput.value.trim() : '';
  if (!tabName) {
    const promptedName = prompt('Введите название нового списка (например, PlayStation 2 или Избранное):');
    if (!promptedName || !promptedName.trim()) return;
    tabName = promptedName.trim();
    if (tabNameInput) tabNameInput.value = tabName;
  }

  const rawLines = textarea.value.split('\r').join('').split('\n');
  const lines = rawLines.map(l => l.trim()).filter(l => l.length > 0);

  if (lines.length === 0) {
    alert('Введите в блокнот хотя бы одно название игры (каждую игру с новой строки)!');
    textarea.focus();
    return;
  }

  if (submitBtn) submitBtn.disabled = true;

  try {
    const games = [];
    for (let i = 0; i < lines.length; i++) {
      setStatus('Поиск обложки: ' + (i + 1) + ' из ' + lines.length + '...');
      const item = await fetchGameFromProxy(lines[i], tabName);
      games.push(item);
      if (i < lines.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    }

    const newTab = {
      id: 'tab_' + Date.now(),
      name: tabName,
      heroBg: '',
      games
    };

    appData.tabs.push(newTab);
    currentTabId = newTab.id;
    syncUrlWithCurrentTab();

    const saved = await saveData('Create list "' + tabName + '" from notepad');
    if (saved) {
      if (tabNameInput) tabNameInput.value = '';
      textarea.value = '';
      updateNotepadCounter();
      closeNotepad();
      render();
    }
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
}

/* Дублирование карточки игры в другой список */
function openDuplicateModal(tabId, idx) {
  const sourceTab = appData.tabs.find(t => t.id === tabId);
  if (!sourceTab || !sourceTab.games[idx]) return;

  const game = sourceTab.games[idx];
  const modal = document.getElementById('duplicateModal');
  const gameNameEl = document.getElementById('duplicateGameName');
  const selectEl = document.getElementById('duplicateTargetSelect');
  const resetCheck = document.getElementById('duplicateResetCompleted');

  if (!modal || !selectEl) return;

  duplicateContext = { tabId, idx };
  if (gameNameEl) gameNameEl.textContent = game.name;
  if (resetCheck) resetCheck.checked = false;

  selectEl.innerHTML = '';
  let defaultSelected = false;

  appData.tabs.forEach(tab => {
    const opt = document.createElement('option');
    opt.value = tab.id;
    opt.textContent = tab.name + (tab.id === tabId ? ' (текущий список)' : '');
    if (!defaultSelected && tab.id !== tabId) {
      opt.selected = true;
      defaultSelected = true;
    }
    selectEl.appendChild(opt);
  });

  modal.classList.add('open');
}

function closeDuplicateModal() {
  const modal = document.getElementById('duplicateModal');
  if (modal) modal.classList.remove('open');
  duplicateContext = null;
}

async function confirmDuplicateGame() {
  if (!duplicateContext) return;

  const { tabId, idx } = duplicateContext;
  const sourceTab = appData.tabs.find(t => t.id === tabId);
  if (!sourceTab || !sourceTab.games[idx]) {
    closeDuplicateModal();
    return;
  }

  const selectEl = document.getElementById('duplicateTargetSelect');
  const resetCheck = document.getElementById('duplicateResetCompleted');
  const targetTabId = selectEl ? selectEl.value : null;
  const targetTab = appData.tabs.find(t => t.id === targetTabId);

  if (!targetTab) {
    alert('Выберите целевой список!');
    return;
  }

  const clonedGame = JSON.parse(JSON.stringify(sourceTab.games[idx]));
  if (resetCheck && resetCheck.checked) {
    clonedGame.completed = false;
    clonedGame.status = 'none';
  }

  targetTab.games.push(clonedGame);
  closeDuplicateModal();
  render();

  const saved = await saveData('Duplicate game "' + clonedGame.name + '" to ' + targetTab.name);
  if (saved) {
    setStatus('Скопировано в «' + targetTab.name + '»!');
    setTimeout(() => setStatus(''), 2500);
  }
}

/* Надежное скачивание резервной копии JSON */
function downloadBackup() {
  try {
    const jsonStr = JSON.stringify(appData, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStr = new Date().toISOString().slice(0, 10);
    a.style.display = 'none';
    a.href = url;
    a.download = 'games-backup-' + dateStr + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
  } catch (err) {
    console.error('Ошибка создания бэкапа:', err);
    alert('Не удалось скачать бэкап: ' + err.message);
  }
}

/* Кнопка плавной прокрутки наверх */
function handleScrollTopVisibility() {
  const btn = document.getElementById('scrollTopBtn');
  if (!btn) return;
  if (window.scrollY > 300) {
    btn.classList.add('visible');
  } else {
    btn.classList.remove('visible');
  }
}

function scrollToTop() {
  window.scrollTo({
    top: 0,
    behavior: 'smooth'
  });
}

/* Единое делегирование кликов по всей странице */
document.addEventListener('click', (e) => {
  const modalBackdrop = document.getElementById('duplicateModal');
  if (modalBackdrop && e.target === modalBackdrop) {
    closeDuplicateModal();
    return;
  }

  const statusBackdrop = document.getElementById('statusModal');
  if (statusBackdrop && e.target === statusBackdrop) {
    closeStatusModal();
    return;
  }
  
  const adminTabBtn = e.target.closest('button[data-admin-tab]');
  if (adminTabBtn) {
    switchAdminTab(adminTabBtn.getAttribute('data-admin-tab'));
    return;
  }

  const actionBtn = e.target.closest('button[data-action]');
  if (actionBtn) {
    const action = actionBtn.getAttribute('data-action');
    if (action === 'backup') downloadBackup();
    else if (action === 'toggle-admin') toggleAdmin();
    else if (action === 'toggle-admin-collapse') toggleAdminCollapse();
    else if (action === 'toggle-tabs-collapse') toggleTabsCollapse();
    else if (action === 'upload-txt') uploadTxt();
    else if (action === 'add-single') addSingleGame();
    else if (action === 'toggle-notepad' || action === 'open-notepad-modal') toggleNotepad();
    else if (action === 'close-notepad' || action === 'close-notepad-modal') closeNotepad();
    else if (action === 'create-notepad-list' || action === 'create-from-notepad') createListFromNotepad();
    else if (action === 'edit-hero') editHeroBackground();
    else if (action === 'edit-global-hero') editGlobalHeroBackground();
    else if (action === 'clear-hero') clearCurrentHeroBackground();
    else if (action === 'copy-tab-link') copyCurrentTabLink();
    else if (action === 'download-tab-txt') downloadCurrentTabTxt();
    else if (action === 'move-tab-left') moveTab(-1);
    else if (action === 'move-tab-right') moveTab(1);
    else if (action === 'rename-tab') renameCurrentTab();
    else if (action === 'delete-tab') deleteCurrentTab();
    else if (action === 'sync-tab-images' && typeof syncCurrentTabImages === 'function') syncCurrentTabImages();
    else if (action === 'scroll-top') scrollToTop();
    else if (action === 'close-duplicate-modal') closeDuplicateModal();
    else if (action === 'confirm-duplicate') confirmDuplicateGame();
    else if (action === 'close-status-modal') closeStatusModal();
    return;
  }

  const statusChoiceBtn = e.target.closest('button[data-set-status]');
  if (statusChoiceBtn) {
    applyStatusChoice(statusChoiceBtn.getAttribute('data-set-status'));
    return;
  }
  
  const navBtn = e.target.closest('button[data-nav-action]');
  if (navBtn) {
    const navAction = navBtn.getAttribute('data-nav-action');
    const idx = parseInt(navBtn.getAttribute('data-idx'), 10);
    if (navAction === 'add') addNavLink();
    else if (navAction === 'edit') editNavLink(idx);
    else if (navAction === 'delete') deleteNavLink(idx);
    return;
  }

  const cardBtn = e.target.closest('button[data-card-action]');
  if (cardBtn) {
    const action = cardBtn.getAttribute('data-card-action');
    const tabId = cardBtn.getAttribute('data-tab');
    const idx = parseInt(cardBtn.getAttribute('data-idx'), 10);

    if (action === 'name') editGameName(tabId, idx);
    else if (action === 'cover') editCover(tabId, idx);
    else if (action === 'gameplay') editGameplay(tabId, idx);
    else if (action === 'meta') editMeta(tabId, idx);
    else if (action === 'comment') editComment(tabId, idx);
    else if (action === 'link') editLink(tabId, idx);
    else if (action === 'duplicate') openDuplicateModal(tabId, idx);
    else if (action === 'delete') deleteGame(tabId, idx);
    else if (action === 'toggle') toggleGame(tabId, idx);
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeDuplicateModal();
    closeStatusModal();
    closeNotepad();
  }
});

function bindControlEvents() {
  const backupBtn = document.getElementById('downloadBackupBtn');
  const searchInput = document.getElementById('searchInput');
  const globalSearchCheck = document.getElementById('globalSearchCheck');
  const filterSelect = document.getElementById('filterSelect');
  const sortSelect = document.getElementById('sortSelect');
  const opacityRange = document.getElementById('heroOpacityRange');
  const heightRange = document.getElementById('heroHeightRange');
  const { textarea, submitBtn } = getNotepadElements();

  if (backupBtn) {
    backupBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      downloadBackup();
    });
  }
  if (textarea) {
    textarea.addEventListener('input', updateNotepadCounter);
  }
  if (submitBtn) {
    submitBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      createListFromNotepad();
    });
  }
  if (searchInput) searchInput.addEventListener('input', renderGrid);
  if (globalSearchCheck) globalSearchCheck.addEventListener('change', renderGrid);
  if (filterSelect) filterSelect.addEventListener('change', renderGrid);
  if (sortSelect) sortSelect.addEventListener('change', renderGrid);
  if (opacityRange) opacityRange.addEventListener('input', updateHeroSettings);
  if (heightRange) heightRange.addEventListener('input', updateHeroSettings);

  window.addEventListener('scroll', handleScrollTopVisibility, { passive: true });
}

async function fetchGameFromProxy(gameName, defaultPlatform, attempt = 1) {
  const fallbackCoverOk = 'https://placehold.co' + '/600x900/1b2838/66c0f4?text=No+Cover';
  const fallbackCoverErr = 'https://placehold.co' + '/600x900/1b2838/ff6b6b?text=No+Cover';

  try {
    const res = await fetch(CONFIG.SGDB_PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameName })
    });
    if (!res.ok) throw new Error('Proxy HTTP ' + res.status);

    const rawText = await res.text();
    if (!rawText || !rawText.trim()) throw new Error('Empty worker response');

    const data = JSON.parse(rawText);
    const returnedName = (data.name || '').trim();
    const isWorkerError =
      !returnedName ||
      returnedName.toLowerCase().startsWith('ошибка:') ||
      (data.cover && data.cover.includes('Worker+Error'));

    if (isWorkerError) {
      throw new Error(returnedName || 'Worker returned error payload');
    }

    return {
      name: returnedName,
      cover: data.cover || fallbackCoverOk,
      gameplay: '',
      year: data.year || '',
      platform: defaultPlatform || '',
      comment: '',
      link: '',
      completed: false
    };
  } catch (err) {
    console.warn('Попытка ' + attempt + ' не удалась для «' + gameName + '»:', err.message);
    if (attempt < 2) {
      await new Promise(resolve => setTimeout(resolve, 600));
      return fetchGameFromProxy(gameName, defaultPlatform, attempt + 1);
    }
    return {
      name: gameName,
      cover: fallbackCoverErr,
      gameplay: '',
      year: '',
      platform: defaultPlatform || '',
      comment: '',
      link: '',
      completed: false
    };
  }
}

async function uploadTxt() {
  const tabNameInput = document.getElementById('tabNameInput');
  const fileInput = document.getElementById('txtFileInput');
  const uploadBtn = document.getElementById('uploadBtn');

  const tabName = tabNameInput.value.trim();
  const file = fileInput.files[0];

  if (!tabName || !file) {
    alert('Введите название списка и выберите .txt файл!');
    return;
  }

  uploadBtn.disabled = true;
  const text = await file.text();
  const rawLines = text.split('\r').join('').split('\n');
  const lines = rawLines.map(l => l.trim()).filter(l => l.length > 0);

  const games = [];
  for (let i = 0; i < lines.length; i++) {
    setStatus('Поиск обложки: ' + (i + 1) + ' из ' + lines.length + '...');
    const item = await fetchGameFromProxy(lines[i], tabName);
    games.push(item);
    if (i < lines.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }

  const newTab = {
    id: 'tab_' + Date.now(),
    name: tabName,
    heroBg: '',
    games
  };

  appData.tabs.push(newTab);
  currentTabId = newTab.id;
  syncUrlWithCurrentTab();

  const saved = await saveData('Add list ' + tabName);
  if (saved) {
    tabNameInput.value = '';
    fileInput.value = '';
    render();
  }
  uploadBtn.disabled = false;
}

async function addSingleGame() {
  const currentTab = appData.tabs.find(t => t.id === currentTabId);
  if (!currentTab) {
    alert('Сначала создайте или выберите список!');
    return;
  }

  const nameInput = document.getElementById('singleGameName');
  const platformInput = document.getElementById('singleGamePlatform');
  const addBtn = document.getElementById('addSingleBtn');

  const gameName = nameInput.value.trim();
  const platform = platformInput.value.trim() || currentTab.name;

  if (!gameName) {
    alert('Введите название игры!');
    return;
  }

  addBtn.disabled = true;
  setStatus('Поиск обложки для ' + gameName + '...');
  const newGame = await fetchGameFromProxy(gameName, platform);
  currentTab.games.push(newGame);

  const saved = await saveData('Add game ' + gameName);
  if (saved) {
    nameInput.value = '';
    platformInput.value = '';
    render();
  }
  addBtn.disabled = false;
}

function toggleGame(tabId, idx) {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab || !tab.games[idx]) return;

  const game = tab.games[idx];
  const modal = document.getElementById('statusModal');
  const nameEl = document.getElementById('statusGameName');

  if (!modal) return;

  statusContext = { tabId, idx };
  if (nameEl) nameEl.textContent = game.name;

  const currentStatus = getGameStatus(game) || 'none';
  modal.querySelectorAll('[data-set-status]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-set-status') === currentStatus);
  });

  modal.classList.add('open');
}

function closeStatusModal() {
  const modal = document.getElementById('statusModal');
  if (modal) modal.classList.remove('open');
  statusContext = null;
}

async function applyStatusChoice(newStatus) {
  if (!statusContext) return;

  const { tabId, idx } = statusContext;
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab || !tab.games[idx]) {
    closeStatusModal();
    return;
  }

  const normalized = newStatus === 'none' ? '' : (newStatus || '');
  tab.games[idx].status = normalized;
  tab.games[idx].completed = (normalized === 'completed');

  closeStatusModal();
  render();
  await saveData('Update status: ' + tab.games[idx].name);
}

async function editGameName(tabId, idx) {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab || !tab.games[idx]) return;
  const newName = prompt('Новое название игры:', tab.games[idx].name);
  if (newName === null || !newName.trim()) return;
  tab.games[idx].name = newName.trim();
  render();
  await saveData('Rename game');
}

async function editCover(tabId, idx) {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab || !tab.games[idx]) return;
  const newUrl = prompt('Прямая ссылка на обложку (600x900):', tab.games[idx].cover);
  if (newUrl === null || !newUrl.trim()) return;
  tab.games[idx].cover = newUrl.trim();
  render();
  await saveData('Update cover: ' + tab.games[idx].name);
}

async function editGameplay(tabId, idx) {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab || !tab.games[idx]) return;
  const newUrl = prompt('Прямая ссылка на скриншот геймплея (оставьте пустым, чтобы убрать):', tab.games[idx].gameplay || '');
  if (newUrl === null) return;
  tab.games[idx].gameplay = newUrl.trim();
  render();
  await saveData('Update gameplay screenshot: ' + tab.games[idx].name);
}

async function editMeta(tabId, idx) {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab || !tab.games[idx]) return;
  const platform = prompt('Платформа:', tab.games[idx].platform || '');
  if (platform === null) return;
  const year = prompt('Год выпуска:', tab.games[idx].year || '');
  if (year === null) return;
  tab.games[idx].platform = platform.trim();
  tab.games[idx].year = year.trim();
  render();
  await saveData('Update meta: ' + tab.games[idx].name);
}

async function editComment(tabId, idx) {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab || !tab.games[idx]) return;
  const comment = prompt('Личная заметка к игре (показывается при наведении):', tab.games[idx].comment || '');
  if (comment === null) return;
  tab.games[idx].comment = comment.trim();
  render();
  await saveData('Update comment: ' + tab.games[idx].name);
}

async function editLink(tabId, idx) {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab || !tab.games[idx]) return;
  const link = prompt('Ссылка (прохождение, русификатор и т.д.):', tab.games[idx].link || '');
  if (link === null) return;
  tab.games[idx].link = link.trim();
  render();
  await saveData('Update link: ' + tab.games[idx].name);
}

async function deleteGame(tabId, idx) {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab || !tab.games[idx]) return;
  if (!confirm('Удалить игру «' + tab.games[idx].name + '» из списка?')) return;
  tab.games.splice(idx, 1);
  render();
  await saveData('Delete game');
}

async function renameCurrentTab() {
  const tab = appData.tabs.find(t => t.id === currentTabId);
  if (!tab) return;
  const newName = prompt('Новое название списка:', tab.name);
  if (newName === null || !newName.trim()) return;
  tab.name = newName.trim();
  render();
  await saveData('Rename list to ' + tab.name);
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
  await saveData('Reorder tabs');
}

async function deleteCurrentTab() {
  const idx = appData.tabs.findIndex(t => t.id === currentTabId);
  if (idx === -1) return;
  const tabName = appData.tabs[idx].name;
  if (!confirm('Удалить весь список «' + tabName + '»?')) return;

  appData.tabs.splice(idx, 1);
  currentTabId = appData.tabs.length > 0 ? appData.tabs[0].id : null;
  syncUrlWithCurrentTab();
  render();
  await saveData('Delete list ' + tabName);
}

bindControlEvents();
loadData();
