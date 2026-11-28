import assert from 'node:assert/strict';
import fs from 'node:fs';
import worker from '../deployment/legacy-blog-redirects.js';
import slugs from '../deployment/legacy-blog-slugs.json' with { type: 'json' };
import pageRules from '../deployment/legacy-blog-page-rules.json' with { type: 'json' };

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
// The live Cloudflare deployment uses Page Rules. Their wildcard includes query
// strings, so adding a slash after $1 would corrupt a query-bearing destination.
// GitHub Pages supplies the canonical trailing-slash hop where necessary.
const orderedRules = [...pageRules].sort((a, b) => b.priority - a.priority);
assert.equal(orderedRules.length, 3);
for (const rule of orderedRules) {
  assert.equal(rule.status, 'active');
  assert.equal(rule.targets.length, 1);
  assert.equal(rule.targets[0].target, 'url');
  assert.equal(rule.targets[0].constraint.operator, 'matches');
  assert.equal(rule.actions.length, 1);
  assert.equal(rule.actions[0].id, 'forwarding_url');
  assert.equal(rule.actions[0].value.status_code, 301);
}
const resolvePageRule = (input) => {
  const source = new URL(input);
  const matchValue = `${source.host}${source.pathname}${source.search}`;
  for (const rule of orderedRules) {
    const pattern = rule.targets[0].constraint.value;
    const expression = pattern.split('*').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.*)');
    const matches = matchValue.match(new RegExp(`^${expression}$`));
    if (!matches) continue;
    const target = rule.actions[0].value.url.replace(/\$(\d+)/g, (_, index) => matches[Number(index)]);
    return `${target}${source.hash}`;
  }
};
let pageRuleChecks = 0;
for (const slug of slugs) {
  for (const protocol of ['http:', 'https:']) {
    for (const trailing of ['', '/']) {
      for (const query of ['', '?source=archive%20link&x=1']) {
        const input = `${protocol}//blog.obsidianridgelabs.com/blog/${slug}${trailing}${query}#section`;
        assert.equal(resolvePageRule(input), `https://obsidianridgelabs.com/journal/${slug}${trailing}${query}#section`);
        pageRuleChecks++;
      }
    }
  }
}
assert.equal(resolvePageRule('https://blog.obsidianridgelabs.com/'), 'https://obsidianridgelabs.com/journal/');
assert.equal(resolvePageRule('https://blog.obsidianridgelabs.com/blog?source=x'), 'https://obsidianridgelabs.com/journal?source=x');
assert.equal(resolvePageRule('https://blog.obsidianridgelabs.com/robots.txt'), 'https://obsidianridgelabs.com/robots.txt');
assert.equal(resolvePageRule('https://blog.obsidianridgelabs.com/unknown-page'), 'https://obsidianridgelabs.com/unknown-page');
assert.equal(resolvePageRule('https://obsidianridgelabs.com/blog/sortly-alternatives'), undefined);
console.log(`Legacy-blog redirects passed: ${pageRuleChecks} deployed Page Rule variants and ${checks} optional Worker variants, plus index, query/hash and scope checks.`);
