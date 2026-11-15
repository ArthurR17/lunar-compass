# Sources and credits — Lunar Compass

Every data source and coordinate used in the project. Consulted 2026-11-14 and 2026-11-15.
Project rule: **no coordinate is made up.** Each site points to the page its numbers were copied from.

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
- **Site picker globe:** drawn by the app itself (shaded sphere plus a latitude/longitude grid). It uses no photograph or texture of the Moon, so there is no third-party image to credit. The lit side comes from the sub-solar point of JPL Horizons (section 1).
- **Star field:** illustrative, generated by the app.
- **Typeface:** Sora, SIL Open Font License, distributed by the `@fontsource-variable/sora` package.
- **Links to the official tools** (Quickmap, Moon Trek, JPL Horizons) appear in "About the data" on screen.

## 7. Custom point
- **Reduced terrain model** (`public/terrain/south-240m.bin` + `.json`, 29.1 MB): built by `scripts/build-reduced-terrain.mjs` from LOLA `LDEM_75S_120M` (section 2), averaging blocks of 2 × 2 pixels (240 m per pixel, from 75°S to the pole). It is downloaded only when the user picks a custom point inside the south polar cap.
- **Measured accuracy** against the 80 m horizons of the 8 sites (`npx vite-node scripts/eval-reduced-terrain.ts`): mean horizon difference 0.18° (worst direction 1.7°); mean error of 1.8 percentage points of the year in sunlight time and 8 h of sunlight in a 14-day mission. Worst case: Malapert Massif (101 h with full resolution against 162 h with the model). On smooth terrain (IM-2, Haworth, de Gerlache, Nobile) the difference is 0 to 1 h.
- **High-Sun test location, Apollo 11**: lunar module at 0.67416° N, 23.47314° E. Source: NASA NSSDC, "Lunar Landing Sites" (coordinates derived from LRO images; Wagner et al., Icarus 283, 2017), https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_sites.html. Used only for testing; it is not in the site list.
- **JPL Horizons check** for that point at 2027-03-01 12:00 UTC: Sun −34.04° elevation and 271° azimuth, Earth 69.32° and 284°; the app shows the same values.

## 8. "Why?" notes (Explorer mode)
Every number in the three notes comes from the engine over the 13 months of data and is checked by `tests/app/whyNotes.test.ts`:
- Highest Sun between 2.8° and 7.9° at the 7 sites south of 83°S. "About 1.5° exactly at the pole" is the tilt of the Moon's axis to the ecliptic (about 1.54°).
- Longest continuous darkness of 16.7 to 27.5 days across the 8 sites.
- About 29.5 days: mean synodic month (29.530588853 days, section 5 of this file).
- IM-2 versus Nobile Rim 1: 24.7 km between the LROC coordinates (section 3); 336 h versus 116 h of sunlight in 14 days from the IM-2 sunrise of 15 Nov 2026 11:15 UTC; a one-week delay: 336 h → 198 h.
