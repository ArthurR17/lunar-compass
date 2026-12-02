# Lunar Compass

[Open the live demo](https://arthurr17.github.io/lunar-compass/) · [Leia em português](README.pt-BR.md) · [Sources and methods](docs/SOURCES.md)

Lunar Compass is a browser simulator for exploring sunlight and direct line of sight to Earth from the lunar south pole. Look across the terrain, follow the next sunrise or Earthset, and compare what happens if a mission lands at another site or on another date.

Built by **Arthur Santos** and **Cauê Waitman** of [Azimoon](https://www.spaceappschallenge.org/2026/find-a-team/azimoon/) for the 2026 NASA Space Apps Challenge, [Lunar Landing Site Navigator](https://www.spaceappschallenge.org/2026/challenges/lunar-landing-site-navigator/). It serves mission planners exploring scenarios, educators and anyone curious about the Moon.

![Lunar Compass comparing sunlight and Earth visibility for two landing sites](docs/images/lunar-compass.png)

## Explore a mission

1. Open **Time**, choose **Featured moment**, pause the simulation and jump to **Next sunrise**.
2. Open **Mission** and choose **Compare sites** to see how sunlight, Earth visibility and the longest darkness differ over the same mission window.
3. Use **+1 week** to test a delay at the same site. Open **Report** to save the snapshot as HTML, CSV or JSON. The HTML report can be printed to PDF.

The app includes eight curated sites, custom lunar coordinates, a Sun and Earth timeline, camera controls, and English and Brazilian Portuguese. **Settings → Experimental** adds an optional NASA Earth basemap and textured lunar terrain with adjustable solar lighting and shadows. The experimental views load their assets on demand. A 2D terrain view is available on browsers without WebGL 2.

## Run locally

Use Node.js **22.12+ in the 22 series**, **24 LTS**, or **26+**. The commands below start from the integration branch containing v1.3.0.

```sh
git clone --branch main-interface-fixes https://github.com/ArthurR17/lunar-compass.git
cd lunar-compass
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173). The build and tests run with the data already in the repository. The app needs no API key or backend.

```sh
npm test
npm run report
npm run build
npm run preview
```

Serve `dist/` over HTTP for a production deployment. The GitHub Actions workflow verifies the integration branch and deploys GitHub Pages from `main`. The live demo follows `main`.

## Data and limits

- The bundled NASA/JPL Horizons ephemeris runs from **14 November 2026 through 15 December 2027 UTC**. The simulation uses the available data interval.
- Visibility windows use the center of the solar or terrestrial disc above the local terrain horizon for an observer 2 m above the ground. The model estimates line of sight and sunlight availability. Eclipses, power generation and radio-link budgets are outside its scope.
- Curated site horizons use NASA LRO LOLA elevation. Custom points start with a geometric horizon and can use the 240 m terrain model near the south pole. The experimental graphics add illustrative surface detail. See [sources, validation and data rebuild instructions](docs/SOURCES.md).
- The app stores preferences and the last custom coordinates in browser storage. Simulation and report export run locally in the browser.

## Contribute

[Open an issue](https://github.com/ArthurR17/lunar-compass/issues/new) for a bug, a data correction or a feature idea. For rendering issues, include the browser, site, simulation time, field of view and selected quality levels. See [contributing](CONTRIBUTING.md) and the [security policy](SECURITY.md).

The original project code and documentation use the [MIT License](LICENSE). NASA imagery and datasets and the Sora font retain their respective terms and credits. Lunar Compass is an independent team project.
