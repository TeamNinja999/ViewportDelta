import { mkdir, readFile, readdir, writeFile, rename } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { resolve, join } from 'node:path';
import { engines, themes } from './engine.js';

const root=resolve('.viewportdelta');
const history=join(root,'history');

export async function baselineFile(name) {
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(name)) throw Error('Use a short baseline name with letters, numbers, hyphens or underscores.');
  const dir=join(root,'baselines');
  await mkdir(dir,{recursive:true});
  return join(dir,name+'.json');
}

export async function readBaseline(name) {
  const file=await baselineFile(name);
  const data=JSON.parse(await readFile(file,'utf8'));
  const profiles=data.format===2?data.profiles:[data];
  if(!Array.isArray(profiles) || !profiles.length || profiles.length>engines.length*themes.length)
    throw Error('Invalid baseline profiles.');
  const seen=new Set();
  for(const profile of profiles) {
    if(data.format===1) {
      profile.engine='chromium';
      profile.theme='light';
    }
    const key=profile.engine+'/'+profile.theme;
    if(!engines.includes(profile.engine) || !themes.includes(profile.theme) || seen.has(key))
      throw Error('Invalid baseline profile.');
    seen.add(key);
    validateSnapshot(profile);
  }
  return profiles;
}

function validateSnapshot(data) {
  if(data.format!==1 || !Array.isArray(data.samples) || !data.samples.length ||
     data.samples.length>96 || !data.samples.every(s=>Number.isInteger(s.width) && s.width>=100 && s.width<=4096 &&
     typeof s.png==='string' && Array.isArray(s.regions) && Array.isArray(s.findings)) ||
     !Number.isInteger(data.height) || data.height<100 || data.height>2160) throw Error('Invalid or incompatible baseline.');
}

export async function archive(reports,html) {
  await mkdir(history,{recursive:true});
  const id=Date.now()+'-'+randomUUID();
  const [report]=reports, samples=reports.flatMap(r=>r.samples);
  const sum=fn=>samples.reduce((acc,s)=>acc+fn(s),0);
  const entry={at:new Date().toISOString(),before:report.before,after:report.after,
    profiles:reports.map(r=>r.engine+' '+r.theme),
    baseline:report.baseline?.name,widths:samples.length,changed:sum(s=>Number(s.pixels>0)),
    added:sum(s=>s.added.length),resolved:sum(s=>s.resolved.length),ignored:sum(s=>s.ignored)};
  const file=join(history,id+'.html');
  await writeFile(file,html,{flag:'wx'});
  await writeFile(join(history,id+'.json'),JSON.stringify(entry),{flag:'wx'});
  await buildHistory();
  return file;
}

const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

export async function buildHistory() {
  await mkdir(history,{recursive:true});
  const files=await readdir(history);
  const rows=[];
  for (const file of files.filter(f=>/^\d+-[a-f0-9-]+\.json$/.test(f)).sort().reverse()) {
    const link=file.replace(/json$/,'html');
    if(!files.includes(link)) continue;
    const e=JSON.parse(await readFile(join(history,file),'utf8'));
    rows.push(`<a href="${link}"><section><small>${esc(e.at.slice(0,19).replace('T',' '))} UTC · ${esc(e.baseline||'Live pair')}</small>
      <h2>${esc(e.before)} → ${esc(e.after)}</h2>
      <span>${esc(e.changed)} of ${esc(e.widths)} checks changed${e.ignored?' · Masked':''}</span>
      <br><small>${esc(e.profiles?.join(' · ')??'chromium light')}</small></section>
      <aside><strong class="${e.added?'new':''}">${esc(e.added)} new</strong><span>${esc(e.resolved)} resolved</span><b>Open ↗</b></aside></a>`);
  }
  const page=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>ViewportDelta · History</title><style>
  body{background:#0c0e14;color:#fafaff;margin:5% auto;width:92%;max-width:1060px;font:15px/1.5 system-ui}
  b,small{color:#bfa8ff}small{font:13px monospace}span,p{color:#afb6ca}h1{letter-spacing:-1px;margin-bottom:0}
  a,aside{display:flex;align-items:center;gap:20px;flex-wrap:wrap}
  a{justify-content:space-between;border:1px solid #30333f;background:#151820;color:inherit;text-decoration:none;border-radius:14px;margin:12px 0;padding:18px}
  section{min-width:0;flex:1 1 360px}h2{font-size:16px;overflow-wrap:anywhere;margin:7px 0}
  a:hover,a:focus{border-color:#bfa8ff}strong{color:#54dec3}.new{color:#ff94ac}
  </style><b>ViewportDelta</b><h1>Comparison history</h1><p>${rows.length} saved runs · Findings counted across widths, browsers and themes · Newest first</p>
  ${rows.join('')||'<p>Run a comparison to start your history.</p>'}</html>`;
  const index=join(history,'index.html'), tmp=index+'.'+randomUUID();
  await writeFile(tmp,page);
  await rename(tmp,index);
  return index;
}
