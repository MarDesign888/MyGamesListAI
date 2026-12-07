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

/* Работа с URL-параметром ?list= для прямых ссылок на списки */
function getRequestedListParam() {
  try {
    const params = new URLSearchParams(window.location.search);
    return (params.get('list') || '').trim();
  } catch (e) {
    return '';
  }
}

function syncUrlWithCurrentTab() {
  if (!currentTabId) return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('list', currentTabId);
    window.history.replaceState({}, '', url.toString());
  } catch (e) {
    console.warn('Не удалось обновить URL:', e);
  }
}

async function copyCurrentTabLink() {
  if (!currentTabId) return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('list', currentTabId);
    const shareUrl = url.toString();

    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(shareUrl);
    } else {
      const tempInput = document.createElement('input');
      tempInput.value = shareUrl;
      document.body.appendChild(tempInput);
      tempInput.select();
      document.execCommand('copy');
      document.body.removeChild(tempInput);
    }

    const btn = document.getElementById('copyTabLinkBtn');
    if (btn) {
      btn.textContent = '✓';
      clearTimeout(window._copyLinkTimer);
      window._copyLinkTimer = setTimeout(() => {
        btn.textContent = '🔗';
      }, 1800);
    }
  } catch (err) {
    console.error('Ошибка копирования ссылки:', err);
    alert('Не удалось скопировать ссылку: ' + err.message);
  }
}

async function loadData() {
  try {
    const url = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH + '?t=' + Date.now();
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

    if (appData.tabs.length > 0) {
      const requestedList = getRequestedListParam();
      if (requestedList) {
        const matchedTab = appData.tabs.find(
          t => t.id === requestedList || t.name.toLowerCase() === requestedList.toLowerCase()
        );
        if (matchedTab) {
          currentTabId = matchedTab.id;
        }
      }
      if (!appData.tabs.some(t => t.id === currentTabId)) {
        currentTabId = appData.tabs[0].id;
      }
      syncUrlWithCurrentTab();
    }

    render();
  } catch (err) {
    console.error(err);
    setStatus('Ошибка загрузки данных');
  }
}

async function saveData(commitMessage) {
  const token = getToken();
  if (!token) {
    alert('Для сохранения войдите как автор.');
    return false;
  }

  setStatus('Сохранение...');
  try {
    const url = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH;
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

/* Статистика */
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

/* Общий рендер */
function render() {
  const admin = isAdmin();
  const adminPanel = document.getElementById('adminPanel');
  const loginBtn = document.getElementById('loginBtn');
  const tabAdminControls = document.getElementById('tabAdminControls');
  const copyLinkBtn = document.getElementById('copyTabLinkBtn');

  if (adminPanel) adminPanel.classList.toggle('visible', admin);
  if (loginBtn) loginBtn.textContent = admin ? 'Выйти' : 'Вход для автора';
  if (tabAdminControls) tabAdminControls.style.display = (admin && appData.tabs.length > 0) ? 'flex' : 'none';
  if (copyLinkBtn) copyLinkBtn.style.display = appData.tabs.length > 0 ? 'inline-flex' : 'none';

  renderAdminPanelState();
  renderNav();
  renderStats();
  renderTabs();
  applyHeroBackground();
  renderGrid();
}

function renderTabs() {
  const container = document.getElementById('tabsContainer');
  if (!container) return;
  container.innerHTML = '';

  appData.tabs.forEach(tab => {
    const done = tab.games.filter(g => g.completed).length;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tab' + (tab.id === currentTabId ? ' active' : '');
    btn.textContent = tab.name + ' (' + done + '/' + tab.games.length + ')';
    btn.addEventListener('click', () => {
      currentTabId = tab.id;
      syncUrlWithCurrentTab();
      render();
    });
    container.appendChild(btn);
  });
}

function renderGrid() {
  const grid = document.getElementById('gamesGrid');
  if (!grid) return;
  grid.innerHTML = '';

  const searchQuery = (document.getElementById('searchInput')?.value || '').trim().toLowerCase();
  const isGlobal = Boolean(document.getElementById('globalSearchCheck')?.checked);
  const filterVal = document.getElementById('filterSelect')?.value || 'all';
  const sortVal = document.getElementById('sortSelect')?.value || 'default';

  let items = [];
  if (isGlobal) {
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
    if (filterVal === 'completed' && !game.completed) return false;
    if (filterVal === 'uncompleted' && game.completed) return false;
    if (searchQuery) {
      const hay = [game.name, game.comment, game.platform, game.year].filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(searchQuery)) return false;
    }
    return true;
  });

  if (sortVal === 'name-asc') {
    items.sort((a, b) => a.game.name.localeCompare(b.game.name, 'ru'));
  } else if (sortVal === 'name-desc') {
    items.sort((a, b) => b.game.name.localeCompare(a.game.name, 'ru'));
  } else if (sortVal === 'year-desc') {
    items.sort((a, b) => (parseInt(b.game.year, 10) || 0) - (parseInt(a.game.year, 10) || 0));
  } else if (sortVal === 'year-asc') {
    items.sort((a, b) => (parseInt(a.game.year, 10) || 9999) - (parseInt(b.game.year, 10) || 9999));
  }

  items.forEach(({ game, tabId, tabName, originalIndex }) => {
    const card = document.createElement('div');
    card.className = 'card' + (game.completed ? ' completed' : '');

    const hasGameplay = Boolean(!game.completed && game.gameplay && game.gameplay.trim());
    const cardKey = tabId + '_' + originalIndex;

    let metaHtml = '';
    if (isGlobal) {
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
      adminButtons =
        '<div class="actions">' +
          '<button type="button" class="icon-btn" data-card-action="name" data-tab="' + escapeHtml(tabId) + '" data-idx="' + originalIndex + '" title="Редактировать название">✏️</button>' +
          '<button type="button" class="icon-btn" data-card-action="cover" data-tab="' + escapeHtml(tabId) + '" data-idx="' + originalIndex + '" title="Заменить обложку">🖼️</button>' +
          '<button type="button" class="icon-btn" data-card-action="gameplay" data-tab="' + escapeHtml(tabId) + '" data-idx="' + originalIndex + '" title="Скриншот геймплея">🎮</button>' +
          '<button type="button" class="icon-btn" data-card-action="meta" data-tab="' + escapeHtml(tabId) + '" data-idx="' + originalIndex + '" title="Платформа и год">📅</button>' +
          '<button type="button" class="icon-btn" data-card-action="comment" data-tab="' + escapeHtml(tabId) + '" data-idx="' + originalIndex + '" title="Заметка">💬</button>' +
          '<button type="button" class="icon-btn" data-card-action="link" data-tab="' + escapeHtml(tabId) + '" data-idx="' + originalIndex + '" title="Ссылка">🔗</button>' +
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
        (game.completed ? '<div class="completed-badge">✓ ПРОЙДЕНО</div>' : '') +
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

/* Плавная прокрутка наверх */
function scrollToTop() {
  window.scrollTo({
    top: 0,
    behavior: 'smooth'
  });
}

function handleScrollVisibility() {
  const scrollBtn = document.getElementById('scrollTopBtn');
  if (!scrollBtn) return;
  const scrollY = window.scrollY || document.documentElement.scrollTop || 0;
  scrollBtn.classList.toggle('visible', scrollY > 300);
}

/* Единое делегирование кликов по всей странице */
document.addEventListener('click', (e) => {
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
    else if (action === 'upload-txt') uploadTxt();
    else if (action === 'add-single') addSingleGame();
    else if (action === 'edit-hero') editHeroBackground();
    else if (action === 'edit-global-hero') editGlobalHeroBackground();
    else if (action === 'clear-hero') clearCurrentHeroBackground();
    else if (action === 'copy-tab-link') copyCurrentTabLink();
    else if (action === 'scroll-top') scrollToTop();
    else if (action === 'move-tab-left') moveTab(-1);
    else if (action === 'move-tab-right') moveTab(1);
    else if (action === 'rename-tab') renameCurrentTab();
    else if (action === 'delete-tab') deleteCurrentTab();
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
    else if (action === 'duplicate') duplicateGameToTab(tabId, idx);
    else if (action === 'delete') deleteGame(tabId, idx);
    else if (action === 'toggle') toggleGame(tabId, idx);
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

  if (backupBtn) {
    backupBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      downloadBackup();
    });
  }
  if (searchInput) searchInput.addEventListener('input', renderGrid);
  if (globalSearchCheck) globalSearchCheck.addEventListener('change', renderGrid);
  if (filterSelect) filterSelect.addEventListener('change', renderGrid);
  if (sortSelect) sortSelect.addEventListener('change', renderGrid);
  if (opacityRange) opacityRange.addEventListener('input', updateHeroSettings);
  if (heightRange) heightRange.addEventListener('input', updateHeroSettings);

  window.addEventListener('scroll', handleScrollVisibility, { passive: true });
  handleScrollVisibility();
}

async function fetchGameFromProxy(gameName, defaultPlatform) {
  try {
    const res = await fetch(CONFIG.SGDB_PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameName })
    });
    if (!res.ok) throw new Error('Proxy HTTP ' + res.status);
    const data = await res.json();
    return {
      name: data.name || gameName,
      cover: data.cover || 'https://placehold.co/600x900/1b2838/66c0f4?text=No+Cover',
      gameplay: '',
      year: data.year || '',
      platform: defaultPlatform || '',
      comment: '',
      link: '',
      completed: false
    };
  } catch (err) {
    console.error(err);
    return {
      name: gameName,
      cover: 'https://placehold.co/600x900/1b2838/ff6b6b?text=Error',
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

async function toggleGame(tabId, idx) {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab || !tab.games[idx]) return;
  tab.games[idx].completed = !tab.games[idx].completed;
  render();
  await saveData('Toggle completion: ' + tab.games[idx].name);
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

/* Дублирование карточки игры в другой список */
async function duplicateGameToTab(sourceTabId, idx) {
  const sourceTab = appData.tabs.find(t => t.id === sourceTabId);
  if (!sourceTab || !sourceTab.games[idx]) return;

  const targetTabs = appData.tabs.filter(t => t.id !== sourceTabId);
  if (targetTabs.length === 0) {
    alert('Нет других списков! Сначала создайте хотя бы ещё один список.');
    return;
  }

  const game = sourceTab.games[idx];
  const listPrompt = targetTabs
    .map((t, i) => (i + 1) + '. ' + t.name + ' (' + t.games.length + ' игр)')
    .join('\n');

  const answer = prompt(
    'Куда дублировать игру «' + game.name + '»?\nВведите номер или название списка:\n\n' + listPrompt
  );
  if (answer === null || !answer.trim()) return;

  const trimmed = answer.trim();
  let chosenTab = null;

  const num = parseInt(trimmed, 10);
  if (!isNaN(num) && String(num) === trimmed && num >= 1 && num <= targetTabs.length) {
    chosenTab = targetTabs[num - 1];
  } else {
    chosenTab = targetTabs.find(t => t.name.toLowerCase() === trimmed.toLowerCase());
  }

  if (!chosenTab) {
    alert('Список не найден. Введите точный номер из предложенного списка (от 1 до ' + targetTabs.length + ') или точное название.');
    return;
  }

  const alreadyExists = chosenTab.games.some(
    g => g.name.trim().toLowerCase() === game.name.trim().toLowerCase()
  );
  if (alreadyExists) {
    if (!confirm('Игра «' + game.name + '» уже есть в списке «' + chosenTab.name + '». Всё равно добавить копию?')) {
      return;
    }
  }

  const gameCopy = JSON.parse(JSON.stringify(game));
  chosenTab.games.push(gameCopy);

  render();
  const saved = await saveData('Duplicate game "' + game.name + '" to ' + chosenTab.name);
  if (saved) {
    setStatus('Скопировано в «' + chosenTab.name + '»!');
    setTimeout(() => setStatus(''), 2500);
  }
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
