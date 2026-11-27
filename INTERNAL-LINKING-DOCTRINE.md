# Internal linking and search maintenance

Obsidian Ridge Labs publishes a GitHub Pages site from `main`. The production build is the source of truth for routes, canonical URLs, sitemaps, feeds, and discovery files. Preserve the actual product facts and brand names in BRAND-DOCTRINE.md.

## Link for the reader's next task

Use contextual links where they help someone compare an app, check requirements, understand a processing boundary, follow a guide, or find a related explanation. Write descriptive anchors in ordinary language. Navigation and the footer provide reliable collection, journal, help, and legal routes.

There is no universal minimum link count, equal-link-equity quota, two-click requirement, or requirement to put every article in every footer. Avoid irrelevant links inserted solely to satisfy a count. A useful page must be discoverable through appropriate hubs and must not depend on a search form or a JavaScript-only click handler for its only incoming link.

## Match the URLs the host serves

GitHub Pages serves document directories with trailing slashes. Use the shared `publicUrl` helper for document URLs and `SiteLink` for React Router links. They preserve search parameters and fragments and leave assets, external hosts, and relative anchors alone.

Keep internal links, canonical metadata, structured-data references, sitemap entries, and feeds consistent. The root remains `/`; files such as `/feed.xml` do not gain a slash. Redirects and canonical tags express preferences; they do not guarantee Google's selection.

Existing aliases remain reachable through build-generated static HTML redirects. GitHub Pages cannot run the optional Sites worker, so changing worker mappings alone cannot repair a Pages route. Keep browser aliases, static aliases, and worker mappings in agreement. The custom Pages error document is `dist/404.html`, with noindex; unknown routes must remain real HTTP 404s on production.

## Adding or changing a product

1. Verify the product's actual release state, platforms, requirements, processing/storage/network boundary, current offer, and destination.
2. Update the shared product, story, collection, FAQ, and help data as applicable. Never infer availability or a launch date from a development preview.
3. Add useful collection and help links and genuinely relevant journal links. Do not automatically create a comparison or a 'best' list for every app.
4. Run the production build and validators. Product routes and generated discovery artifacts follow the shared data.

## Adding or changing an article

1. Identify the intended reader task and check whether an existing page already serves it.
2. Use the appropriate `data/blog` module and a stable unique slug. Verify material product and competitor claims from applicable sources.
3. State the studio's relationship to its own products and distinguish development previews from released alternatives.
4. Add relevant `appId`, `relatedIds`, source references, and an appropriate next action. Use FAQs and comparison tables when they help the reader; neither is a mandatory ranking format.
5. Keep the original publication date. Set `modified` only for a real editorial change; a rebuild is not a content update.
6. Confirm the rendered title, description, heading, body, links, schema, and canonical. Never publish a fabricated test, review, statistic, or firsthand claim.

The apex site's editorial journal is separate from the vendor-hosted blog at `blog.obsidianridgelabs.com`. Search Console's domain property includes both. Preserve host identity in reports. Edit vendor-hosted articles in the appropriate publishing system; an apex redirect does not correct a false claim on another host.

## Structured data and AI discovery

Structured data must describe the visible page and applicable product facts. Use the existing SEO graph builders. Validate parseability, references, article dates, breadcrumb destinations, and consistency with actual release/offer information.

FAQ text can be useful without a search enhancement. FAQ schema, a special word count, extra schema fields, and `llms.txt` are not established requirements for Google AI visibility. Discovery text is a supplemental export and must remain factual; it is not proof of indexing or a ranking badge.

Crawler permissions are policy choices with different purposes. Search crawling, training, and user-triggered fetching are distinct. Do not change training consent or blanket-allow bots merely to promise AI recommendations. A fetched or summarized page does not demonstrate persistent indexing or future citation.

## Verification and measurement

Run `npm run build`, `npm run validate`, and `npx tsc --noEmit` for material route/metadata changes. Inspect the resulting HTML and perform live HTTP/browser checks after deployment. Check the actual hosting status codes and redirect destinations; Vite's local fallback cannot establish production 404 behavior.

Use Search Console query/page/market/device data to investigate relevant demand. Retain complete URLs, source dates, observation windows, and uncertainty. Average position is not a constant rank; query rows omit some data and do not necessarily sum to property totals. Separate impressions, clicks, useful visits, installations, and sales.

Record demonstrated issues, the chosen correction, and validation. Preserve a current site's successful content and useful URLs. Do not interpret every low-traffic page, generic audit warning, missing schema type, or absent AI citation as a defect that demands a rewrite.
