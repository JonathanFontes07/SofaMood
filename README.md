# SofaMood

**Encontrá qué mirar, según tu momento.**

App uruguaya para decidir qué ver según el tiempo que tenés y tu ánimo, con las plataformas disponibles en Uruguay. Incluye biblioteca, seguimiento de lo visto y el Top 100 como sección destacada.

## Datos

Versión conectada a TMDB. El ranking, los pósters y las sinopsis vienen en vivo, y las plataformas de Uruguay salen de JustWatch.

## Estructura

```
sofamood/
├── index.html        ← la página (solo el marcado)
├── css/styles.css    ← estilos
├── js/app.js         ← lógica de la app
├── js/estrenos.js    ← calendario de estrenos (datos curados)
├── api/tmdb.js       ← función serverless: guarda el token y habla con TMDB
├── package.json
└── .gitignore
```

## Funciones

- Top 100 de películas y de series (TMDB, mínimo de votos) y Top por plataforma de Uruguay
- Filtros por título, género o año, por estado y por orden
- Marcar vista, "ver luego" y puntaje del 1 al 10 (guardado en el navegador)
- Sinopsis completa, tráiler oficial de YouTube y "¿Dónde la veo?" (JustWatch)
- Seguimiento de series episodio por episodio, con temporadas reales de TMDB
- Pestaña de próximos estrenos
- Respaldo: copiar y restaurar tus datos

## Cómo funciona

```
Navegador ──► /api/tmdb?path=movie/top_rated ──► Vercel (agrega el token) ──► api.themoviedb.org
```

El token nunca llega al navegador: vive en una variable de entorno de Vercel.

## Puesta en marcha

1. **Token de TMDB:** creá una cuenta en themoviedb.org, entrá a Configuración → API, pedí una clave de desarrollador y copiá el **API Read Access Token** (el largo, que empieza con `eyJ`).
2. **GitHub:** creá un repositorio nuevo, por ejemplo `sofamood`, y subí estos archivos:
   ```bash
   git init
   git add .
   git commit -m "SofaMood: primera versión con TMDB"
   git branch -M main
   git remote add origin https://github.com/TU_USUARIO/sofamood.git
   git push -u origin main
   ```
3. **Vercel:** entrá a vercel.com con tu cuenta de GitHub → *Add New Project* → importá el repo.
   Antes de tocar *Deploy*, en **Environment Variables** agregá:
   - Name: `TMDB_TOKEN`
   - Value: tu token
4. Tocá **Deploy** y abrí la URL que te da Vercel.

## Probar en tu compu (opcional)

```bash
npm i -g vercel
vercel link
vercel env pull .env.local
vercel dev
```

Después abrí http://localhost:3000

## Errores comunes

- **"Falta configurar TMDB_TOKEN"**: falta la variable de entorno. Agregala en Vercel → Settings → Environment Variables y volvé a desplegar.
- **Error 401**: el token está mal copiado, o pegaste la "API Key" corta en lugar del token largo.

## Atribución (obligatoria)

Este proyecto usa la API de TMDB, pero no está avalado ni certificado por TMDB. Los datos de "dónde ver" los provee JustWatch.

## Hoja de ruta

- [x] Top 100 en vivo desde TMDB, con plataformas de Uruguay
- [x] Vistas, puntajes, "ver luego", episodios, sinopsis, tráiler y estrenos
- [ ] Biblioteca general con buscador
- [ ] Botón "Sorprendeme" (elección al azar)
- [ ] Filtro por tiempo disponible (20 min, 1 h, 2 h…)
- [ ] Filtro por mood
- [ ] PWA instalable y funcionamiento sin conexión
