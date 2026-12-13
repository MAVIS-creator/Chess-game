#!/usr/bin/env python3
"""Private backend-only retrieval API. Never expose the puzzle solution endpoint to unauthenticated browsers."""
import os,json,hmac,pathlib,argparse
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from knowledge import connect,retrieve
class Handler(BaseHTTPRequestHandler):
 def send(self,status,payload):
  b=json.dumps(payload,ensure_ascii=False).encode();self.send_response(status);self.send_header('Content-Type','application/json');self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b)
 def authorized(self):return hmac.compare_digest(self.headers.get('Authorization',''),'Bearer '+self.server.token)
 def do_GET(self):
  if self.path!='/health':return self.send(404,{'error':'not_found'})
  if not self.authorized():return self.send(401,{'error':'unauthorized'})
  try:
   with connect(self.server.db,True) as c:
    # Fast readiness check; full counts are printed during ingestion.
    ready={t:bool(c.execute('SELECT 1 FROM '+t+' LIMIT 1').fetchone()) for t in ('rules','games','puzzles')}
   self.send(200,{'ready':ready})
  except Exception:self.send(503,{'error':'index_unavailable'})
 def do_POST(self):
  if self.path!='/v1/retrieve':return self.send(404,{'error':'not_found'})
  if not self.authorized():return self.send(401,{'error':'unauthorized'})
  try:
   size=int(self.headers.get('Content-Length','0'))
   if not 0<size<=8192:return self.send(400,{'error':'invalid_size'})
   x=json.loads(self.rfile.read(size));q=x['query']
   if not isinstance(q,str) or not 1<=len(q)<=500:return self.send(400,{'error':'invalid_query'})
   with connect(self.server.db,True) as c:out=retrieve(c,q,x.get('rating',1500),x.get('theme'),x.get('limit',3))
   self.send(200,out)
  except (ValueError,TypeError,KeyError):self.send(400,{'error':'invalid_request'})
  except Exception:self.send(503,{'error':'retrieval_unavailable'})
def main():
 p=argparse.ArgumentParser();p.add_argument('--db',required=True);p.add_argument('--host',default='127.0.0.1');p.add_argument('--port',type=int,default=8081);a=p.parse_args();token=os.environ.get('CEDAR_KNOWLEDGE_TOKEN','')
 if len(token)<32:raise SystemExit('Set CEDAR_KNOWLEDGE_TOKEN to a securely generated secret, at least 32 characters')
 if not pathlib.Path(a.db).is_file():raise SystemExit('Build index first')
 s=ThreadingHTTPServer((a.host,a.port),Handler);s.db=a.db;s.token=token;s.serve_forever()
if __name__=='__main__':main()
