import { readFile, writeFile } from 'node:fs/promises';
import './build-cedar-pwa-icons.mjs';
import { pages } from './cedar-public-pages.mjs';
import { publicContent } from './cedar-public-content.mjs';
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

const navLinks = [
  ['', 'Home'],
  ['features', 'Features'],
  ['play', 'Play'],
  ['coach', 'AI Coach'],
  ['learn', 'Learn'],
  ['plans', 'Plans'],
  ['about', 'About']
];
const drawer = active => '<details class="cedar-mobile-menu"><summary aria-label="Open navigation">☰ <span>Menu</span></summary><nav aria-label="Cedar menu">' +
  [
    ['', 'Home'], ['features', 'Features'], ['play', 'Play chess'], ['coach', 'AI Coach'],
    ['analysis', 'Game analysis'], ['learn', 'Learn chess'], ['plans', 'Plans and pricing'],
    ['?mode=hub&tab=billing', 'Account & billing'], ['about', 'About'], ['help', 'Help Center'], ['status', 'Service status']
  ].map(([slug, label]) => '<a href="' + url(slug) + '"' + (slug === active ? ' aria-current="page"' : '') + '>' + escape(label) + '</a>').join('') +
  '</nav></details>';
const navigation = active => '<header class="cedar-public-header">' + drawer(active) +
  '<a href="/" class="cedar-public-brand" aria-label="Cedar Chess home"><span class="cedar-public-brand-mark" aria-hidden="true">♞</span><span><strong>Cedar Chess</strong><small>PLAY · LEARN · IMPROVE</small></span></a>' +
  '<nav class="cedar-public-links" aria-label="Main navigation">' +
    navLinks.map(([slug, label]) => '<a href="' + url(slug) + '"' + (slug === active ? ' aria-current="page"' : '') + '>' + escape(label) + '</a>').join('') +
  '</nav>' +
  '<div class="cedar-public-auth-actions"><a class="cedar-public-signin" href="/login">Log in</a><a class="cedar-public-signup" href="/signup">Sign up</a></div></header>';

const footer = (await readFile('src/public/footer.html','utf8')).trim();

const pricingPlans = [
  {
    name: 'Lite',
    badge: 'Free',
    featured: false,
    daily: 'Free',
    weekly: 'Free',
    summary: 'Standard chess, basic study and browser speech.',
    bullets: [
      'Free matches against Cedar AI (Easy to Impossible)',
      'Saved match library and replay controls',
      'Browser speech and local Stockfish study'
    ]
  },
  {
    name: 'Advanced',
    badge: 'By enquiry',
    featured: true,
    daily: '₦250',
    weekly: '₦1,200',
    summary: '15 minutes of natural voice per day and extended AI coaching when enabled.',
    bullets: [
      'Up to 15 minutes/day of natural voice when active',
      'Extended Coach Arena turn allowances',
      'Full PGN study and game review tools'
    ]
  },
  {
    name: 'Master',
    badge: 'By enquiry',
    featured: false,
    daily: '₦500',
    weekly: '₦2,500',
    summary: '30 minutes of neural voice per day and expanded AI coaching access when enabled.',
    bullets: [
      'Up to 30 minutes/day of neural voice when active',
      'Expanded AI coaching turns and deep reviews',
      'Priority access to Coach Arena study workflows'
    ]
  }
];

const pricing = '<section class="cedar-plan-grid" aria-label="Proposed membership prices">' +
  pricingPlans.map(plan =>
    '<article class="cedar-plan-card"' + (plan.featured ? ' data-featured="true"' : '') + '>' +
      '<div class="cedar-plan-head"><h2>Cedar ' + plan.name + '</h2><span class="cedar-plan-badge">' + plan.badge + '</span></div>' +
      '<p>' + escape(plan.summary) + '</p>' +
      '<dl><div><dt>Daily (24h)</dt><dd>' + plan.daily + '</dd></div><div><dt>Weekly (7 days)</dt><dd>' + plan.weekly + '</dd></div></dl>' +
      '<ul class="cedar-plan-list">' + plan.bullets.map(b => '<li>' + escape(b) + '</li>').join('') + '</ul>' +
      '<div class="cedar-plan-actions">' +
        (plan.name === 'Lite'
          ? '<a class="start" href="/signup">Start free</a>'
          : '<a class="start" href="/?mode=support&amp;membership=' + plan.name.toLowerCase() + '_daily">Enquire about daily access</a>' +
            '<a class="cedar-btn-secondary" href="/?mode=support&amp;membership=' + plan.name.toLowerCase() + '_weekly">Enquire about weekly access</a>') +
      '</div>' +
    '</article>'
  ).join('') +
  '</section>';

const changelog = '<div class="cedar-release-filters" hidden data-release-filters><label>Category <select id="release-category"><option value="all">All updates</option>'+[...new Set(releaseHistory.map(e=>e.category))].map(c=>'<option value="'+escape(c)+'">'+escape(c)+'</option>').join('')+'</select></label><label>Year <select id="release-year"><option value="all">All years</option>'+[...new Set(releaseHistory.map(e=>e.date.slice(0,4)))].map(y=>'<option value="'+escape(y)+'">'+escape(y)+'</option>').join('')+'</select></label><p role="status" id="release-count"></p></div><section class="cedar-release-list" aria-label="Recorded development history">'+
 releaseHistory.slice().reverse().map(entry=>'<article id="'+escape(entry.id)+'" class="cedar-release-entry" data-category="'+escape(entry.category)+'" data-year="'+escape(entry.date.slice(0,4))+'"><div class="cedar-release-meta"><time datetime="'+escape(entry.date)+'">'+escape(entry.date)+'</time><span>'+escape(entry.category)+'</span></div><h2>'+escape(entry.title)+'</h2><p>'+escape(entry.summary)+'</p><p><a href="'+escape(entry.ref)+'">Development history</a> · <a href="#'+escape(entry.id)+'">Entry link</a></p></article>').join('')+
 '</section><section class="cedar-release-upcoming"><h2>In development · December 2026</h2><p>Coached AI matches, automatic history, adaptive teaching, dual neural voice and the Stitch interface remain under development.</p><a href="/roadmap">View the roadmap</a></section>';
const guideSlugs=['rules','openings','tactics','strategy','endgames','calculation','analysis'];
const guideLinks=slugs=>'<section class="cedar-related"><h2>Continue learning</h2><div class="cedar-guide-grid">'+pages.filter(p=>slugs.includes(p[0])).map(p=>'<article><h3>'+link(p)+'</h3><p>'+escape(p[2])+'</p></article>').join('')+'</div></section>';
const featureLinks='<section class="cedar-related"><h2>Explore Cedar</h2><div class="cedar-guide-grid">'+pages.filter(p=>['play','coach','analysis','learn','changelog','status'].includes(p[0])).map(p=>'<article><h3>'+link(p)+'</h3><p>'+escape(p[2])+'</p></article>').join('')+'</div></section>';
const editorial = slug => (publicContent[slug]||[]).length ? '<section class="cedar-editorial" aria-label="More about this topic">'+publicContent[slug].map(([title,text])=>'<article><h2>'+escape(title)+'</h2><p>'+escape(text)+'</p></article>').join('')+'</section>' : '';
const markup = ([slug,, ,title,intro,section,body]) =>
  navigation(slug)+'<main id="content">'+(slug?'<nav class="cedar-breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a><span aria-current="page">'+escape(title)+'</span></nav>':'')+'<h1>'+escape(title)+'</h1><p class="intro">'+escape(intro)+'</p><h2>'+escape(section)+'</h2><p>'+escape(body)+'</p>'+
  (slug==='changelog'?changelog:slug==='plans'?pricing:'<p><a class="start" href="'+(['contact','help','feedback','status'].includes(slug)?'/?mode=support':slug==='coach'||slug==='analysis'?'/?mode=coach-arena':slug==='play'?'/login':'/signup')+'">'+(['contact','help','feedback','status'].includes(slug)?'Open Cedar Support':slug==='coach'||slug==='analysis'?'Open Coach Arena':slug==='play'?'Sign in to play':'Create a free account')+'</a></p>')+editorial(slug)+(slug==='learn'||guideSlugs.includes(slug)?guideLinks(guideSlugs.filter(s=>s!==slug).slice(0,3)):['','features','about'].includes(slug)?featureLinks:'')+'</main>'+footer;
const analytics = '<script type="module" src="/cedar-consent.js"></script><script type="module" src="/cedar-public-tools.js"></script>';
const sharedCss = '<link rel="stylesheet" href="/cedar-site-shell.css">';
const css = '<link rel="stylesheet" href="/cedar-public-static.css">'+sharedCss;
const appearance = '<meta name="theme-color" content="#f4f9fc"><script src="/cedar-appearance.js"></script>';
const favicon = '<link rel="icon" type="image/svg+xml" href="/favicon.svg"><link rel="apple-touch-icon" href="/cedar-email-logo.png">';
const layout = (meta, body) => '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+meta+favicon+appearance+css+'</head><body class="cedar-static"><a class="skip" href="#content">Skip to content</a>'+body+analytics+'</body></html>';
const shell = await readFile('dist/index.html','utf8');
const ensureHeadCss = (html, tag) => html.includes('/cedar-site-shell.css') ? html.replace('</head>', tag.replace(sharedCss, '') + '</head>') : html.replace('</head>', tag + '</head>');
const shellWith = meta => shell.replace(/<meta\s+name="description"[^>]*>/i,'').replace(/<title>[^<]*<\/title>/i,meta);
await writeFile('dist/app-shell.html', ensureHeadCss(shellWith('<meta name="robots" content="noindex,nofollow"><title>Cedar Chess account</title>'), sharedCss).replace('</body>','<script type="module" src="/cedar-consent.js"></script></body>'));
await writeFile('dist/index.html', ensureHeadCss(shellWith(head(...pages[0].slice(0,3),true)), css).replace('<div id="app"></div>','<div id="app"><div class="cedar-static">'+markup(pages[0])+'</div></div>'+analytics));
for (const page of pages.slice(1)) {
  await writeFile('dist/'+page[0]+'.html',layout(head(...page.slice(0,3),true),markup(page)));
}
await writeFile('dist/404.html',layout(head('404','Page not found','This Cedar Chess page could not be found.',false),navigation('')+'<main id="content"><h1>Page not found</h1><p>Return to <a href="/">Cedar Chess</a> or browse the <a href="/learn">learning guides</a>.</p></main>'+footer));
await writeFile('dist/503.html',layout(head('503','Service temporarily unavailable','Cedar Chess service information and recovery links.',false),navigation('')+'<main id="content"><h1>Service temporarily unavailable</h1><p>Try again later, check <a href="/status">service information</a> or contact <a href="/help">support</a>. This is an informational fallback page, not a live health check.</p></main>'+footer));
await writeFile('dist/sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.w3.org/2000/svg" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">\n'.replace('http://www.w3.org/2000/svg" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance','http://www.sitemaps.org/schemas/sitemap/0.9')+pages.map(([slug])=>'<url><loc>'+origin+url(slug)+'</loc></url>').join('\n')+'\n</urlset>\n');
await writeFile('dist/robots.txt',production?'User-agent: *\nDisallow: /api/\nSitemap: '+origin+'/sitemap.xml\n':'User-agent: *\nDisallow: /\n');
