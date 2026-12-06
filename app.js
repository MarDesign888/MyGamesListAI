const CONFIG = {
  GITHUB_USER: 'MarDesign888',
  GITHUB_REPO: 'MyGamesListAI',
  FILE_PATH: 'games.json',
  SGDB_PROXY_URL: 'https://mygameslistai.mario888.workers.dev'
};

let appData = {
  navLinks: [
    { title: '🎮 Игры', url: 'https://mardesign888.github.io/MyGamesListAI/' }
  ],
  tabs: []
};

let activeTabId = null;
let fileSha = null;
let searchQuery = '';
let globalSearch = false;
let sortBy = 'default';
let gameplayTimers = {};

function getToken() {
  return localStorage.getItem('github_pat') || '';
}

function isAdmin() {
  return Boolean(getToken());
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function setStatus(msg, isError) {
  const el = document.getElementById('statusMsg');
  if (!el) return;
  el.textContent = msg || '';
  el.style.color = isError ? '#ff6b6b' : '#4ade80';
}

function resetGameplayImage(img) {
  if (!img) return;
  const coverUrl = img.getAttribute('data-cover');
  if (coverUrl && img.src !== coverUrl) {
    img.src = coverUrl;
  }
  img.removeAttribute('data-showing-gameplay');
}

function clearGameplayTimer(key) {
  if (gameplayTimers[key]) {
    clearTimeout(gameplayTimers[key]);
    delete gameplayTimers[key];
  }
}

async function loadData() {
  try {
    const apiUrl = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH + '?t=' + Date.now();
    const headers = { 'Accept': 'application/vnd.github.v3+json' };
    if (getToken()) {
      headers['Authorization'] = 'Bearer ' + getToken();
    }
    const res = await fetch(apiUrl, { headers });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    fileSha = data.sha;

    const binary = atob(data.content.replace(/\s/g, ''));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const decoded = new TextDecoder('utf-8').decode(bytes);
    const parsed = JSON.parse(decoded);

    appData.tabs = Array.isArray(parsed.tabs) ? parsed.tabs : [];
    appData.navLinks = Array.isArray(parsed.navLinks) && parsed.navLinks.length > 0
      ? parsed.navLinks
      : [{ title: '🎮 Игры', url: window.location.href.split('?')[0] }];

    if (!activeTabId && appData.tabs.length > 0) {
      activeTabId = appData.tabs[0].id;
    }
    render();
  } catch (err) {
    console.error('Ошибка загрузки данных:', err);
    setStatus('Ошибка загрузки данных из GitHub: ' + err.message, true);
  }
}

async function saveData(commitMessage) {
  const token = getToken();
  if (!token) {
    alert('Сначала войдите как автор!');
    return false;
  }

  setStatus('Сохранение изменений...');
  try {
    const jsonStr = JSON.stringify(appData, null, 2);
    const utf8Bytes = new TextEncoder().encode(jsonStr);
    let binary = '';
    for (let i = 0; i < utf8Bytes.length; i++) {
      binary += String.fromCharCode(utf8Bytes[i]);
    }
    const base64Content = btoa(binary);

    const apiUrl = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH;
    const body = {
      message: commitMessage || 'Update games list',
      content: base64Content
    };
    if (fileSha) body.sha = fileSha;

    const res = await fetch(apiUrl, {
      method: 'PUT',
      headers: {
        'Authorization': 'Bearer ' + token,
        'Accept': 'application/vnd.github.v3+json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.message || ('HTTP ' + res.status));
    }

    const result = await res.json();
    fileSha = result.content.sha;
    setStatus('Сохранено!');
    setTimeout(() => setStatus(''), 2500);
    render();
    return true;
  } catch (err) {
    console.error(err);
    setStatus('Ошибка сохранения: ' + err.message, true);
    alert('Ошибка сохранения: ' + err.message);
    return false;
  }
}

async function fetchGameMeta(gameName) {
  try {
    const res = await fetch(CONFIG.SGDB_PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameName })
    });
    if (!res.ok) throw new Error('Worker HTTP ' + res.status);
    const data = await res.json();
    return {
      name: data.name || gameName,
      cover: data.cover || 'https://placehold.co/600x900/1e1e1e/ffffff?text=No+Cover',
      year: data.year || ''
    };
  } catch (e) {
    return {
      name: gameName,
      cover: 'https://placehold.co/600x900/1e1e1e/ffffff?text=No+Cover',
      year: ''
    };
  }
}

function renderNav() {
  const navEl = document.getElementById('topNav');
  if (!navEl) return;

  const currentUrl = window.location.href.split('?')[0].replace(/\/$/, '');
  let html = '';

  appData.navLinks.forEach((link, idx) => {
    const cleanLinkUrl = (link.url || '').split('?')[0].replace(/\/$/, '');
    const isActive = cleanLinkUrl === currentUrl;
    html += '<div class="nav-item-wrap">';
    html += '<a href="' + escapeHtml(link.url) + '" class="nav-link' + (isActive ? ' active' : '') + '">' + escapeHtml(link.title) + '</a>';
    if (isAdmin()) {
      html += '<button type="button" class="nav-mini-btn" data-action="editNav" data-idx="' + idx + '" title="Изменить">✏️</button>';
      html += '<button type="button" class="nav-mini-btn danger" data-action="deleteNav" data-idx="' + idx + '" title="Удалить">×</button>';
    }
    html += '</div>';
  });

  if (isAdmin()) {
    html += '<button type="button" class="nav-add-btn" data-action="addNav">+ Добавить ссылку</button>';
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
  Object.keys(gameplayTimers).forEach(k => clearGameplayTimer(k));

  const adminPanel = document.getElementById('adminPanel');
  const loginBtn = document.getElementById('loginBtn');
  if (adminPanel) adminPanel.classList.toggle('visible', isAdmin());
  if (loginBtn) loginBtn.textContent = isAdmin() ? 'Выйти' : 'Вход для автора';

  const tabActions = document.getElementById('tabActions');
  if (tabActions) tabActions.style.display = (isAdmin() && appData.tabs.length > 0 && !globalSearch) ? 'flex' : 'none';

  renderNav();
  renderStats();

  const tabsContainer = document.getElementById('tabsContainer');
  if (tabsContainer) {
    let tabsHtml = '';
    appData.tabs.forEach(tab => {
      const doneCount = tab.games.filter(g => g.completed).length;
      const isActive = !globalSearch && tab.id === activeTabId;
      tabsHtml += '<button type="button" class="tab-btn' + (isActive ? ' active' : '') + '" data-action="selectTab" data-tab="' + escapeHtml(tab.id) + '">';
      tabsHtml += escapeHtml(tab.title) + ' <span class="tab-count">' + doneCount + '/' + tab.games.length + '</span>';
      tabsHtml += '</button>';
    });
    tabsContainer.innerHTML = tabsHtml;
  }

  const grid = document.getElementById('gamesGrid');
  if (!grid) return;

  if (appData.tabs.length === 0) {
    grid.innerHTML = '<div class="empty-state">Списков пока нет. Войдите как автор и загрузите первый .txt файл!</div>';
    return;
  }

  let items = [];
  if (globalSearch) {
    appData.tabs.forEach(tab => {
      tab.games.forEach((game, idx) => {
        items.push({ game, tabId: tab.id, tabTitle: tab.title, originalIndex: idx });
      });
    });
  } else {
    const currentTab = appData.tabs.find(t => t.id === activeTabId) || appData.tabs[0];
    if (currentTab) {
      activeTabId = currentTab.id;
      currentTab.games.forEach((game, idx) => {
        items.push({ game, tabId: currentTab.id, tabTitle: currentTab.title, originalIndex: idx });
      });
    }
  }

  const q = searchQuery.trim().toLowerCase();
  if (q) {
    items = items.filter(item => {
      const g = item.game;
      return (g.name && g.name.toLowerCase().includes(q)) ||
             (g.comment && g.comment.toLowerCase().includes(q)) ||
             (g.platform && g.platform.toLowerCase().includes(q));
    });
  }

  if (sortBy === 'name-asc') {
    items.sort((a, b) => (a.game.name || '').localeCompare(b.game.name || '', 'ru'));
  } else if (sortBy === 'name-desc') {
    items.sort((a, b) => (b.game.name || '').localeCompare(a.game.name || '', 'ru'));
  } else if (sortBy === 'year-desc') {
    items.sort((a, b) => (parseInt(b.game.year, 10) || 0) - (parseInt(a.game.year, 10) || 0));
  } else if (sortBy === 'year-asc') {
    items.sort((a, b) => (parseInt(a.game.year, 10) || 9999) - (parseInt(b.game.year, 10) || 9999));
  }

  if (items.length === 0) {
    grid.innerHTML = '<div class="empty-state">Игры по вашему запросу не найдены.</div>';
    return;
  }

  let cardsHtml = '';
  items.forEach(item => {
    const g = item.game;
    const tid = escapeHtml(item.tabId);
    const idx = item.originalIndex;
    const key = tid + '_' + idx;
    const hasGameplay = Boolean(g.gameplay && g.gameplay.trim());

    cardsHtml += '<div class="game-card' + (g.completed ? ' completed' : '') + '" data-gameplay-key="' + key + '">';

    if (isAdmin()) {
      cardsHtml += '<div class="actions">';
      cardsHtml += '<button type="button" class="icon-btn" data-action="editName" data-tab="' + tid + '" data-idx="' + idx + '" title="Редактировать название">✏️</button>';
      cardsHtml += '<button type="button" class="icon-btn" data-action="editCover" data-tab="' + tid + '" data-idx="' + idx + '" title="Заменить обложку">🖼️</button>';
      cardsHtml += '<button type="button" class="icon-btn" data-action="editGameplay" data-tab="' + tid + '" data-idx="' + idx + '" title="Скриншот геймплея">🎮</button>';
      cardsHtml += '<button type="button" class="icon-btn" data-action="editMeta" data-tab="' + tid + '" data-idx="' + idx + '" title="Платформа и год">📅</button>';
      cardsHtml += '<button type="button" class="icon-btn" data-action="editComment" data-tab="' + tid + '" data-idx="' + idx + '" title="Заметка">💬</button>';
      cardsHtml += '<button type="button" class="icon-btn" data-action="editLink" data-tab="' + tid + '" data-idx="' + idx + '" title="Ссылка">🔗</button>';
      cardsHtml += '<button type="button" class="icon-btn danger-btn" data-action="deleteGame" data-tab="' + tid + '" data-idx="' + idx + '" title="Удалить игру">🗑️</button>';
      cardsHtml += '<button type="button" class="icon-btn check-btn" data-action="toggleGame" data-tab="' + tid + '" data-idx="' + idx + '" title="Пройдено">✓</button>';
      cardsHtml += '</div>';
    }

    cardsHtml += '<div class="cover-wrap' + (hasGameplay ? ' has-gameplay' : '') + '">';
    cardsHtml += '<img src="' + escapeHtml(g.cover) + '" alt="' + escapeHtml(g.name) + '" loading="lazy"';
    cardsHtml += ' data-gameplay-key="' + key + '"';
    cardsHtml += ' data-cover="' + escapeHtml(g.cover) + '"';
    if (hasGameplay) {
      cardsHtml += ' data-gameplay="' + escapeHtml(g.gameplay.trim()) + '"';
    }
    cardsHtml += '>';
    if (g.completed) {
      cardsHtml += '<div class="completed-badge">✓ ПРОЙДЕНО</div>';
    }
    if (g.comment && g.comment.trim()) {
      cardsHtml += '<div class="comment-overlay">' + escapeHtml(g.comment) + '</div>';
    }
    cardsHtml += '</div>';

    cardsHtml += '<div class="card-info">';
    cardsHtml += '<div class="game-title">' + escapeHtml(g.name) + '</div>';

    if (globalSearch || g.platform || g.year) {
      cardsHtml += '<div class="meta-row">';
      if (globalSearch) {
        cardsHtml += '<span class="list-badge">' + escapeHtml(item.tabTitle) + '</span>';
      }
      if (g.platform) {
        cardsHtml += '<span class="meta-badge">' + escapeHtml(g.platform) + '</span>';
      }
      if (g.year) {
        cardsHtml += '<span class="meta-badge">' + escapeHtml(g.year) + '</span>';
      }
      cardsHtml += '</div>';
    }

    if (g.comment && g.comment.trim()) {
      cardsHtml += '<div class="comment-indicator">💬 Заметка</div>';
    }

    if (g.link && g.link.trim()) {
      cardsHtml += '<a href="' + escapeHtml(g.link.trim()) + '" target="_blank" rel="noopener noreferrer" class="game-link">🔗 Перейти по ссылке</a>';
    }

    cardsHtml += '</div></div>';
  });

  grid.innerHTML = cardsHtml;
}

function findGame(tabId, idx) {
  const tab = appData.tabs.find(t => t.id === tabId);
  if (!tab || !tab.games[idx]) return null;
  return { tab, game: tab.games[idx] };
}

document.addEventListener('DOMContentLoaded', () => {
  const loginBtn = document.getElementById('loginBtn');
  if (loginBtn) {
    loginBtn.addEventListener('click', () => {
      if (isAdmin()) {
        localStorage.removeItem('github_pat');
        render();
      } else {
        const token = prompt('Введите ваш GitHub Personal Access Token:');
        if (token && token.trim()) {
          localStorage.setItem('github_pat', token.trim());
          loadData();
        }
      }
    });
  }

  const backupBtn = document.getElementById('backupBtn');
  if (backupBtn) {
    backupBtn.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(appData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'games-backup-' + new Date().toISOString().slice(0, 10) + '.json';
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  const uploadBtn = document.getElementById('uploadBtn');
  if (uploadBtn) {
    uploadBtn.addEventListener('click', async () => {
      const titleInput = document.getElementById('newTabTitle');
      const fileInput = document.getElementById('txtFileInput');
      const title = titleInput ? titleInput.value.trim() : '';
      const file = fileInput && fileInput.files ? fileInput.files[0] : null;

      if (!title) {
        alert('Введите название нового списка!');
        return;
      }
      if (!file) {
        alert('Выберите .txt файл со списком игр!');
        return;
      }

      const text = await file.text();
      const lines = text.split('\n').map(l => l.replace(/\r/g, '').trim()).filter(Boolean);
      if (lines.length === 0) {
        alert('Файл пуст!');
        return;
      }

      uploadBtn.disabled = true;
      const games = [];
      for (let i = 0; i < lines.length; i++) {
        setStatus('Поиск обложек: ' + (i + 1) + ' из ' + lines.length + ' (' + lines[i] + ')...');
        const meta = await fetchGameMeta(lines[i]);
        games.push({
          name: meta.name,
          cover: meta.cover,
          gameplay: '',
          completed: false,
          comment: '',
          link: '',
          platform: title,
          year: meta.year
        });
      }

      const newTab = {
        id: 'tab_' + Date.now(),
        title: title,
        games: games
      };
      appData.tabs.push(newTab);
      activeTabId = newTab.id;
      globalSearch = false;
      const globalCheck = document.getElementById('globalSearchCheck');
      if (globalCheck) globalCheck.checked = false;

      if (titleInput) titleInput.value = '';
      if (fileInput) fileInput.value = '';
      uploadBtn.disabled = false;
      await saveData('Add list: ' + title);
    });
  }

  const addSingleBtn = document.getElementById('addSingleGameBtn');
  if (addSingleBtn) {
    addSingleBtn.addEventListener('click', async () => {
      const nameInput = document.getElementById('singleGameName');
      const platInput = document.getElementById('singleGamePlatform');
      const gameName = nameInput ? nameInput.value.trim() : '';
      const platName = platInput ? platInput.value.trim() : '';

      if (!gameName) {
        alert('Введите название игры!');
        return;
      }
      const currentTab = appData.tabs.find(t => t.id === activeTabId);
      if (!currentTab) {
        alert('Сначала создайте хотя бы один список!');
        return;
      }

      addSingleBtn.disabled = true;
      setStatus('Поиск обложки для «' + gameName + '»...');
      const meta = await fetchGameMeta(gameName);
      currentTab.games.push({
        name: meta.name,
        cover: meta.cover,
        gameplay: '',
        completed: false,
        comment: '',
        link: '',
        platform: platName || currentTab.title,
        year: meta.year
      });

      if (nameInput) nameInput.value = '';
      if (platInput) platInput.value = '';
      addSingleBtn.disabled = false;
      await saveData('Add game: ' + gameName);
    });
  }

  const renameTabBtn = document.getElementById('renameTabBtn');
  if (renameTabBtn) {
    renameTabBtn.addEventListener('click', async () => {
      const currentTab = appData.tabs.find(t => t.id === activeTabId);
      if (!currentTab) return;
      const newTitle = prompt('Новое название списка:', currentTab.title);
      if (newTitle && newTitle.trim() && newTitle.trim() !== currentTab.title) {
        currentTab.title = newTitle.trim();
        await saveData('Rename list to: ' + currentTab.title);
      }
    });
  }

  const deleteTabBtn = document.getElementById('deleteTabBtn');
  if (deleteTabBtn) {
    deleteTabBtn.addEventListener('click', async () => {
      const idx = appData.tabs.findIndex(t => t.id === activeTabId);
      if (idx === -1) return;
      if (!confirm('Удалить весь список «' + appData.tabs[idx].title + '»?')) return;
      const removedTitle = appData.tabs[idx].title;
      appData.tabs.splice(idx, 1);
      activeTabId = appData.tabs.length > 0 ? appData.tabs[0].id : null;
      await saveData('Delete list: ' + removedTitle);
    });
  }

  const moveLeftBtn = document.getElementById('moveTabLeftBtn');
  if (moveLeftBtn) {
    moveLeftBtn.addEventListener('click', async () => {
      const idx = appData.tabs.findIndex(t => t.id === activeTabId);
      if (idx <= 0) return;
      const temp = appData.tabs[idx - 1];
      appData.tabs[idx - 1] = appData.tabs[idx];
      appData.tabs[idx] = temp;
      await saveData('Move tab left');
    });
  }

  const moveRightBtn = document.getElementById('moveTabRightBtn');
  if (moveRightBtn) {
    moveRightBtn.addEventListener('click', async () => {
      const idx = appData.tabs.findIndex(t => t.id === activeTabId);
      if (idx === -1 || idx >= appData.tabs.length - 1) return;
      const temp = appData.tabs[idx + 1];
      appData.tabs[idx + 1] = appData.tabs[idx];
      appData.tabs[idx] = temp;
      await saveData('Move tab right');
    });
  }

  const searchInput = document.getElementById('searchInput');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      render();
    });
  }

  const globalCheck = document.getElementById('globalSearchCheck');
  if (globalCheck) {
    globalCheck.addEventListener('change', (e) => {
      globalSearch = e.target.checked;
      render();
    });
  }

  const sortSelect = document.getElementById('sortSelect');
  if (sortSelect) {
    sortSelect.addEventListener('change', (e) => {
      sortBy = e.target.value;
      render();
    });
  }

  // Возврат обложки через 2.5 секунды после ухода курсора с карточки
  const gamesGrid = document.getElementById('gamesGrid');
  if (gamesGrid) {
    gamesGrid.addEventListener('mouseleave', (e) => {
      const card = e.target.closest('.game-card');
      if (!card) return;
      const img = card.querySelector('img[data-gameplay]');
      if (!img || !img.getAttribute('data-showing-gameplay')) return;

      const key = img.getAttribute('data-gameplay-key');
      clearGameplayTimer(key);
      gameplayTimers[key] = setTimeout(() => {
        resetGameplayImage(img);
        delete gameplayTimers[key];
      }, 2500);
    }, true);

    gamesGrid.addEventListener('mouseenter', (e) => {
      const card = e.target.closest('.game-card');
      if (!card) return;
      const key = card.getAttribute('data-gameplay-key');
      if (key) clearGameplayTimer(key);
    }, true);
  }

  document.addEventListener('click', async (e) => {
    const actionBtn = e.target.closest('[data-action]');
    if (actionBtn) {
      const action = actionBtn.getAttribute('data-action');
      const tabId = actionBtn.getAttribute('data-tab');
      const idx = parseInt(actionBtn.getAttribute('data-idx'), 10);

      if (action === 'selectTab') {
        activeTabId = tabId;
        render();
        return;
      }

      if (action === 'addNav') {
        const title = prompt('Название пункта меню (например, 📚 Книги):');
        if (!title || !title.trim()) return;
        const url = prompt('Ссылка (URL):', 'https://');
        if (!url || !url.trim()) return;
        appData.navLinks.push({ title: title.trim(), url: url.trim() });
        await saveData('Add nav link: ' + title.trim());
        return;
      }

      if (action === 'editNav') {
        const item = appData.navLinks[idx];
        if (!item) return;
        const newTitle = prompt('Название пункта меню:', item.title);
        if (!newTitle || !newTitle.trim()) return;
        const newUrl = prompt('Ссылка (URL):', item.url);
        if (!newUrl || !newUrl.trim()) return;
        item.title = newTitle.trim();
        item.url = newUrl.trim();
        await saveData('Edit nav link: ' + item.title);
        return;
      }

      if (action === 'deleteNav') {
        if (!appData.navLinks[idx]) return;
        if (!confirm('Удалить пункт «' + appData.navLinks[idx].title + '» из меню?')) return;
        appData.navLinks.splice(idx, 1);
        await saveData('Delete nav link');
        return;
      }

      const found = findGame(tabId, idx);
      if (!found) return;
      const { game } = found;

      if (action === 'toggleGame') {
        game.completed = !game.completed;
        await saveData((game.completed ? 'Complete: ' : 'Uncomplete: ') + game.name);
      } else if (action === 'editName') {
        const newName = prompt('Новое название игры:', game.name);
        if (newName && newName.trim() && newName.trim() !== game.name) {
          game.name = newName.trim();
          await saveData('Rename game: ' + game.name);
        }
      } else if (action === 'editCover') {
        const newCover = prompt('Прямая ссылка на новую обложку:', game.cover);
        if (newCover && newCover.trim()) {
          game.cover = newCover.trim();
          await saveData('Update cover: ' + game.name);
        }
      } else if (action === 'editGameplay') {
        const newGp = prompt('Прямая ссылка на скриншот геймплея (оставьте пустым, чтобы убрать):', game.gameplay || '');
        if (newGp !== null) {
          game.gameplay = newGp.trim();
          await saveData('Update gameplay: ' + game.name);
        }
      } else if (action === 'editMeta') {
        const newPlat = prompt('Платформа (например, Sega, PC, PS1):', game.platform || '');
        if (newPlat === null) return;
        const newYear = prompt('Год выпуска:', game.year || '');
        if (newYear === null) return;
        game.platform = newPlat.trim();
        game.year = newYear.trim();
        await saveData('Update meta: ' + game.name);
      } else if (action === 'editComment') {
        const newComm = prompt('Заметка к игре (оставьте пустым, чтобы удалить):', game.comment || '');
        if (newComm !== null) {
          game.comment = newComm.trim();
          await saveData('Update comment: ' + game.name);
        }
      } else if (action === 'editLink') {
        const newLink = prompt('Ссылка (оставьте пустым, чтобы убрать):', game.link || '');
        if (newLink !== null) {
          game.link = newLink.trim();
          await saveData('Update link: ' + game.name);
        }
      } else if (action === 'deleteGame') {
        if (confirm('Удалить игру «' + game.name + '» из списка?')) {
          found.tab.games.splice(idx, 1);
          await saveData('Delete game: ' + game.name);
        }
      }
      return;
    }

    // Клик по обложке непройденной игры для показа геймплея
    const coverWrap = e.target.closest('.cover-wrap.has-gameplay');
    if (coverWrap) {
      const card = coverWrap.closest('.game-card');
      if (card && !card.classList.contains('completed')) {
        const img = coverWrap.querySelector('img[data-gameplay]');
        if (img) {
          const key = img.getAttribute('data-gameplay-key');
          const gpUrl = img.getAttribute('data-gameplay');
          const isShowing = img.getAttribute('data-showing-gameplay') === '1';

          clearGameplayTimer(key);
          if (isShowing) {
            resetGameplayImage(img);
          } else {
            img.src = gpUrl;
            img.setAttribute('data-showing-gameplay', '1');
          }
        }
      }
    }
  });

  loadData();
});
