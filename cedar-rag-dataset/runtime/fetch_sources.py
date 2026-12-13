#!/usr/bin/env python3
"""Download the official Lichess full puzzle dump and broadcast PGNs; no sampling."""
import argparse, hashlib, json, pathlib, re, shutil, subprocess, urllib.request
BASE='https://database.lichess.org'
def download(url, dst):
    dst.parent.mkdir(parents=True, exist_ok=True)
    if dst.exists(): return
    part=dst.with_suffix(dst.suffix+'.part')
    subprocess.run(['curl','--fail','--location','--retry','4','--retry-delay','2','--continue-at','-','--output',str(part),url],check=True)
    if not part.stat().st_size: raise RuntimeError('Empty download')
    if dst.name.endswith('.zst'): subprocess.run(['zstd','-tq',str(part)],check=True)
    part.replace(dst)
def digest(path):
    h=hashlib.sha256()
    with path.open('rb') as f:
        for b in iter(lambda:f.read(1024*1024),b''):h.update(b)
    return h.hexdigest()
def get_text(url):
    with urllib.request.urlopen(url,timeout=90) as r:return r.read().decode()
def main():
    p=argparse.ArgumentParser();p.add_argument('--data',type=pathlib.Path,required=True);p.add_argument('--broadcast-months',type=int,default=0,help='0 = all published months');a=p.parse_args()
    if a.broadcast_months<0: p.error('broadcast-months must be >=0')
    for command in ['curl','zstd']:
        if not shutil.which(command):raise SystemExit('Install '+command)
    a.data.mkdir(parents=True,exist_ok=True)
    puzzle='lichess_db_puzzle.csv.zst'; url=BASE+'/'+puzzle
    download(url,a.data/puzzle)
    manifest=[{'file':puzzle,'url':url,'license':'CC0-1.0','sha256':digest(a.data/puzzle)}]
    checks={}
    for line in get_text(BASE+'/broadcast/sha256sums.txt').splitlines():
        cols=line.split()
        if len(cols)>=2 and re.fullmatch('[a-fA-F0-9]{64}',cols[0]):checks[pathlib.PurePosixPath(cols[1].lstrip('*')).name]=cols[0].lower()
    names=sorted(set(re.findall(r'lichess_db_broadcast_\d{4}-\d{2}\.pgn\.zst',get_text(BASE+'/broadcast/list.txt'))))
    if not names:raise RuntimeError('Empty broadcast manifest')
    if a.broadcast_months:names=names[-a.broadcast_months:]
    for name in names:
        if name not in checks:raise RuntimeError('Missing official checksum for '+name)
        url=BASE+'/broadcast/'+name;path=a.data/'broadcast'/name;download(url,path);sha=digest(path)
        if sha!=checks[name]:raise RuntimeError('Checksum mismatch; remove corrupt file and retry: '+str(path))
        manifest.append({'file':'broadcast/'+name,'url':url,'license':'CC-BY-SA-4.0','attribution':'Lichess broadcasts','sha256':sha})
        print('Verified',name,flush=True)
    (a.data/'source_manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
    print('Downloaded',len(manifest),'datasets. Puzzle hash recorded locally; broadcast hashes matched official list.')
if __name__=='__main__':main()
