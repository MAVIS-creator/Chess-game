import { search as searchOriginalSeed } from './knowledge/retrieve.mjs';
import seedManifest from './knowledge/activation_manifest.json' with {type:'json'};
/**
 * Low-cost, source-labelled theory retrieval for Coach Arena.
 *
 * The included passages are original Cedar learning notes — not excerpts
 * copied from copyrighted chess books. No PDFs have been imported here.
 * Future curated, licensed PDFs can be converted to reviewed text passages
 * with an attributable source, then added through the same interface.
 */
import { createHash } from "node:crypto";
import { BOOK_CHUNKS } from "./coachKnowledge.generated.js";

export const THEORY = [
  { id:"opening-development", section:"Openings", title:"Development and center control", tags:["opening","center","develop","tempo","piece activity","e4","d4"], text:"In the opening, develop knights and bishops to useful squares, fight for the central squares e4, d4, e5, and d5, and usually secure the king before launching a speculative attack. Do not make repeated queen moves without a concrete reason. These are guiding principles, not absolute rules; the actual position and forcing moves take priority." },
  { id:"opening-structure", section:"Openings", title:"Opening plans and pawn breaks", tags:["opening","variation","theory","pawn break","gambit","repertoire","sicilian","french","caro kann"], text:"An opening is more than a memorized move sequence. Learn typical pawn structures, the minor-piece squares, which side each player wants to attack, and the thematic pawn breaks. A sound pawn break can open lines or challenge the opponent's center. Transpositions mean different move orders can reach the same position. Check exact variations with a legal board and engine before quoting concrete move orders." },
  { id:"tactic-fork", section:"Tactics", title:"Forks and double attacks", tags:["fork","knight","double attack","tactics"], text:"A fork attacks two or more targets at once. Knight forks are common because knights jump over pieces and attack nonadjacent squares, but queens, bishops, rooks, pawns, and kings can also fork. Check whether the targets can escape, whether the attacker can be captured, and whether the move is legal. For training, look at forcing checks, captures, and threats before deciding." },
  { id:"tactic-pin", section:"Tactics", title:"Absolute and relative pins", tags:["pin","bishop","rook","queen","alignment"], text:"A pin occurs when moving a piece would expose another piece behind it to attack. An absolute pin to the king prevents the pinned piece from legally uncovering the attack; a relative pin to a queen or rook does not forbid movement but makes it costly. To exploit a pin, add attackers, restrict defenders, or look for tactical overload. Always inspect the exact line of attack on the board." },
  { id:"tactic-skewer", section:"Tactics", title:"Skewers and discovered attacks", tags:["skewer","discovered","xray","tactics","battery"], text:"A skewer attacks a more valuable piece in front of a less valuable one; when the front piece moves, the piece behind it becomes vulnerable. A discovered attack occurs when one piece moves away to reveal an attack by another. Discovered checks can be especially forcing. Use actual legal move sequences to verify that an apparent skewer or discovery works." },
  { id:"tactic-mate", section:"Tactics", title:"King attacks and mating patterns", tags:["checkmate","mate","back rank","smothered","king safety","attack"], text:"A mating attack typically requires attackers, accessible lines, and limited escape squares around the king. Common patterns include back-rank mate, smothered mate, and mating nets using coordinated heavy pieces. The side defending may have counterplay, checks, exchanges, or flight squares. Mate must be verified from legal moves or by a search engine, never inferred from a pattern alone." },
  { id:"strategy-pawns", section:"Strategy", title:"Pawn structures and weaknesses", tags:["pawn","isolated","doubled","passed","backward","structure","islands"], text:"Pawn structures shape the position. Isolated pawns lack friendly pawns on adjacent files, doubled pawns share a file, backward pawns may struggle to advance safely, and passed pawns have no opposing pawn ahead on their file or adjacent files. These labels do not prove a position is good or bad; activity, open files, initiative, and tactical details can outweigh structural weaknesses." },
  { id:"strategy-outposts", section:"Strategy", title:"Outposts, open files, and piece activity", tags:["outpost","rook","open file","weak square","bishop","knight","strategy"], text:"An outpost is a useful square, often in the opponent's half, protected by a pawn and hard for enemy pawns to attack. Knights can thrive on secure outposts. Rooks typically benefit from open and semi-open files. Judge a piece's activity by the squares it influences, its coordination, and concrete tactical threats—not just how far forward it stands." },
  { id:"strategy-prophylaxis", section:"Strategy", title:"Plans, prophylaxis, and exchanges", tags:["plan","prophylaxis","exchange","improve","strategy","what is opponent"], text:"A good plan starts by asking what the opponent wants. Prophylaxis means preventing or limiting that plan. An exchange can be favorable if it removes an active defender, wins a pawn ending, or improves your structure; exchanging merely because a trade is available is not a plan. When unsure, improve the least useful piece while checking tactical forcing moves." },
  { id:"strategy-evaluation", section:"Strategy", title:"Using engine evaluation responsibly", tags:["evaluation","centipawn","best move","engine","stockfish","mistake","blunder","accuracy"], text:"Stockfish evaluation estimates the strength of a position given its search and settings. A numerical evaluation is not an unconditional win probability; tactical lines, time constraints, and practical play matter. To explain a supposed mistake, compare the played move with the strongest legal alternative and examine why their continuations differ. Do not declare a blunder based on an unverified sentence from a language model." },
  { id:"endgame-opposition", section:"Endgames", title:"King activity and opposition", tags:["endgame","opposition","king","pawn ending","zugzwang"], text:"In many king-and-pawn endgames, the king must actively support pawn advances or stop opposing passers. Opposition describes king positioning where control of key squares and the obligation to move matters. The winning method depends on whose turn it is, the pawns, and available squares. Syzygy tablebases should override intuitive principles when a supported position is exactly solved." },
  { id:"endgame-rook", section:"Endgames", title:"Rook endgame principles", tags:["rook endgame","lucena","philidor","passed pawn","endgame"], text:"Rook endings reward active rooks, active kings, and careful passed-pawn play. Rooks are often best placed behind passed pawns, whether supporting your own or attacking the opponent's, but there are exceptions. Lucena and Philidor are important theoretical patterns with precise piece placement and side-to-move requirements. Use tablebases or verified variations instead of claiming every similar-looking rook ending is won or drawn." },
  { id:"endgame-queen", section:"Endgames", title:"Queen and minor-piece endgames", tags:["queen ending","bishop ending","knight ending","fortress","perpetual check"], text:"Queen endings frequently revolve around king safety, checks, passed pawns, and perpetual-check threats. Bishops of opposite colors can increase drawing chances in some pure bishop endings, while knights need accessible outposts and careful tempos. A fortress or perpetual check must be proven from the actual position, not guessed from its appearance." },
  { id:"notation-pgn", section:"Game review", title:"PGN, FEN and learning from games", tags:["pgn","fen","upload","replay","game review","notation","annotate"], text:"PGN records chess moves and often player names, result, and optional annotations. A chess library rebuilds every board position from the moves and any declared setup FEN. FEN describes one specific position, including the side to move and other rule details. For learning, review key choices: what the player threatened, what they overlooked, and which legal alternatives an engine recommends." },
  { id:"coaching-hints", section:"Teaching", title:"Socratic teaching and progression", tags:["teach","hint","beginner","exercise","training","understand","why"], text:"A useful chess coach asks one clear question at a time: What is threatened? What checks, captures, and forcing moves exist? Which piece is least active? Offer hints before answers when the student is practicing. In direct analysis mode, state the best verified candidate, explain its idea, and distinguish known facts from uncertain hypotheses. Adapt the pace based on the student's requested level." }
];

const stop = new Set(["what","which","does","that","this","with","from","into","your","about","have","please","could","should","would","there","after","before","because","when","where","some","very","the","and","for","can","you","are","why","how","not","its","our","play","move","chess"]);
const tokenize = (text) => (text.toLowerCase().match(/[a-z0-9]+/g) || []).filter(t => t.length > 2 && !stop.has(t));

/**
 * Deterministic lexical RAG: no embedding API calls and no vector-DB bill.
 * It is deliberately small — candidates must be independently grounded
 * by chess.js/Stockfish/Syzygy before concrete move claims are made.
 */
const selectionCache=new Map();
const retrievalMetrics={hit:0,miss:0};
export const theoryCacheMetrics=()=>({...retrievalMetrics});
const revision=createHash('sha256').update(JSON.stringify([THEORY,BOOK_CHUNKS,seedManifest.records_sha256])).digest('hex');
export function retrieveChessTheory(query, limit = 3) {
  const count = Math.max(0, Math.min(4, Math.trunc(limit)));
  if (!count) return [];
  const key=createHash('sha256').update(JSON.stringify({revision,q:query.toLowerCase().slice(0,1000),limit})).digest('hex');
  const cached=selectionCache.get(key);
  if(cached?.until>Date.now()){retrievalMetrics.hit++;return structuredClone(cached.passages);}
  retrievalMetrics.miss++;
  const tokens = [...new Set(tokenize(query.slice(0, 1000)))];
  const approved=BOOK_CHUNKS.filter(item=>item.reviewed===true && item.rightsChecked===true && /^[a-f0-9]{64}$/.test(item.sourceSha256||"") && item.page>0 && item.license && item.sourceUrl);
  const results = [...THEORY, ...approved].map(item => {
    const tags = item.tags.map(t => t.toLowerCase());
    const title = item.title.toLowerCase();
    const body = item.text.toLowerCase();
    let score = 0;
    for (const token of tokens) {
      if (tags.some(tag => tag.includes(token))) score += 4;
      if (title.includes(token)) score += 2;
      if (body.includes(token)) score += 1;
    }
    return { item, score };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score);
  const seed = searchOriginalSeed(query.slice(0,1000),{limit:count}).map(({rule}) => ({
    sourceId:rule.id,topic:rule.topic,title:rule.title,attribution:"Cedar original coaching seed",
    page:null,license:"Owner-approved Cedar original notes",sourceUrl:null,
    sourceSha256:rule.text_sha256,passage:rule.text
  }));
  const existing=results.slice(0,count).map(({item}) => ({
    sourceId: item.id, topic: item.section, title: item.title,
    attribution: item.attribution || "Cedar original teaching notes",
    page:item.page||null, license:item.license||"Cedar original notes",sourceUrl:item.sourceUrl||null,
    sourceSha256:item.sourceSha256||createHash("sha256").update(item.text).digest("hex"),
    passage: item.text
  }));
  // Keep a slot for existing notes when both collections have relevant matches.
  const seedSlots = existing.length && count > 1 ? count - 1 : count;
  const passages = [...seed.slice(0, seedSlots), ...existing, ...seed.slice(seedSlots)]
    .filter((item,index,all)=>all.findIndex(other=>other.sourceId===item.sourceId)===index).slice(0,count);
  if(selectionCache.size>=128)selectionCache.delete(selectionCache.keys().next().value);
  selectionCache.set(key,{passages:structuredClone(passages),until:Date.now()+12*3600000});
  return passages;
}
