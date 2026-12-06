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

const isAdmin = () => Boolean(ghToken);

// 1. Загрузка данных из репозитория
async function loadData() {
  const url = `https://api.github.com/repos/${CONFIG.GITHUB_USER}/${CONFIG.GITHUB_REPO}/contents/${CONFIG.FILE_PATH}`;
  const res = await fetch(url, { cache: 'no-store' });
  const json = await res.json();

  fileSha = json.sha;
  const content = decodeURIComponent(escape(atob(json.content)));
  appData = JSON.parse(content);

  if (appData.tabs.length > 0 && !activeTabId) {
    activeTabId = appData.tabs[0].id;
  }
  render();
}

// 2. Сохранение в GitHub
async function saveData(statusMsg = 'Сохранение...') {
  const statusEl = document.getElementById('statusText');
  statusEl.textContent = statusMsg;

  const contentBase64 = btoa(unescape(encodeURIComponent(JSON.stringify(appData, null, 2))));
  const url = `https://api.github.com/repos/${CONFIG.GITHUB_USER}/${CONFIG.GITHUB_REPO}/contents/${CONFIG.FILE_PATH}`;

  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      'Authorization': `Bearer ${ghToken}`,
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
    statusEl.textContent = 'Сохранено!';
    setTimeout(() => statusEl.textContent = '', 3000);
  } else {
    alert('Ошибка сохранения! Проверь права GitHub токена (Contents: Read and write).');
  }
}

// 3. Отрисовка интерфейса
function render() {
  document.getElementById('adminPanel').classList.toggle('visible', isAdmin());
  document.getElementById('loginBtn').textContent = isAdmin() ? 'Выйти' : 'Вход для автора';

  const tabsEl = document.getElementById('tabs');
  tabsEl.innerHTML = '';

  appData.tabs.forEach(tab => {
    const btn = document.createElement('button');
    btn.className = `tab ${tab.id === activeTabId ? 'active' : ''}`;
    const doneCount = tab.games.filter(g => g.completed).length;
    btn.textContent = `${tab.title} (${doneCount}/${tab.games.length})`;
    btn.onclick = () => { activeTabId = tab.id; render(); };
    tabsEl.appendChild(btn);
  });

  const currentTab = appData.tabs.find(t => t.id === activeTabId);
  const toolbar = document.getElementById('toolbar');
  const gridEl = document.getElementById('gamesGrid');
  gridEl.innerHTML = '';

  if (!currentTab) {
    toolbar.style.display = 'none';
    return;
  }

  toolbar.style.display = 'flex';
  document.getElementById('deleteTabBtn').style.display = isAdmin() ? 'inline-block' : 'none';

  const filter = document.getElementById('filterSelect').value;

  currentTab.games.forEach((game, index) => {
    if (filter === 'todo' && game.completed) return;
    if (filter === 'done' && !game.completed) return;

    const card = document.createElement('div');
    card.className = `card ${game.completed ? 'completed' : ''}`;
    card.innerHTML = `
      <img src="${game.cover}" alt="${game.name}" loading="lazy">
      <div class="card-info">
        <span>${game.name}</span>
        ${isAdmin() ? `
          <div class="actions">
            <button class="icon-btn" title="Заменить обложку" onclick="editCover(${index})">🖼️</button>
            <button class="icon-btn check-btn" title="Пройдено" onclick="toggleGame(${index})">✓</button>
          </div>
        ` : ''}
      </div>
    `;
    gridEl.appendChild(card);
  });
}

// 4. Действия админа
window.toggleGame = async (gameIndex) => {
  const currentTab = appData.tabs.find(t => t.id === activeTabId);
  currentTab.games[gameIndex].completed = !currentTab.games[gameIndex].completed;
  render();
  await saveData('Обновляем статус...');
};

window.editCover = async (gameIndex) => {
  const currentTab = appData.tabs.find(t => t.id === activeTabId);
  const newUrl = prompt('Вставь прямую ссылку на новую обложку:', currentTab.games[gameIndex].cover);
  if (newUrl && newUrl.trim()) {
    currentTab.games[gameIndex].cover = newUrl.trim();
    render();
    await saveData('Обновляем обложку...');
  }
};

document.getElementById('deleteTabBtn').onclick = async () => {
  if (!confirm('Точно удалить этот список целиком?')) return;
  appData.tabs = appData.tabs.filter(t => t.id !== activeTabId);
  activeTabId = appData.tabs[0]?.id || null;
  render();
  await saveData('Список удален...');
};

document.getElementById('filterSelect').onchange = render;

// 5. Импорт из .txt файла через SteamGridDB
document.getElementById('uploadBtn').onclick = async () => {
  const title = document.getElementById('tabTitle').value.trim();
  const fileInput = document.getElementById('txtFile');
  const statusEl = document.getElementById('statusText');

  if (!title || !fileInput.files[0]) {
    return alert('Укажи название списка и выбери .txt файл');
  }

  const text = await fileInput.files[0].text();
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const games = [];

  for (let i = 0; i < lines.length; i++) {
    statusEl.textContent = `Поиск обложек: ${i + 1} из ${lines.length} (${lines[i]})...`;
    try {
      const res = await fetch(CONFIG.SGDB_PROXY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameName: lines[i] })
      });
      const gameData = await res.json();
      games.push({ name: gameData.name, cover: gameData.cover, completed: false });
    } catch {
      games.push({ name: lines[i], cover: 'https://via.placeholder.com/600x900?text=No+Cover', completed: false });
    }
  }

  const newTabId = 'tab_' + Date.now();
  appData.tabs.push({ id: newTabId, title, games });
  activeTabId = newTabId;

  render();
  await saveData('Сохраняем список в GitHub...');
  document.getElementById('tabTitle').value = '';
  fileInput.value = '';
};

// 6. Вход/Выход по GitHub Token
document.getElementById('loginBtn').onclick = () => {
  if (isAdmin()) {
    localStorage.removeItem('gh_tracker_token');
    ghToken = '';
    render();
  } else {
    const token = prompt('Введи GitHub Fine-grained Token (с правом Contents: Read and write):');
    if (token) {
      localStorage.setItem('gh_tracker_token', token.trim());
      ghToken = token.trim();
      render();
    }
  }
};

loadData();
