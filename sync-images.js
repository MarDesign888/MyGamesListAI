/* Модуль скачивания, ресайза (600x900 / 1920x620) и конвертации медиа в WebP с сохранением в репозиторий GitHub */

function slugifyMediaName(str) {
  const map = {
    'а':'a','б':'b','в':'v','г':'g','д':'d','е':'e','ё':'yo','ж':'zh',
    'з':'z','и':'i','й':'y','к':'k','л':'l','м':'m','н':'n','о':'o',
    'п':'p','р':'r','с':'s','т':'t','у':'u','ф':'f','х':'kh','ц':'ts',
    'ч':'ch','ш':'sh','щ':'shch','ъ':'','ы':'y','ь':'','э':'e','ю':'yu','я':'ya'
  };
  const lower = String(str || 'item').toLowerCase();
  let translit = '';
  for (let i = 0; i < lower.length; i++) {
    const ch = lower[i];
    translit += map[ch] !== undefined ? map[ch] : ch;
  }
  const clean = translit
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean || 'media';
}

function shortMediaHash(str) {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0').slice(0, 6);
}

function isRemoteConvertibleUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('img/')) return false;
  if (trimmed.includes('placehold.co')) return false;
  if (!/^https?:\/\//i.test(trimmed)) return false;

  const pathPart = trimmed.split('?')[0].toLowerCase();
  if (pathPart.endsWith('.webm') || pathPart.endsWith('.mp4')) {
    return false;
  }
  return true;
}

async function fetchImageBlobUrlViaProxy(imageUrl) {
  const candidates = [
    // 1. Основной: через наш Cloudflare Worker
    async () => {
      const res = await fetch(CONFIG.SGDB_PROXY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageUrl: imageUrl })
      });
      if (!res.ok) throw new Error('Worker HTTP ' + res.status);
      const ct = res.headers.get('Content-Type') || '';
      if (ct.includes('application/json')) {
        const errData = await res.json();
        throw new Error(errData.error || 'Worker JSON error');
      }
      return await res.blob();
    },
    // 2. Запасной 1: CodeTabs Proxy (бесплатный, без ключа)
    async () => {
      const proxyUrl = 'https://api.codetabs.com/v1/proxy/?quest=' + encodeURIComponent(imageUrl);
      const res = await fetch(proxyUrl);
      if (!res.ok) throw new Error('CodeTabs HTTP ' + res.status);
      return await res.blob();
    },
    // 3. Запасной 2: AllOrigins Raw (бесплатный, без ключа)
    async () => {
      const proxyUrl = 'https://api.allorigins.win/raw?url=' + encodeURIComponent(imageUrl);
      const res = await fetch(proxyUrl);
      if (!res.ok) throw new Error('AllOrigins HTTP ' + res.status);
      return await res.blob();
    }
  ];

  let lastErr = new Error('Не удалось скачать изображение');
  for (let i = 0; i < candidates.length; i++) {
    try {
      const blob = await candidates[i]();
      if (blob && blob.size > 0 && !blob.type.includes('text/html')) {
        return URL.createObjectURL(blob);
      }
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

function convertObjectUrlToWebpBase64(objectUrl, targetWidth, targetHeight, quality = 0.85) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext('2d');

        const srcRatio = img.width / img.height;
        const dstRatio = targetWidth / targetHeight;
        let sx = 0, sy = 0, sw = img.width, sh = img.height;

        if (srcRatio > dstRatio) {
          sw = img.height * dstRatio;
          sx = (img.width - sw) / 2;
        } else if (srcRatio < dstRatio) {
          sh = img.width / dstRatio;
          sy = (img.height - sh) / 2;
        }

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetWidth, targetHeight);

        const webpDataUrl = canvas.toDataURL('image/webp', quality);
        URL.revokeObjectURL(objectUrl);

        const commaIdx = webpDataUrl.indexOf(',');
        if (commaIdx === -1) {
          return reject(new Error('Ошибка кодирования WebP'));
        }
        resolve(webpDataUrl.slice(commaIdx + 1));
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Не удалось декодировать изображение'));
    };
    img.src = objectUrl;
  });
}

async function uploadMediaFileToGitHub(repoPath, base64Content, commitMessage) {
  const token = getToken();
  if (!token) throw new Error('Нет GitHub токена');

  const apiHost = 'https://' + 'api.github.com';
  const apiUrl = [apiHost, 'repos', CONFIG.GITHUB_USER, CONFIG.GITHUB_REPO, 'contents', repoPath].join('/');

  let existingSha = null;
  const checkRes = await fetch(apiUrl + '?t=' + Date.now(), {
    headers: { 'Authorization': 'Bearer ' + token }
  });
  if (checkRes.ok) {
    const existingData = await checkRes.json();
    existingSha = existingData.sha || null;
  }

  const body = {
    message: commitMessage,
    content: base64Content
  };
  if (existingSha) {
    body.sha = existingSha;
  }

  const putRes = await fetch(apiUrl, {
    method: 'PUT',
    headers: {
      'Authorization': 'Bearer ' + token,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });

  if (!putRes.ok) {
    throw new Error('GitHub PUT HTTP ' + putRes.status);
  }
}

async function syncCurrentTabImages() {
  if (!isAdmin()) {
    alert('Войдите в режим автора, чтобы загружать картинки в репозиторий.');
    return;
  }

  const currentTab = appData.tabs.find(t => t.id === currentTabId);
  if (!currentTab) {
    alert('Сначала выберите список!');
    return;
  }

  const tasks = [];

  if (isRemoteConvertibleUrl(currentTab.heroBg)) {
    tasks.push({
      type: 'hero',
      label: 'Фон списка «' + currentTab.name + '»',
      sourceUrl: currentTab.heroBg.trim(),
      width: 1920,
      height: 620,
      targetPath: 'img/hero/' + slugifyMediaName(currentTab.name) + '-' + shortMediaHash(currentTab.id + currentTab.heroBg) + '.webp',
      apply: (newPath) => { currentTab.heroBg = newPath; }
    });
  }

  if (isRemoteConvertibleUrl(appData.heroBg)) {
    tasks.push({
      type: 'hero',
      label: 'Общий Hero-фон сайта',
      sourceUrl: appData.heroBg.trim(),
      width: 1920,
      height: 620,
      targetPath: 'img/hero/global-hero-' + shortMediaHash(appData.heroBg) + '.webp',
      apply: (newPath) => { appData.heroBg = newPath; }
    });
  }

  currentTab.games.forEach((game, idx) => {
    const baseSlug = slugifyMediaName(game.name || ('game-' + idx));

    if (isRemoteConvertibleUrl(game.cover)) {
      const hash = shortMediaHash(currentTab.id + '_cover_' + game.name + '_' + game.cover);
      tasks.push({
        type: 'cover',
        label: game.name + ' (обложка)',
        sourceUrl: game.cover.trim(),
        width: 600,
        height: 900,
        targetPath: 'img/cover/' + baseSlug + '-' + hash + '.webp',
        apply: (newPath) => { game.cover = newPath; }
      });
    }

    if (isRemoteConvertibleUrl(game.gameplay)) {
      const hash = shortMediaHash(currentTab.id + '_gp_' + game.name + '_' + game.gameplay);
      tasks.push({
        type: 'gameplay',
        label: game.name + ' (геймплей)',
        sourceUrl: game.gameplay.trim(),
        width: 600,
        height: 900,
        targetPath: 'img/gameplay/' + baseSlug + '-' + hash + '.webp',
        apply: (newPath) => { game.gameplay = newPath; }
      });
    }
  });

  if (tasks.length === 0) {
    alert('В списке «' + currentTab.name + '» все доступные картинки уже сохранены локально на сервере (или это видео .webm/.mp4 / заглушки).');
    return;
  }

  const ok = confirm(
    'Найдено внешних картинок в списке «' + currentTab.name + '»: ' + tasks.length + ' шт.\n\n' +
    'Они будут скачаны, сжаты в формат .webp (600×900 для карточек, 1920×620 для фона) и загружены в папки img/cover, img/gameplay, img/hero вашего репозитория.\n\n' +
    'Продолжить?'
  );
  if (!ok) return;

  const btn = document.getElementById('syncTabImagesBtn');
  if (btn) btn.disabled = true;

  let successCount = 0;
  let errorCount = 0;

  try {
    for (let i = 0; i < tasks.length; i++) {
      const task = tasks[i];
      setStatus('☁️ Медиа (' + (i + 1) + '/' + tasks.length + '): ' + task.label + '...');

      try {
        const blobUrl = await fetchImageBlobUrlViaProxy(task.sourceUrl);
        const webpBase64 = await convertObjectUrlToWebpBase64(blobUrl, task.width, task.height, 0.85);
        await uploadMediaFileToGitHub(task.targetPath, webpBase64, 'Upload ' + task.targetPath);
        task.apply(task.targetPath);
        successCount++;
      } catch (err) {
        console.warn('Не удалось перенести картинку [' + task.label + ']:', err.message);
        errorCount++;
      }

      if (i < tasks.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 350));
      }
    }

    if (successCount > 0) {
      setStatus('Сохранение обновлённых путей в games.json...');
      await saveData('Sync local WebP media for "' + currentTab.name + '" (' + successCount + ' files)');
      render();
    } else {
      setStatus('');
    }

    alert(
      'Синхронизация медиа завершена!\n' +
      '✓ Успешно перенесено в WebP: ' + successCount + '\n' +
      (errorCount > 0 ? '✕ Не удалось скачать: ' + errorCount + ' (подробности в консоли F12)' : '')
    );
  } finally {
    if (btn) btn.disabled = false;
  }
}
