import {coachSpeechText} from "./coachPresentation";
type RecognizedAlternative = { transcript: string };
type RecognitionResult = ArrayLike<RecognizedAlternative> & { isFinal?: boolean };
type RecognitionEvent = { results: ArrayLike<RecognitionResult>; resultIndex?: number };
type RecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort?(): void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => RecognitionLike;
  webkitSpeechRecognition?: new () => RecognitionLike;
};

/** Browser speech recognition and interruptible playback. Recognition is owned
 * by an explicitly started session, not individual chess moves or TTS turns.
 * Full duplex and echo cancellation are browser-dependent, not guaranteed.
 */
const words=(text:string)=>coachSpeechText(text).toLowerCase().replace(/[^a-z0-9 ]/g," ").trim().split(/\s+/).filter(Boolean);
export function isPlaybackEcho(transcript:string,reply:string):boolean {
  const heard=words(transcript),said=words(reply);
  if(!heard.length||!said.length)return false;
  if((" "+said.join(" ")+" ").includes(" "+heard.join(" ")+" "))return true;
  const known=new Set(said);
  return heard.length>=3&&heard.filter(word=>known.has(word)).length/heard.length>=.8;
}
export const isStopPhrase=(text:string)=>/^(?:(?:cedar|hey cedar)\s+)?(?:stop|wait|hold on|pause|one second|just a moment|hang on)(?:\s+(?:please|cedar|a second|for a second))?[.!? ]*$/i.test(text.trim());
export class CoachLiveVoice {
  private recognition: RecognitionLike | null = null;
  private enabled = false;
  private listening = false;
  private thinking = false;
  private speaking = false;
  private restartTimer: number | null = null;
  private failures = 0;
  private turn: AbortController | null = null;
  private epoch = 0;
  private playbackText="";
  private lastPlaybackAt=0;
  private lastRecognitionStart=0;
  private rapidEnds=0;
  private lastFinal="";
  private lastFinalAt=0;

  constructor(
    private readonly onTranscript: (text: string, signal?: AbortSignal) => Promise<void>,
    private readonly onStatus: (text: string, active: boolean) => void,
    private readonly neural?: ()=>((text:string,signal:AbortSignal)=>Promise<void>)|null,
    private readonly onInterrupt?: ()=>void
  ) {}

  get active(): boolean { return this.enabled; }
  get turnInProgress(): boolean { return this.thinking || this.speaking; }

  get supported(): boolean {
    const w = window as SpeechWindow;
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition) &&
      "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
  }

  start(): boolean {
    if (this.enabled) return true;
    if (!this.supported) {
      this.onStatus("Live Talk is unsupported in this browser. Use the text chat instead.", false);
      return false;
    }
    this.enabled = true;
    this.failures = 0;this.rapidEnds=0;this.lastFinal="";this.lastFinalAt=0;
    this.playbackText="";this.lastPlaybackAt=0;
    this.listen();
    return true;
  }

  stop(): void {
    this.epoch++;
    this.turn?.abort();
    this.turn=null;
    this.enabled = false;
    this.thinking = false;
    this.speaking = false;
    this.listening = false;
    if (this.restartTimer !== null) window.clearTimeout(this.restartTimer);
    this.restartTimer = null;
    const recognition = this.recognition;
    this.recognition = null;
    if (recognition) {
      recognition.onend = null;
      recognition.onerror = null;
      recognition.onresult = null;
      try { if(recognition.abort)recognition.abort();else recognition.stop(); } catch { /* Already inactive. */ }
    }
    window.speechSynthesis?.cancel();
    this.playbackText="";this.lastPlaybackAt=0;
    this.onStatus("Live Talk is off", false);
  }

  interrupt():void {
    if(!this.enabled)return;
    this.turn?.abort();this.turn=null;this.epoch++;
    window.speechSynthesis?.cancel();this.thinking=false;this.speaking=false;
    this.lastPlaybackAt=Date.now();
    this.onInterrupt?.();
    this.onStatus(this.listening?"Listening · go ahead":"Microphone reconnecting",true);
    this.queueListen();
  }

  /** Keep recognition alive while playback runs. A distinct final transcript
   * can interrupt the current turn. Never stop/start capture just to speak. */
  speakReply(text: string): void {
    if (!this.enabled) return;
    this.thinking = false;
    if (!text.trim()) { this.queueListen(); return; }
    this.turn?.abort();this.turn=new AbortController();
    const signal=this.turn.signal;const epoch=++this.epoch;
    window.speechSynthesis?.cancel();
    this.playbackText=coachSpeechText(text);this.lastPlaybackAt=Date.now();
    const synth=this.neural?.();
    this.speaking=true;
    if(synth){
      this.onStatus("Preparing voice…",true);
      const current=()=>this.enabled&&epoch===this.epoch&&!signal.aborted;
      const done=()=>{if(current())this.finishSpeaking();};
      void synth(text,signal).then(done,error=>{
        if(!current())return;
        if(error?.played===true){
          this.onStatus("Voice stopped early · complete reply is in chat",true);
          this.speaking=false;this.lastPlaybackAt=Date.now();this.queueListen();
        }else this.speakBrowser(text,epoch);
      });
      return;
    }
    this.speakBrowser(text,epoch);
  }
  /** A streaming answer shares the existing recognition turn. Do not abort
   * the model request when the first audio segment begins. */
  beginProgressive():{signal:AbortSignal;segment:(text:string)=>void;finish:()=>void}|null {
    if(!this.enabled)return null;
    if(!this.turn||this.turn.signal.aborted)this.turn=new AbortController();
    const signal=this.turn.signal,epoch=this.epoch;
    const current=()=>this.enabled&&this.epoch===epoch&&!signal.aborted;
    this.thinking=false;this.speaking=true;
    this.onStatus("Preparing voice…",true);
    return {signal,segment:text=>{if(!current())return;this.playbackText=coachSpeechText(text);this.lastPlaybackAt=Date.now();},finish:()=>{if(current())this.finishSpeaking();}};
  }
  private finishSpeaking(){
    this.speaking=false;this.lastPlaybackAt=Date.now();
    this.onStatus(this.listening?"Listening · go ahead":"Microphone reconnecting",true);
    this.queueListen();
  }
  private speakBrowser(text:string,epoch:number):void {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(coachSpeechText(text));
    utterance.lang = "en-US";
    utterance.rate = 1.02;
    const voices = window.speechSynthesis.getVoices();
    const preferred = voices.find(v => /^en/i.test(v.lang) &&
      /samantha|jenny|aria|zira|victoria|female|ava/i.test(v.name));
    utterance.voice = preferred || voices.find(v => /^en/i.test(v.lang)) || null;
    this.speaking = true;
    this.onStatus("Preparing device voice…", true);
    utterance.onstart=()=>{if(this.enabled&&epoch===this.epoch)this.onStatus("Speaking · device speech fallback",true);};
    const done = () => {
      if (!this.enabled || epoch!==this.epoch) return;
      this.finishSpeaking();
    };
    utterance.onend = done;
    utterance.onerror = done;
    try { window.speechSynthesis.speak(utterance); }
    catch { done(); }
  }

  private queueListen(): void {
    if (!this.enabled || this.listening || this.restartTimer!==null) return;
    // Mobile recognizers may close themselves after each utterance. Reconnect
    // only on that lifecycle event, with bounded backoff; never on a move.
    const delay=Math.min(4000,750*Math.pow(2,Math.min(3,this.rapidEnds)));
    this.restartTimer = window.setTimeout(() => {
      this.restartTimer = null;
      this.listen();
    }, delay);
  }

  private listen(): void {
    if (!this.enabled || this.listening) return;
    const browser = window as SpeechWindow;
    const Factory = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!Factory) { this.stop(); return; }
    const r = this.recognition??new Factory();
    this.recognition = r;
    r.lang = "en-US";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = event => {
      if (!this.enabled || this.recognition!==r) return;
      const from = event.resultIndex ?? 0;
      for (let i = from; i < event.results.length; i++) {
        const result = event.results[i];
        if (!result)continue;
        if(result.isFinal===false){const partial=result[0]?.transcript?.trim()||"";if((this.speaking||this.thinking)&&isStopPhrase(partial)&&!isPlaybackEcho(partial,this.playbackText))this.interrupt();continue;}
        const spoken=result[0]?.transcript?.trim();if(!spoken)continue;
        const now=Date.now(),normalized=words(spoken).join(" ");
        if(!normalized||(normalized===this.lastFinal&&now-this.lastFinalAt<1400))continue;
        const echoRisk=this.speaking||now-this.lastPlaybackAt<1200;
        // Heuristic echo guard, not acoustic echo cancellation. Short or
        // echoed fragments during playback must not start paid AI turns.
        if(echoRisk&&(isPlaybackEcho(spoken,this.playbackText)||(!isStopPhrase(spoken)&&words(spoken).length<3)))continue;
        this.lastFinal=normalized;this.lastFinalAt=now;this.failures=0;this.rapidEnds=0;
        if(isStopPhrase(spoken)){this.interrupt();return;}
        this.interrupt();
        this.thinking=true;this.onStatus("Thinking about your question…",true);
        this.turn=new AbortController();
        const signal=this.turn.signal,epoch=++this.epoch;
        void this.onTranscript(spoken,signal).then(()=>{
          if(signal.aborted||epoch!==this.epoch||!this.enabled)return;
          this.thinking=false;this.onStatus(this.listening?"Listening · go ahead":"Microphone reconnecting",true);this.queueListen();
        }).catch(()=>{
          if(signal.aborted||epoch!==this.epoch||!this.enabled)return;
          this.thinking=false;this.speakReply("I couldn't complete that response. Try again.");
        });
        return;
      }
    };
    r.onerror = event => {
      if(this.recognition!==r||!this.enabled)return;
      const error=event?.error||"";
      if(error==="not-allowed"||error==="service-not-allowed"){
        this.stop();this.onStatus("Microphone permission was denied. Check browser permissions.",false);return;
      }
      if(error!=="no-speech")this.failures++;
      if(this.failures>=4){this.stop();this.onStatus("Live Talk paused after repeated recognition failures. Tap Start Live Talk to reconnect.",false);}
      // Wait for onend before restarting, rather than opening two recognizers.
    };
    r.onend = () => {
      if(this.recognition!==r||!this.enabled)return;
      this.listening=false;
      if(Date.now()-this.lastRecognitionStart<3500)this.rapidEnds++;
      else this.rapidEnds=0;
      if(this.rapidEnds>=4){
        this.stop();this.onStatus("Your browser repeatedly closed the microphone. Live Talk is paused; tap Start Live Talk to reconnect.",false);return;
      }
      if(!this.speaking&&!this.thinking)this.onStatus("Microphone reconnecting",true);
      this.queueListen();
    };
    try {
      this.lastRecognitionStart=Date.now();this.listening=true;r.start();
      if(this.enabled&&this.listening&&!this.thinking&&!this.speaking)this.onStatus("Listening · say your chess question",true);
    } catch {
      this.listening=false;this.failures++;
      if(this.failures>=4){this.stop();this.onStatus("Couldn't start voice recognition. Use text or tap Start Live Talk to retry.",false);}
      else this.queueListen();
    }
  }
}
