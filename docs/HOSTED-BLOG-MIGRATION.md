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

The prepared Cloudflare Worker is `deployment/legacy-blog-redirects.js`, with a route configuration in `deployment/wrangler.example.toml`. Its slug list covers the 96 captured articles. It redirects known article URLs permanently to their matching Journal page, preserves query strings, sends the old index to the Journal, and returns 404 for unknown pages. It handles only the old blog hostname. It is **not activated by the GitHub Pages deployment**.

Activation requires authorized Cloudflare access to the domain, the Workers script and its route. The blog DNS record must be eligible for Worker routing; check its proxy state before changing anything. Do not remove the old hostname or its TLS support: crawlers and people still need to reach its redirects. Keep migration redirects for at least a year, preferably longer while old links exist, following Google's site-move guidance.

Existing backlinks reside on the linking sites. Redirecting our URLs does not remove those source links. Continued marketplace placements, future link delivery, credit eligibility and cancellation terms are separate vendor-account questions; public documentation does not establish a permanent retention promise. Export the vendor's received/given link inventory before closing an account. Do not equate domain-rating estimates or automated exchange placements with Google ranking value.
