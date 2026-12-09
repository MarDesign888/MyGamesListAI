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

    let gameName = '';
    try {
      const rawBody = await request.text();
      if (!rawBody || !rawBody.trim()) {
        return jsonResponse({ error: 'Empty request body' }, 400);
      }
      const parsedBody = JSON.parse(rawBody);
      gameName = (parsedBody.gameName || '').trim();
    } catch (e) {
      return jsonResponse({ error: 'Invalid JSON in request' }, 400);
    }

    if (!gameName) {
      return jsonResponse({ error: 'gameName is required' }, 400);
    }

    try {
      const apiKey = (env.SGDB_API_KEY || '').trim();
      if (!apiKey) {
        return jsonResponse({
          name: gameName,
          cover: 'https://placehold.co',
          year: '',
          platforms: '',
        });
      }

      const headers = {
        'Authorization': 'Bearer ' + apiKey,
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) GameTracker/1.0',
      };

      const cleanName = gameName.replace(/\s*\(.*?\)\s*/g, '').trim() || gameName;
      const base = 'https://steamgriddb.com';
      const searchUrl = [base, 'search', 'autocomplete', encodeURIComponent(cleanName)].join('/');

      const searchRes = await fetch(searchUrl, { headers });
      const searchText = await searchRes.text();

      let searchData;
      try {
        searchData = JSON.parse(searchText);
      } catch (e) {
        return jsonResponse({
          name: gameName,
          cover: 'https://placehold.co+' + searchRes.status,
          year: '',
          platforms: '',
        });
      }

      if (!searchData.success || !Array.isArray(searchData.data) || searchData.data.length === 0) {
        return jsonResponse({
          name: gameName,
          cover: 'https://placehold.co',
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
          cover: 'https://placehold.co+' + gridsRes.status,
          year: year,
          platforms: platforms,
        });
      }

      let coverUrl = 'https://placehold.co';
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
        cover: 'https://placehold.co',
        year: '',
        platforms: '',
      });
    }
  },
};
