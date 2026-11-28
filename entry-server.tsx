import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import ServerApp from './ServerApp';
import { setServerSEOContext } from './components/SEO';
import { products } from './data/products';
import { blogPosts as blogIndex } from './data/blog';
import hostedArchive from './data/hosted-blog.archive.json';
import type { BlogPost } from './types';
import { ArchiveArticleProvider } from './components/ArchiveArticleProvider';
import { knowledgeBases } from './data/kb';
import { collectionFaqs, echoFaqs, homeFaqs, productFaqs } from './data/faqs';
import { BOUNDARY_CHECK as philosophyFaqs } from './components/PhilosophyPage';
import { STANDARD_REFUSALS as standardRefusals } from './components/AxiomScroller';

const archiveBySlug = new Map((hostedArchive as BlogPost[]).map((post) => [post.id, post]));
const blogPosts = blogIndex.map((post) => {
  if (post.source !== 'hosted-archive') return post;
  const fullArticle = archiveBySlug.get(post.id);
  if (!fullArticle) throw new Error(`Archive body missing for published slug: ${post.id}`);
  return fullArticle;
});

// Render function called by prerender.js
export function render(url: string, context: any) {
  setServerSEOContext(context);
  const slug = new URL(url, 'https://obsidianridgelabs.com').pathname.match(/^\/journal\/([^/]+)\/?$/)?.[1];
  const initialArticle = slug ? archiveBySlug.get(decodeURIComponent(slug)) : undefined;
  context.archiveArticle = initialArticle || null;
  return ReactDOMServer.renderToString(
    <StaticRouter location={url}>
      <ArchiveArticleProvider initialArticle={initialArticle}>
        <ServerApp />
      </ArchiveArticleProvider>
    </StaticRouter>
  );
}

// Export lists of routes, products, and blogs for the prerender script
export const routes = [
  '/',
  '/download',
  '/philosophy',
  '/help',
  '/journal',
  '/terms',
  '/privacy',
  '/404',
  ...products.map(p => `/apps/${p.id}`),
  ...blogPosts.map(post => `/journal/${post.id}`),
  ...knowledgeBases.map(kb => `/help/${kb.appId}`),
  ...knowledgeBases.flatMap(kb => kb.articles.map(a => `/help/${kb.appId}/${a.id}`)),
];

export { products, blogPosts, knowledgeBases, collectionFaqs, echoFaqs, homeFaqs, philosophyFaqs, productFaqs, standardRefusals };
