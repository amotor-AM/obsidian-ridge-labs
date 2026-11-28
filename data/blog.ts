import type { BlogPost } from '../types';
import { coreBlogPosts } from './blog/core';
import { echoVaultMolehillPosts } from './blog/cluster-echo-vault-molehill';
import { coveWoveMettlePosts } from './blog/cluster-cove-wove-mettle';
import { memoraTroveKithPosts } from './blog/cluster-memora-trove-kith';
import { misePosts } from './blog/cluster-mise';
import hostedArchive from './hosted-blog.index.json';

/**
 * Editorial ordering is deliberate: foundational guides lead, followed by the
 * released product and then each in-development product cluster. Routes,
 * sitemap entries, article schema, and discovery files all consume this list.
 * The hosted archive is a checked-in, locally maintained snapshot. Remote CMS
 * drafts never enter this published list or overwrite corrected archive copy.
 */
const editorialBlogPosts: BlogPost[] = [
  ...coreBlogPosts,
  ...echoVaultMolehillPosts,
  ...coveWoveMettlePosts,
  ...memoraTroveKithPosts,
  ...misePosts,
].map((post) => ({ ...post, source: post.source || 'editorial' }));

const archivedBlogPosts = hostedArchive as BlogPost[];

export const blogPosts: BlogPost[] = [
  ...editorialBlogPosts,
  ...archivedBlogPosts,
];

const publishedIds = new Set<string>();
for (const post of blogPosts) {
  if (publishedIds.has(post.id)) throw new Error(`Duplicate published journal slug: ${post.id}`);
  publishedIds.add(post.id);
}

export const getBlogPost = (id: string) => blogPosts.find((post) => post.id === id);
export const isHostedArchivePost = (post: BlogPost) => post.source === 'hosted-archive';
