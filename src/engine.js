import { chromium, firefox, webkit } from 'playwright';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
import { detect } from 'layoutproof/dist/detect.js';
import { discover, planWidths } from 'layoutproof/dist/smart.js';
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
  const label=basename(file);
  if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
  if (!/\.html?$/i.test(file) || !(await stat(file)).isFile()) throw Error('Expected an HTML file or URL.');
  return { url: pathToFileURL(file).href, label };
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

export function visual(before, after, threshold, regions = []) {
  const a = PNG.sync.read(before), b = PNG.sync.read(after);
  const {width, height} = a;
  if (width !== b.width || height !== b.height) throw Error('Unequal screenshot dimensions');
  const diff = new PNG({width,height});
  const mask = new Uint8Array(width*height);
  for (const {x,y,w,h} of regions) {
    const left = Math.max(0,Math.floor(x)), right = Math.min(width,Math.ceil(x+w));
    if (right <= left) continue;
    for (let row=Math.max(0,Math.floor(y)); row<Math.min(height,Math.ceil(y+h)); row++) {
      mask.fill(1,row*width+left,row*width+right);
    }
  }
  let ignored=0;
  for (let i=0;i<mask.length;i++) if(mask[i]) {
    ignored++;
    a.data.writeUInt32BE(0xffffffff,i*4);
    b.data.writeUInt32BE(0xffffffff,i*4);
  }
  const compared=width*height-ignored;
  if (!compared) throw Error('Ignore regions cover the entire viewport at '+width+'px.');
  const pixels = pixelmatch(a.data,b.data,diff.data,width,height,{
    threshold, alpha: 0.24, diffColor:[229,34,92], aaColor:[216,216,216]
  });
  for(let i=0;i<mask.length;i++) if(mask[i]) {
    const stripe = ((i%width)+Math.floor(i/width))%12 < 5;
    diff.data.writeUInt32BE(stripe ? 0x414466ff : 0x343752ff,i*4);
  }
  return {pixels, ignored, percent: pixels * 100 / compared, diff: PNG.sync.write(diff)};
}

export const engines=['chromium','firefox','webkit'];
export const themes=['light','dark'];

async function launch(engine='chromium') {
  if(engine!=='chromium') {
    if(!engines.includes(engine)) throw Error('Unknown browser');
    try { return await ({firefox,webkit})[engine].launch(); }
    catch(e) { throw Error('Run npx playwright install '+engine+'. '+e.message.split('\n')[0]); }
  }
  const errors = [];
  for (const channel of ['chrome', 'msedge', undefined]) {
    try { return await chromium.launch({channel, chromiumSandbox: process.platform === 'win32'}); }
    catch (e) { errors.push(e.message.split('\n')[0]); }
  }
  throw Error('Install Chrome or run npx playwright install chromium.\n' + errors.join('\n'));
}

// Firefox and WebKit lack Chromium's debugging protocol. Use accessible CSS rules.
async function breakpoints(page, options) {
  if ((options.engine??'chromium')==='chromium') return discover(page,options.widths);
  const {conditions,unreadable}=await page.evaluate(()=>{
    const conditions=[], seen=new Set();
    let unreadable=0;
    function visit(sheet) {
      if(!sheet || seen.has(sheet)) return;
      seen.add(sheet);
      if(sheet.media?.mediaText) conditions.push(sheet.media.mediaText);
      let rules;
      try { rules=sheet.cssRules; } catch { unreadable++; return; }
      for(const rule of rules??[]) {
        if(rule.styleSheet) visit(rule.styleSheet);
        if(rule.cssRules || rule.media) visit(rule);
      }
    }
    for(const sheet of [...document.styleSheets,...document.adoptedStyleSheets]) visit(sheet);
    return {conditions,unreadable};
  });
  if(unreadable) console.warn(options.engine+' skipped '+unreadable+' inaccessible stylesheets. Use explicit widths for missing breakpoints.');
  return planWidths(options.widths,conditions);
}

async function capture(browser, source, width, options, smart) {
  const page = await browser.newPage({
    viewport:{width,height:options.height}, deviceScaleFactor:1, reducedMotion:'reduce',
    colorScheme:options.theme??'light', locale:'en-US', timezoneId:'UTC', acceptDownloads:false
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
      const plan = smart ? await breakpoints(page,options) : null;
      const findings = await page.evaluate(detect);
      const regions = options.ignore?.length ? await page.evaluate(selectors => {
        return selectors.flatMap(selector => Array.from(document.querySelectorAll(selector),el=>{
          const {x,y,width:w,height:h}=el.getBoundingClientRect();
          return {x,y,w,h};
        }).filter(r=>r.w>0 && r.h>0));
      },options.ignore) : [];
      const png = await page.screenshot({type:'png',animations:'disabled',caret:'hide'});
      return {png, findings, plan, regions};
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

export async function snapshot(input,options) {
  const source=await target(input);
  const browser=await launch(options.engine);
  try {
    const samples=[], widths=new Set(options.widths);
    for(const width of widths) {
      const {png,findings,plan,regions}=await capture(browser,source,width,options,options.smart && !samples.length);
      if(plan) for(const w of plan.widths) widths.add(w);
      samples.push({width,png:png.toString('base64'),findings,regions});
    }
    samples.sort((a,b)=>a.width-b.width);
    return {format:1,label:source.label,created:new Date().toISOString(),browser:browser.version(),
      engine:options.engine??'chromium',theme:options.theme??'light',
      height:options.height,wait:options.wait,ignore:options.ignore??[],samples};
  } finally { await browser.close(); }
}

export async function compare(inputs, options, saved) {
  const [left,right] = saved ? [saved,await target(inputs[0])] : await Promise.all(inputs.map(target));
  if(saved) options={...options,widths:saved.samples.map(s=>s.width),height:saved.height,
    engine:saved.engine??'chromium',theme:saved.theme??'light',wait:saved.wait,ignore:saved.ignore,smart:false};
  const browser = await launch(options.engine);
  const report = {before:left.label, after:right.label, browser:browser.version(), height:options.height,
    engine:options.engine??'chromium',theme:options.theme??'light',
    threshold:options.threshold, ignore:options.ignore??[], boxes:options.boxes??[], samples:[]};
  if(saved) report.baseline={name:options.baseline,created:saved.created,browser:saved.browser};
  const images = {};
  try {
    const widths = new Set(options.widths);
    for (const width of widths) {
      const smart = options.smart && !report.samples.length;
      const original=saved?.samples.find(s=>s.width===width);
      const [a,b] = await Promise.all([
        original ? {...original,png:Buffer.from(original.png,'base64')} : capture(browser,left,width,options,smart),
        capture(browser,right,width,options,smart)
      ]);
      if (smart) {
        report.smart = {before:a.plan.breakpoints, after:b.plan.breakpoints, skipped:a.plan.skipped+b.plan.skipped};
        for (const w of [...a.plan.widths,...b.plan.widths]) widths.add(w);
        if (widths.size > 96) throw Error('Smart comparison exceeds 96 widths. Reduce the base widths.');
      }
      const {pixels,percent,ignored,diff} = visual(a.png,b.png,options.threshold,
        [...a.regions,...b.regions,...report.boxes]);
      const issues = classify(a.findings,b.findings);
      report.samples.push({width,pixels,percent,ignored,...issues});
      images[width] = [a.png,b.png,diff].map(pic=>pic.toString('base64'));
    }
    report.samples.sort((a,b)=>a.width-b.width);
    return {report,images};
  } finally { await browser.close(); }
}
