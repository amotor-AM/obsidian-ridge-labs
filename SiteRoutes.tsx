import React from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { publicUrl } from './lib/public-urls.js';

export interface SiteRouteComponents {
  Home: React.ElementType;
  ProductDetail: React.ElementType;
  EchoDetail: React.ElementType;
  DownloadPage: React.ElementType;
  PhilosophyPage: React.ElementType;
  BlogList: React.ElementType;
  BlogPost: React.ElementType;
  TermsOfService: React.ElementType;
  PrivacyPolicy: React.ElementType;
  HelpHome: React.ElementType;
  HelpArticle: React.ElementType;
  NotFound: React.ElementType;
}

const LegacyRedirect: React.FC<{ to: string }> = ({ to }) => {
  const { search, hash } = useLocation();
  return <Navigate to={`${publicUrl(to)}${search}${hash}`} replace />;
};

const BlogSlugRedirect: React.FC = () => {
  const { id } = useParams();
  return <LegacyRedirect to={id ? `/journal/${id}` : '/journal'} />;
};

/** One route map shared by lazy browser modules and eager prerender modules. */
const SiteRoutes: React.FC<{ components: SiteRouteComponents }> = ({ components }) => {
  const {
    Home,
    ProductDetail,
    EchoDetail,
    DownloadPage,
    PhilosophyPage,
    BlogList,
    BlogPost,
    TermsOfService,
    PrivacyPolicy,
    HelpHome,
    HelpArticle,
    NotFound,
  } = components;

  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/download" element={<DownloadPage />} />
      <Route path="/apps/echo" element={<LegacyRedirect to="/apps/echochamber" />} />
      <Route path="/apps/mind" element={<LegacyRedirect to="/apps/cove" />} />
      <Route path="/apps/nexus" element={<LegacyRedirect to="/download" />} />
      <Route path="/apps/echochamber" element={<EchoDetail />} />
      <Route path="/apps/:id" element={<ProductDetail />} />
      <Route path="/philosophy" element={<PhilosophyPage />} />
      <Route path="/manifesto" element={<LegacyRedirect to="/philosophy" />} />
      <Route path="/standard" element={<LegacyRedirect to="/philosophy" />} />
      <Route path="/help/cove/apple-watch" element={<LegacyRedirect to="/help/cove/ipad" />} />
      <Route path="/help" element={<HelpHome />} />
      <Route path="/help/:appId" element={<HelpArticle />} />
      <Route path="/help/:appId/:articleId" element={<HelpArticle />} />
      <Route path="/journal" element={<BlogList />} />
      <Route path="/journal/:id" element={<BlogPost />} />
      <Route path="/blog" element={<LegacyRedirect to="/journal" />} />
      <Route path="/blog/notion-vs-mindpalace" element={<LegacyRedirect to="/journal/private-ai-journal-guide" />} />
      <Route path="/blog/:id" element={<BlogSlugRedirect />} />
      <Route path="/terms" element={<TermsOfService />} />
      <Route path="/privacy" element={<PrivacyPolicy />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
};

export default SiteRoutes;
