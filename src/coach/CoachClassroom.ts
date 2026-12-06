import { mountCoachUsageNotice } from "./coachUsageNotice";
import { supabase } from "../auth/supabase";
import { NeuralVoiceError, prepareNeural, prepareExpressive, speakNeural } from "./neuralVoice";
import { Chess, type Square } from "chess.js";
import { StockfishEngine } from "../engine/stockfish";
import { getApiAuthHeaders } from "../auth/apiSession";
import { renderFlatPiece } from "../render/flatPieceArtwork";
import { boardOrientation, moveNotationLabel } from "../render/boardCoordinates";
import {bindPieceDrag} from "../render/pieceDrag";
import type { PieceRole } from "../game/types";
import { CoachHistoryStore, type SavedCoachChat } from "./coachHistory";
import { CoachCloudHistory } from "./coachCloudHistory";
import { CoachSaveQueue } from "./coachSaveQueue";
import { practiceMove } from "./coachedPlay";
import { BOT_DIFFICULTIES,DIFFICULTY_CONFIG,type BotDifficulty } from "../ai/botPersonality";
import { hydrateAdaptiveProfile } from "../ai/adaptiveProfile";
import { mountCoachPaymentControls, type CoachPaymentProduct } from "./coachPayments";
import { CoachLiveVoice } from "./coachLiveVoice";
import { listCedarGames, type CedarArchivedGame } from "./cedarGames";
import { saveImportedCoachGame, listImportedCoachGames } from "./importedGames";
import { questionIntent, reviewGame, reviewHeaders, reviewSummary, legalMoveFromUci, type ReviewHeaders, type GameReview } from "./coachReview";
import { lessonSearch, compareLesson, legalVariation, proactiveHint, type Lesson, type LessonPosition } from "./coachLesson";
import {mountCoachTour} from "./coachOnboarding";
import {mountTournamentLab} from "./tournamentLab";
import {chooseStyleMove,type OpponentStyle} from "./scoutingModel";
import {cloudDna,uploadDna,restoreDna,deleteCloudDna} from "./dnaSync";
import {readLearner,saveLearner,emptyLearnerStats,observeMove,observeQuality,learnerSummary,cleanLearnerPreferences,rememberPersonalReview,clearReviewedGames} from "./coachLearner";
import {coachReplyHtml,coachSpeechText,displayCoachText,drawCoachArrow} from "./coachPresentation";
import "./coach.css";

const PIECE_ROLES: Record<string, PieceRole> = {
  p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king"
};
const MIC_ICON = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0 M12 17v5 M8 22h8"/></svg>';
const START_FEN = new Chess().fen();
type Message = { role: "student" | "coach"; text: string };
type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void; stop(): void;
};
type RecognitionFactory = new () => Recognition;
const escapeHtml = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");

export function mountCoachClassroom(root: HTMLElement, playerName: string, playerId: string, onBack: () => void, onLogout:()=>void): () => void {
  document.body.classList.add("coach-mode");
  const engine = new StockfishEngine();
  let opponentEngine:StockfishEngine|null=null;
  let coachedMatch=false,opponentBusy=false,matchGeneration=0,conversationGeneration=0;
  let matchSide:"white"|"black"="white",difficulty:BotDifficulty="Normal";
  let fens = [START_FEN], moves: string[] = [], ply = 0;
  let selected: Square | null = null;
  let best: { from: Square; to: Square; san: string } | null = null;
  let busy = false, chatBusy = false, dead = false, flipped = false, version = 0;
  let level: "beginner" | "intermediate" | "advanced" = "beginner";
  let focus = "";
  let style: "friendly" | "playful" | "professional" | "strict" = "friendly";
  let automaticLevel=true,automaticStyle=true;
  let estimatedLevel:"beginner"|"intermediate"|"advanced"="beginner";
  const learner=readLearner(playerId);
  const observedPositions=new Set<string>(),evaluatedPositions=new Set<string>();

  let title = "Exploration board";
  let studentColour: "white" | "black" | "unknown" = "unknown";
  let importedHeaders:ReviewHeaders={};
  let reviewCache:{key:string;value:GameReview}|null=null;
  let activeQuestion:AbortController|null=null;
  let ownReviewSide:"white"|"black"|null=null,postMatchReview=false,opponentStudy=false;
  let opponentStyle:OpponentStyle|null=null;
  let tournamentLab:ReturnType<typeof mountTournamentLab>|null=null;
  let importedReplay=false,guideConfirmed=false,guidePlaying=false,guideEpoch=0,guideTimer:number|null=null;
  let guideWorker:StockfishEngine|null=null,guideCache=new Map<string,LessonPosition>();
  let practiceWorker:StockfishEngine|null=null,practiceChecking=false,practiceHintRunning=false,practicePaused:Lesson|null=null,practiceEpoch=0,lastHintAt=-Infinity;
  let lessonMark:{from:Square;to:Square}|null=null;
  let variantWorker:StockfishEngine|null=null,variantEpoch=0,variantTimer:number|null=null;
  let variantView=false;
  let variant:{fen:string;positions:string[];moves:string[];ply:number;checkmate:boolean;draw:boolean;winner:string|null}|null=null;
  let recognition: Recognition | null = null;
  const historyStore = new CoachHistoryStore(playerId);
  const cloudHistory = new CoachCloudHistory(playerId);
  let savedChatId: string | null = null;
  const messages: Message[] = [{
    role: "coach",
    text: "Welcome to Coach Arena! Ask me about a position, an opening or a tactic. I can bring up real games and puzzles to help you learn, or coach you as you play."
  }];
  let awaitingCaption:Message|null=null,captionTimer:number|null=null,deviceSpeechEpoch=0;
  const exampleCards = new WeakMap<Message,HTMLElement>();
  const boardActions = new WeakMap<Message,{fen:string;uci:string}>();
  const gameAt = () => {
    const game=new Chess(fens[0]);
    for(const san of moves.slice(0,ply))game.move(san);
    return game;
  };
  root.innerHTML = [
    '<main class="cedar-coach-shell">',
    '<header class="coach-top"><div class="coach-brand"><span>♞</span><div><strong>CEDAR CHESS</strong><small>PLAY • TRAIN • REVIEW</small></div></div><nav><button id="coach-back" type="button">← Back to Cedar</button><button id="coach-logout" type="button" data-cedar-logout>Sign out</button><span class="coach-tier">✦ Cedar Lite · Preview</span></nav></header>',
    '<section class="coach-hero"><div><span class="coach-eyebrow">COACH ARENA • TRAINING SPACE</span><h1>Coach Arena</h1><p>Play an assisted practice game or study a position with Cedar.</p></div><span class="coach-hero-mark">✦ COACH ARENA</span></section>',
    '<section class="coach-layout"><div class="coach-board-side">',
    '<div class="coach-match-setup"><label>Practice side <select id="coach-match-side"><option value="white">White</option><option value="black">Black</option></select></label><label>Opponent <select id="coach-match-difficulty">'+BOT_DIFFICULTIES.map(d=>'<option'+(d==="Normal"?' selected':'')+'>'+d+'</option>').join("")+'</select></label><button type="button" id="coach-start-match">Start coached game</button><button type="button" id="coach-explore">Explore position</button><button type="button" id="coach-retry-opponent" hidden>Retry opponent</button><label>Promote to <select id="coach-promotion"><option value="q">Queen</option><option value="r">Rook</option><option value="b">Bishop</option><option value="n">Knight</option></select></label><p id="coach-match-status" role="status">Untimed assisted practice · separate from ordinary match results.</p></div>',
    '<div class="coach-card-head"><div><strong id="coach-game-title">Exploration board</strong><small id="coach-turn">White to move</small></div><div><button id="coach-flip">⇅ Flip</button><button id="coach-reset">↺ Reset</button></div></div>',
    '<section class="coach-latest" aria-label="Cedar Live Coach" data-state="idle"><div class="coach-latest-head"><span class="coach-live-avatar" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M3 10v4M6 7v10M9 4v16M12 8v8M15 5v14M18 9v6M21 11v2"/></svg></span><div class="coach-latest-identity"><strong>Cedar AI</strong><span id="coach-latest-state" role="status">Ready to coach</span></div><button id="coach-latest-toggle" type="button" aria-label="Collapse Cedar reply" aria-expanded="true" aria-controls="coach-latest-body"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m6 9 6 6 6-6"/></svg></button></div><div id="coach-latest-body"><div id="coach-latest-text" class="coach-latest-text" tabindex="0"></div><div class="coach-latest-wave" aria-hidden="true">'+Array.from({length:32},()=>'<i></i>').join("")+'</div><div class="coach-latest-actions"><button id="coach-caption-read" type="button" hidden>Read now</button><button id="coach-latest-listen" type="button">Listen</button><button id="coach-latest-chat" type="button">Chat</button></div></div></section>',
    '<section id="coach-lesson" class="coach-guided coach-lesson" aria-labelledby="coach-lesson-title" hidden><strong id="coach-lesson-title">Coaching moment</strong><p id="coach-lesson-text" role="status"></p><div class="coach-lesson-actions"><button id="coach-lesson-retry" type="button" hidden>Try a different move</button><button id="coach-lesson-continue" type="button">Continue game</button></div><div id="coach-lesson-variant" hidden><button id="coach-variant-toggle" type="button" aria-pressed="false">Explore suggested line</button><div id="coach-variant-controls" hidden><small>Preview on the main board · original game unchanged</small><p id="coach-variant-status" role="status"></p><div class="coach-lesson-actions"><button id="coach-variant-prev" type="button">Back</button><button id="coach-variant-next" type="button">Next move</button><button id="coach-variant-play" type="button">Play line</button><button id="coach-variant-extend" type="button">Extend line</button></div></div></div></section>',
    '<div class="coach-board-wrap"><div id="coach-board" class="coach-board" role="group" aria-label="Interactive chessboard"></div></div><p id="coach-arrow-note" class="coach-arrow-note" role="status" hidden></p>',
    '<div class="coach-engine-strip"><span id="coach-engine-status">♟ Analysis ready</span><button id="coach-analyze">✦ Analyze position</button><button id="coach-batch">Review full game</button><button id="coach-batch-cancel" hidden>Cancel review</button></div><div id="coach-review-results" class="coach-review-results" hidden></div><details class="coach-scout-panel"><summary>♜ Tournament preparation · Opponent analysis</summary><section id="coach-tournament-lab" class="coach-scout-content"></section></details>',
    '<div class="coach-playback"><strong>Game replay</strong><small id="coach-ply"></small><div><button id="coach-first" aria-label="Start">|◀</button><button id="coach-prev" aria-label="Back">◀</button><button id="coach-next" aria-label="Next">▶</button><button id="coach-last" aria-label="End">▶|</button></div></div>',
    '<section id="coach-guided" class="coach-guided" hidden><strong>Guided game replay</strong><p id="coach-guided-status" role="status"></p><div id="coach-guided-side" class="coach-lesson-actions"><button id="coach-guide-white" type="button">Study White</button><button id="coach-guide-black" type="button">Study Black</button></div><div class="coach-lesson-actions"><button id="coach-guide-toggle" type="button" hidden>Pause replay</button><button id="coach-guide-restart" type="button" hidden>Restart replay</button><button id="coach-guide-skip" type="button">Manual review</button></div></section>',
    '<div class="coach-moves" id="coach-moves"></div>',
    '<nav class="coach-study-nav" aria-label="Study tools"><button type="button" data-open-import="cedar" aria-controls="coach-import-panel" aria-pressed="false">My Cedar Games</button><button type="button" data-open-import="pgn" aria-controls="coach-import-panel" aria-pressed="true" class="active">⇧ PGN / FEN</button><button type="button" data-open-import="chesscom" aria-controls="coach-import-panel" aria-pressed="false">Chess.com games</button><button type="button" data-open-import="lichess" aria-controls="coach-import-panel" aria-pressed="false">Lichess games</button></nav>',
    '<details id="coach-import-panel" class="coach-import"><summary>Game imports, replay &amp; positions <span aria-hidden="true">⌄</span></summary><div class="coach-import-body">',
    '<div class="coach-import-tabs" role="group" aria-label="Choose import source"><button type="button" data-import-tab="cedar" aria-pressed="false">My Cedar Games</button><button type="button" data-import-tab="pgn" aria-pressed="true" class="active">PGN / FEN</button><button type="button" data-import-tab="chesscom" aria-pressed="false">Chess.com</button><button type="button" data-import-tab="lichess" aria-pressed="false">Lichess</button></div>',
    '<section id="coach-pgn-tools" class="coach-import-pane"><label>Upload PGN file<input id="coach-file" type="file" accept=".pgn,.txt" /></label><label>Or paste chess notation<textarea id="coach-pgn" rows="3" placeholder="1. e4 e5 2. Nf3 Nc6"></textarea></label><div class="coach-inline"><button type="button" id="coach-import-pgn">Import PGN</button><button type="button" id="coach-export">Export PGN</button></div><label>FEN position<input id="coach-fen" placeholder="Paste a valid FEN position" /></label><button type="button" id="coach-import-fen">Load FEN</button></section>',
    '<section id="coach-cedar-tools" class="coach-import-pane" hidden><p>Completed games against Cedar AI are saved automatically. Select one to review with Cedar Coach.</p><div id="coach-cedar-list" class="coach-online-list"></div></section>',
    '<section id="coach-online-tools" class="coach-import-pane" hidden><p class="coach-service-explain" id="coach-provider-note">Import recently completed public games by username. No password required.</p><form id="coach-online-form" class="coach-online-form"><label>Player username<input id="coach-online-username" maxlength="30" autocomplete="off" placeholder="Chess username" /></label><button type="submit" id="coach-online-fetch">Find games</button></form><div id="coach-online-list" class="coach-online-list"></div></section>',
    '<details id="coach-previous-imports" class="coach-previous-imports"><summary>Previously imported games</summary><div id="coach-imported-list" class="coach-online-list"></div></details>',
    '</div></details><p id="coach-import-status" class="coach-import-status" role="status" aria-live="polite"></p>',
    '</div><aside class="coach-talk-side">',
    '<div class="coach-profile"><div class="coach-profile-icon">✦</div><div><strong>Cedar</strong><small>Coach Arena companion</small></div><span class="coach-available">● Study ready</span></div>',
    '<details class="coach-wallet-panel"><summary><span id="coach-tier-title">Checking plan…</span><span id="coach-wallet-summary">AI credits · checking…</span><span class="coach-wallet-expand">Manage ▾</span></summary><div class="coach-wallet-details"><div class="coach-wallet-stats"><div><small>Balance</small><strong id="coach-credit-balance">—</strong><small id="coach-credit-note">Daily grant when available</small></div><div><small>AI messages today</small><strong id="coach-ai-usage">—</strong><small id="coach-reset-time">UTC reset</small></div><div><small>Enhanced voice today</small><strong id="coach-voice-usage">—</strong><small>Voice follows your plan</small></div><div><small>Deep reviews today</small><strong id="coach-deep-usage">—</strong><small>You can still study positions</small></div></div><div class="coach-usage-meter"><div class="coach-usage-meter-track"><span id="coach-usage-fill"></span></div></div><h3>Coach Arena plans</h3><div id="coach-plan-list" class="coach-plan-list"></div><h3>Daily passes &amp; credit packs</h3><div id="coach-product-list" class="coach-products"></div><p id="coach-payments-status" role="status"></p><button id="coach-admin-toggle" type="button" hidden>Manage manual payment requests</button><div id="coach-admin-panel" class="coach-admin-panel" hidden></div><p id="coach-account-status" role="status">Loading plan details…</p><button type="button" id="coach-account-refresh">↻ Refresh credits & limits</button></div></details>',
    '<div class="coach-model-selector"><label for="coach-reasoning">Reasoning effort</label><select id="coach-reasoning" aria-label="Reasoning effort"><option value="auto">Automatic</option><option value="low">Light</option></select><small id="coach-model-note" role="status">Checking available models…</small></div>',
    '<div class="coach-session-tools"><button id="coach-new-chat" type="button">＋ New chat</button><span id="coach-save-status" role="status">Automatic saving</span><button id="coach-saved-toggle" type="button">Saved chats</button></div>',
    '<section class="coach-history-panel" id="coach-history-panel" hidden><p>Saved privately on this device, with cloud sync when available. Reopen or delete saved chats.</p><div id="coach-saved-list"></div><small id="coach-cloud-status" role="status"></small></section>',
    `<div class="coach-live-control"><button type="button" id="coach-live-toggle">${MIC_ICON}<span id="coach-live-label">Start Live Talk</span></button><span id="coach-live-status" role="status" aria-live="polite">Talk with Cedar</span></div>`,
    '<div class="coach-model-selector"><label for="coach-voice-style">Conversation style</label><select id="coach-voice-style" aria-label="Conversation style"><option value="natural">Natural conversation</option></select><small id="coach-voice-style-note">Cedar selects the voice automatically.</small></div><small id="coach-expressive-status" role="status"></small>',
    '<label class="coach-read-aloud"><input id="coach-practice-commentary" type="checkbox" checked> Practice commentary</label>',
    '<label class="coach-read-aloud"><input id="coach-sync-caption" type="checkbox" checked> Synchronize new replies with speech</label>',
    '<div class="coach-personal-tools"><button type="button" id="coach-tour-open">Arena tour</button><button type="button" id="coach-setup">Coaching preferences</button></div>',
    '<dialog id="coach-setup-dialog" class="coach-setup-dialog" aria-labelledby="coach-setup-title"><form id="coach-setup-form">',
    '<div class="coach-setup-grip" aria-hidden="true"></div><small class="coach-setup-eyebrow">YOUR CEDAR EXPERIENCE</small><h2 id="coach-setup-title">Set up your coach</h2><p>Develop your own style. If you are unsure, take the optional placement check or let Cedar learn as you play.</p>',
    '<div class="coach-preferences"><label>My level <select id="coach-level"><option value="auto">Automatic</option><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></label><label>Coach style <select id="coach-style"><option value="auto">Adaptive</option><option value="friendly">Friendly</option><option value="playful">Playful</option><option value="professional">Professional</option><option value="strict">Strict</option></select></label></div>',
    '<div class="coach-preferences"><label>Play as <select id="coach-preferred-side"><option value="white">White</option><option value="black">Black</option></select></label><label>Opponent difficulty <select id="coach-preferred-difficulty">'+BOT_DIFFICULTIES.map(d=>'<option'+(d==="Normal"?' selected':'')+'>'+d+'</option>').join("")+'</select></label></div>',
    '<fieldset class="coach-interest-grid"><legend>What do you want to work on?</legend><label><input type="radio" name="coach-focus" value="" checked><span><strong>All-round play</strong><small>Build a balanced game</small></span></label><label><input type="radio" name="coach-focus" value="openings"><span><strong>Openings</strong><small>Find a comfortable repertoire</small></span></label><label><input type="radio" name="coach-focus" value="tactics"><span><strong>Tactics</strong><small>Spot threats and combinations</small></span></label><label><input type="radio" name="coach-focus" value="endgames"><span><strong>Endgames</strong><small>Convert an advantage</small></span></label></fieldset>',
    '<fieldset class="coach-personal-fields"><legend>Your playing and learning preferences</legend><label>Favorite piece<select id="coach-favorite-piece"><option value="">Not sure yet</option><option value="n">Knight</option><option value="b">Bishop</option><option value="r">Rook</option><option value="q">Queen</option><option value="p">Pawns</option><option value="k">King / endgame activity</option></select></label><label>Playing style<select id="coach-play-style"><option value="">Still discovering</option><option value="attacking">Attacking</option><option value="positional">Positional</option><option value="defensive">Defensive</option><option value="tactical">Tactical</option><option value="endgame">Endgame-focused</option></select></label><label>How I learn<select id="coach-learning-style"><option value="">Adaptive</option><option value="examples">Show examples</option><option value="questions">Ask me questions</option><option value="try-first">Let me try first</option><option value="step-by-step">Step by step</option></select></label><label class="coach-learning-consent"><input id="coach-learn-play" type="checkbox"> Learn from my coached practice and confirmed personal game reviews</label><p class="coach-learner-note">Optional: Cedar stores a private summary of your practice choices and evaluated mistakes, including completed games you explicitly confirm are yours, on this device, and uses a compact summary when you ask for coaching. Turn it off to clear observed habits. No shared-model training.</p><p id="coach-learner-summary" role="status"></p><button id="coach-clear-learning" type="button">Reset learned habits</button><div class="coach-dna-sync"><strong>Private Chess DNA cloud sync</strong><p>Optional: save your personal learning summary to your Cedar account to restore it on another device. No opponent reports or audio are included. Sync does not merge simultaneous changes.</p><button id="coach-dna-upload" type="button">Save to cloud</button><button id="coach-dna-restore" type="button">Restore cloud profile</button><button id="coach-dna-delete" type="button">Delete cloud profile</button><p id="coach-dna-status" role="status"></p></div></fieldset>',
    '<details><summary>Take a short placement check (optional)</summary>',
    '<label>What does a knight jumping over pieces demonstrate?<select id="coach-placement-1"><option value="">Choose</option><option value="1">Knights can jump</option><option value="0">Only kings can jump</option></select></label>',
    '<label>Which tactic attacks two targets at once?<select id="coach-placement-2"><option value="">Choose</option><option value="0">A pin</option><option value="1">A fork</option></select></label>',
    '<label>What often decides a king-and-pawn ending?<select id="coach-placement-3"><option value="">Choose</option><option value="1">King activity and opposition</option><option value="0">Castling rights</option></select></label></details>',
    '<p id="coach-setup-status" role="status"></p><div class="coach-setup-actions"><button type="button" id="coach-setup-close">Not now</button><button type="button" id="coach-learn-automatic">Learn as I play</button><button type="submit">Save preferences</button></div></form></dialog>',
    '<p id="coach-turn-status" class="coach-turn-status" role="status" aria-live="polite"></p>',
    '<div id="coach-messages" class="coach-messages" aria-live="polite"></div>',
    '<div class="coach-suggestions"><button data-question="What is the best move?">Best move?</button><button data-question="Explain the opening principles.">Opening ideas</button><button data-question="What is a knight fork?">Knight forks</button><button id="coach-find-videos" type="button">Find chess videos</button><button id="coach-research" type="button">Research public chess sources</button></div>',
    '<div id="coach-video-results" class="coach-video-results" hidden><p>Verified YouTube search listings; Cedar has not watched these videos.</p><div id="coach-video-list"></div></div>',
    `<form id="coach-form" class="coach-composer"><input id="coach-question" aria-label="Ask Cedar a chess question" maxlength="500" placeholder="Ask Cedar about this position…" /><button type="button" id="coach-mic" aria-label="Dictate one question" title="Dictate one question">${MIC_ICON}</button><button type="submit" id="coach-send" aria-label="Send question">➤</button></form>`,
    '<p class="coach-audio-hint">Cedar speaks new replies automatically. In Live Talk, say “wait” or ask a new question to interrupt when supported. End Live Talk to release the microphone.</p><button type="button" id="coach-replay-voice">Play last reply</button><span id="coach-audio-status" role="status"></span>',
    '<p class="coach-preview-note">Chess questions use an optional, server-controlled conversational model when enabled, with an offline study fallback. Enhanced voice requires verified plan, provider and spending controls. Expressive cues are best-effort; browser speech may differ. Do not use engine help during competitive games.</p>',
    '</aside></section></main>'
  ].join("");
  const byId = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>("#" + id)!;
  const showUsageNotice = mountCoachUsageNotice(root, playerId);
  const notify = (text: string) => { byId("coach-import-status").textContent = text; };
  document.title="Coach Arena | Cedar Chess";
  // Existing account-level match experience is a conservative starting hint,
  // not a rating or a validated assessment of tactical understanding.
  void hydrateAdaptiveProfile().then(profile=>{
    if(dead)return;
    estimatedLevel=profile.gamesPlayed>=15&&profile.strongGames>=5&&profile.wins>=5?"advanced":
      profile.gamesPlayed>=5&&profile.wins>=2?"intermediate":"beginner";
  }).catch(()=>{});

  let voiceReady = false, voicePreparation = false, expressiveReady = false;
  let expressivePreparation = false;
  let expressiveTurn: AbortController|null = null;
  let readAloudTurn: AbortController | null = null;
  let voiceEngaged=false, noteTimer:number|null=null;
  const pendingNotes:string[]=[];
  let neuralPreparation: AbortController | null = null;
  let preparationAttempted = false;
  let liveVoice: CoachLiveVoice | null = null;
  let batchAbort:AbortController|null=null;
  let selectedPlatform: "chesscom" | "lichess" = "chesscom";
  let importRequest:AbortController|null=null,importRevision=0,savedImportRevision=0;
  const cancelImportSearch=()=>{importRevision++;importRequest?.abort();importRequest=null;byId<HTMLButtonElement>("coach-online-fetch").disabled=false;};

  type CoachAccountState = {
    tier:string; displayTier?:string; ownerUltra?:boolean; aiEnabled:boolean;
    serviceStatus?:{accounting:string;ai:string;ownerEntitlement:string};
    wallet:{available:number;regular:number;bonus:number;bonusExpiresAt:string|null;
      reserved:number;dailyGrantPending:boolean;dailyGrant:number};
    usage:{messages:number;messageLimit:number;deepReviews:number;deepReviewLimit:number;
      voiceSeconds:number;voiceSecondsLimit:number;resetsAt:string};
    plans:Array<{id:string;name:string;enabled:boolean;priceMinor:number|null;currency:string}>;
    models:Array<{key:string;name:string;minTier:string;creditCost:number;enabled:boolean;unlocked:boolean;usable:boolean}>;
    paymentsEnabled:boolean;manualEnabled:boolean;bachsEnabled:boolean;manualInstructions:string;
    manualBank:null|{bankName:string;accountName:string;accountNumber:string;transferNote:string};
    products:CoachPaymentProduct[];
  };
  let paymentControls:ReturnType<typeof mountCoachPaymentControls>|null=null;
  let routingAccount:CoachAccountState|null=null;
  type ReasoningPreference="auto"|"low"|"medium"|"high";
  let reasoningPreference:ReasoningPreference="auto";
  let conversationStyle:"natural"|"expressive"="natural";
  const experienceKey="cedar:coach-experience:v1:"+playerId;
  try {
    const stored=JSON.parse(localStorage.getItem(experienceKey)||"null");
    if(["auto","low","medium","high"].includes(stored?.reasoning))reasoningPreference=stored.reasoning;
    if(stored?.voice==="expressive")conversationStyle="expressive";
  } catch { /* Preferences remain available for this session. */ }
  const saveExperience=()=>{try{localStorage.setItem(experienceKey,JSON.stringify({reasoning:reasoningPreference,voice:conversationStyle}));}catch{/* Storage unavailable. */}};
  const eligibleModels=()=>(routingAccount?.models??[]).filter(m=>m.usable&&m.enabled&&m.unlocked).sort((a,b)=>a.creditCost-b.creditCost);
  const effortModels=()=>eligibleModels().filter(m=>m.key==="cedar-lite"||m.key==="cedar-deep");
  const maxEffort=()=>{
    const tier=routingAccount?.tier;
    return !effortModels().length?0:tier==="master"||tier==="ultra"?2:tier==="advanced"?1:0;
  };
  const premiumVoice=()=>routingAccount?.tier==="master"||routingAccount?.tier==="ultra";
  const wantsExpressive=()=>premiumVoice()&&conversationStyle==="expressive";
  const voicePreference=()=>wantsExpressive()?"auto":"natural";
  const reasoningFor=(question:string)=>{
    const levels=["low","medium","high"];
    const deep=/\b(deep|detailed|in.depth|compare)\b/i.test(question)&&/\b(analy[sz]e|review|variation|line|position|game|move|plan)\b/i.test(question);
    const positional=/\b(analy[sz]e|position|blunder|mistake|variation|sacrifice|threat|why did|should i play|candidate|continuation|best move|endgame)\b/i.test(question);
    const requested=reasoningPreference==="auto"?(deep?2:positional?1:0):levels.indexOf(reasoningPreference);
    return levels[Math.min(maxEffort(),Math.max(0,requested))];
  };
  // Keep the same eligible GPT-OSS model across effort settings. The backend
  // validates its registry entry, entitlement and reservation on every turn.
  const routeModel=():string=>{
    const account=routingAccount;
    const usable=eligibleModels();
    if(!account||!usable.length)return "cedar-lite";
    const budget=account.wallet.available+(account.wallet.dailyGrantPending?account.wallet.dailyGrant:0);
    const affordable=usable.filter(m=>m.creditCost<=budget);
    const pool=affordable.length?affordable:usable.slice(0,1);
    return (pool.find(m=>m.key==="cedar-lite")??pool.find(m=>m.key==="cedar-deep")??pool[0]).key;
  };
  const renderExperienceControls=()=>{
    const reasoning=byId<HTMLSelectElement>("coach-reasoning");
    const choices=[["auto","Automatic"],["low","Light"],["medium","Medium"],["high","High"]];
    reasoning.replaceChildren();
    for(const [value,label] of choices.slice(0,maxEffort()+2)){
      const opt=new Option(label,value);reasoning.add(opt);
    }
    reasoning.value=Array.from(reasoning.options).some(o=>o.value===reasoningPreference)?reasoningPreference:"auto";
    const voice=byId<HTMLSelectElement>("coach-voice-style");
    voice.replaceChildren(new Option("Natural conversation","natural"));
    if(premiumVoice())voice.add(new Option("Expressive conversation","expressive"));
    voice.value=wantsExpressive()?"expressive":"natural";
    byId("coach-voice-style-note").textContent=wantsExpressive()
      ?"Cedar uses enhanced expression when available and keeps standard voice while it prepares."
      :"Cedar selects standard voice automatically.";
  };
  byId<HTMLSelectElement>("coach-reasoning").addEventListener("change",e=>{
    const v=(e.target as HTMLSelectElement).value as ReasoningPreference;
    if(["auto","low","medium","high"].includes(v)){reasoningPreference=v;saveExperience();renderExperienceControls();}
  });
  byId<HTMLSelectElement>("coach-voice-style").addEventListener("change",e=>{
    conversationStyle=(e.target as HTMLSelectElement).value==="expressive"&&premiumVoice()?"expressive":"natural";
    saveExperience();renderExperienceControls();
    if(wantsExpressive()){if(voiceEngaged||liveVoice?.active)startExpressivePreparation();}
    else{expressiveTurn?.abort();byId("coach-expressive-status").textContent="";}
  });
  const updateAccountDisplay = (data: CoachAccountState) => {
    if (dead) return;
    const displayTier=data.displayTier||data.tier;
    const tierLabel=displayTier.charAt(0).toUpperCase()+displayTier.slice(1);
    byId("coach-tier-title").textContent="✦ Cedar "+tierLabel;
    const headerTier=root.querySelector<HTMLElement>(".coach-tier");
    if(headerTier)headerTier.textContent="✦ Cedar "+tierLabel;
    byId("coach-wallet-summary").textContent = data.wallet.available + " credits • " +
      Math.max(0,data.usage.messageLimit-data.usage.messages) + " AI turns left";
    byId("coach-credit-balance").textContent = data.wallet.available + " credits";
    byId("coach-credit-note").textContent = data.wallet.bonus>0
      ? data.wallet.bonus+" gift credits expire "+(data.wallet.bonusExpiresAt?new Date(data.wallet.bonusExpiresAt).toLocaleDateString():"soon")
      : data.wallet.dailyGrantPending
        ? "+"+data.wallet.dailyGrant+" daily credits on next AI turn" : "Daily grant applied";
    byId("coach-ai-usage").textContent = data.usage.messages + " / " + data.usage.messageLimit;
    byId("coach-deep-usage").textContent = data.usage.deepReviews + " / " + data.usage.deepReviewLimit;
    const usedMin = (data.usage.voiceSeconds / 60).toFixed(1);
    const maxMin = (data.usage.voiceSecondsLimit / 60).toFixed(1);
    byId("coach-voice-usage").textContent = usedMin + " / " + maxMin + " min";
    byId("coach-reset-time").textContent = "Daily reset at 00:00 UTC";
    byId<HTMLElement>("coach-usage-fill").style.width =
      (data.usage.messageLimit ? Math.min(100,100*data.usage.messages/data.usage.messageLimit) : 0) + "%";
    const list=byId("coach-plan-list");
    list.replaceChildren();
    for (const plan of data.plans) {
      const item=document.createElement("div");
      item.className="coach-plan-row";
      const title=document.createElement("strong");
      title.textContent=plan.name;
      const status=document.createElement("small");
      status.textContent=plan.id===data.tier ? "Current tier" :
        !plan.enabled ? "Coming later" :
        plan.priceMinor===null ? "Not priced yet" : "Available after payment activation";
      item.append(title,status);
      list.append(item);
    }
    routingAccount=data;
    renderExperienceControls();
    const usable=data.models.filter(x=>x.usable && x.enabled && x.unlocked);
    byId("coach-model-note").textContent=usable.length ?
      "Choose reasoning effort; Cedar selects an eligible model automatically. Higher effort can take longer." :
      data.serviceStatus?.accounting==="rates_missing" ? "Verified provider rates are not configured. Local study still works." :
      data.serviceStatus?.accounting==="disabled" ? "AI spending controls are not active. Local study still works." :
      "Cloud AI is disabled or your model provider is not configured. Local study still works.";
    paymentControls?.render({products:data.products,manualEnabled:data.manualEnabled,
      bachsEnabled:data.bachsEnabled,manualInstructions:data.manualInstructions,
      manualBank:data.manualBank});
    byId("coach-account-status").textContent=data.paymentsEnabled ?
      "Payment products are available subject to verification; no credits are granted until confirmed." :
      "Daily passes, rewarded ads and credit top-ups are not enabled yet.";
  };
  let accountRefreshVersion = 0;
  let accountRefreshController:AbortController|null=null;
  const refreshAccount = async () => {
    const requestVersion = ++accountRefreshVersion;
    accountRefreshController?.abort();
    const controller = new AbortController();accountRefreshController=controller;
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    const current = () => !dead && requestVersion === accountRefreshVersion;
    if (current()) {
      byId("coach-wallet-summary").textContent = "AI credits · checking…";
      byId<HTMLButtonElement>("coach-account-refresh").disabled=true;
    }
    try {
      const headers=await getApiAuthHeaders();
      if (!headers.Authorization) throw Error("No active session");
      if(controller.signal.aborted||!current())return;
      const response=await fetch("/api/coach-account",{headers:{Authorization:headers.Authorization},signal:controller.signal,cache:"no-store"});
      if (!response.ok) throw Error("Account service unavailable");
      const details=await response.json() as CoachAccountState;
      if (current()) {updateAccountDisplay(details);
        const voice = details as CoachAccountState & {neuralVoiceReady?:boolean;neuralVoicePreparation?:boolean;neuralVoiceModes?:string[];expressivePreparation?:boolean};
        voiceReady = voice.neuralVoiceReady === true;
        voicePreparation = voice.neuralVoicePreparation === true;
        expressiveReady = voice.neuralVoiceModes?.includes("expressive") === true;
        expressivePreparation = voice.expressivePreparation === true;
        if(voiceEngaged||liveVoice?.active)startVoicePreparation();
      }
    } catch {
      if (current()) {
        byId("coach-wallet-summary").textContent = "AI credits · unavailable";
        routingAccount=null;
        renderExperienceControls();
        voiceReady = voicePreparation = expressiveReady = expressivePreparation = false;
        byId("coach-account-status").textContent =
          "Online credit status unavailable. Refresh credits & limits to retry. You can still study positions.";
      }
    } finally {
      window.clearTimeout(timeout);
      if(accountRefreshController===controller)accountRefreshController=null;
      if(current())byId<HTMLButtonElement>("coach-account-refresh").disabled=false;
    }
  };
  byId("coach-account-refresh").addEventListener("click",()=>{void refreshAccount();});
  paymentControls=mountCoachPaymentControls(root,refreshAccount);
  void refreshAccount();

  let recentCedarGames: CedarArchivedGame[] = [];
  let cloudChats: SavedCoachChat[] = [];
  let syncTimer: number | null = null;
  const queue=new CoachSaveQueue(chat=>cloudHistory.save(chat),id=>cloudHistory.remove(id),{
    read:()=>localStorage.getItem("cedar-coach-deletions:v1:"+playerId),
    write:ids=>localStorage.setItem("cedar-coach-deletions:v1:"+playerId,JSON.stringify(ids))
  });
  const flushCloud=async()=>{
    if(!cloudHistory.available)return;
    const ok=await queue.flush();
    if(!dead)byId("coach-save-status").textContent=ok&&!queue.hasPending?"Saved":"Saved on device · sync pending";
  };
  const onOnline=()=>{void flushCloud();};
  window.addEventListener("online",onOnline);
  const snapshotChat = (): SavedCoachChat | null => savedChatId ? {
    id: savedChatId,
    label: (messages.find(m => m.role === "student")?.text || title || "Chess study").slice(0, 55),
    updatedAt: Date.now(),
    messages: messages.slice(-100).map(m=>({role:m.role,text:m.text.slice(0,2400)})),
    initialFen: fens[0],
    moves: moves.slice(0, 400),
    ply,
    gameTitle: title, headers:importedHeaders, studentColour
  } : null;
  const persistSaved = () => {
    if(!savedChatId&&(messages.some(m=>m.role==="student")||moves.length||fens[0]!==START_FEN)){
      savedChatId=crypto.randomUUID();
    }
    const chat=snapshotChat();
    if(!chat)return;
    const local=historyStore.save(chat);
    byId("coach-save-status").textContent=local?"Saved on device":"Device save unavailable";
    if(!cloudHistory.available)return;
    queue.put(chat);
    if(syncTimer!==null)window.clearTimeout(syncTimer);
    syncTimer=window.setTimeout(()=>{syncTimer=null;void flushCloud();},900);
  };
  const renderSavedChats = () => {
    const list = byId("coach-saved-list");
    list.replaceChildren();
    const all = new Map<string, SavedCoachChat>();
    for (const chat of [...cloudChats, ...historyStore.list()]) {
      if(queue.isDeleted(chat.id))continue;
      const old = all.get(chat.id);
      if (!old || chat.updatedAt > old.updatedAt) all.set(chat.id, chat);
    }
    const chats = [...all.values()].sort((x,y) => y.updatedAt-x.updatedAt).slice(0,20);
    if (!chats.length) {
      const empty = document.createElement("p");
      empty.textContent = "No saved chats yet. Your questions and played positions are saved automatically.";
      list.append(empty); return;
    }
    for (const chat of chats) {
      const row = document.createElement("div");
      row.className = "coach-saved-item";
      const open = document.createElement("button");
      open.type = "button";
      open.className = "coach-saved-open";
      const date = new Date(chat.updatedAt);
      open.textContent = chat.label + " · " + (Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString());
      open.addEventListener("click", () => {
        liveVoice?.stop();
        let replay: Chess;
        try { replay = new Chess(chat.initialFen); } catch { return; }
        const rebuilt = [replay.fen()];
        try {
          for (const san of chat.moves) { replay.move(san); rebuilt.push(replay.fen()); }
        } catch { return; }
        persistSaved();
        endPractice();
        stopReadAloud();
        conversationGeneration++;activeQuestion?.abort();batchAbort?.abort();
        savedChatId = chat.id;
        studentColour=chat.studentColour||"unknown";importedHeaders=chat.headers||{};reviewCache=null;
        fens = rebuilt;
        moves = chat.moves.slice();
        title = chat.gameTitle;
        messages.splice(0, messages.length, ...chat.messages);
        historyStore.save(chat);
        if(chat.headers&&Object.keys(chat.headers).length&&moves.length){importedReplay=true;guideConfirmed=studentColour!=="unknown";updateGuide();byId("coach-guided-status").textContent="Saved game · resume guided replay or choose a player.";}
        goto(chat.ply);
        renderChat();
        byId("coach-history-panel").hidden = true;
        notify("Restored chat and chess position.");
      });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "coach-saved-delete";
      remove.textContent = "Delete";
      remove.setAttribute("aria-label", "Delete saved chat " + chat.label);
      remove.addEventListener("click", () => {
        if(cloudHistory.available&&!queue.delete(chat.id)){notify("Deletion could not be recorded on this device. Allow local storage and retry.");return;}
        if (savedChatId === chat.id) {
          endPractice();
          stopReadAloud();
          conversationGeneration++;activeQuestion?.abort();batchAbort?.abort();
          savedChatId=null;
          messages.splice(0,messages.length,{role:"coach",text:"Start a new question or practice game."});
          fens=[START_FEN];moves=[];title="Exploration board";studentColour="unknown";importedHeaders={};reviewCache=null;
          goto(0);renderChat();
        }
        historyStore.delete(chat.id);
        cloudChats = cloudChats.filter(item => item.id !== chat.id);
        renderSavedChats();
        if(cloudHistory.available)void flushCloud();
      });
      row.append(open,remove);
      list.append(row);
    }
  };
  const refreshSavedChats = async () => {
    renderSavedChats();
    if (!cloudHistory.available) {
      byId("coach-cloud-status").textContent = "Cloud sync not configured. Device history is available.";
      return;
    }
    byId("coach-cloud-status").textContent = "Loading your cloud chats…";
    // Retry durable tombstones even if the following history read fails.
    void flushCloud();
    try {
      cloudChats = await cloudHistory.list();
      if (dead) return;
      renderSavedChats();
      byId("coach-cloud-status").textContent = "Cloud history connected";
      // Only sync device-only chats, never overwrite a newer cloud copy.
      for (const local of historyStore.list().slice(0, 10)) {
        const remote = cloudChats.find(x=>x.id===local.id);
        if ((!remote || local.updatedAt > remote.updatedAt) && !dead && !queue.isDeleted(local.id))queue.put(local);
      }
      void flushCloud();
    } catch {
      if (!dead) byId("coach-cloud-status").textContent =
        "Cloud history unavailable; device chats remain available.";
    }
  };
  const resetConversation = () => {
    liveVoice?.stop();
    persistSaved();
    endPractice();
    stopReadAloud();
    conversationGeneration++;activeQuestion?.abort();batchAbort?.abort();
    savedChatId = null;
    studentColour="unknown";importedHeaders={};reviewCache=null;byId("coach-review-results").hidden=true;
    messages.splice(0, messages.length, {
      role: "coach",
      text: "New Coach Arena chat. Let's explore a chess position or review a completed game."
    });
    fens = [START_FEN]; moves = []; title = "Exploration board";
    goto(0);
    renderChat();
    notify("New chat started. Questions will be saved automatically.");
  };

  const renderChat = () => {
    const container = byId("coach-messages");
    container.innerHTML = messages.map(m => '<div class="coach-bubble ' + m.role + '"><small>'
      + (m.role === "coach" ? "✦ Cedar" : escapeHtml(playerName))
      + '</small><p>' + (m===awaitingCaption?"Preparing voice…":m.role==="coach"?coachReplyHtml(m.text):escapeHtml(m.text)) + "</p></div>").join("");
    messages.forEach((message,index)=>{
      const bubble=container.children[index];if(!bubble)return;
      if(message===awaitingCaption)return;
      if(message.role==="coach"){
        const actions=document.createElement("div");actions.className="coach-bubble-actions";
        const play=document.createElement("button");play.type="button";play.className="coach-message-play";play.textContent="▶ Listen";play.setAttribute("aria-label","Play Cedar message");
        play.onclick=()=>say(message.text,performance.now(),true);actions.append(play);
        const action=boardActions.get(message);
        if(action){
          const show=document.createElement("button");show.type="button";show.textContent="↗ Show on board";
          show.onclick=()=>{
            if(gameAt().fen()!==action.fen){turnStatus().textContent="This suggestion belongs to an earlier position. Revisit that position first.";return;}
            if(guidePlaying)stopGuide();
            const move=legalMoveFromUci(action.fen,action.uci);if(!move)return;
            best={from:move.from,to:move.to,san:move.san};renderBoard();
            byId("coach-board").scrollIntoView({behavior:"auto",block:"center"});
          };actions.append(show);
        }
        bubble.append(actions);
      }
      const card=exampleCards.get(message);if(card)bubble.append(card);
    });
    container.scrollTop = container.scrollHeight;
    const latest=[...messages].reverse().find(m=>m.role==="coach");
    const latestText=byId("coach-latest-text");const nextText=latest&&latest===awaitingCaption?"Preparing voice…":latest?.text||"Ask Cedar about your position.";
    if(latestText.textContent!==nextText){latestText.textContent=nextText;latestText.scrollTop=0;setCoachCollapsed(false);}
    byId<HTMLButtonElement>("coach-latest-listen").disabled=!latest||latest===awaitingCaption;
    byId("coach-caption-read").hidden=!awaitingCaption;
    persistSaved();
  };
  const revealCaption=()=>{if(captionTimer!==null)window.clearTimeout(captionTimer);captionTimer=null;if(!awaitingCaption)return;awaitingCaption=null;if(!dead)renderChat();};
  const beginCaption=(message?:Message)=>{if(!message)return;if(byId<HTMLInputElement>("coach-sync-caption").checked){awaitingCaption=message;captionTimer=window.setTimeout(revealCaption,6000);}renderChat();};
  byId("coach-caption-read").onclick=revealCaption;
  byId("coach-sync-caption").onchange=()=>{if(!byId<HTMLInputElement>("coach-sync-caption").checked)revealCaption();};
  const liveCard=byId("coach-latest-state").closest<HTMLElement>(".coach-latest")!;
  const waveBars=Array.from(liveCard.querySelectorAll<HTMLElement>(".coach-latest-wave i"));
  const paintWave=(levels:number[])=>{if(dead)return;liveCard.classList.toggle("has-wave",levels.length>0);waveBars.forEach((bar,i)=>bar.style.setProperty("--wave-level",String(levels[i]??0)));};
  const coachState=(state:"idle"|"thinking"|"preparing"|"listening"|"speaking")=>{
    if(dead)return;liveCard.dataset.state=state;byId("coach-latest-state").textContent={idle:"Ready to coach",thinking:"Thinking…",preparing:"Preparing voice…",listening:"Listening to you",speaking:"Speaking naturally"}[state];
    if(state==="speaking")revealCaption();
    else paintWave([]);
  };
  const setCoachCollapsed=(collapsed:boolean)=>{byId("coach-latest-body").hidden=collapsed;const toggle=byId("coach-latest-toggle");toggle.setAttribute("aria-expanded",String(!collapsed));toggle.setAttribute("aria-label",collapsed?"Expand Cedar reply":"Collapse Cedar reply");};
  byId("coach-latest-toggle").onclick=()=>setCoachCollapsed(!byId("coach-latest-body").hidden);
  byId("coach-latest-listen").onclick=()=>{const latest=[...messages].reverse().find(m=>m.role==="coach");if(latest)say(latest.text,performance.now(),true);};
  byId("coach-latest-chat").onclick=()=>{const input=byId<HTMLInputElement>("coach-question");input.scrollIntoView({block:"center"});input.focus({preventScroll:true});};
  const cleanSpeech=displayCoachText;
  const sayOnDevice = (text: string) => {
    if (!("speechSynthesis" in window)) {revealCaption();coachState("idle");return;}
    const speechEpoch=++deviceSpeechEpoch;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(coachSpeechText(text));
    utterance.lang = "en-US";
    const available = window.speechSynthesis.getVoices();
    const voice = available.find(v => /Samantha|Jenny|Aria|Zira|Victoria|female/i.test(v.name) && v.lang.startsWith("en"))
      || available.find(v => v.lang.startsWith("en"));
    if (voice) utterance.voice = voice;
    utterance.rate = 1.02;
    utterance.onstart=()=>{if(speechEpoch===deviceSpeechEpoch&&!dead)coachState("speaking");};
    utterance.onend=()=>{if(!dead&&speechEpoch===deviceSpeechEpoch){revealCaption();audioStatus.textContent="Playback complete";coachState("idle");}};
    utterance.onerror=()=>{if(!dead&&speechEpoch===deviceSpeechEpoch){revealCaption();audioStatus.textContent="Audio interrupted or blocked. Tap Listen on the message to replay.";coachState("idle");}};
    try{window.speechSynthesis.speak(utterance);}catch{revealCaption();audioStatus.textContent="Audio blocked. Tap Listen to replay.";coachState("idle"); }
  };
  const stopReadAloud = (clearNotes=true) => {
    if(clearNotes){pendingNotes.length=0;if(noteTimer!==null)window.clearTimeout(noteTimer);noteTimer=null;}
    readAloudTurn?.abort();
    readAloudTurn = null;
    deviceSpeechEpoch++;window.speechSynthesis?.cancel();revealCaption();coachState("idle");
  };
  const audioStatus = byId("coach-audio-status");
  const startExpressivePreparation = () => {
    if (!wantsExpressive() || !expressivePreparation || expressiveTurn) return;
    const turn=new AbortController();
    expressiveTurn=turn;
    const statuses:Record<string,string>={
      starting_vm:"Preparing enhanced voice",
      starting_container:"Preparing enhanced voice",
      loading_model:"Loading enhanced voice",
      ready:"Enhanced voice ready",
      busy:"Enhanced voice busy · standard voice available"
    };
    void prepareExpressive(turn.signal,state=>{
      if(!dead&&!turn.signal.aborted)byId("coach-expressive-status").textContent=statuses[state]||"Standard voice available";
    }).catch(()=>{
      if(!dead&&!turn.signal.aborted)byId("coach-expressive-status").textContent="Standard voice temporarily active";
    }).finally(()=>{if(expressiveTurn===turn)expressiveTurn=null;});
  };
  const startVoicePreparation = () => {
    startExpressivePreparation();
    if (!voiceReady || !voicePreparation || preparationAttempted) return;
    preparationAttempted = true;
    const preparation = new AbortController();
    neuralPreparation = preparation;
    audioStatus.textContent = "Getting your voice ready…";
    void prepareNeural(preparation.signal).then(() => {
      if (!dead && neuralPreparation === preparation) audioStatus.textContent = "Voice ready";
    }).catch(() => {
      if (!dead && neuralPreparation === preparation) audioStatus.textContent = "Voice will be checked on your next reply";
    }).finally(() => {
      if (neuralPreparation === preparation) neuralPreparation = null;
    });
  };
  const say = (text: string, requestedAt = performance.now(), replay = false, message?:Message) => {
    if(dead)return;
    if(root.querySelector("#coach-tour-dialog[open]")){if(message)renderChat();return;}
    voiceEngaged=true;startVoicePreparation();
    const spoken=coachSpeechText(text,wantsExpressive());
    if(!spoken){if(message)renderChat();return;}
    if (liveVoice?.active) { if(replay){pendingNotes.length=0;} revealCaption();beginCaption(message);liveVoice.speakReply(spoken); return; }
    stopReadAloud(replay);beginCaption(message);
    coachState("preparing");
    delete audioStatus.dataset.firstPlaybackMs;
    delete audioStatus.dataset.voiceMode;
    if (!voiceReady) {
      audioStatus.textContent = "Using device speech";
      sayOnDevice(text);
      return;
    }
    const turn = new AbortController();
    readAloudTurn = turn;
    audioStatus.textContent = "Generating audio…";
    void speakNeural(spoken, turn.signal, voicePreference(), (mode) => {
      if (readAloudTurn !== turn) return;
      coachState("speaking");audioStatus.dataset.voiceMode = mode;
      audioStatus.dataset.firstPlaybackMs = String(Math.round(performance.now() - requestedAt));
      audioStatus.textContent = mode === "expressive" ? "Enhanced voice connected" : "Standard voice connected";
    },levels=>{if(readAloudTurn===turn&&!turn.signal.aborted)paintWave(levels);}).then(() => {
      if (readAloudTurn === turn) {revealCaption();audioStatus.textContent = "Playback complete";coachState("idle");}
    }).catch(error => {
      if (turn.signal.aborted || readAloudTurn !== turn) return;
      if (error instanceof NeuralVoiceError && error.code==="voice_limit") showUsageNotice(error.code);
      const started = error instanceof NeuralVoiceError && error.played;
      audioStatus.textContent = started ? "Playback stopped" : "Using device speech";
      if (!started) sayOnDevice(text);else {revealCaption();coachState("idle");}
    }).finally(() => { if (readAloudTurn === turn) readAloudTurn = null; });
  };
  byId("coach-replay-voice").addEventListener("click", () => {
    const latest = [...messages].reverse().find(message => message.role === "coach");
    if (latest) say(latest.text, performance.now(), true);
  });
  const reply = (text: string, requestedAt?: number, action?:{fen:string;uci:string}) => {
    if(dead)return;
    const message:Message={role:"coach",text:cleanSpeech(text)};
    if(action)boardActions.set(message,action);
    messages.push(message);say(text,requestedAt,false,message);
  };
  const addEvidencePlayback = (pane: HTMLElement, label: string, text: string) => {
    if (!text.trim()) return;
    const play = document.createElement("button");
    play.type = "button";
    play.textContent = label;
    play.addEventListener("click", () => {
      if (dead || !play.isConnected) return;
      say(text.slice(0, 590),performance.now(),true);
    });
    pane.append(play);
  };
  const goto = (index: number) => {
    if(coachedMatch&&index!==moves.length)return;
    ply = Math.max(0, Math.min(moves.length, index));
    selected = null; best = null; version++;
    renderBoard();
    persistSaved();
  };
  const audioIdle=()=>!chatBusy&&!liveVoice?.turnInProgress&&!readAloudTurn&&!window.speechSynthesis?.speaking;
  const quietCoach=()=>audioIdle()&&!pendingNotes.length;
  const drainNotes=()=>{
    if(dead||!pendingNotes.length){noteTimer=null;return;}
    if(audioIdle())say(pendingNotes.shift()!);
    if(pendingNotes.length)noteTimer=window.setTimeout(drainNotes,250);
    else noteTimer=null;
  };
  const coachNote=(text:string)=>{
    if(quietCoach())reply(text);
    else{messages.push({role:"coach",text:cleanSpeech(text)});renderChat();
      pendingNotes.push(text);if(noteTimer===null)noteTimer=window.setTimeout(drainNotes,250);}
  };
  const stopVariant=()=>{variantEpoch++;if(variantTimer!==null)window.clearTimeout(variantTimer);variantTimer=null;variantWorker?.dispose();variantWorker=null;};
  const hideLesson=()=>{stopVariant();variant=null;variantView=false;lessonMark=null;byId("coach-lesson").hidden=true;byId("coach-variant-controls").hidden=true;const toggle=byId("coach-variant-toggle");toggle.textContent="Explore suggested line";toggle.setAttribute("aria-pressed","false");};
  const renderVariant=()=>{
    if(!variant||!variantView)return;const game=new Chess(variant.positions[variant.ply]);const grid=byId("coach-board");grid.replaceChildren();grid.setAttribute("aria-label","Suggested continuation preview, read only");
    const {ranks,files}=boardOrientation(flipped?"black":"white");for(const rank of ranks)for(const file of files){const square=(file+rank) as Square,p=game.get(square),cell=document.createElement("div");cell.className="coach-square "+(("abcdefgh".indexOf(file)+Number(rank))%2===0?"light":"dark");if(p){const slot=document.createElement("span");slot.className="flat-piece-slot";slot.innerHTML=renderFlatPiece(p.color==="w"?"white":"black",PIECE_ROLES[p.type]);cell.append(slot);}grid.append(cell);}
    const previewTurn=game.turn();
    if(variant.ply<variant.moves.length){
      try{const m=game.move(variant.moves[variant.ply]);drawCoachArrow(grid,m.from,m.to,flipped,"suggestion");}catch{}
    }
    byId("coach-game-title").textContent="Suggested continuation · preview";
    byId("coach-turn").textContent=(previewTurn==="w"?"White":"Black")+" to move in preview";
    byId("coach-arrow-note").hidden=true;
    byId("coach-variant-status").textContent=(variant.ply?variant.moves.slice(0,variant.ply).join(" "):"Starting position")+" · "+variant.ply+" / "+variant.moves.length+(variant.ply===variant.moves.length?(variant.checkmate?" · Checkmate, "+variant.winner+" wins this hypothetical line":variant.draw?" · Draw in this line":" · Search-limited continuation"):"");
    byId<HTMLButtonElement>("coach-variant-prev").disabled=variant.ply===0;byId<HTMLButtonElement>("coach-variant-next").disabled=variant.ply===variant.moves.length;byId<HTMLButtonElement>("coach-variant-extend").disabled=variant.checkmate||variant.draw||variant.moves.length>=40||variantWorker!==null;
  };
  const showLesson=(lesson:Lesson,practice:boolean,playedPly:number)=>{
    hideLesson();try{const prior=new Chess(lesson.fen).move(lesson.played);lessonMark={from:prior.from,to:prior.to};}catch{}
    const line=legalVariation(lesson.fen,lesson.pv);variant={fen:lesson.fen,...line,ply:0};
    byId("coach-lesson").hidden=false;byId("coach-lesson-title").textContent=(lesson.kind==="blunder"?"Blunder":lesson.kind==="missed-mate"?"Missed mating opportunity":"Important mistake")+" · "+moveNotationLabel(fens[0],playedPly-1,lesson.played);
    byId("coach-lesson-text").textContent=lesson.message;byId("coach-lesson-variant").hidden=!line.moves.length;
    byId("coach-lesson-retry").hidden=!practice;byId("coach-lesson-continue").textContent=practice?"Continue game":"Continue original replay";renderVariant();renderBoard();coachNote(lesson.message);
  };
  const stopGuide=(clear=false)=>{guideEpoch++;guidePlaying=false;if(guideTimer!==null)window.clearTimeout(guideTimer);guideTimer=null;guideWorker?.dispose();guideWorker=null;if(clear){importedReplay=false;guideConfirmed=false;guideCache.clear();byId("coach-guided").hidden=true;hideLesson();}else if(importedReplay){byId("coach-guide-toggle").textContent="Resume replay";}};
  const updateGuide=()=>{byId("coach-guided").hidden=!importedReplay;byId("coach-guided-side").hidden=guideConfirmed;byId("coach-guide-toggle").hidden=!guideConfirmed;byId("coach-guide-restart").hidden=!guideConfirmed;byId("coach-guide-toggle").textContent=guidePlaying?"Pause replay":"Resume replay";};
  const scheduleGuide=()=>{if(!guidePlaying||dead)return;guideTimer=window.setTimeout(()=>{guideTimer=null;void guideStep();},900);};
  const guideStep=async()=>{
    if(dead||!guidePlaying||!importedReplay||!guideConfirmed)return;
    if(!quietCoach()){scheduleGuide();return;}
    if(ply>=moves.length){guidePlaying=false;guideWorker?.dispose();guideWorker=null;updateGuide();const result=importedHeaders.Result;const game=gameAt();const outcome=game.isCheckmate()?(game.turn()==="w"?"Black":"White")+" won by checkmate.":game.isDraw()?"The final position is drawn under the rules.":result==="1/2-1/2"?"The recorded game ended in a draw.":result==="1-0"?"The recorded result is a White win.":result==="0-1"?"The recorded result is a Black win.":"The PGN does not declare a completed result.";byId("coach-guided-status").textContent=outcome;coachNote("That completes the original replay. "+outcome+" We can revisit any turning point.");return;}
    const epoch=guideEpoch,at=ply,worker=guideWorker??(guideWorker=new StockfishEngine());
    const get=async(fen:string)=>{const cached=guideCache.get(fen);if(cached)return cached;const value=await lessonSearch(fen,x=>worker.analyzeLocalPosition(x));if(value&&epoch===guideEpoch)guideCache.set(fen,value);return value;};
    byId("coach-guided-status").textContent="Checking "+moveNotationLabel(fens[0],at,moves[at])+"…";
    const before=await get(fens[at]);if(dead||epoch!==guideEpoch||!guidePlaying)return;
    const after=await get(fens[at+1]);if(dead||epoch!==guideEpoch||!guidePlaying||ply!==at)return;
    const studied=new Chess(fens[at]).turn()===(studentColour==="white"?"w":"b");
    const lesson=compareLesson(before,after,moves[at],studied?110:250);
    goto(at+1);
    if(lesson){guidePlaying=false;updateGuide();byId("coach-guided-status").textContent="Paused at a teaching moment · explore the alternative or continue.";showLesson(lesson,false,at+1);return;}
    if(!before||!after){
      guidePlaying=false;updateGuide();byId("coach-guided-status").textContent="Evaluation unavailable at this move. Resume to continue or review manually.";
      coachNote("I couldn't reliably evaluate this move. The original board is still here; we can continue or inspect it manually.");return;
    }
    const played=new Chess(fens[at]).move(moves[at]);
    if(at===0||at===1||at%6===5||played.captured||played.san.startsWith("O-O")){
      const piece=({p:"pawn",n:"knight",b:"bishop",r:"rook",q:"queen",k:"king"})[played.piece];
      const explanation=played.san.startsWith("O-O")?"Castling moves the king toward safety and brings a rook into play.":played.captured?"The "+piece+" captures on "+played.to+". Look at the resulting material and threats.":played.san.includes("+")?"This move gives check and forces a legal response.":"The "+piece+" moves from "+played.from+" to "+played.to+". Consider how its activity and the opponent’s options change.";
      coachNote(moveNotationLabel(fens[0],at,played.san)+". "+explanation);
    }
    byId("coach-guided-status").textContent="Replaying "+moveNotationLabel(fens[0],at,moves[at]);scheduleGuide();
  };
  const resumeGuide=()=>{if(!importedReplay||!guideConfirmed||guidePlaying||tournamentLab?.busy)return;hideLesson();guidePlaying=true;updateGuide();renderBoard();scheduleGuide();};
  const confirmGuide=(side:"white"|"black")=>{if(!importedReplay)return;stopGuide();studentColour=side;flipped=side==="black";guideConfirmed=true;hideLesson();goto(0);coachNote("We’ll follow "+side+" from the beginning. I’ll pause at important mistakes and show you an alternative continuation.");resumeGuide();};
  const manualReplay=(index:number)=>{if(importedReplay){stopGuide();hideLesson();byId("coach-guided-status").textContent="Manual review · resume the guided replay whenever you like.";}goto(index);};
  byId("coach-guide-white").onclick=()=>confirmGuide("white");byId("coach-guide-black").onclick=()=>confirmGuide("black");
  byId("coach-guide-toggle").onclick=()=>{if(guidePlaying){stopGuide();byId("coach-guided-status").textContent="Replay paused.";}else resumeGuide();};
  byId("coach-guide-restart").onclick=()=>{stopGuide();hideLesson();goto(0);resumeGuide();};
  byId("coach-guide-skip").onclick=()=>{stopGuide();hideLesson();renderBoard();byId("coach-guided-status").textContent="Manual review. Use the replay controls to explore, or resume guided playback.";};
  byId("coach-variant-toggle").onclick=()=>{if(!variant)return;stopVariant();variantView=!variantView;const toggle=byId("coach-variant-toggle");toggle.setAttribute("aria-pressed",String(variantView));toggle.textContent=variantView?"Return to original position":"Explore suggested line";byId("coach-variant-controls").hidden=!variantView;renderBoard();};
  byId("coach-variant-prev").onclick=()=>{if(variant){stopVariant();variant.ply=Math.max(0,variant.ply-1);renderVariant();}};
  byId("coach-variant-next").onclick=()=>{if(variant){stopVariant();variant.ply=Math.min(variant.moves.length,variant.ply+1);renderVariant();}};
  byId("coach-variant-play").onclick=()=>{if(!variant)return;stopVariant();const epoch=variantEpoch;if(variant.ply===variant.moves.length)variant.ply=0;const step=()=>{if(!variant||epoch!==variantEpoch||dead)return;renderVariant();if(variant.ply<variant.moves.length)variantTimer=window.setTimeout(()=>{if(variant){variant.ply++;step();}},650);};step();};
  byId("coach-variant-extend").onclick=async()=>{if(!variant||variantWorker||variant.checkmate||variant.draw)return;stopVariant();const epoch=variantEpoch,worker=variantWorker=new StockfishEngine(),v=variant;byId<HTMLButtonElement>("coach-variant-extend").disabled=true;try{
    const game=new Chess(v.fen);for(const m of v.moves)game.move(m);v.ply=v.moves.length;
    for(let i=0;i<12&&v.moves.length<40&&!game.isGameOver();i++){const result=await lessonSearch(game.fen(),q=>worker.analyzeLocalPosition(q));if(epoch!==variantEpoch||dead||variant!==v)return;if(!result?.best)break;const m=legalMoveFromUci(game.fen(),result.best);if(!m)break;v.moves.push(game.move(m.san).san);v.positions.push(game.fen());v.ply=v.moves.length;v.checkmate=game.isCheckmate();v.draw=game.isDraw();v.winner=v.checkmate?(game.turn()==="w"?"Black":"White"):null;renderVariant();await new Promise(resolve=>window.setTimeout(resolve,350));}
    }finally{if(variantWorker===worker){worker.dispose();variantWorker=null;if(variant===v)renderVariant();}}};
  byId("coach-lesson-continue").onclick=()=>{if(practicePaused){practicePaused=null;hideLesson();renderBoard();void playOpponent();}else resumeGuide();};
  byId("coach-lesson-retry").onclick=()=>{if(!practicePaused||!coachedMatch)return;const lesson=practicePaused;practicePaused=null;hideLesson();moves=moves.slice(0,-1);fens=fens.slice(0,-1);goto(moves.length);const move=gameAt().move(lesson.alternative);best={from:move.from,to:move.to,san:move.san};renderBoard();byId("coach-match-status").textContent="Your turn · try the highlighted alternative or choose another legal move.";};
  let lastCommentary = -Infinity;
  let lastCommentedVersion = -1;
  const commentOnPracticeMove = (move: {san:string; captured?:string; promotion?:string}, game:Chess) => {
    if(!coachedMatch || chatBusy || liveVoice?.turnInProgress || readAloudTurn ||
      window.speechSynthesis?.speaking || !byId<HTMLInputElement>("coach-practice-commentary").checked) return;
    const finished=game.isGameOver();
    if(lastCommentedVersion===version || (!finished && performance.now()-lastCommentary<12000))return;
    const message=game.isCheckmate()?move.san+" is checkmate. We can review the game when you're ready."
      :finished?"The game is drawn. We can review how the position developed."
      :move.promotion?move.san+" promotes a pawn. Reassess the threats with the new piece in play."
      :game.isCheck()?move.san+" gives check. First look for legal king moves, captures and blocks."
      :move.captured?move.san+" changes the material. Check whether the capturing piece can be recaptured."
      :null;
    if(!message)return;
    lastCommentary=performance.now();
    lastCommentedVersion=version;
    reply(message);
  };
  const stopPracticeSearch=()=>{practiceEpoch++;practiceWorker?.dispose();practiceWorker=null;practiceChecking=false;practiceHintRunning=false;practicePaused=null;};
  const checkPracticeMove=async(before:string,after:string,san:string)=>{
    if(practiceHintRunning)stopPracticeSearch();
    if(!byId<HTMLInputElement>("coach-practice-commentary").checked){void playOpponent();return;}
    const epoch=++practiceEpoch,generation=matchGeneration,worker=practiceWorker??(practiceWorker=new StockfishEngine());
    practiceChecking=true;byId("coach-match-status").textContent="Cedar is checking your move…";renderBoard();
    try{
      const a=await lessonSearch(before,q=>worker.analyzeLocalPosition(q));
      if(dead||generation!==matchGeneration||epoch!==practiceEpoch)return;
      const b=await lessonSearch(after,q=>worker.analyzeLocalPosition(q));
      if(dead||generation!==matchGeneration||epoch!==practiceEpoch||gameAt().fen()!==after)return;
      const lesson=compareLesson(a,b,san,(automaticLevel?estimatedLevel:level)==="advanced"?180:130);
      if(!opponentStudy&&learner.preferences.learn&&a&&b&&!evaluatedPositions.has(before)){evaluatedPositions.add(before);observeQuality(learner.stats,before,Boolean(compareLesson(a,b,san,180)));saveLearner(playerId,learner.preferences,learner.stats);}
      if(lesson&&byId<HTMLInputElement>("coach-practice-commentary").checked){
        practicePaused=lesson;byId("coach-match-status").textContent="Coaching pause · try again or continue with your original move.";showLesson(lesson,true,ply);
      }
    }finally{
      if(epoch===practiceEpoch&&practiceWorker===worker){practiceChecking=false;if(!dead&&generation===matchGeneration){renderBoard();if(!practicePaused)void playOpponent();}}
    }
  };
  const checkPracticeThreat=async()=>{
    if(dead||!coachedMatch||practiceChecking||practicePaused||practiceHintRunning||!byId<HTMLInputElement>("coach-practice-commentary").checked||performance.now()-lastHintAt<8000)return;
    if(gameAt().isGameOver()||gameAt().turn()!==(matchSide==="white"?"w":"b"))return;
    const v=version,generation=matchGeneration,fen=gameAt().fen();
    const epoch=++practiceEpoch,worker=practiceWorker??(practiceWorker=new StockfishEngine());practiceHintRunning=true;
    try{
      const position=await lessonSearch(fen,q=>worker.analyzeLocalPosition(q),2);
      if(dead||generation!==matchGeneration||epoch!==practiceEpoch||version!==v||!byId<HTMLInputElement>("coach-practice-commentary").checked)return;
      const hint=proactiveHint(position);if(!hint)return;
      const m=legalMoveFromUci(fen,hint.uci);if(!m)return;lastHintAt=performance.now();best={from:m.from,to:m.to,san:m.san};renderBoard();coachNote(hint.text);
    }finally{if(epoch===practiceEpoch)practiceHintRunning=false;}
  };
  const renderBoard = () => {
    const game = gameAt();
    const {ranks,files}=boardOrientation(flipped?"black":"white");
    const candidates=selected?game.moves({square:selected,verbose:true}):[];
    const legal=candidates.map(m=>m.to);
    const captures=new Set(candidates.filter(m=>m.captured).map(m=>m.to));
    let last:{from:Square;to:Square}|null=null;
    if(ply>0){
      try { const previous=new Chess(fens[ply-1]);last=previous.move(moves[ply-1]); } catch { /* Invalid imported history has no highlight. */ }
    }
    const checked=game.isCheck()?game.board().flat().find(p=>p?.type==="k"&&p.color===game.turn())?.square:null;
    const canPlay=!importedReplay&&(!coachedMatch||(!opponentBusy&&!practiceChecking&&!practicePaused&&moves.length<400&&!game.isGameOver()&&game.turn()===(matchSide==="white"?"w":"b")));
    const grid = byId("coach-board");
    grid.setAttribute("aria-label","Interactive chessboard");
    grid.replaceChildren();
    for (const rank of ranks) for (const file of files) {
      const square = (file + rank) as Square;
      const piece = game.get(square);
      const light = ("abcdefgh".indexOf(file) + Number(rank)) % 2 === 0;
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "coach-square " + (light ? "light" : "dark")
        + (selected === square ? " selected" : "")
        + (legal.includes(square) ? " target" : "")
        + (captures.has(square) ? " capture-target" : "")
        + (last && (last.from===square||last.to===square) ? " last-move" : "")
        + (checked===square ? " in-check" : "")
        + (best?.from === square ? " best-from" : "")
        + (best?.to === square ? " best-to" : "")
        + (lessonMark&&(lessonMark.from===square||lessonMark.to===square)?" coach-mistake-square":"");
      cell.dataset.square=square;
      cell.setAttribute("aria-label",square+(piece?", "+(piece.color==="w"?"white":"black")+" "+PIECE_ROLES[piece.type]:", empty"));
      if(file===files[0]||rank===ranks[7]){
        const label=(text:string,axis:string)=>{
          const node=document.createElement("span");
          node.className="coach-coordinate coach-"+axis;
          node.textContent=text;node.setAttribute("aria-hidden","true");cell.append(node);
        };
        if(file===files[0])label(rank,"rank");
        if(rank===ranks[7])label(file,"file");
      }
      if (piece) {
        const slot = document.createElement("span");
        slot.className = "flat-piece-slot";
        slot.innerHTML = renderFlatPiece(piece.color === "w" ? "white" : "black", PIECE_ROLES[piece.type]);
        cell.append(slot);
      }
      cell.setAttribute("aria-disabled",String(!canPlay));
      cell.addEventListener("click", () => {
        if(!canPlay)return;
        const now = gameAt(), p = now.get(square);
        if (selected) {
          try {
            const candidates = now.moves({ square: selected, verbose: true }).filter(m => m.to === square);
            if (candidates.length) {
              const beforeMove=now.fen();
              const m = now.move({ from: selected, to: square, promotion: candidates.some(c => c.promotion) ? byId<HTMLSelectElement>("coach-promotion").value : undefined });
              if(coachedMatch&&!opponentStudy&&learner.preferences.learn&&!observedPositions.has(beforeMove)){observedPositions.add(beforeMove);observeMove(learner.stats,beforeMove,m.san);saveLearner(playerId,learner.preferences,learner.stats);}
              moves = moves.slice(0, ply); fens = fens.slice(0, ply + 1);
              moves.push(m.san); fens.push(now.fen());
              if(!coachedMatch)title = "Exploration board";
              goto(ply + 1);
              if(coachedMatch){if(now.isGameOver())commentOnPracticeMove(m,now);else void checkPracticeMove(beforeMove,now.fen(),m.san);}else if(importedHeaders.Result){importedHeaders={};reviewCache=null;byId("coach-review-results").hidden=true;}
              return;
            }
          } catch { /* Keep board unchanged for illegal moves. */ }
        }
        selected = p?.color === now.turn() ? square : null;
        renderBoard();
      });
      grid.append(cell);
    }
    const arrow=lessonMark?{...lessonMark,kind:"mistake" as const,label:"Mistake in the original game"}:best?{...best,kind:"suggestion" as const,label:"Cedar suggests "+best.san}:importedReplay&&last?{...last,kind:"replay" as const,label:"Original move "+moves[ply-1]}:null;
    const note=byId("coach-arrow-note");note.hidden=!arrow;
    if(arrow){drawCoachArrow(grid,arrow.from,arrow.to,flipped,arrow.kind);note.textContent=arrow.label+" · "+arrow.from+" → "+arrow.to;note.dataset.kind=arrow.kind;}
    byId("coach-game-title").textContent = title;
    byId("coach-turn").textContent = game.isGameOver() ? (game.isCheckmate()?"Checkmate · "+(game.turn()==="w"?"Black":"White")+" wins":"Game drawn") : (game.turn() === "w" ? "White" : "Black") + " to move";
    if(importedReplay&&ply===moves.length&&!game.isGameOver()&&importedHeaders.Result&&importedHeaders.Result!=="*")byId("coach-turn").textContent=importedHeaders.Result==="1/2-1/2"?"Recorded result · Draw":importedHeaders.Result==="1-0"?"Recorded result · White wins":"Recorded result · Black wins";
    if(coachedMatch&&game.isGameOver())byId("coach-match-status").textContent="Practice finished · saved in conversation history. Choose Explore to review.";
    if(coachedMatch&&moves.length>=400)byId("coach-match-status").textContent="Practice history limit reached. Choose Explore to review.";

    byId("coach-ply").textContent = String(ply) + " / " + String(moves.length) + " plies";
    const history = byId("coach-moves");
    history.replaceChildren();
    if (!moves.length) history.textContent = "Make a move or import a completed game.";
    moves.forEach((m, index) => {
      const b = document.createElement("button");
      b.type="button";
      b.textContent = moveNotationLabel(fens[0],index,m);
      b.setAttribute("aria-current",index+1===ply?"step":"false");
      b.className = index + 1 === ply ? "active" : "";
      b.disabled=coachedMatch;
      b.addEventListener("click", () => manualReplay(index + 1));
      history.append(b);
    });
    for (const id of ["coach-first","coach-prev"]) byId<HTMLButtonElement>(id).disabled = coachedMatch || ply === 0;
    for (const id of ["coach-next","coach-last"]) byId<HTMLButtonElement>(id).disabled = coachedMatch || ply === moves.length;
    if(variantView&&variant)renderVariant();
  };
  const disposeDrag=bindPieceDrag(byId("coach-board"),raw=>{
    const from=raw as Square,game=gameAt(),piece=game.get(from);
    if(dead||root.querySelector("#coach-tour-dialog[open]")||variantView||importedReplay||!piece||piece.color!==game.turn()||game.isGameOver()||(coachedMatch&&(opponentBusy||practiceChecking||practicePaused||moves.length>=400||game.turn()!==(matchSide==="white"?"w":"b"))))return null;
    const dragVersion=version,fen=game.fen(),targets=game.moves({square:from,verbose:true}).map(m=>m.to);
    return {targets,drop:rawTo=>{
      const to=rawTo as Square;
      if(dead||variantView||importedReplay||version!==dragVersion||gameAt().fen()!==fen||(coachedMatch&&(opponentBusy||practiceChecking||practicePaused)))return;
      if(!gameAt().moves({square:from,verbose:true}).some(m=>m.to===to))return;
      const cell=byId("coach-board").querySelector<HTMLButtonElement>('button[data-square="'+to+'"]');
      if(!cell||cell.getAttribute("aria-disabled")==="true")return;
      selected=from;cell.click();
    }};
  });
  const endPractice=()=>{
    stopGuide(true);stopPracticeSearch();lastHintAt=-Infinity;ownReviewSide=null;opponentStudy=false;opponentStyle=null;tournamentLab?.cancel();
    matchGeneration++;coachedMatch=false;opponentBusy=false;
    opponentEngine?.dispose();opponentEngine=null;
    byId("coach-retry-opponent").hidden=true;
    byId("coach-match-status").textContent="Position study · start a new coached game at any time.";
  };
  const playOpponent=async()=>{
    if(dead||!coachedMatch||opponentBusy||practiceChecking||practicePaused||moves.length>=400)return;
    const game=gameAt();
    if(game.isGameOver()||game.turn()===(matchSide==="white"?"w":"b"))return;
    const generation=matchGeneration,fen=game.fen();
    const instance=opponentEngine??(opponentEngine=new StockfishEngine());
    const config=DIFFICULTY_CONFIG[difficulty];
    opponentBusy=true;
    byId("coach-retry-opponent").hidden=true;
    byId("coach-match-status").textContent="Cedar opponent is calculating…";
    renderBoard();
    try{
      const result=await instance.analyzeLocalPosition({fen,depth:config.depth,multiPv:opponentStyle?5:config.multiPv,
        moveTimeMs:config.moveTimeMs,timeoutMs:Math.max(1800,config.searchTimeoutMs)});
      if(dead||generation!==matchGeneration||!coachedMatch||gameAt().fen()!==fen)return;
      const move=(opponentStyle&&chooseStyleMove(fen,opponentStyle,result))||practiceMove(fen,result,difficulty);
      if(!move)throw Error("No legal engine move");
      game.move({from:move.from,to:move.to,promotion:move.promotion});
      moves.push(move.san);fens.push(game.fen());
      goto(moves.length);
      if(game.isGameOver())commentOnPracticeMove(move,game);
      if(!game.isGameOver()){
        byId("coach-match-status").textContent="Your turn · ask Cedar for a hint or play a move.";
        // A separate coach search runs after the opponent move.
      }
    }catch{
      if(!dead&&generation===matchGeneration){
        byId("coach-match-status").textContent="Opponent engine unavailable. Retry or switch to position study.";
        byId("coach-retry-opponent").hidden=false;
        opponentEngine?.dispose();opponentEngine=null;
      }
    }finally{
      if(!dead&&generation===matchGeneration){opponentBusy=false;renderBoard();void checkPracticeThreat();}
    }
  };
  const startPractice=(simulation?:OpponentStyle)=>{
    observedPositions.clear();evaluatedPositions.clear();resetConversation();opponentStyle=simulation||null;opponentStudy=Boolean(simulation);
    coachedMatch=true;matchSide=byId<HTMLSelectElement>("coach-match-side").value==="black"?"black":"white";
    const chosen=byId<HTMLSelectElement>("coach-match-difficulty").value as BotDifficulty;
    difficulty=BOT_DIFFICULTIES.includes(chosen)?chosen:"Normal";
    studentColour=matchSide;flipped=matchSide==="black";
    title=opponentStyle?"Opponent-style simulation · "+opponentStyle.sample+" completed games":"Assisted practice · "+difficulty+" · "+matchSide;
    messages.splice(0,messages.length,{role:"coach",text:"Ready to play? I’ll play the opposing pieces. Ask me about the board at any time."});
    byId("coach-match-status").textContent="Untimed practice · your coach and opponent are separate.";
    goto(0);renderChat();void playOpponent();
  };
  byId("coach-start-match").addEventListener("click",()=>startPractice());
  byId("coach-explore").addEventListener("click",()=>{
    endPractice();title="Exploration board";goto(ply);
  });
  byId("coach-retry-opponent").addEventListener("click",()=>void playOpponent());

  const loadPgn = (pgn: string, colour: "white" | "black" | "unknown" = "unknown", own=false, scouting=false) => {
    if (dead) return false;
    if (pgn.length > 200000) { notify("PGN exceeds the 200 KB study limit."); return false; }
    try {
      const imported = new Chess();
      imported.loadPgn(pgn);
      const headers = imported.getHeaders();
      const replay = headers.FEN ? new Chess(headers.FEN) : new Chess();
      const nextFens = [replay.fen()];
      const nextMoves: string[] = [];
      for (const move of imported.history({ verbose: true })) {
        const played = replay.move({ from: move.from, to: move.to, promotion: move.promotion });
        nextMoves.push(played.san);
        nextFens.push(replay.fen());
      }
      if (!nextMoves.length||nextMoves.length>400) throw Error("Game must contain 1–400 legal plies");
      persistSaved();endPractice();stopReadAloud();conversationGeneration++;activeQuestion?.abort();batchAbort?.abort();savedChatId=null;
      messages.splice(0,messages.length,{role:"coach",text:"Let's review this completed game."});
      moves = nextMoves; fens = nextFens;
      studentColour = colour;ownReviewSide=own&&colour!=="unknown"?colour:null;opponentStudy=scouting;importedHeaders=reviewHeaders(headers);reviewCache=null;byId("coach-review-results").hidden=true;
      title = [headers.White, headers.Black].filter(Boolean).join(" vs ") || "Imported game";
      importedReplay=true;guideConfirmed=false;flipped=false;guideCache.clear();updateGuide();goto(0);
      byId("coach-guided-status").textContent="Choose the player you want Cedar to coach. The game will replay from the beginning.";
      byId("coach-guide-white").textContent="Study White"+(importedHeaders.White?" · "+importedHeaders.White:"");byId("coach-guide-black").textContent="Study Black"+(importedHeaders.Black?" · "+importedHeaders.Black:"");
      notify("Loaded " + moves.length + " plies. " + title);
      const recorded=importedHeaders.Result==="1/2-1/2"?" The recorded result is a draw.":importedHeaders.Result==="1-0"?" White won the recorded game.":importedHeaders.Result==="0-1"?" Black won the recorded game.":"";
      reply("Game loaded."+recorded+" Which player should I coach? "+(colour!=="unknown"?"I found "+colour+" as your side; confirm it or choose the other player.":"Choose White or Black.")+" We’ll replay from the beginning together.");
      return true;
    } catch { notify("Could not parse PGN. Check its format and try again.");return false; }
  };
  type LibraryExample={type?:string;title?:string;pgn?:string;fen?:string;source?:string;license?:string;token?:string};
  const openLibraryPuzzle=(item:HTMLElement,fen:string,token:string)=>{
    const previous=item.querySelector("form");
    if(previous){previous.querySelector("input")?.focus();return;}
    const form=document.createElement("form"),label=document.createElement("label");
    const board=document.createElement("pre"),status=document.createElement("p");
    const input=document.createElement("input"),submit=document.createElement("button");
    board.setAttribute("aria-label","Puzzle position");
    status.setAttribute("role","status");
    input.required=true;input.maxLength=12;input.autocomplete="off";
    label.append("Play a move using chess notation ",input);submit.textContent="Try move";
    form.append(board,label,submit,status);item.append(form);input.focus();
    const render=(value:string)=>{
      const game=new Chess(value);
      board.textContent=game.ascii();
      status.textContent=game.turn()==="w"?"White to move.":"Black to move.";
    };
    render(fen);
    form.onsubmit=async(event)=>{
      event.preventDefault();submit.disabled=true;
      try{
        const response=await fetch("/api/coach",{method:"POST",headers:await getApiAuthHeaders(),
          body:JSON.stringify({action:"library-puzzle-move",token,move:input.value}),signal:AbortSignal.timeout(8000)});
        if(!response.ok)throw Error("Puzzle move unavailable");
        const next=await response.json();
        if(!form.isConnected)return;
        if(!next.correct){status.textContent="Try another move.";input.select();return;}
        render(next.fen);input.value="";
        if(next.done){status.textContent="Puzzle solved.";input.disabled=true;return;}
        token=next.token;status.textContent="Correct. Find the next move.";
      }catch{status.textContent="Puzzle check unavailable. Try again or reopen the puzzle.";}
      finally{submit.disabled=input.disabled;}
    };
  };
  const showTeachingExamples = (examples:LibraryExample[]) => {
    const message=messages[messages.length-1];
    if(!examples.length||message?.role!=="coach")return;
    const results=document.createElement("section");results.className="coach-teaching-examples";results.setAttribute("aria-label","Examples from Cedar");
    const heading=document.createElement("strong");heading.textContent="Let’s study this together";results.append(heading);
    for(const example of examples.slice(0,2)){
      const item=document.createElement("article"),title=document.createElement("strong");
      title.textContent=example.title||"Chess example";
      item.append(title);
      const button=(label:string,action:()=>void)=>{
        const control=document.createElement("button");
        control.type="button";control.textContent=label;control.onclick=action;item.append(control);
      };
      const pgn=example.pgn;
      if(example.type==="game"&&typeof pgn==="string"){
        button("Guided replay",()=>loadPgn(pgn));
        button("Manual study",()=>{if(loadPgn(pgn)&&importedReplay)manualReplay(0);});
      }
      if(example.type==="puzzle"&&typeof example.fen==="string"){
        const fen=example.fen;
        const token=example.token;
        if(token)button("Practice puzzle",()=>openLibraryPuzzle(item,fen,token));
        button("Study position",()=>{byId<HTMLInputElement>("coach-fen").value=fen;byId("coach-import-fen").click();});
        if(typeof example.source==="string"&&/^https:\/\/lichess\.org\/training\/[A-Za-z0-9]+$/.test(example.source)){
          const link=document.createElement("a");
          link.href=example.source;link.target="_blank";link.rel="noopener noreferrer";link.textContent="Solve on Lichess";
          item.append(link);
        }
      }
      if(example.license){
        const credit=document.createElement("small");
        const broadcast=typeof example.source==="string"&&example.source.startsWith("https://database.lichess.org/broadcast/lichess_db_broadcast_");
        credit.textContent=broadcast?"Lichess broadcast · Mainline PGN · "+example.license:example.license;
        if(broadcast){
          const source=document.createElement("a");
          source.href="https://database.lichess.org/#broadcasts";source.target="_blank";source.rel="noopener noreferrer";source.textContent="Source and license";
          credit.append(" · ",source);
        }
        item.append(credit);
      }
      results.append(item);
    }
    if(results.children.length>1){exampleCards.set(message,results);renderChat();}
  };
  // A game opened from the Cedar Account Hub is passed once through session
  // storage, then parsed through the same legal chess.js PGN loader as uploads.
  // No arbitrary URL, script or game markup is accepted.
  try {
    const postKey="cedar:postmatch-review:"+playerId;
    const post=sessionStorage.getItem(postKey);sessionStorage.removeItem(postKey);
    if(post){const item=JSON.parse(post);if(typeof item.pgn==="string"&&(item.side==="white"||item.side==="black"))postMatchReview=loadPgn(item.pgn,item.side,true);}
    const queued = sessionStorage.getItem("cedar:pending-study-pgn");
    sessionStorage.removeItem("cedar:pending-study-pgn");
    const colour=sessionStorage.getItem("cedar:pending-study-colour");
    sessionStorage.removeItem("cedar:pending-study-colour");
    if(!postMatchReview&&queued && queued.length<=100000)loadPgn(queued,colour==="white"||colour==="black"?colour:"unknown");
    else if(!postMatchReview) {
      const key="cedar:pending-study-fen:"+playerId;
      const fen=sessionStorage.getItem(key);sessionStorage.removeItem(key);
      if(fen&&fen.length<=130){const chess=new Chess(fen);fens=[chess.fen()];moves=[];title="Training position";goto(0);}
    }
  } catch { /* Continue with the normal study board when session storage is blocked. */ }

  const analyze = async (signal?:AbortSignal) => {
    if (busy) {reply("I’m checking another position. I can review this position after that search.");return;}
    const game = gameAt();
    if (game.isGameOver()) { reply("This game has finished. Rewind to a position you'd like to analyze."); return; }
    busy = true;
    const v = version, fen = game.fen();
    byId<HTMLButtonElement>("coach-analyze").disabled = true;
    byId("coach-engine-status").textContent = "♟ Looking at the position…";
    try {
      const result = await engine.analyzePosition({ fen, depth: 14, multiPv: 3, moveTimeMs: 1100, timeoutMs: 4200 });
      if (dead || signal?.aborted || v !== version) return;
      const uci = result.bestMove;
      const proof = new Chess(fen);
      const legalMove = proof.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      if (!legalMove) throw Error("Illegal result");
      best = { from: uci.slice(0, 2) as Square, to: uci.slice(2, 4) as Square, san: legalMove.san };
      byId("coach-engine-status").textContent = "♟ Suggested move • " + legalMove.san;
      renderBoard();
      const candidate=result.candidates.find(x=>x.move===uci);
      const next=new Chess(fen);next.move(legalMove.san);
      const counter=candidate?.pv[1]&&legalMoveFromUci(next.fen(),candidate.pv[1]);
      reply("Try "+legalMove.san+". "+(legalMove.captured?"It captures on "+legalMove.to+". ":next.isCheck()?"It gives check. ":"Look at what the piece on "+legalMove.to+" controls. ")+(counter?"One possible reply is "+counter.san+". ":"")+"Can you see what that changes? I’ve drawn an arrow on the board.",undefined,{fen,uci});
    } catch {
      if (!dead && !signal?.aborted && v === version) reply("The engine is unavailable right now. Try again or continue studying the moves locally.");
    } finally {
      busy = false;
      if (!dead) byId<HTMLButtonElement>("coach-analyze").disabled = false;
    }
  };
  const offlineExplanation = (q: string): string => {
    const lower = q.toLowerCase();
    if (/fork/.test(lower)) return "A fork attacks two or more targets with one piece. Knights are especially good at this. Look for checking jumps first.";
    if (/pin/.test(lower)) return "A pin occurs when moving a piece exposes something more valuable behind it. Look for pieces aligned on a file, rank, or diagonal.";
    if (/opening|center|develop/.test(lower)) return "In the opening, control the center, develop your minor pieces, and keep your king safe. Your plan should fit the current position.";
    if (/castle/.test(lower)) return "Castling protects your king and helps connect the rooks. You cannot castle out of, through, or into check.";
    if (/stalemate/.test(lower)) return "Stalemate means a player has no legal move but their king is not in check, so the result is a draw.";
    return "The online coach couldn’t complete this reply. I can still help with the board: ask for a hint, a position review or a chess concept.";
  };
  const turnStatus=()=>byId("coach-turn-status");
  const showReview=(review:GameReview)=>{
    const pane=byId("coach-review-results");pane.replaceChildren();pane.hidden=false;
    const summary=document.createElement("p");summary.textContent=reviewSummary(review,importedHeaders.Result);pane.append(summary);
    const stats=document.createElement("div");stats.className="coach-review-stats";
    for(const side of ["white","black"] as const){const rows=review.evaluations.filter(e=>e.side===side),p=document.createElement("p");p.textContent=side+": "+rows.length+" evaluated moves · "+rows.filter(e=>e.mistake).length+" important mistakes · "+rows.filter(e=>e.blunder).length+" major drops";stats.append(p);}pane.append(stats);
    const valid=review.evaluations.filter(e=>e.whiteScore!==null);
    if(valid.length>1){
      const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("viewBox","0 0 320 104");svg.setAttribute("role","img");svg.setAttribute("aria-label","White position evaluation over reviewed plies, clipped at five pawns. Mate or missing scores are omitted.");
      const axis=document.createElementNS(svg.namespaceURI!,"line");axis.setAttribute("x1","0");axis.setAttribute("x2","320");axis.setAttribute("y1","52");axis.setAttribute("y2","52");axis.setAttribute("stroke","#8da4a1");svg.append(axis);
      let previous:typeof valid[number]|null=null;for(const e of valid){if(previous&&e.ply===previous.ply+1){const line=document.createElementNS(svg.namespaceURI!,"line");line.setAttribute("x1",String(320*(previous.ply-1)/Math.max(1,review.total-1)));line.setAttribute("x2",String(320*(e.ply-1)/Math.max(1,review.total-1)));line.setAttribute("y1",String(52-Math.max(-500,Math.min(500,previous.whiteScore!))/10));line.setAttribute("y2",String(52-Math.max(-500,Math.min(500,e.whiteScore!))/10));line.setAttribute("stroke","#176da5");line.setAttribute("stroke-width","2");svg.append(line);}previous=e;}pane.append(svg);
      const caption=document.createElement("small");caption.textContent="White evaluation · positive above line · missing or mate scores omitted";pane.append(caption);
    }
    if(review.complete&&!opponentStudy&&importedHeaders.Result&&importedHeaders.Result!=="*"&&learner.preferences.learn){
      const own=document.createElement("button");own.type="button";own.textContent=ownReviewSide?"Add my completed game to Chess DNA":"This is my completed game · confirm my side";
      own.onclick=async()=>{
        const side=ownReviewSide||((studentColour==="white"||studentColour==="black")?studentColour:null);
        if(!side){turnStatus().textContent="Select Study White or Study Black for your actual side, then run Review full game again.";return;}
        if(!window.confirm("Confirm you personally played "+side+" in this game. Do not add an opponent’s game to your Chess DNA."))return;
        own.disabled=true;const gen=conversationGeneration,oldPrefs=learner.preferences,oldStats=learner.stats;
        const key=JSON.stringify([fens[0],moves]);
        const result=await rememberPersonalReview(playerId,oldPrefs,oldStats,fens[0],moves.slice(),side,review,()=>!dead&&!opponentStudy&&gen===conversationGeneration&&learner.preferences===oldPrefs&&learner.stats===oldStats&&learner.preferences.learn&&JSON.stringify([fens[0],moves])===key);
        if(!dead&&gen===conversationGeneration)turnStatus().textContent=result==="saved"?"Personal game added to Chess DNA.":result==="duplicate"?"Already recorded in Chess DNA.":"Could not save this review to DNA.";
        own.disabled=false;
      };pane.append(own);
    }
    for(const point of review.points){const button=document.createElement("button");button.type="button";button.textContent=point.side+" · "+point.label+" → "+point.alternative;
      button.onclick=()=>{if(coachedMatch)return;manualReplay(point.ply-1);const legal=gameAt().move(point.alternative);best={from:legal.from,to:legal.to,san:legal.san};renderBoard();};pane.append(button);}
  };
  const getReview=async(signal:AbortSignal)=>{
    if(coachedMatch||!moves.length||tournamentLab?.busy) return null;
    const key=JSON.stringify([fens[0],moves]);
    if(reviewCache?.key===key){showReview(reviewCache.value);return reviewCache.value;}
    const generation=conversationGeneration;
    const result=await reviewGame(fens[0],moves.slice(),signal,(n,total)=>{if(!dead&&!signal.aborted&&generation===conversationGeneration)turnStatus().textContent="Reviewing game: "+n+" / "+total+" moves…";});
    if(signal.aborted||dead||generation!==conversationGeneration||JSON.stringify([fens[0],moves])!==key)return null;
    if(result.complete)reviewCache={key,value:result};showReview(result);return result;
  };
  const ask = async (question: string, signal?:AbortSignal) => {
    const requestedAt = performance.now();
    const q = question.trim().slice(0, 500);
    if (!q || dead || signal?.aborted) return;
    if(!signal&&liveVoice?.active)liveVoice.interrupt();
    if(chatBusy){byId<HTMLInputElement>("coach-question").value=q;turnStatus().textContent="Cedar is finishing your previous question. Your next question is kept in the input.";return;}
    if (!liveVoice?.active) stopReadAloud();
    const side=/^(?:(?:i(?:[’\x27]m| am)|i (?:played|play|was)|study)\s+(?:as\s+)?)?(white|black)[.! ]*$/i.exec(q);
    if(side&&!coachedMatch)studentColour=side[1].toLowerCase() as "white"|"black";
    const generation=conversationGeneration;
    const context = messages.slice(-8).map(item => ({ role: item.role, text: item.text.slice(0, 400) }));
    const submitted: Message = { role: "student", text: q };
    messages.push(submitted);
    renderChat();
    byId<HTMLInputElement>("coach-question").value = "";
    if(side&&!coachedMatch&&importedReplay){confirmGuide(studentColour as "white"|"black");return;}
    if(guidePlaying){stopGuide();byId("coach-guided-status").textContent="Replay paused for your question. Resume whenever you’re ready.";}
    if(side&&!coachedMatch){reply("Got it. We’ll look at the game from "+studentColour+"’s perspective."+(importedHeaders.Result==="1/2-1/2"?" The game is recorded as a draw.":"")+" Which moment would you like to understand?");return;}
    const intent=questionIntent(q,Boolean(importedHeaders.Result&&importedHeaders.Result!=="*"));
    // Identity questions do not require a paid provider call or theory retrieval.
    if (/^(?:(?:hi|hello|hey)[,!. ]+)?(?:what(?: is|'s) your name|who are you|what are you called|tell me your name|introduce yourself|are you cedar(?: ai)?)[?.! ]*$/i.test(q)) {
      reply("I'm Cedar AI, your personal AI chess coach. I can help you understand positions, review games, and improve your chess skills. What would you like to work on?");
      return;
    }
    if (/^(?:what (?:is|'s) the )?(?:best move|strongest move|analyze position|analyse position)[?.! ]*$/i.test(q)) {
      await analyze(signal);
      return;
    }
    const queryFen = gameAt().fen();
    const queryVersion = version;
    chatBusy = true;coachState("thinking");
    // Warm the selected voice while the answer is being prepared, not after it arrives.
    if(voiceReady){voiceEngaged=true;startVoicePreparation();}
    byId<HTMLButtonElement>("coach-send").disabled = true;
    const abort=new AbortController();activeQuestion=abort;
    const cancel=()=>abort.abort();signal?.addEventListener("abort",cancel,{once:true});
    if(signal?.aborted)abort.abort();
    const current=()=>!dead&&!abort.signal.aborted&&generation===conversationGeneration;
    let timer:number|undefined,review:GameReview|null=null;
    let incremental=false;const streamed:{message:Message|null;complete:boolean}={message:null,complete:false};
    const fallback=async()=>{
      if(!current())return;
      if(review){reply(reviewSummary(review,importedHeaders.Result),requestedAt);return;}
      if(intent==="position"){
        if(queryVersion!==version){turnStatus().textContent="The board changed. I’ll use the current position.";}
        await analyze(abort.signal);return;
      }
      reply(offlineExplanation(q),requestedAt);
    };
    try {
      turnStatus().textContent=intent==="game"?"Reviewing your game…":intent==="position"?"Looking at the board…":"Thinking…";
      if(intent==="game"&&!coachedMatch&&moves.length){
        if(batchAbort){reply("I’m already reviewing this game. The turning points will appear above the board.");return;}
        batchAbort=abort;byId("coach-batch-cancel").hidden=false;
        review=await getReview(abort.signal);
        if(batchAbort===abort){batchAbort=null;byId("coach-batch-cancel").hidden=true;}
        if(!current())return;
      }
      timer=window.setTimeout(()=>abort.abort(),26000);
      const headers=await getApiAuthHeaders();
      if(!current())return;
      if(!headers.Authorization){turnStatus().textContent="Session unavailable · local coaching";await fallback();return;}
      const response=await fetch("/api/coach",{
        method:"POST",headers,signal:abort.signal,
        body:JSON.stringify({
          question:q,fen:queryFen,focus,learnerProfile:learnerSummary(learner.preferences,learner.stats),
          historyStartFen:fens[Math.max(0,ply-24)],
          level:automaticLevel?estimatedLevel:level,style:automaticStyle?(estimatedLevel==="advanced"?"professional":"friendly"):style,
          assistedPractice:coachedMatch,autoCoaching:automaticLevel||automaticStyle,
          expressiveVoice:Boolean(wantsExpressive()&&(liveVoice?.active||voiceEngaged)&&voiceReady&&expressiveReady),
          voiceConversation:true,streamReply:true,
          studentColour,modelKey:routeModel(),reasoningEffort:reasoningFor(q),requestKey:crypto.randomUUID(),
          recentMoves:moves.slice(Math.max(0,ply-24),ply),bestMove:best?best.from+best.to:null,dialogue:context,
          gameContext:{initialFen:fens[0],moves:moves.slice(0,400),ply,headers:importedHeaders},
          reviewPlies:review?.points.slice(0,2).map(p=>p.ply)||[]
        })
      });
      if(!current())return;
      if(response.ok){
        type CoachAnswer={answer?:string;engineVerified?:boolean;provider?:string;examples?:LibraryExample[];boardAction?:{fen:string;uci:string}};
        let result:CoachAnswer;
        if(response.headers.get("content-type")?.includes("application/x-ndjson")&&response.body){
          incremental=true;
          const reader=response.body.getReader(),decoder=new TextDecoder();
          const playback=new AbortController();const session:{value:ReturnType<CoachLiveVoice["beginProgressive"]>}={value:null};
          const streamSignal=AbortSignal.any([abort.signal,playback.signal]);
          let pending="",prefix="",visible="",final:CoachAnswer|null=null,early=false,deviceOnly=!voiceReady;
          let queue=Promise.resolve();
          const reveal=(part:string)=>{
            if(!current()||streamSignal.aborted)return;
            visible=(visible+" "+cleanSpeech(part)).trim();
            if(!streamed.message){streamed.message={role:"coach",text:visible};messages.push(streamed.message);}
            else streamed.message.text=visible;
            renderChat();
          };
          const playDevice=(text:string,onStart:()=>void)=>new Promise<void>(resolve=>{
            if(streamSignal.aborted||!("speechSynthesis" in window)){resolve();return;}
            const u=new SpeechSynthesisUtterance(coachSpeechText(text));u.lang="en-US";u.rate=1.02;
            const voices=window.speechSynthesis.getVoices();u.voice=voices.find(v=>/^(en)/i.test(v.lang)&&/Samantha|Jenny|Aria|Zira|Victoria|female/i.test(v.name))||voices.find(v=>/^en/i.test(v.lang))||null;
            let ended=false;let timeout:number;
            const finish=()=>{if(ended)return;ended=true;window.clearTimeout(timeout);streamSignal.removeEventListener("abort",cancel);u.onstart=null;u.onend=null;u.onerror=null;resolve();};
            const cancel=()=>{window.speechSynthesis.cancel();finish();};
            timeout=window.setTimeout(cancel,45000);
            u.onstart=()=>{if(!streamSignal.aborted)onStart();};u.onend=finish;u.onerror=finish;
            streamSignal.addEventListener("abort",cancel,{once:true});
            try{window.speechSynthesis.speak(u);}catch{finish();}
          });
          const enqueue=(part:string)=>{
            if(!part.trim())return;
            queue=queue.then(async()=>{
              if(!current()||streamSignal.aborted)return;
              session.value?.segment(part);
              coachState("preparing");let revealed=false;
              const show=()=>{if(!revealed){revealed=true;reveal(part);}};
              const started=()=>{if(!current()||streamSignal.aborted)return;coachState("speaking");show();};
              if(!byId<HTMLInputElement>("coach-sync-caption").checked)show();
              const limit=window.setTimeout(show,6000);
              try{
                if(deviceOnly)await playDevice(part,started);
                else{
                  try{await speakNeural(coachSpeechText(part,wantsExpressive()),streamSignal,voicePreference(),()=>started(),levels=>{if(!streamSignal.aborted)paintWave(levels);});}
                  catch(error){if(streamSignal.aborted)return;if(error instanceof NeuralVoiceError&&error.played)return;deviceOnly=true;await playDevice(part,started);}
                }
              }finally{window.clearTimeout(limit);show();}
            });
          };
          const row=(line:string)=>{
            if(!line.trim())return;
            const event=JSON.parse(line);
            if(event.type==="error")throw Error(event.code||"Coach stream failed");
            if(event.type==="sentence"&&typeof event.text==="string"&&!early&&current()){
              prefix=(prefix+" "+event.text).trim();
              // Start one useful sentence early; avoid spending a voice reservation on tiny fragments.
              if(prefix.length>=24&&prefix.length<=580){
                early=true;session.value=liveVoice?.beginProgressive()||null;
                if(session.value)session.value.signal.addEventListener("abort",()=>playback.abort(),{once:true});
                readAloudTurn=playback;enqueue(prefix);
              }
            }else if(event.type==="done")final=event as CoachAnswer;
          };
          try{
            while(true){const {value,done}=await reader.read();if(done)break;pending+=decoder.decode(value,{stream:true});if(pending.length>65536)throw Error("Coach stream too large");let i;while((i=pending.indexOf("\n"))>=0){row(pending.slice(0,i));pending=pending.slice(i+1);}}
            pending+=decoder.decode();if(pending.trim())row(pending);
            const complete=final as CoachAnswer|null;if(!complete?.answer||!current())throw Error("Incomplete coach stream");
            result=complete;
            if(timer!==undefined){window.clearTimeout(timer);timer=undefined;}
            if(early){
              const canonical=complete.answer.trim().replace(/\s+/g," "),spokenPrefix=prefix.trim().replace(/\s+/g," ");
              if(canonical.startsWith(spokenPrefix))enqueue(canonical.slice(spokenPrefix.length).trim());
              await queue;
              if(!current()||streamSignal.aborted)return;
              if(!streamed.message){streamed.message={role:"coach",text:cleanSpeech(complete.answer)};messages.push(streamed.message);}else streamed.message.text=cleanSpeech(complete.answer);
              if(complete.boardAction?.fen===gameAt().fen()&&legalMoveFromUci(complete.boardAction.fen,complete.boardAction.uci))boardActions.set(streamed.message,complete.boardAction);
              streamed.complete=true;renderChat();
              if(complete.examples?.length)showTeachingExamples(complete.examples);
              turnStatus().textContent="Online coach";
              return;
            }
          }finally{
            playback.abort();await reader.cancel().catch(()=>{});reader.releaseLock();
            if(readAloudTurn===playback)readAloudTurn=null;
            session.value?.finish();
            if(early&&!dead&&!abort.signal.aborted&&!liveVoice?.active)coachState("idle");
          }
        }else result=await response.json() as CoachAnswer;
        if(!current())return;
        if(typeof result.answer==="string"&&result.answer.trim()){
          if(queryVersion!==version&&intent==="position"){
            reply("About the position you asked about before the board changed: "+result.answer.trim().slice(0,1650),requestedAt);
          }else{
            let action:{fen:string;uci:string}|undefined;
            if(queryVersion===version&&result.boardAction?.fen===queryFen){
              const m=legalMoveFromUci(queryFen,result.boardAction.uci);
              if(m){best={from:m.from,to:m.to,san:m.san};renderBoard();action=result.boardAction;}
            }
            reply(result.answer.trim().slice(0,1800),requestedAt,action);
          }
          if(result.examples?.length)showTeachingExamples(result.examples);
          turnStatus().textContent="Online coach";
          return;
        }
      }else{
        const problem=await response.json().catch(()=>null);
        if(!current())return;
        const code=problem?.code;
        if(["daily_chat_limit","daily_deep_review_limit","insufficient_credits"].includes(code)&&showUsageNotice(code)){
          const input=byId<HTMLInputElement>("coach-question");if(!input.value)input.value=q;
          const index=messages.indexOf(submitted);if(index>=0)messages.splice(index,1);renderChat();
          turnStatus().textContent="Plan allowance reached";return;
        }
        turnStatus().textContent=code==="temporarily_busy"?"Another service turn is finishing · local coaching":
          code==="provider_rate_limit"?"AI provider at capacity · local coaching":
          code==="request_rate_limit"?"Request limit · local coaching":
          code==="settlement_pending"?"Previous turn accounting pending · local coaching":
          response.status===401?"Session expired · local coaching":"Online coach unavailable · local coaching";
      }
      await fallback();
    }catch{
      if(!dead&&generation===conversationGeneration&&activeQuestion===abort&&!signal?.aborted){
        if(incremental){turnStatus().textContent="Online response interrupted. Ask again when ready.";return;}
        // A timed-out online response must not be silently dropped.
        if(abort.signal.aborted){turnStatus().textContent="Online request timed out. Your question remains in the chat.";reply("I couldn’t finish the online response in time. Ask again, or select a local position review.",requestedAt);}
        else{turnStatus().textContent="Connection interrupted · local coaching";await fallback();}
      }
    }finally{
      if(incremental&&!streamed.complete&&streamed.message&&!dead&&generation===conversationGeneration&&messages.includes(streamed.message)){streamed.message.text+="\n[Response interrupted before completion.]";renderChat();}
      if(timer!==undefined)window.clearTimeout(timer);
      signal?.removeEventListener("abort",cancel);
      if(batchAbort===abort){batchAbort=null;if(!dead)byId("coach-batch-cancel").hidden=true;}
      if(activeQuestion===abort){activeQuestion=null;chatBusy=false;if(!dead){if(liveCard.dataset.state==="thinking")coachState(liveVoice?.active?"listening":"idle");byId<HTMLButtonElement>("coach-send").disabled=false;void refreshAccount();}}
    }
  };


  liveVoice = new CoachLiveVoice(
    async (spokenText,signal) => {
      const repliesBefore = messages.filter(m => m.role === "coach").length;
      await ask(spokenText,signal);
      if (!signal?.aborted && liveVoice?.active && messages.filter(m => m.role === "coach").length === repliesBefore) {
        liveVoice.speakReply("I'm still processing that question. Let's try once more.");
      }
    },
    (status, active) => {
      if(!active)neuralPreparation?.abort();
      const label = byId("coach-live-label");
      const statusNode = byId("coach-live-status");
      label.textContent = active ? "End Live Talk" : "Start Live Talk";
      statusNode.textContent = status;
      if(!active||/^(Listening|Microphone reconnecting|Voice stopped)/i.test(status))revealCaption();
      coachState(!active?"idle":/^Speaking/i.test(status)?"speaking":/^Preparing/i.test(status)?"preparing":/^Thinking/i.test(status)?"thinking":/^Listening/i.test(status)?"listening":"idle");
      byId("coach-live-toggle").classList.toggle("is-active", active);
      const mic=byId<HTMLButtonElement>("coach-mic");mic.disabled=active;mic.title=active?"Live Talk is already listening":"Dictate one question";
    },
    () => voiceReady ? (text, signal) => speakNeural(text, signal, voicePreference(),mode=>{
      if(!signal.aborted){coachState("speaking");byId("coach-live-status").textContent=mode==="expressive"?"Speaking · Chatterbox":"Speaking · Kokoro";audioStatus.dataset.voiceMode=mode;}
    },levels=>{if(!signal.aborted)paintWave(levels);}).catch(error => {
      if (!signal.aborted && error instanceof NeuralVoiceError && error.code==="voice_limit") showUsageNotice(error.code);
      throw error;
    }) : null,
    ()=>{
      // A newer voice turn owns the chat. Do not let the aborted turn's
      // finally/catch reset the new turn or emit a stale timeout message.
      const previous=activeQuestion;activeQuestion=null;previous?.abort();
      chatBusy=false;byId<HTMLButtonElement>("coach-send").disabled=false;
      stopReadAloud();audioStatus.textContent="Ready for your next question";
    }
  );
  byId("coach-live-toggle").addEventListener("click", () => {
    if (liveVoice?.active) {liveVoice.interrupt();liveVoice.stop();expressiveTurn?.abort();}
    else {
      stopDictation();stopReadAloud();
      if (liveVoice?.start()) {voiceEngaged=true;startVoicePreparation();}
    }
  });
  byId("coach-saved-toggle").addEventListener("click", () => {
    const panel = byId("coach-history-panel");
    panel.hidden = !panel.hidden;
    if (!panel.hidden) void refreshSavedChats();
  });
  byId("coach-new-chat").addEventListener("click", () => coachedMatch ? startPractice() : resetConversation());

  const renderCedarGames = () => {
    const list = byId("coach-cedar-list");
    list.replaceChildren();
    if (!recentCedarGames.length) {
      const empty = document.createElement("p");
      empty.textContent = "No completed Cedar matches archived yet. Finish a game in Play, then return here.";
      list.append(empty); return;
    }
    for (const game of recentCedarGames) {
      const choose = document.createElement("button");
      choose.type = "button";
      choose.className = "coach-online-game";
      choose.textContent = (game.human_result === "win" ? "Won" : game.human_result === "loss" ? "Lost" : "Draw")
        + " vs Cedar AI · " + game.difficulty + " · " + game.move_count + " plies · "
        + new Date(game.created_at).toLocaleDateString();
      choose.addEventListener("click", () => {
        if(loadPgn(game.pgn,game.player_color,true))byId<HTMLDetailsElement>("coach-import-panel").open = false;
      });
      list.append(choose);
    }
  };
  const refreshCedarGames = async () => {
    try {
      recentCedarGames = await listCedarGames(playerId, 12);
      if (!dead && !byId("coach-cedar-tools").hidden) renderCedarGames();
    } catch { if (!dead) notify("Could not sync Cedar match archive. PGN upload remains available."); }
  };
  void refreshCedarGames();
  const showImportTab = (tab: "pgn" | "chesscom" | "lichess" | "cedar") => {
    cancelImportSearch();notify("");
    selectedPlatform = tab === "lichess" ? "lichess" : "chesscom";
    byId("coach-pgn-tools").hidden = tab !== "pgn";
    byId("coach-online-tools").hidden = tab === "pgn" || tab === "cedar";
    byId("coach-cedar-tools").hidden = tab !== "cedar";
    for (const btn of root.querySelectorAll<HTMLButtonElement>("[data-import-tab], [data-open-import]")) {
      const active=(btn.dataset.importTab||btn.dataset.openImport)===tab;
      btn.classList.toggle("active",active);
      btn.setAttribute("aria-pressed",String(active));
    }
    byId("coach-provider-note").textContent = tab === "chesscom"
      ? "Chess.com: import recent completed public games by player username."
      : "Lichess: import recent completed public games by player username.";
    byId<HTMLInputElement>("coach-online-username").placeholder =
      tab === "chesscom" ? "Chess.com username" : "Lichess username";
    byId<HTMLDetailsElement>("coach-import-panel").open = true;
    byId("coach-online-list").replaceChildren();
    if (tab === "cedar") renderCedarGames();
  };
  for (const btn of root.querySelectorAll<HTMLButtonElement>("[data-import-tab]")) {
    btn.addEventListener("click", () => showImportTab(
      btn.dataset.importTab === "cedar" ? "cedar" : btn.dataset.importTab === "lichess" ? "lichess" : btn.dataset.importTab === "chesscom" ? "chesscom" : "pgn"
    ));
  }
  for (const btn of root.querySelectorAll<HTMLButtonElement>("[data-open-import]")) {
    btn.addEventListener("click", () => {
      const tab = btn.dataset.openImport;
      showImportTab(tab === "cedar" ? "cedar" : tab === "chesscom" ? "chesscom" : tab === "lichess" ? "lichess" : "pgn");
      byId("coach-import-panel").scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }
  byId<HTMLFormElement>("coach-online-form").addEventListener("submit", async event => {
    event.preventDefault();
    const username = byId<HTMLInputElement>("coach-online-username").value.trim();
    if (!/^[a-zA-Z0-9_-]{2,30}$/.test(username)) {
      notify("Enter a valid Chess.com or Lichess username (2–30 characters).");
      return;
    }
    cancelImportSearch();
    const platform=selectedPlatform,revision=importRevision;
    const container = byId("coach-online-list");
    container.replaceChildren();
    notify("Checking recent public completed games…");
    const fetchButton = byId<HTMLButtonElement>("coach-online-fetch");
    fetchButton.disabled = true;
    const controller = new AbortController();importRequest=controller;
    const current=()=>!dead&&revision===importRevision&&importRequest===controller;
    const timer = window.setTimeout(() => controller.abort(), 12_000);
    try {
      const headers = await getApiAuthHeaders();
      if(!current())return;
      if (!headers.Authorization) {
        notify("Please sign in to Cedar Chess before importing platform history.");
        return;
      }
      const url = "/api/coach-games?platform=" + platform + "&username=" + encodeURIComponent(username);
      const response = await fetch(url, { headers: { Authorization: headers.Authorization }, signal: controller.signal });
      const data = await response.json() as {
        error?: string;
        games?: Array<{ id: string; white: string; black: string; result: string; date: string; pgn: string }>;
      };
      if(!current())return;
      if (!response.ok) throw new Error(data.error || "Game history is unavailable.");
      if (!Array.isArray(data.games) || data.games.length === 0) {
        notify("No recent completed public games found. You can still upload a PGN.");
        return;
      }
      const games = data.games.filter(x => x && typeof x.pgn === "string" && x.pgn.length < 40000).slice(0, 8);
      for (const item of games) {
        const choose = document.createElement("button");
        choose.type = "button";
        choose.className = "coach-online-game";
        choose.textContent = item.white + " vs " + item.black +
          " · " + item.result + (item.date ? " · " + item.date : "") + " · Review";
        choose.addEventListener("click", () => {
          const colour: "white" | "black" | "unknown" =
            item.white.toLowerCase() === username.toLowerCase() ? "white" :
            item.black.toLowerCase() === username.toLowerCase() ? "black" : "unknown";
          if(dead||revision!==importRevision||!loadPgn(item.pgn,colour))return;
          void saveImportedCoachGame({
            userId:playerId,source:platform,pgn:item.pgn,username
          }).then(ok=>{
            if (!ok && !dead) notify("Game opened, but cloud import saving is unavailable.");
          });
          byId<HTMLDetailsElement>("coach-import-panel").open = false;
        });
        container.append(choose);
      }
      notify("Found " + games.length + " completed public games. Select one to review.");
    } catch (error) {
      if(current())notify(controller.signal.aborted?"Game lookup timed out. Retry or upload a PGN.":error instanceof Error ? error.message : "Could not load completed games. Try a PGN upload.");
    } finally {
      window.clearTimeout(timer);
      if(current()){importRequest=null;fetchButton.disabled=false;}
    }
  });

  byId("coach-research").addEventListener("click",async()=>{
    const button=byId<HTMLButtonElement>("coach-research");button.disabled=true;
    try{const headers=await getApiAuthHeaders();const response=await fetch('/api/coach-research',{method:'POST',headers,body:JSON.stringify({q:byId<HTMLInputElement>('coach-question').value.trim()||'chess endgame learning'})});
      const data=await response.json();if(!response.ok)throw Error(data.error||'Research unavailable');
      const pane=byId('coach-video-list');pane.replaceChildren();byId('coach-video-results').hidden=false;
      const description=document.createElement('p');description.textContent=data.summary+' · '+data.retrievedAt+' · '+data.notice;pane.append(description);
      for(const source of data.sources||[]){const url=new URL(source.url);if(url.protocol!=='https:')continue;const link=document.createElement('a');link.href=url.href;link.textContent=source.title;link.target='_blank';link.rel='noopener noreferrer';pane.append(link);}
      if(typeof data.summary==='string'&&data.summary.trim()){
        addEvidencePlayback(pane,"Read research summary","Google-grounded research. Cedar has not watched the linked videos. "+data.summary);
      }
    }catch(e){notify(e instanceof Error?e.message:'Research unavailable');}finally{button.disabled=false;}
  });
  byId('coach-batch-cancel').addEventListener('click',()=>batchAbort?.abort());
  byId('coach-batch').addEventListener('click',async()=>{
    if(batchAbort||chatBusy||tournamentLab?.busy)return;
    if(guidePlaying)stopGuide();
    if(coachedMatch){turnStatus().textContent="Finish practice or select Explore before reviewing the game.";return;}
    if(!moves.length){turnStatus().textContent="Import or play a game first.";return;}
    const controller=new AbortController();batchAbort=controller;byId('coach-batch-cancel').hidden=false;
    try{const result=await getReview(controller.signal);if(result&&!dead&&!controller.signal.aborted){turnStatus().textContent="Game review complete";reply(reviewSummary(result,importedHeaders.Result));}}
    catch{if(!dead)turnStatus().textContent="Review stopped. Try again when ready.";}
    finally{if(batchAbort===controller){batchAbort=null;if(!dead)byId('coach-batch-cancel').hidden=true;}}
  });


  byId("coach-find-videos").addEventListener("click", async () => {
    const button = byId<HTMLButtonElement>("coach-find-videos");
    const results = byId("coach-video-results");
    const list = byId("coach-video-list");
    results.hidden = false;
    list.replaceChildren();
    const topic = byId<HTMLInputElement>("coach-question").value.trim()
      || [...messages].reverse().find(item => item.role === "student")?.text
      || "grandmaster endgame training";
    const status = document.createElement("p");
    status.textContent = "Searching for chess lessons…";
    list.append(status);
    button.disabled = true;
    try {
      const headers = await getApiAuthHeaders();
      if (!headers.Authorization) throw new Error("Please sign in first.");
      const response = await fetch("/api/coach-videos?q=" + encodeURIComponent(topic), {
        headers: { Authorization: headers.Authorization }
      });
      const payload = await response.json() as {
        error?: string;
        videos?: Array<{ url: string; title: string; channel: string }>
      };
      if (!response.ok) throw new Error(payload.error || "Video search unavailable.");
      list.replaceChildren();
      const videos = Array.isArray(payload.videos) ? payload.videos.slice(0,4) : [];
      if (!videos.length) {
        status.textContent = "No relevant videos found. Try a more specific chess topic.";
        list.append(status);
      }
      const titles: string[] = [];
      for (const video of videos) {
        if (!/^https:\/\/www\.youtube\.com\/watch\?v=[a-zA-Z0-9_-]{11}$/.test(video.url)) continue;
        const a = document.createElement("a");
        a.href = video.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = video.title + " · " + video.channel;
        list.append(a);
        if (typeof video.title === "string" && video.title.trim()) titles.push(video.title.trim().slice(0, 100));
      }
      if (titles.length) addEvidencePlayback(list, "Read video titles",
        "YouTube search results. Cedar has not watched these videos. " + titles.join(". "));
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : "Video search unavailable.";
      list.replaceChildren(status);
    } finally { button.disabled = false; }
  });

  const refreshSavedImports = async () => {
    const revision=++savedImportRevision;
    const list=byId("coach-imported-list");
    list.replaceChildren();
    try {
      const games=await listImportedCoachGames(playerId);
      if (dead||revision!==savedImportRevision) return;
      if (!games.length) {
        const empty=document.createElement("p");
        empty.textContent="Nothing imported yet. Select a Chess.com/Lichess game to save it here.";
        list.append(empty);
      }
      for (const game of games) {
        const choose=document.createElement("button");
        choose.type="button";choose.className="coach-online-game";
        choose.textContent=(game.white_player||"White")+" vs "+(game.black_player||"Black")
          +" · "+game.source+" · Review saved game";
        choose.addEventListener("click",()=>{
          if(loadPgn(game.pgn,game.user_color))byId<HTMLDetailsElement>("coach-import-panel").open=false;
        });
        list.append(choose);
      }
    } catch {
      if(dead||revision!==savedImportRevision)return;
      const note=document.createElement("p");
      note.textContent="Cloud saved imports unavailable. You may still upload PGN files.";
      list.append(note);
    }
  };
  byId<HTMLDetailsElement>("coach-previous-imports").addEventListener("toggle",e=>{
    if ((e.target as HTMLDetailsElement).open) void refreshSavedImports();
  });

  byId("coach-first").addEventListener("click", () => manualReplay(0));
  byId("coach-prev").addEventListener("click", () => manualReplay(ply - 1));
  byId("coach-next").addEventListener("click", () => manualReplay(ply + 1));
  byId("coach-last").addEventListener("click", () => manualReplay(moves.length));
  byId("coach-reset").addEventListener("click", () => coachedMatch ? startPractice() : resetConversation());
  byId("coach-flip").addEventListener("click", () => { flipped = !flipped; renderBoard();renderVariant(); });
  byId("coach-analyze").addEventListener("click", () => { void analyze(); });
  byId("coach-import-pgn").addEventListener("click", () => loadPgn(byId<HTMLTextAreaElement>("coach-pgn").value));
  byId<HTMLInputElement>("coach-file").addEventListener("change", async e => {
    const input=e.target as HTMLInputElement,file=input.files?.[0];
    if(!file)return;
    input.value="";
    if(file.size>200000){notify("PGN exceeds the 200 KB study limit.");return;}
    cancelImportSearch();const revision=importRevision;
    try{const pgn=await file.text();if(!dead&&revision===importRevision)loadPgn(pgn);}catch{if(!dead&&revision===importRevision)notify("Could not read this file. Try uploading it again.");}
  });
  byId("coach-import-fen").addEventListener("click", () => {
    try {
      const chess = new Chess(byId<HTMLInputElement>("coach-fen").value.trim());
      resetConversation();
      fens = [chess.fen()]; moves = []; title = "Custom FEN"; goto(0); notify("FEN imported.");
    } catch { notify("Invalid FEN position."); }
  });
  byId("coach-export").addEventListener("click", () => {
    const game = new Chess(fens[0]);
    for (const m of moves) game.move(m);
    for(const [k,v] of Object.entries(importedHeaders))if(typeof v==="string")game.setHeader(k,v);
    const url = URL.createObjectURL(new Blob([game.pgn()], { type: "application/x-chess-pgn" }));
    const a = document.createElement("a");
    a.href = url; a.download = "cedar-review.pgn"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  byId<HTMLFormElement>("coach-form").addEventListener("submit", e => {
    e.preventDefault(); ask(byId<HTMLInputElement>("coach-question").value);
  });
  for (const b of root.querySelectorAll<HTMLButtonElement>("[data-question]"))
    b.addEventListener("click", () => ask(b.dataset.question || ""));
  const setup = byId<HTMLDialogElement>("coach-setup-dialog");
  const setupStatus = byId("coach-setup-status");
  const levelField = byId<HTMLSelectElement>("coach-level");
  const styleField = byId<HTMLSelectElement>("coach-style");
  const focusOptions = [...setup.querySelectorAll<HTMLInputElement>('input[name="coach-focus"]')];
  const preferenceKey = "cedar:coach-practice-preferences:v1:"+playerId;
  type LocalSetup = {level:"beginner"|"intermediate"|"advanced";style:"friendly"|"playful"|"professional"|"strict";focus:string;automaticLevel:boolean;automaticStyle:boolean;side:"white"|"black";difficulty:BotDifficulty};
  let localSetup:LocalSetup|null=null;
  try {
    const stored=JSON.parse(localStorage.getItem(preferenceKey)||"null") as LocalSetup|null;
    if(stored && ["beginner","intermediate","advanced"].includes(stored.level) &&
      ["friendly","playful","professional","strict"].includes(stored.style) &&
      ["","openings","tactics","endgames"].includes(stored.focus) &&
      typeof stored.automaticLevel==="boolean" && typeof stored.automaticStyle==="boolean" &&
      ["white","black"].includes(stored.side) && BOT_DIFFICULTIES.includes(stored.difficulty)){
      localSetup=stored;
      level=stored.level;style=stored.style;focus=stored.focus;
      automaticLevel=stored.automaticLevel;automaticStyle=stored.automaticStyle;
      byId<HTMLSelectElement>("coach-match-side").value=stored.side;
      byId<HTMLSelectElement>("coach-match-difficulty").value=stored.difficulty;
    }
  } catch { /* Storage unavailable: preferences can still be used for this session. */ }
  let preferenceRevision=0;
  const learnerStatus=()=>{const p=learnerSummary(learner.preferences,learner.stats);byId("coach-learner-summary").textContent=learner.preferences.learn?(p.observations<24?"Cedar is still learning your habits ("+p.observations+" observed choices).":p.observations+" observed choices · preferences remain yours to change."):"Automatic habit learning is off.";};
  const openSetup = () => {
    if(tour.open)return;
    levelField.value = automaticLevel ? "auto" : level; styleField.value = automaticStyle ? "auto" : style; for (const option of focusOptions) option.checked = option.value === focus;
    byId<HTMLSelectElement>("coach-preferred-side").value=byId<HTMLSelectElement>("coach-match-side").value;
    byId<HTMLSelectElement>("coach-preferred-difficulty").value=byId<HTMLSelectElement>("coach-match-difficulty").value;
    byId<HTMLSelectElement>("coach-favorite-piece").value=learner.preferences.piece;
    byId<HTMLSelectElement>("coach-play-style").value=learner.preferences.playStyle;
    byId<HTMLSelectElement>("coach-learning-style").value=learner.preferences.learningStyle;
    byId<HTMLInputElement>("coach-learn-play").checked=learner.preferences.learn;learnerStatus();
    setupStatus.textContent = "";
    if (!setup.open) setup.showModal();
  };
  const tour=mountCoachTour(root,playerId,openSetup,()=>{if(liveVoice?.active){liveVoice.interrupt();liveVoice.stop();}if(recognition){const r=recognition;recognition=null;r.onresult=null;r.onerror=null;r.onend=null;try{r.stop();}catch{}}stopReadAloud();});
  const startOnboarding=()=>{if(dead||setup.open||tour.open)return;if(tour.completed)openSetup();else tour.start();};
  byId("coach-tour-open").addEventListener("click",()=>{if(!setup.open)tour.start();});
  byId("coach-setup").addEventListener("click", openSetup);
  let cloudRevision:number|null|undefined;
  const dnaStatus=(t:string)=>byId("coach-dna-status").textContent=t;
  byId("coach-dna-upload").onclick=async()=>{if(!learner.preferences.learn){dnaStatus("Enable and save personal learning first.");return;}if(!window.confirm("Save your private learning summary to your Cedar account?"))return;try{if(cloudRevision===undefined){const row=await cloudDna(playerId);if(row){dnaStatus("A cloud profile already exists. Restore it before saving, or delete it explicitly.");return;}cloudRevision=null;}cloudRevision=await uploadDna(playerId,cloudRevision);dnaStatus("Saved. Restore this profile on another device.");}catch(e){dnaStatus(e instanceof Error?e.message:"Sync unavailable");}};
  byId("coach-dna-restore").onclick=async()=>{if(!window.confirm("Replace this device’s learning profile with your private cloud copy?"))return;try{const restored=await restoreDna(playerId);if(dead)return;learner.preferences=restored.preferences;learner.stats=restored.stats;cloudRevision=restored.revision;byId<HTMLInputElement>("coach-learn-play").checked=learner.preferences.learn;learnerStatus();dnaStatus("Cloud profile restored. Open preferences again to see all saved choices.");}catch(e){dnaStatus(e instanceof Error?e.message:"Restore unavailable");}};
  byId("coach-dna-delete").onclick=async()=>{if(!window.confirm("Delete your private cloud learning profile? Your device copy remains."))return;try{await deleteCloudDna(playerId);cloudRevision=null;dnaStatus("Cloud profile deleted.");}catch(e){dnaStatus(e instanceof Error?e.message:"Deletion unavailable");}};
  byId("coach-clear-learning").addEventListener("click",()=>{learner.stats=emptyLearnerStats();clearReviewedGames(playerId);observedPositions.clear();evaluatedPositions.clear();saveLearner(playerId,learner.preferences,learner.stats);learnerStatus();});
  byId("coach-setup-close").addEventListener("click", () => setup.close());
  const setupForm = byId<HTMLFormElement>("coach-setup-form");
  byId("coach-learn-automatic").addEventListener("click",()=>{levelField.value="auto";styleField.value="auto";byId<HTMLInputElement>("coach-learn-play").checked=true;setupForm.requestSubmit();});
  setupForm.addEventListener("submit", async event => {
    event.preventDefault();
    const submit = setupForm.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    const answers = [1, 2, 3].map(index => byId<HTMLSelectElement>("coach-placement-" + index).value);
    const placed = answers.every(Boolean);
    const placementLevel:"beginner"|"intermediate"=answers.every(answer=>answer==="1")?"intermediate":"beginner";
    const nextLevel=levelField.value==="auto"?(placed?placementLevel:estimatedLevel):levelField.value as typeof level;
    const nextStyle = styleField.value === "auto" ? style : styleField.value as typeof style;
    const nextFocus = focusOptions.find(option => option.checked)?.value ?? "";
    preferenceRevision++;
    automaticLevel = levelField.value === "auto"; automaticStyle = styleField.value === "auto";
    if(placed&&automaticLevel)estimatedLevel=placementLevel;
    learner.preferences=cleanLearnerPreferences({learn:byId<HTMLInputElement>("coach-learn-play").checked,piece:byId<HTMLSelectElement>("coach-favorite-piece").value,playStyle:byId<HTMLSelectElement>("coach-play-style").value,learningStyle:byId<HTMLSelectElement>("coach-learning-style").value});
    if(!learner.preferences.learn){learner.stats=emptyLearnerStats();clearReviewedGames(playerId);observedPositions.clear();evaluatedPositions.clear();}
    saveLearner(playerId,learner.preferences,learner.stats);
    level = nextLevel; style = nextStyle; focus = nextFocus;
    const side=byId<HTMLSelectElement>("coach-preferred-side").value==="black"?"black":"white";
    const candidate=byId<HTMLSelectElement>("coach-preferred-difficulty").value as BotDifficulty;
    const preferredDifficulty=BOT_DIFFICULTIES.includes(candidate)?candidate:"Normal";
    localSetup={level,style,focus,automaticLevel,automaticStyle,side,difficulty:preferredDifficulty};
    try {localStorage.setItem(preferenceKey,JSON.stringify(localSetup));} catch { /* Session preferences remain usable. */ }
    byId<HTMLSelectElement>("coach-match-side").value=side;
    byId<HTMLSelectElement>("coach-match-difficulty").value=preferredDifficulty;
    setup.close();
    if(coachedMatch && moves.length===0 && messages.length===1 && (matchSide!==side||difficulty!==preferredDifficulty))startPractice();
    if(placed&&automaticLevel)reply("Your short placement check suggests "+level+" lessons as a starting point, not a rating. I will adapt as you learn.");
    else if(learner.preferences.learn)reply("We can discover your chess style together. I’ll observe your practice choices, build on your strengths and help you correct mistakes without forcing you to play like someone else.");
    if (!supabase || !playerId) return;
    submit.disabled = true;
    try {
      const { error } = await supabase.from("coach_profiles").upsert({
        user_id: playerId, chess_level: nextLevel, teaching_style: nextStyle,
        learning_focus: nextFocus, automatic_level: automaticLevel,
        automatic_style: styleField.value === "auto", coaching_setup_completed: true
      }, { onConflict: "user_id" });
      if (error) throw error;
      if (dead) return;
    } catch {
      if (!dead) notify("Preferences applied on this device; cloud sync failed. You can retry in Coaching preferences.");
    } finally { submit.disabled = false; }
  });
  if (supabase && playerId) {
    const initialPreferenceRevision=preferenceRevision;
    void Promise.resolve(supabase.from("coach_profiles").select("chess_level,teaching_style,learning_focus,coaching_setup_completed,automatic_level,automatic_style")
      .eq("user_id", playerId).maybeSingle()).then(({ data, error }) => {
        if (dead || preferenceRevision!==initialPreferenceRevision) return;
        if(error){if(!localSetup)startOnboarding();return;}
        if(localSetup)return;
        if (data && ["beginner", "intermediate", "advanced"].includes(data.chess_level)) level = data.chess_level;
        if (data && ["friendly", "playful", "professional", "strict"].includes(data.teaching_style)) style = data.teaching_style;
        if (data && ["openings", "tactics", "endgames"].includes(data.learning_focus)) focus = data.learning_focus;
        if (data?.coaching_setup_completed) { automaticLevel = data.automatic_level; automaticStyle = data.automatic_style; }
        if (!data?.coaching_setup_completed) startOnboarding();
      }).catch(()=>{if(!dead&&!localSetup&&preferenceRevision===initialPreferenceRevision)startOnboarding();});
  } else if(!localSetup) startOnboarding();
  let dictationTimer:number|null=null;
  const stopDictation=()=>{
    if(dictationTimer!==null)window.clearTimeout(dictationTimer);dictationTimer=null;
    const r=recognition;recognition=null;
    if(r){r.onresult=null;r.onend=null;r.onerror=null;try{r.stop();}catch{}}
    byId("coach-mic").classList.remove("recording");
  };
  byId("coach-mic").addEventListener("click", () => {
    if(dead||liveVoice?.active)return;
    if(recognition){stopDictation();return;}
    const w = window as Window & { SpeechRecognition?: RecognitionFactory; webkitSpeechRecognition?: RecognitionFactory };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) { reply("This browser doesn't support voice recognition. Please type your question."); return; }
    stopReadAloud();
    try {
      const r=recognition=new Ctor();r.lang="en-US";r.continuous=false;r.interimResults=false;
      r.onresult=event=>{if(recognition!==r||dead)return;const q=event.results[0]?.[0]?.transcript||"";stopDictation();void ask(q);};
      r.onerror=()=>{if(recognition!==r)return;stopDictation();turnStatus().textContent="Microphone unavailable. Check permissions or type your question.";};
      r.onend=()=>{if(recognition===r)stopDictation();};
      r.start();
      if(recognition===r){byId("coach-mic").classList.add("recording");dictationTimer=window.setTimeout(stopDictation,25000);}
    }catch{stopDictation();turnStatus().textContent="Couldn't start the microphone. Try typing instead.";}
  });
  const stopHiddenVoice=()=>{
    if(document.visibilityState==="hidden"){
      if(liveVoice?.active){liveVoice.interrupt();liveVoice.stop();}
      stopDictation();stopReadAloud();expressiveTurn?.abort();
    }
  };
  document.addEventListener("visibilitychange",stopHiddenVoice);
  const onPageHide=()=>{if(liveVoice?.active){liveVoice.interrupt();liveVoice.stop();}stopDictation();stopReadAloud();};
  window.addEventListener("pagehide",onPageHide);
  tournamentLab=mountTournamentLab(root,{headers:getApiAuthHeaders,busy:()=>Boolean(chatBusy||batchAbort||guidePlaying||coachedMatch&&opponentBusy),open:(game,index)=>{if(loadPgn(game.pgn,game.side,false,true)){manualReplay(index);byId("coach-board").scrollIntoView({block:"center"});}},practice:fen=>{byId<HTMLInputElement>("coach-fen").value=fen;byId("coach-import-fen").click();opponentStudy=true;byId("coach-board").scrollIntoView({block:"center"});},speak:text=>say(text,performance.now(),true),simulate:style=>{byId<HTMLSelectElement>("coach-match-side").value=style.side==="white"?"black":"white";startPractice(style);byId("coach-match-status").textContent="Approximation of observed tendencies; engine-safe alternatives, not the actual person.";byId("coach-board").scrollIntoView({block:"center"});}});
  const dispose = () => {
    if (dead) return;
    tournamentLab?.dispose();
    const finalChat = snapshotChat();
    if (syncTimer !== null) window.clearTimeout(syncTimer);
    syncTimer = null;
    if (finalChat) {
      historyStore.save(finalChat);
      if(cloudHistory.available)queue.put(finalChat);
    }
    window.removeEventListener("online",onOnline);
    cancelImportSearch();savedImportRevision++;
    endPractice();stopReadAloud();conversationGeneration++;activeQuestion?.abort();batchAbort?.abort();
    if(cloudHistory.available)void flushCloud();
    batchAbort?.abort();accountRefreshController?.abort();accountRefreshVersion++;
    tour.dispose();setup.close();
    neuralPreparation?.abort();expressiveTurn?.abort();
    document.removeEventListener("visibilitychange",stopHiddenVoice);window.removeEventListener("pagehide",onPageHide);
    disposeDrag();dead = true; paymentControls?.dispose(); liveVoice?.stop(); stopDictation();
    window.speechSynthesis?.cancel();
    engine.dispose(); document.body.classList.remove("coach-mode");
  };
  byId("coach-back").addEventListener("click", () => { dispose(); onBack(); });
  byId("coach-logout").addEventListener("click",()=>{dispose();onLogout();});
  renderChat(); renderBoard();
  // Keep deliberately imported games/positions in study mode.
  if(title==="Exploration board" && moves.length===0 && fens[0]===START_FEN) startPractice();
  if(postMatchReview){byId("coach-batch").click();}
  return dispose;
}
