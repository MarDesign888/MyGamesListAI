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
      const { gameName } = await request.json();
      const headers = {
        'Authorization': 'Bearer ' + apiKey,
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) GameTracker/1.0'
      };

      const cleanName = gameName.replace(/\s*\(.*?\)\s*/g, '').trim();
      const base = 'https://steamgriddb.com';
      const searchUrl = [base, 'search', 'autocomplete', encodeURIComponent(cleanName)].join('/');

      const searchRes = await fetch(searchUrl, { headers });
      const searchData = await searchRes.json();

      if (!searchData.success || !searchData.data || searchData.data.length === 0) {
        return new Response(JSON.stringify({
          name: gameName,
          cover: 'https://placehold.co'
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const game = searchData.data[0];
      const gridsUrl = [base, 'grids', 'game', game.id].join('/') + '?dimensions=600x900';

      const gridsRes = await fetch(gridsUrl, { headers });
      const gridsData = await gridsRes.json();

      let coverUrl = 'https://placehold.co';
      if (gridsData.success && gridsData.data && gridsData.data.length > 0) {
        coverUrl = gridsData.data[0].url;
      }

      return new Response(JSON.stringify({ name: gameName, cover: coverUrl }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    } catch (err) {
      return new Response(JSON.stringify({
        name: 'Ошибка: ' + err.message,
        cover: 'https://placehold.co'
      }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
  },
};
