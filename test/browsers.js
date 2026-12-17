import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';

test('saved browser profiles replay independently and flag a dark-only regression',async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'vd-browsers-'));
  t.after(()=>rm(cwd,{recursive:true,force:true}));
  const run=(...args)=>spawnSync(process.execPath,[resolve('src/cli.js'),...args],{cwd,encoding:'utf8',timeout:150000});
  const source=`<!doctype html><style>
    button,div{position:absolute;left:8px;top:8px;width:160px;height:60px}
    div{display:none}
    @media(prefers-color-scheme:dark){body{background:#123}
      @media(width:320px){div{display:block;background:gold}}}
    </style><button>Buy</button>`;
  await writeFile(join(cwd,'old.html'),source);
  await writeFile(join(cwd,'new.html'),source+'<div>Blocked</div>');
  const base=run('baseline','all','old.html','--smart','--widths','319','--height','200','--browsers','all','--theme','both');
  assert.equal(base.status,0,base.stderr);
  const args=['compare','--baseline','all','new.html'];
  for(const flag of ['--theme','--browsers']) assert.equal(run(...args,flag,'dark').status,2);
  const result=run(...args,'--json','data.json');
  assert.equal(result.status,1,result.stderr);
  const {profiles}=JSON.parse(await readFile(join(cwd,'data.json'),'utf8'));
  assert.deepEqual(profiles.map(p=>p.engine+' '+p.theme),[
    'chromium light','chromium dark','firefox light','firefox dark','webkit light','webkit dark'
  ]);
  for(const {engine,theme,samples} of profiles){
    const expected=theme==='dark'?[320]:[];
    assert.deepEqual(samples.map(s=>s.width),[319,320,321],engine);
    assert.deepEqual(samples.filter(s=>s.pixels).map(s=>s.width),expected,engine);
    assert.deepEqual(samples.filter(s=>s.added.length).map(s=>s.width),expected,engine);
  }
});
