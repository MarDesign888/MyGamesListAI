export default {
  async fetch(request, env) {
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };

    const jsonResponse = (payload, status = 200) =>
      new Response(JSON.stringify(payload), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method Not Allowed' }, 405);
    }

    let parsedBody = {};
    try {
      const rawBody = await request.text();
      if (!rawBody || !rawBody.trim()) {
        return jsonResponse({ error: 'Empty request body' }, 400);
      }
      parsedBody = JSON.parse(rawBody);
    } catch (e) {
      return jsonResponse({ error: 'Invalid JSON in request' }, 400);
    }

    // Режим проксирования картинки для обхода CORS и блокировок
    if (parsedBody.imageUrl) {
      try {
        const imgUrl = String(parsedBody.imageUrl).trim();
        if (!imgUrl.startsWith('http://') && !imgUrl.startsWith('https://')) {
          return jsonResponse({ error: 'Invalid imageUrl' }, 400);
        }
        const imgRes = await fetch(imgUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) GameTracker/1.0',
            'Accept': 'image/*,*/*;q=0.8',
            'Referer': new URL(imgUrl).origin + '/',
          },
        });
        if (!imgRes.ok) {
          return jsonResponse({ error: 'Image fetch HTTP ' + imgRes.status }, 502);
        }
        const contentType = imgRes.headers.get('Content-Type') || 'application/octet-stream';
        return new Response(imgRes.body, {
          status: 200,
          headers: {
            ...corsHeaders,
            'Content-Type': contentType,
            'Cache-Control': 'public, max-age=86400',
          },
        });
      } catch (err) {
        return jsonResponse({ error: 'Image proxy error: ' + err.message }, 502);
      }
    }

    const gameName = (parsedBody.gameName || '').trim();
    if (!gameName) {
      return jsonResponse({ error: 'gameName is required' }, 400);
    }

    const makePlaceholder = (text) =>
      ['https://placehold.co', '600x900', '1e1e1e', 'ff5555'].join('/') + '?text=' + encodeURIComponent(text);

    try {
      const apiKey = (env.SGDB_API_KEY || '').trim();
      if (!apiKey) {
        return jsonResponse({
          name: gameName,
          cover: makePlaceholder('Empty Key'),
          year: '',
          platforms: '',
        });
      }

      const headers = {
        'Authorization': 'Bearer ' + apiKey,
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) GameTracker/1.0',
      };

      const cleanName = gameName.replace(/\s*\(.*?\)\s*/g, '').trim() || gameName;
      const base = ['https://steamgriddb.com', 'api', 'v2'].join('/');
      const searchUrl = [base, 'search', 'autocomplete', encodeURIComponent(cleanName)].join('/');

      const searchRes = await fetch(searchUrl, { headers });
      const searchText = await searchRes.text();

      let searchData;
      try {
        searchData = JSON.parse(searchText);
      } catch (e) {
        return jsonResponse({
          name: gameName,
          cover: makePlaceholder('Search HTTP ' + searchRes.status),
          year: '',
          platforms: '',
        });
      }

      if (!searchData.success || !Array.isArray(searchData.data) || searchData.data.length === 0) {
        return jsonResponse({
          name: gameName,
          cover: makePlaceholder('Not Found'),
          year: '',
          platforms: '',
        });
      }

      const game = searchData.data[0];
      let year = '';
      if (game.release_date) {
        const d = new Date(game.release_date * 1000);
        if (!isNaN(d.getFullYear())) {
          year = String(d.getFullYear());
        }
      }

      let platforms = '';
      if (Array.isArray(game.types) && game.types.length > 0) {
        platforms = game.types.map(t => t.toUpperCase()).join(', ');
      }

      const gridsUrl = [base, 'grids', 'game', game.id].join('/') + '?dimensions=600x900';
      const gridsRes = await fetch(gridsUrl, { headers });
      const gridsText = await gridsRes.text();

      let gridsData;
      try {
        gridsData = JSON.parse(gridsText);
      } catch (e) {
        return jsonResponse({
          name: gameName,
          cover: makePlaceholder('Grid HTTP ' + gridsRes.status),
          year: year,
          platforms: platforms,
        });
      }

      let coverUrl = makePlaceholder('No Grid');
      if (gridsData.success && Array.isArray(gridsData.data) && gridsData.data.length > 0) {
        coverUrl = gridsData.data[0].url;
      }

      return jsonResponse({
        name: gameName,
        cover: coverUrl,
        year: year,
        platforms: platforms,
      });

    } catch (err) {
      return jsonResponse({
        name: gameName,
        cover: makePlaceholder('Worker Error'),
        year: '',
        platforms: '',
      });
    }
  },
};
