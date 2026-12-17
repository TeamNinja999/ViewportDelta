import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';

const browser = await chromium.launch({channel: process.env.VD_CHANNEL ?? 'chrome', chromiumSandbox: process.platform === 'win32'});
try {
  const page = await browser.newPage({viewport:{width:1280,height:640}});
  await page.goto(new URL('../docs/index.html',import.meta.url).href);
  await page.locator('#profiles button').filter({hasText:/Chromium · light/}).click();
  await page.getByRole('button',{name:'480px',exact:true}).click();
  assert.equal(await page.locator('#added').innerText(),'1');
  assert.match(await page.locator('#issues').innerText(),/covered-control/);

  // Use the explicit view modes so the screenshots follow the report's labels.
  const pictures = [];
  for (const name of ['Before','After']) {
    await page.getByRole('button',{name,exact:true}).click();
    pictures.push(await page.locator('#base').evaluate(async img=>{
      await img.decode();
      if (img.naturalWidth!==480 || img.naturalHeight!==800) throw Error('Review highlight coordinates for new demo dimensions.');
      return img.src;
    }));
  }
  assert.notEqual(pictures[0],pictures[1]);
  await page.goto(new URL('./preview.html',import.meta.url).href);
  await page.evaluate(async ([before,after])=>{
    document.querySelector('#baseline').src=before;
    document.querySelector('#candidate').src=after;
    await Promise.all(Array.from(document.images,img=>img.decode()));
    await document.fonts.ready;
  },pictures);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),1280);
  await page.screenshot({path:fileURLToPath(new URL('../assets/preview.jpg',import.meta.url)),quality:96});
} finally {
  await browser.close();
}
