#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { dirname, resolve } from 'node:path';
import { mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { compare } from './engine.js';

const help = 'viewportdelta compare <before> <after> [options]\n' +
  'Inputs: HTTP(S) URLs, HTML files or folders with index.html\n' +
  '--widths 390,768,1280   --height 800   --smart   --wait 0 (ms)\n' +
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
    report:str,json:str,wait:str,threshold:str,'fail-on':str
  }});
  if (v.help || !cmd) return console.log(help);
  if (cmd !== 'compare' || inputs.length !== 2) throw Error(help);
  const widths = [...new Set((v.widths ?? '390,768,1280').split(',').map(w=>number(w,100,4096)))].sort((a,b)=>a-b);
  if (widths.length>32) throw Error('Use up to 32 base widths.');
  const threshold = Number(v.threshold ?? 0.1);
  if (v.threshold === '' || !(threshold>=0 && threshold<=1)) throw Error('Invalid threshold');
  const fail = v['fail-on'] ?? 'new';
  if (!['new','visual','never'].includes(fail)) throw Error('Invalid --fail-on');
  const output = v.report ?? 'viewportdelta-'+Date.now()+'.html';
  if (!/\.html?$/i.test(output) || (v.json!==undefined && !/\.json$/i.test(v.json))) throw Error('Use .html and .json output paths.');
  for (const file of [output,v.json].filter(Boolean)) {
    try { await stat(file); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    throw Error('Choose a fresh filename. Already exists: '+file);
  }
  const {report,images} = await compare(inputs,{widths,threshold,smart:v.smart,
    height:number(v.height??800,100,2160),wait:number(v.wait??0,0,15000)});
  const template = await readFile(new URL('./viewer.html',import.meta.url),'utf8');
  const data = JSON.stringify({report,images}).replaceAll('<','\\u003c');
  await save(output,template.replace('/*DATA*/',()=>data));
  if (v.json) await save(v.json,JSON.stringify(report,null,2)+'\n');
  for (const s of report.samples) console.log(s.width+'px  '+s.percent.toFixed(3)+'% changed  '+s.added.length+' new  '+s.existing.length+' existing  '+s.resolved.length+' resolved');
  console.log(resolve(output));
  if (report.samples.some(s=>fail==='new'?s.added.length:fail==='visual' && s.pixels)) process.exitCode=1;
}
main().catch(e=>{console.error('ViewportDelta: '+e.message);process.exitCode=2});
