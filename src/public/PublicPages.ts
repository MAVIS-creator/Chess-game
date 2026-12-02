import { Chess, type Square } from "chess.js";
import { renderFlatPiece } from "../render/flatPieceArtwork";
import type { PieceRole, PieceColor } from "../game/types";
import "./public.css";
import siteFooter from "./footer.html?raw";

export type PublicAuthMode = "login" | "signup";
const roleMap: Record<"p" | "n" | "b" | "r" | "q" | "k", PieceRole> = {
  p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king"
};
/** Real Cedar chess artwork, not Unicode stand-ins or generic stock imagery. */
export function renderBoardPreview(root: HTMLElement, position: "opening" | "initial" = "opening") {
  const mount = root.querySelector<HTMLElement>("[data-landing-demo]");
  if (!mount) return;
  const game = new Chess();
  if (position === "opening") for (const move of ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6"]) game.move(move);
  const squares = document.createDocumentFragment();
  for (let rank = 8; rank >= 1; rank--) {
    for (const file of "abcdefgh") {
      const algebraic = (file + rank) as Square;
      const light = ((file.charCodeAt(0) - 97) + rank) % 2 === 1;
      const cell = document.createElement("div");
      cell.className = "cedar-public-board-square " + (light ? "light" : "dark") +
        (position === "opening" && (algebraic === "a7" || algebraic === "a6") ? " last" : "");
      cell.dataset.square = algebraic;
      cell.title = algebraic;
      const piece = game.get(algebraic);
      if (piece) {
        const color: PieceColor = piece.color === "w" ? "white" : "black";
        const item = document.createElement("div");
        item.className = "cedar-public-piece";
        item.innerHTML = renderFlatPiece(color, roleMap[piece.type]);
        cell.append(item);
      }
      squares.append(cell);
    }
  }
  mount.replaceChildren(squares);
}

const esc = (input: string) =>
  input.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");

export function publicNav(page: "home" | "login" | "signup" | "staff" | "recovery") {
  const staff = page === "staff";
  return '<header class="cedar-public-header">' +
    '<details class="cedar-mobile-menu"><summary aria-label="Open navigation">☰ <span>Menu</span></summary><nav aria-label="Cedar menu"><a href="/"' + (page === "home" ? ' aria-current="page"' : '') + '>Home</a><a href="/features">Features</a><a href="/play">Play chess</a><a href="/coach">AI Coach</a><a href="/analysis">Game analysis</a><a href="/learn">Learn chess</a><a href="/plans">Plans and pricing</a><a href="/?mode=hub&amp;tab=billing">Account &amp; billing</a><a href="/about">About</a><a href="/help">Help Center</a><a href="/status">Service status</a></nav></details>' +
    '<a class="cedar-public-brand" href="/" aria-label="Cedar Chess home">' +
      '<span class="cedar-public-brand-mark" aria-hidden="true">♞</span>' +
      '<span><strong>Cedar Chess</strong><small>PLAY · LEARN · IMPROVE</small></span></a>' +
    '<nav class="cedar-public-links" aria-label="Main navigation">' +
      '<a href="/"' + (page === "home" ? ' aria-current="page"' : '') + '>Home</a>' +
      '<a href="/features">Features</a><a href="/play">Play</a><a href="/coach">AI Coach</a>' +
      '<a href="/learn">Learn</a><a href="/plans">Plans</a><a href="/about">About</a>' +
    '</nav>' +
    '<div class="cedar-public-auth-actions">' +
      (staff ? '<span class="cedar-public-staff-label">Secure staff sign-in</span>' :
        '<a class="cedar-public-signin' + (page === "login" ? ' active' : '') + '" href="/login"' +
          (page === "login" ? ' aria-current="page"' : '') + '>Log in</a>' +
        '<a class="cedar-public-signup' + (page === "signup" ? ' active' : '') + '" href="/signup"' +
          (page === "signup" ? ' aria-current="page"' : '') + '>Sign up</a>') +
    '</div></header>';
}

export { siteFooter };

/**
 * A real public homepage, not an authentication form with toggled fields.
 * Marketing copy describes built features, not unlaunched premium services.
 */
export function renderPublicLanding(root: HTMLElement) {
  document.title = "Cedar Chess | Play, learn and improve";
  root.innerHTML = [
    '<main id="content" class="cedar-public-site cedar-public-landing">',
    '<a class="cedar-skip" href="#features">Skip to features</a>', publicNav("home"),
    '<section class="cedar-public-hero" id="home">',
      '<div class="cedar-public-hero-copy">',
        '<span class="cedar-public-eyebrow"><span class="cedar-live-dot"></span> YOUR BOARD. YOUR NEXT MOVE.</span>',
        '<h1>Play better chess.<br><em>Every single day.</em></h1>',
        '<p>Challenge Cedar Chess, study your real games, and improve one move at a time. A focused chess experience with an optional AI coaching space when you want to go deeper.</p>',
        '<div class="cedar-public-hero-actions">',
          '<a href="/signup" class="cedar-public-primary">Create free account <span aria-hidden="true">↗</span></a>',
          '<a href="/login" class="cedar-public-secondary">I already have an account</a>',
        '</div>',
        '<div class="cedar-public-benefits" aria-label="Cedar Chess highlights">',
          '<span>✓ Stockfish-backed play</span>',
          '<span>✓ Save and review games</span>',
          '<span>✓ Play as White or Black</span>',
        '</div>',
      '</div>',
      '<div class="cedar-public-visual">',
        '<div class="cedar-public-board-preview" data-landing-demo aria-label="Cedar chessboard opening demonstration">',
          '<span class="cedar-public-board-placeholder">♞</span>',
        '</div>',
        '<div class="cedar-public-visual-foot">',
          '<span class="cedar-public-preview-dot"></span> A real chessboard, not just a conversation',
          '<span class="cedar-public-preview-note">Scalable 2D · All devices</span>',
        '</div>',
      '</div>',
    '</section>',
    '<section id="features" class="cedar-public-section">',
      '<div class="cedar-public-section-intro"><span class="cedar-public-eyebrow">BUILT AROUND THE GAME</span>',
        '<h2>Everything you need to keep improving.</h2>',
        '<p>Play first. Understand your games next. Use the coach only when you need it.</p></div>',
      '<div class="cedar-public-feature-grid">',
        '<article class="cedar-public-feature"><div class="cedar-feature-icon">♜</div><h3>Challenge Cedar AI</h3><p>Choose your difficulty and piece color. Play on the normal Cedar chessboard with a Stockfish 19-backed opponent.</p><a class="cedar-feature-link" href="/play">Explore play</a></article>',
        '<article class="cedar-public-feature"><div class="cedar-feature-icon blue">♘</div><h3>Optional Coach Arena</h3><p>Explore moves, import completed games and get guided chess explanations. Enhanced AI and voice features launch separately.</p><a class="cedar-feature-link" href="/coach">Explore Coach Arena</a></article>',
        '<article class="cedar-public-feature"><div class="cedar-feature-icon">▤</div><h3>Your own game library</h3><p>Keep your completed matches and imported PGNs together, then open a saved game for deeper review.</p><a class="cedar-feature-link" href="/analysis">Learn about analysis</a></article>',
        '<article class="cedar-public-feature"><div class="cedar-feature-icon blue">◈</div><h3>Track real progress</h3><p>See your saved game results, train with personal goals and keep account, credits and privacy settings in one place.</p><a class="cedar-feature-link" href="/learn">Browse learning guides</a></article>',
      '</div>',
    '</section>',
    '<section id="how-it-works" class="cedar-public-section cedar-public-steps-section">',
      '<div class="cedar-public-section-intro"><span class="cedar-public-eyebrow">SIMPLE TO GET STARTED</span>',
        '<h2>Three moves to your next match.</h2></div>',
      '<div class="cedar-public-step-grid">',
        '<div><span class="cedar-public-step-number">01</span><h3>Create your player account</h3><p>Register with your name, email and password. Then sign in securely.</p></div>',
        '<div><span class="cedar-public-step-number">02</span><h3>Set up your game</h3><p>Pick a difficulty and play as White or Black on the real chessboard.</p></div>',
        '<div><span class="cedar-public-step-number">03</span><h3>Review and improve</h3><p>Save finished games, track results and optionally explore Coach Arena.</p></div>',
      '</div>',
    '</section>',
    '<section id="plans" class="cedar-public-section cedar-public-plan-section">',
      '<div><span class="cedar-public-eyebrow">ACCESS THAT MAKES SENSE</span><h2>Chess first. Coaching when you want it.</h2>',
        '<p>Normal Cedar chess is free. Lite, Advanced and Master describe coaching access levels; premium checkout is not enabled until plans and providers are verified.</p></div>',
      '<div class="cedar-public-plan-preview"><strong>Start with Cedar Play</strong><span>Free chess and your own game history</span>',
        '<a href="/signup" class="cedar-public-primary">Join Cedar free</a></div>',
    '</section>',
    '<section class="cedar-public-section cedar-public-learning"><div class="cedar-public-section-intro"><span class="cedar-public-eyebrow">LEARN AT YOUR PACE</span><h2>Build stronger chess habits.</h2><p>Read a guide, practise a position, and review the choices you made.</p></div><div class="cedar-public-learning-links"><a href="/rules">Chess rules</a><a href="/openings">Openings</a><a href="/tactics">Tactics</a><a href="/strategy">Strategy</a><a href="/endgames">Endgames</a><a href="/calculation">Calculation</a></div></section>',
    '<section class="cedar-public-section cedar-public-study-path"><div class="cedar-public-section-intro"><span class="cedar-public-eyebrow">A PRACTICAL STUDY ROUTINE</span><h2>Make every match a lesson.</h2><p>Improve by studying one decision at a time rather than simply playing more games.</p></div><div class="cedar-public-step-grid"><article><h3>Before the game</h3><p>Choose one goal: develop your pieces, keep your king safe, or check for tactical threats before every move.</p></article><article><h3>During the game</h3><p>Look for checks, captures and threats on both sides. Compare two candidate moves before deciding.</p></article><article><h3>After the game</h3><p>Replay a critical position, identify what you missed and save a practice goal for your next match.</p></article></div><a class="cedar-public-secondary" href="/calculation">Practise calculation</a> <a class="cedar-public-secondary" href="/analysis">Review a game</a></section>',
    '<section class="cedar-public-section cedar-public-updates"><h2>From the first move to Coach Arena</h2><p>Follow Cedar’s development history from May 2026. Upcoming neural voice and enhanced coaching features are listed separately from recorded milestones.</p><a class="cedar-public-secondary" href="/changelog">Changelog &amp; release notes</a> <a class="cedar-public-secondary" href="/roadmap">Roadmap</a></section>',
    '<section id="contact" class="cedar-public-contact">',
      '<div><span class="cedar-public-eyebrow">LET’S KEEP IMPROVING</span><h2>Questions about Cedar?</h2>',
      '<p>Explore the project or report an issue. Do not share passwords, account details or bank references in public issues.</p></div>',
      '<a href="/feedback" class="cedar-public-secondary">Contact &amp; feedback</a>',
    '</section>',
    siteFooter,
    '</main>'
  ].join("");
  renderBoardPreview(root);
  document.dispatchEvent(new Event('cedar:public-landing'));
}

export function renderPublicAuth(root: HTMLElement, options: {
  mode: PublicAuthMode;
  staff: boolean;
  playerName: string;
  error: string;
  notice: string;
}) {
  const { mode, staff } = options;
  const signup = mode === "signup" && !staff;
  document.title = (staff ? "Staff sign in" : signup ? "Create account" : "Log in") + " | Cedar Chess";
  root.innerHTML = [
    '<main id="content" class="cedar-public-site cedar-auth-page" data-auth-page="' + (staff ? "staff" : mode) + '">',
    publicNav(staff ? "staff" : mode),
    '<div class="cedar-public-auth-layout">',
      '<section class="cedar-public-auth-intro">',
        '<span class="cedar-public-eyebrow">♞ CEDAR CHESS</span>',
        '<h1>' + (staff ? 'Secure staff access.' : signup ? 'Every grandmaster starts somewhere.' : 'Welcome back to your board.') + '</h1>',
        '<p>' + (staff ?
          'Continue with your authorized Cedar account. Administrative permissions are verified on the server for each staff action.' :
          signup ?
            'Create your player account and start enjoying real chess, saved games and personal practice goals.' :
            'Pick up where you left off. Your games, progress and optional coaching are ready when you are.') +
        '</p>',
        '<div class="cedar-public-auth-points">',
          '<div><span>♜</span><strong>Real chess comes first</strong><small>Engine-backed games on an actual board.</small></div>',
          '<div><span>◈</span><strong>Make your progress count</strong><small>Saved matches and personal training goals.</small></div>',
          '<div><span>♘</span><strong>Learn at your own pace</strong><small>Optional guided review in Coach Arena.</small></div>',
        '</div>',
        '<a class="cedar-public-auth-home" href="/">← Back to the Cedar homepage</a>',
      '</section>',
      '<section class="cedar-public-auth-card" aria-labelledby="cedar-auth-title">',
        '<div class="cedar-public-auth-heading">',
          '<span>' + (staff ? 'STAFF LOGIN' : signup ? 'FREE ACCOUNT' : 'PLAYER LOGIN') + '</span>',
          '<h2 id="cedar-auth-title">' + (staff ? 'Verify staff access' : signup ? 'Create your account' : 'Log in to Cedar Chess') + '</h2>',
          '<p>' + (signup ? 'Already have an account? <a href="/login">Log in instead</a>' :
            staff ? 'Only previously appointed Cedar staff can access this area.' :
              'New to Cedar? <a href="/signup">Create your free account</a>') + '</p>',
        '</div>',
        '<form id="cedar-auth-form" class="cedar-public-auth-form">',
          '<label for="auth-player-name">' + (signup ? 'Player name' : 'Player name or email') + '</label>',
          '<input id="auth-player-name" class="cedar-public-input" type="text" maxlength="254" autocomplete="username" ' +
             'placeholder="' + (signup ? 'Choose a player name' : 'Your player name or email') + '" ' +
             'value="' + esc(options.playerName) + '" required />',
          signup ? '<label for="auth-email">Email address</label>' +
            '<input id="auth-email" class="cedar-public-input" type="email" maxlength="254" autocomplete="email" ' +
            'placeholder="you@example.com" required />' : '',
          '<label for="auth-password">Password</label>',
          '<input id="auth-password" class="cedar-public-input" type="password" ' +
            'autocomplete="' + (signup ? 'new-password' : 'current-password') + '" ' +
            'minlength="' + (signup ? '8' : '6') + '" required placeholder="' + (signup ? 'At least 8 characters' : 'Enter your password') + '" />',
          signup ? '<label for="auth-confirm-password">Confirm password</label>' +
            '<input id="auth-confirm-password" class="cedar-public-input" type="password" autocomplete="new-password" ' +
            'minlength="8" required placeholder="Confirm your password" />' : '',
          !signup ? '<div class="cedar-public-form-help"><a href="/forgot-password" id="auth-forgot">Forgot password?</a></div>' : '',
          options.error ? '<p class="cedar-public-auth-error" role="alert">' + esc(options.error) + '</p>' : '',
          options.notice ? '<p class="cedar-public-auth-success" role="status">' + esc(options.notice) + '</p>' : '',
          '<button class="cedar-public-form-submit" id="auth-submit" type="submit">' +
             (staff ? 'Verify staff access' : signup ? 'Create free account' : 'Log in') + '</button>',
        '</form>',
        '<p class="cedar-public-auth-footnote">' + (staff ?
          'Public signup cannot create staff access. Owners grant roles to existing accounts only.' :
          signup ? 'Use a real email so you can confirm and recover your account later.' :
          '') + '</p>',
      '</section>',
    '</div>',
    siteFooter,
    '</main>'
  ].join("");
}

export function renderPublicRecovery(root: HTMLElement, options: {
  stage: "forgot" | "reset";
}) {
  const isReset = options.stage === "reset";
  document.title = (isReset ? "Reset password" : "Forgot password") + " | Cedar Chess";
  root.innerHTML = [
    '<main id="content" class="cedar-public-site cedar-auth-page">',
    publicNav("recovery"),
    '<div class="cedar-public-auth-layout">',
      '<section class="cedar-public-auth-intro">',
        '<span class="cedar-public-eyebrow">♞ CEDAR CHESS</span>',
        '<h1>' + (isReset ? 'Secure your next match.' : 'Recover your player account.') + '</h1>',
        '<p>' + (isReset ?
          'Your recovery link has been verified. Choose a fresh password for your Cedar Chess account.' :
          "We'll email you a secure link to set a new password. You must have access to your registered personal inbox.") + '</p>',
        '<div class="cedar-public-auth-points">',
          '<div><span>✉</span><strong>Personal email required</strong><small>Recovery links are sent only to verified personal addresses.</small></div>',
          '<div><span>◈</span><strong>Your games stay safe</strong><small>Saved matches and study notes remain intact during recovery.</small></div>',
        '</div>',
        '<a class="cedar-public-auth-home" href="/login">← Back to login</a>',
      '</section>',
      '<section class="cedar-public-auth-card" aria-labelledby="cedar-recovery-title">',
        '<div class="cedar-public-auth-heading">',
          '<span>' + (isReset ? 'VERIFIED RECOVERY LINK' : 'PASSWORD RECOVERY') + '</span>',
          '<h2 id="cedar-recovery-title">' + (isReset ? 'Set a new password' : 'Reset it by email') + '</h2>',
          '<p>' + (isReset ?
            'Use at least eight characters. You will sign in again with the new password afterwards.' :
            'Enter the real email address linked to your account. A player name cannot receive a recovery message.') + '</p>',
        '</div>',
        isReset ?
          '<form id="finish-recovery-form" class="cedar-public-auth-form">' +
            '<label for="recovery-new-password">New password</label>' +
            '<input id="recovery-new-password" class="cedar-public-input" type="password" minlength="8" autocomplete="new-password" required placeholder="At least 8 characters" />' +
            '<label for="recovery-confirm-password">Confirm password</label>' +
            '<input id="recovery-confirm-password" class="cedar-public-input" type="password" minlength="8" autocomplete="new-password" required placeholder="Confirm new password" />' +
            '<p class="cedar-public-auth-error" id="recovery-finish-status" role="status" aria-live="polite" hidden></p>' +
            '<button class="cedar-public-form-submit" type="submit">Save new password</button>' +
          '</form>' :
          '<form id="forgot-password-form" class="cedar-public-auth-form">' +
            '<label for="recovery-email">Account email</label>' +
            '<input id="recovery-email" class="cedar-public-input" type="email" maxlength="254" placeholder="you@example.com" autocomplete="email" required />' +
            '<p class="cedar-public-auth-error" id="recovery-request-status" role="status" aria-live="polite" hidden></p>' +
            '<button class="cedar-public-form-submit" type="submit">Email me a reset link</button>' +
          '</form>',
        !isReset ?
          '<p class="cedar-public-auth-footnote">Existing name-only accounts without a verified personal email need account support to recover access.</p>' +
          '<button class="cedar-public-secondary" id="recovery-back" type="button" style="width:100%;margin-top:12px">← Back to login</button>' : '',
      '</section>',
    '</div>',
    siteFooter,
    '</main>'
  ].join("");
}
