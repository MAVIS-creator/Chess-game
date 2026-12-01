import { FILES, RANKS, type PieceColor, type SquareId } from "../game/types";

/** One orientation contract for flat, classroom and projected 3D boards. */
export function boardOrientation(side: PieceColor) {
  const files = side === "white" ? [...FILES] : [...FILES].reverse();
  const ranks = side === "white" ? [...RANKS].reverse() : [...RANKS];
  return { files, ranks };
}

export function boardEdgeLabels(side: PieceColor) {
  const {files,ranks}=boardOrientation(side);
  return [
    ...ranks.map(rank=>({axis:"rank" as const,text:rank,square:(files[0]+rank) as SquareId})),
    ...files.map(file=>({axis:"file" as const,text:file,square:(file+ranks[7]) as SquareId}))
  ];
}

/** Labels for a PGN/FEN that may start on Black's turn or mid-game. */
export function moveNotationLabel(startFen:string, index:number, san:string) {
  const fields=startFen.split(" ");
  const first=Number(fields[5]);
  const start=Number.isInteger(first)&&first>0?first:1;
  const offset=index+(fields[1]==="b"?1:0);
  return (start+Math.floor(offset/2))+(offset%2?"... ":". ")+san;
}
