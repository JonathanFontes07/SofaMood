"use strict";
{
// ============================================================
// 1. CONFIGURACIÓN
// ============================================================
const API = "/api/tmdb";                        // nuestra función en Vercel
const IMG = "https://image.tmdb.org/t/p/w342";  // pósters
const LOGO = "https://image.tmdb.org/t/p/w92";  // logos de plataformas
const PAIS = "UY", IDIOMA = "es-MX";
const KEY = "sofamood-v1";                      // clave en localStorage
const MIN_VOTOS = { movie: 5000, tv: 2000 };    // para el Top 100 general
const MIN_VOTOS_PLAT = { movie: 500, tv: 200 }; // para el Top de una plataforma

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const PLAY = '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1 0l9 5-9 5z"/></svg>';

// ============================================================
// 2. API: una sola función para hablar con TMDB (vía Vercel)
//    Guarda las respuestas en memoria para no repetir pedidos.
// ============================================================
const cacheMem = new Map();
function tmdb(path, params = {}) {
  const url = `${API}?${new URLSearchParams({ path, language: IDIOMA, ...params })}`;
  if (cacheMem.has(url)) return cacheMem.get(url);
  const p = fetch(url).then(async r => {
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Error ${r.status}`);
    return r.json();
  });
  cacheMem.set(url, p);
  p.catch(() => cacheMem.delete(url)); // si falló, que se pueda reintentar
  return p;
}

// ============================================================
// 3. ESTADO GUARDADO (localStorage)
//    S["movie:278"] = { v: vista, l: ver luego, r: puntaje, e: episodios, t: temporada actual,
//                       eps: [capítulos por temporada], snap: {datos para mostrarlo sin internet} }
// ============================================================
let S = {};
try { S = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { S = {}; }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
function st(it) { // devuelve el estado del título y actualiza su "foto"
  const x = S[it.key] || (S[it.key] = {});
  x.snap = { tipo: it.tipo, id: it.id, t: it.t, o: it.o, y: it.y, g: it.g, p: it.p, ov: it.ov, va: it.va };
  return x;
}

// ============================================================
// 4. DATOS DE TMDB
// ============================================================
const GEN = {};          // id de género -> nombre
const tops = {};         // "movie" | "tv" | "movie:8" (Top de una plataforma) -> lista
const byKey = new Map(); // títulos dibujados, para encontrarlos rápido
let PLATS = [];          // plataformas disponibles en Uruguay

const norm = (x, tipo, rk) => ({
  key: `${tipo}:${x.id}`, tipo, id: x.id, rk,
  t: x.title || x.name, o: x.original_title || x.original_name,
  y: (x.release_date || x.first_air_date || "").slice(0, 4),
  g: (x.genre_ids || []).map(i => GEN[i]).filter(Boolean).slice(0, 2),
  p: x.poster_path, ov: x.overview || "", va: x.vote_average || 0,
});

async function cargarGeneros() {
  const [a, b] = await Promise.all([tmdb("genre/movie/list"), tmdb("genre/tv/list")]);
  [...a.genres, ...b.genres].forEach(g => (GEN[g.id] = g.name));
}

async function cargarPlataformas() {
  const d = await tmdb("watch/providers/movie", { watch_region: PAIS });
  PLATS = (d.results || [])
    .filter(p => p.display_priorities && p.display_priorities[PAIS] != null)
    .sort((a, b) => a.display_priorities[PAIS] - b.display_priorities[PAIS])
    .slice(0, 14);
  $("fp").innerHTML = '<option value="">Todas las apps</option>' +
    PLATS.map(p => `<option value="${p.provider_id}">${esc(p.provider_name)}</option>`).join("");
}

// Top 100: 5 páginas de 20, pedidas en paralelo
async function cargarTop(tipo, prov) {
  const k = prov ? `${tipo}:${prov}` : tipo;
  if (tops[k]) return tops[k];
  const base = { sort_by: "vote_average.desc", "vote_count.gte": (prov ? MIN_VOTOS_PLAT : MIN_VOTOS)[tipo] };
  if (prov) Object.assign(base, { with_watch_providers: prov, watch_region: PAIS, with_watch_monetization_types: "flatrate" });
  const pags = await Promise.all([1, 2, 3, 4, 5].map(page =>
    tmdb(`discover/${tipo}`, { ...base, page }).catch(() => ({ results: [] }))));
  const vistos = new Set(), lista = [];
  pags.forEach(p => (p.results || []).forEach(x => {
    if (!vistos.has(x.id) && lista.length < 100) { vistos.add(x.id); lista.push(norm(x, tipo, lista.length + 1)); }
  }));
  if (!lista.length) throw new Error("TMDB no devolvió resultados");
  return (tops[k] = lista);
}

// ============================================================
// 5. EPISODIOS (series)
//    Lo visto se guarda como texto de 0 y 1 por temporada: e[0] = "1110000"
// ============================================================
const wOf = (x, i, n) => (((x.e && x.e[i]) || "") + "0".repeat(n)).slice(0, n);
function prog(x) {
  const E = x.eps || [];
  let tot = 0, done = 0, next = null;
  E.forEach((n, i) => { const w = wOf(x, i, n); tot += n;
    for (let k = 0; k < n; k++) { if (w[k] === "1") done++; else if (!next) next = [i + 1, k + 1]; } });
  return { E, tot, done, next };
}
function sync(x) { // recalcula "vista" y "temporada actual" a partir de los episodios
  const p = prog(x);
  x.v = p.tot > 0 && p.done === p.tot;
  x.t = p.done > 0 && !x.v ? p.next[0] : 0;
  if (x.v) x.l = false;
}
async function cargarTemporadas(it) {
  const x = st(it);
  if (x.eps) return x.eps;
  const d = await tmdb(`tv/${it.id}`);
  x.eps = (d.seasons || []).filter(s => s.season_number > 0 && s.episode_count > 0)
    .sort((a, b) => a.season_number - b.season_number).map(s => s.episode_count);
  save();
  return x.eps;
}

// ============================================================
// 6. TARJETAS
// ============================================================
const OPEN = new Set(), OPE = new Set(), OPS = new Set(); // desplegables abiertos
const PROV = new Map();                                   // HTML de "dónde ver" ya cargado
let armV = null, tab = "movie";

function seasonsHTML(it, x, p) {
  return p.E.map((n, i) => {
    const w = wOf(x, i, n), d = w.split("1").length - 1, k = it.key + ":" + i, op = OPS.has(k);
    return `<details class="se" data-d="se" data-s="${i}" ${op ? "open" : ""}><summary><span>Temporada ${i + 1}</span>
      <span class="sc ${d === n ? "ok" : ""}">${d === n ? "✓ " : ""}${d}/${n}</span><span class="sb"><i style="width:${n ? d / n * 100 : 0}%"></i></span></summary>
      ${op ? `<div class="eg">${Array.from({ length: n }, (_, j) =>
        `<button class="e ${w[j] === "1" ? "on" : ""}" data-a="ep" data-s="${i}" data-k="${j}" aria-pressed="${w[j] === "1"}" aria-label="Temporada ${i + 1} episodio ${j + 1}">${j + 1}</button>`).join("")}</div>
      <div class="ea"><button class="b sm" data-a="sall" data-s="${i}">Marcar toda</button><button class="b sm" data-a="snone" data-s="${i}">Limpiar</button></div>` : ""}
    </details>`;
  }).join("");
}

function epsHTML(it, x) {
  let barra = "";
  if (x.eps) {
    const p = prog(x), pct = p.tot ? Math.round(p.done / p.tot * 100) : 0;
    const lbl = x.v ? "Completa ✓" : p.done ? `Vas por T${p.next[0]} · E${p.next[1]}` : "Sin empezar";
    barra = `<div class="pg"><div class="pgl"><b>${lbl}</b><span>${p.done}/${p.tot} cap. · ${pct}%</span></div><div class="pgb"><i style="width:${pct}%"></i></div></div>`;
  }
  const abierto = OPE.has(it.key);
  const cuerpo = !abierto ? "" : x.eps ? seasonsHTML(it, x, prog(x)) : '<p class="cargando">Cargando temporadas…</p>';
  return `${barra}<details class="sx" data-d="ep" ${abierto ? "open" : ""}><summary>Episodios</summary>${cuerpo}</details>`;
}

const primeraOracion = t => { const m = String(t).match(/^.{40,180}?[.!?](\s|$)/); return m ? m[0].trim() : String(t).slice(0, 160) + (t.length > 160 ? "…" : ""); };

function card(it) {
  byKey.set(it.key, it);
  const x = S[it.key] || {}, serie = it.tipo === "tv";
  const img = it.p ? `<img src="${IMG}${it.p}" alt="" loading="lazy">` : `<div class="ph">${esc(it.t)}</div>`;
  const lab = tab === "luego" || tab === "vistas" ? (serie ? "Serie · " : "Película · ") : "";
  const teaser = it.ov ? primeraOracion(it.ov) : "Todavía no hay sinopsis en español.";
  const btnV = armV === it.key ? "¿Desmarcar todo? Tocá otra vez"
    : x.v ? (serie ? "Completa ✓" : "Vista ✓") : (serie ? "Marcar completa" : "Marcar vista");
  return `<article class="c ${x.v ? "seen" : ""}" data-key="${it.key}">
    <div class="cv">${img}${it.rk ? `<span class="ck">#${it.rk}</span>` : ""}${x.v ? '<span class="cs"></span>' : ""}</div>
    <div><div class="t">${esc(it.t)}</div>${it.o && it.o !== it.t ? `<div class="o">${esc(it.o)}</div>` : ""}
      <div class="meta">${lab}${esc(it.y)}${it.g && it.g.length ? " · " + esc(it.g.join(", ")) : ""}${it.va ? ` · ★ ${it.va.toFixed(1)}` : ""}</div>
      <div class="links"><button class="tr" data-a="trailer">${PLAY}Ver tráiler</button><button class="b sm" data-a="donde">¿Dónde la veo?</button></div></div>
    <p class="rv">${esc(teaser)}</p>
    <div class="pv">${PROV.get(it.key) || ""}</div>
    ${it.ov && it.ov.length > teaser.length ? `<details class="sx" data-d="syn" ${OPEN.has(it.key) ? "open" : ""}><summary>Sinopsis</summary><p>${esc(it.ov)}</p></details>` : ""}
    ${serie ? epsHTML(it, x) : ""}
    <div class="act">
      <button class="b" data-a="v" aria-pressed="${!!x.v}">${btnV}</button>
      <button class="b l" data-a="l" aria-pressed="${!!x.l}">${x.l ? "En mi lista" : "Ver luego"}</button>
    </div>
    <div class="rl">${x.r ? `Tu puntaje: <b>${x.r}/10</b>` : "¿Qué te pareció? Puntuá del 1 al 10"}</div>
    <div class="rt">${Array.from({ length: 10 }, (_, j) =>
      `<button data-a="r" data-v="${j + 1}" class="${x.r && j < x.r ? "on" : ""}" aria-label="Puntuar ${j + 1}">${j + 1}</button>`).join("")}</div>
  </article>`;
}

function upd(key) { // redibuja una sola tarjeta (más rápido que redibujar todo)
  const el = document.querySelector(`.c[data-key="${key}"]`), it = byKey.get(key);
  if (el && it) el.outerHTML = card(it);
  tabs(); info();
}

// ============================================================
// 7. LISTAS, FILTROS Y PESTAÑAS
// ============================================================
const marcados = f => Object.keys(S).filter(k => S[k].snap && f(S[k]));
function pool() {
  if (tab === "movie" || tab === "tv") return tops[$("fp").value ? `${tab}:${$("fp").value}` : tab] || null;
  const f = tab === "luego" ? x => x.l : x => x.v || x.t;
  return marcados(f).map(k => ({ key: k, ...S[k].snap, rk: 0 }));
}

function tabs() {
  const T = [["movie", "Películas", tops.movie ? 100 : ""], ["tv", "Series", tops.tv ? 100 : ""],
    ["luego", "Para ver luego", marcados(x => x.l).length], ["vistas", "Vistas / viendo", marcados(x => x.v || x.t).length],
    ["cal", "Estrenos", window.ESTRENOS.length]];
  $("tabs").innerHTML = T.map(([k, l, n]) =>
    `<button data-t="${k}" aria-pressed="${tab === k}">${l}<span class="n">${n}</span></button>`).join("");
}

let ultimos = 0;
function info() {
  const P = pool() || [], r = it => (S[it.key] && S[it.key].r) || 0;
  const vistas = P.filter(i => S[i.key] && S[i.key].v).length, punt = P.filter(r);
  const prom = punt.length ? (punt.reduce((s, i) => s + r(i), 0) / punt.length).toFixed(1) : "–";
  const plat = $("fp").selectedOptions[0];
  const origen = tab === "movie" || tab === "tv"
    ? ($("fp").value ? ` · Top en ${plat.textContent}` : " · Top 100 de SofaMood") : "";
  $("info").textContent = `Mostrando ${ultimos}${origen} · vistas ${vistas} de ${P.length} · tu promedio ${prom}`;
}

async function render() {
  tabs();
  document.body.classList.toggle("iscal", tab === "cal");
  $("fp").disabled = !(tab === "movie" || tab === "tv");
  if (tab === "cal") { $("list").innerHTML = calHTML(); return; }

  let P = pool();
  if (!P) { // todavía no se cargó esta lista
    $("list").innerHTML = '<p class="empty">Cargando desde TMDB…</p>'; $("info").textContent = "";
    const t = tab, prov = $("fp").value;
    try { await cargarTop(t, prov); }
    catch (e) { $("list").innerHTML = `<p class="empty">No pude cargar los datos: ${esc(e.message)}</p>`; return; }
    if (t === tab && prov === $("fp").value) render();
    return;
  }

  const q = $("q").value.trim().toLowerCase(), fs = $("fs").value, so = $("so").value;
  let L = P.filter(it => {
    const x = S[it.key] || {};
    if (q && !`${it.t} ${it.o} ${(it.g || []).join(" ")} ${it.y}`.toLowerCase().includes(q)) return false;
    if (fs === "pend" && (x.v || x.t)) return false;
    if (fs === "prog" && !(x.t && !x.v)) return false;
    if (fs === "seen" && !x.v) return false;
    if (fs === "rated" && !x.r) return false;
    return true;
  });
  const r = it => (S[it.key] && S[it.key].r) || 0;
  if (so === "my") L = [...L].sort((a, b) => r(b) - r(a) || a.rk - b.rk);
  if (so === "yr") L = [...L].sort((a, b) => (b.y || 0) - (a.y || 0));
  if (so === "az") L = [...L].sort((a, b) => a.t.localeCompare(b.t, "es"));
  ultimos = L.length; info();

  const vacio = { luego: "Tu lista está vacía. Tocá “Ver luego” en cualquier título.",
    vistas: "Todavía no marcaste nada como visto o en progreso." };
  $("list").innerHTML = L.length ? L.map(card).join("") : `<p class="empty">${vacio[tab] || "No hay resultados con esos filtros."}</p>`;
}

// ============================================================
// 8. ESTRENOS (datos curados en js/estrenos.js)
// ============================================================
const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const dOf = s => { const [a, b, c] = s.split("-").map(Number); return new Date(a, b - 1, c); };
const chip = d => `<div class="cd"><b>${d.getDate()}</b>${MES[d.getMonth()]} ${String(d.getFullYear()).slice(2)}</div>`;
const ytBuscar = t => "https://www.youtube.com/results?search_query=" + encodeURIComponent(t.replace(" · ", " ") + " tráiler español");
function calHTML() {
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const prox = window.ESTRENOS.map(([f, ft, t, ty, dn, no]) => {
    let c, cd, past = false;
    if (f) { const d = dOf(f), n = Math.round((d - hoy) / 864e5); past = n <= 0; c = chip(d);
      cd = n > 1 ? `Faltan ${n} días` : n === 1 ? "¡Es mañana!" : n === 0 ? "¡Se estrena hoy!" : "Ya se estrenó"; }
    else { c = `<div class="cd tbd">${esc(ft)}</div>`; cd = ft === "Sin fecha" ? "Sin fecha anunciada" : "Fecha por confirmar"; }
    return `<article class="ci ${past ? "past" : ""}">${c}<div class="cti">${esc(t)}</div>
      <div class="cmt">${esc(ty)} · ${esc(dn)}${f ? " · " + esc(ft) : ""}</div><p class="cno">${esc(no)}</p><div class="ccd">${cd}</div>
      <div class="cac"><a class="tr" href="${ytBuscar(t)}" target="_blank" rel="noopener">${PLAY}Tráiler</a></div></article>`;
  }).join("");
  const ya = window.LLEGARON.map(([f, t, dn]) =>
    `<article class="ci past">${chip(dOf(f))}<div class="cti">${esc(t)}</div><div class="cmt">Ya disponible · ${esc(dn)}</div></article>`).join("");
  return `<div class="chd"><h2>Próximos estrenos</h2><p>Datos al 3 de diciembre de 2026. Las fechas pueden cambiar; "estimado" y "sin fecha" es lo que informó la prensa.</p></div>
    ${prox}<div class="chd"><h2>Llegaron en 2026</h2><p>Temporadas nuevas que ya podés ver.</p></div>${ya}`;
}

// ============================================================
// 9. ACCIONES QUE NECESITAN INTERNET
// ============================================================
async function donde(it) {
  PROV.set(it.key, '<p class="cargando">Buscando…</p>'); upd(it.key);
  try {
    const d = await tmdb(`${it.tipo}/${it.id}/watch/providers`);
    const uy = d.results && d.results[PAIS];
    const grupo = (l, nom) => l && l.length ? `<h4>${nom}</h4><div class="logos">${l.map(p =>
      `<span class="logo"><img src="${LOGO}${p.logo_path}" alt="">${esc(p.provider_name)}</span>`).join("")}</div>` : "";
    const html = uy ? grupo(uy.flatrate, "Incluida en la suscripción") + grupo(uy.rent, "Alquiler") + grupo(uy.buy, "Compra") : "";
    PROV.set(it.key, (html || "<p>No está en plataformas de Uruguay por ahora.</p>") + '<p class="fuente">Datos de JustWatch</p>');
  } catch (e) { PROV.set(it.key, `<p>No pude consultar: ${esc(e.message)}</p>`); }
  upd(it.key);
}

async function trailer(it) {
  // abrimos la pestaña YA (dentro del clic) para que el navegador no la bloquee
  const w = window.open("about:blank", "_blank");
  let url = ytBuscar(`${it.t} ${it.y}`);
  try {
    const pick = d => (d.results || []).filter(v => v.site === "YouTube")
      .sort((a, b) => (b.type === "Trailer") - (a.type === "Trailer") || (b.official === true) - (a.official === true))[0];
    const v = pick(await tmdb(`${it.tipo}/${it.id}/videos`)) || pick(await tmdb(`${it.tipo}/${it.id}/videos`, { language: "en-US" }));
    if (v) url = `https://www.youtube.com/watch?v=${v.key}`;
  } catch (e) { /* si falla, queda la búsqueda en YouTube */ }
  if (w) w.location.href = url; else location.href = url;
}

// ============================================================
// 10. EVENTOS
// ============================================================
$("tabs").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  tab = b.dataset.t; try { location.hash = tab; } catch (_) {}
  render(); window.scrollTo(0, 0);
});
["q", "fs", "so"].forEach(i => $(i).addEventListener("input", render));
$("fp").addEventListener("change", render);

$("list").addEventListener("toggle", async e => {
  const d = e.target, c = d.closest && d.closest(".c"); if (!c || !d.dataset.d) return;
  const key = c.dataset.key, it = byKey.get(key);
  if (d.dataset.d === "syn") { d.open ? OPEN.add(key) : OPEN.delete(key); return; }
  if (d.dataset.d === "se") {
    const k = key + ":" + d.dataset.s; if (OPS.has(k) === d.open) return;
    d.open ? OPS.add(k) : OPS.delete(k); upd(key); return;
  }
  if (d.dataset.d === "ep") {
    if (OPE.has(key) === d.open) return;
    if (!d.open) { OPE.delete(key); upd(key); return; }
    OPE.add(key); upd(key);
    try { await cargarTemporadas(it); } catch (err) { OPE.delete(key); upd(key); alertar(c, "No pude cargar las temporadas."); return; }
    const p = prog(S[key]); OPS.add(key + ":" + ((p.next ? p.next[0] : 1) - 1)); upd(key);
  }
}, true);

function alertar(c, txt) { const pv = c.querySelector(".pv"); if (pv) pv.innerHTML = `<p>${esc(txt)}</p>`; }

$("list").addEventListener("click", async e => {
  const b = e.target.closest("button[data-a]"); if (!b) return;
  const key = b.closest(".c").dataset.key, it = byKey.get(key), a = b.dataset.a;
  if (a === "trailer") return trailer(it);
  if (a === "donde") return donde(it);
  const x = st(it);

  if (a === "ep" || a === "sall" || a === "snone") {
    const s = +b.dataset.s, n = x.eps[s]; x.e = x.e || {};
    if (a === "ep") { const w = [...wOf(x, s, n)]; w[+b.dataset.k] = w[+b.dataset.k] === "1" ? "0" : "1"; x.e[s] = w.join(""); }
    else x.e[s] = a === "sall" ? "1".repeat(n) : "";
    sync(x); save(); upd(key); return;
  }
  if (a === "v" && it.tipo === "tv") {
    if (!x.v) {
      try { await cargarTemporadas(it); } catch (err) { alertar(b.closest(".c"), "No pude cargar las temporadas."); return; }
      x.e = {}; x.eps.forEach((n, i) => (x.e[i] = "1".repeat(n))); sync(x); save(); upd(key); return;
    }
    if (armV !== key) { armV = key; upd(key); setTimeout(() => { if (armV === key) { armV = null; upd(key); } }, 3500); return; }
    armV = null; x.e = {}; sync(x); save(); upd(key); return;
  }
  if (a === "v") { x.v = !x.v; if (x.v) x.l = false; }
  if (a === "l") x.l = !x.l;
  if (a === "r") { const v = +b.dataset.v; x.r = x.r === v ? 0 : v; }
  save(); upd(key);
});

// Respaldo
const msg = t => { $("msg").textContent = t; };
$("cp").addEventListener("click", async () => {
  const d = JSON.stringify(S); $("ta").value = d;
  try { await navigator.clipboard.writeText(d); msg("Respaldo copiado."); }
  catch (e) { msg("No pude copiar solo: seleccioná el texto de abajo y copialo."); }
});
$("im").addEventListener("click", () => {
  try { const d = JSON.parse($("ta").value); if (typeof d !== "object" || !d) throw 0; S = d; save(); render(); msg("Datos restaurados."); }
  catch (e) { msg("Ese texto no es un respaldo válido."); }
});
let arm = false;
$("rs").addEventListener("click", () => {
  if (!arm) { arm = true; $("rs").textContent = "Tocá de nuevo para confirmar";
    setTimeout(() => { arm = false; $("rs").textContent = "Borrar todo"; }, 4000); return; }
  S = {}; save(); arm = false; $("rs").textContent = "Borrar todo"; render(); msg("Se borró todo.");
});

// Pestaña desde la URL (#tv, #luego, #cal…)
const TABS = ["movie", "tv", "luego", "vistas", "cal"];
const leerHash = () => { const h = location.hash.slice(1); if (TABS.includes(h)) tab = h; };
window.addEventListener("hashchange", () => { leerHash(); render(); });

// ============================================================
// 11. ARRANQUE
// ============================================================
(async () => {
  leerHash(); tabs();
  $("list").innerHTML = '<p class="empty">Cargando desde TMDB…</p>';
  await Promise.all([cargarGeneros().catch(() => {}), cargarPlataformas().catch(() => {})]);
  render();
})();
}
