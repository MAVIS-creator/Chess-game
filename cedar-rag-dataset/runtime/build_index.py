#!/usr/bin/env python3
import argparse,json,pathlib,os,hashlib
from knowledge import connect,ingest_puzzles,ingest_games,ingest_rules
ROOT=pathlib.Path(__file__).resolve().parent
def main():
 p=argparse.ArgumentParser();p.add_argument('--data',type=pathlib.Path,required=True);p.add_argument('--db',type=pathlib.Path,required=True);p.add_argument('--min-elo',type=int,default=0);p.add_argument('--puzzles-only',action='store_true');a=p.parse_args();a.db.parent.mkdir(parents=True,exist_ok=True)
 manifest=json.loads((a.data/'source_manifest.json').read_text());c=connect(a.db)
 summary={'rules':ingest_rules(c,ROOT/'seed/cedar_rules.jsonl'),'games':[]}
 if not a.puzzles_only:summary['games'].append(ingest_games(c,ROOT/'seed/classics.pgn','Historical game scores: Opera Game (1858), Immortal Game (1851)','Historical move records; no annotations'))
 for item in manifest:
  path=a.data/item['file'];key='source:'+item['file'];prior=c.execute('SELECT value FROM metadata WHERE key=?',(key,)).fetchone()
  if prior and json.loads(prior[0])['sha256']==item['sha256']:print('Already indexed',item['file']);continue
  if item['file'].endswith('.csv.zst'):result=ingest_puzzles(c,path);summary['puzzles']=result
  elif a.puzzles_only:continue
  else:result=ingest_games(c,path,item['url'],item['license'],a.min_elo);summary['games'].append(result)
  with c:c.execute('INSERT OR REPLACE INTO metadata VALUES(?,?)',(key,json.dumps({'sha256':item['sha256'],'result':result,'source':item['url'],'license':item['license']})))
  print(json.dumps(result),flush=True)
 c.execute('ANALYZE');c.commit();c.execute('PRAGMA wal_checkpoint(TRUNCATE)');counts={table:c.execute('SELECT count(*) FROM '+table).fetchone()[0] for table in ('rules','puzzles','games')};c.close();print(json.dumps({'counts':counts,'latest_import':summary},indent=2))
if __name__=='__main__':main()
