#!/usr/bin/env python3
"""Cedar knowledge index. Structured retrieval first, then LLM teaching; no embeddings required."""
import csv, hashlib, json, re, sqlite3, pathlib, contextlib, subprocess, io, os
SCHEMA='''
CREATE TABLE IF NOT EXISTS puzzles(id TEXT PRIMARY KEY, fen TEXT NOT NULL,moves TEXT NOT NULL,rating INTEGER NOT NULL,rd INTEGER,popularity INTEGER,plays INTEGER,themes TEXT,game_url TEXT,openings TEXT,daily_date TEXT);
CREATE TABLE IF NOT EXISTS puzzle_theme(theme TEXT NOT NULL,rating INTEGER NOT NULL,id TEXT NOT NULL,PRIMARY KEY(theme,rating,id)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY,white TEXT,black TEXT,event TEXT,date TEXT,result TEXT,eco TEXT,opening TEXT,white_elo INTEGER,black_elo INTEGER,initial_fen TEXT,moves TEXT,pgn TEXT,source TEXT,license TEXT,tags TEXT);
CREATE VIRTUAL TABLE IF NOT EXISTS game_search USING fts5(id UNINDEXED,white,black,event,opening,tags,tokenize='unicode61 remove_diacritics 2');
CREATE TABLE IF NOT EXISTS rules(id TEXT PRIMARY KEY,title TEXT,topic TEXT,level TEXT,text TEXT,record TEXT);
CREATE VIRTUAL TABLE IF NOT EXISTS rule_search USING fts5(id UNINDEXED,title,topic,text,tags,tokenize='unicode61 remove_diacritics 2');
CREATE TABLE IF NOT EXISTS metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS puzzle_rating ON puzzles(rating,id);
CREATE INDEX IF NOT EXISTS game_elo ON games(white_elo,black_elo);
'''
THEME_ALIASES={'fork':'fork','double attack':'fork','pin':'pin','skewer':'skewer','discovered attack':'discoveredAttack','queen sacrifice':'sacrifice','sacrifice':'sacrifice','mate in 1':'mateIn1','mate in one':'mateIn1','mate in 2':'mateIn2','mate in two':'mateIn2','mate in 3':'mateIn3','checkmate':'mate','back rank':'backRankMate','deflection':'deflection','attraction':'attraction','trapped piece':'trappedPiece','endgame':'endgame','opening':'opening','middlegame':'middlegame','promotion':'promotion','underpromotion':'underPromotion','zugzwang':'zugzwang','defense':'defensiveMove','defence':'defensiveMove','hanging piece':'hangingPiece','quiet move':'quietMove','smothered mate':'smotheredMate'}
def connect(path, readonly=False):
    c=sqlite3.connect('file:'+str(pathlib.Path(path).resolve())+'?mode=ro',uri=True,timeout=15) if readonly else sqlite3.connect(path,timeout=60)
    c.row_factory=sqlite3.Row
    if not readonly:c.execute('PRAGMA journal_mode=WAL');c.execute('PRAGMA synchronous=NORMAL');c.execute('PRAGMA temp_store=FILE');c.executescript(SCHEMA)
    else:c.execute('PRAGMA query_only=ON')
    return c
@contextlib.contextmanager
def text_input(path):
    path=pathlib.Path(path)
    if path.suffix=='.zst':
        p=subprocess.Popen(['zstd','-dc',str(path)],stdout=subprocess.PIPE)
        f=io.TextIOWrapper(p.stdout,encoding='utf-8',errors='strict',newline='')
        try:yield f
        except BaseException:p.kill();raise
        finally:
            f.close();rc=p.wait()
            if rc and rc!=-9:raise RuntimeError('Decompression failed: '+str(path))
    else:
        with path.open(encoding='utf-8-sig',newline='') as f:yield f

def puzzle_row(row):
    pid=row['PuzzleId'];moves=row['Moves'].split();fen=row['FEN'];themes=row['Themes'].split();rating=int(row['Rating'])
    if not re.fullmatch('[A-Za-z0-9]{3,20}',pid) or len(moves)<2 or any(not re.fullmatch('[a-h][1-8][a-h][1-8][qrbn]?',m) for m in moves) or len(fen.split())!=6 or not 0<=rating<=5000:raise ValueError('Malformed puzzle')
    return (pid,fen,' '.join(moves),rating,int(row['RatingDeviation']),int(row['Popularity']),int(row['NbPlays']),' '.join(themes),row['GameUrl'],row['OpeningTags'],row.get('DailyDate',''))
def ingest_puzzles(c,path):
    rows=[];themes=[];scanned=bad=0
    def flush():
        with c:
            c.executemany('INSERT OR IGNORE INTO puzzles VALUES(?,?,?,?,?,?,?,?,?,?,?)',rows)
            c.executemany('INSERT OR IGNORE INTO puzzle_theme VALUES(?,?,?)',themes)
        rows.clear();themes.clear()
    with text_input(path) as f:
        reader=csv.DictReader(f)
        if not {'PuzzleId','FEN','Moves','Rating','RatingDeviation','Popularity','NbPlays','Themes','GameUrl','OpeningTags'}.issubset(reader.fieldnames or []):raise ValueError('Unexpected CSV schema')
        for row in reader:
            scanned+=1
            try:
                v=puzzle_row(row);rows.append(v);themes.extend((t,v[3],v[0]) for t in set(v[7].split()))
            except (KeyError,ValueError,TypeError,AttributeError):bad+=1
            if len(rows)>=10000:flush()
            if scanned%250000==0:print('Puzzle rows scanned:',scanned,flush=True)
        if rows:flush()
    count=c.execute('SELECT count(*) FROM puzzles').fetchone()[0]
    with c:c.execute('INSERT OR REPLACE INTO metadata VALUES(?,?)',('puzzle_import',json.dumps({'scanned':scanned,'invalid':bad,'unique':count,'validation':'legal moves verified before retrieval'})))
    return {'scanned':scanned,'invalid':bad,'unique':count}
def ingest_rules(c,path):
    count=0
    with open(path,encoding='utf-8') as f,c:
        for line in f:
            x=json.loads(line)
            if x.get('runtime_enabled') is not True or x.get('review_status')!='owner_approved':continue
            i=x['id'];c.execute('INSERT OR REPLACE INTO rules VALUES(?,?,?,?,?,?)',(i,x['title'],x['topic'],x['level'],x['text'],json.dumps(x,ensure_ascii=False)))
            c.execute('DELETE FROM rule_search WHERE id=?',(i,));c.execute('INSERT INTO rule_search VALUES(?,?,?,?,?)',(i,x['title'],x['topic'],x['text'],' '.join(x.get('tags',[]))));count+=1
    return count

def ingest_games(c,path,source,license_id,min_elo=0):
    import chess,chess.pgn
    seen=stored=bad=0;batch=[]
    def flush():
        nonlocal stored
        with c:
            for v in batch:
                cur=c.execute('INSERT OR IGNORE INTO games VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',v)
                if cur.rowcount:c.execute('INSERT INTO game_search VALUES(?,?,?,?,?,?)',(v[0],v[1],v[2],v[3],v[7] or v[6],v[15]));stored+=1
        batch.clear()
    with text_input(path) as f:
        while True:
            game=chess.pgn.read_game(f)
            if game is None:break
            seen+=1
            if game.errors:bad+=1;continue
            h=game.headers
            def elo(k):
                try:return int(h.get(k,'0'))
                except ValueError:return 0
            we,be=elo('WhiteElo'),elo('BlackElo')
            if min_elo and min(we,be)<min_elo:continue
            board=game.board()
            if type(board) is not chess.Board or board.chess960 or not board.is_valid():bad+=1;continue
            initial=board.fen();moves=[];tags=set()
            clean=chess.pgn.Game();clean.setup(board.copy());node=clean
            for k in ('Event','Site','Date','Round','White','Black','Result','ECO','Opening','WhiteElo','BlackElo'):
                if k in h:clean.headers[k]=h[k]
            try:
                for move in game.mainline_moves():
                    if move not in board.legal_moves:raise ValueError('illegal move')
                    if len(moves)>=400:raise ValueError('game too long')
                    if board.is_castling(move):tags.add('castling')
                    if move.promotion:tags.add('promotion')
                    moves.append(move.uci());board.push(move);node=node.add_variation(move)
            except ValueError:bad+=1;continue
            if not moves:bad+=1;continue
            if board.is_checkmate():tags.add('checkmate')
            if board.is_stalemate():tags.add('stalemate')
            if h.get('Result')=='1/2-1/2':tags.add('draw')
            if we>=2400 and be>=2400:tags.add('master grandmaster')
            gid=hashlib.sha256(json.dumps([initial,moves,h.get('White','').casefold(),h.get('Black','').casefold(),h.get('Date',''),h.get('Result','*')],ensure_ascii=False,separators=(',',':')).encode()).hexdigest()[:32]
            pgn=clean.accept(chess.pgn.StringExporter(headers=True,variations=False,comments=False))
            batch.append((gid,h.get('White','?'),h.get('Black','?'),h.get('Event','?'),h.get('Date','?'),h.get('Result','*'),h.get('ECO',''),h.get('Opening',''),we,be,initial,' '.join(moves),pgn,source,license_id,' '.join(sorted(tags))))
            if len(batch)>=500:flush()
        if batch:flush()
    return {'source':source,'scanned':seen,'inserted':stored,'invalid':bad}
def terms(query):return re.findall(r'[\w]+',query.lower(),re.UNICODE)[:12]
def fts_query(query):
    ignored={'the','a','an','of','to','me','i','how','what','is','can','you','show','teach','explain','game','games','chess','please','about','with','and','from','in','want','learn'}
    tokens=[t for t in terms(query) if t not in ignored and len(t)>1];return ' OR '.join('"'+t.replace('"','')+'"' for t in tokens)
def select_theme(query,explicit=None):
    if explicit and re.fullmatch('[a-zA-Z][a-zA-Z0-9]{0,39}',explicit):return explicit
    q=query.lower();return next((THEME_ALIASES[x] for x in sorted(THEME_ALIASES,key=len,reverse=True) if re.search(r'\b'+re.escape(x)+r'\b',q)),None)
def puzzle_candidates(c,rating,theme,limit=10):
    rating=max(400,min(3500,int(rating)))
    # Scan toward each side of the target rating using the composite index.
    # Rank only this bounded pool, rather than sorting millions of records.
    if theme:
        sql_up='SELECT id FROM puzzle_theme WHERE theme=? AND rating BETWEEN ? AND ? ORDER BY rating ASC,id LIMIT 1000'
        sql_down='SELECT id FROM puzzle_theme WHERE theme=? AND rating BETWEEN ? AND ? ORDER BY rating DESC,id LIMIT 1000'
        ids=c.execute(sql_up,(theme,rating,rating+600)).fetchall()+c.execute(sql_down,(theme,max(0,rating-600),rating-1)).fetchall()
    else:
        ids=c.execute('SELECT id FROM puzzles WHERE rating BETWEEN ? AND ? ORDER BY rating ASC,id LIMIT 1000',(rating,rating+600)).fetchall()+c.execute('SELECT id FROM puzzles WHERE rating BETWEEN ? AND ? ORDER BY rating DESC,id LIMIT 1000',(max(0,rating-600),rating-1)).fetchall()
    rows=[]
    for i in range(0,len(ids),400):
        batch=[x[0] for x in ids[i:i+400]]
        if batch:rows.extend(c.execute('SELECT * FROM puzzles WHERE id IN ('+','.join('?'*len(batch))+')',batch).fetchall())
    rows.sort(key=lambda x:(abs(x['rating']-rating),-x['popularity'],-x['plays'],x['id']))
    return rows[:limit]

def validated_puzzle(row):
    import chess
    try:
        board=chess.Board(row['fen']);moves=row['moves'].split()
        if not board.is_valid():return None
        setup=chess.Move.from_uci(moves[0])
        if setup not in board.legal_moves:return None
        setup_san=board.san(setup);board.push(setup);start=board.fen();san=[]
        for uci in moves[1:]:
            m=chess.Move.from_uci(uci)
            if m not in board.legal_moves:return None
            san.append(board.san(m));board.push(m)
        return {'id':row['id'],'source':'Lichess','license':'CC0-1.0','url':'https://lichess.org/training/'+row['id'],'game_url':row['game_url'],'rating':row['rating'],'themes':row['themes'].split(),'fen':start,'setup_move':setup_san,'solution_uci':moves[1:],'solution_san':san,'checkmate':board.is_checkmate(),'opening_tags':row['openings'].split()}
    except (ValueError,IndexError,TypeError):return None

def retrieve(c,query,rating=1500,theme=None,limit=3):
    n=max(1,min(5,int(limit)));q=fts_query(query);theme=select_theme(query,theme)
    rules=[];games=[]
    if q:
        rules=[json.loads(x['record']) for x in c.execute('SELECT r.record FROM rule_search s JOIN rules r ON r.id=s.id WHERE rule_search MATCH ? ORDER BY bm25(rule_search) LIMIT ?',(q,n))]
        games=[dict(x) for x in c.execute('SELECT g.* FROM game_search s JOIN games g ON g.id=s.id WHERE game_search MATCH ? ORDER BY bm25(game_search), min(g.white_elo,g.black_elo) DESC LIMIT ?',(q,n))]
    if not games and re.search(r'\b(game|grandmaster|master|example|match)\b',query.lower()):
        games=[dict(x) for x in c.execute('SELECT * FROM games ORDER BY white_elo DESC,black_elo DESC LIMIT ?',(n,))]
    puzzles=[]
    if theme or re.search(r'\b(puzzle|tactic|practice|exercise|challenge)\b',query.lower()):
        for row in puzzle_candidates(c,rating,theme,n*4):
            result=validated_puzzle(row)
            if result:puzzles.append(result)
            if len(puzzles)>=n:break
    # Game PGNs are full records for application tools; prompt adapter truncates them.
    return {'rules':rules,'games':games,'puzzles':puzzles,'theme':theme}
