# <img src="assets/icon.png" width="42" alt=""> ViewportDelta

**[Try the interactive demo](https://teamninja999.github.io/ViewportDelta/) · [Windows installer](https://github.com/TeamNinja999/ViewportDelta/releases/download/v0.4.0/ViewportDelta-0.4.0-Windows-x64.msi) · [Portable ZIP](https://github.com/TeamNinja999/ViewportDelta/releases/download/v0.4.0/ViewportDelta-0.4.0-Portable-x64.zip)**

Compare two versions of a web page across screen sizes, browsers and themes. Drag a slider to inspect changed pixels and see which layout problems appeared, persisted or disappeared. ViewportDelta runs locally and saves a self-contained HTML report.

[![At 480px the baseline shows a boarding pass button. The new bug hides it behind a gate update.](assets/preview.jpg)](https://teamninja999.github.io/ViewportDelta/)

### Try it in 30 seconds

Open the [sample report](https://teamninja999.github.io/ViewportDelta/) and drag the slider at **480px**. A gate notice covers the boarding pass button. Select **481px** to see the problem disappear. At **768px**, switch between light and dark to find the theme-specific regression.

<details><summary>See the interactive report</summary>

![Screenshot of the comparison report with browser controls and layout findings](assets/report.png)

</details>

## Windows desktop

Use the **Windows x64 MSI** to install for your account, or extract the entire **portable ZIP** and open `ViewportDelta.exe`. Both include Node.js. Use a Windows PC with .NET Framework 4.8 and Chrome or Edge. For other engines, select **Get Firefox + WebKit** to download the matching Playwright builds. The builds are unsigned. [Release notes and SHA-256 checksums](https://github.com/TeamNinja999/ViewportDelta/releases/latest) are available on GitHub.

![ViewportDelta on Windows comparing two versions of the Node.js documentation](assets/desktop.png)

1. Click **Load example** or enter two trusted web addresses or local HTML files.
2. Choose browsers, color schemes and widths. Start with Chromium and one or two widths for a quick run.
3. Click **Compare pages** and **Open report**. Switch between the slider, difference view and original screenshots.
4. Use **Save baseline** to capture a named reference, then **Use baseline** for future comparisons. **History** opens your local reports.

Both desktop editions keep screenshots and baselines under `%LOCALAPPDATA%\ViewportDelta\.viewportdelta` after closing or uninstalling. Review before sharing. The CLI also supports ignore regions, JSON output and failure policies. See the [desktop build guide](desktop/README.md).

## Run the CLI

Use Node.js 22+ and Chrome or Edge. If neither browser is available, run `npx playwright install chromium` after installing dependencies.

```sh
npm ci
npm test
npm run demo
```

Open `reports/demo.html`. Select 480px and slide across the boarding pass. A new notice covers the button. At 390px it sits below the button, so the pixels change without a new finding. At 481px the pages match. Select Difference for a pink pixel map or 1:1 for the original scale.

Output files are never overwritten. For another run choose a different path:

```sh
node src/cli.js compare examples/before.html examples/after.html --smart --widths 390,768 --report reports/smart.html --json reports/smart.json
```

The demo page changes intentionally. Exit 1 indicates a new layout finding. Use `--fail-on visual` to fail on any detected pixel change, or `--fail-on never` to report only. Exit 2 indicates a usage or capture error. Exit 0 means the chosen failure condition was not met.

## Browsers and dark mode

The default is one Chromium run with a light color preference. Choose a single browser, a comma-separated list or `all`. Select `light`, `dark` or `both` with `--theme`.

```sh
npx playwright install firefox webkit
npm run test:browsers
npm run demo:browsers
```

Open `reports/browsers.html`. At 768px the candidate's dark tablet layout covers the boarding pass button in all three engines. Switch to light or select 1280px to see the clean controls. Each browser and theme has a button. Switching keeps the current width if available. The report opens on a new finding first, then a visual change if there are no new findings.

```sh
node src/cli.js compare examples/before.html examples/after.html --browsers firefox,webkit --theme dark --widths 768
node src/cli.js baseline trip examples/before.html --browsers all --theme both --widths 768,1280
node src/cli.js compare --baseline trip examples/after.html --json trip.json
```

- Each browser and theme combination runs in sequence. The two sides always use the same engine and color preference. Three engines and two themes multiply the number of checks and the size of reports. Start with one or two widths.
- Chromium tries installed Chrome, Edge, then Playwright Chromium. Firefox and WebKit use Playwright builds. WebKit provides engine coverage only. It cannot certify Safari or iOS behavior.
- Dark mode requests `prefers-color-scheme: dark`. Sites that use their own toggle may look identical in both runs.
- A finding in any combination can trigger exit 1. A failed capture returns 2. Single-profile JSON keeps its existing shape with added `engine` and `theme` fields. Multiple profiles are grouped in a `profiles` array. History counts each tested width in each profile.

## Local baselines and history

From the same project directory, create a named reference and compare against it later. The reference page can then be offline.

```sh
node src/cli.js baseline boarding examples/before.html --widths 390,480,481 --ignore "#notice"
node src/cli.js compare --baseline boarding examples/after.html
node src/cli.js history
```

Open the printed history path. At 480px, the notice hides the button. The masked pixels do not count, but the blocked control still causes exit 1. Use **Difference** to see striped excluded areas.

- **Baseline files** live in `.viewportdelta/baselines`. Choose a new name for each reference. Browsers, themes, widths (including smart discoveries), height, wait and CSS selectors are frozen at capture. Phase 2 files replay in Chromium light mode. A new comparison visits only the candidate, so new breakpoints cannot be added to an old reference. Compare two live pages to rediscover both sets.
- **Ignore regions**: repeat `--ignore ".clock"` when capturing a baseline or comparing two live pages. Each selector masks the union of its matching rectangles in both views. An absent selector contributes no rectangle. For any comparison, add `--ignore-box 0,0,300,60` for a fixed viewport region (x, y, width, height in pixels). Overlaps count once. The percent uses only unmasked pixels. Full-screen masks are rejected.
- **History**: completed comparisons, including those with findings, save a standalone HTML report and a summary in `.viewportdelta/history`. Run `node src/cli.js history` to rebuild the index. An explicit `--report` saves an extra copy. Use `--no-history` for a standalone report only. Delete a run's HTML and matching JSON to remove it, then rebuild the index.
- **Privacy**: ignores affect pixel scoring only. Original screenshots are still visible. History and baselines remain on disk until removed. Keep these files private and out of Git.

## Compare your project

Pass two trusted URLs, HTML files or directories with an index.html. For example, with two local development servers already running:

```sh
node src/cli.js compare http://localhost:3000 http://localhost:3001 --widths 390,768,1440 --height 800 --wait 500 --report reports/review.html
```

- **Smart mode** merges both pages' pixel-based breakpoints discovered at the smallest base width. LayoutProof selects up to 12 boundaries per page. Firefox and WebKit read accessible CSS rules and warn about unreadable sheets, including some cross-origin and local files. Set explicit widths to ensure matching coverage.
- **Visual changes** use PNGs at device scale 1 and Pixelmatch with anti-alias filtering. Lower `--threshold` from 0.1 to increase sensitivity. The percentage covers the visible viewport, not the entire scrollable page.
- **Layout changes** match the same width, rule, CSS selector and related selector. Selectors can drift after DOM edits. A change to an existing finding's severity or size does not create a new finding. Review warnings before treating them as defects.
- **Privacy**: the two pages load with separate fresh browser contexts. Reports embed screenshots, paths and selectors. Inspect them before sharing. Use trusted test data. Live ads, changing text or loading times may affect comparisons.
- **Scope** covers the initial page state in desktop engines at varying viewport sizes. ViewportDelta uses the detector and breakpoint planner from [LayoutProof](https://github.com/TeamNinja999/LayoutProof) 0.4.0. Review the internal import paths before upgrading.

## Field comparisons

### Windows desktop

The extracted Windows packages compared these public open-source projects in light and dark modes at 390 and 1280 × 800, with a 300 ms wait. Each row covers the linked pages only.

| Pages | Package | Engines | Checks | Visually changed | New findings |
| --- | --- | --- | ---: | ---: | ---: |
| Python asyncio [3.13](https://docs.python.org/3.13/library/asyncio.html) → [3.14](https://docs.python.org/3.14/library/asyncio.html) | ZIP | Chromium, Firefox, WebKit | 12 | 12 | 0 |
| Django docs [5.2](https://docs.djangoproject.com/en/5.2/) → [6.0](https://docs.djangoproject.com/en/6.0/) | MSI | Chromium | 4 | 4 | 0 |
| Node.js file system [22](https://nodejs.org/docs/latest-v22.x/api/fs.html) → [24](https://nodejs.org/docs/latest-v24.x/api/fs.html) | ZIP | Firefox | 4 | 4 | 0 |
| Bootstrap album [5.2](https://getbootstrap.com/docs/5.2/examples/album/) → [5.3](https://getbootstrap.com/docs/5.3/examples/album/) | MSI | WebKit | 4 | 4 | 0 |
| [TodoMVC React](https://todomvc.com/examples/react/dist/) → same page | ZIP | Chromium | 4 | 0 | 0 |

Django had 18 matching warning occurrences across the four checks. The demo's deliberately covered button produced three new finding occurrences in each package. A same-page baseline replay gave zero changed pixels in both packages.

### CLI and browser coverage

Chrome 158, Firefox 162 and WebKit 27.2 on Windows, light and dark preferences, 390 and 1280 × 800. Each row compares the same engine and theme on each side.

| Comparison | Checks | Visually changed | New findings |
| --- | ---: | ---: | ---: |
| RatioKit, ReadmeProof, CodeFrame, RepoTree and PaletteLab against themselves | 60 | 0 | 0 |
| ImageDiet against itself, 1 second wait | 12 | 1 | 0 |
| Swagger UI 5.11.0 → 5.17.14 | 12 | 0 | 0 |
| Python asyncio docs 3.13 → 3.14 | 12 | 12 | 0 |

ImageDiet initially varied in two Chromium dark captures with a 200 ms wait. At 1 second, 23 pixels still differed at 390px (0.007%). Same-page repeats measure capture stability. Version comparisons and the intentional dark-mode example exercise change detection.

### Earlier Chromium comparisons

Chrome 158.0.8127.108, 390/768/1440 × 800, threshold 0.1. Values show the percentage of changed screenshot pixels. These checks sampled specific views of each project, not entire websites.

| Before → after | 390 | 768 | 1440 | New layout findings |
| --- | ---: | ---: | ---: | ---: |
| Python asyncio docs 3.13 → 3.14 | 1.554% | 2.282% | 0.696% | 0 |
| Django docs 5.2 → 6.0 | 0.013% | 0.091% | 0.104% | 0 |
| Node.js file system docs 22 → 24 | 0.067% | 0.375% | 0.720% | 0 |
| Local Swagger UI 5.11.0 → 5.17.14 | 0% | 0% | 0% | 0 |
| Python asyncio 3.14 → same page | 0% | 0% | 0% | 0 |

Django had 5, 4 and 4 matching warnings at the respective widths. The same-page control returned zero changed pixels. The supplied offline reports include each input address. Public documentation can change after capture.

Optional local Swagger UI fixture, with identical 100-operation sample data and no API calls:

```sh
npm install --prefix reports/swagger-fixture --ignore-scripts old-ui@npm:swagger-ui-dist@5.11.0 new-ui@npm:swagger-ui-dist@5.17.14
node test/swagger-fixture.js
node src/cli.js compare reports/swagger-fixture/Swagger-5.11.0.html reports/swagger-fixture/Swagger-5.17.14.html --wait 500 --widths 390,768,1440 --report reports/swagger.html
```


## Contributing

Run `npm ci` and `npm test` before submitting a change. Use `npm run test:browsers` to check all engines. To rebuild the Pages demo with the included sample, run `npm run demo:pages` after installing the browsers. Share a minimal reproduction, browser, theme and width when reporting an issue. Remove private information from any screenshots you attach.

## License

[MIT](LICENSE). Third-party dependencies retain their own licenses.
