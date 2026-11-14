# FONTES E CRÉDITOS — Lunar Compass

Todas as fontes de dados e coordenadas usadas no projeto. Consultadas em 2026-11-14.
Regra do projeto: **nenhuma coordenada é inventada**. Cada site aponta para a página de onde o número foi copiado.

## 1. Posição do Sol e da Terra (efemérides)
- **NASA/JPL Horizons** — https://ssd.jpl.nasa.gov/horizons/ (API: https://ssd-api.jpl.nasa.gov/doc/horizons.html). Efeméride DE441.
- O que baixamos (script `scripts/fetch-ephemeris.mjs`): alvo Lua (301), observador no centro da Terra (500@399), de hora em hora, de 2026-11-14 a 2027-12-15, quantidades 14 (ponto sub-Terra), 15 (ponto sub-solar), 19 e 20 (distâncias). Referencial `MOON_ME`, longitude leste positiva.
- Resultado: `public/data/ephemeris.json` (503 KB). A partir dele o motor calcula o céu de qualquer ponto da Lua.
- **Validação independente** (script `scripts/fetch-validation.mjs`): pedimos ao Horizons o azimute/elevação do Sol e da Terra vistos por um observador na superfície lunar (CENTER=coord@301) em 3 sites, 179 instantes cada, ao longo dos 13 meses. Diferença máxima do nosso motor: **0,0008° em elevação e 0,006° em azimute** (1.074 amostras). Arquivo: `tests/fixtures/horizons-topocentric.json`.

## 2. Terreno (horizonte real)
- **LRO LOLA — Gridded Data Records**, conjunto `LRO-L-LOLA-4-GDR-V1.0`, versão do produto V2.0, produzido pelo NASA Goddard Space Flight Center, distribuído pelo PDS Geosciences Node.
- Pasta: https://pds-geosciences.wustl.edu/lro/lro-l-lola-3-rdr-v1/lrolol_1xxx/data/lola_gdr/polar/img/
- Arquivos usados (ficam em `data-raw/lola/`, fora do git, 232 MB no total):
  - `ldem_80s_80m.img` + `.lbl` — 80 m/pixel, de 80°S ao polo (116 MB)
  - `ldem_75s_120m.img` + `.lbl` — 120 m/pixel, de 75°S ao polo (116 MB), para o terreno distante
- Conferência dos dados: a altitude que lemos na posição do IM-1 (2.593 m) bate com a publicada pela LROC (2.579 m).
- Crédito sugerido: *LOLA data: NASA/GSFC/MIT, LRO LOLA Science Team, via PDS Geosciences Node.*

## 3. Sites e coordenadas
| Site | Lat, Lon (E) | O que o ponto representa | Fonte |
|---|---|---|---|
| Peak near Shackleton | −88,8 / 124,7 | Centro do mosaico LROC da região candidata Artemis III | https://data.lroc.im-ldi.com/lroc/view_rdr/NAC_ROI_SHKLTNPKLO1 |
| de Gerlache Rim | −88,5 / 293,3 | Centro do mosaico LROC da região candidata | https://data.lroc.im-ldi.com/lroc/view_rdr/NAC_ROI_DEGERRIMLO1 |
| Haworth | −86,7 / 336,3 | Centro do mosaico LROC da região candidata | https://data.lroc.im-ldi.com/lroc/view_rdr/NAC_ROI_HAWORTH_LO1 |
| Malapert Massif | −86,0 / 0,3 | Centro do mosaico LROC da região candidata | https://data.lroc.im-ldi.com/lroc/view_rdr/NAC_ROI_MALAPERTLO1 |
| Nobile Rim 1 / Mons Mouton | −85,4 / 35,3 | Centro do mosaico LROC "Nobile Rim 1 and Mons Mouton (Leibnitz Beta Plateau)" | https://data.lroc.im-ldi.com/lroc/view_rdr/NAC_ROI_MTMOUTONLO1 |
| Peak near Cabeus B | −83,6 / 291,2 | Centro do mosaico LROC da região candidata | https://data.lroc.im-ldi.com/lroc/view_rdr/NAC_ROI_CABEUSPKLOB |
| IM-2 Athena target (Mons Mouton) | −84,78 / 29,13 | Local de pouso pretendido da missão CLPS IM-2 | https://www.lroc.asu.edu/images/1401 |
| IM-1 Odysseus (Malapert A) | −80,13 / 1,44 | Posição real do módulo, localizada em imagens LROC | https://www.lroc.asu.edu/images/1360 |

Todas as 8 estão marcadas `coordStatus: "verified"` em `data/sites.json` (nenhuma "não verificada").

**Atenção (limite honesto):** nas 6 regiões candidatas Artemis III o ponto é o **centro do mosaico de imagens** da região (precisão de 0,1°, cerca de 3 km), não um ponto de pouso oficial. A NASA não publica um ponto único por região (cada região tem ~15 × 15 km).

Fontes de contexto (nomes e listas, não usadas para cálculo):
- USGS Gazetteer of Planetary Nomenclature — Shackleton: https://planetarynames.wr.usgs.gov/Feature/5450 (centro −89,67 / 129,78); Mons Malapert: https://planetarynames.wr.usgs.gov/Feature/16338 (centro −85,98 / −1,67).
- NASA SVS, "Artemis III Landing Region Candidates" (13 regiões, 2022): https://svs.gsfc.nasa.gov/5013
- NASA NTRS, "Artemis III Site Selection Update: Downselection From Thirteen to Nine Candidate Regions": https://ntrs.nasa.gov/citations/20250011660
- LROC, "Malapert Massif": https://lroc.im-ldi.com/images/1294

Crédito das páginas LROC: NASA/GSFC/Arizona State University.

## 4. Recursos oficiais do desafio
- **JPL Horizons** — https://ssd.jpl.nasa.gov/horizons/ — fonte dos dados e da validação (acima).
- **LROC Quickmap** — https://quickmap.lroc.asu.edu/ — indicado para conferência visual do local e do terreno.
- **Moon Trek** — https://trek.nasa.gov/moon/ — idem.
- **Situação nesta etapa:** a conferência visual site a site no Quickmap/Moon Trek **não foi feita** (as coordenadas foram conferidas nas páginas da LROC/USGS e o terreno foi conferido numericamente contra a altitude publicada do IM-1 e a forma da cratera Shackleton). O link "abrir no Quickmap" por site **não foi incluído**: o formato do endereço do Quickmap não é simples de montar e verificar. Fica como pendência opcional.

## 5. Constantes
- Raio de referência da Lua: 1.737,4 km (o mesmo do LOLA e do Horizons).
- Raio do Sol 695.700 km; raio equatorial da Terra 6.378,137 km (para o tamanho aparente dos discos).
- Mês sinódico médio: 29,530588853 dias (botão "+1 ciclo lunar").

## 6. Elementos visuais da interface (Etapa 4)
- **Globo do seletor de sites:** desenhado pelo próprio app (esfera sombreada + grade de latitude/longitude). Não usa foto nem textura da Lua, portanto não há imagem de terceiros a creditar. O lado iluminado vem do ponto sub-solar do JPL Horizons (seção 1).
- **Campo de estrelas:** ilustrativo, gerado pelo app.
- **Fonte tipográfica:** Sora, licença SIL Open Font License, distribuída pelo pacote `@fontsource-variable/sora`.
- **Links para as ferramentas oficiais** (Quickmap, Moon Trek, JPL Horizons) aparecem em "About the data" na tela.
