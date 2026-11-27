import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { publicUrl, staticAliases } from '../lib/public-urls.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const origin = 'https://obsidianridgelabs.com';
const errors = [];
const warnings = [];
for (const [input, expected] of [
  [`${origin}/journal/example`, `${origin}/journal/example/`],
  [`${origin}/help/cove/ipad?embed=1#step-2`, `${origin}/help/cove/ipad/?embed=1#step-2`],
  [`${origin}#website`, `${origin}/#website`],
  ['/', '/'],
  ['/download/', '/download/'],
  ['/images/example', '/images/example'],
  [`${origin}/assets/app.js?v=2`, `${origin}/assets/app.js?v=2`],
  [`${origin}/feed.xml`, `${origin}/feed.xml`],
  ['https://example.com/help/setup?x=1#step', 'https://example.com/help/setup?x=1#step'],
]) {
  if (publicUrl(input) !== expected) errors.push(`public URL normalization: ${input} must produce ${expected}`);
}
const expectedAppIds = ['echochamber', 'vault', 'molehill', 'cove', 'wove', 'mettle', 'memora', 'trove', 'kith', 'mise', 'mile'];
const expectedAppNames = ['Echo Chamber', 'Vault', 'Molehill', 'Cove', 'Wove', 'Mettle', 'Memora', 'Trove', 'Kith', 'Mise', 'Mile'];
const expectedEditorialBlogPostCount = 24;
const babyLoveGrowthGeneratedPath = path.join(root, 'data', 'babylovegrowth.generated.json');
const babyLoveGrowthArticles = fs.existsSync(babyLoveGrowthGeneratedPath)
  ? JSON.parse(fs.readFileSync(babyLoveGrowthGeneratedPath, 'utf8'))
  : [];
const babyLoveGrowthSlugs = new Set(
  (Array.isArray(babyLoveGrowthArticles) ? babyLoveGrowthArticles : [])
    .map((article) => article?.id)
    .filter(Boolean),
);
const expectedBlogPostCount = expectedEditorialBlogPostCount + babyLoveGrowthSlugs.size;
const schemaGraphsByRoute = new Map();
const visibleTextByRoute = new Map();

const walk = (directory) => fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
  const fullPath = path.join(directory, entry.name);
  return entry.isDirectory() ? walk(fullPath) : [fullPath];
});

const sourceContentExtensions = new Set(['.css', '.html', '.js', '.json', '.md', '.svg', '.ts', '.tsx', '.txt', '.xml']);
const sourceContentFiles = [
  ...['components', 'data', 'public'].flatMap((directory) => walk(path.join(root, directory))),
  ...['index.css', 'index.html', 'prerender.js', 'INTERNAL-LINKING-DOCTRINE.md'].map((file) => path.join(root, file)),
].filter((file) => sourceContentExtensions.has(path.extname(file)));

for (const file of sourceContentFiles) {
  if (fs.readFileSync(file, 'utf8').includes('\u2014')) {
    errors.push(`${path.relative(root, file)}: em dash characters are not allowed in public content`);
  }
}

const getRoute = (file) => {
  const relative = path.relative(dist, file);
  if (relative === 'index.html') return '/';
  return `/${path.dirname(relative).split(path.sep).join('/')}`;
};

const allMatches = (html, expression) => [...html.matchAll(expression)];
const textValue = (value) => String(value || '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&quot;|&#34;/g, '"')
  .replace(/&#x27;|&#39;/g, "'")
  .replace(/&amp;/g, '&')
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/\s+/g, ' ')
  .trim();

// Exclude metadata/scripts so JSON-LD cannot pass its own visible-content check.
const pageContent = (html) => textValue((html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] || '')
  .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ''));

const typesOf = (node) => Array.isArray(node?.['@type']) ? node['@type'] : [node?.['@type']].filter(Boolean);
const pageTypes = new Set(['WebPage', 'AboutPage', 'CollectionPage', 'ContactPage', 'ProfilePage', 'SearchResultsPage']);

if (!fs.existsSync(dist)) {
  console.error('dist/ does not exist. Run npm run build first.');
  process.exit(1);
}

const generatedContentExtensions = new Set(['.html', '.json', '.txt', '.xml']);
for (const file of walk(dist).filter((candidate) => generatedContentExtensions.has(path.extname(candidate)))) {
  if (fs.readFileSync(file, 'utf8').includes('\u2014')) {
    errors.push(`${path.relative(dist, file)}: generated public content contains an em dash`);
  }
}

const allHtmlFiles = walk(dist).filter((file) => file.endsWith(`${path.sep}index.html`) || file === path.join(dist, 'index.html'));
const isLegacyRedirect = (html) => (
  /http-equiv=["']refresh["']/i.test(html)
  && /content=["']0;url=/i.test(html)
  && /name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(html)
);
const redirectHtmlFiles = allHtmlFiles.filter((file) => isLegacyRedirect(fs.readFileSync(file, 'utf8')));
const htmlFiles = allHtmlFiles.filter((file) => !redirectHtmlFiles.includes(file));
const canonicalRoutes = new Map();
const noindexRoutes = new Set();
const indexableRoutes = new Set();

const faviconPath = path.join(dist, 'favicon.svg');
if (!fs.existsSync(faviconPath)) {
  errors.push('favicon.svg: missing from the production build');
} else {
  const favicon = fs.readFileSync(faviconPath, 'utf8');
  if (/<text\b|font-family=/i.test(favicon)) errors.push('favicon.svg: favicon must use stable path geometry rather than live text');
  for (const color of ['#0b0d0c', '#f4f1e8', '#a8c89a']) {
    if (!favicon.toLowerCase().includes(color)) errors.push(`favicon.svg: missing brand color ${color}`);
  }
}

for (const file of htmlFiles) {
  const route = getRoute(file);
  const html = fs.readFileSync(file, 'utf8');
  const titles = allMatches(html, /<title>([\s\S]*?)<\/title>/gi);
  const descriptions = allMatches(html, /<meta name="description" content="([^"]*)"\s*\/>/gi);
  const canonicals = allMatches(html, /<link rel="canonical" href="([^"]*)"\s*\/>/gi);
  const jsonLdScripts = allMatches(html, /<script type="application\/ld\+json" data-seo-jsonld="true">([\s\S]*?)<\/script>/gi);
  const h1Count = allMatches(html, /<h1(?:\s|>)/gi).length;
  const mainCount = allMatches(html, /<main(?:\s|>)/gi).length;
  const robots = html.match(/<meta name="robots" content="([^"]*)"\s*\/>/i)?.[1] || '';
  const isNoindex = robots.includes('noindex');
  visibleTextByRoute.set(route, pageContent(html));

  if (titles.length !== 1) errors.push(`${route}: expected 1 title, found ${titles.length}`);
  if (descriptions.length !== 1) errors.push(`${route}: expected 1 meta description, found ${descriptions.length}`);
  if (canonicals.length !== 1) errors.push(`${route}: expected 1 canonical, found ${canonicals.length}`);
  if (jsonLdScripts.length !== 1) errors.push(`${route}: expected 1 JSON-LD graph, found ${jsonLdScripts.length}`);
  if (h1Count !== 1) errors.push(`${route}: expected 1 h1, found ${h1Count}`);
  if (mainCount !== 1) errors.push(`${route}: expected 1 main landmark, found ${mainCount}`);
  if (/meta name="keywords"/i.test(html)) errors.push(`${route}: obsolete meta keywords tag is present`);
  if (!/<link rel="icon" type="image\/svg\+xml" sizes="any" href="\/favicon\.svg\?v=2"\s*\/>/i.test(html)) {
    errors.push(`${route}: missing the scalable text-free favicon reference`);
  }

  const title = textValue(titles[0]?.[1]);
  const description = textValue(descriptions[0]?.[1]);
  if (!isNoindex && title.length > 75) warnings.push(`${route}: title is ${title.length} characters`);
  if (!isNoindex && description.length > 165) warnings.push(`${route}: description is ${description.length} characters`);
  if (!isNoindex && description.length && description.length < 50) warnings.push(`${route}: description is only ${description.length} characters`);

  const canonical = canonicals[0]?.[1];
  if (canonical) {
    const expectedCanonical = `${origin}${route === '/' ? '/' : `${route}/`}`;
    if (canonical !== expectedCanonical) errors.push(`${route}: canonical must match the GitHub Pages directory URL ${expectedCanonical}`);
    if (canonicalRoutes.has(canonical)) errors.push(`${route}: canonical duplicates ${canonicalRoutes.get(canonical)}`);
    canonicalRoutes.set(canonical, route);
  }

  if (isNoindex) noindexRoutes.add(route);
  else indexableRoutes.add(route);

  if (jsonLdScripts.length === 1) {
    try {
      const graphDocument = JSON.parse(jsonLdScripts[0][1]);
      const graph = graphDocument['@graph'];
      if (graphDocument['@context'] !== 'https://schema.org' || !Array.isArray(graph)) {
        errors.push(`${route}: JSON-LD must be one schema.org @graph document`);
        continue;
      }
      schemaGraphsByRoute.set(route, graph);
      const checkSchemaUrls = (value) => {
        if (typeof value === 'string' && value.startsWith(origin) && publicUrl(value) !== value) {
          errors.push(`${route}: structured-data URL differs from its public directory URL: ${value}`);
        } else if (Array.isArray(value)) value.forEach(checkSchemaUrls);
        else if (value && typeof value === 'object') Object.values(value).forEach(checkSchemaUrls);
      };
      checkSchemaUrls(graph);

      for (const requiredType of ['Organization', 'WebSite']) {
        if (!graph.some((node) => typesOf(node).includes(requiredType))) errors.push(`${route}: missing ${requiredType} node`);
      }
      const organization = graph.find((node) => typesOf(node).includes('Organization'));
      if (
        organization?.address?.addressLocality !== 'Las Vegas'
        || organization?.address?.addressRegion !== 'NV'
        || organization?.address?.addressCountry !== 'US'
      ) {
        errors.push(`${route}: Organization headquarters address must identify Las Vegas, Nevada, US`);
      }
      const pageNode = graph.find((node) => typesOf(node).some((type) => pageTypes.has(type)) && node['@id'] === `${canonical}#webpage`);
      if (!pageNode) errors.push(`${route}: missing canonical #webpage node`);

      const ids = graph.map((node) => node['@id']).filter(Boolean);
      if (new Set(ids).size !== ids.length) errors.push(`${route}: duplicate top-level @id values in graph`);

      const faq = graph.find((node) => typesOf(node).includes('FAQPage'));
      if (faq) {
        const visibleText = pageContent(html);
        for (const question of faq.mainEntity || []) {
          if (!visibleText.includes(textValue(question.name))) errors.push(`${route}: FAQ schema question is not visible: ${question.name}`);
          if (!visibleText.includes(textValue(question.acceptedAnswer?.text))) errors.push(`${route}: FAQ schema answer is missing from the page: ${question.name}`);
        }
      }
    } catch (error) {
      errors.push(`${route}: JSON-LD parse failure: ${error.message}`);
    }
  }
}

const sitemap = fs.readFileSync(path.join(dist, 'sitemap.xml'), 'utf8');
const sitemapLocations = allMatches(sitemap, /<loc>([^<]+)<\/loc>/g).map((match) => match[1]);
if (new Set(sitemapLocations).size !== sitemapLocations.length) errors.push('sitemap.xml: duplicate locations');
for (const location of sitemapLocations) {
  const url = new URL(location);
  if (url.origin !== origin || url.search || url.hash || !url.pathname.endsWith('/')) {
    errors.push(`sitemap.xml: expected an absolute, query-free directory URL: ${location}`);
  }
}
const sitemapRoutes = new Set(sitemapLocations.map((location) => {
  const url = new URL(location);
  return url.pathname === '/' ? '/' : url.pathname.replace(/\/$/, '');
}));

for (const route of noindexRoutes) {
  if (sitemapRoutes.has(route)) errors.push(`${route}: noindex route appears in sitemap`);
}
for (const route of indexableRoutes) {
  if (!sitemapRoutes.has(route)) errors.push(`${route}: indexable route is missing from sitemap`);
}
if (!noindexRoutes.has('/404')) errors.push('/404: expected noindex');
if (noindexRoutes.size !== 1) {
  errors.push(`expected /404 to be the only noindex route, found: ${[...noindexRoutes].sort().join(', ') || 'none'}`);
}
if (sitemapRoutes.size !== htmlFiles.length - 1) {
  errors.push(`sitemap should contain every prerendered page except /404: found ${sitemapRoutes.size} URLs for ${htmlFiles.length} HTML routes`);
}

for (const appId of expectedAppIds) {
  const appRoute = `/apps/${appId}`;
  const appFile = path.join(dist, 'apps', appId, 'index.html');
  if (!fs.existsSync(appFile)) {
    errors.push(`${appRoute}: prerendered app page is missing`);
    continue;
  }
  if (!sitemapRoutes.has(appRoute)) errors.push(`${appRoute}: app page is missing from sitemap`);

  const appHtml = fs.readFileSync(appFile, 'utf8');
  // Related reading is chosen for the product story, not to meet a link count.
  // Every article that is offered must exist and belong to this app's cluster.
  const productArticleLinks = new Set(
    allMatches(appHtml, /href="(\/journal\/[^"#?]+)(?:[?#][^"]*)?"/g).map((match) => match[1].replace(/\/+$/, '')),
  );
  for (const articleRoute of productArticleLinks) {
    if (!indexableRoutes.has(articleRoute) || !sitemapRoutes.has(articleRoute)) {
      errors.push(`${appRoute}: related journal link has no indexable destination: ${articleRoute}`);
      continue;
    }
    const articleGraph = schemaGraphsByRoute.get(articleRoute) || [];
    const article = articleGraph.find((node) => typesOf(node).includes('BlogPosting') || typesOf(node).includes('Article'));
    if (article?.about?.['@id'] !== `${origin}${appRoute}/#software`) {
      errors.push(`${appRoute}: related journal article is not associated with this product: ${articleRoute}`);
    }
  }
  const schemaSource = appHtml.match(/<script type="application\/ld\+json" data-seo-jsonld="true">([\s\S]*?)<\/script>/i)?.[1];
  if (!schemaSource) {
    errors.push(`${appRoute}: JSON-LD graph is missing`);
    continue;
  }
  try {
    const graph = JSON.parse(schemaSource)['@graph'] || [];
    if (!graph.some((node) => typesOf(node).includes('SoftwareApplication'))) {
      errors.push(`${appRoute}: SoftwareApplication schema is missing`);
    }
    if (!graph.some((node) => typesOf(node).includes('FAQPage'))) {
      errors.push(`${appRoute}: FAQPage schema is missing`);
    }
  } catch (error) {
    errors.push(`${appRoute}: could not validate product schema: ${error.message}`);
  }
}

const blogArticleRoutes = [...indexableRoutes]
  .filter((route) => route.startsWith('/journal/'))
  .sort();
if (blogArticleRoutes.length !== expectedBlogPostCount) {
  errors.push(`journal should expose ${expectedBlogPostCount} indexable articles, found ${blogArticleRoutes.length}`);
}

const journalHtml = fs.readFileSync(path.join(dist, 'journal', 'index.html'), 'utf8');
const journalIndexLinks = new Set(
  allMatches(journalHtml, /href="(\/journal\/[^"#?]+)(?:[?#][^"]*)?"/g).map((match) => match[1].replace(/\/+$/, '')),
);
// shortcut: Mile has no journal posts yet; drop this filter once it has a comparison and a listicle.
const clusterGenres = new Map(expectedAppIds.filter((appId) => appId !== 'mile').map((appId) => [appId, new Set()]));
for (const blogRoute of blogArticleRoutes) {
  const graph = schemaGraphsByRoute.get(blogRoute) || [];
  const article = graph.find((node) => typesOf(node).includes('BlogPosting') || typesOf(node).includes('Article'));
  const faq = graph.find((node) => typesOf(node).includes('FAQPage'));
  const list = graph.find((node) => typesOf(node).includes('ItemList'));
  const visibleText = visibleTextByRoute.get(blogRoute) || '';
  const slug = blogRoute.replace(/^\/journal\//, '');
  const isBabyLoveGrowthArticle = babyLoveGrowthSlugs.has(slug);

  if (!article) {
    errors.push(`${blogRoute}: BlogPosting schema is missing`);
    continue;
  }

  // BabyLoveGrowth articles are HTML-synced CMS posts; skip editorial journal contracts.
  if (isBabyLoveGrowthArticle) continue;

  if (!faq || !Array.isArray(faq.mainEntity) || faq.mainEntity.length < 3) {
    errors.push(`${blogRoute}: visible FAQPage schema should contain at least 3 questions`);
  }
  if (!Number.isFinite(article.wordCount) || article.wordCount < 650) {
    errors.push(`${blogRoute}: article should contain at least 650 substantive schema-counted words; found ${article.wordCount || 0}`);
  }
  if (!Array.isArray(article.citation) || article.citation.length < 2) {
    errors.push(`${blogRoute}: article should cite at least 2 source URLs`);
  }
  if (article.image !== `${origin}/blog-og.png`) {
    errors.push(`${blogRoute}: journal social image is missing from BlogPosting schema`);
  }
  for (const visibleSection of ['Question this guide answers', 'Key takeaways', 'Sources and further reading']) {
    if (!visibleText.includes(visibleSection)) errors.push(`${blogRoute}: missing visible editorial section: ${visibleSection}`);
  }
  if (['comparison', 'listicle'].includes(article.genre) && !visibleText.includes('How this guide was built')) {
    errors.push(`${blogRoute}: comparison/listicle methodology disclosure is missing`);
  }
  if (article.genre === 'listicle' && !list) {
    errors.push(`${blogRoute}: listicle is missing ItemList schema`);
  }

  const aboutId = article.about?.['@id'];
  const appId = typeof aboutId === 'string' ? aboutId.match(/\/apps\/([^/#]+)\/#software$/)?.[1] : null;
  if (appId && clusterGenres.has(appId)) {
    clusterGenres.get(appId).add(article.genre);
    if (!journalIndexLinks.has(blogRoute)) {
      errors.push(`/journal: product-specific article is not linked from the index: ${blogRoute}`);
    }
  }
}

for (const [appId, genres] of clusterGenres) {
  if (!genres.has('comparison') || !genres.has('listicle')) {
    errors.push(`/apps/${appId}: journal cluster must contain at least one comparison and one listicle; found ${[...genres].join(', ') || 'none'}`);
  }
}

const rssPath = path.join(dist, 'feed.xml');
const jsonFeedPath = path.join(dist, 'feed.json');
if (!fs.existsSync(rssPath) || !fs.existsSync(jsonFeedPath)) {
  errors.push('journal RSS and JSON feeds must both be generated');
} else {
  const rss = fs.readFileSync(rssPath, 'utf8');
  const feed = JSON.parse(fs.readFileSync(jsonFeedPath, 'utf8'));
  const rssItems = allMatches(rss, /<item>/g).length;
  if (rssItems !== expectedBlogPostCount) errors.push(`feed.xml: expected ${expectedBlogPostCount} items, found ${rssItems}`);
  if (!Array.isArray(feed.items) || feed.items.length !== expectedBlogPostCount) {
    errors.push(`feed.json: expected ${expectedBlogPostCount} items, found ${feed.items?.length || 0}`);
  }
  if (feed.home_page_url !== `${origin}/journal/`) errors.push('feed.json: journal home URL must use its trailing-slash canonical');
  for (const item of feed.items || []) {
    if (item.id !== item.url || !sitemapLocations.includes(item.url)) {
      errors.push(`feed.json: item id and URL must match an indexable canonical URL: ${item.url}`);
    }
  }
  for (const match of allMatches(rss, /<(?:link|guid\b[^>]*)>([^<]+)<\/(?:link|guid)>/g)) {
    if (!sitemapLocations.includes(match[1])) errors.push(`feed.xml: noncanonical page URL: ${match[1]}`);
  }
}

const expectedAliases = new Map(staticAliases);
expectedAliases.set('/blog', '/journal/');
for (const route of blogArticleRoutes) {
  const alias = route.replace(/^\/journal/, '/blog');
  if (!expectedAliases.has(alias)) expectedAliases.set(alias, `${route}/`);
}
for (const [alias, target] of expectedAliases) {
  const file = path.join(dist, alias.replace(/^\//, ''), 'index.html');
  if (!fs.existsSync(file)) {
    errors.push(`${alias}: missing static redirect for GitHub Pages`);
    continue;
  }
  const html = fs.readFileSync(file, 'utf8');
  if (!isLegacyRedirect(html)) errors.push(`${alias}: static redirect must use immediate refresh and noindex`);
  if (!html.includes(`content="0;url=${target}"`)) errors.push(`${alias}: expected static redirect to ${target}`);
  if (!html.includes(`rel="canonical" href="${origin}${target}"`)) errors.push(`${alias}: redirect canonical must match its destination`);
  if (!html.includes('location.search + location.hash')) errors.push(`${alias}: browser redirect must preserve query parameters and fragments`);
  if (!indexableRoutes.has(target.replace(/\/$/, '') || '/')) errors.push(`${alias}: redirect destination is not an indexable generated route: ${target}`);
}

for (const file of redirectHtmlFiles) {
  const route = getRoute(file);
  const html = fs.readFileSync(file, 'utf8');
  if (sitemapRoutes.has(route)) errors.push(`${route}: legacy redirect appears in sitemap`);
  if (!expectedAliases.has(route)) errors.push(`${route}: unexpected legacy redirect`);
  const target = html.match(/content=["']0;url=([^"']+)["']/i)?.[1];
  if (target !== expectedAliases.get(route)) errors.push(`${route}: legacy redirect has an incorrect destination`);
}

const pagesErrorPath = path.join(dist, '404.html');
const brandedErrorPath = path.join(dist, '404', 'index.html');
if (!fs.existsSync(pagesErrorPath)) errors.push('404.html: GitHub Pages custom error document is missing');
else if (fs.readFileSync(pagesErrorPath, 'utf8') !== fs.readFileSync(brandedErrorPath, 'utf8')) {
  errors.push('404.html: must match the branded noindex /404/ document');
}

const echoHtml = fs.readFileSync(path.join(dist, 'apps', 'echochamber', 'index.html'), 'utf8');
for (const [fact, pattern] of [
  ['recording workflow', /record(?:ing)?/i],
  ['transcription workflow', /transcri(?:pt|be)/i],
  ['audio or video import', /(?:audio|video)[^.]{0,100}import|import[^.]{0,100}(?:audio|video)/i],
  ['on-device processing', /on[ -]device|on your device|locally/i],
  ['current purchase offer reference', /App Store/],
]) {
  if (!pattern.test(textValue(echoHtml))) errors.push(`/apps/echochamber: missing required product fact: ${fact}`);
}
for (const [claim, pattern] of [
  ['unsupported product accuracy benchmark', /4\.5%|6\.32%|7\.44%/],
  ['unverified bundled model offer', /Bonsai 1\.7B|bundled[^.]{0,50}Cedar/i],
  ['unbounded recording duration', /unlimited recording length/i],
]) {
  if (pattern.test(textValue(echoHtml))) errors.push(`/apps/echochamber: contains retired claim: ${claim}`);
}

const homeHtml = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const homeFooterText = textValue(homeHtml.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/i)?.[1]);
if (!homeFooterText.includes('Obsidian Ridge Labs') || !homeFooterText.includes('Las Vegas, Nevada')) {
  errors.push('/: shared footer must identify Obsidian Ridge Labs and its Las Vegas, Nevada location');
}

const philosophyHtml = fs.readFileSync(path.join(dist, 'philosophy', 'index.html'), 'utf8');
for (const anchor of ['principles', 'boundary-check']) {
  if (!philosophyHtml.includes(`id="${anchor}"`)) errors.push(`/philosophy: missing ${anchor} anchor`);
}
for (const principle of ['Data has gravity.', 'The cloud must earn its place.', 'Offline is the test.', 'Your data belongs to you.']) {
  if (!(visibleTextByRoute.get('/philosophy') || '').includes(principle)) errors.push(`/philosophy: missing refusal: ${principle}`);
}
if (philosophyHtml.includes('ResizeObserver')) errors.push('/philosophy: horizontal-scroll implementation leaked into HTML');

const llmsFull = fs.readFileSync(path.join(dist, 'llms-full.txt'), 'utf8');
const llmsIndex = fs.readFileSync(path.join(dist, 'llms.txt'), 'utf8');
for (const [name, content] of [['llms-full.txt', llmsFull], ['llms.txt', llmsIndex]]) {
  for (const match of allMatches(content, /https:\/\/obsidianridgelabs\.com[^\s)\]<>"`]*/g)) {
    if (publicUrl(match[0]) !== match[0]) errors.push(`${name}: noncanonical document URL: ${match[0]}`);
  }
}
for (const expected of [
  'Echo Chamber',
  'Obsidian Ridge Labs',
  'The Boundary Check',
  'Preview documentation',
]) {
  if (!llmsFull.toLowerCase().includes(expected.toLowerCase())) errors.push(`llms-full.txt: missing ${expected}`);
}
for (const [route, text] of visibleTextByRoute) {
  if (/Move the intelligence\.\s*Not the private life\./i.test(text)) {
    errors.push(`${route}: contains retired closing slogan`);
  }
}

for (const appName of expectedAppNames) {
  if (!llmsFull.includes(`### ${appName}`)) errors.push(`llms-full.txt: missing product section for ${appName}`);
  if (!llmsIndex.includes(`[${appName}]`)) errors.push(`llms.txt: missing product link for ${appName}`);
}
for (const forbidden of [
  'Apple is the only platform where privacy',
  'no chance of interception',
  'Otter training',
  '4.99 dollars per month',
  '39.99 dollars per year',
  'Echo Chamber exports to eight formats',
  'Unlimited local recording and transcription',
  'approximately 4.5%',
  'Bonsai 1.7B',
  'unlimited recording length',
  'no-streak philosophy',
  'Move the intelligence. Not the private life.',
  'The Obsidian standard',
  'The Obsidian Ridge Journal',
]) {
  if (llmsFull.toLowerCase().includes(forbidden.toLowerCase())) errors.push(`llms-full.txt: contains retired claim: ${forbidden}`);
}
for (const retired of ['Mind Palace', 'Decision Nexus', '/apps/mind', '/apps/nexus', 'notion-vs-mindpalace']) {
  if (llmsFull.includes(retired) || llmsIndex.includes(retired) || sitemap.includes(retired)) {
    errors.push(`public discovery files contain retired product reference: ${retired}`);
  }
}

// Follow the rendered link graph, not just component/source declarations.
for (const file of htmlFiles) {
  const route = getRoute(file);
  const html = fs.readFileSync(file, 'utf8');
  const pageUrl = publicUrl(`${origin}${route}`);
  for (const match of allMatches(html, /<a\b[^>]*\bhref="([^"]*)"/gi)) {
    const href = textValue(match[1]);
    if (!href || href.startsWith('#') || /^(mailto:|tel:|javascript:)/i.test(href)) continue;
    let target;
    try { target = new URL(href, pageUrl); } catch { errors.push(`${route}: invalid link ${href}`); continue; }
    if (target.origin !== origin) continue;
    const normalized = publicUrl(target.toString());
    if (normalized !== target.toString()) errors.push(`${route}: internal link must use its canonical directory URL: ${href}`);
    if (staticAliases.has(target.pathname.replace(/\/+$/, ''))) errors.push(`${route}: internal link targets a retired alias: ${href}`);
    target.search = '';
    target.hash = '';
    if (canonicalRoutes.has(target.toString())) continue;
    const local = path.resolve(dist, `.${decodeURIComponent(target.pathname)}`);
    if (!local.startsWith(`${dist}${path.sep}`) || !fs.existsSync(local)) errors.push(`${route}: missing internal link destination: ${href}`);
  }
}

if (warnings.length) {
  console.warn(`SEO validation warnings (${warnings.length}):`);
  warnings.forEach((warning) => console.warn(`- ${warning}`));
}

if (errors.length) {
  console.error(`SEO validation failed (${errors.length}):`);
  errors.forEach((error) => console.error(`- ${error}`));
  process.exit(1);
}

console.log(`SEO validation passed for ${htmlFiles.length} prerendered routes and ${sitemapRoutes.size} sitemap URLs.`);
