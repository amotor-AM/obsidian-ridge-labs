import slugs from './legacy-blog-slugs.json' with { type: 'json' };

const knownArticles = new Set(slugs);
const mainOrigin = 'https://obsidianridgelabs.com';

// Standalone Cloudflare Worker for the retired blog host. This is not deployed
// by GitHub Pages and must be activated in the domain's Cloudflare account.
export default {
  async fetch(request) {
    const source = new URL(request.url);
    if (source.hostname !== 'blog.obsidianridgelabs.com') {
      return new Response('Not found', { status: 404 });
    }
    if (!['GET', 'HEAD'].includes(request.method)) {
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    const pathname = source.pathname.replace(/\/+$/, '') || '/';
    if (pathname === '/robots.txt') {
      return new Response('User-agent: *\nAllow: /\nSitemap: https://obsidianridgelabs.com/sitemap.xml\n', {
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      });
    }
    let destination;
    if (pathname === '/' || pathname === '/blog') destination = '/journal/';
    else if (pathname === '/sitemap.xml') destination = '/sitemap.xml';
    else if (pathname === '/feed.xml' || pathname === '/rss.xml') destination = '/feed.xml';
    else if (pathname === '/feed.json') destination = '/feed.json';
    else {
      const match = pathname.match(/^\/blog\/([a-z0-9]+(?:-[a-z0-9]+)*)$/);
      if (match && knownArticles.has(match[1])) destination = `/journal/${match[1]}/`;
    }
    if (!destination) {
      return new Response('This page was not found. Visit https://obsidianridgelabs.com/journal/ for the article index.\n', {
        status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' },
      });
    }
    const target = new URL(destination, mainOrigin);
    target.search = source.search;
    return Response.redirect(target.toString(), 301);
  },
};
