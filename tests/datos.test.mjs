// Coherencia de los datos descargados y de los textos en los dos idiomas: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEXTOS } from '../js/i18n.js';
import { estado, fecha, kontsonantez } from '../js/app.js';

const d = JSON.parse(readFileSync(new URL('../data/aukera.json', import.meta.url), 'utf8'));

test('los 252 municipios de Euskadi, con código INE único y sus dos indicadores', () => {
  assert.equal(d.munis.length, 252);
  assert.equal(new Set(d.munis.map((m) => m.id)).size, 252);
  for (const m of d.munis) {
    assert.match(m.id, /^(01|20|48)\d{3}$/);
    assert.ok(m.adj && m.sol, m.n);
  }
});

test('Euskadi y los tres territorios tienen serie de los dos indicadores', () => {
  for (const c of ['00', '01', '20', '48']) {
    assert.ok(Object.keys(d.territorios[c].adj).length >= 18, c);
    assert.ok(Object.keys(d.territorios[c].sol).length >= 18, c);
  }
});

test('la demanda de alquiler y compra suma el total en cada territorio y fecha', () => {
  for (const f of d.demanda.fechas) {
    for (const c of ['00', '01', '20', '48']) {
      const x = d.demanda.territorios[f][c];
      assert.equal(x.alquiler + x.compra, x.total, `${f} ${c}`);
    }
    const e = d.demanda.territorios[f];
    assert.equal(e['01'].total + e['20'].total + e['48'].total, e['00'].total, f);
  }
});

test('en cada municipio con cifras, empadronadas y no empadronadas suman el total', () => {
  let n = 0;
  for (const m of d.munis) {
    const x = m.dem;
    if (x?.total == null || x.emp == null || x.no == null) continue;
    assert.equal(x.emp + x.no, x.total, m.n);
    n++;
  }
  assert.ok(n > 100);
});

test('cada promoción pertenece a un municipio conocido y tiene estado y régimen', () => {
  const ids = new Set(d.munis.map((m) => m.id));
  assert.equal(d.promos.length, d.promociones.n);
  for (const p of d.promos) {
    assert.ok(ids.has(p.m), p.id);
    assert.match(p.est, /^(fin|obra|conv|proy)$/);
    assert.match(p.reg, /^(sup|alq|prop|alq0|alqc)$/);
  }
});

test('cada texto existe en euskera y en castellano', () => {
  assert.deepEqual(Object.keys(TEXTOS.eu).sort(), Object.keys(TEXTOS.es).sort());
  for (const l of ['eu', 'es']) for (const [k, v] of Object.entries(TEXTOS[l])) assert.ok(v.trim(), `${l}.${k}`);
});

test('fechas en euskera con su caso', () => {
  estado.lang = 'eu';
  assert.equal(fecha('2026-10-01'), '2026ko urriaren 1a');
  assert.equal(fecha('2026-10-01', 'ine'), '2026ko urriaren 1ean');
  assert.equal(fecha('2026-12-20', 'ine'), '2026ko abenduaren 20an');
  assert.equal(fecha('2019-10-21', 'ko'), '2019ko urriaren 21eko');
  assert.equal(fecha('2014-10-28', 'ko'), '2014ko urriaren 28ko');
  assert.equal(fecha('2025-03-11', 'ine'), '2025eko martxoaren 11n');
  assert.ok(kontsonantez(2025) && !kontsonantez(2024));
  estado.lang = 'es';
  assert.equal(fecha('2026-10-01'), '1 de octubre de 2026');
});
