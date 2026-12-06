// Fixture-only UI QA. No production login, providers, payments or GPU.
import {createServer} from 'vite';import {chromium} from 'playwright';import fs from 'node:fs/promises';
const output=process.env.CEDAR_QA_OUTPUT||'/tmp/cedar-browser-qa';await fs.mkdir(output,{recursive:true});
process.env.VITE_SUPABASE_URL='https://cedar-fixture.supabase.co';process.env.VITE_SUPABASE_PUBLISHABLE_KEY='fixture-public';
const server=await createServer({server:{host:'127.0.0.1',port:5181,strictPort:true},plugins:[{name:'cedar-fixture-page',configureServer(s){s.middlewares.use('/__qa',(_req,res)=>{res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cedar offline QA</title><script src="/cedar-appearance.js"></script><link rel="stylesheet" href="/cedar-site-shell.css"></head><body><div id="app"></div><script type="module">import "/src/styles.css";import "/src/cedarTheme.css";import "/src/coach/coach.css";window.ready=true;</script></body></html>');});}}]});await server.listen();
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});const results=[];let failures=0;
const drag=async(page,selector,from,to,touch=false)=>{
 const grid=page.locator(selector);await grid.scrollIntoViewIfNeeded();
 const a=await grid.locator('[data-square="'+from+'"]').boundingBox(),b=await grid.locator('[data-square="'+to+'"]').boundingBox();
 if(!a||!b)throw Error('Missing drag squares');const x=a.x+a.width/2,y=a.y+a.height/2,tx=b.x+b.width/2,ty=b.y+b.height/2;
 if(touch){const c=await page.context().newCDPSession(page);await c.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});try{await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});for(let i=1;i<=5;i++)await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+(tx-x)*i/5,y:y+(ty-y)*i/5}]});await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}finally{await c.send('Emulation.setTouchEmulationEnabled',{enabled:false});await c.detach();}}
 else{await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(tx,ty,{steps:8});await page.mouse.up();}
};
try{
 for(const width of [360,390,430,768,1280]){
  const page=await browser.newPage({viewport:{width,height:950}});const errors=[];const boardRequests=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.route('**/rest/v1/coach_profiles*',async route=>{
   if(route.request().method()==='GET')return route.fulfill({json:[]});
   return route.fulfill({status:201,json:[]});
  });
  await page.route('**/api/**',async route=>{
   const url=new URL(route.request().url());const path=url.pathname;
   if(path==='/api/coach-games'){const platform=url.searchParams.get('platform');if(platform==='chesscom')await new Promise(resolve=>setTimeout(resolve,450));return route.fulfill({json:{games:[{id:platform,white:platform==='chesscom'?'ChessCom Fixture':'Lichess Fixture',black:'QA Opponent',date:'2026-01-01',result:'1/2-1/2',pgn:'[White "'+(platform==='chesscom'?'ChessCom Fixture':'Lichess Fixture')+'"]\n[Black "QA Opponent"]\n[Result "1/2-1/2"]\n\n1. e4 e5 1/2-1/2'}]}}).catch(()=>{});}
   if(path==='/api/cedar-access')return route.fulfill({json:{siteRestricted:false,coachRestricted:false,adminRole:null}});
   if(path==='/api/ai'||path==='/api/engine')return route.fulfill({status:503,json:{fallback:true,error:'Offline QA'}});
   if(path.includes('admin'))return route.fulfill({status:403,json:{error:'Staff role required.',allowed:false}});
   if(path==='/api/coach'&&route.request().method()==='POST'&&route.request().postDataJSON()?.question==='Board state fixture'){
    boardRequests.push(route.request().postDataJSON());
    return route.fulfill({json:{answer:'Board context captured.'}});
   }
   if(path==='/api/coach'&&route.request().method()==='POST'&&route.request().postDataJSON()?.question==='Streaming fixture'){
    if(!route.request().postDataJSON().streamReply)throw Error('Missing opt-in to streaming');
    return route.fulfill({contentType:'application/x-ndjson',body:JSON.stringify({type:'sentence',text:'A knight can attack two pieces at once.'})+'\n'+JSON.stringify({type:'done',answer:'A knight can attack two pieces at once. That tactic is called a fork.'})+'\n'});
   }
   if(path==='/api/coach'&&route.request().method()==='POST'&&route.request().postDataJSON()?.question==='Arrow fixture')return route.fulfill({json:{answer:'Try **Nf3**.',boardAction:{fen:route.request().postDataJSON().fen,uci:'g1f3'}}});
   if(path==='/api/coach'&&route.request().method()==='POST'&&route.request().postDataJSON()?.question==='Show a teaching example')return route.fulfill({json:{answer:'Here is an example game.',examples:[{type:'game',title:'Example White vs Example Black',pgn:'1. e4 e5 *'}]}});
   if(path==='/api/coach'&&route.request().method()==='POST'&&route.request().postDataJSON()?.question==='Usage limit fixture')return route.fulfill({status:429,json:{code:'daily_chat_limit'}});
   if(path==='/api/coach'||path==='/api/coach-research'||path==='/api/coach-voice')return route.fulfill({status:503,json:{error:'Inactive provider (offline QA)',fallback:true}});
   if(path==='/api/coach-account')return route.fulfill({json:{tier:'lite',aiEnabled:false,neuralVoiceReady:false,wallet:{available:0,regular:0,bonus:0,reserved:0,dailyGrantPending:true,dailyGrant:10},usage:{messages:0,messageLimit:8,deepReviews:0,deepReviewLimit:2,voiceSeconds:0,voiceSecondsLimit:0,resetsAt:'UTC'},plans:[],models:[],products:[],paymentsEnabled:false,manualEnabled:false,bachsEnabled:false,manualBank:null}});
   return route.fulfill({json:{preferences:{rememberCoaching:false},memories:[],payments:[],conversations:[],tickets:[],notifications:[],gifts:[],goals:[],games:[],account:{},stats:{},recentGames:[]}});
  });
  for(const view of ['home','login','signup','play','coach','admin','support','overview','billing','progress','training','notebook','library','connections','notifications','rewards','privacy','help']){
   await page.goto('http://127.0.0.1:5181/__qa');await page.waitForFunction(()=>window.ready);
   await page.evaluate(async view=>{
    const root=document.getElementById('app');const {supabase}=await import('/src/auth/supabase.ts');supabase.auth.getSession=async()=>({data:{session:{access_token:'fixture-session',user:{id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',user_metadata:{username:'qa-player',display_name:'QA Player'}}}},error:null});
    const back=()=>{};const logout=()=>{window.__qaLogoutCalled=true;};
    if(view==='home')(await import('/src/public/PublicPages.ts')).renderPublicLanding(root);
    else if(['login','signup'].includes(view))(await import('/src/public/PublicPages.ts')).renderPublicAuth(root,{mode:view,staff:false,playerName:'',error:'',notice:''});
    else if(view==='play'){supabase.auth.onAuthStateChange=()=>({data:{subscription:{unsubscribe(){}}}});history.replaceState(null,'','/?autostart=1');await import('/src/main.ts');}
    else if(view==='coach'){window.SpeechRecognition=class{start(){window.__qaMicStarts=(window.__qaMicStarts||0)+1;if(window.__qaAllowMic){window.__qaRecognition=this;}else{queueMicrotask(()=>this.onerror?.({error:'not-allowed'}));}}stop(){this.onend?.();}};(await import('/src/coach/CoachClassroom.ts')).mountCoachClassroom(root,'QA Player','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',back,logout);}
    else if(view==='admin')(await import('/src/admin/CedarAdmin.ts')).mountCedarAdmin(root,back,logout);
    else if(view==='support')(await import('/src/support/CedarSupport.ts')).mountCedarSupport(root,back,"",logout);
    else (await import('/src/hub/CedarHub.ts')).mountCedarHub(root,{userId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',onBack:back,onCoach:back,onSupport:back,onAccount:back,onLogout:logout},view);
   },view);
   await page.waitForTimeout(180);
   if(view==='play'){await page.waitForFunction(()=>Boolean(window.__WOODEN_CHESS_DEBUG__),{timeout:45000});const pieces=await page.evaluate(()=>window.__WOODEN_CHESS_DEBUG__.controller.getSnapshot().pieces.filter(p=>!p.captured).length);if(pieces!==32||await page.locator('.flat-board .flat-square').count()!==64||await page.locator('.flat-board-shell .flat-coordinate').count()!==16)throw Error('2D initial position is not ready');
    await page.getByRole('button',{name:'Open game options'}).click();await page.getByRole('button',{name:'↻ Flip board'}).click();if(await page.locator('.flat-square').first().getAttribute('data-square')!=='h1')throw Error('2D flip orientation');
    const matchAppearance=page.getByRole('combobox',{name:'Appearance'});await matchAppearance.waitFor();await matchAppearance.selectOption('dark');await page.waitForFunction(()=>document.documentElement.dataset.cedarTheme==='dark');await matchAppearance.selectOption('light');
    await page.getByRole('button',{name:'Close settings'}).click();
    await drag(page,'.flat-board','e2','e5');
    if(await page.evaluate(()=>window.__WOODEN_CHESS_DEBUG__.controller.getSnapshot().moveCount)!==0)throw Error('Illegal match drag changed position');
    await page.evaluate(()=>{const d=window.__WOODEN_CHESS_DEBUG__;for(const move of ['f2f3','e7e5','g2g4','d8h4'])if(!d.controller.applyUciMove(move))throw Error('Fixture move rejected');d.sync();});
    await page.locator('.cedar-match-result').waitFor();if(!await page.getByRole('button',{name:'Review with Cedar'}).isVisible())throw Error('Post-match Cedar review missing');const rects=await page.evaluate(()=>{const b=document.querySelector('.flat-board').getBoundingClientRect(),r=document.querySelector('.cedar-match-result').getBoundingClientRect();return {overlap:b.left<r.right&&b.right>r.left&&b.top<r.bottom&&b.bottom>r.top};});if(rects.overlap)throw Error('Result overlaps board');
   }
   if(view==='home'){const grid=await page.locator('[data-landing-demo]').evaluate(el=>{const cells=[...el.querySelectorAll('[data-square]')];const boxes=cells.map(c=>c.getBoundingClientRect());return {count:cells.length,pieces:el.querySelectorAll('.flat-piece-svg').length,heights:boxes.map(b=>b.height),widths:boxes.map(b=>b.width)};});if(grid.count!==64||grid.pieces!==32||Math.max(...grid.heights)-Math.min(...grid.heights)>1||Math.max(...grid.widths)-Math.min(...grid.widths)>1)throw Error('Preview grid must have 64 equal squares and 32 pieces');}
   if(view==='coach'){
    if(await page.locator('#coach-library-search, #coach-library-query, #coach-library').count())throw Error('Manual knowledge search is still visible');
    const tour=page.locator('#coach-tour-dialog');await tour.waitFor({timeout:100100});
    const visited=[];for(let i=0;i<10;i++){
      visited.push(await tour.locator('#coach-tour-title').textContent());
      if(await page.locator('.coach-tour-highlight').count()!==1)throw Error('Tour must highlight exactly one interface target');
      if(await tour.evaluate(e=>e.matches(':modal')))throw Error('Tour obscures the whole interface with a modal');
      if(i===1){
        const before=await page.locator('#coach-ply').textContent();
        if(await tour.locator('.coach-tour-demo-square').count()!==64)throw Error('Sample board does not have 64 squares');
        await tour.locator('#coach-tour-demo-next').click();
        if(await tour.locator('.coach-tour-demo-board .coach-move-arrow').getAttribute('data-to')!=='e4')throw Error('Sample arrow missing');
        if(await page.locator('#coach-ply').textContent()!==before)throw Error('Tutorial modified the actual game');
        await tour.locator('#coach-tour-mute').click();if(await tour.locator('#coach-tour-mute').getAttribute('aria-pressed')!=='true')throw Error('Narration mute not applied');
      }
      await tour.locator('#coach-tour-next').click();
    }
    if(!visited.includes('Import from Chess.com')||!visited.includes('Import from Lichess'))throw Error('Import tutorials missing');
    const setup=page.getByRole('dialog',{name:'Set up your coach'});
    await setup.waitFor({timeout:10000});
    if(!await setup.getByRole('button',{name:'Learn as I play'}).isVisible())throw Error('Adaptive setup missing');
    await setup.locator('#coach-setup-title').scrollIntoViewIfNeeded();
    await page.waitForTimeout(350);
    if(await page.locator('#coach-model').count())throw Error('Manual AI model selector is still exposed');
    if((await page.locator('#coach-reasoning option').allTextContents()).join(',')!=='Automatic,Light')throw Error('Lite reasoning choices must be restricted');
    if((await page.locator('#coach-voice-style option').allTextContents()).join(',')!=='Natural conversation')throw Error('Lite must not expose expressive voice');
    if(!await page.locator('#coach-game-title').textContent().then(t=>t.includes('Assisted practice')))throw Error('Coach Arena did not start in interactive practice');
    await setup.getByRole('radio',{name:/Tactics/}).check();
    const fits=await setup.evaluate(dialog=>{const rect=dialog.getBoundingClientRect();return rect.left>=0&&rect.right<=innerWidth+1&&rect.bottom<=innerHeight+1&&dialog.scrollWidth<=dialog.clientWidth+1;});
    if(!fits)throw Error('Coaching setup exceeds viewport');
    await setup.getByRole('button',{name:'Save preferences'}).click();
    await setup.waitFor({state:'hidden'});
    const appearance=page.getByRole('combobox',{name:'Appearance'});await appearance.waitFor();
    const square=page.locator('#coach-board .coach-square.light').first();
    const beforeSquare=await square.evaluate(e=>getComputedStyle(e).backgroundColor);
    await appearance.selectOption('dark');
    if(await page.locator('html').getAttribute('data-cedar-theme')!=='dark')throw Error('Dark appearance not applied');
    if(await page.locator('.coach-latest').evaluate(e=>getComputedStyle(e).backgroundColor)!=='rgb(25, 43, 36)')throw Error('Coach card did not adopt dark surface');
    if(await square.evaluate(e=>getComputedStyle(e).backgroundColor)!==beforeSquare)throw Error('Appearance changed the chessboard squares');
    if(await page.evaluate(()=>localStorage.getItem('cedar:appearance:v1'))!=='dark')throw Error('Appearance was not persisted');
    await page.emulateMedia({colorScheme:'light'});await appearance.selectOption('auto');
    await page.waitForFunction(()=>document.documentElement.dataset.cedarTheme==='light');
    await page.emulateMedia({colorScheme:'dark'});await page.waitForFunction(()=>document.documentElement.dataset.cedarTheme==='dark');
    await appearance.selectOption('light');await page.waitForFunction(()=>document.documentElement.dataset.cedarTheme==='light');
    await page.emulateMedia({colorScheme:'light'});
    await page.locator('[data-open-import="pgn"]').click();
    for(const selector of ['#coach-import-pgn','#coach-export','#coach-import-fen','[data-open-import="chesscom"]','[data-import-tab="lichess"]']){
      const style=await page.locator(selector).evaluate(el=>({height:el.getBoundingClientRect().height,radius:parseFloat(getComputedStyle(el).borderRadius),cursor:getComputedStyle(el).cursor}));
      if(style.height<43||style.radius<6||style.cursor!=='pointer')throw Error('Unstyled or undersized study button: '+selector);
    }
    await page.locator('[data-open-import="chesscom"]').click();
    if(await page.locator('[data-import-tab="chesscom"]').getAttribute('aria-pressed')!=='true')throw Error('Import source state missing');
    await page.locator('#coach-online-username').fill('fixture');
    await page.locator('#coach-online-fetch').click();
    await page.locator('[data-import-tab="lichess"]').click();
    if(await page.locator('[data-open-import="lichess"]').getAttribute('aria-pressed')!=='true')throw Error('Import shortcut state missing');
    await page.locator('#coach-online-fetch').click();
    await page.locator('#coach-online-list').getByText('Lichess Fixture',{exact:false}).waitFor();
    await page.waitForTimeout(550);
    if(await page.locator('#coach-online-list').getByText('ChessCom Fixture',{exact:false}).count())throw Error('Stale Chess.com result appeared in Lichess');
    await page.locator('[data-open-import="pgn"]').click();
    await page.locator('#coach-import-panel > summary').click();
    if(!await page.evaluate(()=>JSON.parse(localStorage.getItem('cedar:coach-practice-preferences:v1:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')||'null')?.focus==='tactics'))throw Error('Coach preferences were not saved locally');
    if(width===1280||width===390){
      await drag(page,'#coach-board','e2','e5',width===390);
      if(await page.locator('#coach-ply').textContent()!=='0 / 0 plies')throw Error('Illegal coach drag changed position');
      await drag(page,'#coach-board','e2','e4',width===390);
    }else{
      await page.locator('#coach-board [data-square="e2"]').click();
      await page.locator('#coach-board [data-square="e4"]').click();
    }
    await page.waitForFunction(()=>document.querySelector('#coach-ply')?.textContent==='2 / 2 plies',undefined,{timeout:15000});
    if(await page.locator('#coach-turn').textContent()!=='White to move')throw Error('Cedar did not return the turn to the player');
    await page.locator('#coach-reset').click();

    const labels=async()=>page.locator('#coach-board .coach-coordinate').allTextContents();
    const first=await labels();
    if(first.length!==16)throw Error('Coach board requires 16 coordinate labels');
    if(await page.locator('#coach-board button').first().getAttribute('data-square')!=='a8')throw Error('White board orientation');
    await page.locator('#coach-flip').click();
    if(await page.locator('#coach-board button').first().getAttribute('data-square')!=='h1')throw Error('Black board orientation');
    if((await labels()).length!==16)throw Error('Flipped board lost coordinates');
    await page.locator('#coach-flip').click();
    // Hold device playback to verify that both reply surfaces wait for the real start event.
    await page.evaluate(()=>{const synth=window.speechSynthesis;window.__qaOriginalSpeak=synth.speak;synth.speak=u=>{window.__qaHeldUtterance=u;};});
    await page.getByRole('textbox',{name:'Ask Cedar a chess question'}).fill('Explain a fork');await page.getByRole('button',{name:'Send question'}).click();
    await page.locator('#coach-caption-read').waitFor();
    await page.waitForFunction(()=>Boolean(window.__qaHeldUtterance));
    if(await page.locator('#coach-latest-text').textContent()!=='Preparing voice…')throw Error('Caption appeared before playback');
    if(await page.locator('#coach-messages').getByText('A fork attacks two or more targets with one piece.',{exact:false}).count())throw Error('Chat reply appeared before playback');
    await page.evaluate(()=>window.__qaHeldUtterance.onstart?.());
    await page.locator('#coach-messages').getByText('A fork attacks two or more targets with one piece.',{exact:false}).waitFor();
    if(!(await page.locator('#coach-latest-text').textContent()).includes('A fork attacks two or more targets with one piece.'))throw Error('Coach bar caption was not revealed with speech');
    await page.evaluate(()=>{window.__qaHeldUtterance.onend?.();window.speechSynthesis.speak=window.__qaOriginalSpeak;});
    await page.locator('#coach-latest-toggle').click();if(await page.locator('#coach-latest-body').isVisible())throw Error('Coach card failed to collapse');
    await page.locator('#coach-latest-toggle').click();if(!await page.locator('#coach-latest-body').isVisible())throw Error('Coach card failed to expand');
    const boardRect=await page.locator('#coach-board').boundingBox();if(!boardRect||Math.abs(boardRect.width-boardRect.height)>2)throw Error('Coach board is not square');
    // Other fixture checks exercise text-only delivery without depending on browser speech availability.
    if(width===1280){
      await page.evaluate(()=>{
        const synth=window.speechSynthesis;window.__qaOriginalSpeak=synth.speak;window.__qaStreamUtterances=[];synth.speak=u=>window.__qaStreamUtterances.push(u);
        const originalFetch=window.fetch;window.__qaOriginalFetch=originalFetch;
        window.fetch=(input,init)=>{if(String(input).endsWith('/api/coach')&&JSON.parse(init?.body||'{}').question==='Streaming fixture'){
          if(!JSON.parse(init.body).streamReply)throw Error('Streaming not requested');
          const encoder=new TextEncoder();return Promise.resolve(new Response(new ReadableStream({start(controller){
            controller.enqueue(encoder.encode(JSON.stringify({type:'sentence',text:'A knight can attack two pieces at once.'})+'\n'));
            window.__qaReleaseFinal=()=>{controller.enqueue(encoder.encode(JSON.stringify({type:'done',answer:'A knight can attack two pieces at once. That tactic is called a fork.'})+'\n'));controller.close();};
          }}),{headers:{'Content-Type':'application/x-ndjson'}}));
        }return originalFetch(input,init);};
      });
      await page.locator('#coach-question').fill('Streaming fixture');await page.locator('#coach-send').click();
      await page.waitForFunction(()=>window.__qaStreamUtterances.length===1);
      await page.evaluate(()=>window.__qaStreamUtterances[0].onstart?.());
      if(!(await page.locator('#coach-latest-text').textContent()).includes('A knight can attack two pieces at once.'))throw Error('First streaming sentence not displayed');
      if((await page.locator('#coach-latest-text').textContent()).includes('That tactic'))throw Error('Second caption appeared before playback');
      await page.evaluate(()=>{window.__qaReleaseFinal();window.__qaStreamUtterances[0].onend?.();});
      await page.waitForFunction(()=>window.__qaStreamUtterances.length===2);
      await page.evaluate(()=>window.__qaStreamUtterances[1].onstart?.());
      if(!(await page.locator('#coach-latest-text').textContent()).includes('That tactic is called a fork.'))throw Error('Second streaming sentence not displayed');
      await page.evaluate(()=>{window.__qaStreamUtterances[1].onend?.();window.speechSynthesis.speak=window.__qaOriginalSpeak;window.fetch=window.__qaOriginalFetch;});
      await page.locator('#coach-send').waitFor();await page.waitForFunction(()=>!document.querySelector('#coach-send').disabled);
    }
    await page.locator('#coach-sync-caption').uncheck();
    if(!await page.evaluate(()=>JSON.parse(localStorage.getItem('cedar-coach-history:v1:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')||'[]').some(c=>c.messages.some(m=>m.text==='Explain a fork'))))throw Error('Conversation was not automatically saved');
    if(await page.locator('#coach-voice-preference, #coach-neural').count())throw Error('Voice selection is exposed');
    const question=page.getByRole('textbox',{name:'Ask Cedar a chess question'});
    if(await page.locator('#coach-read-aloud').count())throw Error('Read replies aloud checkbox still exists');
    await question.fill('Arrow fixture');await page.getByRole('button',{name:'Send question'}).click();
    await page.locator('#coach-messages .coach-bubble.coach strong').getByText('Nf3',{exact:true}).waitFor();
    const arrow=page.locator('#coach-board .coach-move-arrow');await arrow.waitFor();
    if(await arrow.getAttribute('data-from')!=='g1'||await arrow.getAttribute('data-to')!=='f3')throw Error('Recommendation arrow missing');
    await page.locator('#coach-flip').click();
    if(await arrow.getAttribute('data-to')!=='f3')throw Error('Arrow lost after flip');
    await page.locator('#coach-flip').click();
    await question.fill('Usage limit fixture');
    const send=page.getByRole('button',{name:'Send question'});
    await question.fill('Show a teaching example');await send.click();await page.locator('#coach-messages .coach-teaching-examples').getByText('Example White vs Example Black').waitFor();
    await question.fill('Usage limit fixture');
    await send.click();
    const limit=page.getByRole('dialog',{name:"You've reached your daily coaching limit"});
    await limit.waitFor();
    if(await limit.getByRole('link',{name:'Request an upgrade'}).getAttribute('href')!=='/plans')throw Error('Missing upgrade path');
    await limit.getByRole('button',{name:'Continue with free features'}).click();
    if(await question.inputValue()!=='Usage limit fixture')throw Error('Limit discarded the draft');
    await question.fill('');

    if(width===1280){
      await page.locator('#coach-explore').click();
      if(await page.locator('[data-mode]').count())throw Error('Mandatory coaching mode selector is visible');
      const move=async(from,to)=>{
        await page.locator(`#coach-board [data-square="${from}"]`).click();
        await page.locator(`#coach-board [data-square="${to}"]`).click();
      };
      const checkBoard=async(expected)=>{
        const index=boardRequests.length;
        await question.fill('Board state fixture');
        await send.click();
        await page.getByText('Board context captured.',{exact:true}).nth(index).waitFor();
        const req=boardRequests[index];
        if(JSON.stringify(req.recentMoves)!==JSON.stringify(expected)||!req.historyStartFen||!req.fen||req.mode)
          throw Error('Board context does not match the current replay cursor');
      };
      await move('e2','e4');await move('d7','d5');await move('e4','d5');
      await checkBoard(['e4','d5','exd5']);
      await page.locator('#coach-prev').click();
      await checkBoard(['e4','d5']);
      await page.locator('#coach-next').click();
      await checkBoard(['e4','d5','exd5']);
      await page.locator('#coach-reset').click();
      boardRequests.length=0;
      await checkBoard([]);
      await page.locator('[data-open-import="pgn"]').click();
      await page.locator('#coach-pgn').fill('[Event "Guided fixture"]\n[White "Test White"]\n[Black "Test Black"]\n[Result "1/2-1/2"]\n\n1. e4 e5 2. Nf3 Nc6 1/2-1/2');
      await page.locator('#coach-import-pgn').click();
      if(await page.locator('#coach-ply').textContent()!=='0 / 4 plies')throw Error('Imported game must start at the beginning');
      if(!await page.locator('#coach-guide-white').isVisible())throw Error('Imported side confirmation is missing');
      await page.locator('#coach-guide-white').click();
      await page.waitForFunction(()=>/^[1-4] \/ 4 plies$/.test(document.querySelector('#coach-ply')?.textContent||''),undefined,{timeout:20000});
      await page.locator('#coach-guide-skip').click();
      await page.locator('#coach-last').click();
      if(await page.locator('#coach-turn').textContent()!=='Recorded result · Draw')throw Error('Declared PGN draw not shown at end');
      await page.locator('#coach-first').click();
      await page.waitForTimeout(900);
      if(await page.locator('#coach-ply').textContent()!=='0 / 4 plies')throw Error('Paused replay continued after manual navigation');
      await page.locator('#coach-reset').click();
    }

    const lab=page.locator('.coach-scout-panel');await lab.locator('summary').click();
    await page.locator('#coach-scout-name').fill('Opponent');
    await page.locator('#coach-scout-pgn').fill('[Event "Scouting fixture"]\n[White "Opponent"]\n[Black "Peter"]\n[Result "1/2-1/2"]\n\n1. e4 e5 1/2-1/2'.replaceAll('\\n','\n'));
    await page.locator('#coach-scout-paste').click();
    await page.locator('#coach-scout-results').getByText('1 games · 0 wins · 1 draws · 0 losses').waitFor();
    await page.locator('#coach-scout-clear').click();await lab.locator('summary').click();
    if(await page.locator('#coach-live-interrupt').count())throw Error('Manual interruption button remains');
    if(await page.evaluate(()=>window.__qaMicStarts||0))throw Error('Board moves or typed messages activated microphone');
    await page.locator('#coach-live-toggle').click();await page.getByText('Microphone permission was denied.',{exact:false}).waitFor();
    await page.evaluate(()=>{window.__qaAllowMic=true;});
    await page.locator('#coach-live-toggle').click();
    await page.waitForFunction(()=>Boolean(window.__qaRecognition));
    await page.evaluate(()=>window.__qaRecognition.onresult({results:[[{transcript:'Explain a pin'}]]}));
    await page.locator('#coach-messages').getByText('A pin occurs when moving a piece', {exact:false}).waitFor();
    if(await page.evaluate(()=>window.__qaMicStarts)!==2)throw Error('A reply restarted the microphone');
    await page.evaluate(()=>window.__qaRecognition.onresult({results:[[{transcript:'Wait please'}]]}));
    if(await page.evaluate(()=>window.__qaMicStarts)!==2)throw Error('Interruption restarted the microphone');
    await page.locator('#coach-live-toggle').click();

   }
   if(!["home","login","signup","play"].includes(view)){const signout=page.locator("button[data-cedar-logout]");if(await signout.count()!==1)throw Error("Missing sign out: "+view);await signout.click();if(!await page.evaluate(()=>window.__qaLogoutCalled===true))throw Error("Sign out callback not wired: "+view);}
   await page.keyboard.press('Tab');
   const state=await page.evaluate(()=>({keyboardFocus:document.activeElement?.tagName,width:innerWidth,scroll:document.documentElement.scrollWidth,body:document.body.innerText.includes('This page is temporarily unavailable')}));
   if(state.scroll>width+1||state.body){failures++;console.error('Layout failure',JSON.stringify({width,view,...state}));}
   results.push({width,view,...state,errors:[...errors]});
   if([390,1280].includes(width))await page.screenshot({path:output+'/'+view+'-'+width+'.png',fullPage:true});
  }
  if(errors.length){failures+=errors.length;console.error('Browser errors',JSON.stringify({width,errors}));}await page.close();
 }
}catch(e){failures++;throw e;}finally{await browser.close();await server.close();await fs.writeFile(output+'/results.json',JSON.stringify({mode:'OFFLINE_UI_FIXTURES_NO_LIVE_PROVIDER',failures,results},null,2));}
console.log(JSON.stringify({pages:results.length,failures,output}));if(failures)process.exitCode=1;
