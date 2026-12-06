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

const isAdmin = () => Boolean(ghToken);

// Безопасное разбиение текста на строки без регулярных выражений
function splitLines(text) {
  return text.split('\n').map(line => line.replace('\r', '').trim()).filter(Boolean);
}

// Загрузка данных из GitHub
async function loadData() {
  try {
    const url = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error('Ошибка загрузки данных: ' + res.status);
    const json = await res.json();

    fileSha = json.sha;
    const content = decodeURIComponent(escape(atob(json.content)));
    const parsed = JSON.parse(content);
    appData = {
      tabs: Array.isArray(parsed.tabs) ? parsed.tabs : [],
      navLinks: Array.isArray(parsed.navLinks) ? parsed.navLinks : []
    };

    if (appData.tabs.length > 0 && !appData.tabs.some(t => t.id === activeTabId)) {
      activeTabId = appData.tabs[0].id;
    }
    render();
  } catch (err) {
    console.error(err);
  }
}

// Сохранение данных в GitHub
async function saveData(statusMsg = 'Сохранение...') {
  const statusEl = document.getElementById('statusText');
  if (statusEl) statusEl.textContent = statusMsg;

  try {
    const jsonStr = JSON.stringify(appData, null, 2);
    const contentBase64 = btoa(unescape(encodeURIComponent(jsonStr)));
    const url = 'https://api.github.com/repos/' + CONFIG.GITHUB_USER + '/' + CONFIG.GITHUB_REPO + '/contents/' + CONFIG.FILE_PATH;

    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        'Authorization': 'Bearer ' + ghToken,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        message: 'Update game tracker',
        content: contentBase64,
        sha: fileSha
      })
    });

    if (res.ok) {
      const result = await res.json();
      fileSha = result.content.sha;
      if (statusEl) {
        statusEl.textContent = 'Сохранено!';
        setTimeout(() => { statusEl.textContent = ''; }, 2500);
      }
    } else {
      const errData = await res.json().catch(() => ({}));
      alert('Ошибка сохранения (' + res.status + '): ' + (errData.message || 'Проверь права GitHub токена'));
      if (statusEl) statusEl.textContent = '';
    }
  } catch (err) {
    alert('Ошибка сети при сохранении: ' + err.message);
    if (statusEl) statusEl.textContent = '';
  }
}

// Отрисовка верхнего меню ссылок
function renderNav() {
  const navEl = document.getElementById('topNav');
  if (!navEl) return;
  navEl.innerHTML = '';

  // Текущий трекер
  const currentItem = document.createElement('div');
  currentItem.className = 'nav-item active';
  currentItem.innerHTML = '<span class="nav-link">🎮 Игры</span>';
  navEl.appendChild(currentItem);

  // Пользовательские ссылки
  (appData.navLinks || []).forEach((link, idx) => {
    const item = document.createElement('div');
    item.className = 'nav-item';

    const a = document.createElement('a');
    a.className = 'nav-link';
    a.href = link.url;
    a.textContent = link.title;
    item.appendChild(a);

    if (isAdmin()) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'nav-del';
      delBtn.title = 'Удалить ссылку из меню';
      delBtn.textContent = '✕';
      delBtn.onclick = async () => {
        if (!confirm('Удалить пункт "' + link.title + '" из меню?')) return;
        appData.navLinks.splice(idx, 1);
        renderNav();
        await saveData('Меню обновлено');
      };
      item.appendChild(delBtn);
    }

    navEl.appendChild(item);
  });

  if (isAdmin()) {
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'nav-add-btn';
    addBtn.textContent = '+ Добавить ссылку';
    addBtn.onclick = async () => {
      const title = prompt('Название пункта меню (например: 📚 Книги или 🎬 Фильмы):');
      if (!title || !title.trim()) return;
      const url = prompt('Ссылка на трекер (например: https://mardesign888.github.io/MyBooksList/):');
      if (!url || !url.trim()) return;

      appData.navLinks.push({ title: title.trim(), url: url.trim() });
      renderNav();
      await saveData('Ссылка добавлена в меню');
    };
    navEl.appendChild(addBtn);
  }
}

// Отрисовка всего интерфейса
function render() {
  renderNav();

  document.getElementById('adminPanel').classList.toggle('visible', isAdmin());
  document.getElementById('loginBtn').textContent = isAdmin() ? 'Выйти' : 'Вход для автора';

  // Подсчет общего прогресса
  let totalGames = 0;
  let totalCompleted = 0;
  appData.tabs.forEach(t => {
    totalGames += t.games.length;
    totalCompleted += t.games.filter(g => g.completed).length;
  });
  const percent = totalGames > 0 ? Math.round((totalCompleted / totalGames) * 100) : 0;
  document.getElementById('globalStatsText').textContent = 'Общий прогресс: ' + totalCompleted + ' из ' + totalGames + ' игр';
  document.getElementById('globalProgressBar').style.width = percent + '%';
  document.getElementById('globalPercentText').textContent = percent + '%';

  // Вкладки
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
      document.getElementById('globalSearchCheck').checked = false;
      render();
    };
    tabsEl.appendChild(btn);
  });

  const toolbar = document.getElementById('toolbar');
  const gridEl = document.getElementById('gamesGrid');
  gridEl.innerHTML = '';

  if (appData.tabs.length === 0) {
    toolbar.style.display = 'none';
    return;
  }

  toolbar.style.display = 'flex';
  const isGlobalSearch = document.getElementById('globalSearchCheck').checked;
  document.getElementById('tabAdminActions').style.display = (isAdmin() && !isGlobalSearch) ? 'flex' : 'none';

  const searchQuery = document.getElementById('searchInput').value.trim().toLowerCase();
  const filter = document.getElementById('filterSelect').value;
  const sortMode = document.getElementById('sortSelect').value;

  // Собираем игры для отображения
  let items = [];
  if (isGlobalSearch) {
    appData.tabs.forEach(tab => {
      tab.games.forEach((game, idx) => {
        items.push({ game, tabId: tab.id, tabTitle: tab.title, gameIndex: idx });
      });
    });
  } else {
    const currentTab = appData.tabs.find(t => t.id === activeTabId);
    if (!currentTab) return;
    currentTab.games.forEach((game, idx) => {
      items.push({ game, tabId: currentTab.id, tabTitle: currentTab.title, gameIndex: idx });
    });
  }

  // Фильтрация
  items = items.filter(({ game }) => {
    if (filter === 'todo' && game.completed) return false;
    if (filter === 'done' && !game.completed) return false;
    if (searchQuery) {
      const hay = [game.name, game.comment || '', game.platform || '', String(game.year || '')].join(' ').toLowerCase();
      if (!hay.includes(searchQuery)) return false;
    }
    return true;
  });

  // Сортировка
  if (sortMode === 'name_asc') {
    items.sort((a, b) => a.game.name.localeCompare(b.game.name, 'ru'));
  } else if (sortMode === 'name_desc') {
    items.sort((a, b) => b.game.name.localeCompare(a.game.name, 'ru'));
  } else if (sortMode === 'year_desc') {
    items.sort((a, b) => (parseInt(b.game.year) || 0) - (parseInt(a.game.year) || 0));
  } else if (sortMode === 'year_asc') {
    items.sort((a, b) => (parseInt(a.game.year) || 9999) - (parseInt(b.game.year) || 9999));
  }

  // Отрисовка карточек
  items.forEach(({ game, tabId, tabTitle, gameIndex }) => {
    const card = document.createElement('div');
    card.className = 'card' + (game.completed ? ' completed' : '');

    // Контейнер обложки
    const coverWrap = document.createElement('div');
    const canToggleGameplay = !game.completed && Boolean(game.gameplay);
    coverWrap.className = 'cover-wrap' + (canToggleGameplay ? ' has-gameplay' : '');

    const img = document.createElement('img');
    img.src = game.cover;
    img.alt = game.name;
    img.loading = 'lazy';
    coverWrap.appendChild(img);

    // Переключение на геймплей по клику и возврат обложки при уходе курсора за пределы карточки
    if (canToggleGameplay) {
      let showingGameplay = false;
      coverWrap.title = 'Нажми, чтобы посмотреть скриншот геймплея';
      coverWrap.onclick = () => {
        showingGameplay = !showingGameplay;
        img.src = showingGameplay ? game.gameplay : game.cover;
      };
      card.addEventListener('mouseleave', () => {
        if (showingGameplay) {
          showingGameplay = false;
          img.src = game.cover;
        }
      });
    }

    if (game.completed) {
      const doneBadge = document.createElement('div');
      doneBadge.className = 'completed-badge';
      doneBadge.textContent = '✓ ПРОЙДЕНО';
      coverWrap.appendChild(doneBadge);
    }

    if (isGlobalSearch) {
      const tBadge = document.createElement('div');
      tBadge.className = 'tab-badge';
      tBadge.textContent = tabTitle;
      coverWrap.appendChild(tBadge);
    }

    if (game.comment) {
      const commentOverlay = document.createElement('div');
      commentOverlay.className = 'comment-overlay has-text';
      commentOverlay.textContent = game.comment;
      coverWrap.appendChild(commentOverlay);
    }

    card.appendChild(coverWrap);

    // Тело карточки
    const body = document.createElement('div');
    body.className = 'card-body';

    const topPart = document.createElement('div');
    const titleEl = document.createElement('div');
    titleEl.className = 'game-title';
    titleEl.textContent = game.name;
    topPart.appendChild(titleEl);

    if (game.platform || game.year) {
      const metaRow = document.createElement('div');
      metaRow.className = 'meta-row';
      metaRow.style.marginTop = '5px';
      if (game.platform) {
        const pTag = document.createElement('span');
        pTag.className = 'meta-tag';
        pTag.textContent = game.platform;
        metaRow.appendChild(pTag);
      }
      if (game.year) {
        const yTag = document.createElement('span');
        yTag.className = 'meta-tag';
        yTag.textContent = game.year;
        metaRow.appendChild(yTag);
      }
      topPart.appendChild(metaRow);
    }

    if (game.comment) {
      const noteEl = document.createElement('div');
      noteEl.className = 'note-indicator';
      noteEl.style.marginTop = '5px';
      noteEl.textContent = '💬 Заметка';
      topPart.appendChild(noteEl);
    }

    if (game.link) {
      const linkEl = document.createElement('a');
      linkEl.className = 'game-link';
      linkEl.style.marginTop = '4px';
      linkEl.href = game.link;
      linkEl.target = '_blank';
      linkEl.rel = 'noopener noreferrer';
      linkEl.textContent = '🔗 ' + game.link;
      topPart.appendChild(linkEl);
    }

    body.appendChild(topPart);

    // Кнопки автора на карточке
    if (isAdmin()) {
      const actions = document.createElement('div');
      actions.className = 'card-actions';

      const makeBtn = (icon, title, extraClass, handler) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'icon-btn' + (extraClass ? ' ' + extraClass : '');
        b.title = title;
        b.textContent = icon;
        b.onclick = (e) => {
          e.stopPropagation();
          handler();
        };
        return b;
      };

      actions.appendChild(makeBtn('✓', 'Отметить пройденной', 'check-btn', async () => {
        const t = appData.tabs.find(x => x.id === tabId);
        t.games[gameIndex].completed = !t.games[gameIndex].completed;
        render();
        await saveData('Статус обновлен');
      }));

      actions.appendChild(makeBtn('✏️', 'Изменить название игры', '', async () => {
        const t = appData.tabs.find(x => x.id === tabId);
        const newName = prompt('Новое название игры:', t.games[gameIndex].name);
        if (newName && newName.trim()) {
          t.games[gameIndex].name = newName.trim();
          render();
          await saveData('Название обновлено');
        }
      }));

      actions.appendChild(makeBtn('🖼️', 'Заменить обложку', '', async () => {
        const t = appData.tabs.find(x => x.id === tabId);
        const newCover = prompt('Прямая ссылка на обложку:', t.games[gameIndex].cover);
        if (newCover && newCover.trim()) {
          t.games[gameIndex].cover = newCover.trim();
          render();
          await saveData('Обложка обновлена');
        }
      }));

      actions.appendChild(makeBtn('🎮', 'Добавить/изменить скриншот геймплея', '', async () => {
        const t = appData.tabs.find(x => x.id === tabId);
        const newGp = prompt('Прямая ссылка на скриншот геймплея (оставь пустым, чтобы удалить):', t.games[gameIndex].gameplay || '');
        if (newGp !== null) {
          t.games[gameIndex].gameplay = newGp.trim();
          render();
          await saveData('Скриншот геймплея обновлен');
        }
      }));

      actions.appendChild(makeBtn('💬', 'Добавить/изменить заметку', '', async () => {
        const t = appData.tabs.find(x => x.id === tabId);
        const newComment = prompt('Текст заметки (появляется при наведении):', t.games[gameIndex].comment || '');
        if (newComment !== null) {
          t.games[gameIndex].comment = newComment.trim();
          render();
          await saveData('Заметка обновлена');
        }
      }));

      actions.appendChild(makeBtn('🔗', 'Добавить/изменить ссылку', '', async () => {
        const t = appData.tabs.find(x => x.id === tabId);
        const newLink = prompt('Ссылка (на прохождение, русификатор и т.д.):', t.games[gameIndex].link || '');
        if (newLink !== null) {
          t.games[gameIndex].link = newLink.trim();
          render();
          await saveData('Ссылка обновлена');
        }
      }));

      actions.appendChild(makeBtn('📅', 'Платформа и год выпуска', '', async () => {
        const t = appData.tabs.find(x => x.id === tabId);
        const cur = t.games[gameIndex];
        const newPlat = prompt('Платформа (например: PC, Sega, PS2):', cur.platform || '');
        if (newPlat === null) return;
        const newYear = prompt('Год выпуска:', cur.year || '');
        if (newYear === null) return;
        cur.platform = newPlat.trim();
        cur.year = newYear.trim();
        render();
        await saveData('Данные обновлены');
      }));

      actions.appendChild(makeBtn('🗑️', 'Удалить игру из списка', 'del-btn', async () => {
        const t = appData.tabs.find(x => x.id === tabId);
        if (!confirm('Удалить игру "' + t.games[gameIndex].name + '"?')) return;
        t.games.splice(gameIndex, 1);
        render();
        await saveData('Игра удалена');
      }));

      body.appendChild(actions);
    }

    card.appendChild(body);
    gridEl.appendChild(card);
  });
}

// Запрос данных игры через Cloudflare Worker
async function fetchGameMeta(gameName, defaultPlatform) {
  try {
    const res = await fetch(CONFIG.SGDB_PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameName })
    });
    const data = await res.json();
    return {
      name: gameName,
      cover: data.cover || 'https://placehold.co/600x900/1e1e1e/aaaaaa?text=No+Cover',
      gameplay: '',
      completed: false,
      comment: '',
      link: '',
      platform: defaultPlatform || '',
      year: data.year || ''
    };
  } catch (e) {
    return {
      name: gameName,
      cover: 'https://placehold.co/600x900/1e1e1e/ff5555?text=Error',
      gameplay: '',
      completed: false,
      comment: '',
      link: '',
      platform: defaultPlatform || '',
      year: ''
    };
  }
}

// Загрузка нового списка из TXT
document.getElementById('uploadBtn').onclick = async () => {
  const title = document.getElementById('tabTitle').value.trim();
  const fileInput = document.getElementById('txtFile');
  const statusEl = document.getElementById('statusText');

  if (!title || !fileInput.files[0]) {
    alert('Укажи название списка и выбери .txt файл');
    return;
  }

  const text = await fileInput.files[0].text();
  const lines = splitLines(text);
  if (lines.length === 0) {
    alert('Файл пустой');
    return;
  }

  const games = [];
  for (let i = 0; i < lines.length; i++) {
    statusEl.textContent = 'Поиск обложек: ' + (i + 1) + ' из ' + lines.length + ' (' + lines[i] + ')...';
    const gameObj = await fetchGameMeta(lines[i], title);
    games.push(gameObj);
  }

  const newTabId = 'tab_' + Date.now();
  appData.tabs.push({ id: newTabId, title, games });
  activeTabId = newTabId;

  render();
  await saveData('Новый список сохранен!');
  document.getElementById('tabTitle').value = '';
  fileInput.value = '';
};

// Добавление одиночной игры в текущий список
document.getElementById('addSingleGameBtn').onclick = async () => {
  const nameInput = document.getElementById('singleGameName');
  const platInput = document.getElementById('singleGamePlatform');
  const gameName = nameInput.value.trim();

  if (!gameName) {
    alert('Введи название игры');
    return;
  }

  let currentTab = appData.tabs.find(t => t.id === activeTabId);
  if (!currentTab) {
    const newId = 'tab_' + Date.now();
    currentTab = { id: newId, title: 'Мой список', games: [] };
    appData.tabs.push(currentTab);
    activeTabId = newId;
  }

  const statusEl = document.getElementById('statusText');
  statusEl.textContent = 'Ищем обложку для "' + gameName + '"...';

  const platform = platInput.value.trim() || currentTab.title;
  const gameObj = await fetchGameMeta(gameName, platform);
  currentTab.games.push(gameObj);

  nameInput.value = '';
  platInput.value = '';
  render();
  await saveData('Игра добавлена!');
};

// Управление текущим списком (переименование, удаление, сдвиг)
document.getElementById('renameTabBtn').onclick = async () => {
  const currentTab = appData.tabs.find(t => t.id === activeTabId);
  if (!currentTab) return;
  const newTitle = prompt('Новое название списка:', currentTab.title);
  if (newTitle && newTitle.trim()) {
    currentTab.title = newTitle.trim();
    render();
    await saveData('Список переименован');
  }
};

document.getElementById('deleteTabBtn').onclick = async () => {
  const currentTab = appData.tabs.find(t => t.id === activeTabId);
  if (!currentTab) return;
  if (!confirm('Точно удалить список "' + currentTab.title + '" целиком?')) return;
  appData.tabs = appData.tabs.filter(t => t.id !== activeTabId);
  activeTabId = appData.tabs[0] ? appData.tabs[0].id : null;
  render();
  await saveData('Список удален');
};

document.getElementById('moveTabLeftBtn').onclick = async () => {
  const idx = appData.tabs.findIndex(t => t.id === activeTabId);
  if (idx > 0) {
    const temp = appData.tabs[idx - 1];
    appData.tabs[idx - 1] = appData.tabs[idx];
    appData.tabs[idx] = temp;
    render();
    await saveData('Порядок вкладок сохранен');
  }
};

document.getElementById('moveTabRightBtn').onclick = async () => {
  const idx = appData.tabs.findIndex(t => t.id === activeTabId);
  if (idx >= 0 && idx < appData.tabs.length - 1) {
    const temp = appData.tabs[idx + 1];
    appData.tabs[idx + 1] = appData.tabs[idx];
    appData.tabs[idx] = temp;
    render();
    await saveData('Порядок вкладок сохранен');
  }
};

// События поиска, фильтрации и сортировки
document.getElementById('searchInput').oninput = render;
document.getElementById('globalSearchCheck').onchange = render;
document.getElementById('filterSelect').onchange = render;
document.getElementById('sortSelect').onchange = render;

// Скачивание бэкапа JSON
document.getElementById('backupBtn').onclick = () => {
  const blob = new Blob([JSON.stringify(appData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = 'games-backup-' + dateStr + '.json';
  a.click();
  URL.revokeObjectURL(url);
};

// Вход / Выход по GitHub токену
document.getElementById('loginBtn').onclick = () => {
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
