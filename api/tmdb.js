// Función serverless de Vercel: hace de "intermediario" entre tu app y TMDB.
// Así tu token NUNCA viaja al navegador: vive solo en una variable de entorno del servidor.
//
// Uso desde el front:  /api/tmdb?path=movie/top_rated&language=es-MX&page=1

// Solo dejamos pasar rutas de lectura conocidas (evita que alguien use tu token para otra cosa).
const PERMITIDAS = /^(movie|tv|trending|search|discover|genre|configuration|watch)(\/[\w-]+)*$/;

module.exports = async (req, res) => {
  const { path = "", ...params } = req.query;

  if (!PERMITIDAS.test(path)) {
    return res.status(400).json({ error: "Ruta no permitida" });
  }
  if (!process.env.TMDB_TOKEN) {
    return res.status(500).json({ error: "Falta configurar TMDB_TOKEN en Vercel" });
  }

  const url = new URL(`https://api.themoviedb.org/3/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));

  try {
    const r = await fetch(url, {
      headers: {
        Authorization: `Bearer ${process.env.TMDB_TOKEN}`,
        accept: "application/json",
      },
    });
    const data = await r.json();
    // Cache en el servidor de Vercel: 1 hora fresca, hasta 1 día mientras se actualiza.
    res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
    return res.status(r.status).json(data);
  } catch (e) {
    return res.status(502).json({ error: "No se pudo contactar a TMDB" });
  }
};
