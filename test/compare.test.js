import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classify,compare,visual} from '../src/engine.js';
import {PNG} from 'pngjs';
import {spawnSync} from 'node:child_process';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('same selectors stay existing, and resolved issues stay separate',()=>{
  const a={selector:'#a',rule:'clipped-text'},b={selector:'#b',rule:'text-overlap',related:'#c'};
  const moved={...a,detail:'new coordinates'},c={...b,related:'#d'};
  assert.deepEqual(classify([a,b],[moved,c]),{existing:[moved],added:[c],resolved:[b]});
});
test('one changed pixel, no changes, and invalid dimensions',()=>{
  const im=new PNG({width:10,height:10});im.data.fill(255);
  const before=PNG.sync.write(im);im.data.fill(0,0,3);const after=PNG.sync.write(im);
  assert.equal(visual(before,before,.1).pixels,0);
  assert.equal(visual(before,after,.1).percent,1);
  assert.throws(()=>visual(before,PNG.sync.write(new PNG({width:5,height:10})),.1));
});
test('invalid engines and themes cannot silently fall back to defaults',()=>{
  for(const [flag,value] of [['--browsers','chromium,invalid'],['--theme','night']]){
    const result=spawnSync(process.execPath,['src/cli.js','compare','before','after',flag,value],{encoding:'utf8'});
    assert.equal(result.status,2);
    assert.ok(result.stderr.includes(flag));
  }
});
test('CLI distinguishes visual changes from new findings, even off the default widths',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'viewportdelta-'));
  const run=(id,...extra)=>spawnSync(process.execPath,['src/cli.js','compare','examples/before.html','examples/after.html','--no-history','--widths','390,768','--report',join(folder,id+'.html'),'--json',join(folder,id+'.json'),...extra],{encoding:'utf8',timeout:60000});
  const simple=run('simple');assert.equal(simple.status,0,simple.stderr);
  const strict=run('strict','--fail-on','visual');assert.equal(strict.status,1,strict.stderr);
  const smart=run('smart','--smart');assert.equal(smart.status,1,smart.stderr);
  const {samples}=JSON.parse(await readFile(join(folder,'smart.json'),'utf8'));
  assert.deepEqual(samples.filter(s=>s.added.length).map(s=>s.width),[480]);
  assert.equal(samples.find(s=>s.width===480).added[0].rule,'covered-control');
  assert.equal(samples.find(s=>s.width===481).pixels,0);
});
test('reversing the comparison resolves the issue',async()=>{
  const {report}=await compare(['examples/after.html','examples/before.html'],{widths:[480],height:800,threshold:.1});
  assert.equal(report.samples[0].resolved[0].selector,'#pass');
  assert.equal(report.samples[0].added.length,0);
});
