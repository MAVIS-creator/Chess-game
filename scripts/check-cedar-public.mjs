import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pages} from './cedar-public-pages.mjs';

const origin = 'https://chess.klyvex-studios.tech';
const production = process.env.VERCEL_ENV === 'production';
const robots = await readFile('dist/robots.txt','utf8');
const siteMap = await readFile('dist/sitemap.xml','utf8');
const titles = new Set();
assert.equal(production, robots.includes('Sitemap: '));
assert.equal(!production, robots.includes('Disallow: /\n'));
for (const [slug] of pages) {
  const path = slug ? '/' + slug : '/';
  const html = await readFile(slug?'dist'+path+'.html':'dist/index.html','utf8');
  const title = html.match(/<title>(.*?)<\/title>/)?.[1];
  assert.ok(title && !titles.has(title),path);
  titles.add(title);
  assert.ok(html.includes('rel="canonical" href="'+origin+path+'"'),path);
  assert.ok(html.includes('content="'+(production?'index,follow':'noindex,nofollow')+'"'),path);
  assert.ok(html.match(/<h1>[^<]+<\/h1>/),path);
  assert.ok(html.includes('property="og:image"') && html.includes('name="twitter:card"'),path);
  assert.ok(siteMap.includes('<loc>'+origin+path+'</loc>'),path);
  if (slug) assert.ok(!html.includes('/assets/index-'),path);
}
assert.equal((siteMap.match(/<loc>/g)||[]).length,pages.length);
assert.match(await readFile('dist/app-shell.html','utf8'),/noindex,nofollow/);
assert.match(await readFile('dist/404.html','utf8'),/Page not found/);
console.log(`Verified ${pages.length} static Cedar pages, sitemap, metadata and ${production?'production':'preview'} indexing rules.`);

const plansHtml=await readFile('dist/plans.html','utf8');
assert.match(plansHtml,/Proposed membership prices/);
assert.equal((plansHtml.match(/class="cedar-plan-card"/g)||[]).length,3);
assert.match(plansHtml,/Paid passes are not currently offered/);
for(const page of pages.slice(1)){const html=await readFile('dist/'+page[0]+'.html','utf8');assert.match(html,/class="cedar-mobile-menu"/);assert.match(html,/href="\/admin"/);}


const changes=await readFile('dist/changelog.html','utf8');
assert.match(changes,/2026-05-11/);
assert.match(changes,/2026-11-30/);
assert.match(changes,/15\+0 rapid/);
assert.match(changes,/In development · December 2026/);
assert.match(changes,/github\.com\/MAVIS-creator\/Chess-game\/pull\/17/);
assert.equal((changes.match(/class="cedar-release-entry"/g)||[]).length,9);
assert.match(await readFile('dist/roadmap.html','utf8'),/not released features/);

for(const slug of ['status','feedback','calculation'])assert.ok(pages.some(p=>p[0]===slug));
assert.match(changes,/data-release-filters/);assert.match(changes,/data-category=/);
assert.match(await readFile('dist/503.html','utf8'),/noindex,nofollow/);assert.ok(!siteMap.includes('/503<'));
assert.match(await readFile('dist/learn.html','utf8'),/href="\/calculation"/);
assert.match(await readFile('dist/coach.html','utf8'),/mode=coach-arena/);
assert.ok(!siteMap.includes('/reset-password'));
const config=JSON.parse(await readFile('vercel.json','utf8'));assert.ok(config.rewrites.some(r=>r.source==='/reset-password'&&r.destination==='/app-shell'));
