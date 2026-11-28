#!/usr/bin/env python3
"""Manually extract an offline hosted-blog archive; never called by the build.

Requires Python 3.10+ and its standard library only. No network access is used.
Example:
  python3 scripts/import-hosted-blog.py --source-dir /path/to/raw-html \
    --sitemap /path/to/sitemap.xml --output /path/outside/repo/extracted.json
Run adversarial safety fixtures with: python3 scripts/import-hosted-blog.py --self-test

This preserves article claims for a separate editorial review. Output is an
intermediate migration artifact, not publishable website data. Original HTML
hashes and timestamps remain available after subsequent editorial corrections.
"""

from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone
import hashlib
from html import escape
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import parse_qs, unquote, urljoin, urlsplit, urlunsplit
import xml.etree.ElementTree as ET


OLD_ORIGIN = "https://blog.obsidianridgelabs.com"
TARGET_ORIGIN = "https://obsidianridgelabs.com"
VOID_TAGS = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}
ALLOWED_TAGS = {"a", "abbr", "article", "b", "blockquote", "br", "caption", "code", "col", "colgroup", "dd", "del", "details", "div", "dl", "dt", "em", "figcaption", "figure", "h2", "h3", "h4", "h5", "h6", "hr", "i", "img", "kbd", "li", "mark", "ol", "p", "pre", "s", "samp", "section", "small", "span", "strong", "sub", "summary", "sup", "table", "tbody", "td", "tfoot", "th", "thead", "tr", "u", "ul", "var"}
DROP_WITH_CONTENT = {"applet", "audio", "base", "button", "canvas", "embed", "fieldset", "form", "frame", "frameset", "iframe", "input", "link", "math", "meta", "noembed", "noframes", "noscript", "object", "option", "plaintext", "script", "select", "style", "svg", "template", "textarea", "title", "video", "xmp"}
TEXT_ATTRS = {"id", "title", "lang", "dir"}
TAG_ATTRS = {
    "a": {"href", "target", "rel"},
    "img": {"src", "alt", "width", "height", "loading", "decoding"},
    "td": {"colspan", "rowspan", "headers"},
    "th": {"colspan", "rowspan", "scope", "headers"},
    "col": {"span"}, "colgroup": {"span"},
    "ol": {"start", "reversed"}, "li": {"value"},
    "details": {"open"},
}


@dataclass
class Node:
    tag: str
    attrs: dict[str, str] = field(default_factory=dict)
    children: list[Node | str] = field(default_factory=list)

    def text(self) -> str:
        return "".join(child.text() if isinstance(child, Node) else child for child in self.children)

    def find(self, tag: str) -> list[Node]:
        result = [self] if self.tag == tag else []
        for child in self.children:
            if isinstance(child, Node):
                result.extend(child.find(tag))
        return result


class DocumentParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.root = Node("document")
        self.stack = [self.root]

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        node = Node(tag, {key: value or "" for key, value in attrs})
        self.stack[-1].children.append(node)
        if tag not in VOID_TAGS:
            self.stack.append(node)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)
        if tag not in VOID_TAGS:
            self.handle_endtag(tag)

    def handle_endtag(self, tag: str) -> None:
        for index in range(len(self.stack) - 1, 0, -1):
            if self.stack[index].tag == tag:
                del self.stack[index:]
                return

    def handle_data(self, data: str) -> None:
        self.stack[-1].children.append(data)


def parse_document(value: str) -> Node:
    parser = DocumentParser()
    parser.feed(value)
    parser.close()
    return parser.root


def clean_text(value: str) -> str:
    return re.sub(r"\s+", " ", value).strip()


def public_text(value: str) -> str:
    """Normalize prose punctuation, never URL/ID/provenance strings."""
    return re.sub(r"\s*\u2014\s*", ", ", value)


def plain_text(node: Node | str) -> str:
    if isinstance(node, str):
        return node
    content = "".join(plain_text(child) for child in node.children)
    if node.tag in {"p", "li", "h2", "h3", "h4", "h5", "h6", "blockquote", "tr", "br"}:
        return f"\n{content}\n"
    if node.tag in {"td", "th"}:
        return f" {content} "
    return content


def sha256(value: bytes) -> str:
    return hashlib.sha256(value).hexdigest()


def day_string(timestamp: str) -> str:
    return datetime.fromisoformat(timestamp.replace("Z", "+00:00")).date().strftime("%Y.%m.%d")


class Sanitizer:
    def __init__(self, source_url: str, slugs: set[str], editorial_slugs: set[str]) -> None:
        self.source_url = source_url
        self.slugs = slugs
        self.known_slugs = slugs | editorial_slugs
        self.links: list[dict] = []
        self.images: list[dict] = []
        self.headings: list[dict] = []
        self.ids: list[str] = []
        self.removed_tags: Counter = Counter()
        self.removed_attrs: Counter = Counter()
        self.rejected_uris: list[dict] = []
        self.warnings: list[str] = []

    def uri(self, value: str, kind: str) -> str | None:
        # Reject embedded controls/whitespace before parsing (including scheme
        # obfuscation). HTML entities have already been decoded by HTMLParser.
        if not value or re.search(r"[\x00-\x20\x7f]", value):
            self.rejected_uris.append({"kind": kind, "value": value, "reason": "empty or embedded control/whitespace"})
            return None
        if kind == "href" and value.startswith("#"):
            return value
        resolved = urljoin(self.source_url, value)
        try:
            parts = urlsplit(resolved)
            # Access hostname/port to reject malformed brackets and ports.
            host, _port = parts.hostname, parts.port
        except ValueError:
            self.rejected_uris.append({"kind": kind, "value": value, "reason": "malformed URL"})
            return None
        allowed = {"https", "http", "mailto", "tel"} if kind == "href" else {"https", "http"}
        if parts.scheme.lower() not in allowed or (parts.scheme in {"http", "https"} and (not host or parts.username or parts.password)):
            self.rejected_uris.append({"kind": kind, "value": value, "reason": "disallowed scheme, authority or credentials"})
            return None
        if kind == "src" and host == urlsplit(OLD_ORIGIN).hostname and parts.path == "/_next/image":
            original_image = parse_qs(parts.query).get("url", [None])[0]
            if original_image and original_image != value:
                return self.uri(original_image, kind)
        if parts.scheme == "http":
            self.warnings.append(f"HTTP {kind} retained for review: {resolved}")
        return resolved

    def rewrite_link(self, resolved: str) -> str:
        parts = urlsplit(resolved)
        if parts.hostname not in {urlsplit(OLD_ORIGIN).hostname, urlsplit(TARGET_ORIGIN).hostname}:
            return resolved
        pathname = parts.path.rstrip("/") or "/"
        target = None
        if parts.hostname == urlsplit(OLD_ORIGIN).hostname and pathname in {"/", "/blog"}:
            target = "/journal/"
        elif pathname == "/blog":
            target = "/journal/"
        elif pathname == "/blog/notion-vs-mindpalace":
            target = "/journal/private-ai-journal-guide/"
        elif pathname.startswith("/blog/"):
            slug = pathname.removeprefix("/blog/")
            if slug in self.known_slugs:
                target = f"/journal/{slug}/"
            else:
                self.warnings.append(f"Unknown legacy blog link retained: {resolved}")
        elif parts.hostname == urlsplit(TARGET_ORIGIN).hostname:
            last = pathname.rsplit("/", 1)[-1]
            if pathname == "/":
                target = "/"
            elif (pathname in {"/download", "/philosophy", "/privacy", "/terms", "/help", "/journal"}
                    or (pathname.startswith(("/apps/", "/help/", "/journal/")) and "." not in last)):
                target = pathname + "/"
        return urlunsplit(("https", urlsplit(TARGET_ORIGIN).netloc, target, parts.query, parts.fragment)) if target else resolved

    def render(self, node: Node | str) -> str:
        if isinstance(node, str):
            return escape(public_text(node), quote=False)
        if node.tag in DROP_WITH_CONTENT:
            self.removed_tags[node.tag] += 1
            return ""
        inner = "".join(self.render(child) for child in node.children)
        if node.tag not in ALLOWED_TAGS:
            self.removed_tags[node.tag] += 1
            return inner
        attrs = {}
        allowed = TEXT_ATTRS | TAG_ATTRS.get(node.tag, set())
        for key, value in node.attrs.items():
            if key not in allowed:
                self.removed_attrs[key] += 1
                continue
            if key in {"href", "src"}:
                safe = self.uri(value, key)
                if safe is None:
                    continue
                rewritten = self.rewrite_link(safe) if key == "href" else safe
                attrs[key] = rewritten
                if key == "href":
                    self.links.append({"original": value, "resolved": safe, "rewritten": rewritten, "kind": "fragment" if value.startswith("#") else "link"})
                else:
                    self.images.append({"original": value, "sourceUrl": safe, "alt": node.attrs.get("alt", ""), "width": node.attrs.get("width"), "height": node.attrs.get("height")})
            elif key in {"width", "height", "colspan", "rowspan", "span"}:
                if re.fullmatch(r"[1-9]\d{0,4}", value):
                    attrs[key] = value
            elif key in {"start", "value"}:
                if re.fullmatch(r"-?\d{1,6}", value):
                    attrs[key] = value
            elif key == "target":
                if value in {"_blank", "_self"}:
                    attrs[key] = value
            elif key == "rel":
                attrs[key] = " ".join(token for token in value.split() if token in {"nofollow", "noopener", "noreferrer", "sponsored", "ugc"})
            elif key == "loading" and value not in {"lazy", "eager"}:
                continue
            elif key == "decoding" and value not in {"async", "sync", "auto"}:
                continue
            elif key == "dir" and value not in {"ltr", "rtl", "auto"}:
                continue
            elif key == "scope" and value not in {"row", "col", "rowgroup", "colgroup"}:
                continue
            else:
                attrs[key] = public_text(value) if key in {"alt", "title"} else value
        if attrs.get("target") == "_blank":
            attrs["rel"] = " ".join(sorted(set(attrs.get("rel", "").split()) | {"noopener", "noreferrer"}))
        if "id" in attrs:
            self.ids.append(attrs["id"])
        if node.tag in {"h2", "h3", "h4", "h5", "h6"}:
            self.headings.append({"level": int(node.tag[1]), "id": attrs.get("id"), "text": clean_text(node.text())})
        if node.tag == "img" and "src" not in attrs:
            return escape(node.attrs.get("alt", ""), quote=False)
        serialized = "".join(f' {key}="{escape(value, quote=True)}"' for key, value in attrs.items())
        return f"<{node.tag}{serialized}>" if node.tag in VOID_TAGS else f"<{node.tag}{serialized}>{inner}</{node.tag}>"

    def report(self) -> dict:
        return {"removedTags": dict(self.removed_tags), "removedAttributes": dict(self.removed_attrs), "rejectedUris": self.rejected_uris, "warnings": sorted(set(self.warnings))}


def sitemap_records(path: Path, expected_count: int) -> list[dict]:
    records = []
    for element in ET.fromstring(path.read_bytes()):
        values = {child.tag.split("}")[-1]: child.text for child in element}
        url = values.get("loc", "")
        parts = urlsplit(url)
        if parts.hostname != urlsplit(OLD_ORIGIN).hostname or not parts.path.startswith("/blog/"):
            continue
        slug = parts.path.removeprefix("/blog/").rstrip("/")
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug):
            raise ValueError(f"Unsafe or unexpected article slug: {slug}")
        records.append({"slug": slug, "sourceUrl": f"{OLD_ORIGIN}/blog/{slug}", "targetUrl": f"{TARGET_ORIGIN}/journal/{slug}/", "sitemapLastmod": values.get("lastmod")})
    if len(records) != expected_count or len({record["slug"] for record in records}) != expected_count:
        raise ValueError(f"Expected {expected_count} distinct sitemap articles, found {len(records)} records")
    return records


def extract_article(record: dict, source_dir: Path, slugs: set[str], editorial_slugs: set[str]) -> dict:
    path = source_dir / f'{record["slug"]}.html'
    raw = path.read_bytes()
    doc = parse_document(raw.decode("utf-8"))
    articles, titles = doc.find("article"), doc.find("h1")
    if len(articles) != 1 or len(titles) != 1:
        raise ValueError(f"{path.name}: expected one article and H1, found {len(articles)}/{len(titles)}")
    meta = {node.attrs.get("name") or node.attrs.get("property"): node.attrs.get("content", "") for node in doc.find("meta")}
    canonicals = [node.attrs.get("href", "") for node in doc.find("link") if node.attrs.get("rel") == "canonical"]
    if len(canonicals) != 1 or canonicals[0].rstrip("/") != record["sourceUrl"]:
        raise ValueError(f"{path.name}: source canonical mismatch: {canonicals}")
    for key in ["description", "article:published_time", "article:modified_time", "og:image"]:
        if not meta.get(key):
            raise ValueError(f"{path.name}: missing {key}")
    sanitizer = Sanitizer(record["sourceUrl"], slugs, editorial_slugs)
    # Render children rather than carrying the vendor's article/layout wrapper.
    content = "".join(sanitizer.render(child) for child in articles[0].children)
    hero = sanitizer.uri(meta["og:image"], "src")
    if not hero:
        raise ValueError(f"{path.name}: unsafe hero image URL")
    plain = "\n".join(clean_text(line) for line in plain_text(parse_document(content)).splitlines() if clean_text(line))
    if len(plain.split()) < 100:
        raise ValueError(f"{path.name}: suspiciously short article body")
    title = public_text(clean_text(titles[0].text()))
    fragment_ids = [unquote(urlsplit(link["rewritten"]).fragment) for link in sanitizer.links if link["kind"] == "fragment"]
    duplicate_ids = sorted(value for value, count in Counter(sanitizer.ids).items() if count > 1)
    if duplicate_ids:
        sanitizer.warnings.append(f"Duplicate IDs: {', '.join(duplicate_ids)}")
    broken_fragments = sorted(set(fragment_ids) - set(sanitizer.ids))
    if broken_fragments:
        sanitizer.warnings.append(f"Unresolved same-page fragments: {', '.join(broken_fragments)}")
    return {
        **record, "id": record["slug"], "title": title,
        "seoTitle": public_text(clean_text(doc.find("title")[0].text())) if doc.find("title") else title,
        "description": public_text(meta["description"]), "excerpt": public_text(meta["description"]),
        "originalUrl": record["sourceUrl"], "sourceSha256": sha256(raw),
        "canonical": canonicals[0], "date": day_string(meta["article:published_time"]),
        "modified": day_string(meta["article:modified_time"]),
        "publishedTime": meta["article:published_time"], "modifiedTime": meta["article:modified_time"],
        "heroImageUrl": hero, "htmlContent": content,
        "plainTextContent": plain,
        "tableOfContents": [{"id": item["id"], "label": public_text(item["text"])} for item in sanitizer.headings if item["level"] == 2 and item["id"]],
        "citationUrls": sorted({item["rewritten"] for item in sanitizer.links if urlsplit(item["rewritten"]).scheme in {"http", "https"} and urlsplit(item["rewritten"]).hostname not in {urlsplit(OLD_ORIGIN).hostname, urlsplit(TARGET_ORIGIN).hostname}}),
        "headings": sanitizer.headings, "headingIds": [item["id"] for item in sanitizer.headings if item["id"]],
        "elementIds": sanitizer.ids, "links": sanitizer.links, "images": sanitizer.images,
        "allSourceUrls": sorted({record["sourceUrl"], hero} | {item["resolved"] for item in sanitizer.links if item["kind"] != "fragment"} | {item["sourceUrl"] for item in sanitizer.images}),
        "source": {"file": str(path.resolve()), "sha256": sha256(raw), "bytes": len(raw)},
        "stats": {"wordCount": len(plain.split()), "bodyBytes": len(content.encode()), "bodySha256": sha256(content.encode()), "images": len(sanitizer.images), "links": len(sanitizer.links), "brokenFragments": broken_fragments},
        "sanitization": sanitizer.report(),
        "editorialReview": {"status": "required", "claimsCorrected": False},
    }


def self_test() -> None:
    hostile = '<h2 id="keep">Heading</h2><p><a href="#keep">Jump</a><a href="/blog/example?x=1#keep" onclick="evil()">Move</a></p><table><tr><th scope="col">A</th><td colspan="2">B</td></tr></table><script>alert(1)</script><style>body{display:none}</style><form><p>DROP FORM</p></form><iframe src="https://evil.test">DROP FRAME</iframe><svg><script>DROP SVG</script></svg><img src="/asset.jpg" onerror="evil()" style="display:none" alt="Photo"><a href="&#x6a;avascript:evil()">Bad</a><a href="java&#10;script:evil()">Bad2</a><img src="data:image/svg+xml,test"><a href="https://example.test/a?x=1&amp;y=2" target="_blank">External</a>'
    sanitizer = Sanitizer(f"{OLD_ORIGIN}/blog/example", {"example"}, set())
    rendered = "".join(sanitizer.render(node) for node in parse_document(hostile).children)
    assert '<h2 id="keep">Heading</h2>' in rendered
    assert 'href="#keep"' in rendered
    assert f'href="{TARGET_ORIGIN}/journal/example/?x=1#keep"' in rendered
    assert '<th scope="col">A</th><td colspan="2">B</td>' in rendered
    assert f'src="{OLD_ORIGIN}/asset.jpg"' in rendered
    assert 'href="https://example.test/a?x=1&amp;y=2"' in rendered
    assert 'rel="noopener noreferrer"' in rendered
    for forbidden in ["<script", "<style", "<form", "<iframe", "<svg", "onclick=", "onerror=", "style=", "javascript:", "data:image", "DROP FORM", "DROP FRAME", "DROP SVG"]:
        assert forbidden not in rendered, forbidden
    assert len(sanitizer.rejected_uris) == 3
    assert sanitizer.uri('/_next/image?url=https%3A%2F%2Fimages.test%2Fhero.jpg&w=640', 'src') == 'https://images.test/hero.jpg'
    assert sanitizer.rewrite_link(f"{OLD_ORIGIN}/blog/example/?utm=x#keep") == f"{TARGET_ORIGIN}/journal/example/?utm=x#keep"
    assert sanitizer.rewrite_link("https://blog.obsidianridgelabs.com.evil.test/blog/example") == "https://blog.obsidianridgelabs.com.evil.test/blog/example"
    # Re-parsing the emitted whitelist must not create executable elements.
    assert not any(parse_document(rendered).find(tag) for tag in DROP_WITH_CONTENT)
    print("Importer self-test passed: whitelist, hostile URIs, nested active content, relative assets, links, query/hash, headings and tables.")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--source-dir", type=Path)
    parser.add_argument("--sitemap", type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--expected-count", type=int, default=96)
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        self_test()
        return
    if not all([args.source_dir, args.sitemap, args.output]):
        parser.error("--source-dir, --sitemap and --output are required unless --self-test is used")
    repo = Path(__file__).resolve().parents[1]
    output = args.output.resolve()
    if output.is_relative_to(repo):
        parser.error("Output must be outside the website repository; extraction is not publication")
    records = sitemap_records(args.sitemap, args.expected_count)
    slugs = {record["slug"] for record in records}
    editorial_slugs = set()
    for file in (repo / "data" / "blog").glob("*.ts"):
        editorial_slugs.update(re.findall(r"\bid:\s*['\"]([^'\"]+)", file.read_text()))
    articles = [extract_article(record, args.source_dir, slugs, editorial_slugs) for record in records]
    images = defaultdict(list)
    for article in articles:
        images[article["heroImageUrl"]].append({"slug": article["slug"], "role": "hero", "alt": article["title"]})
        for index, image in enumerate(article["images"]):
            images[image["sourceUrl"]].append({"slug": article["slug"], "role": "body", "index": index, "alt": image["alt"]})
    result = {
        "schemaVersion": 1, "extractedAt": datetime.now(timezone.utc).isoformat(),
        "stage": "sanitized extraction; editorial review required; not publishable",
        "sourceSitemap": {"path": str(args.sitemap.resolve()), "sha256": sha256(args.sitemap.read_bytes())},
        "sourceOrigin": OLD_ORIGIN, "targetOrigin": TARGET_ORIGIN,
        "migrationMap": records, "articles": articles,
        "imageInventory": [{"sourceUrl": url, "uses": uses} for url, uses in sorted(images.items())],
        "totals": {"articles": len(articles), "uniqueSlugs": len(slugs), "uniqueImages": len(images), "exactEditorialSlugCollisions": sorted(slugs & editorial_slugs), "bodyWords": sum(article["stats"]["wordCount"] for article in articles), "articlesWithWarnings": sum(bool(article["sanitization"]["warnings"]) for article in articles), "rejectedUris": sum(len(article["sanitization"]["rejectedUris"]) for article in articles)},
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps({"output": str(output), **result["totals"]}, indent=2))


if __name__ == "__main__":
    main()
