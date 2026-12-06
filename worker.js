const SGDB_API_KEY = '62c101afbfef073f50adb5171a444baa';

export default {
  async fetch(request) {
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    const { gameName } = await request.json();
    const headers = { 'Authorization': `Bearer ${SGDB_API_KEY}` };

    const searchRes = await fetch(
      `https://www.steamgriddb.com/api/v2/search/autocomplete/${encodeURIComponent(gameName)}`,
      { headers }
    );
    const searchData = await searchRes.json();

    let coverUrl = 'https://via.placeholder.com/600x900?text=No+Cover';
    let foundName = gameName;

    if (searchData.success && searchData.data.length > 0) {
      const game = searchData.data[0];
      foundName = game.name;

      const gridsRes = await fetch(
        `https://www.steamgriddb.com/api/v2/grids/game/${game.id}?dimensions=600x900&types=static`,
        { headers }
      );
      const gridsData = await gridsRes.json();

      if (gridsData.success && gridsData.data.length > 0) {
        coverUrl = gridsData.data[0].url;
      }
    }

    return new Response(JSON.stringify({ name: foundName, cover: coverUrl }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  },
};
