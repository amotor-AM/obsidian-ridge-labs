import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { staticAliases } from '../lib/public-urls.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const workerModule = await import(pathToFileURL(path.join(dist, 'server', 'index.js')).href);
const worker = workerModule.default;

const assets = {
  fetch: async (request) => {
    const url = new URL(request.url);
    const relative = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
    const file = path.resolve(dist, relative);
    if (!file.startsWith(`${dist}${path.sep}`) && file !== path.join(dist, 'index.html')) return new Response('Not found', { status: 404 });
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return new Response('Not found', { status: 404 });

    const extension = path.extname(file);
    const contentType = extension === '.html'
      ? 'text/html; charset=utf-8'
      : extension === '.xml'
        ? 'application/xml; charset=utf-8'
        : extension === '.txt'
          ? 'text/plain; charset=utf-8'
          : 'application/octet-stream';
    return new Response(request.method === 'HEAD' ? null : fs.readFileSync(file), {
      status: 200,
      headers: { 'Content-Type': contentType },
    });
  },
};

const fetchSite = (pathname, options = {}) => worker.fetch(
  new Request(`https://preview.example${pathname}`, options),
  { ASSETS: assets },
);

const cases = [
  { path: '/', status: 200 },
  { path: '/philosophy', status: 301, location: '/philosophy/' },
  { path: '/philosophy/', options: { headers: { Accept: 'text/html' } }, status: 200 },
  { path: '/philosophy/', options: { method: 'HEAD' }, status: 200 },
  ...['echochamber', 'vault', 'molehill', 'cove', 'wove', 'mettle', 'memora', 'trove', 'kith', 'mise', 'mile']
    .flatMap((appId) => [
      { path: `/apps/${appId}`, status: 301, location: `/apps/${appId}/` },
      { path: `/apps/${appId}/`, options: { headers: { Accept: 'text/html' } }, status: 200 },
    ]),
  ...[...staticAliases, ['/blog', '/journal/'], ['/blog/otter-vs-echo', '/journal/otter-vs-echo/']]
    .flatMap(([alias, target]) => [
      { path: alias, status: 301, location: target },
      { path: `${alias}/`, status: 301, location: target },
    ]),
  { path: '/blog/notion-vs-mindpalace/?utm_source=legacy', status: 301, location: '/journal/private-ai-journal-guide/?utm_source=legacy' },
  { path: '/help/cove/ipad?embed=1', status: 301, location: '/help/cove/ipad/?embed=1' },
  { path: '/404', status: 301, location: '/404/' },
  { path: '/404/', options: { headers: { Accept: 'text/html' } }, status: 404 },
  { path: '/definitely-not-a-route', options: { headers: { Accept: '*/*' } }, status: 404 },
  { path: '/definitely-not-a-route/', options: { method: 'HEAD' }, status: 404 },
  { path: '/robots.txt', options: { headers: { Accept: 'text/plain' } }, status: 200 },
  { path: '/feed.xml', status: 200 },
];

const errors = [];
for (const testCase of cases) {
  const response = await fetchSite(testCase.path, testCase.options);
  if (response.status !== testCase.status) {
    errors.push(`${testCase.path}: expected ${testCase.status}, received ${response.status}`);
  }
  if (testCase.location) {
    const location = response.headers.get('Location');
    const target = location ? new URL(location) : null;
    if (!target || `${target.pathname}${target.search}` !== testCase.location) {
      errors.push(`${testCase.path}: expected redirect to ${testCase.location}, received ${location || 'none'}`);
    }
    if (target && !testCase.path.startsWith('/404')) {
      const destination = await fetchSite(`${target.pathname}${target.search}`);
      if (destination.status !== 200) errors.push(`${testCase.path}: redirect destination returned ${destination.status}, expected 200`);
    }
  }
  for (const header of ['Referrer-Policy', 'X-Content-Type-Options', 'Permissions-Policy']) {
    if (!response.headers.has(header)) errors.push(`${testCase.path}: missing ${header}`);
  }
}

if (errors.length) {
  console.error(`Worker validation failed (${errors.length}):`);
  errors.forEach((error) => console.error(`- ${error}`));
  process.exit(1);
}

console.log(`Worker validation passed for ${cases.length} routing and header cases.`);
