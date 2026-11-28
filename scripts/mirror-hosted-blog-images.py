#!/usr/bin/env python3
"""Manually mirror article hero illustrations before retiring the old host."""
import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import hashlib
import json
from pathlib import Path
import urllib.request

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--input',type=Path,required=True)
    p.add_argument('--output-dir',type=Path,required=True)
    p.add_argument('--manifest',type=Path,required=True)
    args=p.parse_args()
    articles=json.loads(args.input.read_text())['articles']
    urls=sorted({a['heroImageUrl'] for a in articles})
    args.output_dir.mkdir(parents=True,exist_ok=True)
    def fetch(url):
        basename=hashlib.sha256(url.encode()).hexdigest()[:24]
        existing=list(args.output_dir.glob(basename+'.*'))
        if existing:
            path=existing[0];data=path.read_bytes()
        else:
            request=urllib.request.Request(url,headers={'User-Agent':'ObsidianRidgeLabsMigration/1.0'})
            with urllib.request.urlopen(request,timeout=60) as response:
                data=response.read(15_000_001)
            if len(data)>15_000_000:raise ValueError('Image exceeds limit: '+url)
            extension='jpg' if data.startswith(b'\xff\xd8\xff') else 'png' if data.startswith(b'\x89PNG\r\n\x1a\n') else 'webp' if data.startswith(b'RIFF') and data[8:12]==b'WEBP' else None
            if not extension:raise ValueError('Unsupported or non-image response: '+url)
            path=args.output_dir/(basename+'.'+extension)
            path.write_bytes(data)
        return {'sourceUrl':url,'localPath':'/images/journal-archive/'+path.name,'sha256':hashlib.sha256(data).hexdigest(),'bytes':len(data)}
    results=[];failures=[]
    with ThreadPoolExecutor(max_workers=6) as pool:
        futures={pool.submit(fetch,url):url for url in urls}
        for future in as_completed(futures):
            try:results.append(future.result())
            except Exception as exc:failures.append({'sourceUrl':futures[future],'error':str(exc)})
    args.manifest.write_text(json.dumps({'images':sorted(results,key=lambda x:x['sourceUrl']),'failures':failures},indent=2)+'\n')
    print(json.dumps({'mirrored':len(results),'bytes':sum(r['bytes'] for r in results),'failures':failures,'manifest':str(args.manifest)},indent=2))
    if failures:raise SystemExit(1)

if __name__=='__main__':main()
