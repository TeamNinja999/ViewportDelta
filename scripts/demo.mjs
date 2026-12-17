import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const out=join(await mkdtemp(join(tmpdir(),'vd-demo-')),'report.html');
execFileSync(process.execPath,['src/cli.js','compare','examples/before.html','examples/after.html',
  '--widths','390,480,481,768,1280','--theme','both','--browsers','all',
  '--no-history','--fail-on','never','--report',out],{stdio:'inherit'});
const repo='https://github.com/TeamNinja999/ViewportDelta';
const icon=await readFile('assets/icon.svg','utf8');
const html=(await readFile(out,'utf8'))
  .replace('<title>ViewportDelta · Comparison</title>',`<title>ViewportDelta · Interactive demo</title>
<link rel="icon" href="data:image/svg+xml;base64,${Buffer.from(icon).toString('base64')}">
<meta name="description" content="Drag the slider to find a blocked boarding pass button. Compare real screenshots across browsers, widths and themes.">
<meta property="og:image" content="https://raw.githubusercontent.com/TeamNinja999/ViewportDelta/main/assets/preview.jpg">`)
  .replace(/<svg .*?<\/svg>/,()=>icon.replaceAll('="256"','="36"'))
  .replace('</header>',`<div class="links"><a href="${repo}">GitHub ↗</a><a href="${repo}/releases/latest">Download</a></div></header>`)
  .replace('</style>',`
header{padding-block:12px;flex-wrap:wrap}header small{display:none}
.links{display:flex;gap:16px;align-items:center}a{font-weight:600;text-decoration:none;color:var(--lav)}
a:hover{text-decoration:underline}.links a+a{background:#bca3ff;color:#171127;border-radius:8px;padding:8px 13px}
main{margin:18px auto}.intro{line-height:1.6;margin-bottom:14px;color:#cdd1e4}.intro strong{color:var(--mint)}
.sources{margin:14px 0}#profiles button{font-size:12px;padding:7px 10px}
@media(max-width:660px){.brand{font-size:17px}.links{gap:10px;font-size:12px}.links a+a{padding:7px}.brand svg{width:26px}.brand{gap:5px}
#profiles{display:grid;grid-template-columns:1fr 1fr;gap:6px}#profiles button{padding:7px 1px;gap:4px;font-size:11px}
.sources{display:none}#widths{margin-top:12px}.top{padding:10px}.group button{padding:6px 7px}}
</style>`)
  .replace('<main>',`<main><p class="intro"><strong>Interactive demo</strong> · Drag the slider to see a gate notice cover the boarding pass button at <b>480px</b>. Try <b>481px</b>, then switch to <b>dark mode at 768px</b>.</p>`)
  .replace('COMPARISON REPORT','BOARDING PASS · SAMPLE REPORT');
await mkdir('docs',{recursive:true});
await writeFile('docs/index.html',html);
await writeFile('docs/.nojekyll','');
