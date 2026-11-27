import React, { forwardRef } from 'react';
import { Link as RouterLink, type LinkProps } from 'react-router-dom';
import { publicUrl } from '../lib/public-urls.js';

/** Keep crawlable internal links aligned with the directory URLs served by Pages. */
const SiteLink = forwardRef<HTMLAnchorElement, LinkProps>(({ to, ...props }, ref) => {
  const destination = typeof to === 'string'
    ? publicUrl(to)
    : { ...to, pathname: publicUrl(to.pathname) };
  return <RouterLink {...props} ref={ref} to={destination} />;
});

SiteLink.displayName = 'SiteLink';
export default SiteLink;
