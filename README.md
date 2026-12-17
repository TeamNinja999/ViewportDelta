# ViewportDelta · Phase 2

Compare two web pages at matching viewport sizes. See pixel changes separately from new, existing and resolved LayoutProof findings. No server or account is needed to open a finished HTML report.

## Run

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

## Local baselines and history

From the same project directory, create a named reference and compare against it later. The reference page can then be offline.

```sh
node src/cli.js baseline boarding examples/before.html --widths 390,480,481 --ignore "#notice"
node src/cli.js compare --baseline boarding examples/after.html
node src/cli.js history
```

Open the printed history path. At 480px, the notice hides the button. The masked pixels do not count, but the blocked control still causes exit 1. Use **Difference** to see striped excluded areas.

- **Baseline files** live in `.viewportdelta/baselines`. Choose a new name for each reference. Widths (including any smart discoveries), height, wait and CSS selector list are frozen at capture. A new comparison visits only the candidate, so new breakpoints cannot be added to an old reference. Compare two live pages to rediscover both sets.
- **Ignore regions**: repeat `--ignore ".clock"` when capturing a baseline or comparing two live pages. Each selector masks the union of its matching rectangles in both views. An absent selector contributes no rectangle. For any comparison, add `--ignore-box 0,0,300,60` for a fixed viewport region (x, y, width, height in pixels). Overlaps count once. The percent uses only unmasked pixels. Full-screen masks are rejected.
- **History**: completed comparisons, including those with findings, save a standalone HTML report and a summary in `.viewportdelta/history`. Run `node src/cli.js history` to rebuild the index. An explicit `--report` saves an extra copy. Use `--no-history` for a standalone report only. Delete a run's HTML and matching JSON to remove it, then rebuild the index.
- **Privacy**: ignores affect pixel scoring only. Original screenshots are still visible. History and baselines remain on disk until removed. Keep these files private and out of Git.

## Compare your project

Pass two trusted URLs, HTML files or directories with an index.html. For example, with two local development servers already running:

```sh
node src/cli.js compare http://localhost:3000 http://localhost:3001 --widths 390,768,1440 --height 800 --wait 500 --report reports/review.html
```

- **Smart mode** merges both pages' pixel-based breakpoints discovered at the smallest base width. LayoutProof selects up to 12 boundaries per page. Omit this flag to scan only the chosen widths.
- **Visual changes** use PNGs at device scale 1 and Pixelmatch with anti-alias filtering. Lower `--threshold` from 0.1 to increase sensitivity. The percentage covers the visible viewport, not the entire scrollable page.
- **Layout changes** match the same width, rule, CSS selector and related selector. Selectors can drift after DOM edits. A change to an existing finding's severity or size does not create a new finding. Review warnings before treating them as defects.
- **Privacy**: the two pages load with separate fresh browser contexts. Reports embed screenshots, paths and selectors. Inspect them before sharing. Use trusted test data. Live ads, changing text or loading times may affect comparisons.
- **Scope**: initial page state, desktop Chromium at varying sizes, light mode. No hosted storage, CI integration or desktop installer yet. This local prototype imports the detector and breakpoint planner from the pinned LayoutProof 0.4.0 npm package. Those internal import paths need review before upgrading.

## Field comparisons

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

