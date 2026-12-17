import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,writeFile,readFile,unlink,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {PNG} from 'pngjs';
import {visual} from '../src/engine.js';

test('overlapping masks count once, clip at the edge and never hide the whole screen',()=>{
  const a=new PNG({width:10,height:10});
  a.data.fill(255);
  const white=PNG.sync.write(a);
  for(let i=0;i<100;i++)a.data.fill(0,4*i,4*i+3);
  const black=PNG.sync.write(a);
  const result=visual(white,black,.1,[{x:0,y:0,w:4,h:10},{x:2,y:0,w:3,h:15}]);
  assert.deepEqual([result.ignored,result.pixels,result.percent],[50,50,100]);
  assert.throws(()=>visual(white,black,.1,[{x:0,y:0,w:10,h:10}]),/entire viewport/);
});

test('a saved smart baseline survives deletion of its source and masked layout regressions remain visible',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'vd-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const cli=resolve('src/cli.js');
  const run=(...args)=>spawnSync(process.execPath,[cli,...args],{cwd:dir,encoding:'utf8',timeout:60000});
  const source='<!doctype html><style>@media(width:480px){button{color:red}}button,div{position:absolute;inset:10px auto auto 10px;width:200px;height:50px}</style><button>Buy</button>';
  await writeFile(join(dir,'old.html'),source);
  await writeFile(join(dir,'new.html'),source+'<div id="ad" style="background:gold">Sale</div>');
  const base=run('baseline','release','old.html','--smart','--widths','768','--ignore','#ad');
  assert.equal(base.status,0,base.stderr);
  const baselineDir=join(dir,'.viewportdelta','baselines');
  const {profiles:[legacy]}=JSON.parse(await readFile(join(baselineDir,'release.json'),'utf8'));
  delete legacy.engine;
  delete legacy.theme;
  await writeFile(join(baselineDir,'legacy.json'),JSON.stringify(legacy));
  assert.equal(run('baseline','release','new.html').status,2);
  assert.equal(run('baseline','../escape','new.html').status,2);
  await unlink(join(dir,'old.html'));
  const args=['compare','--baseline','release','new.html'];
  assert.equal(run(...args,'--height','400').status,2);
  const compare=run(...args,'--json','out.json');
  assert.equal(compare.status,1,compare.stderr);
  const report=JSON.parse(await readFile(join(dir,'out.json'),'utf8'));
  assert.deepEqual(report.samples.map(s=>s.width),[479,480,481,768]);
  for(const s of report.samples) {
    assert.equal(s.ignored,10000);
    assert.equal(s.pixels,0);
    assert.equal(s.added[0].rule,'covered-control');
  }
  const replay=run('compare','--baseline','legacy','new.html','--fail-on','visual','--no-history');
  assert.equal(replay.status,0,replay.stderr);
  assert.match(replay.stdout,/chromium · light/);
  const index=run('history').stdout.trim();
  const html=await readFile(index,'utf8');
  assert.match(html,/1 saved runs?/);
  assert.match(html,/old.html → new.html/);
});
