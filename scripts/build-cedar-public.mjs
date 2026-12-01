import { readFile, writeFile } from 'node:fs/promises';
import { pages } from './cedar-public-pages.mjs';
import { releaseHistory } from './cedar-release-history.mjs';

const origin = 'https://chess.klyvex-studios.tech';
const production = process.env.VERCEL_ENV === 'production';
const escape = text => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const url = slug => slug ? '/' + slug : '/';
const link = ([slug,, ,title]) => '<a href="' + url(slug) + '">' + escape(title) + '</a>';
const head = (slug, label, description, indexable) => {
  const canonical = origin + url(slug);
  const title = escape(label + ' | Cedar Chess');
  const desc = escape(description);
  const robots = indexable && production ? 'index,follow' : 'noindex,nofollow';
  const image = origin + '/cedar-social.png';
  const schema = [
    {'@context':'https://schema.org','@type':'WebSite',name:'Cedar Chess',url:origin},
    {'@context':'https://schema.org','@type':'WebApplication',name:'Cedar Chess',url:origin,applicationCategory:'GameApplication',operatingSystem:'Web browser'}
  ];
  if (slug && indexable) schema.push({'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[
    {'@type':'ListItem',position:1,name:'Home',item:origin+'/'},
    {'@type':'ListItem',position:2,name:label,item:canonical}
  ]});
  return '<title>'+title+'</title><meta name="description" content="'+desc+'"><meta name="robots" content="'+robots+'">'+
    (indexable ? '<link rel="canonical" href="'+canonical+'">' : '')+
    '<meta property="og:type" content="website"><meta property="og:site_name" content="Cedar Chess"><meta property="og:title" content="'+title+'"><meta property="og:description" content="'+desc+'"><meta property="og:url" content="'+canonical+'"><meta property="og:image" content="'+image+'"><meta property="og:image:alt" content="Cedar Chess with a wooden knight emblem">'+
    '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="'+title+'"><meta name="twitter:description" content="'+desc+'"><meta name="twitter:image" content="'+image+'">'+
    (indexable ? '<script type="application/ld+json">'+JSON.stringify(schema).replaceAll('<','\\u003c')+'</script>' : '');
};
const primary = '<a href="/">Home</a><a href="/features">Features</a><a href="/play">Play</a><a href="/coach">AI Coach</a><a href="/learn">Learn</a><a href="/plans">Plans</a><a href="/about">About</a>';
const drawer = '<details class="cedar-mobile-menu"><summary aria-label="Open navigation">☰ <span>Menu</span></summary><nav aria-label="Cedar menu"><a href="/">Home</a><a href="/features">Features</a><a href="/play">Play chess</a><a href="/coach">AI Coach</a><a href="/analysis">Game analysis</a><a href="/learn">Learn chess</a><a href="/plans">Plans and pricing</a><a href="/?mode=hub&amp;tab=billing">Account &amp; billing</a><a href="/about">About</a><a href="/help">Help Center</a><a href="/status">Service status</a></nav></details>';
const navigation = drawer+'<a href="/" class="brand"><span class="brand-mark" aria-hidden="true">♞</span><span><strong>Cedar Chess</strong><small>PLAY · LEARN · IMPROVE</small></span></a>'+
  '<nav class="primary-nav" aria-label="Main navigation">'+primary+'</nav><div class="auth-actions"><a href="/login">Log in</a><a class="start" href="/signup">Sign up</a></div>';
const footer = '<footer><div class="footer-intro"><strong>♞ Cedar Chess</strong><p>Play with purpose.</p><a href="/admin">Staff access</a></div><nav aria-label="All public pages">'+pages.map(link).join('')+'</nav><button type="button" data-cookie-preferences>Cookie preferences</button></footer>';
const pricing = '<section class="cedar-plan-grid" aria-label="Proposed membership prices">'+[
 ['Lite','Free','Free','Standard chess, basic study and browser speech.'],
 ['Advanced','₦250','₦1,200','Proposed 15 minutes of Kokoro speech per day and bounded AI coaching.'],
 ['Master','₦500','₦2,500','Proposed 30 minutes of Kokoro speech per day and a separate limited premium-model allowance.']
].map(([name,daily,weekly,summary])=>'<article class="cedar-plan-card"><h2>Cedar '+name+'</h2><p>'+summary+'</p><dl><div><dt>Daily (24h)</dt><dd>'+daily+'</dd></div><div><dt>Weekly (7 days)</dt><dd>'+weekly+'</dd></div></dl><a class="start" href="'+(name==='Lite'?'/signup':'/?mode=support&amp;membership='+name.toLowerCase()+'_daily')+'">'+(name==='Lite'?'Start free':'Enquire about daily access')+'</a>'+(name==='Lite'?'':'<a class="start" href="/?mode=support&amp;membership='+name.toLowerCase()+'_weekly">Enquire about weekly access</a>')+'</article>').join('')+'</section><p class="cedar-plan-note">Illustrative launch pricing only. Paid passes are not currently offered. Register your interest privately. No payment is collected or access guaranteed. Passes are intended to be non-renewing; final allowances and pricing depend on verified provider costs.</p>';
const changelog = '<div class="cedar-release-filters" hidden data-release-filters><label>Category <select id="release-category"><option value="all">All updates</option>'+[...new Set(releaseHistory.map(e=>e.category))].map(c=>'<option value="'+escape(c)+'">'+escape(c)+'</option>').join('')+'</select></label><label>Year <select id="release-year"><option value="all">All years</option>'+[...new Set(releaseHistory.map(e=>e.date.slice(0,4)))].map(y=>'<option value="'+escape(y)+'">'+escape(y)+'</option>').join('')+'</select></label><p role="status" id="release-count"></p></div><section class="cedar-release-list" aria-label="Recorded development history">'+
 releaseHistory.slice().reverse().map(entry=>'<article id="'+escape(entry.id)+'" class="cedar-release-entry" data-category="'+escape(entry.category)+'" data-year="'+escape(entry.date.slice(0,4))+'"><div class="cedar-release-meta"><time datetime="'+escape(entry.date)+'">'+escape(entry.date)+'</time><span>'+escape(entry.category)+'</span></div><h2>'+escape(entry.title)+'</h2><p>'+escape(entry.summary)+'</p><p><a href="'+escape(entry.ref)+'">Development history</a> · <a href="#'+escape(entry.id)+'">Entry link</a></p></article>').join('')+
 '</section><section class="cedar-release-upcoming"><h2>In development · December 2026</h2><p>Coached AI matches, automatic history, adaptive teaching, dual neural voice and the Stitch interface remain under development.</p><a href="/roadmap">View the roadmap</a></section>';
const guideSlugs=['rules','openings','tactics','strategy','endgames','calculation','analysis'];
const guideLinks=slugs=>'<section class="cedar-related"><h2>Continue learning</h2><div class="cedar-guide-grid">'+pages.filter(p=>slugs.includes(p[0])).map(p=>'<article><h3>'+link(p)+'</h3><p>'+escape(p[2])+'</p></article>').join('')+'</div></section>';
const featureLinks='<section class="cedar-related"><h2>Explore Cedar</h2><div class="cedar-guide-grid">'+pages.filter(p=>['play','coach','analysis','learn','changelog','status'].includes(p[0])).map(p=>'<article><h3>'+link(p)+'</h3><p>'+escape(p[2])+'</p></article>').join('')+'</div></section>';
const markup = ([slug,, ,title,intro,section,body]) =>
  '<header>'+navigation+'</header><main id="content">'+(slug?'<nav class="cedar-breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a><span aria-current="page">'+escape(title)+'</span></nav>':'')+'<h1>'+escape(title)+'</h1><p class="intro">'+escape(intro)+'</p><h2>'+escape(section)+'</h2><p>'+escape(body)+'</p>'+
  (slug==='changelog'?changelog:slug==='plans'?pricing:'<p><a class="start" href="'+(['contact','help','feedback','status'].includes(slug)?'/?mode=support':slug==='coach'||slug==='analysis'?'/?mode=coach-arena':slug==='play'?'/login':'/signup')+'">'+(['contact','help','feedback','status'].includes(slug)?'Open Cedar Support':slug==='coach'||slug==='analysis'?'Open Coach Arena':slug==='play'?'Sign in to play':'Create a free account')+'</a></p>')+(slug==='learn'||guideSlugs.includes(slug)?guideLinks(guideSlugs.filter(s=>s!==slug)):['','features','about'].includes(slug)?featureLinks:'')+'</main>'+footer;
const analytics = '<script type="module" src="/cedar-consent.js"></script><script type="module" src="/cedar-public-tools.js"></script>';
const css = '<link rel="stylesheet" href="/cedar-public-static.css">';
const favicon = '<link rel="icon" type="image/svg+xml" href="/favicon.svg"><link rel="apple-touch-icon" href="/cedar-email-logo.png">';
const layout = (meta, body) => '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+meta+favicon+css+'</head><body class="cedar-static"><a class="skip" href="#content">Skip to content</a>'+body+analytics+'</body></html>';
const shell = await readFile('dist/index.html','utf8');
const shellWith = meta => shell.replace(/<meta\s+name="description"[^>]*>/i,'').replace(/<title>[^<]*<\/title>/i,meta);
await writeFile('dist/app-shell.html',shellWith('<meta name="robots" content="noindex,nofollow"><title>Cedar Chess account</title>') );
await writeFile('dist/index.html',shellWith(head(...pages[0].slice(0,3),true)).replace('</head>',css+'</head>').replace('<div id="app"></div>','<div id="app"><div class="cedar-static">'+markup(pages[0])+'</div></div>'+analytics));
for (const page of pages.slice(1)) {
  await writeFile('dist/'+page[0]+'.html',layout(head(...page.slice(0,3),true),markup(page)));
}
await writeFile('dist/404.html',layout(head('404','Page not found','This Cedar Chess page could not be found.',false),'<header>'+navigation+'</header><main id="content"><h1>Page not found</h1><p>Return to <a href="/">Cedar Chess</a> or browse the <a href="/learn">learning guides</a>.</p></main>'+footer));
await writeFile('dist/503.html',layout(head('503','Service temporarily unavailable','Cedar Chess service information and recovery links.',false),'<header>'+navigation+'</header><main id="content"><h1>Service temporarily unavailable</h1><p>Try again later, check <a href="/status">service information</a> or contact <a href="/help">support</a>. This is an informational fallback page, not a live health check.</p></main>'+footer));
await writeFile('dist/sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+pages.map(([slug])=>'<url><loc>'+origin+url(slug)+'</loc></url>').join('\n')+'\n</urlset>\n');
await writeFile('dist/robots.txt',production?'User-agent: *\nDisallow: /api/\nSitemap: '+origin+'/sitemap.xml\n':'User-agent: *\nDisallow: /\n');
