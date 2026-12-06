import "./styles.css";
import "./cedarTheme.css";
import {setSignedInInstall,refreshCedarInstall} from "./pwa/cedarInstall";
import { renderPublicLanding, renderPublicAuth, renderPublicRecovery, renderBoardPreview } from "./public/PublicPages";
import { mountCedarHub } from "./hub/CedarHub";
import { archiveCedarGame,completedCedarPgn } from "./coach/cedarGames";
import { mountCedarSupport } from "./support/CedarSupport";
import { getApiAuthHeaders } from "./auth/apiSession";
import { changeAccountEmail, changeAccountPassword, getAccountDetails } from "./auth/accountSettings";
import {
  getCurrentPlayer,
  completePlayerPasswordReset,
  requestPlayerPasswordReset,
  onPlayerSessionChange,
  signInPlayer,
  signOutPlayer,
  signUpPlayer,
  type PlayerIdentity
} from "./auth/playerAuth";
import {
  BOT_DIFFICULTIES,
  DEFAULT_DIFFICULTY,
  DIFFICULTY_CONFIG,
  getPersonalityForDifficulty,
  type BotDifficulty
} from "./ai/botPersonality";
import { ChessSoundboard } from "./audio/chessSounds";
import { AiMoveController } from "./game/aiMoveController";
import { ChessController } from "./game/ChessController";
import type { GamePieceState, MoveSummary, PieceColor, PieceRole, SquareId } from "./game/types";
import { FlatChessBoard } from "./render/FlatChessBoard";
import type {DragOffer} from "./render/pieceDrag";
import { Hud, type BoardPreferences } from "./ui/Hud";
import { isMobileChessDevice } from "./ui/deviceLayout";

declare global {
  interface Window {
    __WOODEN_CHESS_DEBUG__?: {
      controller: ChessController;
      aiController: AiMoveController;
      sync: () => void;
      syncAndRunBotTurn: () => Promise<void>;
    };
  }
}

const app = document.querySelector<HTMLDivElement>("#app");

if (!app) {
  throw new Error("App root was not found.");
}

const soundboard = new ChessSoundboard();
let selectedDifficulty: BotDifficulty = DEFAULT_DIFFICULTY;
let selectedPlayerColor: PieceColor = "white";
let playerName = "";
let activePlayer: PlayerIdentity | null = null;
const searchParams = new URLSearchParams(window.location.search);
let activeSessionCleanup: (() => void) | null = null;
let authListenerCleanup: (() => void) | null = null;
let authMode: "login" | "signup" = "login";
let authError = "";
let authNotice = "";
let passwordRecoveryAuthorized = false;
let signingOut=false;
const logoutCedar=async()=>{
 if(signingOut)return;
 signingOut=true;
 const buttons=Array.from(app.querySelectorAll<HTMLButtonElement>('button[data-cedar-logout]'));
 buttons.forEach(b=>b.disabled=true);
 try{await signOutPlayer();}catch{signingOut=false;buttons.forEach(b=>b.disabled=false);window.alert('Could not sign out. Please check your connection and try again.');return;}
 activePlayer=null;playerName="";passwordRecoveryAuthorized=false;setSignedInInstall(false);
 try{activeSessionCleanup?.();}finally{activeSessionCleanup=null;window.location.replace('/login');}
};

const escapeHtml = (value: string) =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");

const renderAuth = () => {
  setSignedInInstall(false);
  const pathname=window.location.pathname.replace(/\/+$/,"")||"/";
  const staffEntry=pathname==="/admin"||new URLSearchParams(window.location.search).get("mode")==="admin";
  const authQuery=new URLSearchParams(window.location.search);
  const requestedMode=authQuery.get("mode")||"";
  const requestedTab=authQuery.get("tab")||"overview";
  const hubTabs=["overview","billing","progress","library","privacy","notifications","rewards","help","training","connections","notebook"] as const;
  const safeTab=hubTabs.find(t=>t===requestedTab)||"overview";
  const membership=authQuery.get("membership")||"";
  const membershipQuery=["advanced_daily","advanced_weekly","master_daily","master_weekly"].includes(membership)?"?mode=support&membership="+membership:"";
  if(staffEntry || pathname==="/login")authMode="login";
  else if(pathname==="/signup")authMode="signup";
  activeSessionCleanup?.();activeSessionCleanup=null;
  document.body.classList.remove("game-mode");
  renderPublicAuth(app,{
    mode:authMode,staff:staffEntry,playerName,error:authError,notice:authNotice
  });

  const returnQuery=membershipQuery||(requestedMode==="hub"?"?mode=hub&tab="+safeTab:requestedMode==="support"?"?mode=support":["coach","coach-arena"].includes(requestedMode)?"?mode=coach-arena":"");
  if(returnQuery)for(const a of app.querySelectorAll<HTMLAnchorElement>('a[href="/login"],a[href="/signup"]'))a.href=a.getAttribute("href")+returnQuery;
  const nameInput=app.querySelector<HTMLInputElement>("#auth-player-name");
  const passwordInput=app.querySelector<HTMLInputElement>("#auth-password");
  const submitButton=app.querySelector<HTMLButtonElement>("#auth-submit");
  const form=app.querySelector<HTMLFormElement>("#cedar-auth-form");
  nameInput?.addEventListener("input",()=>{playerName=nameInput.value.trim();});
  app.querySelector<HTMLAnchorElement>("#auth-forgot")?.addEventListener("click",ev=>{
    ev.preventDefault();
    window.history.replaceState(null,"","/forgot-password");
    renderForgotPassword();
  });
  form?.addEventListener("submit",async event=>{
    event.preventDefault();
    if(!submitButton)return;
    const username=nameInput?.value.trim()||"";
    const password=passwordInput?.value||"";
    const signup=authMode==="signup"&&!staffEntry;
    const email=app.querySelector<HTMLInputElement>("#auth-email")?.value.trim()||"";
    const confirm=app.querySelector<HTMLInputElement>("#auth-confirm-password")?.value||"";
    if(!username||password.length<(signup?8:6)){
      authError="Enter a valid player name/email and a sufficiently long password.";
      renderAuth();return;
    }
    if(signup&&(password!==confirm||!email)){
      authError=password!==confirm?"Passwords do not match.":"A valid email is required.";
      renderAuth();return;
    }
    submitButton.disabled=true;
    submitButton.textContent=signup?"Creating account…":"Verifying account…";
    try{
      const signedIn=signup
        ? await signUpPlayer(username,password,email)
        : await signInPlayer(username,password);
      if(!signedIn){
        authMode="login";
        authError="";
        authNotice="Account created. Check your email for a confirmation link before signing in.";
        window.history.replaceState(null,"","/login"+returnQuery);
        renderAuth();return;
      }
      activePlayer=signedIn;
      authError="";authNotice="";
      playerName=signedIn.displayName;
      if(staffEntry)renderCedarAdmin();
      else if(membershipQuery||requestedMode==="support"){window.history.replaceState(null,"","/"+returnQuery);renderCedarSupport();}
      else if(requestedMode==="hub"){void renderCedarHub(safeTab);}
      else if(["coach","coach-arena"].includes(requestedMode)){void renderCoach();}
      else{
        window.history.replaceState(null,"","/");
        await loadCedarHome();
      }
    }catch(error){
      authError=error instanceof Error?error.message:"Authentication failed.";
      renderAuth();
    }
  });
};

const renderForgotPassword = () => {
  activeSessionCleanup?.();
  activeSessionCleanup = null;
  document.body.classList.remove("game-mode");
  renderPublicRecovery(app, { stage: "forgot" });

  document.querySelector<HTMLButtonElement>("#recovery-back")?.addEventListener("click", () => {
    window.history.replaceState(null, "", "/login");
    renderAuth();
  });
  document.querySelector<HTMLFormElement>("#forgot-password-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = document.querySelector<HTMLInputElement>("#recovery-email")?.value ?? "";
    const status = document.querySelector<HTMLElement>("#recovery-request-status");
    const button = document.querySelector<HTMLButtonElement>("#forgot-password-form button[type=submit]");
    if (button) button.disabled = true;
    if (status) {
      status.textContent = "";
      status.hidden = true;
      status.className = "cedar-public-auth-error";
    }
    try {
      await requestPlayerPasswordReset(email);
      if (status) {
        status.textContent = "If this address belongs to a Cedar Chess account, a reset email will arrive shortly. Check your inbox and spam folder.";
        status.className = "cedar-public-auth-success";
        status.hidden = false;
      }
    } catch (error) {
      if (status) {
        status.textContent = error instanceof Error ? error.message : "Unable to request a reset link.";
        status.className = "cedar-public-auth-error";
        status.hidden = false;
      }
    } finally {
      if (button) button.disabled = false;
    }
  });
};

const renderPasswordRecovery = () => {
  // Only PASSWORD_RECOVERY from Supabase Auth grants access to this screen.
  // The query parameter by itself must never authorize a password change.
  if (!passwordRecoveryAuthorized || !activePlayer) {
    renderForgotPassword();
    return;
  }
  activeSessionCleanup?.();
  activeSessionCleanup = null;
  document.body.classList.remove("game-mode");
  renderPublicRecovery(app, { stage: "reset" });

  document.querySelector<HTMLFormElement>("#finish-recovery-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!passwordRecoveryAuthorized) return;
    const password = document.querySelector<HTMLInputElement>("#recovery-new-password")?.value ?? "";
    const confirm = document.querySelector<HTMLInputElement>("#recovery-confirm-password")?.value ?? "";
    const status = document.querySelector<HTMLElement>("#recovery-finish-status");
    const button = document.querySelector<HTMLButtonElement>("#finish-recovery-form button[type=submit]");
    if (password !== confirm) {
      if (status) {
        status.textContent = "Passwords must match.";
        status.className = "cedar-public-auth-error";
        status.hidden = false;
      }
      return;
    }
    if (button) button.disabled = true;
    try {
      await completePlayerPasswordReset(password);
      passwordRecoveryAuthorized = false;
      await signOutPlayer();
      activePlayer = null;
      playerName = "";
      authMode = "login";
      authError = "";
      authNotice = "Password changed successfully. Sign in using your new password.";
      window.history.replaceState(null, "", "/login");
      renderAuth();
    } catch (error) {
      if (status) {
        status.textContent = error instanceof Error ? error.message : "Password reset failed.";
        status.className = "cedar-public-auth-error";
        status.hidden = false;
      }
      if (button) button.disabled = false;
    }
  });
};

type CedarAccessState = {
  siteRestricted:boolean;coachRestricted:boolean;
  siteReason:string|null;coachReason:string|null;
  siteExpiresAt:string|null;coachExpiresAt:string|null;
  adminRole:"owner"|"moderator"|"support"|null;
};

const readCedarAccess = async ():Promise<CedarAccessState> => {
  const headers=await getApiAuthHeaders();
  if(!headers.Authorization)throw Error("CEDAR_SESSION_EXPIRED");
  const response=await fetch("/api/cedar-access",{
    method:"GET",headers,cache:"no-store"
  });
  if(!response.ok)throw Error(response.status===401?"CEDAR_SESSION_EXPIRED":"CEDAR_ACCESS_UNAVAILABLE");
  const state=await response.json() as CedarAccessState;
  if(typeof state.siteRestricted!=="boolean"||typeof state.coachRestricted!=="boolean")throw Error("CEDAR_ACCESS_UNAVAILABLE");
  return state;
};
const renderCedarRestriction=(reason:string,expiry:string|null)=>{
  activeSessionCleanup?.();
  activeSessionCleanup=null;
  document.body.classList.remove("game-mode");
  document.title="Account access | Cedar Chess";
  app.innerHTML='<main class="cedar-public-site cedar-access-error"><section role="alert">'+
    '<span class="cedar-public-eyebrow">CEDAR CHESS · ACCOUNT ACCESS</span>'+
    '<h1>Access temporarily restricted</h1>'+
    '<p id="cedar-block-reason"></p>'+
    '<p id="cedar-block-expiry"></p>'+
    '<div class="cedar-access-actions"><button class="cedar-public-primary" id="cedar-block-support" type="button">Contact support</button>'+
    '<button class="cedar-public-secondary" id="cedar-block-logout" type="button" data-cedar-logout>Sign out</button></div></section></main>';
  app.querySelector<HTMLElement>("#cedar-block-reason")!.textContent=reason||
    "This account cannot currently use Cedar Chess.";
  app.querySelector<HTMLElement>("#cedar-block-expiry")!.textContent=expiry?
    "Restriction expires: "+new Date(expiry).toLocaleString() :
    "No automatic end time is currently shown.";
  app.querySelector<HTMLElement>("#cedar-block-support")!.addEventListener("click",renderCedarSupport);
  app.querySelector<HTMLElement>("#cedar-block-logout")!.addEventListener("click",()=>{
    void logoutCedar();
  });
};
const ensureCedarAccess=async (scope:"site"|"coach_arena")=>{
  try{
    const access=await readCedarAccess();
    if(access.siteRestricted){
      renderCedarRestriction(access.siteReason||"Site access is restricted.",access.siteExpiresAt);
      return false;
    }
    if(scope==="coach_arena"&&access.coachRestricted){
      renderCedarRestriction(access.coachReason||"Coach Arena access is restricted.",access.coachExpiresAt);
      return false;
    }
    if(activePlayer)setSignedInInstall(true);
    return true;
  }catch(error){
    setSignedInInstall(false);
    const expired=error instanceof Error&&error.message==="CEDAR_SESSION_EXPIRED";
    document.body.classList.remove("game-mode");
    app.innerHTML='<main class="cedar-public-site cedar-access-error"><section role="alert">'+
      '<span class="cedar-public-eyebrow">CEDAR CHESS · ACCOUNT ACCESS</span>'+
      '<h1>'+(expired?"Please sign in again":"Account verification unavailable")+'</h1>'+
      '<p>'+(expired?"Your session may have expired. Sign out and log in again.":"We could not verify your account at the moment. Your games have not been deleted. Access stays protected until verification succeeds.")+'</p>'+
      '<div class="cedar-access-actions"><button id="cedar-check-retry" class="cedar-public-primary" type="button">Retry</button>'+
      '<button id="cedar-check-logout" class="cedar-public-secondary" type="button">Sign out</button>'+
      '<a href="/help" class="cedar-public-secondary">Help Center</a><a href="/plans" class="cedar-public-secondary">Public plans</a></div></section></main>';
    app.querySelector<HTMLElement>("#cedar-check-retry")!.addEventListener("click",()=>window.location.reload());
    app.querySelector<HTMLElement>("#cedar-check-logout")!.addEventListener("click",()=>{
      void logoutCedar();
    });
    return false;
  }
};
const renderCedarSupport=()=>{
  activeSessionCleanup?.();activeSessionCleanup=null;
  if(!activePlayer){renderAuth();return;}
  document.body.classList.remove("game-mode");
  const membership=new URLSearchParams(window.location.search).get("membership")||"";
  const selected=["advanced_daily","advanced_weekly","master_daily","master_weekly"].includes(membership)?membership:"";
  window.history.replaceState(null,"","/app?mode=support"+(selected?"&membership="+selected:""));
  activeSessionCleanup=mountCedarSupport(app,()=>{
    activeSessionCleanup=null;
    window.history.replaceState(null,"","/");
    void loadCedarHome();
  },selected,()=>void logoutCedar());
};
const renderCedarAdmin=async()=>{
  activeSessionCleanup?.();activeSessionCleanup=null;
  if(!activePlayer){renderAuth();return;}
  document.body.classList.remove("game-mode");
  window.history.replaceState(null,"","/admin");
  const player=activePlayer;
  const currentView=app.firstElementChild;
  const {mountCedarAdmin}=await import("./admin/CedarAdmin");
  if(activePlayer!==player || app.firstElementChild!==currentView)return;
  activeSessionCleanup=mountCedarAdmin(app,()=>{
    activeSessionCleanup=null;
    window.history.replaceState(null,"","/");
    void loadCedarHome();
  },()=>void logoutCedar());
};
const renderCedarHub=async(tab:"overview"|"billing"|"progress"|"library"|"privacy"|"notifications"|"rewards"|"help"|"training"|"connections"|"notebook"="overview")=>{
  activeSessionCleanup?.();activeSessionCleanup=null;
  if(!activePlayer){renderAuth();return;}
  if(!(await ensureCedarAccess("site")))return;
  const player=activePlayer;
  document.body.classList.remove("game-mode");
  window.history.replaceState(null,"","/app?mode=hub&tab="+tab);
  const leaveHub=()=>{
    activeSessionCleanup?.();
    activeSessionCleanup=null;
  };
  activeSessionCleanup=mountCedarHub(app,{
    userId:player.id,
    onBack:()=>{leaveHub();void loadCedarHome();},
    onCoach:()=>{leaveHub();void renderCoach();},
    onSupport:()=>{leaveHub();renderCedarSupport();},
    onAccount:()=>{leaveHub();void renderAccountSettings();},
    onLogout:()=>void logoutCedar()
  },tab);
};
const loadCedarHome=async()=>{
  if(!activePlayer){renderAuth();return;}
  if(!(await ensureCedarAccess("site")))return;
  renderMenu();
};

const renderCoach = async () => {
  activeSessionCleanup?.();
  activeSessionCleanup = null;
  if (!activePlayer) { renderAuth(); return; }
  if (!(await ensureCedarAccess("coach_arena"))) return;
  const player=activePlayer;
  const currentView=app.firstElementChild;
  const {mountCoachClassroom}=await import("./coach/CoachClassroom");
  if(activePlayer!==player || app.firstElementChild!==currentView)return;
  window.history.replaceState(null, "", "/app?mode=coach-arena");
  activeSessionCleanup = mountCoachClassroom(app, activePlayer.displayName, activePlayer.id, () => {
    activeSessionCleanup = null;
    window.history.replaceState(null, "", "/");
    void loadCedarHome();
  },()=>void logoutCedar());
};

const renderMenu = () => {
  document.title = "Match setup | Cedar Chess";
  activeSessionCleanup?.();
  activeSessionCleanup = null;
  if (!activePlayer) {
    renderAuth();
    return;
  }
  playerName = activePlayer.displayName;
  window.history.replaceState(null,"","/app");
  document.body.classList.remove("game-mode");
  app.innerHTML = `
    <main class="menu-shell cedar-public-home">
      <header class="cedar-signed-in-header">
        <div class="cedar-signed-in-brand" aria-label="Cedar Chess">
          <span class="cedar-signed-in-mark" aria-hidden="true">♞</span>
          <span><strong>Cedar Chess</strong><small>PLAY · TRAIN · IMPROVE</small></span>
        </div>
        <nav class="cedar-signed-in-links" aria-label="Main chess navigation">
          <a href="#cedar-match-panel">Play</a>
          <button id="cedar-top-coach" type="button">Coach Arena</button>
          <button id="cedar-top-dashboard" type="button">Dashboard</button>
          <button id="cedar-top-help" type="button">Help</button>
        </nav>
        <div class="cedar-signed-in-player" aria-label="Signed in as ${escapeHtml(activePlayer.displayName)}">
          <span aria-hidden="true">${escapeHtml(activePlayer.displayName.charAt(0).toUpperCase())}</span>
          <strong>${escapeHtml(activePlayer.displayName)}</strong>
          <button id="cedar-top-logout" type="button" data-cedar-logout>Sign out</button>
        </div>
      </header>
      <section class="menu-hero">
        <div class="brand-mark" aria-hidden="true">
          <div class="brand-emblem">
            <span></span>
            <span></span>
            <span></span>
            <span></span>
          </div>
          <div class="brand-copy">
          <p class="eyebrow">Cedar Chess</p>
            <strong>${escapeHtml(activePlayer.displayName)}</strong>
          </div>
        </div>
        <h1>Chess is better when every move has purpose.</h1>
        <p class="lede">
          Challenge Cedar's chess engine, improve through real game analysis, and explore
          optional coaching when you want a deeper lesson. Your board stays at the centre of everything.
        </p>
        <div class="menu-notes">
          <div class="menu-chip"><span>Board</span><strong>High-resolution 2D board</strong></div>
          <div class="menu-chip"><span>Audio</span><strong>Classic move and capture sounds</strong></div>
          <div class="menu-chip"><span>Opponent</span><strong>Single-player vs AI</strong></div>
        </div>
        <div class="cedar-home-chess-preview">
          <div class="cedar-home-preview-head">
            <strong>Your chessboard</strong>
            <span>Starting position · White to move</span>
          </div>
          <div class="cedar-home-preview-board" data-landing-demo aria-label="Static Cedar Chess opening board"></div>
        </div>
      </section>
      <aside class="menu-panel" id="cedar-match-panel">
        <div class="hero-status">
          <span class="hero-label">Match setup</span>
          <strong>Set the match once, then go straight into play.</strong>
          <p>Set your difficulty here, then head straight into the match.</p>
        </div>
        <label class="select-block">
          <span>Name</span>
          <input id="menu-player-name" class="menu-input" type="text" maxlength="20" placeholder="Name" value="${escapeHtml(playerName)}" />
        </label>
        <label class="select-block">
          <span>Difficulty</span>
          <select id="menu-difficulty">
            ${BOT_DIFFICULTIES.map(
              (difficulty) =>
                `<option value="${difficulty}" ${difficulty === selectedDifficulty ? "selected" : ""}>${difficulty}</option>`
            ).join("")}
          </select>
        </label>
        <fieldset class="select-block cedar-side-fieldset" aria-label="Choose your pieces">
          <legend>Play as</legend>
          <div class="cedar-side-options">
            <label class="cedar-side-option"><input type="radio" name="player-color" value="white" ${selectedPlayerColor === "white" ? "checked" : ""} /> ♔ White</label>
            <label class="cedar-side-option"><input type="radio" name="player-color" value="black" ${selectedPlayerColor === "black" ? "checked" : ""} /> ♚ Black</label>
          </div>
        </fieldset>
        <div class="difficulty-note">
          <span>Current challenge</span>
          <strong>${selectedDifficulty}</strong>
          <p>${difficultyDescription(selectedDifficulty)}</p>
        </div>
        <div class="hero-status compact">
          <span class="hero-label">Game clock · 15+0 rapid</span>
          <strong>15:00 per player, for the whole game</strong>
          <p>Each clock counts down only while that side is to move. No reset after each move and no increment.</p>
        </div>
        <button class="start-button" id="start-match" type="button">Start game</button>
        <button class="start-button" id="start-coach" type="button">✦ Enter Coach Arena</button>
        <div class="cedar-home-actions" role="navigation" aria-label="Cedar account and tools">
          <button class="account-link-button" id="open-cedar-hub" type="button">My Dashboard</button>
          <button class="account-link-button" id="open-cedar-progress" type="button">Progress &amp; Training</button>
          <button class="account-link-button" id="open-cedar-billing" type="button">Billing &amp; Credits</button>
          <button class="account-link-button" id="open-cedar-library" type="button">Game Library</button>
          <button class="account-link-button" id="open-cedar-support" type="button">Help &amp; Support</button>
          <button class="account-link-button" data-cedar-install type="button" hidden>Install Cedar Chess</button>
        </div>
        <p id="cedar-install-status" role="status" aria-live="polite"></p>
        <button class="account-link-button" id="open-cedar-admin" type="button" hidden>♜ Cedar Administration</button>
        <button class="account-link-button" id="open-account-settings" type="button">♔ Account settings · Change email or password</button>
      </aside>
    </main>
  `;

  refreshCedarInstall();renderBoardPreview(app, "initial");
  document.querySelector<HTMLButtonElement>("#cedar-top-coach")?.addEventListener("click",()=>{
    void renderCoach();
  });
  document.querySelector<HTMLButtonElement>("#cedar-top-dashboard")?.addEventListener("click",()=>{
    void renderCedarHub("overview");
  });
  document.querySelector<HTMLButtonElement>("#cedar-top-help")?.addEventListener("click",renderCedarSupport);
  app.querySelector<HTMLButtonElement>("#cedar-top-logout")?.addEventListener("click",()=>void logoutCedar());

  const difficultySelect = document.querySelector<HTMLSelectElement>("#menu-difficulty");
  const playerNameInput = document.querySelector<HTMLInputElement>("#menu-player-name");
  const difficultyNote = document.querySelector<HTMLElement>(".difficulty-note");
  const startButton = document.querySelector<HTMLButtonElement>("#start-match");

  difficultySelect?.addEventListener("change", () => {
    selectedDifficulty = difficultySelect.value as BotDifficulty;
    if (difficultyNote) {
      difficultyNote.innerHTML = `
        <span>Current challenge</span>
        <strong>${selectedDifficulty}</strong>
        <p>${difficultyDescription(selectedDifficulty)}</p>
      `;
    }
  });

  document.querySelectorAll<HTMLInputElement>('input[name="player-color"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      if (radio.checked) selectedPlayerColor = radio.value === "black" ? "black" : "white";
    });
  });

  playerNameInput?.addEventListener("input", () => {
    playerName = playerNameInput.value.trim();
  });

  document.querySelector<HTMLButtonElement>("#open-account-settings")?.addEventListener("click", () => {
    void renderAccountSettings();
  });

  document.querySelector<HTMLButtonElement>("#start-coach")?.addEventListener("click", () => {
    void renderCoach();
  });
  document.querySelector<HTMLButtonElement>("#open-cedar-support")?.addEventListener("click", renderCedarSupport);
  for(const [id,tab] of [
    ["open-cedar-hub","overview"],["open-cedar-progress","progress"],
    ["open-cedar-billing","billing"],["open-cedar-library","library"]
  ] as const){
    document.querySelector<HTMLButtonElement>("#"+id)?.addEventListener("click",()=>{
      void renderCedarHub(tab);
    });
  }
  const adminButton = document.querySelector<HTMLButtonElement>("#open-cedar-admin");
  adminButton?.addEventListener("click",renderCedarAdmin);
  void (async()=>{
    try{
      const headers=await getApiAuthHeaders();
      const result=await fetch("/api/cedar-admin-access",{headers,cache:"no-store"});
      if(!result.ok)return;
      const access=await result.json() as {allowed:boolean};
      if(access.allowed&&adminButton&&document.contains(adminButton))
        adminButton.hidden=false;
    }catch { /* No role, no admin menu. */ }
  })();

  startButton?.addEventListener("click", () => {
    playerName = playerNameInput?.value.trim() || activePlayer?.displayName || "Guest";
    soundboard.prime();
    void startGame();
  });
};

const renderAccountSettings = async () => {
  activeSessionCleanup?.();
  activeSessionCleanup = null;
  const accountId = activePlayer?.id;
  if (!accountId) {
    renderAuth();
    return;
  }

  let details: Awaited<ReturnType<typeof getAccountDetails>>;
  try {
    details = await getAccountDetails();
  } catch {
    renderAuth();
    return;
  }
  if (!activePlayer || activePlayer.id !== accountId) {
    return;
  }

  document.body.classList.remove("game-mode");
  document.title="Account settings | Cedar Chess";
  app.innerHTML = `
    <main class="menu-shell cedar-public-home account-shell">
      <header class="cedar-signed-in-header">
        <div class="cedar-signed-in-brand" aria-label="Cedar Chess">
          <span class="cedar-signed-in-mark" aria-hidden="true">♞</span>
          <span><strong>Cedar Chess</strong><small>ACCOUNT SECURITY</small></span>
        </div>
        <div class="cedar-signed-in-player" aria-label="Signed in as ${escapeHtml(activePlayer.displayName)}">
          <span aria-hidden="true">${escapeHtml(activePlayer.displayName.charAt(0).toUpperCase())}</span>
          <strong>${escapeHtml(activePlayer.displayName)}</strong>
          <button class="account-link-button" id="account-back" type="button">← Back to menu</button>
          <button id="account-logout" type="button" data-cedar-logout>Sign out</button>
        </div>
      </header>
      <section class="menu-hero account-hero">
        <div class="brand-mark"><div class="brand-emblem" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
          <div class="brand-copy"><p class="eyebrow">Cedar Chess</p><strong>Account security</strong></div></div>
        <h1>Make your next move secure.</h1>
        <p class="lede">Manage the login details for <strong>${escapeHtml(activePlayer.displayName)}</strong> without leaving Cedar Chess.</p>
        <div class="hero-status account-overview">
          <span class="hero-label">Current email</span>
          <strong id="account-email-display"></strong>
          <p>${details.hasPersonalEmail ? "Email updates may require confirmation at your old and new addresses." : "This is a legacy player-name account. Linking a personal email may require additional verification depending on your account security settings."}</p>
        </div>
      </section>
      <aside class="menu-panel account-panel">
        <div class="hero-status compact">
          <span class="hero-label">Email address</span>
          <strong>Change your login email</strong>
          <p>Verify your current password. Your new email may need confirmation before it takes effect. Once changed, sign in with your new email.</p>
        </div>
        <form class="account-form" id="change-email-form">
          <label class="select-block"><span>New email</span><input class="menu-input" id="settings-new-email" type="email" autocomplete="email" maxlength="254" placeholder="you@example.com" required /></label>
          <label class="select-block"><span>Current password</span><input class="menu-input" id="settings-email-password" type="password" autocomplete="current-password" required /></label>
          <p class="account-message" id="email-change-status" role="status" aria-live="polite"></p>
          <button class="start-button" type="submit">Update email</button>
        </form>
        <div class="hero-status compact">
          <span class="hero-label">Password</span>
          <strong>Choose a new password</strong>
          <p>Enter your current password, then a new password with at least eight characters.</p>
        </div>
        <form class="account-form" id="change-password-form">
          <label class="select-block"><span>Current password</span><input class="menu-input" id="settings-old-password" type="password" autocomplete="current-password" required /></label>
          <label class="select-block"><span>New password</span><input class="menu-input" id="settings-new-password" type="password" minlength="8" autocomplete="new-password" required /></label>
          <label class="select-block"><span>Confirm new password</span><input class="menu-input" id="settings-confirm-password" type="password" minlength="8" autocomplete="new-password" required /></label>
          <p class="account-message" id="password-change-status" role="status" aria-live="polite"></p>
          <button class="start-button" type="submit">Update password</button>
        </form>
      </aside>
    </main>
  `;

  const emailDisplay = document.querySelector<HTMLElement>("#account-email-display");
  if (emailDisplay) {
    emailDisplay.textContent = details.hasPersonalEmail ? details.email : "No personal email linked";
  }
  document.querySelector<HTMLButtonElement>("#account-back")?.addEventListener("click", renderMenu);
  app.querySelector<HTMLButtonElement>("#account-logout")?.addEventListener("click",()=>void logoutCedar());
  const report = (id: string, message: string, success: boolean) => {
    const status = document.getElementById(id);
    if (status) {
      status.textContent = message;
      status.classList.toggle("is-success", success);
    }
  };

  document.querySelector<HTMLFormElement>("#change-email-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = document.querySelector<HTMLInputElement>("#settings-new-email")?.value ?? "";
    const currentPassword = document.querySelector<HTMLInputElement>("#settings-email-password")?.value ?? "";
    const button = document.querySelector<HTMLButtonElement>("#change-email-form button[type=submit]");
    if (button) button.disabled = true;
    report("email-change-status", "", false);
    try {
      await changeAccountEmail(email, currentPassword);
      report("email-change-status", "Request sent. Follow the verification instructions in your email. Your current address remains active until the change is approved.", true);
      const passwordField = document.querySelector<HTMLInputElement>("#settings-email-password");
      if (passwordField) passwordField.value = "";
    } catch (error) {
      report("email-change-status", error instanceof Error ? error.message : "Could not update email.", false);
    } finally {
      if (button) button.disabled = false;
    }
  });

  document.querySelector<HTMLFormElement>("#change-password-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const oldPassword = document.querySelector<HTMLInputElement>("#settings-old-password")?.value ?? "";
    const newPassword = document.querySelector<HTMLInputElement>("#settings-new-password")?.value ?? "";
    const confirmation = document.querySelector<HTMLInputElement>("#settings-confirm-password")?.value ?? "";
    if (newPassword !== confirmation) {
      report("password-change-status", "The new passwords do not match.", false);
      return;
    }
    const button = document.querySelector<HTMLButtonElement>("#change-password-form button[type=submit]");
    if (button) button.disabled = true;
    report("password-change-status", "", false);
    try {
      await changeAccountPassword(oldPassword, newPassword);
      document.querySelector<HTMLFormElement>("#change-password-form")?.reset();
      report("password-change-status", "Password updated successfully.", true);
    } catch (error) {
      report("password-change-status", error instanceof Error ? error.message : "Could not change password.", false);
    } finally {
      if (button) button.disabled = false;
    }
  });
};

const difficultyDescription = (difficulty: BotDifficulty) => {
  switch (difficulty) {
    case "Easy":
      return "Very forgiving and light pressure.";
    case "Normal":
      return "Balanced and solid.";
    case "Hard":
      return "Sharper and more consistent.";
    case "Boss Mode":
      return "Strong, aggressive, and punishing.";
    case "Nightmare Mode":
      return "Extremely hard with heavy tactical pressure.";
    case "Impossible":
      return "Final boss chess. Choose White or Black; both sides have a full 15-minute rapid clock.";
  }
};

type BoardRenderer = {
  loadScene: () => Promise<{ pieceCount: number; squareCount: number }>;
  setSquareSelectHandler: (handler: (square: SquareId) => void) => void;
  setDragOfferHandler?: (handler:(from:SquareId)=>DragOffer|null)=>void;
  syncBoardState: (pieces: GamePieceState[], animateMove: MoveSummary | null) => void;
  highlightSquares: (
    selected: SquareId | null,
    legalTargets: SquareId[],
    captureTargets: SquareId[],
    lastMove: MoveSummary | null,
    checkedKingSquare?: SquareId | null
  ) => void;
  cycleCameraPreset: (lastMove: MoveSummary | null) => void;
  flipBoard?: () => void;
  setCameraPreset?: (preset: "perspective" | "top-down") => void;
  setPlayerColor?: (color: PieceColor) => void;
  setPremoveHighlights?: (from: SquareId | null, to: SquareId | null) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  dispose: () => void;
};

const pieceColorLabel = (color: PieceColor) => (color === "white" ? "White" : "Black");

const winnerLabel = (winner: "player" | "ai", playerNameValue: string, color: PieceColor) =>
  winner === "player" ? `${playerNameValue} (${pieceColorLabel(color)})` : `AI (${pieceColorLabel(color)})`;

const formatMatchHistoryStatus = (
  statusText: string,
  playerNameValue: string,
  playerColorValue: PieceColor,
  botColorValue: PieceColor,
  timedOutColor: PieceColor | null
) => {
  if (timedOutColor) {
    const winner = timedOutColor === playerColorValue ? "ai" : "player";
    const winnerColor = winner === "player" ? playerColorValue : botColorValue;
    return `${winnerLabel(winner, playerNameValue, winnerColor)} wins on time.`;
  }

  const normalized = statusText.toLowerCase();

  if (normalized.includes("checkmate")) {
    const winnerColor: PieceColor = normalized.startsWith("white wins") ? "white" : "black";
    const winner = winnerColor === playerColorValue ? "player" : "ai";
    return `${winnerLabel(winner, playerNameValue, winnerColor)} wins by checkmate.`;
  }

  if (normalized.includes("stalemate")) {
    return `Draw by stalemate between ${playerNameValue} (${pieceColorLabel(playerColorValue)}) and AI (${pieceColorLabel(botColorValue)}).`;
  }

  if (normalized.includes("repetition")) {
    return `Draw by repetition between ${playerNameValue} (${pieceColorLabel(playerColorValue)}) and AI (${pieceColorLabel(botColorValue)}).`;
  }

  if (normalized.includes("insufficient material")) {
    return `Draw by insufficient material between ${playerNameValue} (${pieceColorLabel(playerColorValue)}) and AI (${pieceColorLabel(botColorValue)}).`;
  }

  if (normalized.startsWith("draw")) {
    return `Draw between ${playerNameValue} (${pieceColorLabel(playerColorValue)}) and AI (${pieceColorLabel(botColorValue)}).`;
  }

  return statusText;
};

const renderGameShell = () => {
  document.title = "Play chess | Cedar Chess";
  app.innerHTML = `
    <main class="play-shell cedar-2d-match">
      <div class="space-stage" id="board-stage"></div>
      <aside class="play-hud" id="hud-root"></aside>
    </main>
  `;
};

async function createMatchBoard(stage: HTMLElement): Promise<BoardRenderer> {
  // One precise, scalable vector board on every device. Legacy 3D source
  // remains in the repository for historical reference, not in match startup.
  return new FlatChessBoard(stage);
}

const startGame = async () => {
  if (!activePlayer) {
    renderAuth();
    return;
  }
  if (!(await ensureCedarAccess("site"))) return;

  document.body.classList.add("game-mode");
  renderGameShell();

  const boardStage = document.querySelector<HTMLElement>("#board-stage");
  const hudRoot = document.querySelector<HTMLElement>("#hud-root");

  if (!boardStage || !hudRoot) {
    throw new Error("Required game UI nodes were not found.");
  }

  const matchPlayerId = activePlayer.id;
  const playerColor: PieceColor = selectedPlayerColor;
  const chessScene = await createMatchBoard(boardStage);
  if(activePlayer?.id!==matchPlayerId || !boardStage.isConnected){
    chessScene.dispose();
    return;
  }
  const controller = new ChessController();
  const aiController = new AiMoveController(controller, {
    playerColor,
    botColor: playerColor === "white" ? "black" : "white"
  });
  const hud = new Hud(hudRoot);
  // The player's own pieces are always nearest the controls, including
  // Impossible mode where the human is Black and Stockfish starts as White.
  chessScene.setPlayerColor?.(playerColor);
  let lastAudibleMoveCount = 0;
  let lastAlertSignature = "";
  const baseClockMs = DIFFICULTY_CONFIG[selectedDifficulty].clockSeconds * 1000;
  const remainingMs: Record<PieceColor, number> = {
    white: baseClockMs,
    black: baseClockMs
  };
  let timedOutSide: PieceColor | null = null;
  let lastTickAt = performance.now();
  let activeTurnColor: PieceColor = controller.getSnapshot().currentTurn;
  let recordedOutcomeSignature = "";
  let archiveGameKey = crypto.randomUUID();
  const botColor: PieceColor = playerColor === "white" ? "black" : "white";
  let sessionActive = true;
  let clockStarted = false;
  const compactLayout = isMobileChessDevice();
  let externalResult: string | null = null;
  let reviewPly: number | null = null;
  let premoveSelected: SquareId | null = null;
  let queuedPremove: { from: SquareId; to: SquareId } | null = null;

  aiController.setPlayerIdentity(activePlayer.id, playerName);
  aiController.setDifficulty(selectedDifficulty);
  aiController.setPersonality(getPersonalityForDifficulty(selectedDifficulty).id);
  aiController.setTurnGuard(() => timedOutSide === null && externalResult === null);
  aiController.setClockState(
    remainingMs[playerColor],
    remainingMs[playerColor === "white" ? "black" : "white"],
    timedOutSide
  );
  aiController.reset();
  void aiController.hydrateAdaptiveMemory();

  const advanceClock = () => {
    if (!sessionActive || !clockStarted) return;

    const snapshot = controller.getSnapshot();
    const now = performance.now();
    const delta = Math.max(0, now - lastTickAt);
    lastTickAt = now;

    // Rapid 15+0: time carries across moves. Charge the previous mover
    // before switching clocks. Promotion choices remain on the active clock.
    // Calling this during a completed move (sync) also makes tab suspension
    // and asynchronous AI moves fair when animation frames are throttled.
    if (!snapshot.gameOver && !timedOutSide && !externalResult) {
      remainingMs[activeTurnColor] = Math.max(0, remainingMs[activeTurnColor] - delta);
      if (remainingMs[activeTurnColor] <= 0) {
        timedOutSide = activeTurnColor;
      } else {
        activeTurnColor = snapshot.currentTurn;
      }
    }
  };

  const tickClock = () => {
    if (!sessionActive) return;
    advanceClock();
    aiController.setClockState(
      remainingMs[playerColor],
      remainingMs[botColor],
      timedOutSide
    );
    if (sessionActive) window.requestAnimationFrame(tickClock);
  };

  const sync = () => {
    advanceClock();
    const snapshot = controller.getSnapshot();
    const preferences = hud.getPreferences();
    const premoveTargets = premoveSelected
      ? controller.getPremoveTargets(premoveSelected, playerColor)
      : [];
    const displayTargets = premoveSelected ? premoveTargets : snapshot.legalTargets;
    const selectedForDisplay = premoveSelected ?? snapshot.selectedSquare;
    const selectedPiece = selectedForDisplay
      ? snapshot.pieces.find((piece) => !piece.captured && piece.square === selectedForDisplay) ?? null
      : null;
    const captureTargets =
      selectedPiece === null
        ? []
        : displayTargets.filter((target) =>
            snapshot.pieces.some(
              (piece) =>
                !piece.captured && piece.square === target && piece.color !== selectedPiece.color
            )
          );

    if (snapshot.moveCount > lastAudibleMoveCount && snapshot.lastMoveSoundCue) {
      if (preferences.sounds) soundboard.playCue(snapshot.lastMoveSoundCue);
      lastAudibleMoveCount = snapshot.moveCount;
    }

    if (snapshot.moveCount === 0) {
      lastAudibleMoveCount = 0;
      lastAlertSignature = "";
    }

    const nextAlertSignature = `${snapshot.moveCount}:${snapshot.statusText}:${snapshot.inCheck}:${snapshot.gameOver}`;
    if (nextAlertSignature !== lastAlertSignature) {
      if (timedOutSide) {
      } else if (snapshot.gameOver) {
        if (snapshot.statusText.toLowerCase().includes("checkmate")) {
          if (preferences.sounds) soundboard.playCue("checkmate");
        } else if (snapshot.statusText.toLowerCase().includes("stalemate")) {
          if (preferences.sounds) soundboard.playCue("stalemate");
        }
      } else if (snapshot.inCheck && snapshot.moveCount > 0) {
        if (preferences.sounds) soundboard.playCue("check");
      }

      lastAlertSignature = nextAlertSignature;
    }

    if (timedOutSide || snapshot.gameOver || externalResult) {
      const outcomeSignature = `${snapshot.moveCount}:${snapshot.statusText}:${timedOutSide ?? "none"}:${externalResult ?? ""}`;
      const historyStatusText = externalResult ?? formatMatchHistoryStatus(
        snapshot.statusText,
        playerName,
        playerColor,
        botColor,
        timedOutSide
      );
      if (outcomeSignature !== recordedOutcomeSignature) {
        if (externalResult) {
          aiController.recordMatchOutcome("win", outcomeSignature);
          aiController.recordMatchHistory("win", snapshot.moveCount, externalResult, outcomeSignature);
        } else if (timedOutSide) {
          aiController.recordMatchOutcome(timedOutSide === playerColor ? "win" : "loss", outcomeSignature);
          aiController.recordMatchHistory(
            timedOutSide === playerColor ? "win" : "loss",
            snapshot.moveCount,
            historyStatusText,
            outcomeSignature
          );
        } else if (snapshot.statusText.toLowerCase().startsWith("draw")) {
          aiController.recordMatchOutcome("draw", outcomeSignature);
          aiController.recordMatchHistory("draw", snapshot.moveCount, historyStatusText, outcomeSignature);
        } else if (snapshot.statusText.startsWith("White wins")) {
          const result = botColor === "white" ? "win" : "loss";
          aiController.recordMatchOutcome(result, outcomeSignature);
          aiController.recordMatchHistory(result, snapshot.moveCount, historyStatusText, outcomeSignature);
        } else if (snapshot.statusText.startsWith("Black wins")) {
          const result = botColor === "black" ? "win" : "loss";
          aiController.recordMatchOutcome(result, outcomeSignature);
          aiController.recordMatchHistory(result, snapshot.moveCount, historyStatusText, outcomeSignature);
        }

        if (snapshot.moveCount > 0) {
          const humanResult: "win" | "loss" | "draw" =
            externalResult ? "loss" :
            timedOutSide ? (timedOutSide === playerColor ? "loss" : "win") :
            snapshot.statusText.toLowerCase().startsWith("draw") ? "draw" :
            snapshot.statusText.startsWith("White wins") ? (playerColor === "white" ? "win" : "loss") :
            snapshot.statusText.startsWith("Black wins") ? (playerColor === "black" ? "win" : "loss") :
            "draw";
          void archiveCedarGame({
            playerId: matchPlayerId,
            playerName,
            gameKey: archiveGameKey,
            pgn: controller.getPgn(),
            playerColor,
            difficulty: selectedDifficulty,
            humanResult,
            moveCount: snapshot.moveCount,
            statusText: historyStatusText
          });
        }
        recordedOutcomeSignature = outcomeSignature;
      }
    }

    const reviewing = reviewPly !== null;
    const board = reviewPly === null ? snapshot : controller.getReplaySnapshot(reviewPly);
    chessScene.syncBoardState(board.pieces, reviewing ? null : snapshot.lastMove);
    chessScene.highlightSquares(
      reviewing ? null : selectedForDisplay,
      reviewing || !preferences.legalMoves ? [] : displayTargets,
      reviewing || !preferences.legalMoves ? [] : captureTargets,
      preferences.highlights ? board.lastMove : null,
      board.checkedKingSquare
    );
    chessScene.setPremoveHighlights?.(reviewing ? null : queuedPremove?.from ?? null, reviewing ? null : queuedPremove?.to ?? null);
    boardStage.classList.toggle("cedar-hide-coordinates", !preferences.coordinates);
    boardStage.classList.toggle("cedar-hide-highlights", !preferences.highlights);
    hud.renderStatus(snapshot, aiController.getState(), compactLayout, {
      history: controller.getMoveHistory(),
      reviewPly,
      premove: queuedPremove,
      selectingPremove: premoveSelected,
      externalResult
    });
  };

  aiController.setStateListener(sync);

  const syncAndRunBotTurn = async () => {
    if (!sessionActive || externalResult || timedOutSide) return;
    sync();
    const moved = await aiController.maybeRunBotTurn();
    if (!sessionActive) return;
    if (moved) {
      if (!queuedPremove && premoveSelected) premoveSelected = null;
      sync();
    }

    // A premove is attempted only AFTER the AI turn finishes. The move
    // is strictly checked against the new real chess position, and
    // cancelled if Stockfish changed the board in an unexpected way.
    if (moved && queuedPremove && !externalResult && !timedOutSide) {
      const premove = queuedPremove;
      queuedPremove = null;
      premoveSelected = null;
      if (controller.getSnapshot().currentTurn === playerColor &&
          controller.hasLegalMove(premove.from, premove.to)) {
        const destination = controller.resolveCastleDestination(premove.from, premove.to) ?? premove.to;
        const pawn = controller.getSnapshot().pieces.find(p => !p.captured && p.square === premove.from);
        const promoting = pawn?.role === "pawn" && (destination.endsWith("8") || destination.endsWith("1"));
        const made = controller.applyUciMove(`${premove.from}${destination}${promoting ? "q" : ""}`);
        if (made) {
          remainingMs[playerColor] = Math.max(0, remainingMs[playerColor] - 100);
          if (remainingMs[playerColor] <= 0) timedOutSide = playerColor;
          if (!timedOutSide) aiController.reactToPlayerMove();
          sync();
          if (!timedOutSide) void syncAndRunBotTurn();
          return;
        }
      }
      sync();
    }
  };

  hud.bindReset(() => {
    controller.resetGame();
    archiveGameKey = crypto.randomUUID();
    aiController.reset();
    hud.resetForNewMatch();
    reviewPly = null;
    queuedPremove = null;
    premoveSelected = null;
    externalResult = null;
    chessScene.setPlayerColor?.(playerColor);
    lastAudibleMoveCount = 0;
    remainingMs.white = baseClockMs;
    remainingMs.black = baseClockMs;
    timedOutSide = null;
    activeTurnColor = controller.getSnapshot().currentTurn;
    lastTickAt = performance.now();
    recordedOutcomeSignature = "";
    aiController.setClockState(
      remainingMs[playerColor],
      remainingMs[playerColor === "white" ? "black" : "white"],
      timedOutSide
    );
    sync();

    if (controller.getSnapshot().currentTurn === botColor) {
      void syncAndRunBotTurn();
    }
  });

  hud.bindPromotion((role: PieceRole) => {
    if (externalResult || timedOutSide) return;
    const moved = controller.promotePiece(role);
    sync();
    if (moved) {
      aiController.reactToPlayerMove();
      void syncAndRunBotTurn();
    }
  });

  hud.bindUndo(() => {
    // AI work is invalidated by reset; an old engine result cannot play after undo.
    if (controller.getSnapshot().gameOver || timedOutSide || externalResult) return;
    const moves = controller.getMoveHistoryUci();
    const lastPlayerPly = moves.length - (controller.getSnapshot().currentTurn === playerColor ? 2 : 1);
    if (lastPlayerPly < 0) return;
    if (!controller.takeBack(moves.length - lastPlayerPly)) return;
    aiController.reset();
    reviewPly = null;
    queuedPremove = null;
    premoveSelected = null;
    recordedOutcomeSignature = "";
    activeTurnColor = controller.getSnapshot().currentTurn;
    lastTickAt = performance.now();
    sync();
  });

  hud.bindReplay((ply) => {
    reviewPly = ply;
    // Do not commit a queued move while the user is inspecting history.
    // A live game clock keeps running independently of this view.
    if (ply !== null) {
      queuedPremove = null;
      premoveSelected = null;
    }
    sync();
  });

  hud.bindResign(() => {
    if (externalResult || timedOutSide || controller.getSnapshot().gameOver) return;
    externalResult = `${playerName} resigned. AI wins.`;
    queuedPremove = null;
    premoveSelected = null;
    reviewPly = null;
    sync();
  });

  hud.bindCancelPremove(() => {
    queuedPremove = null;
    premoveSelected = null;
    sync();
  });

  hud.bindPreference((key: keyof BoardPreferences, enabled) => {
    if (key === "premoves" && !enabled) {
      queuedPremove = null;
      premoveSelected = null;
    }
    sync();
  });

  hud.bindCoachReview(()=>{
    const snapshot=controller.getSnapshot();
    if(!sessionActive||activePlayer?.id!==matchPlayerId||!snapshot.moveCount||!(snapshot.gameOver||timedOutSide||externalResult))return;
    const result=externalResult?"loss":timedOutSide?(timedOutSide===playerColor?"loss":"win"):snapshot.statusText.toLowerCase().startsWith("draw")?"draw":snapshot.statusText.startsWith("White wins")?(playerColor==="white"?"win":"loss"):snapshot.statusText.startsWith("Black wins")?(playerColor==="black"?"win":"loss"):"draw";
    try{const pgn=completedCedarPgn(controller.getPgn(),playerName,playerColor,result,selectedDifficulty);sessionStorage.setItem("cedar:postmatch-review:"+matchPlayerId,JSON.stringify({pgn,side:playerColor}));void renderCoach();}
    catch{window.alert("Could not open this completed match. Use Save PGN and import it in Coach Arena.");}
  });
  hud.bindCopyPgn(() => {
    const pgn = controller.getPgn() || "*";
    void navigator.clipboard.writeText(pgn).catch(() => {
      const textarea = document.createElement("textarea");
      textarea.value = pgn;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      textarea.remove();
    });
  });

  hud.bindDownloadPgn(() => {
    const data = new Blob([controller.getPgn() || "*"], { type: "application/x-chess-pgn" });
    const url = URL.createObjectURL(data);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "cedar-chess-game.pgn";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  });

  hud.bindCycleCamera(() => {
    if (chessScene.flipBoard) chessScene.flipBoard();
    else chessScene.cycleCameraPreset(controller.getSnapshot().lastMove);
  });

  hud.bindCameraView((view) => {
    chessScene.setCameraPreset?.(view);
  });

  hud.bindZoomIn(() => {
    chessScene.zoomIn();
  });

  hud.bindZoomOut(() => {
    chessScene.zoomOut();
  });

  hud.bindBackToMenu(() => {
    renderMenu();
  });
  hud.bindLogout(()=>{if(window.confirm("Sign out? Your current match will end."))void logoutCedar();});

  chessScene.setDragOfferHandler?.(from=>{
    const before=controller.getSnapshot();
    const blocked=()=>!sessionActive||!!timedOutSide||!!externalResult||reviewPly!==null;
    if(blocked()||before.gameOver||before.pendingPromotion||!before.pieces.some(p=>!p.captured&&p.square===from&&p.color===playerColor))return null;
    const ownTurn=before.currentTurn===playerColor;
    if(ownTurn&&!aiController.canPlayerInteract()||!ownTurn&&!hud.getPreferences().premoves)return null;
    const targets=ownTurn?controller.dragTargets(from):controller.getPremoveTargets(from,playerColor);
    if(!ownTurn)for(const corner of ["a1","h1","a8","h8"] as SquareId[]){const dest=controller.resolveCastleDestination(from,corner);if(dest&&targets.includes(dest))targets.push(corner);}
    return {targets,drop:raw=>{
      const to=raw as SquareId,now=controller.getSnapshot();
      if(blocked()||now.gameOver||now.pendingPromotion||now.moveCount!==before.moveCount||now.currentTurn!==before.currentTurn||!now.pieces.some(p=>!p.captured&&p.square===from&&p.color===playerColor))return;
      if(ownTurn){
        if(!aiController.canPlayerInteract()||!controller.hasLegalMove(from,to))return;
        queuedPremove=null;premoveSelected=null;
        const moved=controller.dragMove(from,to);
        if(moved)aiController.reactToPlayerMove();sync();if(moved)void syncAndRunBotTurn();
      }else if(hud.getPreferences().premoves){
        const dest=controller.resolveCastleDestination(from,to)??to;
        if(controller.getPremoveTargets(from,playerColor).includes(dest)){queuedPremove={from,to:dest};premoveSelected=null;sync();}
      }
    }};
  });
  chessScene.setSquareSelectHandler((square) => {
    const snapshot = controller.getSnapshot();
    if (!sessionActive || timedOutSide || externalResult || snapshot.gameOver ||
        reviewPly !== null || snapshot.pendingPromotion) return;

    if (snapshot.currentTurn === playerColor && aiController.canPlayerInteract()) {
      queuedPremove = null;
      premoveSelected = null;
      const moved = controller.selectSquare(square);
      if (moved) aiController.reactToPlayerMove();
      sync();
      if (moved) void syncAndRunBotTurn();
      return;
    }

    if (snapshot.currentTurn !== playerColor && hud.getPreferences().premoves) {
      const ownPiece = snapshot.pieces.find(p => !p.captured && p.square === square && p.color === playerColor);
      if (premoveSelected) {
        const from = premoveSelected;
        const destination = controller.resolveCastleDestination(from, square) ?? square;
        const targets = controller.getPremoveTargets(from, playerColor);
        if (targets.includes(destination)) {
          queuedPremove = { from, to: destination };
          premoveSelected = null;
          sync();
          return;
        }
      }
      premoveSelected = ownPiece ? square : null;
      queuedPremove = null;
      sync();
    }
  });

  try {
    await chessScene.loadScene();
    clockStarted = true;
    lastTickAt = performance.now();
    sync();
    window.requestAnimationFrame(tickClock);
    if (controller.getSnapshot().currentTurn === (playerColor === "white" ? "black" : "white")) {
      void syncAndRunBotTurn();
    }

    if (import.meta.env.DEV) {
      window.__WOODEN_CHESS_DEBUG__ = {
        controller,
        aiController,
        sync,
        syncAndRunBotTurn
      };
    }

    activeSessionCleanup = () => {
      if (!sessionActive) {
        return;
      }

      sessionActive = false;
      aiController.dispose();
      chessScene.dispose();
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    hudRoot.innerHTML = `<div class="top-hud"><div class="turn-badge"><span class="hero-label">Runtime error</span><strong>Scene initialization failed</strong><p>${message}</p></div></div>`;
    console.error(error);
  }
};

const initApp = async () => {
  authListenerCleanup?.();
  authListenerCleanup = onPlayerSessionChange((event, session) => {
    activePlayer = session?.user
      ? {
          id: session.user.id,
          username:
            typeof session.user.user_metadata.username === "string" && session.user.user_metadata.username.length > 0
              ? session.user.user_metadata.username
              : session.user.email?.split("@")[0] ?? "player",
          displayName:
            typeof session.user.user_metadata.display_name === "string" &&
            session.user.user_metadata.display_name.length > 0
              ? session.user.user_metadata.display_name
              : typeof session.user.user_metadata.username === "string" &&
                  session.user.user_metadata.username.length > 0
                ? session.user.user_metadata.username
                : "Player"
        }
      : null;

    if(event==="SIGNED_OUT"&&!signingOut){setSignedInInstall(false);queueMicrotask(()=>{try{activeSessionCleanup?.();}finally{activeSessionCleanup=null;window.location.replace("/login");}});return;}
    if (event === "PASSWORD_RECOVERY" && activePlayer) {
      passwordRecoveryAuthorized = true;
      renderPasswordRecovery();
    }
  });

  activePlayer = await getCurrentPlayer();

  if (passwordRecoveryAuthorized) {
    renderPasswordRecovery();
    return;
  }

  if(window.location.pathname==="/forgot-password"||window.location.pathname==="/reset-password"){
    renderForgotPassword();return;
  }

  if (searchParams.get("reset-password") === "1") {
    renderForgotPassword();
    return;
  }

  if (searchParams.get("autostart") === "1" && activePlayer) {
    soundboard.prime();
    await startGame();
    return;
  }

  if (activePlayer) {
    const mode=window.location.pathname==="/admin"?"admin":searchParams.get("mode");
    if(window.location.pathname==="/login"||window.location.pathname==="/signup"){
      const membership=searchParams.get("membership")||"";
      window.history.replaceState(null,"","/"+(mode==="support"&&["advanced_daily","advanced_weekly","master_daily","master_weekly"].includes(membership)?"?mode=support&membership="+membership:""));
    }
    if(mode==="support")renderCedarSupport();
    else if(mode==="hub"){
      const tab=searchParams.get("tab")||"overview";
      const supported=["overview","billing","progress","library","privacy","notifications","rewards","help","training","connections","notebook"];
      void renderCedarHub((supported.includes(tab)?tab:"overview") as "overview");
    }
    else if(mode==="admin")renderCedarAdmin();
    else if(["coach","coach-arena"].includes(mode??""))void renderCoach();
    else await loadCedarHome();
    return;
  }

  const publicPath=window.location.pathname.replace(/\/+$/,"")||"/";
  if(publicPath==="/app"||publicPath==="/login"||publicPath==="/signup"||publicPath==="/admin"||
     searchParams.get("mode")==="admin"||searchParams.get("mode")==="hub"||
     ["coach","coach-arena"].includes(searchParams.get("mode")||"")||searchParams.get("mode")==="support"){
    renderAuth();
  }else{
    renderPublicLanding(app);
  }
};

void initApp();
