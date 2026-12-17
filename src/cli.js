#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { dirname, resolve } from 'node:path';
import { mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { compare, snapshot, engines, themes } from './engine.js';
import { archive, baselineFile, readBaseline, buildHistory } from './store.js';

const help = 'viewportdelta compare <before> <after> [options]\n' +
  'viewportdelta baseline <name> <source> [capture options]\n' +
  'viewportdelta compare --baseline <name> <after> [options]\n' +
  'viewportdelta history   (rebuild and print the offline history path)\n' +
  '--ignore <CSS selector> (repeat at capture)  --ignore-box x,y,w,h (repeat at comparison)\n' +
  '--no-history (skip local archive and save a standalone report only)\n' +
  'Inputs: HTTP(S) URLs, HTML files or folders with index.html\n' +
  '--widths 390,768,1280   --height 800   --smart   --wait 0 (ms)\n' +
  '--browsers chromium,firefox,webkit or all (default chromium)   --theme light|dark|both (default light)\n' +
  '--threshold 0.1 (pixel sensitivity from 0 to 1, lower is stricter)\n' +
  '--report report.html   --json data.json   --fail-on new|visual|never\n' +
  'Exit: 0 clear, 1 new layout finding (default) or selected change, 2 usage/scan failure.';

function number(s,min,max) {
  const v = Number(s);
  if (!String(s).trim() || !Number.isInteger(v) || v<min || v>max) throw Error('Expected an integer from '+min+' to '+max);
  return v;
}
async function save(file,body) {
  await mkdir(dirname(file),{recursive:true});
  await writeFile(file,body,{flag:'wx'});
}
async function main() {
  const str = {type:'string'};
  const {values:v,positionals:[cmd,...inputs]} = parseArgs({allowPositionals:true,options:{
    help:{type:'boolean',short:'h'},smart:{type:'boolean'},widths:str,height:str,
    baseline:str,ignore:{...str,multiple:true},'ignore-box':{...str,multiple:true},'no-history':{type:'boolean'},
    report:str,json:str,wait:str,threshold:str,'fail-on':str,browsers:str,theme:str
  }});
  if (v.help || !cmd) return console.log(help);
  if(cmd==='history' && !inputs.length) return console.log(await buildHistory());
  const create=cmd==='baseline', saved=v.baseline!==undefined;
  if ((!create && cmd!=='compare') || (create && saved) || inputs.length!==(saved?1:2)) throw Error(help);
  if(saved && ['widths','height','wait','smart','ignore','browsers','theme'].some(k=>k in v))
    throw Error('Saved baselines lock browsers, themes, widths, height, wait and CSS selectors. Use --ignore-box or capture a new baseline.');
  const browsers=v.browsers==='all'?engines:[...new Set((v.browsers??'chromium').split(',').map(s=>s.trim()))];
  const modes=v.theme==='both'?themes:[v.theme??'light'];
  if(!browsers.every(b=>engines.includes(b))) throw Error('Choose chromium, firefox, webkit or all for --browsers.');
  if(!modes.every(m=>themes.includes(m))) throw Error('Choose light, dark or both for --theme.');
  if(create && ['ignore-box','report','json','threshold','fail-on','no-history'].some(k=>k in v))
    throw Error('Only capture options are valid when saving a baseline.');
  const boxes=(v['ignore-box']??[]).map(value=>{
    const parts=value.split(',');
    if(parts.length!==4) throw Error('Use --ignore-box x,y,width,height');
    const [x,y,w,h]=parts.map((n,i)=>number(n,i<2?0:1,4096));
    return {x,y,w,h};
  });
  const widths = [...new Set((v.widths ?? '390,768,1280').split(',').map(w=>number(w,100,4096)))].sort((a,b)=>a-b);
  if (widths.length>32) throw Error('Use up to 32 base widths.');
  const threshold = Number(v.threshold ?? 0.1);
  if (v.threshold === '' || !(threshold>=0 && threshold<=1)) throw Error('Invalid threshold');
  const fail = v['fail-on'] ?? 'new';
  if (!['new','visual','never'].includes(fail)) throw Error('Invalid --fail-on');
  const options={widths,threshold,smart:v.smart,baseline:v.baseline,ignore:v.ignore,boxes,
    height:number(v.height??800,100,2160),wait:number(v.wait??0,0,15000)};
  const baseFile=create?await baselineFile(inputs[0]):null;
  const output = v.report ?? (v['no-history']?'viewportdelta-'+Date.now()+'.html':null);
  if ((output!==null && !/\.html?$/i.test(output)) || (v.json!==undefined && !/\.json$/i.test(v.json))) throw Error('Use .html and .json output paths.');
  for (const file of [baseFile,output,v.json].filter(Boolean)) {
    try { await stat(file); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    throw Error('Choose a fresh filename. Already exists: '+file);
  }
  const profiles=saved?await readBaseline(v.baseline):browsers.flatMap(engine=>modes.map(theme=>({engine,theme})));
  const runs=[];
  for(const profile of profiles) {
    const {engine,theme}=profile, settings={...options,engine,theme};
    console.log(engine+' · '+theme);
    try {
      runs.push(create?await snapshot(inputs[1],settings):await compare(inputs,settings,saved?profile:undefined));
    } catch(e) { throw Error(engine+' '+theme+' — '+e.message); }
  }
  if(create) {
    await save(baseFile,JSON.stringify({format:2,profiles:runs}));
    return console.log('Saved '+runs.length+' profile(s) to '+baseFile);
  }
  const reports=runs.map(run=>run.report);
  const template = await readFile(new URL('./viewer.html',import.meta.url),'utf8');
  const data = JSON.stringify(runs).replaceAll('<','\\u003c');
  const html=template.replace('/*DATA*/',()=>data);
  if(output) await save(output,html);
  if (v.json) await save(v.json,JSON.stringify(reports.length===1?reports[0]:{profiles:reports},null,2)+'\n');
  const archived=v['no-history']?null:await archive(reports,html);
  for(const report of reports) printResult(report,fail);
  console.log(resolve(output??archived));
}
function printResult(report,fail) {
  console.log(report.engine+' '+report.browser+' · '+report.theme);
  for (const s of report.samples) {
    const pct=s.pixels && s.percent<0.001?'<0.001':s.percent.toFixed(3);
    console.log(s.width+'px  '+pct+'% changed ('+s.pixels+' pixels)  '+s.added.length+' new  '+s.existing.length+' existing  '+s.resolved.length+' resolved  '+s.ignored+' ignored pixels');
  }
  if(report.baseline && report.baseline.browser!==report.browser) console.warn('Browser version differs from saved baseline.');
  if (report.samples.some(s=>fail==='new'?s.added.length:fail==='visual' && s.pixels)) process.exitCode=1;
}
main().catch(e=>{console.error('ViewportDelta: '+e.message);process.exitCode=2});
