type InstallPrompt=Event&{prompt:()=>Promise<void>;userChoice:Promise<{outcome:"accepted"|"dismissed"}>};
let allowed=false,promptEvent:InstallPrompt|null=null;
const installed=()=>window.matchMedia("(display-mode: standalone)").matches||(navigator as Navigator&{standalone?:boolean}).standalone===true;
const update=()=>{for(const button of document.querySelectorAll<HTMLButtonElement>("[data-cedar-install]")){button.hidden=!allowed||installed();button.textContent="Install Cedar Chess";}};
window.addEventListener("beforeinstallprompt",event=>{if(!allowed)return;event.preventDefault();promptEvent=event as InstallPrompt;update();});
window.addEventListener("appinstalled",()=>{promptEvent=null;update();});
document.addEventListener("click",async event=>{
 const button=(event.target as Element|null)?.closest<HTMLButtonElement>("[data-cedar-install]");
 if(!button||!allowed||installed())return;
 const status=document.querySelector<HTMLElement>("#cedar-install-status");
 const inform=(text:string)=>{if(status)status.textContent=text;else window.alert(text);};
 if(promptEvent){const p=promptEvent;promptEvent=null;try{await p.prompt();const result=await p.userChoice;inform(result.outcome==="accepted"?"Cedar Chess is being installed.":"Installation cancelled. You can try again from your browser menu.");}catch{inform("Open your browser menu and choose Install app or Add to Home Screen.");}}
 else inform(/iPad|iPhone|iPod/.test(navigator.userAgent)?"In Safari, tap Share, then Add to Home Screen.":"Open your browser menu and choose Install app or Add to Home Screen. Cedar opens directly in your private workspace.");
 update();
});
export function setSignedInInstall(enabled:boolean){
 allowed=enabled;
 if(!enabled){document.querySelector("#cedar-private-manifest")?.remove();document.querySelector("#cedar-private-touch-icon")?.remove();promptEvent=null;update();return;}
 if(!document.querySelector("#cedar-private-manifest")){
  const link=document.createElement("link");link.id="cedar-private-manifest";link.rel="manifest";link.href="/cedar-app.webmanifest";document.head.append(link);
  const touch=document.createElement("link");touch.id="cedar-private-touch-icon";touch.rel="apple-touch-icon";touch.href="/cedar-icon-192.png";document.head.append(touch);
 }
 if(import.meta.env.PROD&&"serviceWorker" in navigator)void navigator.serviceWorker.register("/cedar-sw.js",{scope:"/"}).catch(()=>{});
 update();
}
export function refreshCedarInstall(){update();}
