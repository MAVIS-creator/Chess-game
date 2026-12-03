import { Chess } from "chess.js";
export const openings=[
 {name:"Italian Game",moves:["e4","e5","Nf3","Nc6","Bc4"],idea:"Develop a bishop towards f7 while preparing castling."},
 {name:"Queen's Gambit",moves:["d4","d5","c4"],idea:"Challenge Black's central pawn with a flank pawn."},
 {name:"Sicilian Defence",moves:["e4","c5"],idea:"Fight for the centre asymmetrically with the c-pawn."},
 {name:"Caro-Kann Defence",moves:["e4","c6","d4","d5"],idea:"Build a resilient central pawn structure."}
];
export const exercises=[
 {name:"Mate in one",fen:"7k/5Q2/6K1/8/8/8/8/8 w - - 0 1",instruction:"Find a legal checkmating move."},
 {name:"Rook and king",fen:"7k/8/5K2/8/8/8/8/6R1 w - - 0 1",instruction:"Explore how the king and rook coordinate to restrict the opposing king."},
 {name:"Pawn promotion",fen:"7k/P7/6K1/8/8/8/8/8 w - - 0 1",instruction:"Explore promoting the pawn and compare the resulting positions."}
];
export function openingFen(moves:string[]){const game=new Chess();for(const move of moves)game.move(move);return game.fen();}
export function mateChoices(fen:string){const game=new Chess(fen);return game.moves().map(san=>{const next=new Chess(fen);next.move(san);return {san,mate:next.isCheckmate()};});}
