# Hosted blog migration

The Journal publishes two local sources: the existing editorial modules and the reviewed hosted-blog archive. Remote CMS drafts are not a publication source.

## Source files and review

- `data/hosted-blog.archive.json` contains the corrected article bodies and metadata. It is imported only by the server prerender entry.
- `data/hosted-blog.index.json` contains matching display metadata and word counts, with empty block lists and no HTML, plaintext body, citations, table of contents or imported schema. Shared browser modules use this lightweight index.
- `data/hosted-blog.migration.json` records source URLs/checksums, original dates, product-claim review/corrections, corrected-HTML checksums, and final mirrored image mappings.

Changes to an article's HTML require updating its corrected-content checksum and review record. The original source checksum describes the captured source and must remain unchanged. Preserve the original publication date; modification dates describe substantive edits. `productClaimsReviewed` records the editorial review performed; automated validation does not establish that every claim is true.

Keep product associations explicit. A term appearing in an article does not establish an `appId` relationship. Imported Article/FAQ JSON-LD is discarded; the site builds its graph from local metadata, verified visible citations and its own canonical URLs.

## Rendering and distribution

The prerender build supplies the complete selected archive article through `ArchiveArticleProvider`. Its HTML is rendered on the server, and an escaped `application/json` payload contains that same article for matching client hydration. Home, product and Journal-index HTML contain no archive-body payload.

For SPA navigation, the provider requests only `/journal-content/{slug}.json`, cancels obsolete requests and caches visited articles. A failed request displays an error and reload action. The build produces each data file from the same reviewed snapshot used for SSR. Full archive bodies must not enter shared client JavaScript.

Journal links, article routes, canonical schema, sitemap, RSS/JSON feeds and discovery exports derive from the combined local inventory. Duplicate slugs fail rather than silently replacing either source. Article illustrations referenced by final content are local mirrored assets covered by migration checksums; discarded or unsupported source illustrations need not be published.

## Build and maintenance

`npm run dev` and `npm run build` do not call the former CMS. `npm run import:babylovegrowth:draft` remains an explicit read/export utility; its generated snapshot is not imported by the published Journal. Deployment requires no CMS secret and cannot overwrite reviewed archive content from a remote response.

Run the build, TypeScript check, SEO validator and worker validator before publication. The SEO checks cover inventory/provenance, dates, checksums, metadata/body agreement, safe markup, heading anchors, visible citations/images, SSR hydration data, SPA data, canonical links and absence of full archive bodies in browser bundles. They do not replace editorial verification or live accessibility checks.

Retiring the old host is a separate deployment operation. Verify matching permanent redirects for every old article, including slash and query variants, only after the new URLs work. Preserve meaningful 404 behavior for unknown paths. A repository change alone does not configure the old host, DNS or its redirect service.

## Active old-host redirects

On November 27, 2026, three Cloudflare Page Rules were activated using the configuration in `deployment/legacy-blog-page-rules.json`. The newer Rulesets API denied access, while Page Rules were available. The blog CNAME was switched to proxied mode, preserving its original target and leaving other DNS records untouched. Every path on the old hostname is now handled at Cloudflare before reaching the former vendor origin.

The highest-priority rule moves `/blog*` to `/journal*`, including the 96 articles and the old `/blog` index. It preserves the captured path and query string. An article URL without a final slash then follows GitHub Pages' normal permanent redirect to its canonical directory URL; one already ending in a slash reaches that URL directly. The old homepage goes to the Journal. Remaining old-host paths go to the same path on the main domain, where missing pages return a real 404 instead of being sent to an unrelated homepage.

These Page Rules run in Cloudflare and are not redeployed by GitHub Pages. The repository contains their reviewed configuration and regression checks, which run in CI. Do not turn off proxying or remove the old hostname/TLS support: crawlers and people still need to reach the redirects. Keep them for at least a year, preferably longer while old links exist, following Google's site-move guidance. The redirects do not need the temporary API token at runtime.

The alternative Worker in `deployment/legacy-blog-redirects.js` and its `wrangler.example.toml` remain available as a tested future option. That Worker is not deployed and is not the current redirect mechanism.

Existing backlinks reside on the linking sites. Redirecting our URLs does not remove those source links. Continued marketplace placements, future link delivery, credit eligibility and cancellation terms are separate vendor-account questions; public documentation does not establish a permanent retention promise. Export the vendor's received/given link inventory before closing an account. Do not equate domain-rating estimates or automated exchange placements with Google ranking value.
