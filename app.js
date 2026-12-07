const CONFIG = {
  GITHUB_USER: 'MarDesign888',
  GITHUB_REPO: 'MyGamesListAI',
  FILE_PATH: 'games.json',
  SGDB_PROXY_URL: 'https://mygameslistai.mario888.workers.dev'
};

let appData = {
  navLinks: [{ title: '🎮 Игры', url: './' }],
  heroBg: {
    defaultUrl: '',
    opacity: 42,
    height: 480
  },
  lists: []
};

let currentListId = null;
let githubToken = localStorage.getItem('gh_token') || '';
let fileSha = null;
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

function showStatus(msg, isError) {
  const el = document.getElementById('statusMsg');
  if (!el) return;
  el.textContent = msg;
  el.style.color = isError ? '#ff6b6b' : '#a4d007';
}

function updateAuthUI() {
  const isAuth = Boolean(githubToken);
  const authBtn = document.getElementById('authBtn');
  const logoutBtn = document.getElementById('logoutBtn');
  const adminPanel = document.getElementById('adminPanel');

  if (authBtn) authBtn.style.display = isAuth ? 'none' : 'inline-flex';
  if (logoutBtn) logoutBtn.style.display = isAuth ? 'inline-flex' : 'none';
  if (adminPanel) adminPanel.style.display = isAuth ? 'block' : 'none';

  renderNav();
  renderListControls();
  renderGames();
}

function login() {
  const token = prompt('Введите GitHub Personal Access Token (с правом repo):');
  if (!token || !token.trim()) return;
  githubToken = token.trim();
  localStorage.setItem('gh_token', githubToken);
  updateAuthUI();
}

function logout() {
  githubToken = '';
  localStorage.removeItem('gh_token');
  updateAuthUI();
}

function toggleSettingsPanel() {
  const body = document.getElementById('adminBody');
  const btn = document.getElementById('toggleAdminBtn');
  if (!body || !btn) return;
  const isHidden = body.style.display === 'none';
  body.style.display = isHidden ? 'block' : 'none';
  btn.textContent = isHidden ? '▲ Свернуть' : '▼ Развернуть';
}

function switchAdminTab(tabName) {
  const listsTab = document.getElementById('tabLists');
  const bgTab = document.getElementById('tabBg');
  const btnLists = document.getElementById('tabBtnLists');
  const btnBg = document.getElementById('tabBtnBg');

  if (!listsTab || !bgTab) return;

  if (tabName === 'lists') {
    listsTab.style.display = 'block';
    bgTab.style.display = 'none';
    if (btnLists) btnLists.classList.add('active');
    if (btnBg) btnBg.classList.remove('active');
  } else {
    listsTab.style.display = 'none';
    bgTab.style.display = 'block';
    if (btnLists) btnLists.classList.remove('active');
    if (btnBg) btnBg.classList.add('active');
  }
}

async function loadData() {
  const url = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH + '?t=' + Date.now();
  try {
    const headers = { 'Accept': 'application/vnd.github.v3+json' };
    if (githubToken) {
      headers['Authorization'] = 'token ' + githubToken;
    }
    const res = await fetch(url, { headers });
    if (res.status === 404) {
      renderAll();
      return;
    }
    if (!res.ok) throw new Error('Ошибка загрузки: ' + res.status);

    const data = await res.json();
    fileSha = data.sha;
    const decoded = decodeURIComponent(escape(atob(data.content.replace(/\n/g, ''))));
    const parsed = JSON.parse(decoded);

    if (Array.isArray(parsed)) {
      appData.lists = parsed;
    } else if (parsed && typeof parsed === 'object') {
      appData.lists = Array.isArray(parsed.lists) ? parsed.lists : [];
      appData.navLinks = Array.isArray(parsed.navLinks) && parsed.navLinks.length > 0
        ? parsed.navLinks
        : [{ title: '🎮 Игры', url: './' }];
      appData.heroBg = Object.assign({ defaultUrl: '', opacity: 42, height: 480 }, parsed.heroBg || {});
    }

    if (appData.lists.length > 0 && !currentListId) {
      currentListId = appData.lists[0].id;
    }
  } catch (err) {
    console.error(err);
    showStatus('Не удалось загрузить базу данных', true);
  }
  renderAll();
}

async function saveData(message) {
  if (!githubToken) {
    alert('Сначала выполните вход для автора!');
    return false;
  }
  showStatus('Сохранение...', false);
  const url = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH;
  const jsonStr = JSON.stringify(appData, null, 2);
  const encoded = btoa(unescape(encodeURIComponent(jsonStr)));

  const body = {
    message: message || 'Update games list',
    content: encoded
  };
  if (fileSha) body.sha = fileSha;

  try {
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        'Authorization': 'token ' + githubToken,
        'Content-Type': 'application/json',
        'Accept': 'application/vnd.github.v3+json'
      },
      body: JSON.stringify(body)
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.message || ('HTTP ' + res.status));
    }

    const resData = await res.json();
    fileSha = resData.content.sha;
    showStatus('Сохранено!', false);
    setTimeout(() => showStatus('', false), 2500);
    return true;
  } catch (err) {
    console.error(err);
    showStatus('Ошибка сохранения: ' + err.message, true);
    alert('Ошибка сохранения в GitHub: ' + err.message);
    return false;
  }
}

function getCurrentList() {
  return appData.lists.find(l => l.id === currentListId) || null;
}

function renderAll() {
  applyHeroBg();
  renderNav();
  renderTabs();
  renderListControls();
  renderGames();
}

function applyHeroBg() {
  const heroEl = document.getElementById('heroBg');
  const opacityInput = document.getElementById('heroOpacityInput');
  const heightInput = document.getElementById('heroHeightInput');
  const opacityVal = document.getElementById('heroOpacityVal');
  const heightVal = document.getElementById('heroHeightVal');

  const currentList = getCurrentList();
  const bgUrl = (currentList && currentList.heroUrl) ? currentList.heroUrl : (appData.heroBg.defaultUrl || '');
  const opacity = appData.heroBg.opacity !== undefined ? appData.heroBg.opacity : 42;
  const height = appData.heroBg.height !== undefined ? appData.heroBg.height : 480;

  if (opacityInput) opacityInput.value = opacity;
  if (heightInput) heightInput.value = height;
  if (opacityVal) opacityVal.textContent = opacity + '%';
  if (heightVal) heightVal.textContent = height + 'px';

  if (heroEl) {
    heroEl.style.height = height + 'px';
    if (bgUrl) {
      heroEl.style.backgroundImage = 'url("' + bgUrl + '")';
      heroEl.style.opacity = (opacity / 100).toFixed(2);
    } else {
      heroEl.style.backgroundImage = 'none';
      heroEl.style.opacity = '0';
    }
  }
}

function previewHeroSettings() {
  const opacityInput = document.getElementById('heroOpacityInput');
  const heightInput = document.getElementById('heroHeightInput');
  if (opacityInput) appData.heroBg.opacity = Number(opacityInput.value);
  if (heightInput) appData.heroBg.height = Number(heightInput.value);
  applyHeroBg();
}

async function saveHeroSettings() {
  await saveData('Update hero background settings');
}

async function setTabHeroBg() {
  const list = getCurrentList();
  if (!list) {
    alert('Сначала выберите или создайте список!');
    return;
  }
  const url = prompt('Вставьте прямую ссылку на широкий баннер (Hero) для списка «' + list.name + '»:', list.heroUrl || '');
  if (url === null) return;
  list.heroUrl = url.trim();
  applyHeroBg();
  await saveData('Update tab hero background');
}

async function setDefaultHeroBg() {
  const url = prompt('Вставьте прямую ссылку на общий Hero-фон по умолчанию для всех вкладок:', appData.heroBg.defaultUrl || '');
  if (url === null) return;
  appData.heroBg.defaultUrl = url.trim();
  applyHeroBg();
  await saveData('Update default hero background');
}

async function resetTabHeroBg() {
  const list = getCurrentList();
  if (!list) return;
  list.heroUrl = '';
  applyHeroBg();
  await saveData('Reset tab hero background');
}

function renderNav() {
  const nav = document.getElementById('topNav');
  if (!nav) return;
  let html = '';
  (appData.navLinks || []).forEach((link, idx) => {
    const isCurrent = link.url === './' || link.url === window.location.href;
    html += '<div class="nav-item-wrap">';
    html += '<a class="nav-link' + (isCurrent ? ' active' : '') + '" href="' + escapeHtml(link.url) + '">' + escapeHtml(link.title) + '</a>';
    if (githubToken && idx > 0) {
      html += '<button type="button" class="nav-del-btn" data-idx="' + idx + '" title="Удалить ссылку">×</button>';
    }
    html += '</div>';
  });
  if (githubToken) {
    html += '<button type="button" class="nav-add-btn" id="addNavBtn">+ Ссылка</button>';
  }
  nav.innerHTML = html;

  const addBtn = document.getElementById('addNavBtn');
  if (addBtn) {
    addBtn.onclick = async () => {
      const title = prompt('Название пункта меню (например: 📚 Книги):');
      if (!title || !title.trim()) return;
      const url = prompt('Ссылка (URL):');
      if (!url || !url.trim()) return;
      appData.navLinks.push({ title: title.trim(), url: url.trim() });
      renderNav();
      await saveData('Add nav link');
    };
  }

  nav.querySelectorAll('.nav-del-btn').forEach(btn => {
    btn.onclick = async () => {
      const idx = Number(btn.getAttribute('data-idx'));
      if (!confirm('Удалить пункт меню?')) return;
      appData.navLinks.splice(idx, 1);
      renderNav();
      await saveData('Remove nav link');
    };
  });
}

function renderTabs() {
  const container = document.getElementById('tabsContainer');
  if (!container) return;
  if (appData.lists.length === 0) {
    container.innerHTML = '<span style="color:#8f98a0;font-size:14px;">Списков пока нет. Войдите как автор и загрузите TXT или создайте список.</span>';
    return;
  }

  let html = '';
  appData.lists.forEach(list => {
    const total = list.games.length;
    const done = list.games.filter(g => g.completed).length;
    const active = list.id === currentListId ? ' active' : '';
    html += '<button type="button" class="tab-btn' + active + '" data-list-id="' + escapeHtml(list.id) + '">';
    html += escapeHtml(list.name) + ' <span class="tab-count">(' + done + '/' + total + ')</span>';
    html += '</button>';
  });
  container.innerHTML = html;

  container.querySelectorAll('.tab-btn').forEach(btn => {
    btn.onclick = () => {
      currentListId = btn.getAttribute('data-list-id');
      renderAll();
    };
  });
}

function renderListControls() {
  const controls = document.getElementById('listAdminControls');
  if (!controls) return;
  const hasList = Boolean(getCurrentList());
  controls.style.display = (githubToken && hasList) ? 'flex' : 'none';
}

async function fetchGameInfo(gameName) {
  try {
    const res = await fetch(CONFIG.SGDB_PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameName })
    });
    if (!res.ok) throw new Error('Proxy HTTP ' + res.status);
    return await res.json();
  } catch (err) {
    return {
      name: gameName,
      cover: 'https://placehold.co/600x900/16202d/66c0f4?text=No+Cover',
      year: '',
      platforms: ''
    };
  }
}

async function uploadTxtList() {
  const nameInput = document.getElementById('newListName');
  const fileInput = document.getElementById('txtFileInput');
  const listName = nameInput ? nameInput.value.trim() : '';

  if (!listName) {
    alert('Введите название списка (например: Sega или PC)!');
    return;
  }
  if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
    alert('Выберите .txt файл со списком игр!');
    return;
  }

  const file = fileInput.files[0];
  const text = await file.text();
  const lines = text.split(String.fromCharCode(10))
    .map(l => l.replace(String.fromCharCode(13), '').trim())
    .filter(l => l.length > 0);

  if (lines.length === 0) {
    alert('Файл пустой!');
    return;
  }

  const newGames = [];
  for (let i = 0; i < lines.length; i++) {
    showStatus('Загрузка обложек: ' + (i + 1) + ' из ' + lines.length + '...', false);
    const info = await fetchGameInfo(lines[i]);
    newGames.push({
      id: 'g_' + Date.now() + '_' + i,
      name: lines[i],
      cover: info.cover || 'https://placehold.co/600x900/16202d/66c0f4?text=No+Cover',
      gameplay: '',
      completed: false,
      comment: '',
      link: '',
      platform: listName,
      year: info.year || ''
    });
  }

  const newList = {
    id: 'list_' + Date.now(),
    name: listName,
    heroUrl: '',
    games: newGames
  };

  appData.lists.push(newList);
  currentListId = newList.id;
  if (nameInput) nameInput.value = '';
  fileInput.value = '';

  const saved = await saveData('Add list ' + listName);
  if (saved) renderAll();
}

async function addSingleGame() {
  const list = getCurrentList();
  if (!list) {
    alert('Сначала создайте или выберите список!');
    return;
  }
  const titleInput = document.getElementById('singleGameTitle');
  const platInput = document.getElementById('singleGamePlatform');
  const title = titleInput ? titleInput.value.trim() : '';
  const platform = platInput ? platInput.value.trim() : '';

  if (!title) {
    alert('Введите название игры!');
    return;
  }

  showStatus('Поиск обложки для «' + title + '»...', false);
  const info = await fetchGameInfo(title);

  list.games.push({
    id: 'g_' + Date.now(),
    name: title,
    cover: info.cover || 'https://placehold.co/600x900/16202d/66c0f4?text=No+Cover',
    gameplay: '',
    completed: false,
    comment: '',
    link: '',
    platform: platform || list.name,
    year: info.year || ''
  });

  if (titleInput) titleInput.value = '';
  if (platInput) platInput.value = '';

  const saved = await saveData('Add game ' + title);
  if (saved) renderAll();
}

async function renameCurrentList() {
  const list = getCurrentList();
  if (!list) return;
  const newName = prompt('Новое название списка:', list.name);
  if (!newName || !newName.trim() || newName.trim() === list.name) return;
  list.name = newName.trim();
  const saved = await saveData('Rename list to ' + list.name);
  if (saved) renderAll();
}

async function deleteCurrentList() {
  const list = getCurrentList();
  if (!list) return;
  if (!confirm('Удалить список «' + list.name + '» и все игры в нём?')) return;
  appData.lists = appData.lists.filter(l => l.id !== list.id);
  currentListId = appData.lists.length > 0 ? appData.lists[0].id : null;
  const saved = await saveData('Delete list ' + list.name);
  if (saved) renderAll();
}

async function moveCurrentList(dir) {
  const idx = appData.lists.findIndex(l => l.id === currentListId);
  if (idx === -1) return;
  const targetIdx = idx + dir;
  if (targetIdx < 0 || targetIdx >= appData.lists.length) return;
  const temp = appData.lists[idx];
  appData.lists[idx] = appData.lists[targetIdx];
  appData.lists[targetIdx] = temp;
  const saved = await saveData('Reorder lists');
  if (saved) renderAll();
}

function downloadBackup() {
  const dataStr = JSON.stringify(appData, null, 2);
  const blob = new Blob([dataStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = 'games-backup-' + dateStr + '.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function cycleCardSide(cardEl) {
  const currentSide = Number(cardEl.getAttribute('data-side') || '0');
  const hasGameplay = cardEl.getAttribute('data-has-gameplay') === '1';
  const isCompleted = cardEl.getAttribute('data-completed') === '1';

  let nextSide = 0;
  if (currentSide === 0) {
    nextSide = (!isCompleted && hasGameplay) ? 1 : 2;
  } else if (currentSide === 1) {
    nextSide = 2;
  } else {
    nextSide = 0;
  }

  cardEl.setAttribute('data-side', String(nextSide));
}

function renderGames() {
  const grid = document.getElementById('gamesGrid');
  if (!grid) return;

  const searchInput = document.getElementById('searchInput');
  const globalCheck = document.getElementById('globalSearchCheck');
  const filterSelect = document.getElementById('filterSelect');
  const sortSelect = document.getElementById('sortSelect');

  const query = searchInput ? searchInput.value.trim().toLowerCase() : '';
  const isGlobal = globalCheck ? globalCheck.checked : false;
  const filterVal = filterSelect ? filterSelect.value : 'all';
  const sortVal = sortSelect ? sortSelect.value : 'default';

  let items = [];
  if (isGlobal && query) {
    appData.lists.forEach(list => {
      list.games.forEach((game, idx) => {
        items.push({ game, list, origIndex: idx });
      });
    });
  } else {
    const list = getCurrentList();
    if (list) {
      list.games.forEach((game, idx) => {
        items.push({ game, list, origIndex: idx });
      });
    }
  }

  items = items.filter(({ game }) => {
    if (filterVal === 'completed' && !game.completed) return false;
    if (filterVal === 'uncompleted' && game.completed) return false;
    if (query) {
      const hay = [game.name, game.comment, game.platform, game.year].join(' ').toLowerCase();
      if (hay.indexOf(query) === -1) return false;
    }
    return true;
  });

  if (sortVal === 'name_asc') {
    items.sort((a, b) => a.game.name.localeCompare(b.game.name));
  } else if (sortVal === 'name_desc') {
    items.sort((a, b) => b.game.name.localeCompare(a.game.name));
  } else if (sortVal === 'year_desc') {
    items.sort((a, b) => (parseInt(b.game.year, 10) || 0) - (parseInt(a.game.year, 10) || 0));
  } else if (sortVal === 'year_asc') {
    items.sort((a, b) => (parseInt(a.game.year, 10) || 9999) - (parseInt(b.game.year, 10) || 9999));
  }

  if (items.length === 0) {
    grid.innerHTML = '<div class="empty-state">Игры не найдены</div>';
    return;
  }

  let html = '';
  items.forEach(({ game, list }) => {
    const hasGameplay = Boolean(game.gameplay && game.gameplay.trim());
    const hasComment = Boolean(game.comment && game.comment.trim());
    const hasLink = Boolean(game.link && game.link.trim());
    const completedClass = game.completed ? ' completed' : '';

    html += '<div class="game-card' + completedClass + '" data-side="0" data-game-id="' + escapeHtml(game.id) + '" data-list-id="' + escapeHtml(list.id) + '" data-has-gameplay="' + (hasGameplay ? '1' : '0') + '" data-completed="' + (game.completed ? '1' : '0') + '">';
    html += '  <div class="card-flip-area" title="Нажмите, чтобы перевернуть карточку">';
    html += '    <div class="card-face face-cover">';
    html += '      <img src="' + escapeHtml(game.cover) + '" alt="' + escapeHtml(game.name) + '" loading="lazy">';
    if (game.completed) {
      html += '    <div class="completed-badge">✓ ПРОЙДЕНО</div>';
    }
    if (isGlobal && query) {
      html += '    <div class="list-origin-badge">' + escapeHtml(list.name) + '</div>';
    }
    html += '      <div class="side-dots"><span class="dot d0"></span>' + ((!game.completed && hasGameplay) ? '<span class="dot d1"></span>' : '') + '<span class="dot d2"></span></div>';
    html += '    </div>';

    html += '    <div class="card-face face-gameplay">';
    if (hasGameplay) {
      html += '    <img src="' + escapeHtml(game.gameplay) + '" alt="Gameplay" loading="lazy">';
    }
    html += '      <div class="side-dots"><span class="dot d0"></span><span class="dot d1"></span><span class="dot d2"></span></div>';
    html += '    </div>';

    html += '    <div class="card-face face-notes">';
    html += '      <div class="notes-header">💬 Заметки</div>';
    html += '      <div class="notes-body">' + (hasComment ? escapeHtml(game.comment) : '<span style="color:#8f98a0;font-style:italic;">Заметок пока нет</span>') + '</div>';
    html += '      <div class="side-dots"><span class="dot d0"></span>' + ((!game.completed && hasGameplay) ? '<span class="dot d1"></span>' : '') + '<span class="dot d2"></span></div>';
    html += '    </div>';
    html += '  </div>';

    html += '  <div class="card-info">';
    html += '    <div class="game-title" title="' + escapeHtml(game.name) + '">' + escapeHtml(game.name) + '</div>';
    html += '    <div class="game-meta">';
    if (game.platform) html += '<span class="meta-tag">' + escapeHtml(game.platform) + '</span>';
    if (game.year) html += '<span class="meta-tag">' + escapeHtml(game.year) + '</span>';
    if (hasComment) html += '<span class="meta-note-ind" title="Нажмите на обложку для просмотра заметки">💬 Заметка</span>';
    html += '    </div>';

    if (hasLink) {
      html += '  <a class="game-link" href="' + escapeHtml(game.link) + '" target="_blank" rel="noopener noreferrer">🔗 Перейти по ссылке</a>';
    }

    if (githubToken) {
      html += '  <div class="card-actions">';
      html += '    <button type="button" class="act-btn act-toggle' + (game.completed ? ' is-done' : '') + '" data-act="toggle" title="Отметить пройденной">✓</button>';
      html += '    <button type="button" class="act-btn" data-act="rename" title="Изменить название">✏️</button>';
      html += '    <button type="button" class="act-btn" data-act="cover" title="Сменить обложку">🖼️</button>';
      html += '    <button type="button" class="act-btn" data-act="gameplay" title="Скриншот геймплея">🎮</button>';
      html += '    <button type="button" class="act-btn" data-act="meta" title="Платформа и год">📅</button>';
      html += '    <button type="button" class="act-btn" data-act="comment" title="Редактировать заметку">💬</button>';
      html += '    <button type="button" class="act-btn" data-act="link" title="Добавить/изменить ссылку">🔗</button>';
      html += '    <button type="button" class="act-btn act-del" data-act="delete" title="Удалить игру">🗑️</button>';
      html += '  </div>';
    }
    html += '  </div>';
    html += '</div>';
  });

  grid.innerHTML = html;

  grid.querySelectorAll('.game-card').forEach(cardEl => {
    const gameId = cardEl.getAttribute('data-game-id');
    const listId = cardEl.getAttribute('data-list-id');
    const flipArea = cardEl.querySelector('.card-flip-area');

    if (flipArea) {
      flipArea.onclick = () => {
        if (cardTimers[gameId]) {
          clearTimeout(cardTimers[gameId]);
          delete cardTimers[gameId];
        }
        cycleCardSide(cardEl);
      };
    }

    cardEl.onmouseleave = () => {
      const side = Number(cardEl.getAttribute('data-side') || '0');
      if (side !== 0) {
        if (cardTimers[gameId]) clearTimeout(cardTimers[gameId]);
        cardTimers[gameId] = setTimeout(() => {
          cardEl.setAttribute('data-side', '0');
          delete cardTimers[gameId];
        }, 2500);
      }
    };

    cardEl.onmouseenter = () => {
      if (cardTimers[gameId]) {
        clearTimeout(cardTimers[gameId]);
        delete cardTimers[gameId];
      }
    };

    cardEl.querySelectorAll('.act-btn').forEach(btn => {
      btn.onclick = async (e) => {
        e.stopPropagation();
        const act = btn.getAttribute('data-act');
        const targetList = appData.lists.find(l => l.id === listId);
        if (!targetList) return;
        const game = targetList.games.find(g => g.id === gameId);
        if (!game) return;

        if (act === 'toggle') {
          game.completed = !game.completed;
          renderAll();
          await saveData('Toggle completed: ' + game.name);
        } else if (act === 'rename') {
          const val = prompt('Новое название игры:', game.name);
          if (!val || !val.trim()) return;
          game.name = val.trim();
          renderGames();
          await saveData('Rename game');
        } else if (act === 'cover') {
          const val = prompt('Прямая ссылка на новую обложку:', game.cover);
          if (!val || !val.trim()) return;
          game.cover = val.trim();
          renderGames();
          await saveData('Update cover for ' + game.name);
        } else if (act === 'gameplay') {
          const val = prompt('Прямая ссылка на скриншот геймплея (оставьте пустым для удаления):', game.gameplay || '');
          if (val === null) return;
          game.gameplay = val.trim();
          renderGames();
          await saveData('Update gameplay screenshot for ' + game.name);
        } else if (act === 'meta') {
          const plat = prompt('Платформа (например: Sega, PC, PS2):', game.platform || '');
          if (plat === null) return;
          const yr = prompt('Год выпуска:', game.year || '');
          if (yr === null) return;
          game.platform = plat.trim();
          game.year = yr.trim();
          renderGames();
          await saveData('Update meta for ' + game.name);
        } else if (act === 'comment') {
          const val = prompt('Текст заметки к игре:', game.comment || '');
          if (val === null) return;
          game.comment = val.trim();
          renderGames();
          await saveData('Update comment for ' + game.name);
        } else if (act === 'link') {
          const val = prompt('Ссылка (URL):', game.link || '');
          if (val === null) return;
          game.link = val.trim();
          renderGames();
          await saveData('Update link for ' + game.name);
        } else if (act === 'delete') {
          if (!confirm('Удалить игру «' + game.name + '»?')) return;
          targetList.games = targetList.games.filter(g => g.id !== gameId);
          renderAll();
          await saveData('Delete game ' + game.name);
        }
      };
    });
  });
}

document.addEventListener('DOMContentLoaded', () => {
  const authBtn = document.getElementById('authBtn');
  const logoutBtn = document.getElementById('logoutBtn');
  const backupBtn = document.getElementById('backupBtn');
  const toggleAdminBtn = document.getElementById('toggleAdminBtn');
  const tabBtnLists = document.getElementById('tabBtnLists');
  const tabBtnBg = document.getElementById('tabBtnBg');

  const uploadTxtBtn = document.getElementById('uploadTxtBtn');
  const addSingleGameBtn = document.getElementById('addSingleGameBtn');
  const renameListBtn = document.getElementById('renameListBtn');
  const deleteListBtn = document.getElementById('deleteListBtn');
  const moveLeftBtn = document.getElementById('moveLeftBtn');
  const moveRightBtn = document.getElementById('moveRightBtn');

  const setTabBgBtn = document.getElementById('setTabBgBtn');
  const setDefaultBgBtn = document.getElementById('setDefaultBgBtn');
  const resetTabBgBtn = document.getElementById('resetTabBgBtn');
  const saveBgSettingsBtn = document.getElementById('saveBgSettingsBtn');
  const heroOpacityInput = document.getElementById('heroOpacityInput');
  const heroHeightInput = document.getElementById('heroHeightInput');

  const searchInput = document.getElementById('searchInput');
  const globalCheck = document.getElementById('globalSearchCheck');
  const filterSelect = document.getElementById('filterSelect');
  const sortSelect = document.getElementById('sortSelect');

  if (authBtn) authBtn.onclick = login;
  if (logoutBtn) logoutBtn.onclick = logout;
  if (backupBtn) backupBtn.onclick = downloadBackup;
  if (toggleAdminBtn) toggleAdminBtn.onclick = toggleSettingsPanel;
  if (tabBtnLists) tabBtnLists.onclick = () => switchAdminTab('lists');
  if (tabBtnBg) tabBtnBg.onclick = () => switchAdminTab('bg');

  if (uploadTxtBtn) uploadTxtBtn.onclick = uploadTxtList;
  if (addSingleGameBtn) addSingleGameBtn.onclick = addSingleGame;
  if (renameListBtn) renameListBtn.onclick = renameCurrentList;
  if (deleteListBtn) deleteListBtn.onclick = deleteCurrentList;
  if (moveLeftBtn) moveLeftBtn.onclick = () => moveCurrentList(-1);
  if (moveRightBtn) moveRightBtn.onclick = () => moveCurrentList(1);

  if (setTabBgBtn) setTabBgBtn.onclick = setTabHeroBg;
  if (setDefaultBgBtn) setDefaultBgBtn.onclick = setDefaultHeroBg;
  if (resetTabBgBtn) resetTabBgBtn.onclick = resetTabHeroBg;
  if (saveBgSettingsBtn) saveBgSettingsBtn.onclick = saveHeroSettings;
  if (heroOpacityInput) heroOpacityInput.oninput = previewHeroSettings;
  if (heroHeightInput) heroHeightInput.oninput = previewHeroSettings;

  if (searchInput) searchInput.oninput = renderGames;
  if (globalCheck) globalCheck.onchange = renderGames;
  if (filterSelect) filterSelect.onchange = renderGames;
  if (sortSelect) sortSelect.onchange = renderGames;

  updateAuthUI();
  loadData();
});
