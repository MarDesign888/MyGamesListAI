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
          name: 'Ошибка: пустой ключ SGDB_API_KEY в Cloudflare',
          cover: 'https://placehold.co/600x900/1e1e1e/ff5555?text=Empty+Key'
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const { gameName } = await request.json();
      const headers = {
        'Authorization': 'Bearer ' + apiKey,
        'Accept': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) GameTracker/1.0'
      };

      const cleanName = gameName.replace(/\s*\(.*?\)\s*/g, '').trim();
      const base = 'https://www.steamgriddb.com/api/v2';
      const searchUrl = [base, 'search', 'autocomplete', encodeURIComponent(cleanName)].join('/');

      const searchRes = await fetch(searchUrl, { headers });
      const searchText = await searchRes.text();

      if (!searchRes.ok || searchText.trim().startsWith('<')) {
        return new Response(JSON.stringify({
          name: gameName + ' (HTTP ' + searchRes.status + ')',
          cover: 'https://placehold.co/600x900/1e1e1e/ff5555?text=HTTP+' + searchRes.status
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const searchData = JSON.parse(searchText);

      if (!searchData.success || !searchData.data || searchData.data.length === 0) {
        return new Response(JSON.stringify({
          name: gameName,
          cover: 'https://placehold.co/600x900/1e1e1e/aaaaaa?text=Not+Found'
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const game = searchData.data[0];
      const gridsUrl = [base, 'grids', 'game', game.id].join('/') + '?dimensions=600x900';

      const gridsRes = await fetch(gridsUrl, { headers });
      const gridsText = await gridsRes.text();

      if (!gridsRes.ok || gridsText.trim().startsWith('<')) {
        return new Response(JSON.stringify({
          name: gameName + ' (Grid HTTP ' + gridsRes.status + ')',
          cover: 'https://placehold.co/600x900/1e1e1e/ff5555?text=Grid+HTTP+' + gridsRes.status
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const gridsData = JSON.parse(gridsText);

      let coverUrl = 'https://placehold.co/600x900/1e1e1e/aaaaaa?text=No+Grid';
      if (gridsData.success && gridsData.data && gridsData.data.length > 0) {
        coverUrl = gridsData.data[0].url;
      }

      return new Response(JSON.stringify({ name: gameName, cover: coverUrl }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    } catch (err) {
      return new Response(JSON.stringify({
        name: 'Ошибка: ' + err.message,
        cover: 'https://placehold.co/600x900/1e1e1e/ff5555?text=Worker+Error'
      }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
  },
};
