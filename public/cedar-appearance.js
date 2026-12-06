/* Shared appearance control for static pages and the app. No account or network dependency. */
(function(){
  if(window.__cedarAppearanceInstalled)return;
  window.__cedarAppearanceInstalled=true;
  const key="cedar:appearance:v1",root=document.documentElement;
  const media=window.matchMedia("(prefers-color-scheme: dark)");
  const valid=v=>v==="light"||v==="dark"||v==="auto"?v:"auto";
  let preference="auto";
  try{preference=valid(localStorage.getItem(key));}catch{}
  function apply(){
    const resolved=preference==="auto"?(media.matches?"dark":"light"):preference;
    root.dataset.cedarTheme=resolved;root.dataset.cedarAppearance=preference;
    const meta=document.querySelector('meta[name="theme-color"]');
    if(meta)meta.content=resolved==="dark"?"#101d19":"#f4f9fc";
    document.querySelectorAll("select[data-cedar-appearance]").forEach(s=>{if(s.value!==preference)s.value=preference;});
  }
  function choose(value){
    preference=valid(value);
    try{localStorage.setItem(key,preference);}catch{}
    apply();
  }
  apply();
  const systemChanged=()=>{if(preference==="auto")apply();};
  if(media.addEventListener)media.addEventListener("change",systemChanged);else media.addListener(systemChanged);
  window.addEventListener("storage",event=>{if(event.key===key||event.key===null){preference=valid(event.key===null?null:event.newValue);apply();}});
  function mount(){
    const target=document.querySelector(".cedar-public-header, .cedar-signed-in-header, .coach-top, .ch-top, .ca-header, .cs-header, .cedar-settings");
    if(!target||target.querySelector("[data-cedar-appearance]"))return;
    const label=document.createElement("label");label.className="cedar-appearance-control";
    const caption=document.createElement("span");caption.textContent="Appearance";
    const select=document.createElement("select");select.dataset.cedarAppearance="";select.setAttribute("aria-label","Appearance");
    for(const [value,title] of [["auto","Automatic"],["light","Light"],["dark","Dark"]]){
      const option=document.createElement("option");option.value=value;option.textContent=title;select.append(option);
    }
    select.value=preference;select.addEventListener("change",()=>choose(select.value));
    label.append(caption,select);target.append(label);
  }
  function ready(){mount();const observer=new MutationObserver(mount);observer.observe(document.body,{childList:true,subtree:true});}
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",ready,{once:true});else ready();
})();
