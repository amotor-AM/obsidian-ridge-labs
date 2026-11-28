#!/usr/bin/env python3
"""Assemble the locally reviewed migration snapshot; never called by builds."""
import argparse
from datetime import datetime, timezone
import hashlib
from html import unescape
import importlib.util
import json
import math
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit

spec=importlib.util.spec_from_file_location('hosted_import',Path(__file__).with_name('import-hosted-blog.py'))
imp=importlib.util.module_from_spec(spec);sys.modules[spec.name]=imp;spec.loader.exec_module(imp)

def text(value):
    return re.sub(r'\s+',' ',unescape(re.sub(r'<[^>]+>',' ',value))).strip()

TOPICS=[
    ('study',r'stud|flashcard|recall|feynman|spaced|anki|quizlet|highlights', ['memora-vs-anki-quizlet-remnote-knowt','best-ai-flashcard-apps-pdf-notes-privacy']),
    ('inventory',r'inventory|sortly|barcode', ['trove-vs-home-inventory-apps','best-home-inventory-apps-insurance-privacy']),
    ('wardrobe',r'wardrobe|closet|outfit', ['wove-vs-stylebook-whering-indyx-acloset','best-digital-wardrobe-apps']),
    ('finance',r'budget|mint-|ynab|monarch|finance', ['finance-app-red-flags','vault-vs-ynab-monarch-copilot-actual']),
    ('relationships',r'relationship|contacts|personal-crm|networking|monica|clay', ['kith-vs-personal-crm-apps','best-relationship-reminder-apps-friends-family']),
    ('journal',r'journal|anxiety|mood|therapy|therapist', ['private-ai-journal-guide','cove-vs-day-one-rosebud-stoic-mindsera']),
    ('transcription',r'transcrip|dictation|meeting|podcast|otter|rev-|hipaa|interview', ['best-offline-transcription-apps','otter-vs-echo','meeting-notetaker-liability']),
    ('training',r'fitbod|strength|gym-', ['mettle-vs-fitbod-alpha-progression-boostcamp-hevy','best-progressive-overload-apps']),
    ('tasks',r'task|habit|distraction|notifications|todoist', ['molehill-vs-goblin-tools-tiimo-structured-todoist','best-ai-task-breakdown-apps']),
]

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ['extracted','reviewed','images','repo']:
        p.add_argument('--'+name,type=Path,required=True)
    args=p.parse_args()
    extracted=json.loads(args.extracted.read_text());reviewed=json.loads(args.reviewed.read_text())
    sources={a['slug']:a for a in extracted['articles']};reviews={a['slug']:a for a in reviewed}
    if len(sources)!=96 or set(sources)!=set(reviews):raise ValueError('All96unique source slugs require one reviewed destination')
    mirrors=json.loads(args.images.read_text())
    if mirrors['failures']:raise ValueError('Image mirror is incomplete')
    image_map={i['sourceUrl']:i for i in mirrors['images']}
    editorial=set()
    for file in (args.repo/'data'/'blog').glob('*.ts'):
        editorial.update(re.findall(r'\bid:\s*[\'"]([^\'"]+)',file.read_text()))
    archive=[];provenance=[]
    for slug,source in sources.items():
        reviewed=reviews[slug];body=reviewed['htmlContent']
        sanitizer=imp.Sanitizer('https://obsidianridgelabs.com/journal/'+slug+'/',set(sources),editorial)
        body=''.join(sanitizer.render(n) for n in imp.parse_document(body).children)
        if sanitizer.rejected_uris:raise ValueError(f'{slug}: unsafe links in corrected content')
        root=imp.parse_document(body);ids=set();headings=[]
        # Give headings stable unique IDs and preserve old fragment destinations.
        for node in root.find('h2')+root.find('h3')+root.find('h4')+root.find('h5')+root.find('h6')+root.find('span'):
            value=node.attrs.get('id')
            if node.tag.startswith('h') and not value:
                value=re.sub(r'[^a-z0-9]+','-',text(node.text()).lower()).strip('-') or 'section'
            if value:
                stem=value;number=2
                while value in ids:value=f'{stem}-{number}';number+=1
                node.attrs['id']=value;ids.add(value)
                if node.tag=='h2':headings.append({'id':value,'label':imp.clean_text(node.text())})
        # Sanitize again after ID normalization. Source image graphics are omitted;
        # their embedded claims cannot be corrected with a text transformation.
        serializer=imp.Sanitizer('https://obsidianridgelabs.com/journal/'+slug+'/',set(sources),editorial)
        body=''.join(serializer.render(n) for n in root.children)
        oldids=set(source.get('elementIds',[]))-ids
        if oldids:
            body+=''.join('<span id="'+value+'"></span>' for value in sorted(oldids) if re.fullmatch(r'[A-Za-z0-9_-]+',value))
        body=body.replace('\u2014','; ')
        body=re.sub(r'https://obsidianridgelabs\.com(?=[\s<"\']|$)', 'https://obsidianridgelabs.com/', body)
        plain=text(body);word_count=len(plain.split())
        if word_count<200:raise ValueError(f'{slug}: content needs further editorial work ({word_count} words)')
        title=reviewed['title'].replace('\u2014',': ')
        excerpt=reviewed['excerpt'].replace('\u2014','; ')
        if 'replacement' not in reviewed.get('review',{}):
            candidates=[text(p.text()) for p in imp.parse_document(body).find('p')]
            candidate=next((p for p in candidates if len(p)>70 and not p.startswith(('Local processing, local storage','Review the app\'s current policy'))),title)
            if len(candidate)>160:
                candidate=candidate[:157].rsplit(' ',1)[0].rstrip(',:;')+'…'
            excerpt=candidate
        if len(excerpt)>165:raise ValueError(f'{slug}: description exceeds review limit')
        hero=image_map[source['heroImageUrl']]['localPath']
        citations=sorted(set(unescape(h) for h in re.findall(r'<a\b[^>]*\bhref="([^"]+)"',body) if h.startswith(('https://','http://'))))
        if any(urlsplit(h).hostname=='blog.obsidianridgelabs.com' for h in citations):raise ValueError(f'{slug}: old-host link remains')
        comparison=slug.endswith('-alternatives') or slug in {'best-private-apps-iphone','best-mac-transcription-app','capsule-wardrobe-app'}
        category='App Comparisons' if comparison else 'Privacy' if any(v in slug for v in ['privacy','private','data-','cloud','local','offline']) else 'Practical Guides'
        topic,related=next(((topic,related) for topic,pattern,related in TOPICS if re.search(pattern,slug)),('apple-platforms',['apple-ecosystem-privacy','stored-locally-vs-processed-on-device','offline-ai-revolution']))
        tags=['#'+topic,'#'+slug]
        post=dict(id=slug,title=title,seoTitle=title,date=source['date'],modified='2026.11.27',readTime=f'{max(1,math.ceil(word_count/220))} MIN READ',category=category,tags=tags,excerpt=excerpt,seoDescription=excerpt,contentType='comparison' if comparison else 'guide',searchIntent=title,keyTakeaways=[],blocks=[],source='hosted-archive',originalUrl=source['sourceUrl'],htmlContent=body,plainTextContent=plain,citationUrls=citations,tableOfContents=headings,heroImageUrl=hero,heroImageAlt=title+' illustration',wordCount=word_count,relatedIds=related)
        archive.append(post)
        provenance.append(dict(slug=slug,sourceUrl=source['sourceUrl'],sourceSha256=source['source']['sha256'],originalPublishedDate=source['date'],originalModifiedDate=source['modified'],productClaimsReviewed=True,corrections=reviewed['corrections'],correctedHtmlSha256=hashlib.sha256(body.encode()).hexdigest(),imageUrls=[hero],review=reviewed.get('review',{})))
    manifest=dict(sourceOrigin=extracted['sourceOrigin'],importedAt=datetime.now(timezone.utc).isoformat(),articles=provenance,images=mirrors['images'])
    index=[{k:v for k,v in a.items() if k not in {'htmlContent','plainTextContent','citationUrls','tableOfContents'}} for a in archive]
    for name,value in [('hosted-blog.archive.json',archive),('hosted-blog.index.json',index),('hosted-blog.migration.json',manifest)]:
        (args.repo/'data'/name).write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({'articles':len(archive),'words':sum(a['wordCount'] for a in archive),'images':len(mirrors['images']),'archiveBytes':(args.repo/'data/hosted-blog.archive.json').stat().st_size,'metadataBytes':(args.repo/'data/hosted-blog.index.json').stat().st_size},indent=2))

if __name__=='__main__':main()
