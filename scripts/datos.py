"""Descarga los datos abiertos que usa el prototipo y los guarda en data/aukera.json.

Uso:  python scripts/datos.py            (necesita Python 3.10+ y openpyxl)
      python scripts/datos.py --cache D  (guarda o reutiliza las descargas en la carpeta D)

Fuentes:
  - API de Udalmap (indicadores 163, 86, 108 y 73), Open Data Euskadi.
  - API NORA (municipios y su posición), Open Data Euskadi.
  - Promociones de Etxebide (CSV), Open Data Euskadi.
  - Informe de demanda de vivienda por municipio, Observatorio Vasco de la Vivienda (Excel trimestral).
"""
import csv, io, json, re, sys, unicodedata, urllib.request, datetime, pathlib, email.utils

RAIZ = pathlib.Path(__file__).resolve().parent.parent
CACHE = pathlib.Path(sys.argv[sys.argv.index('--cache') + 1]) if '--cache' in sys.argv else None
UDALMAP = 'https://api.euskadi.eus/udalmap/indicators'
NORA = 'https://api.euskadi.eus/nora/states/16/counties'
PROMOS = 'https://opendata.euskadi.eus/contenidos/ds_localizaciones/promociones_etxebide/opendata/promociones.csv'
OVV = 'https://observatoriovivienda.euskadi.eus/contenidos/informacion/ovv_demanda_2026/es_ovv_ana/adjuntos'
TRIMESTRES = ['2026-04-01', '2026-07-01', '2026-10-01']
INDICADORES = {'adj': '163', 'sol': '86', 'vpoAdj': '108', 'vpoFin': '73'}
ENTIDADES = {'00000': '00', '01000': '01', '20000': '20', '48000': '48'}
modificado = {}


def bajar(url, nombre):
    if CACHE and (CACHE / nombre).exists():
        meta = CACHE / (nombre + '.fecha')
        if meta.exists():
            modificado[nombre] = meta.read_text().strip()
        return (CACHE / nombre).read_bytes()
    pet = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (aukera-prototipo)', 'Accept': '*/*'})
    with urllib.request.urlopen(pet, timeout=120) as r:
        datos = r.read()
        lm = r.headers.get('Last-Modified')
    if lm:
        modificado[nombre] = email.utils.parsedate_to_datetime(lm).date().isoformat()
    if CACHE:
        CACHE.mkdir(parents=True, exist_ok=True)
        (CACHE / nombre).write_bytes(datos)
        if lm:
            (CACHE / (nombre + '.fecha')).write_text(modificado[nombre])
    return datos


def norm(s):
    s = unicodedata.normalize('NFKD', s or '')
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn').lower()
    return re.sub(r'[^a-z0-9]', '', s)


# --- Udalmap -----------------------------------------------------------------
munis, territorios = {}, {v: {} for v in ENTIDADES.values()}
for clave, ind in INDICADORES.items():
    d = json.loads(bajar(f'{UDALMAP}/{ind}/municipalities?lang=SPANISH', f'udalmap_{ind}_muni.json'))
    for m in d['municipalities']:
        munis.setdefault(m['id'], {'id': m['id'], 'n': m['name']})[clave] = m['years'][0]
    e = json.loads(bajar(f'{UDALMAP}/{ind}/entities?lang=SPANISH', f'udalmap_{ind}_ent.json'))
    for x in e['entities']:
        territorios[ENTIDADES[x['id']]][clave] = x['years'][0]
assert len(munis) == 252, len(munis)

# --- NORA: posición de cada municipio (UTM ETRS89, metros) ---------------------
for c in ('01', '20', '48'):
    for x in json.loads(bajar(f'{NORA}/{c}/municipalities', f'nora_{c}.json')):
        m = munis.get(c + x['id'])
        pos = (x.get('geoLocation') or {}).get('position', {}).get('ETRS89')
        if m and pos:
            m['x'], m['y'] = round(pos['x']), round(pos['y'])
# NORA no da la posición de algún municipio (Kuartango): se queda sin «cerca de».
assert sum(1 for m in munis.values() if 'x' not in m) <= 3

# --- Demanda inscrita por municipio (Observatorio Vasco de la Vivienda) -------
import openpyxl

por_nombre = {norm(m['n']): m for m in munis.values()}
# Algunos nombres cambian de orden o de forma entre fuentes («Agurain/Salvatierra», «Arrankudiaga-Zollo»).
partes = lambda n: frozenset(norm(x) for x in re.split(r'[/-]', n) if norm(x))
por_partes = {partes(m['n']): m for m in munis.values()}
ALIAS = {'arrankudiagazollo': 'arrankudiaga'}
COL = ['empCompra', 'empAlquiler', 'emp', 'noCompra', 'noAlquiler', 'no', 'total']
FILAS = {
    ('TOTAL', 'kopuruabsolutuanoabsoluto'): 'total',
    ('GENERO', 'emakumeamujer'): 'mujer', ('GENERO', 'gizonahombre'): 'hombre', ('GENERO', 'biakambos'): 'ambos',
    ('CUPO', '1extebizitzaegokituaviviendaadaptada'): 'c1', ('CUPO', '2eesdsv'): 'c2',
    ('CUPO', '336urtetikbeherakoakmenores36anos'): 'c3',
    ('CUPO', '4etxebizitzapremiabereziaespecialnecesidaddevivienda'): 'c4', ('CUPO', '5orokorrageneral'): 'c5',
    ('MIEMBROS UC', '1'): 'u1', ('MIEMBROS UC', '2'): 'u2', ('MIEMBROS UC', '34'): 'u3', ('MIEMBROS UC', '5'): 'u5',
}
num = lambda v: int(v) if isinstance(v, (int, float)) else None
sin_emparejar = set()
for fecha in TRIMESTRES:
    nombre = f'ovv_muni_{fecha}.xlsm'
    libro = openpyxl.load_workbook(io.BytesIO(bajar(f'{OVV}/Demandantes-Etxebide-Municipio-{fecha}.xlsm', nombre)), read_only=True, data_only=True)
    ultimo = fecha == TRIMESTRES[-1]
    for fila in list(libro['Datos_Base'].iter_rows(values_only=True))[1:]:
        if not fila[0]:
            continue
        mitad = fila[0][: (len(fila[0]) - 3) // 2]
        m = por_nombre.get(norm(mitad)) or por_partes.get(partes(mitad)) or por_nombre.get(ALIAS.get(norm(mitad), ''))
        if not m:
            sin_emparejar.add(fila[0])
            continue
        k = FILAS.get((fila[1], norm(fila[2])))
        if not k:
            continue
        dem = m.setdefault('dem', {})
        if k == 'total':
            dem.setdefault('serie', {})[fecha] = num(fila[9])
            if ultimo:
                for c, v in zip(COL, fila[3:10]):
                    dem[c] = num(v)
        elif ultimo:
            dem[k] = num(fila[9])
assert not sin_emparejar, sin_emparejar

# Totales de Euskadi y de cada territorio en las mismas fechas.
demTerr = {}
for fecha in TRIMESTRES:
    libro = openpyxl.load_workbook(io.BytesIO(bajar(f'{OVV}/Demandantes-Etxebide-CAE-y-Territorio-{fecha}.xlsx', f'ovv_terr_{fecha}.xlsx')), read_only=True, data_only=True)
    for fila in libro.worksheets[0].iter_rows(values_only=True):
        if fila[0] and norm(str(fila[0])) == 'kopuruabsolutuanoabsoluto':
            v = [num(x) for x in fila[1:11]]
            demTerr[fecha] = {'01': {'compra': v[0], 'alquiler': v[1], 'total': v[2]}, '48': {'compra': v[3], 'alquiler': v[4], 'total': v[5]},
                              '20': {'compra': v[6], 'alquiler': v[7], 'total': v[8]},
                              '00': {'compra': v[0] + v[3] + v[6], 'alquiler': v[1] + v[4] + v[7], 'total': v[9]}}
assert len(demTerr) == 3

# --- Promociones de Etxebide ---------------------------------------------------
texto = bajar(PROMOS, 'promociones.csv').decode('cp1252')
REG = {'Derecho de Superficie': 'sup', 'Arrendamiento sin derecho a Compra': 'alq', 'Propiedad': 'prop',
       'Arrendamiento': 'alq0', 'Arrendamiento con derecho a Compra': 'alqc'}
EST = {'Terminada': 'fin', 'En Curso': 'obra', 'En Convenio': 'conv', 'En Proyecto': 'proy'}
promos = []
for f in csv.DictReader(io.StringIO(texto), delimiter=';'):
    cod = f['Cod_Prov'] + f['CODMUNI']
    assert cod in munis, cod
    promos.append({'id': f['ID_PROM'], 'm': cod, 'ub': re.sub(r'\s+', ' ', f['Ubicacion']).strip(), 'reg': REG[f['Reg Acceso']],
                   'est': EST[f['EstadoObra']], 'sorteo': f['Sorteo'] or None, 'prom': f['Promotor'].strip(),
                   'x': round(float(f['UTMX'].replace(',', '.'))), 'y': round(float(f['UTMY'].replace(',', '.')))})
sorteos = sorted(p['sorteo'] for p in promos if p['sorteo'])

salida = {
    'descarga': datetime.date.today().isoformat(),
    'udalmap': {k: v for k, v in INDICADORES.items()},
    'demanda': {'fechas': TRIMESTRES, 'publicado': modificado.get(f'ovv_muni_{TRIMESTRES[-1]}.xlsm'), 'territorios': demTerr},
    'promociones': {'fichero': modificado.get('promociones.csv'), 'ultimoSorteo': sorteos[-1], 'n': len(promos)},
    'territorios': territorios,
    'munis': sorted(munis.values(), key=lambda m: norm(m['n'])),
    'promos': promos,
}
(RAIZ / 'data' / 'aukera.json').write_text(json.dumps(salida, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
con = sum(1 for m in munis.values() if m.get('dem', {}).get('total') is not None)
print(f"municipios {len(munis)} · con demanda publicada {con} · promociones {len(promos)} · fichero de promociones {salida['promociones']['fichero']} · último sorteo {sorteos[-1]}")
