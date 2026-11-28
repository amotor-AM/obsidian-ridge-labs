import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { createHash } from 'node:crypto';
import ts from 'typescript';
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
const archiveArticles = JSON.parse(fs.readFileSync(path.join(root, 'data', 'hosted-blog.archive.json'), 'utf8'));
const archiveIndex = JSON.parse(fs.readFileSync(path.join(root, 'data', 'hosted-blog.index.json'), 'utf8'));
const migrationManifest = JSON.parse(fs.readFileSync(path.join(root, 'data', 'hosted-blog.migration.json'), 'utf8'));
if (!Array.isArray(archiveArticles) || !Array.isArray(archiveIndex) || !Array.isArray(migrationManifest.articles)) {
  throw new Error('Hosted archive and migration manifest must contain article arrays.');
}
const archiveBySlug = new Map(archiveArticles.map((post) => [post.id, post]));
const archiveIndexBySlug = new Map(archiveIndex.map((post) => [post.id, post]));
const migrationBySlug = new Map(migrationManifest.articles.map((entry) => [entry.slug, entry]));
if (archiveBySlug.size !== archiveArticles.length) errors.push('hosted archive: duplicate article slugs');
if (migrationBySlug.size !== migrationManifest.articles.length) errors.push('migration manifest: duplicate article slugs');
if (archiveBySlug.size !== migrationBySlug.size) errors.push('hosted archive and migration manifest article counts differ');
if (archiveIndexBySlug.size !== archiveIndex.length || archiveIndexBySlug.size !== archiveBySlug.size) errors.push('archive metadata index must contain every archived slug exactly once');
for (const post of archiveArticles) {
  const metadata = archiveIndexBySlug.get(post.id);
  if (!metadata) { errors.push(`${post.id}: metadata index entry is missing`); continue; }
  for (const field of ['id', 'title', 'seoTitle', 'date', 'modified', 'readTime', 'category', 'tags', 'excerpt', 'seoDescription', 'contentType', 'searchIntent', 'source', 'heroImageUrl', 'heroImageAlt', 'originalUrl']) {
    if (JSON.stringify(metadata[field]) !== JSON.stringify(post[field])) errors.push(`${post.id}: metadata index ${field} differs from reviewed archive`);
  }
  for (const field of ['htmlContent', 'plainTextContent', 'tableOfContents', 'citationUrls', 'jsonLd', 'faqJsonLd']) {
    if (metadata[field] !== undefined) errors.push(`${post.id}: full article field ${field} must not enter the shared client metadata index`);
  }
  if (!Array.isArray(metadata.blocks) || metadata.blocks.length || !Number.isFinite(metadata.wordCount) || metadata.wordCount !== (post.plainTextContent || '').trim().split(/\s+/).filter(Boolean).length) {
    errors.push(`${post.id}: metadata index requires an empty block list and an accurate body word count`);
  }
}
if (migrationManifest.sourceOrigin !== 'https://blog.obsidianridgelabs.com') errors.push('migration manifest: unexpected source origin');
if (!Number.isFinite(Date.parse(migrationManifest.importedAt))) errors.push('migration manifest: importedAt must be an ISO timestamp');
const sourceOrigin = migrationManifest.sourceOrigin;
const packageScripts = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts || {};
for (const name of ['prebuild', 'build', 'predev', 'dev']) {
  if (/babylovegrowth/i.test(packageScripts[name] || '')) errors.push(`${name}: remote CMS synchronization must not run during local builds or development`);
}
if (/BABYLOVEGROWTH_BLOG_API_KEY/.test(fs.readFileSync(path.join(root, '.github', 'workflows', 'deploy.yml'), 'utf8'))) {
  errors.push('deployment workflow must build the reviewed local archive without a remote CMS key');
}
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
const decodeEntities = (value) => String(value || '').replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp|ndash|mdash|hellip|lsquo|rsquo|ldquo|rdquo|copy|reg|trade|colon|tab|newline);/gi, (entity, code) => {
  if (code.startsWith('#')) {
    const point = code[1].toLowerCase() === 'x' ? Number.parseInt(code.slice(2), 16) : Number.parseInt(code.slice(1), 10);
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity;
  }
  return ({ amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', ndash: '\u2013', mdash: '\u2014', hellip: '\u2026', lsquo: '\u2018', rsquo: '\u2019', ldquo: '\u201c', rdquo: '\u201d', copy: '\u00a9', reg: '\u00ae', trade: '\u2122', colon: ':', tab: '\t', newline: '\n' })[code.toLowerCase()];
});
const textValue = (value) => String(value || '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&(?:#x[\da-f]+|#\d+|[a-z]+);/gi, decodeEntities)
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
const { blogPosts: publishedBlogPosts, routes: publishedRoutes } = await import(pathToFileURL(path.join(root, 'dist-server', 'entry-server.js')).href);
const editorialSlugs = new Set(publishedBlogPosts.filter((post) => post.source === 'editorial').map((post) => post.id));
const publishedSlugs = new Set(publishedBlogPosts.map((post) => post.id));
const expectedBlogPostCount = editorialSlugs.size + migrationBySlug.size;
if (publishedSlugs.size !== publishedBlogPosts.length) errors.push('published journal: duplicate article slugs');
if (publishedBlogPosts.some((post) => !['editorial', 'hosted-archive'].includes(post.source))) {
  errors.push('published journal: unreviewed remote CMS articles must not be included');
}
for (const slug of migrationBySlug.keys()) {
  if (!archiveBySlug.has(slug) || !publishedSlugs.has(slug)) errors.push(`${slug}: manifest article is missing from the archive or published journal`);
  if (editorialSlugs.has(slug)) errors.push(`${slug}: archive slug collides with an editorial article`);
}
for (const slug of archiveBySlug.keys()) {
  if (!migrationBySlug.has(slug)) errors.push(`${slug}: archive article lacks migration provenance`);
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
  const articlePreloads = allMatches(html, /<script type="application\/json" id="archive-article-data">([\s\S]*?)<\/script>/gi);
  const archiveSlug = route.replace(/^\/journal\//, '');
  const archivePost = route.startsWith('/journal/') ? archiveBySlug.get(archiveSlug) : undefined;
  if (articlePreloads.length !== (archivePost ? 1 : 0)) errors.push(`${route}: only the matching archive article may be embedded for hydration`);
  if (archivePost && articlePreloads.length === 1) {
    try {
      if (articlePreloads[0][1].includes('<') || JSON.stringify(JSON.parse(articlePreloads[0][1])) !== JSON.stringify(archivePost)) {
        errors.push(`${route}: hydration payload is unsafe or differs from the reviewed article`);
      }
    } catch { errors.push(`${route}: invalid archive hydration payload`); }
  }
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
const declaredIndexableRoutes = new Set(publishedRoutes.filter((route) => route !== '/404'));
for (const route of declaredIndexableRoutes) {
  if (!indexableRoutes.has(route)) errors.push(`${route}: published source route was not generated as indexable HTML`);
}
if (declaredIndexableRoutes.size !== indexableRoutes.size) errors.push('generated indexable-route count differs from the published source route list');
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
const sha256 = (content) => createHash('sha256').update(content).digest('hex');
const archiveBodyHashes = new Map(archiveArticles.filter((post) => post.htmlContent).map((post) => [sha256(post.htmlContent), post.id]));
for (const file of walk(path.join(dist, 'assets')).filter((candidate) => candidate.endsWith('.js'))) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const visit = (node) => {
    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && node.text.length > 100) {
      const archivedSlug = archiveBodyHashes.get(sha256(node.text));
      if (archivedSlug) errors.push(`${path.basename(file)}: full archive body ${archivedSlug} was bundled into shared client JavaScript`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}
const isJournalDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}\.\d{2}\.\d{2}$/.test(value)) return false;
  const iso = value.replace(/\./g, '-');
  const parsed = new Date(`${iso}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso;
};
const imageManifest = new Map();
if (!Array.isArray(migrationManifest.images)) errors.push('migration manifest: final mirrored-image mappings are missing');
for (const image of migrationManifest.images || []) {
  if (!/^https?:\/\//.test(image.sourceUrl || '') || !/^\/images\/journal-archive\/[a-zA-Z0-9._-]+$/.test(image.localPath || '')) {
    errors.push(`migration manifest: invalid mirrored-image mapping ${image.localPath || ''}`);
    continue;
  }
  if (imageManifest.has(image.localPath) && imageManifest.get(image.localPath).sha256 !== image.sha256) {
    errors.push(`${image.localPath}: conflicting mirrored-image hashes`);
  }
  imageManifest.set(image.localPath, image);
  const imageFile = path.join(dist, image.localPath.replace(/^\//, ''));
  if (!fs.existsSync(imageFile)) errors.push(`${image.localPath}: mirrored image missing from build`);
  else if (!/^[a-f0-9]{64}$/.test(image.sha256 || '') || sha256(fs.readFileSync(imageFile)) !== image.sha256) {
    errors.push(`${image.localPath}: mirrored image differs from migration provenance`);
  }
}

const validateArchivedArticle = (post, article, html, route) => {
  const provenance = migrationBySlug.get(post.id);
  if (!provenance) return;
  if (post.source !== 'hosted-archive') errors.push(`${route}: incorrect archive source label`);
  if (post.originalUrl !== provenance.sourceUrl || provenance.sourceUrl !== `${sourceOrigin}/blog/${post.id}`) {
    errors.push(`${route}: source URL does not match preserved source slug`);
  }
  if (!/^[a-f0-9]{64}$/.test(provenance.sourceSha256 || '')) errors.push(`${route}: original source checksum is missing`);
  if (provenance.productClaimsReviewed !== true || !Array.isArray(provenance.corrections)) {
    errors.push(`${route}: product-claim review and correction provenance is incomplete`);
  }
  if (!isJournalDate(provenance.originalPublishedDate) || post.date !== provenance.originalPublishedDate) {
    errors.push(`${route}: original publication date must be preserved from provenance`);
  }
  if (provenance.originalModifiedDate && !isJournalDate(provenance.originalModifiedDate)) errors.push(`${route}: invalid original modification date`);
  if (!isJournalDate(post.date) || (post.modified && (!isJournalDate(post.modified) || post.modified < post.date))) {
    errors.push(`${route}: invalid article publication/modification dates`);
  }
  if (post.appId && provenance.reviewedAppId !== post.appId) errors.push(`${route}: product association lacks explicit review provenance`);
  if (post.jsonLd || post.faqJsonLd) errors.push(`${route}: imported schema must be discarded and rebuilt locally`);
  const body = post.htmlContent || '';
  if (!body.trim() || sha256(body) !== provenance.correctedHtmlSha256) errors.push(`${route}: corrected HTML differs from its reviewed checksum`);
  if (/<\s*\/?(?:script|style|iframe|object|embed|form|input|button|textarea|select|link|meta|base|svg|math|h1)\b/i.test(body)
    || /\s(?:on[a-z]+|srcdoc|style|srcset)\s*=/i.test(body)
    || /\b(?:href|src)\s*=\s*[^"'\s]/i.test(body)) errors.push(`${route}: unsafe, unsanitized or document-level markup in archive body`);
  if (!post.plainTextContent?.trim() || post.plainTextContent.replace(/\s+/g, ' ').trim() !== textValue(body)) {
    errors.push(`${route}: plain text must cover the corrected HTML body`);
  }
  if (!html.includes(body)) errors.push(`${route}: generated article body is missing or truncated`);
  const articleDataFile = path.join(dist, 'journal-content', `${post.id}.json`);
  if (!fs.existsSync(articleDataFile)) errors.push(`${route}: per-article SPA data is missing`);
  else if (JSON.stringify(JSON.parse(fs.readFileSync(articleDataFile, 'utf8'))) !== JSON.stringify(post)) errors.push(`${route}: SPA article data differs from reviewed SSR content`);
  const anchors = allMatches(body, /<a\b[^>]*\bhref=["']([^"']*)["']/gi).map((match) => decodeEntities(match[1]));
  for (const href of anchors) {
    let target;
    try { target = new URL(href, `${origin}${route}/`); } catch { errors.push(`${route}: malformed archive link ${href}`); continue; }
    if (!['http:', 'https:', 'mailto:', 'tel:'].includes(target.protocol)) errors.push(`${route}: unsafe archive link ${href}`);
    if (target.origin === sourceOrigin) errors.push(`${route}: article still links to the retired blog host: ${href}`);
  }
  const citations = post.citationUrls;
  if (!Array.isArray(citations) || new Set(citations).size !== citations.length) errors.push(`${route}: citation URL list must be present and unique`);
  for (const citation of citations || []) {
    if (!/^https?:\/\//.test(citation) || !anchors.includes(citation)) errors.push(`${route}: schema citation is not a visible article link: ${citation}`);
  }
  if (JSON.stringify([...(article.citation || [])].sort()) !== JSON.stringify([...(citations || [])].sort())) {
    errors.push(`${route}: rebuilt schema citations differ from visible local citation data`);
  }
  const bodyImageUrls = allMatches(body, /<img\b[^>]*\bsrc=["']([^"']+)["']/gi).map((match) => decodeEntities(match[1]));
  const referencedImages = new Set([...bodyImageUrls, ...(post.heroImageUrl ? [post.heroImageUrl] : [])]);
  const declaredImages = new Set(provenance.imageUrls || []);
  if (JSON.stringify([...referencedImages].sort()) !== JSON.stringify([...declaredImages].sort())) errors.push(`${route}: final image coverage differs from migration manifest`);
  for (const imageUrl of referencedImages) {
    if (!imageManifest.has(imageUrl)) errors.push(`${route}: article image is not covered by a verified local mirror: ${imageUrl}`);
  }
  if (post.heroImageUrl && !allMatches(html, /<img\b[^>]*\bsrc=["']([^"']+)["']/gi).some((match) => decodeEntities(match[1]) === post.heroImageUrl)) {
    errors.push(`${route}: article hero image is not visible`);
  }
  for (const tag of allMatches(body, /<img\b[^>]*>/gi)) {
    if (!/\balt=["'][^"']*["']/i.test(tag[0])) errors.push(`${route}: article image is missing its alt attribute`);
  }
  const bodyIds = allMatches(body, /\bid=["']([^"']+)["']/gi).map((match) => match[1]);
  if (bodyIds.length !== new Set(bodyIds).size) errors.push(`${route}: duplicate imported heading/element ids`);
  if (!Array.isArray(post.tableOfContents)) errors.push(`${route}: imported heading index is missing`);
  for (const heading of post.tableOfContents || []) {
    if (!bodyIds.includes(heading.id) || !textValue(body).includes(textValue(heading.label))) errors.push(`${route}: table-of-contents entry has no matching visible anchor: ${heading.id}`);
  }
  if (article.url !== `${origin}${route}/` || article.headline !== post.title || article.datePublished !== post.date.replace(/\./g, '-')) {
    errors.push(`${route}: rebuilt article identity or publication metadata differs from the local article`);
  }
  const expectedImage = post.heroImageUrl ? new URL(post.heroImageUrl, origin).toString() : `${origin}/blog-og.png`;
  if (article.image !== expectedImage) errors.push(`${route}: rebuilt article image does not match its visible local image`);
  const expectedWords = (post.plainTextContent || '').trim().split(/\s+/).filter(Boolean).length;
  if (!expectedWords || article.wordCount !== expectedWords) errors.push(`${route}: schema word count does not cover the corrected HTML text`);
  if (!journalIndexLinks.has(route)) errors.push(`${route}: archive article is not linked from the server-rendered Journal index`);
  if (!html.includes('Locally maintained by Obsidian Ridge Labs') || /synced onto[^<]*at build time/.test(html)) errors.push(`${route}: inaccurate archive publishing label`);
};

for (const blogRoute of blogArticleRoutes) {
  const graph = schemaGraphsByRoute.get(blogRoute) || [];
  const article = graph.find((node) => typesOf(node).includes('BlogPosting') || typesOf(node).includes('Article'));
  const faq = graph.find((node) => typesOf(node).includes('FAQPage'));
  const list = graph.find((node) => typesOf(node).includes('ItemList'));
  const visibleText = visibleTextByRoute.get(blogRoute) || '';
  const slug = blogRoute.replace(/^\/journal\//, '');

  if (!article) {
    errors.push(`${blogRoute}: BlogPosting schema is missing`);
    continue;
  }

  if (archiveBySlug.has(slug)) {
    validateArchivedArticle(archiveBySlug.get(slug), article, fs.readFileSync(path.join(dist, 'journal', slug, 'index.html'), 'utf8'), blogRoute);
    continue;
  }
  if (!editorialSlugs.has(slug)) errors.push(`${blogRoute}: article lacks a recognized local publication source`);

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
for (const post of archiveArticles) {
  if (post.plainTextContent && !llmsFull.includes(post.plainTextContent)) errors.push(`${post.id}: full corrected archive text is absent from the discovery export`);
}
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
