import test from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { coachingIntent, gameContext, conciseGameContext } from "../server/cedar/_coachContext.js";
test("natural coaching questions trigger position analysis",()=>{
 for(const q of ["what is the most valuable move I can do right now","what do you think I should do now","what should I play","what are you planning","why did I blunder?"])assert.equal(coachingIntent(q),"position",q);
 assert.equal(coachingIntent("hi"),"conversation");
 assert.equal(coachingIntent("this game ended in a draw, what blunder was made before?",true),"game");
});
test("imported draws are declared results, not invented rule draws; full legal history is validated",()=>{
 const game=new Chess(),initialFen=game.fen(),moves=["e4","e5","Nf3","Nc6"];for(const m of moves)game.move(m);
 const raw={initialFen,moves,ply:4,headers:{White:"A",Black:"B",Result:"1/2-1/2",Event:"Fixture"}};
 const ctx=gameContext(raw,game.fen());
 assert.equal(ctx.declaredResult,"1/2-1/2");assert.equal(ctx.finalRuleResult,null);
 assert.equal(conciseGameContext(ctx,"game").moves.length,4);
 assert.equal(gameContext({...raw,ply:2},game.fen()),null);
 assert.equal(gameContext({...raw,moves:["illegal"]},game.fen()),null);
});
