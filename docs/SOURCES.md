# Sources and credits — Lunar Compass

Scientific data, imagery and coordinate sources for Lunar Compass. Each catalog position links to its source and describes what the coordinates represent.

## Attribution and reuse

The [MIT License](../LICENSE) covers the original Lunar Compass code and documentation. NASA/JPL and LRO data and NASA imagery retain their source terms and credits. See [NASA's media usage guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/) when reusing images. Sora is distributed under the [SIL Open Font License](../public/OFL-Sora.txt), which accompanies the font in the production build. Lunar Compass is a team project for NASA Space Apps 2026.

## Experimental Earth imagery

- Surface imagery: [NASA Earth Observatory, Blue Marble Next Generation, December 2004](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-map/#december). The global [5400 × 2700 JPEG](https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-base/december/world.200412.3x5400x2700.jpg) is resized to a 2048 × 1024 WebP. It is a historical surface composite without clouds at the selected simulation time.
- Orientation and solar illumination: [NASA/JPL NAIF SPICE generic kernels](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/). The hourly table covers the same UTC interval as the site's Horizons ephemeris. Each sample stores a rotation from lunar mean Earth coordinates (`MOON_ME`) to terrestrial coordinates (`ITRF93`) and the Earth-to-Sun direction. Earth rotation and illumination are evaluated at the light emission time. Earth orientation uses the higher precision solution where available and the prediction beyond it.
- The disc is a spherical approximation. Its direction and angular radius use the existing topocentric calculation and the renderer preserves the existing terrain mask. The image represents geographical orientation, the illuminated hemisphere and the position of the terminator. It does not model weather, current clouds, atmosphere, city lights or eclipses. The simulated date and time are used in UTC internally regardless of the display time zone.

To rebuild the optional assets, place the original JPEG and the following kernels in one local directory:

- [naif0012.tls](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/lsk/naif0012.tls)
- [de440s.bsp](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/de440s.bsp)
- [moon_pa_de440_200625.bpc](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/moon_pa_de440_200625.bpc)
- [moon_de440_250416.tf](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/fk/satellites/moon_de440_250416.tf)
- [earth_2026_260806_2126_predict.bpc](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/earth_2026_260806_2126_predict.bpc)
- [earth_000101_270212_261116.bpc](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/earth_000101_270212_261116.bpc)

Install `spiceypy` and `Pillow` in a Python environment and run `python scripts/build-earth-portrait.py /path/to/inputs`. The browser fetches the generated files from `public/earth-portrait/` only when the experimental setting is enabled.

## Experimental lunar surface

- Color: the [CGI Moon Kit](https://svs.gsfc.nasa.gov/4720/) from NASA Goddard's Scientific Visualization Studio. The [2025 color map at 4096 × 2048](https://svs.gsfc.nasa.gov/vis/a000000/a004700/a004720/lroc_color_16bit_srgb_4k.tif) combines LROC WAC observations with laser reflectance data at polar latitudes. The same geographic mosaic supplies the landing site globe and the ground colors in the sky view.
- Elevation: [LRO LOLA south polar grids from NASA PDS](https://pds-geosciences.wustl.edu/lro/lro-l-lola-3-rdr-v1/lrolol_1xxx/data/lola_gdr/polar/img/), reduced to 240 m in `public/terrain/`, with the CGI Moon Kit [global LOLA grid](https://svs.gsfc.nasa.gov/vis/a000000/a004700/a004720/ldem_4.tif) as fallback. The global grid has a spacing of 0.25° (about 7.6 km north–south). The renderer samples visible ground from a point 2 m above the DEM.
- With Realistic lighting, the renderer can load a local 80 m LOLA crop around the selected site, when covered by a crop. The crops extend about 32 km from curated sites and blend into the 240 m model at their borders. Rebuild them from the original LOLA data with `node scripts/build-lunar-detail.mjs`. These files affect the visual terrain only.
- The 240 m polar model is used for observers at 75° S and farther south. The global model also enables the view outside the polar cap. The panorama has more samples near the horizon, where its ridge material follows the finer catalog skyline. On devices with WebGL 2, the distant material is sampled at the viewport's pixel density using the distance of each visible surface. Nearby ground uses a local terrain mesh, fine material detail and partly buried rock meshes. The optional real-time lighting shades slopes with the simulated solar direction and uses the nearby rocks to cast shadows in the WebGL view.
- Realistic shadow quality uses a fine depth map for nearby terrain and rocks. With Realistic lighting, a second map extends cast shadows along the detailed terrain mesh, which reaches 2.4 km from the observer. The maps blend in their overlap. The filter estimates the umbra and penumbra from blocker depth and the apparent solar radius, following the [percentage-closer soft shadows method](https://developer.download.nvidia.com/shaderlibrary/docs/shadow_PCSS.pdf) with an orthographic projection. Beyond the mesh, the panorama uses LOLA slope shading and world-space material detail projected onto the measured surface. Stones and small surface features are illustrative, so their cast shadows are visual estimates.
- Realistic solar lighting uses an approximate [Lunar-Lambert reflectance model](https://isis.astrogeology.usgs.gov/8.1.0/Application/presentation/PrinterFriendly/photemplate/photemplate.html), inverse-square solar irradiance and simplified near-field reflections. The display compresses highlights to retain texture, and a narrow bloom at the solar disc represents the camera response. The lunar sky stays airless, consistent with [NASA exterior lighting guidance](https://ntrs.nasa.gov/api/citations/20240016463/downloads/1-3-25%2020240016463.pdf?attachment=true).
- Fine soil detail is derived from a crop of [NASA Apollo 11 photo AS11-40-5878](https://images.nasa.gov/details/as11-40-5878), credited to NASA and Buzz Aldrin. The crop excludes the bootprint and reticle marks. Large lighting differences are removed before the texture is tiled. With Realistic illumination, the local mesh models partly buried angular fragments and shallow pits. Material texture and small changes in surface normals reproduce coarse aggregates beside fine powder. These details are illustrative, guided by [Apollo and Luna sample observations](https://www.lpi.usra.edu/publications/books/lunar_sourcebook/pdf/Chapter09.pdf). The local mesh follows the LOLA elevations and the distant terrain keeps its measured silhouette.
- The scenery uses true angular proportions and preserves the measured skyline and the horizon used for mission calculations. At points where analysis uses a geometric horizon, the experimental skyline is a visual aid. The existing disc scale remains adjustable in Sky view.

To rebuild the optional assets, place both TIFF files and the [original Apollo photo](https://images-assets.nasa.gov/image/as11-40-5878/as11-40-5878~orig.jpg) (named `as11-40-5878.jpg`) in one folder. Run `python scripts/build-lunar-surface.py /path/to/inputs` with a current Pillow installation. Only enabling the feature loads the textures and starts the terrain renderer.

## 1. Sun and Earth positions (ephemeris)
- **NASA/JPL Horizons**, https://ssd.jpl.nasa.gov/horizons/ (API: https://ssd-api.jpl.nasa.gov/doc/horizons.html). DE441 ephemeris.
- What we downloaded (`scripts/fetch-ephemeris.mjs`): target Moon (301), observer at the Earth's center (500@399), hourly from 2026-11-14 to 2027-12-15, quantities 14 (sub-Earth point), 15 (sub-solar point), 19 and 20 (distances). Frame `MOON_ME`, east longitude positive.
- Result: `public/data/ephemeris.json` (503 KB). From it the engine computes the sky at any point on the Moon.
- **Independent validation** (`scripts/fetch-validation.mjs`): we asked Horizons for the azimuth and elevation of the Sun and the Earth as seen by an observer on the lunar surface (CENTER=coord@301) at 3 sites, 179 instants each, across the 13 months. Largest difference from our engine: **0.0008° in elevation and 0.006° in azimuth** (1,074 samples). File: `tests/fixtures/horizons-topocentric.json`.

## 2. Terrain (real horizon)
- **LRO LOLA Gridded Data Records**, data set `LRO-L-LOLA-4-GDR-V1.0`, product version V2.0, produced by NASA Goddard Space Flight Center, distributed by the PDS Geosciences Node.
- Folder: https://pds-geosciences.wustl.edu/lro/lro-l-lola-3-rdr-v1/lrolol_1xxx/data/lola_gdr/polar/img/
- Files used (kept in `data-raw/lola/`, outside git, 232 MB in total):
  - `ldem_80s_80m.img` + `.lbl`: 80 m/pixel, from 80°S to the pole (116 MB)
  - `ldem_75s_120m.img` + `.lbl`: 120 m/pixel, from 75°S to the pole (116 MB), used for distant terrain
- Sanity check: the elevation we read at the IM-1 position (2,593 m) matches the one published by LROC (2,579 m).
- Suggested credit: *LOLA data: NASA/GSFC/MIT, LRO LOLA Science Team, via the PDS Geosciences Node.*

## 3. Sites and coordinates
| Site | Lat, Lon (E) | What the point represents | Source |
|---|---|---|---|
| Peak near Shackleton | −88.8 / 124.7 | Center of the LROC mosaic of the Artemis III candidate region | https://data.lroc.im-ldi.com/lroc/view_rdr/NAC_ROI_SHKLTNPKLO1 |
| de Gerlache Rim | −88.5 / 293.3 | Center of the LROC mosaic of the candidate region | https://data.lroc.im-ldi.com/lroc/view_rdr/NAC_ROI_DEGERRIMLO1 |
| Haworth | −86.7 / 336.3 | Center of the LROC mosaic of the candidate region | https://data.lroc.im-ldi.com/lroc/view_rdr/NAC_ROI_HAWORTH_LO1 |
| Malapert Massif | −86.0 / 0.3 | Center of the LROC mosaic of the candidate region | https://data.lroc.im-ldi.com/lroc/view_rdr/NAC_ROI_MALAPERTLO1 |
| Nobile Rim 1 / Mons Mouton | −85.4 / 35.3 | Center of the LROC mosaic "Nobile Rim 1 and Mons Mouton (Leibnitz Beta Plateau)" | https://data.lroc.im-ldi.com/lroc/view_rdr/NAC_ROI_MTMOUTONLO1 |
| Peak near Cabeus B | −83.6 / 291.2 | Center of the LROC mosaic of the candidate region | https://data.lroc.im-ldi.com/lroc/view_rdr/NAC_ROI_CABEUSPKLOB |
| IM-2 Athena target (Mons Mouton) | −84.78 / 29.13 | Intended landing site of the CLPS IM-2 mission | https://www.lroc.asu.edu/images/1401 |
| IM-1 Odysseus (Malapert A) | −80.13 / 1.44 | Actual position of the lander, located in LROC images | https://www.lroc.asu.edu/images/1360 |

All 8 are marked `coordStatus: "verified"` in `data/sites.json` (none is "unverified").

**Honest limit:** for the 6 Artemis III candidate regions the point is the **center of the image mosaic** of the region (0.1° precision, about 3 km), not an official landing point. NASA does not publish a single point per region (each region is about 15 × 15 km).

Context sources (names and lists, not used for calculation):
- USGS Gazetteer of Planetary Nomenclature: Shackleton https://planetarynames.wr.usgs.gov/Feature/5450 (center −89.67 / 129.78); Mons Malapert https://planetarynames.wr.usgs.gov/Feature/16338 (center −85.98 / −1.67).
- NASA SVS, "Artemis III Landing Region Candidates" (13 regions, 2022): https://svs.gsfc.nasa.gov/5013
- NASA NTRS, "Artemis III Site Selection Update: Downselection From Thirteen to Nine Candidate Regions": https://ntrs.nasa.gov/citations/20250011660
- LROC, "Malapert Massif": https://lroc.im-ldi.com/images/1294

Credit for the LROC pages: NASA/GSFC/Arizona State University.

## 4. Official tools recommended by the challenge
- **JPL Horizons**, https://ssd.jpl.nasa.gov/horizons/: source of the data and of the validation (above).
- **LROC Quickmap**, https://quickmap.lroc.asu.edu/: recommended for visual inspection of a site and its terrain.
- **NASA Moon Trek**, https://trek.nasa.gov/moon/: same.
- Limit: a site-by-site visual check in Quickmap or Moon Trek was **not done**. Coordinates were checked on the LROC and USGS pages, and the terrain was checked numerically against the published IM-1 elevation and the shape of Shackleton crater. The app links to the tools from "About the data" but has no per-site Quickmap link.

## 5. Constants
- Reference radius of the Moon: 1,737.4 km (the same as LOLA and Horizons).
- Sun radius 695,700 km; equatorial radius of the Earth 6,378.137 km (for the apparent size of the discs).
- Mean synodic month: 29.530588853 days (the "+1 lunar cycle" button).

## 6. Interface elements
- **Site picker globe:** the default view is a shaded sphere with a latitude and longitude grid. Its illumination follows the JPL Horizons sub-solar point. The optional textured view uses the CGI Moon Kit map credited above.
- **Star field:** illustrative, generated by the app.
- **Typeface:** Sora, SIL Open Font License, distributed by the `@fontsource-variable/sora` package.
- **Links to the official tools** (Quickmap, Moon Trek, JPL Horizons) appear in "About the data" on screen.

## 7. Custom point
- **Reduced terrain model** (`public/terrain/south-240m.bin` + `.json`, 29.1 MB): built from LOLA `LDEM_75S_120M` (section 2), averaging blocks of 2 × 2 pixels (240 m per pixel, from 75°S to the pole). Rebuild with `node scripts/build-reduced-terrain.mjs`. The browser loads it when a polar custom point needs a horizon or when the optional lunar renderer needs polar elevation.
- **Measured accuracy** against the 80 m horizons of the 8 sites (`npm run data:evaluate-terrain`): mean horizon difference 0.18° (worst direction 1.7°). Mean error was 1.8 percentage points of the year in sunlight time and 8 h of sunlight in a 14-day mission. Worst case: Malapert Massif (101 h with full resolution against 162 h with the model). On smooth terrain (IM-2, Haworth, de Gerlache, Nobile) the difference is 0 to 1 h.
- **High-Sun test location, Apollo 11**: lunar module at 0.67416° N, 23.47314° E. Source: NASA NSSDC, "Lunar Landing Sites" (coordinates derived from LRO images; Wagner et al., Icarus 283, 2017), https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_sites.html. Used only for testing; it is not in the site list.
- **JPL Horizons check** for that point at 2027-03-01 12:00 UTC: Sun −34.04° elevation and 271° azimuth, Earth 69.32° and 284°; the app shows the same values.

## 8. "Why?" notes (Explorer mode)
Every number in the three notes comes from the engine over the 13 months of data and is checked by `tests/app/whyNotes.test.ts`:
- Highest Sun between 2.8° and 7.9° at the 7 sites south of 83°S. "About 1.5° exactly at the pole" is the tilt of the Moon's axis to the ecliptic (about 1.54°).
- Longest continuous darkness of 16.7 to 27.5 days across the 8 sites.
- About 29.5 days: mean synodic month (29.530588853 days, section 5 of this file).
- IM-2 versus Nobile Rim 1: 24.7 km between the LROC coordinates (section 3); 336 h versus 116 h of sunlight in 14 days from the IM-2 sunrise of 15 Nov 2026 11:15 UTC; a one-week delay: 336 h → 198 h.

## Rebuild core data

The runtime data and validation fixtures are checked in. With the original inputs described above, run `npm run data:ephemeris` and `npm run data:validation` to query Horizons, and `npm run data:horizon` to rebuild the catalog horizons from the raw LOLA grids.
