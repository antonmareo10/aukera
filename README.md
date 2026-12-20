# Aukera · prototipoa / prototipo

**Zer aukera duzu etxebizitza babestu bat lortzeko, udalerriz udalerri? · Tus posibilidades de conseguir vivienda protegida, municipio a municipio.**

Prototipo de la idea Aukera, presentada a los Premios Open Data Euskadi 2026 (modalidad Ideas, categoría General). Enseña el núcleo de la idea con datos abiertos reales: eliges un municipio de Euskadi y ves

- cuántas viviendas adjudicó Etxebide por cada 100 solicitudes y cuántas solicitudes hay por cada 1.000 habitantes, comparado con su territorio y con Euskadi;
- cómo han cambiado esos dos datos año a año;
- cuántas solicitudes piden ese municipio y su perfil (régimen, empadronamiento, género, cupo y tamaño de la unidad de convivencia);
- las promociones de Etxebide del municipio y las que figuran sin terminar a menos de 10 km, con un mapa esquemático.

Web: **https://aukera-prototipo.vercel.app**

En euskera y en castellano, en móvil y en ordenador, sin registro ni cookies. No es un servicio oficial.

## Datos

| Qué | De dónde | Cómo |
|---|---|---|
| Adjudicaciones por cada 100 solicitudes (163), solicitudes por cada 1.000 habitantes (86), VPO adjudicadas (108) y terminadas (73) | API de Udalmap, Open Data Euskadi (`api.euskadi.eus/udalmap`) | Copia en `data/aukera.json`; los indicadores 163 y 86 del municipio elegido se vuelven a leer en directo |
| Promociones de Etxebide para compra y alquiler | CSV de Open Data Euskadi (`promociones.csv`) | Copia en `data/aukera.json` |
| Demanda inscrita por municipio (1 de abril, 1 de julio y 1 de octubre de 2026) | Informe de demanda de vivienda por municipio, Observatorio Vasco de la Vivienda (Excel trimestral) | Copia en `data/aukera.json` |
| Posición de los municipios | API NORA, Open Data Euskadi (`api.euskadi.eus/nora`) | Copia en `data/aukera.json` |

Los datos se descargan con `python scripts/datos.py` (Python 3.10 o posterior y `openpyxl`). La fecha de descarga se guarda en el fichero y se enseña en el pie de la web.

Los datos de Open Data Euskadi se usan con licencia CC BY 4.0. El informe del Observatorio Vasco de la Vivienda no está en el catálogo de Open Data Euskadi ni tiene una licencia abierta expresa: se cita la fuente y se aplica el aviso legal de euskadi.eus.

### Límites de los datos

- El fichero de promociones que se descarga es del 21 de octubre de 2019 y su último sorteo es de 2014, aunque el catálogo indica actualización semanal. La web lo avisa: las promociones que figuran «en obra» o «en convenio» pueden estar ya terminadas.
- En ese CSV las columnas no coinciden con su cabecera (`NumViviendas` y `Ubicacion_eu` están vacías), así que el prototipo no enseña el número de viviendas de cada promoción.
- El Observatorio no publica los valores menores de 5 ni los totales que los contienen: 123 de los 252 municipios no tienen cifra de demanda publicada (7 de ellos ni siquiera aparecen en el informe).
- Udalmap solo cuenta lo que adjudica Etxebide, no las vías municipales.
- La API NORA no da la posición de Kuartango; para ese municipio no se calculan distancias.

## Lo que no está hecho

Los avisos del BOPV, la guía de otras vías (ayudas al alquiler, vivienda vacía) y la comparación de varios municipios a la vez.

## Técnica

- HTML, CSS y JavaScript sin dependencias ni compilación.
- Accesible: WCAG 2.2 AA (revisado con axe-core), gráficos con tabla de datos alternativa.
- Sitio estático en Vercel (`vercel.json` con política de seguridad de contenido y cabeceras).
- Si no se pueden cargar los datos, la web lo dice y ofrece reintentar; si la API de Udalmap no responde, enseña la copia guardada y lo indica.

Para probarlo en local: `python -m http.server` y abrir `http://localhost:8000`.

Pruebas de datos y textos, con Node 22 o posterior: `npm test`.

## Licencia

Código: MIT. Autor: Antonio González Fernández.
