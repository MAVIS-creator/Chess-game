import type { GamePieceState, MoveSummary, PieceColor, SquareId } from "../game/types";
import { FILES, RANKS } from "../game/types";
import { renderFlatPiece } from "./flatPieceArtwork";
import { boardOrientation } from "./boardCoordinates";
import {bindPieceDrag,type DragOffer} from "./pieceDrag";

export class FlatChessBoard {
  private readonly boardElement: HTMLDivElement;
  private readonly rankRail: HTMLDivElement;
  private readonly fileRail: HTMLDivElement;
  private readonly squareElements = new Map<SquareId, HTMLButtonElement>();
  private onSquareSelect: ((square: SquareId) => void) | null = null;
  private dragOffer:((from:SquareId)=>DragOffer|null)|null=null;
  private readonly disposeDrag:()=>void;
  private flipped = false;
  private lastPieces: GamePieceState[] = [];
  private lastSelected: SquareId | null = null;
  private lastLegalTargets: SquareId[] = [];
  private lastCaptureTargets: SquareId[] = [];
  private lastMove: MoveSummary | null = null;
  private lastCheckedKingSquare: SquareId | null = null;
  private premoveFrom: SquareId | null = null;
  private premoveTo: SquareId | null = null;

  constructor(private readonly mount: HTMLElement) {
    this.mount.innerHTML = "";
    this.mount.classList.add("flat-board-host");

    const shell = document.createElement("div");
    shell.className = "flat-board-shell";

    this.boardElement = document.createElement("div");
    this.boardElement.className = "flat-board";
    this.boardElement.setAttribute("role", "group");
    this.boardElement.setAttribute("aria-label", "Cedar Chess, interactive 2D chessboard");
    this.rankRail = document.createElement("div");
    this.rankRail.className = "flat-rank-rail";
    this.rankRail.setAttribute("aria-hidden", "true");
    this.fileRail = document.createElement("div");
    this.fileRail.className = "flat-file-rail";
    this.fileRail.setAttribute("aria-hidden", "true");
    shell.append(this.rankRail, this.boardElement, this.fileRail);
    this.mount.appendChild(shell);
    this.disposeDrag=bindPieceDrag(this.boardElement,from=>this.dragOffer?.(from as SquareId)??null);
    this.renderBoard();
  }

  async loadScene() {
    return {
      pieceCount: 32,
      squareCount: 64
    };
  }

  setSquareSelectHandler(handler: (square: SquareId) => void) {
    this.onSquareSelect = handler;
  }

  setDragOfferHandler(handler:(from:SquareId)=>DragOffer|null){this.dragOffer=handler;}

  setPlayerColor(color: PieceColor) {
    const shouldFlip = color === "black";
    if (this.flipped === shouldFlip) return;
    this.flipped = shouldFlip;
    this.renderBoard();
    this.syncBoardState(this.lastPieces);
    this.highlightSquares(this.lastSelected, this.lastLegalTargets, this.lastCaptureTargets, this.lastMove, this.lastCheckedKingSquare);
    this.setPremoveHighlights(this.premoveFrom, this.premoveTo);
  }

  cycleCameraPreset() {
    this.flipped = !this.flipped;
    this.renderBoard();
    this.syncBoardState(this.lastPieces);
    this.highlightSquares(
      this.lastSelected,
      this.lastLegalTargets,
      this.lastCaptureTargets,
      this.lastMove,
      this.lastCheckedKingSquare
    );
    this.setPremoveHighlights(this.premoveFrom, this.premoveTo);
  }

  setPremoveHighlights(from: SquareId | null, to: SquareId | null) {
    this.premoveFrom = from;
    this.premoveTo = to;
    for (const [square, button] of this.squareElements) {
      button.classList.toggle("is-premove-from", square === from);
      button.classList.toggle("is-premove-to", square === to);
    }
  }

  flipBoard() {
    this.cycleCameraPreset();
  }

  zoomIn() {
    // Intentionally empty for the flat board renderer.
  }

  zoomOut() {
    // Intentionally empty for the flat board renderer.
  }

  highlightSquares(
    selected: SquareId | null,
    legalTargets: SquareId[],
    captureTargets: SquareId[],
    lastMove: MoveSummary | null,
    checkedKingSquare: SquareId | null = null
  ) {
    this.lastSelected = selected;
    this.lastLegalTargets = [...legalTargets];
    this.lastCaptureTargets = [...captureTargets];
    this.lastMove = lastMove;
    this.lastCheckedKingSquare = checkedKingSquare;
    const legalSet = new Set(legalTargets);
    const captureSet = new Set(captureTargets);
    const lastMoveSquares = new Set<SquareId>(lastMove ? [lastMove.from, lastMove.to] : []);

    for (const [square, element] of this.squareElements) {
      element.classList.toggle("is-selected", square === selected);
      element.classList.toggle("is-legal", legalSet.has(square));
      element.classList.toggle("is-capture", captureSet.has(square));
      element.classList.toggle("is-last-move", lastMoveSquares.has(square));
      element.classList.toggle("is-check", square === checkedKingSquare);
    }
  }

  syncBoardState(pieces: GamePieceState[]) {
    this.lastPieces = pieces.map((piece) => ({ ...piece }));
    const bySquare = new Map<SquareId, GamePieceState>();

    for (const piece of pieces) {
      if (!piece.captured && piece.square) {
        bySquare.set(piece.square, piece);
      }
    }

    // Retain stable SVG and coordinate nodes between clock updates.
    // Only replace artwork when a square's occupant actually changes.
    for (const [square, button] of this.squareElements) {
      const piece = bySquare.get(square);
      const pieceKey = piece ? `${piece.color}_${piece.role}` : "";
      if (button.dataset.pieceKey !== pieceKey) {
        const slot = button.querySelector<HTMLElement>(".flat-piece-slot");
        if (slot) {
          slot.innerHTML = piece ? renderFlatPiece(piece.color, piece.role) : "";
        }
        button.dataset.pieceKey = pieceKey;
      }
      button.classList.toggle("is-white-piece", piece?.color === "white");
      button.classList.toggle("is-black-piece", piece?.color === "black");
      button.setAttribute(
        "aria-label",
        `${square.toUpperCase()}${piece ? `, ${piece.color} ${piece.role}` : ", empty"}`
      );
    }
  }

  dispose() {
    this.disposeDrag();
    this.mount.innerHTML = "";
    this.mount.classList.remove("flat-board-host");
  }

  private renderBoard() {
    this.boardElement.innerHTML = "";
    this.squareElements.clear();

    const { ranks, files } = boardOrientation(this.flipped ? "black" : "white");
    const label = (value: string) => {
      const span = document.createElement("span");
      span.className = "flat-coordinate";
      span.textContent = value;
      return span;
    };
    this.rankRail.replaceChildren(...ranks.map(label));
    this.fileRail.replaceChildren(...files.map(label));

    for (const rank of ranks) {
      for (const file of files) {
        const fileIndex = FILES.indexOf(file);
        const rankIndex = RANKS.indexOf(rank);
        const square = `${file}${rank}` as SquareId;
        const squareButton = document.createElement("button");
        squareButton.type = "button";
        squareButton.className = `flat-square ${((fileIndex + rankIndex) % 2 === 0) ? "is-dark" : "is-light"}`;
        squareButton.dataset.square = square;
        squareButton.setAttribute("aria-label", square.toUpperCase());
        const slot = document.createElement("span");
        slot.className = "flat-piece-slot";
        slot.setAttribute("aria-hidden", "true");
        squareButton.appendChild(slot);

        squareButton.addEventListener("click", () => this.onSquareSelect?.(square));
        this.squareElements.set(square, squareButton);
        this.boardElement.appendChild(squareButton);
      }
    }
  }
}
