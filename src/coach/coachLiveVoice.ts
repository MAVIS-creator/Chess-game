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
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => RecognitionLike;
  webkitSpeechRecognition?: new () => RecognitionLike;
};

/**
 * Live Talk preview: browser recognition + reply TTS, with automatically
 * repeated turns. It is NOT full-duplex streaming, does not capture raw
 * audio on Cedar servers, and may depend on the browser's speech service.
 */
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

  constructor(
    private readonly onTranscript: (text: string, signal?: AbortSignal) => Promise<void>,
    private readonly onStatus: (text: string, active: boolean) => void,
    private readonly neural?: ()=>((text:string,signal:AbortSignal)=>Promise<void>)|null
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
    this.failures = 0;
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
      try { recognition.stop(); } catch { /* Already inactive. */ }
    }
    window.speechSynthesis?.cancel();
    this.onStatus("Live Talk is off", false);
  }

  interrupt():void {
    if(!this.enabled)return;
    this.turn?.abort();this.turn=null;this.epoch++;
    window.speechSynthesis?.cancel();this.thinking=false;this.speaking=false;
    this.queueListen();
  }

  /**
   * Called when an AI response arrives; speaking begins immediately after
   * the browser finishes/abandons recognition. The next turn resumes when
   * speech finishes. This avoids the coach hearing her own speaker output.
   */
  speakReply(text: string): void {
    if (!this.enabled) return;
    this.thinking = false;
    this.listening = false;
    try { this.recognition?.stop(); } catch { /* Already stopped. */ }
    if (!text.trim()) { this.queueListen(); return; }
    this.turn?.abort();this.turn=new AbortController();
    const signal=this.turn.signal;const epoch=++this.epoch;
    const synth=this.neural?.();
    if(synth){
      this.speaking=true;this.onStatus("Preparing Cedar voice · Interrupt or End to stop",true);
      const current=()=>this.enabled&&epoch===this.epoch&&!signal.aborted;
      const done=()=>{if(current()){this.speaking=false;this.queueListen();}};
      void synth(text,signal).then(done,error=>{
        if(!current())return;
        if(error?.played===true){
          this.onStatus("Enhanced voice stopped. The complete reply is in chat.",true);
          done();
        }else{
          this.speakBrowser(text,epoch);
        }
      });
      return;
    }
    this.speakBrowser(text,epoch);
  }

  private speakBrowser(text:string,epoch:number):void {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text.replace(/\[(laugh|chuckle|sigh|gasp|cough|groan|sniff|clear throat|shush)\]/gi,"").trim());
    utterance.lang = "en-US";
    utterance.rate = 1.02;
    const voices = window.speechSynthesis.getVoices();
    const preferred = voices.find(v => /^en/i.test(v.lang) &&
      /samantha|jenny|aria|zira|victoria|female|ava/i.test(v.name));
    utterance.voice = preferred || voices.find(v => /^en/i.test(v.lang)) || null;
    this.speaking = true;
    this.onStatus("Speaking · device speech fallback", true);
    const done = () => {
      if (!this.enabled || epoch!==this.epoch) return;
      this.speaking = false;
      this.queueListen();
    };
    utterance.onend = done;
    utterance.onerror = done;
    try { window.speechSynthesis.speak(utterance); }
    catch { done(); }
  }

  private queueListen(): void {
    if (!this.enabled || this.thinking || this.speaking || this.listening) return;
    if (this.restartTimer !== null) window.clearTimeout(this.restartTimer);
    this.restartTimer = window.setTimeout(() => {
      this.restartTimer = null;
      this.listen();
    }, 250);
  }

  private listen(): void {
    if (!this.enabled || this.thinking || this.speaking || this.listening) return;
    const browser = window as SpeechWindow;
    const Factory = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!Factory) { this.stop(); return; }
    const r = new Factory();
    this.recognition = r;
    r.lang = "en-US";
    r.continuous = false;
    r.interimResults = true;
    r.onresult = event => {
      if (!this.enabled || this.thinking || this.speaking || this.recognition!==r) return;
      const from = event.resultIndex || 0;
      for (let i = from; i < event.results.length; i++) {
        const result = event.results[i];
        if (result && result.isFinal !== false) {
          const spoken = result[0]?.transcript?.trim();
          if (!spoken) continue;
          this.failures=0;
          this.thinking = true;
          this.listening = false;
          this.onStatus("Thinking about your question…", true);
          try { r.stop(); } catch { /* Ended naturally. */ }
          this.turn?.abort();this.turn=new AbortController();
          const signal=this.turn.signal;const epoch=++this.epoch;
          void this.onTranscript(spoken,signal).catch(() => {
            if(signal.aborted||epoch!==this.epoch)return;
            this.thinking = false;
            this.speakReply("I couldn't complete that response. Try again.");
          });
          return;
        }
      }
    };
    r.onerror = event => {
      if(this.recognition!==r)return;
      this.listening = false;
      if (!this.enabled) return;
      const error = event?.error || "";
      if (error === "not-allowed" || error === "service-not-allowed") {
        this.stop();
        this.onStatus("Microphone permission was denied. Check browser permissions.", false);
        return;
      }
      this.failures++;
      if (this.failures >= 4) {
        this.stop();
        this.onStatus("Live Talk has stopped after repeated recognition failures.", false);
      }
    };
    r.onend = () => {
      if(this.recognition!==r)return;
      this.listening = false;
      if (this.enabled && !this.thinking && !this.speaking) this.queueListen();
    };
    try {
      r.start();
      this.listening = true;
      this.onStatus("Listening · say your chess question", true);
    } catch {
      this.failures++;
      if (this.failures >= 4) {
        this.stop();
        this.onStatus("Couldn't start voice recognition. Use the text chat.", false);
      } else this.queueListen();
    }
  }
}