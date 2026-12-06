import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { ChessController } from "../src/game/ChessController";

const play = (game: ChessController, ...moves: string[]) => {
  for (const move of moves) assert.equal(game.applyUciMove(move), true, `Expected legal move ${move}`);
};
const pieceAt = (game: ChessController, square: string) =>
  game.getSnapshot().pieces.find(piece => !piece.captured && piece.square === square);

// Drag never commits a previous selection and invalid drops preserve history.
const dragged=new ChessController();
assert.deepEqual(dragged.dragTargets("e2").sort(),["e3","e4"]);
dragged.selectSquare("g1");
assert.equal(dragged.dragMove("e2","e5"),false);
assert.equal(dragged.getSnapshot().moveCount,0);
assert.equal(dragged.dragMove("e2","e4"),true);
assert.equal(pieceAt(dragged,"e4")?.role,"pawn");
assert.equal(pieceAt(dragged,"g1")?.role,"knight");
assert.equal(dragged.getSnapshot().moveCount,1);
assert.equal(dragged.dragMove("d2","d4"),false);
const dragCastle=new ChessController();
play(dragCastle,"e2e4","a7a6","g1f3","a6a5","f1e2","b7b6");
assert.equal(dragCastle.dragTargets("e1").includes("h1"),true);
assert.equal(dragCastle.dragMove("e1","h1"),true);
assert.equal(pieceAt(dragCastle,"g1")?.role,"king");

// Standard kingside castling.
const white = new ChessController();
play(white, "e2e4", "a7a6", "g1f3", "a6a5", "f1e2", "b7b6");
assert.equal(white.hasLegalMove("e1", "g1"), true);
assert.equal(white.selectSquare("e1"), false);
assert.equal(white.selectSquare("h1"), true, "King-on-rook gesture should castle");
assert.equal(pieceAt(white, "g1")?.role, "king");
assert.equal(pieceAt(white, "f1")?.role, "rook");
assert.equal(white.getMoveHistory().at(-1)?.san, "O-O");
assert.equal(white.getPgn().includes("O-O"), true);

// Queenside castle: king from e1 to c1 and rook from a1 to d1.
const queenside = new ChessController();
play(queenside, "d2d4", "a7a6", "b1c3", "a6a5", "c1f4", "b7b6", "d1d2", "b6b5");
assert.equal(queenside.hasLegalMove("e1", "c1"), true);
assert.equal(queenside.selectSquare("e1"), false);
assert.equal(queenside.selectSquare("a1"), true);
assert.equal(pieceAt(queenside, "c1")?.role, "king");
assert.equal(pieceAt(queenside, "d1")?.role, "rook");
assert.equal(queenside.getMoveHistory().at(-1)?.san, "O-O-O");

// A castle is illegal while pieces block the king, even using king-on-rook.
const blocked = new ChessController();
assert.equal(blocked.selectSquare("e1"), false);
assert.equal(blocked.selectSquare("h1"), false);
assert.equal(blocked.getSnapshot().moveCount, 0);
assert.equal(blocked.applyUciMove("e1g1"), false, "Invalid UCI cannot crash the game");

// En passant removes the bypassed pawn, not a piece at the arrival square.
const enPassant = new ChessController();
play(enPassant, "e2e4", "a7a6", "e4e5", "d7d5", "e5d6");
assert.equal(pieceAt(enPassant, "d6")?.color, "white");
assert.equal(pieceAt(enPassant, "d5"), undefined);
assert.equal(enPassant.getMoveHistory().at(-1)?.san, "exd6");

// One premove is prepared on the opposite turn; it must later be legal.
const premove = new ChessController();
assert.equal(premove.getPremoveTargets("e7", "black").includes("e5"), true);
assert.deepEqual(premove.getPremoveTargets("e2", "white"), []);
play(premove, "e2e4");
assert.equal(premove.getPremoveTargets("g1", "white").includes("f3"), true);
play(premove, "a7a6");
assert.equal(premove.hasLegalMove("g1", "f3"), true);
play(premove, "g1f3");

// Replaying historical plies never mutates the real position.
const before = enPassant.getFen();
const start = enPassant.getReplaySnapshot(0);
assert.equal(start.moveCount, 0);
assert.equal(start.pieces.filter(p=>!p.captured).length,32);
const mid = enPassant.getReplaySnapshot(3);
assert.equal(mid.moveCount, 3);
assert.equal(enPassant.getReplaySnapshot(99).moveCount, 5);
assert.equal(enPassant.getFen(), before);

// Undo replays legal history, restoring captures and the prior turn without corrupting replay.
const rewind = new ChessController();
play(rewind, "e2e4", "e7e5", "g1f3");
assert.equal(rewind.takeBack(2), true);
assert.equal(rewind.getSnapshot().moveCount, 1);
assert.equal(pieceAt(rewind, "e4")?.color, "white");
assert.equal(pieceAt(rewind, "e5"), undefined);
assert.equal(rewind.getMoveHistoryUci().join(" "), "e2e4");
assert.equal(rewind.takeBack(2), false, "Cannot undo more moves than exist");
assert.equal(rewind.takeBack(1), true);
assert.equal(rewind.getSnapshot().moveCount, 0);
assert.equal(rewind.getSnapshot().currentTurn, "white");
assert.equal(rewind.takeBack(1), false, "Cannot undo from opening position");
const rewindCapture = new ChessController();
play(rewindCapture, "e2e4", "a7a6", "e4e5", "d7d5", "e5d6");
assert.equal(rewindCapture.takeBack(1), true);
assert.equal(pieceAt(rewindCapture, "d6"), undefined);
assert.equal(pieceAt(rewindCapture, "d5")?.color, "black");
assert.equal(pieceAt(rewindCapture, "e5")?.color, "white");
assert.equal(rewindCapture.getSnapshot().currentTurn, "white");

// All four promotions and legal chess endings remain delegated to chess.js.
for (const role of ["q", "r", "b", "n"]) {
  const game = new Chess("4k3/P7/8/8/8/8/8/4K3 w - - 0 1");
  const move = game.move({from:"a7",to:"a8",promotion:role});
  assert.equal(move.promotion,role);
}
const fool = new Chess();
for (const san of ["f3","e5","g4","Qh4#"]) fool.move(san);
assert.equal(fool.isCheckmate(),true);

console.log("Chess control regression tests: castling, en passant, promotions, premoves, replay, checkmate passed.");

// Shared algebraic orientation and PGN numbering across renderers.
import { boardOrientation,boardEdgeLabels,moveNotationLabel } from "../src/render/boardCoordinates";
assert.deepEqual(boardOrientation("white").files,["a","b","c","d","e","f","g","h"]);
assert.deepEqual(boardOrientation("white").ranks,["8","7","6","5","4","3","2","1"]);
assert.deepEqual(boardOrientation("black").files,["h","g","f","e","d","c","b","a"]);
assert.deepEqual(boardOrientation("black").ranks,["1","2","3","4","5","6","7","8"]);
assert.equal(boardEdgeLabels("white").length,16);
assert.equal(boardEdgeLabels("black").length,16);
assert.deepEqual(boardEdgeLabels("white").filter(x=>x.axis==="file").map(x=>x.square),["a1","b1","c1","d1","e1","f1","g1","h1"]);
assert.deepEqual(boardEdgeLabels("black").filter(x=>x.axis==="file").map(x=>x.square),["h8","g8","f8","e8","d8","c8","b8","a8"]);
assert.deepEqual(boardEdgeLabels("black").filter(x=>x.axis==="rank").map(x=>x.square),["h1","h2","h3","h4","h5","h6","h7","h8"]);
assert.equal(moveNotationLabel(new Chess().fen(),1,"e5"),"1... e5");
assert.equal(moveNotationLabel("8/8/8/8/8/8/4k3/6K1 b - - 0 42",0,"Kf3"),"42... Kf3");
assert.equal(moveNotationLabel("8/8/8/8/8/8/4k3/6K1 b - - 0 42",1,"Kh2"),"43. Kh2");

import { practiceMove } from "../src/coach/coachedPlay";
import { CoachSaveQueue } from "../src/coach/coachSaveQueue";
const candidateResult={bestMove:"e2e4",candidates:[{move:"e2e4",score:25,depth:8,label:"best",pv:["e2e4"],mateIn:null},{move:"d2d4",score:15,depth:8,label:"solid",pv:["d2d4"],mateIn:null}]};
assert.equal(practiceMove(new Chess().fen(),candidateResult,"Impossible")?.san,"e4");
assert.equal(practiceMove(new Chess().fen(),candidateResult,"Easy",()=>.99)?.san,"d4");
assert.equal(practiceMove(new Chess().fen(),{bestMove:"e2e5",candidates:[]},"Normal"),null);
const writes:string[]=[];let release!:()=>void;
const gate=new Promise<void>(resolve=>{release=resolve;});
const queue=new CoachSaveQueue(async chat=>{writes.push(chat.label);if(chat.label==="first")await gate;},async id=>{writes.push("delete:"+id);});
const snap={id:"test",label:"first",updatedAt:1,messages:[],moves:[],initialFen:new Chess().fen(),ply:0,gameTitle:"Test"};
queue.put(snap);const pending=queue.flush();queue.put({...snap,label:"latest"});release();await pending;
assert.deepEqual(writes,["first","latest"]);
queue.delete("test");queue.put({...snap,label:"must not resurrect"});await queue.flush();
assert.deepEqual(writes,["first","latest","delete:test"]);

import "../tests/cedar-training.spec";

import {selectCandidateByDifficulty} from "../src/ai/selectCandidateByDifficulty";
const four=[...candidateResult.candidates,{...candidateResult.candidates[1],move:"g1f3"},{...candidateResult.candidates[1],move:"c2c4"}];
for(const difficulty of ["Easy","Normal","Hard","Boss Mode","Nightmare Mode","Impossible"] as const)assert.equal(selectCandidateByDifficulty(difficulty,four,()=>0)?.move,"e2e4");
assert.equal(selectCandidateByDifficulty("Easy",four,()=>.99)?.move,"c2c4");
assert.equal(selectCandidateByDifficulty("Normal",four,()=>.99)?.move,"g1f3");
for(const difficulty of ["Hard","Boss Mode"] as const)assert.equal(selectCandidateByDifficulty(difficulty,four,()=>.99)?.move,"d2d4");
for(const difficulty of ["Nightmare Mode","Impossible"] as const)assert.equal(selectCandidateByDifficulty(difficulty,four,()=>.99)?.move,"e2e4");
let tombstones="[]";
const durableStorage={read:()=>tombstones,write:(ids:string[])=>{tombstones=JSON.stringify(ids);}};
const offline=new CoachSaveQueue(async()=>{},async()=>{throw Error("offline");},durableStorage);
assert.equal(offline.delete("offline-chat"),true);assert.equal(await offline.flush(),false);
let removed="";
const reopened=new CoachSaveQueue(async()=>{},async id=>{removed=id;},durableStorage);
assert.equal(reopened.isDeleted("offline-chat"),true);assert.equal(await reopened.flush(),true);assert.equal(removed,"offline-chat");assert.equal(tombstones,"[]");
const blockedStorageQueue=new CoachSaveQueue(async()=>{},async()=>{}, {read:()=>null,write:()=>{throw Error("storage blocked");}});
assert.equal(blockedStorageQueue.delete("blocked"),false);assert.equal(blockedStorageQueue.isDeleted("blocked"),false);
