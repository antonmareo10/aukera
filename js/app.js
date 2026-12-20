import { TEXTOS } from './i18n.js';

// ---------------------------------------------------------------------------
// Configuración
// ---------------------------------------------------------------------------
const UDALMAP = 'https://api.euskadi.eus/udalmap/indicators';
const RADIO = 10000; // metros: lo que aquí se llama «cerca»
const EJEMPLOS = ['48054', '01059', '20069', '20055'];
const ENLACES = {
  udalmap: { eu: 'https://opendata.euskadi.eus/api-udalmap/', es: 'https://opendata.euskadi.eus/api-udalmap/' },
  promos: {
    eu: 'https://opendata.euskadi.eus/catalogo/-/etxebidek-alokatzeko-eta-erosteko-jartzen-dituen-babestutako-etxebizitzen-sustapenak/',
    es: 'https://opendata.euskadi.eus/catalogo/-/promociones-de-etxebide-para-compra-y-alquiler-de-vivienda-protegida/',
  },
  ovv: {
    eu: 'https://observatoriovivienda.euskadi.eus/informe-de-demanda-de-vivienda-en-euskadi-por-municipio-datos-de-2026/webovv00-content/eu/',
    es: 'https://observatoriovivienda.euskadi.eus/informe-de-demanda-de-vivienda-en-euskadi-por-municipio-datos-de-2026/webovv00-content/es/',
  },
  nora: { eu: 'https://opendata.euskadi.eus/api-nora/', es: 'https://opendata.euskadi.eus/api-nora/' },
};

// ---------------------------------------------------------------------------
// Estado, idioma y formato
// ---------------------------------------------------------------------------
const estado = { lang: 'eu', datos: null, porId: new Map(), muni: null, vivo: 'espera' };
const $ = (s, el = document) => el.querySelector(s);
const t = (k, v = {}) => (TEXTOS[estado.lang][k] ?? TEXTOS.es[k] ?? k).replace(/\{(\w+)\}/g, (_, x) => v[x] ?? '');
const fmt = (n, d = 0) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: d, minimumFractionDigits: d, useGrouping: 'always' }).format(n);
// Hasta dos decimales, sin ceros de relleno: 0 · 0,9 · 5,53
const dec = (n) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2, useGrouping: 'always' }).format(n);
const norm = (s) => (s || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const HILAK = ['urtarrila', 'otsaila', 'martxoa', 'apirila', 'maiatza', 'ekaina', 'uztaila', 'abuztua', 'iraila', 'urria', 'azaroa', 'abendua'];
// true si el número, leído en euskera, acaba en consonante (bat, bost, hamar, ehun): pide «e» de apoyo (2025eko, 21ean).
function kontsonantez(n) {
  const h = n % 100, u = n % 10, d = Math.floor(h / 10);
  if (h === 0) return n % 1000 !== 0;
  if (u === 1) return d % 2 === 0;
  if (u === 5) return true;
  if (u === 0) return d % 2 === 1;
  return false;
}
// Año para frases en euskera que siguen con «ko»: 2024 → «2024», 2025 → «2025e».
const urteKo = (y) => (estado.lang === 'eu' && kontsonantez(+y) ? `${y}e` : `${y}`);
// Fecha ISO (aaaa-mm-dd). En euskera, `forma` elige el caso: 'abs' (… 1a), 'ine' (… 1ean) o 'ko' (… 1eko).
function fecha(s, forma = 'abs') {
  if (!s) return '';
  const [y, m, g] = s.split('-').map(Number);
  if (estado.lang !== 'eu') return new Date(Date.UTC(y, m - 1, g)).toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
  const k = kontsonantez(g), hamaika = g === 11 || g === 31;
  const fin = { abs: hamaika ? '' : 'a', ine: hamaika ? 'n' : k ? 'ean' : 'an', ko: k ? 'eko' : 'ko' }[forma];
  return `${y}${kontsonantez(y) ? 'eko' : 'ko'} ${HILAK[m - 1]}ren ${g}${fin}`;
}
// Fecha corta para etiquetas de gráfico: «Urriak 1» · «1 de octubre».
function fechaCorta(s) {
  const [y, m, g] = s.split('-').map(Number);
  if (estado.lang === 'eu') return `${HILAK[m - 1].replace(/a$/, 'ak').replace(/^./, (c) => c.toUpperCase())} ${g}`;
  return new Date(Date.UTC(y, m - 1, g)).toLocaleDateString('es-ES', { month: 'long', day: 'numeric', timeZone: 'UTC' });
}

function idiomaInicial() {
  const p = new URLSearchParams(location.search).get('lang');
  if (p === 'eu' || p === 'es') return p;
  try { const g = localStorage.getItem('lang'); if (g === 'eu' || g === 'es') return g; } catch {}
  const nav = (navigator.languages || [navigator.language || 'eu']).map((x) => x.toLowerCase());
  const eu = nav.findIndex((x) => x.startsWith('eu'));
  const es = nav.findIndex((x) => x.startsWith('es'));
  if (eu !== -1 && (es === -1 || eu < es)) return 'eu';
  return es !== -1 ? 'es' : 'eu';
}

function aplicarIdioma(lang) {
  estado.lang = lang;
  document.documentElement.lang = lang;
  try { localStorage.setItem('lang', lang); } catch {}
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  document.querySelectorAll('.lang__btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
  document.title = t('doc_title');
  if (!estado.datos) return;
  pintarEuskadi();
  pintarFuentes();
  if (estado.muni) pintarMuni(estado.muni);
}

// ---------------------------------------------------------------------------
// Búsqueda de municipio
// ---------------------------------------------------------------------------
// Otros nombres de uso común (euskera o castellano) que no figuran en el nombre oficial.
const ALIAS_MUNI = {
  bilbo: 'Bilbao', gasteiz: 'Vitoria-Gasteiz', vitoria: 'Vitoria-Gasteiz', donostia: 'Donostia / San Sebastián', 'san sebastian': 'Donostia / San Sebastián',
  renteria: 'Errenteria', fuenterrabia: 'Hondarribia', pasajes: 'Pasaia', guernica: 'Gernika-Lumo', zarauz: 'Zarautz', guecho: 'Getxo',
  baracaldo: 'Barakaldo', santurce: 'Santurtzi', lejona: 'Leioa', sopelana: 'Sopela', mondragon: 'Arrasate/Mondragón', arrasate: 'Arrasate/Mondragón',
  llodio: 'Laudio/Llodio', laudio: 'Laudio/Llodio', salvatierra: 'Salvatierra/Agurain', agurain: 'Salvatierra/Agurain',
};
function buscarMuni(txt) {
  const n = norm(txt);
  if (!n) return null;
  const munis = estado.datos.munis;
  const partes = (m) => norm(m.n).split(/[\/-]/).map((s) => s.trim());
  const alias = ALIAS_MUNI[n] && norm(ALIAS_MUNI[n]);
  return munis.find((m) => norm(m.n) === n)
    || (alias && munis.find((m) => norm(m.n) === alias))
    || munis.find((m) => partes(m).includes(n))
    || null;
}
const terrDe = (m) => m.id.slice(0, 2);
const ultimo = (serie) => { const y = Object.keys(serie || {}).sort().pop(); return y ? { y, v: serie[y] } : null; };

// ---------------------------------------------------------------------------
// Gráficos accesibles (sin estilos en línea: la CSP no los permite)
// ---------------------------------------------------------------------------
function anchos(raiz = document) {
  raiz.querySelectorAll('[data-w]').forEach((b) => { b.style.width = `${Math.max(0.6, +b.dataset.w)}%`; });
  raiz.querySelectorAll('[data-h]').forEach((b) => { b.style.height = `${Math.max(1.5, +b.dataset.h)}%`; });
}

// Barras horizontales: filas = [{ l, v (número o null), txt, cls }]
function barras(filas, ancha = false) {
  const maxv = Math.max(...filas.map((f) => f.v || 0), 0) || 1;
  return `<ul class="hb__list${ancha ? ' hb__list--wide' : ''}">${filas.map((f) => `<li class="hb__row">
      <span class="hb__l">${esc(f.l)}</span>
      <span class="hb__track">${f.v == null ? '' : `<span class="hb__bar ${f.cls || ''}" data-w="${(100 * f.v / maxv).toFixed(1)}"></span>`}</span>
      <span class="hb__v">${esc(f.txt)}</span></li>`).join('')}</ul>`;
}

function tablaDetalles(cab, filas) {
  return `<details class="tbl-more"><summary>${esc(t('table_show'))}</summary><div class="table-wrap"><table class="tbl">
    <thead><tr>${cab.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>
    <tbody>${filas.map((f) => `<tr>${f.map((v, i) => (i === 0 ? `<th scope="row">${esc(v)}</th>` : `<td>${esc(v)}</td>`)).join('')}</tr>`).join('')}</tbody>
  </table></div></details>`;
}

// Columnas por año. `series` = [{ nombre, datos: {año: valor} }]; la primera se dibuja y todas van a la tabla.
function columnas(titulo, series, cls = '') {
  const s = series[0].datos || {};
  const anios = Object.keys(s).sort();
  if (!anios.length) return `<figure class="chart card"><figcaption>${esc(titulo)}</figcaption><p class="muted">${esc(t('no_data'))}</p></figure>`;
  const maxv = Math.max(...anios.map((y) => s[y])) || 1;
  const ymax = anios.find((y) => s[y] === Math.max(...anios.map((a) => s[a])));
  const yl = anios[anios.length - 1];
  const cols = anios.map((y) => `<li class="cols__c${s[y] === 0 ? ' is-zero' : ''}${y === yl ? ' is-last' : ''}" title="${y}: ${dec(s[y])}">
      <span class="cols__bar ${cls}" data-h="${(100 * s[y] / maxv).toFixed(1)}" aria-hidden="true"></span>
      <span class="cols__y" aria-hidden="true">${y.slice(2)}</span><span class="sr-only">${y}: ${dec(s[y])}</span></li>`).join('');
  const filas = anios.map((y) => [y, ...series.map((x) => (x.datos?.[y] == null ? '—' : dec(x.datos[y])))]);
  return `<figure class="chart card"><figcaption>${esc(titulo)}</figcaption>
    <div class="cols"><span class="cols__max" aria-hidden="true">${dec(maxv)}</span><ul class="cols__list">${cols}</ul></div>
    <p class="chart__cap">${esc(t('chart_cap', { max: dec(s[ymax]), ymax, last: dec(s[yl]), ylast: yl }))}</p>
    ${tablaDetalles([t('col_year'), ...series.map((x) => x.nombre)], filas)}</figure>`;
}

// ---------------------------------------------------------------------------
// Ficha del municipio
// ---------------------------------------------------------------------------
function comparacion(m, clave) {
  const d = estado.datos, c = terrDe(m);
  const y = ultimo(m[clave])?.y;
  const filas = [[t('this_muni'), m[clave]?.[y], 'hb__bar--m'], [t(`terr_${c}`), d.territorios[c][clave]?.[y], 'hb__bar--t'], [t('terr_00'), d.territorios['00'][clave]?.[y], 'hb__bar--e']];
  return barras(filas.map(([l, v, cls]) => ({ l, v: v ?? null, cls, txt: v == null ? '—' : dec(v) })));
}

function bloqueUdalmap(m) {
  const d = estado.datos, c = terrDe(m), terr = t(`terr_${c}`);
  const adj = ultimo(m.adj), sol = ultimo(m.sol), dem = m.dem;
  const frases = [];
  if (adj) {
    frases.push(adj.v === 0 ? t('sum_zero', { y: urteKo(adj.y) }) : t('sum_some', { v: dec(adj.v), y: urteKo(adj.y) }));
    if (adj.v === 0) {
      const y2 = Object.keys(m.adj).sort().reverse().find((y) => m.adj[y] > 0);
      frases.push(y2 ? t('sum_last', { y: urteKo(y2), v: dec(m.adj[y2]) }) : t('sum_never'));
    }
    frases.push(t('sum_terr', { terr, vt: dec(d.territorios[c].adj[adj.y]), ve: dec(d.territorios['00'].adj[adj.y]) }));
  }
  const fd = d.demanda.fechas[d.demanda.fechas.length - 1];
  const tarjetaDem = dem?.total != null
    ? `<p class="stat__n">${fmt(dem.total)}</p><p class="stat__s">${esc(t('stat_dem_sub', { d: fecha(fd) }))}</p>
       <p class="stat__x">${esc(t('stat_dem_split', { a: dem.empAlquiler != null && dem.noAlquiler != null ? fmt(dem.empAlquiler + dem.noAlquiler) : '—', c: dem.empCompra != null && dem.noCompra != null ? fmt(dem.empCompra + dem.noCompra) : '—' }))}</p>`
    : `<p class="stat__n stat__n--txt">${esc(t('stat_dem_none'))}</p><p class="stat__s">${esc(t('stat_dem_none_sub'))}</p>`;
  const vivo = { espera: ['live_wait', ''], ok: ['live_ok', 'is-ok'], fallo: ['live_fail', 'is-warn'] }[estado.vivo];
  const va = ultimo(m.vpoAdj), vf = ultimo(m.vpoFin);
  return `
    <p class="sum">${frases.map(esc).join(' ')}</p>
    <p class="scope">${esc(t('sum_scope'))}</p>
    <ul class="stats">
      <li class="stat card"><h3 class="stat__l">${esc(t('stat_adj'))}</h3>
        <p class="stat__n${adj?.v === 0 ? ' is-zero' : ''}">${adj ? dec(adj.v) : '—'}</p><p class="stat__s">${esc(adj ? t('stat_adj_sub', { y: adj.y }) : t('no_data'))}</p>${adj ? comparacion(m, 'adj') : ''}</li>
      <li class="stat card"><h3 class="stat__l">${esc(t('stat_sol'))}</h3>
        <p class="stat__n">${sol ? dec(sol.v) : '—'}</p><p class="stat__s">${esc(sol ? t('stat_sol_sub', { y: sol.y }) : t('no_data'))}</p>${sol ? comparacion(m, 'sol') : ''}</li>
      <li class="stat card"><h3 class="stat__l">${esc(t('stat_dem'))}</h3>${tarjetaDem}</li>
    </ul>
    <p class="live ${vivo[1]}" id="live">${esc(t(vivo[0], { d: fecha(d.descarga, 'ine') }))}</p>
    <h3 class="sec">${esc(t('chg_title'))}</h3>
    <div class="charts">
      ${columnas(t('chart_adj'), [{ nombre: m.n, datos: m.adj }, { nombre: terr, datos: d.territorios[c].adj }, { nombre: t('terr_00'), datos: d.territorios['00'].adj }], 'cols__bar--m')}
      ${columnas(t('chart_sol'), [{ nombre: m.n, datos: m.sol }, { nombre: terr, datos: d.territorios[c].sol }, { nombre: t('terr_00'), datos: d.territorios['00'].sol }], 'cols__bar--s')}
    </div>
    ${va && vf ? `<p class="vpo">${esc(t('vpo', { y: va.y, a: dec(va.v), b: dec(vf.v), ea: dec(d.territorios['00'].vpoAdj[va.y]), eb: dec(d.territorios['00'].vpoFin[vf.y]) }))}</p>` : ''}`;
}

function bloqueDemanda(m) {
  const d = estado.datos, dem = m.dem;
  const fd = d.demanda.fechas[d.demanda.fechas.length - 1];
  if (!dem) return `<h3 class="sec">${esc(t('dem_title'))}</h3><p>${esc(t('dem_missing'))}</p>`;
  if (dem.total == null) return `<h3 class="sec">${esc(t('dem_title'))}</h3><p>${esc(t('dem_none'))}</p>`;
  const suma = (a, b) => (a == null || b == null ? null : a + b);
  const pc = (v) => (estado.lang === 'eu' ? `% ${fmt(100 * v / dem.total)}` : `${fmt(100 * v / dem.total)} %`);
  const fila = (l, v, cls) => ({ l, v, cls, txt: v == null ? '—' : `${fmt(v)} (${pc(v)})` });
  const grupo = (titulo, filas) => `<figure class="chart card"><figcaption>${esc(titulo)}</figcaption>${barras(filas, true)}</figure>`;
  const serie = d.demanda.fechas.map((f) => ({ l: fechaCorta(f), v: dem.serie?.[f] ?? null, cls: 'hb__bar--s', txt: dem.serie?.[f] == null ? '—' : fmt(dem.serie[f]) }));
  const hayOcultos = ['c1', 'c2', 'c3', 'c4', 'c5', 'u1', 'u2', 'u3', 'u5', 'mujer', 'hombre', 'ambos', 'empAlquiler', 'empCompra', 'noAlquiler', 'noCompra', 'emp', 'no'].some((k) => dem[k] == null)
    || d.demanda.fechas.some((f) => dem.serie?.[f] == null);
  return `<h3 class="sec">${esc(t('dem_title'))}</h3>
    <p>${esc(t('dem_intro', { d: fecha(fd, 'ine') }))}</p>
    <div class="charts charts--3">
      ${grupo(t('g_reg'), [fila(t('reg_alq'), suma(dem.empAlquiler, dem.noAlquiler), 'hb__bar--m'), fila(t('reg_com'), suma(dem.empCompra, dem.noCompra), 'hb__bar--m')])}
      ${grupo(t('g_emp'), [fila(t('emp_si'), dem.emp, 'hb__bar--m'), fila(t('emp_no'), dem.no, 'hb__bar--m')])}
      ${grupo(t('g_gen'), [fila(t('gen_m'), dem.mujer, 'hb__bar--m'), fila(t('gen_h'), dem.hombre, 'hb__bar--m'), fila(t('gen_a'), dem.ambos, 'hb__bar--m')])}
      ${grupo(t('g_cupo'), ['c5', 'c3', 'c2', 'c4', 'c1'].map((k) => fila(t(k), dem[k], 'hb__bar--m')))}
      ${grupo(t('g_uc'), ['u1', 'u2', 'u3', 'u5'].map((k) => fila(t(k), dem[k], 'hb__bar--m')))}
      ${grupo(t('g_serie'), serie)}
    </div>${hayOcultos ? `<p class="note">${esc(t('dem_hidden'))}</p>` : ''}`;
}

const REG = { sup: 'reg_sup', alq: 'reg_alq_sin', prop: 'reg_prop', alq0: 'reg_alq0', alqc: 'reg_alqc' };
function promoHTML(p, dist) {
  const mu = estado.porId.get(p.m);
  const meta = [t(REG[p.reg])];
  if (p.prom) meta.push(t('p_prom', { p: p.prom }));
  if (p.sorteo) meta.push(t('p_sorteo', { d: fecha(p.sorteo) }));
  if (dist != null) meta.push(t('p_dist', { m: mu.n, km: fmt(dist / 1000, 1) }));
  return `<li class="promo"><p class="promo__ub" lang="es">${esc(p.ub)}</p>
    <p class="promo__meta"><span class="st st--${p.est}">${esc(t(`est_${p.est}`))}</span> ${meta.map(esc).join(' · ')}</p></li>`;
}

function mapa(m, propias, cerca) {
  const W = 12000, C = 180, K = 165 / W;
  const px = (x) => (C + (x - m.x) * K).toFixed(1), py = (y) => (C - (y - m.y) * K).toFixed(1);
  const vecinos = estado.datos.munis.filter((o) => o.id !== m.id && o.x != null)
    .map((o) => ({ o, d: Math.hypot(o.x - m.x, o.y - m.y) })).filter((v) => v.d < W * 0.93).sort((a, b) => a.d - b.d);
  const puntos = [...propias.map((p) => ({ p })), ...cerca.map((c) => ({ p: c.p }))]
    .filter(({ p }) => Math.abs(p.x - m.x) < W && Math.abs(p.y - m.y) < W)
    .sort((a, b) => (a.p.est === 'fin' ? 0 : 1) - (b.p.est === 'fin' ? 0 : 1));
  const sinFin = puntos.filter(({ p }) => p.est !== 'fin').length;
  const nombre = (n) => n.split('/')[0].trim();
  // Nombres de los municipios vecinos, del más cercano al más lejano; se omite el que pisaría a otro ya puesto.
  const cajas = [{ x0: C - 50, x1: C + 50, y0: C - 30, y1: C + 12 }, { x0: 0, x1: 80, y0: 322, y1: 360 }];
  let etiquetas = '';
  for (const { o } of vecinos) {
    const x = +px(o.x), y = +py(o.y), txt = nombre(o.n), w = txt.length * 6.4 + 4, fin = x > 240;
    const caja = { x0: fin ? x - 6 - w : x + 6, x1: fin ? x - 6 : x + 6 + w, y0: y - 9, y1: y + 7 };
    if (caja.x0 < 2 || caja.x1 > 358 || cajas.some((k) => caja.x0 < k.x1 && caja.x1 > k.x0 && caja.y0 < k.y1 && caja.y1 > k.y0)) continue;
    cajas.push(caja);
    etiquetas += `<text class="map__lbl" x="${(x + (fin ? -6 : 6)).toFixed(1)}" y="${(y + 4).toFixed(1)}"${fin ? ' text-anchor="end"' : ''}>${esc(txt)}</text>`;
  }
  return `<figure class="map">
    <svg viewBox="0 0 360 360" role="img" aria-labelledby="map-t" class="map__svg"><title id="map-t">${esc(t('map_title', { muni: m.n, a: sinFin, b: puntos.length - sinFin }))}</title>
      <rect class="map__bg" width="360" height="360" rx="10"/>
      <circle class="map__ring" cx="${C}" cy="${C}" r="${(RADIO * K).toFixed(1)}"/>
      ${vecinos.map(({ o }) => `<rect class="map__muni" x="${(+px(o.x) - 2.5).toFixed(1)}" y="${(+py(o.y) - 2.5).toFixed(1)}" width="5" height="5"/>`).join('')}
      ${puntos.map(({ p }) => `<circle class="map__p map__p--${p.est}" cx="${px(p.x)}" cy="${py(p.y)}" r="${p.est === 'fin' ? 4 : 6}"/>`).join('')}
      ${etiquetas}
      <circle class="map__here" cx="${C}" cy="${C}" r="9"/>
      <text class="map__lbl map__lbl--here" x="${C}" y="${C - 14}" text-anchor="middle">${esc(nombre(m.n))}</text>
      <line class="map__scale" x1="16" y1="344" x2="${(16 + 5000 * K).toFixed(1)}" y2="344"/><text class="map__lbl" x="16" y="336">${esc(t('map_km'))}</text>
    </svg>
    <figcaption><span class="legend">${['obra', 'conv', 'proy', 'fin'].map((e) => `<span><i class="dot dot--${e}" aria-hidden="true"></i>${esc(t(`est_${e}`))}</span>`).join('')}</span>${esc(t('map_cap'))}</figcaption>
  </figure>`;
}

function bloquePromos(m) {
  const d = estado.datos;
  const orden = { obra: 0, conv: 1, proy: 2, fin: 3 };
  const propias = d.promos.filter((p) => p.m === m.id).sort((a, b) => orden[a.est] - orden[b.est] || (b.sorteo || '').localeCompare(a.sorteo || ''));
  const tienePos = m.x != null;
  const cercaTodas = tienePos ? d.promos.filter((p) => p.m !== m.id).map((p) => ({ p, dist: Math.hypot(p.x - m.x, p.y - m.y) })).filter((c) => c.dist <= RADIO).sort((a, b) => a.dist - b.dist) : [];
  const cerca = cercaTodas.filter((c) => c.p.est !== 'fin');
  const vivas = propias.filter((p) => p.est !== 'fin'), hechas = propias.filter((p) => p.est === 'fin');
  const lista = (ps) => `<ul class="plist">${ps.join('')}</ul>`;
  return `<h3 class="sec">${esc(t('pro_title'))}</h3>
    <p class="warn">${esc(t('pro_warn', { f: fecha(d.promociones.fichero, 'ko'), s: fecha(d.promociones.ultimoSorteo, 'ko') }))}</p>
    <div class="pro">
      <div class="pro__lists">
        <h4>${esc(propias.length ? t('pro_in', { n: propias.length }) : t('pro_in_none'))}</h4>
        ${vivas.length ? lista(vivas.map((p) => promoHTML(p))) : ''}
        ${hechas.length ? `<details class="tbl-more"><summary>${esc(t('pro_done', { n: hechas.length }))}</summary>${lista(hechas.map((p) => promoHTML(p)))}</details>` : ''}
        <h4>${esc(!tienePos ? t('pro_near_nopos') : cerca.length ? t('pro_near', { n: cerca.length }) : t('pro_near_none'))}</h4>
        ${cerca.length ? lista(cerca.map((c) => promoHTML(c.p, c.dist))) : ''}
      </div>
      ${tienePos ? mapa(m, propias, cercaTodas) : ''}
    </div>`;
}

function pintarMuni(m, enfocar = false) {
  const c = terrDe(m);
  const el = $('#results');
  el.innerHTML = `<article class="muni" aria-labelledby="r-title">
    <p class="kicker">${esc(t('r_kicker', { terr: t(`terr_${c}`) }))}</p>
    <h2 id="r-title" tabindex="-1">${esc(m.n)}</h2>
    <div id="r-udalmap">${bloqueUdalmap(m)}</div>
    <div id="r-dem">${bloqueDemanda(m)}</div>
    <div id="r-pro">${bloquePromos(m)}</div>
    <section class="out card" aria-labelledby="out-t"><h3 id="out-t">${esc(t('out_title'))}</h3>
      <ul>${[1, 2, 3, 4].map((i) => `<li>${esc(t(`out_${i}`))}</li>`).join('')}</ul></section>
  </article>`;
  anchos(el);
  if (enfocar) { const h = $('#r-title'); h.focus({ preventScroll: true }); h.scrollIntoView({ block: 'start' }); }
}

// Los dos indicadores principales se vuelven a leer en directo de la API de Udalmap.
// Si no responde, se queda la copia guardada y se dice.
async function leerVivo(m) {
  const pedir = async (ind) => {
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), 12000);
    try {
      const r = await fetch(`${UDALMAP}/${ind}/municipalities/${m.id}`, { headers: { Accept: 'application/json' }, signal: ctl.signal });
      if (!r.ok) throw new Error(String(r.status));
      const j = await r.json();
      const anios = (j.municipalities || (j.years ? [j] : []))[0]?.years?.[0];
      if (!anios || !Object.keys(anios).length) throw new Error('vacio');
      return anios;
    } finally { clearTimeout(to); }
  };
  try {
    const [adj, sol] = await Promise.all([pedir(estado.datos.udalmap.adj), pedir(estado.datos.udalmap.sol)]);
    m.adj = adj; m.sol = sol;
    estado.vivo = 'ok';
  } catch { estado.vivo = 'fallo'; }
  if (estado.muni !== m) return;
  $('#r-udalmap').innerHTML = bloqueUdalmap(m);
  anchos($('#r-udalmap'));
}

function elegir(m, { enfocar = true, empujar = true } = {}) {
  estado.muni = m;
  estado.vivo = 'espera';
  $('#muni').value = m.n;
  pintarMuni(m, enfocar);
  if (empujar) actualizarURL();
  leerVivo(m);
}

function actualizarURL() {
  const p = new URLSearchParams();
  p.set('lang', estado.lang);
  if (estado.muni) p.set('m', estado.muni.id);
  history.replaceState(null, '', `${location.pathname}?${p}`);
}

// ---------------------------------------------------------------------------
// Euskadi en datos y fuentes
// ---------------------------------------------------------------------------
function pintarEuskadi() {
  const d = estado.datos, e = d.territorios['00'];
  const y = ultimo(e.adj).y, y0 = Object.keys(e.adj).sort()[0];
  const con = d.munis.filter((m) => m.adj?.[y] != null), cero = con.filter((m) => m.adj[y] === 0);
  $('#data-title').textContent = t('data_title', { n: con.length, z: cero.length });
  $('#big-n').textContent = fmt(cero.length);
  const y0txt = estado.lang === 'eu' ? `${y0}${kontsonantez(+y0) ? 'ean' : 'an'}` : y0;
  $('#big-t').textContent = t('data_big', { y, v: dec(e.adj[y]), y0: y0txt, v0: dec(e.adj[y0]) });
  const terrs = ['01', '48', '20', '00'];
  const fd = d.demanda.fechas[d.demanda.fechas.length - 1], dt = d.demanda.territorios[fd];
  $('#chart-terr-adj').innerHTML = `<figcaption>${esc(t('chart_terr_adj', { y }))}</figcaption>${barras(terrs.map((c) => ({ l: t(`terr_${c}`), v: d.territorios[c].adj[y], cls: c === '00' ? 'hb__bar--e' : 'hb__bar--m', txt: dec(d.territorios[c].adj[y]) })), true)}`;
  $('#chart-terr-dem').innerHTML = `<figcaption>${esc(t('chart_terr_dem', { d: fecha(fd) }))}</figcaption>${barras(terrs.map((c) => ({ l: t(`terr_${c}`), v: dt[c].total, cls: c === '00' ? 'hb__bar--e' : 'hb__bar--m', txt: t('dem_of_which', { t: fmt(dt[c].total), a: fmt(dt[c].alquiler) }) })), true)}`;
  $('#chart-eus').outerHTML = columnas(t('chart_eus'), [{ nombre: t('terr_00'), datos: e.adj }, { nombre: t('terr_01'), datos: d.territorios['01'].adj }, { nombre: t('terr_48'), datos: d.territorios['48'].adj }, { nombre: t('terr_20'), datos: d.territorios['20'].adj }], 'cols__bar--m')
    .replace('class="chart card"', 'class="chart card chart--wide" id="chart-eus"');
  const top = con.filter((m) => m.adj[y] > 0).sort((a, b) => b.adj[y] - a.adj[y]);
  $('#top').innerHTML = `<span>${esc(t('top_title', { y }))}</span> ${top.map((m) => `<button type="button" class="chip chip--dark" data-m="${m.id}">${esc(m.n)} <strong>${dec(m.adj[y])}</strong></button>`).join('')}`;
  anchos($('#data'));
}

function pintarFuentes() {
  const d = estado.datos, L = estado.lang;
  const y = ultimo(d.territorios['00'].adj).y;
  const fd = d.demanda.fechas[d.demanda.fechas.length - 1];
  const item = (k, det) => `<li><a href="${ENLACES[k][L]}">${esc(t(`src_${k}`))}</a>. ${esc(det)}</li>`;
  $('#sources').innerHTML = `<p>${esc(t('src_download', { d: fecha(d.descarga, 'ine') }))}</p><ul>
    ${item('udalmap', t('src_udalmap_d', { y }))}
    ${item('promos', t('src_promos_d', { n: fmt(d.promociones.n), f: fecha(d.promociones.fichero, 'ko') }))}
    ${item('ovv', t('src_ovv_d', { d: fecha(fd, L === 'eu' ? 'ko' : 'abs'), p: fecha(d.demanda.publicado, 'ine') }))}
    ${item('nora', t('src_nora_d'))}</ul>`;
}

// ---------------------------------------------------------------------------
// Arranque
// ---------------------------------------------------------------------------
function estadoMsg(html, tipo = '') {
  const s = $('#status');
  s.className = `status ${tipo}`;
  s.innerHTML = html;
}

async function iniciar() {
  document.querySelectorAll('.lang__btn').forEach((b) => b.addEventListener('click', () => { aplicarIdioma(b.dataset.lang); actualizarURL(); }));
  aplicarIdioma(idiomaInicial());
  estadoMsg(`<span class="spinner" aria-hidden="true"></span>${esc(t('st_loading'))}`, 'is-busy');
  const r = await fetch('data/aukera.json');
  if (!r.ok) throw new Error(`datos ${r.status}`);
  const d = await r.json();
  estado.datos = d;
  d.munis.forEach((m) => estado.porId.set(m.id, m));
  $('#muni-list').innerHTML = d.munis.map((m) => `<option value="${esc(m.n)}"></option>`).join('');
  $('#examples').insertAdjacentHTML('beforeend', EJEMPLOS.map((id) => `<button type="button" class="chip" data-m="${id}">${esc(estado.porId.get(id).n)}</button>`).join(' '));
  estadoMsg('');
  $('#data').hidden = false;
  aplicarIdioma(estado.lang);

  const form = $('#form');
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const m = buscarMuni($('#muni').value);
    const e = $('#muni-err');
    e.textContent = m ? '' : t('err_muni');
    e.hidden = !!m;
    $('#muni').setAttribute('aria-invalid', String(!m));
    if (!m) $('#muni').focus();
    else if (m === estado.muni) $('#r-title')?.focus();
    else elegir(m);
  });
  // Al elegir un nombre exacto de la lista no hace falta pulsar el botón.
  $('#muni').addEventListener('change', () => { const m = buscarMuni($('#muni').value); if (m && m !== estado.muni) form.requestSubmit(); });
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-m]');
    if (!b) return;
    const m = estado.porId.get(b.dataset.m);
    if (m) { $('#muni-err').hidden = true; $('#muni').setAttribute('aria-invalid', 'false'); elegir(m); }
  });

  const m = estado.porId.get(new URLSearchParams(location.search).get('m') || '');
  if (m) elegir(m, { enfocar: false, empujar: false });
}

// En el navegador arranca la web; en Node (pruebas) solo se importan las funciones.
if (typeof document !== 'undefined') {
  iniciar().catch((e) => {
    console.warn(e);
    $('#form').hidden = true;
    estadoMsg(`<span role="alert">${esc(t('st_error'))}</span> <button type="button" class="btn btn--ghost" id="retry">${esc(t('retry'))}</button>`, 'is-error');
    $('#retry')?.addEventListener('click', () => location.reload());
  });
}

export { estado, kontsonantez, fecha, fechaCorta, urteKo, dec };
