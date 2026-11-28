#!/usr/bin/env python3
"""Create an editorial intermediate from the preserved hosted-blog extraction.

This manual migration tool is deliberately absent from build/dev. It removes
unsupported studio-product promotion, unverified testing claims and unreviewed
commercial citations. Focused, primary-source rewrites override risky articles.
The resulting intermediate still requires review before the archive is saved.
"""
from __future__ import annotations

import argparse
from collections import Counter
import copy
import hashlib
from html import escape
import importlib.util
import json
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit, urlunsplit

spec = importlib.util.spec_from_file_location("hosted_import", Path(__file__).with_name("import-hosted-blog.py"))
imp = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = imp
spec.loader.exec_module(imp)
Node = imp.Node

OWN = re.compile(r"\b(?:obsidian\s*ridge\s*labs?|obsidianridgelabs|echo\s*chamber(?:\s*pro)?|memora|cove|molehill|mettle|wove|trove|kith|mise|vault)\b", re.I)
STUDIO = re.compile(r"\b(?:our (?:apps?|suite|products?|portfolio|tools?|platform)|the studio|the (?:collection|portfolio) of (?:private|on.device)|Obsidian's)\b", re.I)
FABRICATED = re.compile(r"\b(?:we (?:tested|measured|observed|benchmarked|audited)|our (?:testing|tests|benchmarks)|in our hands.on|independently audited|military.grade|guaranteed privacy|100% (?:private|secure)|unhackable)\b", re.I)
# Claims of proof from these observations are unsound. These paragraphs are
# replaced by a bounded explanation, not silently relabeled as a product test.
OVERCLAIM = re.compile(r"(?:\b(?:prove[sd]?|proof|guarantee[sd]?|confirm[sd]?)\b.{0,100}\b(?:no (?:data|upload|cloud|server)|(?:stay|remain|keep).{0,20}(?:local|private)|never leaves|local.only|privacy|data is private)|\b(?:never|nothing|no data|zero data)\b.{0,65}\b(?:leaves?|upload|transmi|server)|\b(?:eliminates? (?:the |all )?(?:risk|exposure|third.party)|ensures? (?:complete |total )?(?:privacy|security))\b)", re.I)
UNSUPPORTED = re.compile(r"(?:\b\d+(?:\.\d+)?\s*%|\b(?:Screen Time.{0,35}App Privacy Report|App Privacy Report.{0,35}Screen Time)\b|\b(?:local.only|on.device|offline).{0,45}(?:HIPAA.compliant|IRB.ready)|\b(?:AES.256.GCM|PBKDF2|ChaCha20).{0,70}(?:our|suite|apps)|\bno server (?:copy|in the loop)|\bnever (?:touch|send|upload|transmit|leave)|\b(?:in my own use|I default|negligible overhead)|microphone.{0,35}camera.{0,60}(?:always|while.using)|\b(?:prove|proving) your (?:study )?notes|\bwe build private AI tools)", re.I)

APP_FACTS = {
    "echochamber": ('Echo Chamber', 'Echo Chamber is released for supported iPhone, iPad and Mac devices. Its transcription and transcript AI run on-device after required setup. Optional private iCloud sync is off by default; selected exports create copies at their destinations. It supports audio/video import, not a promised import of every other service\'s transcript format. Check the current App Store offer for optional Pro.'),
    "memora": ('Memora', 'Memora is released for supported iPhones with iOS 26 and A17 Pro or later. It generates flashcards locally from notes, photos or camera-scanned pages, and selectable-text PDFs, with FSRS review scheduling. It has no current iCloud deck sync. It is free to download with optional Plus; export and import formats must be checked before migrating a deck.'),
    "cove": ('Cove', 'Cove is a journal and reflection app in development for iPhone and iPad. It is not a flashcard app and is not currently offered as an App Store download. Planned reflection runs on-device; private iCloud storage is the default when available, with a local fallback. This is a development preview, not a clinical or security certification.'),
    "vault": ('Vault', 'Vault is in development for iPhone and iPad; it is not an available replacement to install today. Its planned manual records and calculations are local, while optional paid Plaid/relay bank connections and enrichment involve external services. There is no app-level iCloud ledger sync. Do not infer a Mac app, a zero-knowledge audit or universal statement-import compatibility.'),
    "trove": ('Trove', 'Trove is a home-belongings, receipt and warranty app in development for iPhone and iPad. It is not currently available to install, and it is not presented as a warehouse or multi-user stock-control system. Planned recognition proposes fields for review. Optional Plus iCloud record sync does not replicate local item photos or receipt files; the planned archive backup/restore is a separate path.'),
    "wove": ('Wove', 'Wove is a wardrobe and outfit app in development for iPhone and iPad, with a planned Watch companion. It is not currently available to install. Planned local styling and image handling are separate from optional WeatherKit requests and Plus iCloud record sync; that record-sync path does not copy garment photo files.'),
    "kith": ('Kith', 'Kith is a relationship-notes and reminders app in development for iPhone. It is not currently available to install. People are added manually or with Apple\'s contact picker; generic CSV migration, Calendar integration and a Mac app are not promised. It has no app-managed cloud sync or account. Chosen calls and messages hand off to the relevant external app.'),
    "molehill": ('Molehill', 'Molehill is a task-planning app in development. It is not currently available to install or a guaranteed way to block other apps. Its product page describes the planned task workflow and requirements; notification permissions, Focus and device controls are separate operating-system features.'),
    "mettle": ('Mettle', 'Mettle is a strength-training app in development, not an available coaching service or medical product. Planned local training features are separate from private iCloud storage, which is used by default when available. Its product page describes the target devices and boundaries; it does not establish measured training outcomes.'),
}

GROUPS = {
    "echochamber": 'interview-transcription-privacy interview-privacy-iphone-settings meeting-notes-privacy-iphone meeting-minutes-from-audio podcast-transcription-privacy transcription-accuracy-offline dictation-privacy-ios best-mac-transcription-app otter-alternatives rev-alternatives',
    "memora": 'spaced-repetition-schedule active-recall-methods feynman-technique-study highlights-to-flashcards-ios flashcards-vs-notes active-recall-ios study-notes-privacy-ios anki-alternatives quizlet-alternatives',
    "cove": 'mood-tracker-privacy-iphone relationship-journal-privacy export-journal-data-privately photo-journal-privacy-ios gratitude-journal-privacy journal-privacy-ios journal-vs-notes-app',
    "vault": 'are-budgeting-apps-safe manual-budgeting-iphone shared-budgeting-privacy-iphone budgeting-for-freelancers-privacy mint-alternatives monarch-money-alternatives ynab-alternatives',
    "trove": 'home-insurance-inventory barcode-privacy-iphone sortly-alternatives',
    "wove": 'outfit-planner-privacy digital-wardrobe-iphone closet-app-privacy capsule-wardrobe-guide capsule-wardrobe-app',
    "kith": 'relationship-check-in-questions networking-app-privacy contacts-privacy-iphone personal-crm-vs-contacts personal-crm-privacy-ios monica-alternatives',
    "molehill": 'habit-tracker-privacy-ios distraction-blocker-privacy-ios task-manager-privacy-ios todoist-alternatives',
    "mettle": 'strength-coach-privacy gym-log-privacy-ios fitbod-alternatives',
}
APP_FOR_SLUG = {slug: app for app, slugs in GROUPS.items() for slug in slugs.split()}

SAFE_HOSTS = {
    'support.apple.com', 'developer.apple.com', 'www.apple.com', 'machinelearning.apple.com', 'security.apple.com', 'appstoreconnect.apple.com',
    'arxiv.org', 'doi.org', 'link.springer.com', 'www.nature.com', 'onlinelibrary.wiley.com', 'psycnet.apa.org', 'www.apa.org',
    'datatracker.ietf.org', 'owasp.org', 'docs.securedrop.org', 'ssd.eff.org', 'www.privacyguides.org',
    'learn.microsoft.com', 'docs.aws.amazon.com', 'developers.google.com', 'blog.google', 'policies.google.com', 'privacysandbox.google.com',
    'content.naic.org', 'www.iii.org', 'www.americanbar.org', 'nationaldeafcenter.org', 'www.contactsplus.com', 'www.gnucash.org',
    'www.gottman.com', 'raq.org.au', 'bemorewithless.com', 'www.notion.com', 'apps.apple.com',
}

TITLES = {
    'highlights-to-flashcards-ios': 'Turn Reading Highlights Into Useful Flashcards on iPhone',
    'mood-tracker-privacy-iphone': 'Mood Tracker Privacy on iPhone: Permissions, Sync and Exports',
    'export-data-ios-apps': 'Export App Store Connect Data: Keep Raw Reports and Parse Safely',
    'networking-app-privacy': 'Networking App Privacy: What to Check Before Sharing Contacts',
    'delete-app-cloud-data': 'Delete App Cloud Data: Sync, Backups and Remaining Copies',
    'block-notifications-schedule-ios': 'Schedule iPhone Notifications With Focus and Summary',
    'local-processing-apps': 'Local Processing Apps: How to Evaluate the Data Path',
    'optional-connections-in-apps': 'Optional App Connections: OAuth, Permissions and Disconnecting',
    'distraction-blocker-privacy-ios': 'Distraction Blocker Privacy on iPhone: Permissions and Limits',
    'local-data-only-apps': 'Local-Only Apps on iPhone: A Practical Evaluation Checklist',
    'interview-transcription-privacy': 'Interview Transcription Privacy: Consent, Storage and Sharing',
    'interview-privacy-iphone-settings': 'iPhone Privacy Settings for Recorded Interviews',
    'habit-tracker-privacy-ios': 'Habit Tracker Privacy on iPhone: Choose What You Record',
    'why-offline-apps-matter': 'Why Offline Apps Matter: Four Patterns for Product Teams',
    'export-journal-data-privately': 'Export Journal Data Privately: Files, Encryption and Copies',
    'contacts-privacy-iphone': 'iPhone Contacts Privacy: Limit Access and Review Accounts',
    'relationship-journal-privacy': 'Relationship Journal Privacy on iPhone: Access and Sync',
    'offline-personal-data-backups-ios': 'Encrypted iPhone Backups: What to Save and Test',
    'privacy-for-students-iphone': 'iPhone Privacy for Students: Notes, Accounts and Shared Devices',
    'no-cloud-ai-apps': 'No-Cloud AI Apps: How to Check Processing and Storage Claims',
    'meeting-notes-privacy-iphone': 'Private Meeting Notes on iPhone: Recording to Reviewed Summary',
    'shared-budgeting-privacy-iphone': 'Shared Budgeting Privacy: Accounts, Permissions and Exports',
    'manual-budgeting-iphone': 'Manual Budgeting on iPhone: A Repeatable Weekly Workflow',
    'study-notes-privacy-ios': 'Study Notes Privacy on iPhone: Storage, Sharing and Backups',
    'outfit-planner-privacy': 'Outfit Planner Privacy: Photos, Permissions and Sync',
    'photo-journal-privacy-ios': 'Photo Journal Privacy on iPhone: Images, Metadata and Exports',
    'iphone-app-data-collection': 'iPhone App Data Collection: Labels, Permissions and Activity',
    'siri-offline-processing': 'Siri Offline Processing: What Works Locally and What Does Not',
    'digital-wardrobe-iphone': 'Build a Digital Wardrobe on iPhone, One Small Batch at a Time',
    'flashcards-vs-notes': 'Flashcards vs Notes: Use Retrieval and Explanation Together',
    'transcription-accuracy-offline': 'Test Offline Transcription Accuracy With Your Own Audio',
    'health-data-privacy-iphone': 'iPhone Health Data Privacy: Access, Sharing and Backups',
    'active-recall-ios': 'Active Recall on iPhone: Build a Small, Useful Review Routine',
    'personal-crm-vs-contacts': 'Personal CRM vs Contacts: Which Relationship Records Do You Need?',
    'apple-intelligence-privacy': 'Apple Intelligence Privacy: Device, Private Cloud and External Models',
    'meeting-minutes-from-audio': 'Meeting Minutes From Audio: A Reviewable Transcription Workflow',
    'app-privacy-report-iphone': 'App Privacy Report on iPhone: Read Its Signals and Limits',
    'calendar-privacy-ios': 'iPhone Calendar Privacy: Accounts, Invitations and App Access',
    'strength-coach-privacy': 'Strength Coach App Privacy: Training Data and Connected Services',
    'budgeting-for-freelancers-privacy': 'Private Budgeting for Freelancers: Records, Forecasts and Access',
    'gym-log-privacy-ios': 'Gym Log Privacy on iPhone: Health Permissions and Sharing',
    'podcast-transcription-privacy': 'Podcast Transcription Privacy: Guests, Files and Publication',
    'task-manager-privacy-ios': 'Task Manager Privacy on iPhone: Permissions and Shared Tasks',
    'barcode-privacy-iphone': 'iPhone Barcode Privacy: Local Decoding and Online Lookups',
    'personal-crm-privacy-ios': 'Personal CRM Privacy on iPhone: Notes, Contacts and Connections',
    'closet-app-privacy': 'Closet App Privacy: Check Photos, Profiles and Recommendations',
    'offline-first-apps-meaning': 'Offline-First Apps: What the Term Does and Does Not Promise',
    'apple-neural-engine-explained': 'Apple Neural Engine: Workloads, Hardware and Privacy Boundaries',
    'ai-privacy-iphone': 'AI Privacy on iPhone: Processing, Storage and Optional Connections',
}

PRIVACY_NOTE = '<aside><h2 id="reading-privacy-evidence">How to read privacy evidence</h2><p>Local processing, local storage and cloud sync are separate decisions. A successful offline test shows that a tested feature can work without a connection; it does not prove that the app never uploads data later. App Privacy Report lists observed domains and permission access, not the contents of every encrypted request or an independent security audit. A model download is not itself evidence that personal content was uploaded.</p><p>Review the app\'s current policy and settings, test with non-sensitive material, and check sync, backup, analytics and export destinations separately. Avoid deleting a working backup until a replacement has been restored successfully. See <a href="https://support.apple.com/en-us/102188">Apple\'s App Privacy Report documentation</a> and <a href="https://support.apple.com/guide/iphone/iph251e92810/ios">app permission controls</a>.</p></aside>'

def safe_host(url):
    host = (urlsplit(url).hostname or '').lower()
    return host == 'obsidianridgelabs.com' or host in SAFE_HOSTS or host.endswith(('.gov', '.edu')) or any(host.endswith('.' + h) for h in ('nih.gov', 'nist.gov', 'berkeley.edu', 'cornell.edu', 'apple.com'))

def plain(node):
    return imp.clean_text(node.text() if isinstance(node, Node) else node)

def serialize(node):
    if isinstance(node, str):
        return escape(node.replace('\u2014', '; '), quote=False)
    attrs = ''.join(f' {k}="{escape(v.replace(chr(0x2014), "; "), quote=True)}"' for k, v in node.attrs.items())
    body = ''.join(serialize(c) for c in node.children)
    return f'<{node.tag}{attrs}>' if node.tag in imp.VOID_TAGS else f'<{node.tag}{attrs}>{body}</{node.tag}>'

def review_article(article):
    root = imp.parse_document(article['htmlContent'])
    removals = Counter()
    removed_links = []
    # Exclude remote screenshots/infographics: they may contain the very claims
    # being corrected. A neutral local hero is selected separately for each post.
    def clean(node):
        if isinstance(node, str): return node
        value = plain(node)
        if node.tag in {'div', 'aside', 'section', 'figure'} and not node.find('table') and (OWN.search(value) or STUDIO.search(value)):
            removals['unsupported-nested-studio-promotion'] += 1
            return None
        if node.tag == 'img':
            removals['unreviewed-body-image'] += 1
            return None
        if node.tag in {'p', 'li', 'blockquote', 'tr'}:
            if OWN.search(value) or STUDIO.search(value):
                removals['unsupported-studio-product-block'] += 1
                return None
            if FABRICATED.search(value) or OVERCLAIM.search(value) or UNSUPPORTED.search(value):
                removals['unsupported-proof-or-security-block'] += 1
                return None
            # A commercial source is not evidence merely because the vendor
            # inserted its link. Drop the unsupported promotional paragraph.
            links = node.find('a')
            if any(not safe_host(a.attrs.get('href', '')) and not a.attrs.get('href', '').startswith('#') for a in links):
                removals['unreviewed-external-source-block'] += 1
                removed_links.extend(a.attrs.get('href') for a in links if not safe_host(a.attrs.get('href','')))
                return None
        node.children = [v for c in node.children if (v := clean(c)) is not None]
        if node.tag == 'a':
            href = node.attrs.get('href', '')
            if not href.startswith('#') and not safe_host(href):
                removed_links.append(href)
                return plain(node)
            if href.startswith('http://'):
                p = urlsplit(href)
                if p.hostname in {'support.apple.com', 'arxiv.org'}:
                    node.attrs['href'] = urlunsplit(('https', p.netloc, p.path, p.query, p.fragment))
            # Eliminate malformed vendor finance links, not just their hostname.
            if '/blog/finance' in href:
                node.attrs['href'] = 'https://obsidianridgelabs.com/journal/finance-app-red-flags/'
        if not plain(node) and not node.find('img') and node.tag != 'hr': return None
        return node

    kept = []
    skip_level = None
    skip_toc = False
    for node in root.children:
        if not isinstance(node, Node):
            if skip_level is None and not skip_toc: kept.append(node)
            continue
        level = int(node.tag[1]) if re.fullmatch(r'h[2-6]',node.tag) else None
        text = plain(node)
        if level:
            skip_toc = False
            if skip_level is not None and level <= skip_level: skip_level = None
            if text.lower() in {'table of contents', 'tldr', 'tl;dr', 'recommended'}:
                skip_toc = True
                removals['vendor-navigation-section'] += 1
                continue
            if OWN.search(text) or STUDIO.search(text) or FABRICATED.search(text) or OVERCLAIM.search(text):
                skip_level = level
                removals['unsupported-studio-or-proof-section'] += 1
                continue
        if skip_level is not None or skip_toc:
            removals['dependent-section-block'] += 1
            continue
        # Remove product columns from comparison tables before row filtering.
        # Row-oriented product comparisons are handled by clean(tr).
        for table in node.find('table'):
            rows = table.find('tr')
            if not rows: continue
            cells = [c for c in rows[0].children if isinstance(c,Node) and c.tag in {'td','th'}]
            own_cols = [i for i,c in enumerate(cells) if OWN.search(plain(c))]
            if own_cols and 0 not in own_cols:
                for row in rows:
                    rowcells = [c for c in row.children if isinstance(c,Node) and c.tag in {'td','th'}]
                    row.children = [c for c in row.children if c not in [rowcells[i] for i in own_cols if i < len(rowcells)]]
                removals['unsupported-product-table-column'] += len(own_cols)
        reviewed = clean(node)
        if reviewed is not None: kept.append(reviewed)
    # Empty containers and headings left by removed sections are not useful.
    for _ in range(3):
        for i in range(len(kept)-1,-1,-1):
            node = kept[i]
            if isinstance(node,Node) and re.fullmatch(r'h[2-6]',node.tag):
                following = next((c for c in kept[i+1:] if isinstance(c,Node)),None)
                if following is None or re.fullmatch(r'h[2-6]',following.tag):
                    kept.pop(i)
    body = ''.join(serialize(n) for n in kept)
    title = TITLES.get(article['slug'],article['title'].replace('\u2014', ': '))
    # Do not reuse promotional metadata after its corresponding copy is removed.
    excerpt = f"A practical guide to {title[0].lower() + title[1:].rstrip('.')}. Compare the workflow, limitations and current source documentation."
    if len(excerpt)>165: excerpt = title.rstrip('.') + '. Practical steps, important limits and source links.'
    if len(excerpt)>165: excerpt=title.rstrip('.')+'. Practical guidance and source links.'
    if 'privacy' in article['slug'] or any(t in article['slug'] for t in ('local-','no-cloud','app-data-collection','app-internet','offline-','siri-')):
        body = PRIVACY_NOTE + body
    app = APP_FOR_SLUG.get(article['slug'])
    if app:
        name,facts=APP_FACTS[app]
        body += f'<h2 id="current-studio-product-status">Current {name} status</h2><p>{escape(facts)}</p><p>Obsidian Ridge Labs makes this product. This guide compares documented workflows, not a hands-on benchmark. Read the <a href="https://obsidianridgelabs.com/apps/{app}/">{name} product page</a> for current requirements and availability.</p>'
    original_words = article['stats']['wordCount']
    retained_words = len(imp.clean_text(imp.parse_document(''.join(serialize(n) for n in kept)).text()).split())
    return {
        'slug': article['slug'],'title':title,'excerpt':excerpt,'htmlContent':body,
        'corrections': ['Removed unsupported studio-product sections and rebuilt relevant product status from the published product catalog.', 'Removed unverified testing/security guarantees and unreviewed commercial-source placements; retained primary-source links and useful independent guidance.'],
        'review': {'removedBlocks':dict(removals),'removedExternalLinks':sorted(set(x for x in removed_links if x)), 'sourceWords':original_words,'retainedSourceWords':retained_words,'retainedSourceFraction':round(retained_words/original_words,3)},
    }

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--input',type=Path,required=True)
    p.add_argument('--output',type=Path,required=True)
    p.add_argument('--overrides',type=Path,nargs='*',default=[])
    args=p.parse_args()
    source=json.loads(args.input.read_text())
    result=[review_article(copy.deepcopy(a)) for a in source['articles']]
    overrides={}
    for path in args.overrides:
        for value in json.loads(path.read_text()):
            if value['slug'] in overrides:raise ValueError('Duplicate override '+value['slug'])
            overrides[value['slug']]=value
    for a in result:
        if a['slug'] in overrides:
            prior=a['review']
            a.update(overrides[a['slug']])
            a['review']=prior|{'replacement':'Focused primary-source rewrite; original intent and publication date retained.'}
    args.output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({'articles':len(result),'fullRewrites':len(overrides),'output':str(args.output),'lowRetention':[a['slug'] for a in result if a['review']['retainedSourceFraction']<0.35 and a['slug'] not in overrides]},indent=2))

if __name__=='__main__':main()
