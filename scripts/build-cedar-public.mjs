import { readFile, writeFile } from 'node:fs/promises';
import { pages } from './cedar-public-pages.mjs';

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
const navigation = '<a href="/" class="brand"><img src="/cedar-email-logo.png" width="40" height="40" alt="">Cedar Chess</a>'+
  '<nav aria-label="Main navigation">'+pages.filter(([s])=>['play','coach','learn','plans','help'].includes(s)).map(link).join('')+'<a href="/login">Sign in</a></nav>';
const footer = '<footer><nav aria-label="All public pages">'+pages.map(link).join('')+'</nav><button type="button" data-cookie-preferences>Cookie preferences</button></footer>';
const markup = ([slug,, ,title,intro,section,body]) =>
  '<header>'+navigation+'</header><main id="content"><h1>'+escape(title)+'</h1><p class="intro">'+escape(intro)+'</p><h2>'+escape(section)+'</h2><p>'+escape(body)+'</p>'+
  '<p><a class="start" href="'+(['contact','help'].includes(slug)?'/?mode=support':'/signup')+'">'+(['contact','help'].includes(slug)?'Open Cedar Support':'Create a free account')+'</a></p></main>'+footer;
const analytics = '<script type="module" src="/cedar-consent.js"></script>';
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
await writeFile('dist/sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+pages.map(([slug])=>'<url><loc>'+origin+url(slug)+'</loc></url>').join('\n')+'\n</urlset>\n');
await writeFile('dist/robots.txt',production?'User-agent: *\nDisallow: /api/\nSitemap: '+origin+'/sitemap.xml\n':'User-agent: *\nDisallow: /\n');
