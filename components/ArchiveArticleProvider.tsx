import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { BlogPost } from '../types';

const ArchiveContext = createContext<Map<string, BlogPost> | null>(null);

export const ArchiveArticleProvider: React.FC<{ initialArticle?: BlogPost | null; children: React.ReactNode }> = ({ initialArticle, children }) => {
  const cache = useRef(new Map<string, BlogPost>());
  if (initialArticle && !cache.current.has(initialArticle.id)) cache.current.set(initialArticle.id, initialArticle);
  return <ArchiveContext.Provider value={cache.current}>{children}</ArchiveContext.Provider>;
};

export const useArchiveArticle = (slug: string | undefined, enabled: boolean) => {
  const cache = useContext(ArchiveContext);
  const [result, setResult] = useState<{ slug?: string; article?: BlogPost; error?: string }>(() => ({ slug, article: slug ? cache?.get(slug) : undefined }));
  const article = slug ? (result.article?.id === slug ? result.article : cache?.get(slug)) : undefined;

  useEffect(() => {
    if (!enabled || !slug || cache?.has(slug)) return;
    const controller = new AbortController();
    setResult({ slug });
    fetch(`/journal-content/${encodeURIComponent(slug)}.json`, { signal: controller.signal, cache: 'no-cache' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Article content is unavailable.');
        const loaded = await response.json() as BlogPost;
        if (loaded.id !== slug || loaded.source !== 'hosted-archive' || typeof loaded.htmlContent !== 'string' || !Array.isArray(loaded.blocks)) {
          throw new Error('Article content could not be verified.');
        }
        if (controller.signal.aborted) return;
        cache?.set(slug, loaded);
        setResult({ slug, article: loaded });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setResult({ slug, error: error instanceof Error ? error.message : 'Article content is unavailable.' });
      });
    return () => controller.abort();
  }, [slug, enabled, cache]);

  return { article, error: enabled && !article && result.slug === slug ? result.error : undefined };
};
