# Contributing to Lunar Compass

Issues are welcome in English or Brazilian Portuguese. Include the browser and app version. For a discrepancy in the sky or visibility, include the lunar latitude and longitude, UTC simulation time, and the relevant terrain and camera settings. Link to the original dataset when reporting a data issue.

Base changes on [main-interface-fixes](https://github.com/ArthurR17/lunar-compass/tree/main-interface-fixes). Run `npm ci`, `npm test` and `npm run build` before opening a pull request.

- Keep scientific calculations in `src/engine`, application logic in `src/app` and presentation in `src/ui`.
- Include a source and coordinate convention for changes to landing sites, ephemeris or elevation. Put raw downloads in the ignored `data-raw/` folder. [See how the published data is produced](docs/SOURCES.md).
- Include a screenshot for interface changes. Check English and Brazilian Portuguese when adding user-facing text.
- For a vulnerability, use the [security policy](SECURITY.md).
