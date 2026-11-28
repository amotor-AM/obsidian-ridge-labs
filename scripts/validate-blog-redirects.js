import assert from 'node:assert/strict';
import fs from 'node:fs';
import worker from '../deployment/legacy-blog-redirects.js';
import slugs from '../deployment/legacy-blog-slugs.json' with { type: 'json' };

const archive = JSON.parse(fs.readFileSync(new URL('../data/hosted-blog.index.json', import.meta.url), 'utf8'));
assert.deepEqual([...slugs].sort(), archive.map((post) => post.id).sort());
assert.equal(new Set(slugs).size, 96);
let checks = 0;
for (const slug of slugs) {
  for (const trailing of ['', '/']) {
    for (const protocol of ['http:', 'https:']) {
      const source = `${protocol}//blog.obsidianridgelabs.com/blog/${slug}${trailing}?source=archive%20link&x=1`;
      const response = await worker.fetch(new Request(source));
      assert.equal(response.status, 301);
      assert.equal(response.headers.get('location'), `https://obsidianridgelabs.com/journal/${slug}/?source=archive%20link&x=1`);
      checks++;
    }
  }
}
for (const [pathname, expected] of [['/', '/journal/'], ['/blog/', '/journal/'], ['/feed.xml', '/feed.xml'], ['/sitemap.xml', '/sitemap.xml']]) {
  const response = await worker.fetch(new Request(`https://blog.obsidianridgelabs.com${pathname}`));
  assert.equal(response.status, 301);
  assert.equal(response.headers.get('location'), `https://obsidianridgelabs.com${expected}`);
  checks++;
}
assert.equal((await worker.fetch(new Request('https://blog.obsidianridgelabs.com/blog/not-a-real-article'))).status, 404);
assert.equal((await worker.fetch(new Request('https://obsidianridgelabs.com/blog/sortly-alternatives'))).status, 404);
assert.equal((await worker.fetch(new Request('https://blog.obsidianridgelabs.com/blog/sortly-alternatives', { method: 'POST' }))).status, 405);
const robots = await worker.fetch(new Request('https://blog.obsidianridgelabs.com/robots.txt'));
assert.equal(robots.status, 200);
assert.match(await robots.text(), /Allow: \/\nSitemap:/);
console.log(`Legacy-blog redirect checks passed: ${checks} mapped URL variants plus robots, unknown-host/path and method behavior. Deployment is separate.`);
