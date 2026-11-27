export const SITE_ORIGIN = 'https://obsidianridgelabs.com';

const documentRoots = new Set(['/', '/download', '/philosophy', '/help', '/journal', '/blog', '/privacy', '/terms', '/404', '/manifesto', '/standard']);
const isDocumentPath = (pathname) => {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (documentRoots.has(normalized)) return true;
  return /^\/(apps|help|journal|blog)\//.test(normalized)
    && !normalized.split('/').at(-1).includes('.');
};

/** Match the directory URLs served by GitHub Pages without changing file URLs. */
export const publicUrl = (value) => {
  if (typeof value !== 'string' || /\s/.test(value)) return value;
  const relative = value.startsWith('/') && !value.startsWith('//');
  const sameSite = value === SITE_ORIGIN
    || ['/', '?', '#'].some((suffix) => value.startsWith(`${SITE_ORIGIN}${suffix}`));
  if (!relative && !sameSite) return value;
  const url = new URL(value, SITE_ORIGIN);
  if (url.origin !== SITE_ORIGIN || !isDocumentPath(url.pathname)) return value;
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/`;
  return relative ? `${url.pathname}${url.search}${url.hash}` : url.toString();
};

/** Normalize URL-valued strings, including nested supplied JSON-LD nodes. */
export const publicSchemaUrls = (value) => {
  if (Array.isArray(value)) return value.map(publicSchemaUrls);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, publicSchemaUrls(item)]));
  }
  return typeof value === 'string' && value.startsWith(SITE_ORIGIN) ? publicUrl(value) : value;
};

export const staticAliases = new Map([
  ['/apps/echo', '/apps/echochamber/'],
  ['/apps/mind', '/apps/cove/'],
  ['/apps/nexus', '/download/'],
  ['/manifesto', '/philosophy/'],
  ['/standard', '/philosophy/'],
  ['/help/cove/apple-watch', '/help/cove/ipad/'],
  ['/blog/notion-vs-mindpalace', '/journal/private-ai-journal-guide/'],
]);
