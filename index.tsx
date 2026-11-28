import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { ArchiveArticleProvider } from './components/ArchiveArticleProvider';
import type { BlogPost } from './types';
import './index.css';
import './editorial.css';
import '@fontsource/manrope/latin-400.css';
import '@fontsource/manrope/latin-500.css';
import '@fontsource/manrope/latin-600.css';
import '@fontsource/manrope/latin-700.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import './styles/motion.css';
import './styles/void-system.css';
import './styles/luminous-system.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

let initialArticle: BlogPost | null = null;
const articlePayload = document.getElementById('archive-article-data')?.textContent;
if (articlePayload) {
  try {
    const parsed = JSON.parse(articlePayload) as BlogPost;
    const slug = location.pathname.match(/^\/journal\/([^/]+)\/?$/)?.[1];
    if (parsed.source === 'hosted-archive' && parsed.id === slug && typeof parsed.htmlContent === 'string') initialArticle = parsed;
  } catch {
    // A missing or damaged payload uses the same per-article fetch as SPA visits.
  }
}

// Hydrate if server-rendered HTML exists, otherwise create new root
if (rootElement.hasChildNodes()) {
  ReactDOM.hydrateRoot(
    rootElement,
    <React.StrictMode>
      <BrowserRouter>
        <ArchiveArticleProvider initialArticle={initialArticle}><App /></ArchiveArticleProvider>
      </BrowserRouter>
    </React.StrictMode>
  );
} else {
  const root = ReactDOM.createRoot(rootElement);
  root.render(
    <React.StrictMode>
      <BrowserRouter>
        <ArchiveArticleProvider initialArticle={initialArticle}><App /></ArchiveArticleProvider>
      </BrowserRouter>
    </React.StrictMode>
  );
}
