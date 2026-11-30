const origin = 'https://chess.klyvex-studios.tech';
const key = 'cedar-analytics-consent-v1';
const tag = 'GTM-KVN9TMF3';
const eligible = location.origin === origin && !location.search && !location.hash &&
  !['/login','/signup','/forgot-password'].includes(location.pathname) &&
  document.querySelector('meta[name="robots"]')?.content === 'index,follow';
let loaded = false;
const preference = () => {
  try { return localStorage.getItem(key); } catch { return null; }
};

function publicLandingReady() {
  return location.pathname !== '/' || Boolean(document.querySelector('#app .cedar-public-landing'));
}

function startAnalytics() {
  if (!eligible || !publicLandingReady() || loaded || preference() !== 'accept') return;
  loaded = true;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({'gtm.start': Date.now(), event:'gtm.js'});
  window.dataLayer.push({event:'cedar_page_view', page_path:location.pathname});
  const manager = document.createElement('script');
  manager.async = true;
  manager.src = 'https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(tag);
  document.head.append(manager);
}

function showPreferences() {
  if (document.getElementById('cedar-consent')) return;
  const panel = document.createElement('section');
  panel.className = 'cedar-consent';
  panel.id = 'cedar-consent';
  panel.setAttribute('aria-label','Cookie preferences');
  panel.innerHTML = '<strong>Optional analytics</strong><p>Allow Cedar to use analytics to understand how the public site is used. Chess and account features work either way.</p><div class="consent-actions"><button type="button" data-choice="accept">Accept analytics</button><button type="button" data-choice="reject">Reject analytics</button></div><a href="/cookies">Cookie information</a>';
  panel.addEventListener('click', event => {
    const choice = event.target.closest('button')?.dataset.choice;
    if (!choice) return;
    try { localStorage.setItem(key,choice); } catch { /* Leave tracking off when storage is blocked. */ }
    panel.remove();
    if (choice === 'reject' && loaded) location.reload();
    if (choice === 'accept') startAnalytics();
  });
  document.body.append(panel);
}

document.addEventListener('click', event => {
  if (event.target.closest('[data-cookie-preferences]')) showPreferences();
});
function initializeConsent() {
  if (eligible && publicLandingReady() && !preference()) showPreferences();
  startAnalytics();
}

document.addEventListener('cedar:public-landing', initializeConsent);
initializeConsent();

document.addEventListener('keydown', event => { if(event.key==='Escape') for(const menu of document.querySelectorAll('.cedar-mobile-menu[open]')) { menu.open=false; menu.querySelector('summary')?.focus(); } });
