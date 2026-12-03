// Consent UI works on previews; analytics itself remains production-only.
const origin = 'https://chess.klyvex-studios.tech';
const key = 'cedar-analytics-consent-v1';
const tag = 'GTM-KVN9TMF3';
const eligible = location.origin === origin && !location.search && !location.hash &&
  !['/login','/signup','/forgot-password','/reset-password','/admin'].includes(location.pathname) &&
  document.querySelector('meta[name="robots"]')?.content === 'index,follow';
let loaded = false, sessionChoice = null, opener = null;
const preference = () => {
  if(sessionChoice)return sessionChoice;
  try { const v=localStorage.getItem(key);return ['accept','reject'].includes(v)?v:null; } catch { return null; }
};
function publicLandingReady() {
  return location.pathname !== '/' || Boolean(document.querySelector('#app .cedar-public-landing'));
}
function consentSurfaceReady(){
  if(location.pathname==='/')return Boolean(document.querySelector('#app .cedar-public-landing'));
  return Boolean(document.querySelector('body.cedar-static .cedar-site-footer'));
}
function startAnalytics() {
  // A preview choice must NEVER load a production tracker. Persisted opt-in
  // is required, not just a transient choice when storage is unavailable.
  let accepted=false;try{accepted=localStorage.getItem(key)==='accept';}catch{}
  if (!eligible || !publicLandingReady() || loaded || !accepted || preference()!=='accept') return;
  loaded = true;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({'gtm.start': Date.now(), event:'gtm.js'});
  window.dataLayer.push({event:'cedar_page_view', page_path:location.pathname});
  const manager = document.createElement('script');
  manager.async = true;
  manager.src = 'https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(tag);
  document.head.append(manager);
}
function showPreferences(trigger=null) {
  const existing=document.getElementById('cedar-consent');
  if(existing){if(trigger)existing.querySelector('button')?.focus();return;}
  opener=trigger;
  const panel = document.createElement('section');
  panel.className = 'cedar-consent';
  panel.id = 'cedar-consent';
  panel.setAttribute('role','dialog');
  panel.setAttribute('aria-labelledby','cedar-consent-title');
  panel.setAttribute('aria-describedby','cedar-consent-description');
  panel.innerHTML = '<h2 id="cedar-consent-title">Your cookie preferences</h2><p id="cedar-consent-description">Essential storage keeps chess and sign-in working. Optional analytics helps us improve Cedar. You can accept or reject it and change your choice anytime.</p><div class="consent-actions"><button type="button" data-choice="accept">Accept optional cookies</button><button type="button" data-choice="reject">Reject optional cookies</button></div><a href="/cookies">Cookie information</a>';
  panel.addEventListener('click', event => {
    const choice = event.target.closest('button')?.dataset.choice;
    if (!['accept','reject'].includes(choice)) return;
    sessionChoice=choice;
    try { localStorage.setItem(key,choice); } catch { /* Keep optional tracking off without persisted consent. */ }
    panel.remove();
    if(opener?.isConnected)opener.focus();
    if (choice === 'reject' && loaded) location.reload();
    if (choice === 'accept') startAnalytics();
  });
  document.body.append(panel);
  if(trigger)panel.querySelector('button')?.focus();
}
document.addEventListener('click', event => {
  const trigger=event.target.closest('[data-cookie-preferences]');
  if(trigger)showPreferences(trigger);
});
function initializeConsent() {
  if (consentSurfaceReady() && !preference()) showPreferences();
  startAnalytics();
}
document.addEventListener('cedar:public-landing', initializeConsent);
initializeConsent();
document.addEventListener('keydown', event => { if(event.key==='Escape') for(const menu of document.querySelectorAll('.cedar-mobile-menu[open]')) { menu.open=false; menu.querySelector('summary')?.focus(); } });
