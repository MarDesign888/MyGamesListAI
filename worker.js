export default {
  async fetch(request, env) {
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    try {
      const apiKey = (env.SGDB_API_KEY || '').trim();
      if (!apiKey) {
        return new Response(JSON.stringify({
          name: 'Ошибка: пустой SGDB_API_KEY в Cloudflare',
          cover: 'https://placehold.co/600x900/1e1e1e/ff5555?text=Empty+Key',
          year: '',
          platforms: ''
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const { gameName } = await request.json();
      const headers = {
        'Authorization': 'Bearer ' + apiKey,
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) GameTracker/1.0'
      };

      const cleanName = gameName.replace(/\s*\(.*?\)\s*/g, '').trim();
      const base = 'https://www.steamgriddb.com/api/v2';
      const searchUrl = [base, 'search', 'autocomplete', encodeURIComponent(cleanName)].join('/');

      const searchRes = await fetch(searchUrl, { headers });
      const searchText = await searchRes.text();

      let searchData;
      try {
        searchData = JSON.parse(searchText);
      } catch (e) {
        return new Response(JSON.stringify({
          name: gameName,
          cover: 'https://placehold.co/600x900/1e1e1e/ff5555?text=HTTP+' + searchRes.status,
          year: '',
          platforms: ''
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      if (!searchData.success || !searchData.data || searchData.data.length === 0) {
        return new Response(JSON.stringify({
          name: gameName,
          cover: 'https://placehold.co/600x900/1e1e1e/aaaaaa?text=Not+Found',
          year: '',
          platforms: ''
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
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
      const gridsData = await gridsRes.json();

      let coverUrl = 'https://placehold.co/600x900/1e1e1e/aaaaaa?text=No+Grid';
      if (gridsData.success && gridsData.data && gridsData.data.length > 0) {
        coverUrl = gridsData.data[0].url;
      }

      return new Response(JSON.stringify({
        name: gameName,
        cover: coverUrl,
        year: year,
        platforms: platforms
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    } catch (err) {
      return new Response(JSON.stringify({
        name: 'Ошибка: ' + err.message,
        cover: 'https://placehold.co/600x900/1e1e1e/ff5555?text=Worker+Error',
        year: '',
        platforms: ''
      }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
  },
};
