import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
import { detect } from 'layoutproof/dist/detect.js';
import { discover } from 'layoutproof/dist/smart.js';
import { stat } from 'node:fs/promises';
import { resolve, basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';

async function target(input) {
  if (/^https?:\/\//i.test(input)) {
    const u = new URL(input);
    if (u.username || u.password) throw Error('Remove embedded credentials from the URL.');
    return { url: u.href, label: u.origin + u.pathname };
  }
  let file = resolve(input);
  if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
  if (!/\.html?$/i.test(file) || !(await stat(file)).isFile()) throw Error('Expected an HTML file or URL.');
  return { url: pathToFileURL(file).href, label: basename(file) };
}

// A moving element is still the same issue when its rule and both selectors match.
export function classify(before, after) {
  const key = f => JSON.stringify([f.rule, f.selector, f.related]);
  const old = new Set(before.map(key)), current = new Set(after.map(key));
  return {
    added: after.filter(f => !old.has(key(f))),
    existing: after.filter(f => old.has(key(f))),
    resolved: before.filter(f => !current.has(key(f)))
  };
}

export function visual(before, after, threshold) {
  const a = PNG.sync.read(before), b = PNG.sync.read(after);
  const {width, height} = a;
  if (width !== b.width || height !== b.height) throw Error('Unequal screenshot dimensions');
  const diff = new PNG({width,height});
  const pixels = pixelmatch(a.data,b.data,diff.data,width,height,{
    threshold, alpha: 0.24, diffColor:[229,34,92], aaColor:[216,216,216]
  });
  return {pixels, percent: pixels * 100 / (width*height), diff: PNG.sync.write(diff)};
}

async function launch() {
  const errors = [];
  for (const channel of ['chrome', 'msedge', undefined]) {
    try { return await chromium.launch({channel, chromiumSandbox: process.platform === 'win32'}); }
    catch (e) { errors.push(e.message.split('\n')[0]); }
  }
  throw Error('Install Chrome or run npx playwright install chromium.\n' + errors.join('\n'));
}

async function capture(browser, source, width, options, smart) {
  const page = await browser.newPage({
    viewport:{width,height:options.height}, deviceScaleFactor:1, reducedMotion:'reduce',
    colorScheme:'light', locale:'en-US', timezoneId:'UTC', acceptDownloads:false
  });
  let timer;
  try {
    async function load() {
      const response = await page.goto(source.url, {waitUntil:'load'});
      if (response && !response.ok()) throw Error('HTTP ' + response.status());
      if (options.wait) await page.waitForTimeout(options.wait);
      await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      });
      const plan = smart ? await discover(page,options.widths) : null;
      const findings = await page.evaluate(detect);
      const png = await page.screenshot({type:'png',animations:'disabled',caret:'hide'});
      return {png, findings, plan};
    }
    return await Promise.race([load(), new Promise((_,reject) => {
      timer = setTimeout(()=>reject(Error('Capture timed out')),45000);
    })]);
  } catch (error) {
    throw Error(source.label + ' at ' + width + 'px: ' + error.message.split('\n')[0].replaceAll(source.url,source.label));
  } finally {
    clearTimeout(timer);
    await page.close();
  }
}

export async function compare(inputs, options) {
  const [left,right] = await Promise.all(inputs.map(target));
  const browser = await launch();
  const report = {before:left.label, after:right.label, browser:browser.version(), height:options.height,
    threshold:options.threshold, samples:[]};
  const images = {};
  try {
    const widths = new Set(options.widths);
    for (const width of widths) {
      const smart = options.smart && !report.samples.length;
      const [a,b] = await Promise.all([left,right].map(t => capture(browser,t,width,options,smart)));
      if (smart) {
        report.smart = {before:a.plan.breakpoints, after:b.plan.breakpoints, skipped:a.plan.skipped+b.plan.skipped};
        for (const w of [...a.plan.widths,...b.plan.widths]) widths.add(w);
        if (widths.size > 96) throw Error('Smart comparison exceeds 96 widths. Reduce the base widths.');
      }
      const {pixels,percent,diff} = visual(a.png,b.png,options.threshold);
      const issues = classify(a.findings,b.findings);
      report.samples.push({width,pixels,percent,...issues});
      images[width] = [a.png,b.png,diff].map(pic=>pic.toString('base64'));
    }
    report.samples.sort((a,b)=>a.width-b.width);
    return {report,images};
  } finally { await browser.close(); }
}
