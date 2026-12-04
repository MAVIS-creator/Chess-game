import assert from "node:assert/strict";
import test from "node:test";
import {startPuzzle,playLibraryPuzzle} from "../server/cedar/_libraryPuzzle.js";

test("a library puzzle returns the opponent reply only after a correct move",()=>{
  process.env.CEDAR_LIBRARY_PUZZLE_KEY="a1".repeat(32);
  const start="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const token=startPuzzle("player-one",start,["e2e4","e7e5","g1f3"]);
  assert.equal(playLibraryPuzzle("player-two",token,"e4"),null);
  assert.deepEqual(playLibraryPuzzle("player-one",token,"d4"),{correct:false,fen:start});
  const next=playLibraryPuzzle("player-one",token,"e4");
  assert.equal(next.correct,true);
  assert.match(next.fen,/4p3\/4P3/);
  assert.equal(next.done,false);
  assert.equal(playLibraryPuzzle("player-one",next.token,"Nf3").done,true);
});
