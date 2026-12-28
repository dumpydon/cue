// Real responsive chat at native window sizes and zoom levels. Disposable data;
// synthetic answers, no provider calls, clipboard writes, or physical capture.
const { app, systemPreferences, desktopCapturer, globalShortcut, screen, session } = require('electron');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), assert = require('node:assert/strict');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cue-responsive-chat-'));
app.setPath('userData', profile); process.env.LOCALAPPDATA = profile;
fs.writeFileSync(path.join(profile, 'cue-data.json'), JSON.stringify({ onboarded:true, provider:'openai', apiKeys:{ openai:'synthetic-only' }, appearanceTheme:'codex-gray', screenShareProtection:false }));
const chats = require('../src/chat-store').createChatStore({ directory:path.join(profile,'chats') });
const chat = chats.create(); chats.rename(chat.id, 'Engineering practice');
const prose = 'A useful explanation starts with the current question, states the relevant constraint, and walks through a small example. The interface should keep the text easy to follow while you resize the window, open the library, or change the reading scale. This paragraph is deliberately long enough to wrap naturally across several lines.';
const answer = '## A readable engineering explanation\n\n' + prose + '\n\n' + prose + '\n\n### Work through the example\n\n1. Keep the original input intact.\n2. Explain the trade-off in a clear order.\n3. Use a bounded queue and handle failure explicitly.\n\n```python\ndef process_request(request_id, payload):\n    # A deliberately long code line must scroll inside the code block.\n    return {"request_id": request_id, "payload": payload, "description": "' + 'wide_code_value_'.repeat(15) + '"}\n```\n\n| Approach | Reason |\n| --- | --- |\n| Bounded work | Keeps the queue under control |\n\nThe recurrence is $T(n) = T(n-1) + 1$.\n\n' + 'unbroken_identifier_'.repeat(45);
for (let i = 0; i < 16; i++) { const ref = chats.begin({ user:'Explain the design and its trade-offs.\n\n' + prose, mode:'ask', scope:'general' }); chats.finish(ref, { answer }); }
chats.flush();
systemPreferences.getMediaAccessStatus = () => 'denied'; systemPreferences.askForMediaAccess = () => { throw Error('Physical permissions forbidden'); }; desktopCapturer.getSources = () => { throw Error('Physical capture forbidden'); };
globalShortcut.register = () => false; globalShortcut.unregister = () => {}; globalShortcut.unregisterAll = () => {};
require('../src/model-catalog').createModelCatalog = () => ({ get:async()=>({models:[],live:false}) });
let requests = 0; require('../src/llm').createLLM = () => ({ready:true,provider:'openai',model:'synthetic',async stream(){requests++;throw Error('Responsive layout must not call a model');}});
const link = require('../vendor/app-link'), Base = link.AppLinkServer;
link.AppLinkServer = class extends Base { constructor(options) { super({...options,appId:options.appId+'.responsive-'+process.pid}); } };
const pause = ms => new Promise(resolve=>setTimeout(resolve,ms));
async function until(check,label){for(let i=0;i<300;i++){if(await check())return;await pause(20);}throw Error('Timed out: '+label);}
const timer=setTimeout(()=>fail(Error('Responsive chat regression timed out')),100000);
function fail(error){clearTimeout(timer);console.error(error);app.exit(1);}
process.on('uncaughtException',fail);process.on('unhandledRejection',fail);process.on('exit',()=>fs.rmSync(profile,{recursive:true,force:true}));
app.on('browser-window-created',(_,win)=>{
  win.hide();win.show=()=>{};win.showInactive=()=>{};win.focus=()=>{};win.webContents.setBackgroundThrottling(false);
  win.webContents.once('did-finish-load',async()=>{
    if(!win.webContents.getURL().endsWith('/renderer/index.html'))return;
    const wc=win.webContents,js=code=>wc.executeJavaScript(code,true),output=path.resolve('.cache/responsive-chat-qa');fs.mkdirSync(output,{recursive:true});
    const area=screen.getPrimaryDisplay().workArea,geometry=require('../src/window-geometry');
    const external=[];session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(details,callback)=>{external.push(details.url);callback({cancel:true});});
    function key(key){wc.emit('before-input-event',{preventDefault(){}},{type:'keyDown',meta:true,key});}
    async function zoom(value){
      key('0');const levels=require('../src/window-zoom').LEVELS,delta=levels.indexOf(value)-levels.indexOf(1);
      for(let i=0;i<Math.abs(delta);i++)key(delta<0?'-':'+');
      await until(()=>js(`Number(getComputedStyle(document.documentElement).getPropertyValue('--native-zoom')) === ${value} && document.querySelector('#theme-zoom-level').textContent === '${Math.round(value*100)}%'`),'native and rendered zoom agree');
    }
    async function settle(){await pause(80);await js('document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).forEach(a=>a.finish());true');}
    async function metrics(){return js(`(()=>{
      const box=selector=>{const e=document.querySelector(selector),r=e.getBoundingClientRect(),s=getComputedStyle(e);return {x:r.left,y:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height,display:s.display,font:s.fontSize}};
      const hit=selector=>{const e=document.querySelector(selector),r=e.getBoundingClientRect();return !!document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest(selector)};
      const m=document.querySelector('#messages');return {panel:box('#panel'),main:box('#panel-main'),header:box('#answer-thread-bar'),feed:box('#messages'),group:box('.response-group'),prose:box('.ai-text p'),user:box('.user-message-body'),composer:box('#composer'),input:box('#input'),action:box('#action-row'),rail:box('#conversation-rail'),scrollWidth:m.scrollWidth,clientWidth:m.clientWidth,bodyScroll:document.scrollingElement.scrollTop,sendHit:hit('#send-btn'),themeHit:hit('#theme-btn'),newChatHit:hit('#new-answer-thread'),codeScrolls:[...document.querySelectorAll('.answer-code pre')].some(e=>e.scrollWidth>e.clientWidth)};
    })()`);}
    async function shot(name){const bounds=win.getBounds();fs.writeFileSync(path.join(output,name+'.png'),(await wc.capturePage({x:300,y:0,width:bounds.width-600,height:bounds.height})).toPNG());}
    const reports=[];
    try{
      await until(()=>js('document.querySelectorAll(".response-group").length === 16'),'restored synthetic thread');
      const cases=[[520,360,.75],[520,360,.9],[520,360,1],[520,360,1.25],[520,360,1.5],[520,360,2],[760,360,2],[900,360,2],[900,360,1.5],[640,420,1.5],[760,600,1],[1200,800,.8],[1500,900,1],[1200,800,1.5],[1000,900,2]];
      for(const [width,height,factor]of cases){
        win.setBounds(geometry.restoreBounds({windowWidth:width,windowHeight:height},area));await zoom(factor);await settle();
        await js('document.querySelector("#messages").scrollTop=0');await settle();
        const m=await metrics();reports.push({width,height,factor,...m});fs.writeFileSync(path.join(output,'metrics.json'),JSON.stringify(reports,null,2));
        const label=`${width}x${height} @ ${factor}`;
        assert.ok(m.group.width<=801,label+': shared reading measure');
        assert.ok(Math.abs(m.prose.width-m.group.width)<2,label+': prose uses its full reading column');
        assert.ok(Math.abs(m.group.x+m.group.width/2-m.main.x-m.main.width/2)<7,label+': centered conversation');
        assert.ok(Math.abs(m.group.x+m.group.width/2-m.composer.x-m.composer.width/2)<7,label+': composer and messages share a center');
        assert.ok(m.user.right<=m.group.right+1&&m.user.width<=m.group.width+1,label+': bubble stays in the reading column');
        assert.equal(m.user.font,m.prose.font,label+': consistent prompt/answer text size');
        assert.ok(m.scrollWidth<=m.clientWidth+1,label+': prose never causes horizontal page scrolling');
        assert.ok(m.feed.height>=20,label+': useful answer space remains');
        assert.ok(m.header.bottom<=m.main.y+1,label+': header cannot overlap the chat');
        assert.ok(m.feed.bottom<=m.action.y+1&&m.action.bottom<=m.composer.y+1,label+': feed and controls cannot overlap');
        assert.ok(m.composer.bottom<=m.panel.bottom+1,label+': composer stays inside panel');
        assert.ok(m.sendHit&&m.themeHit&&m.newChatHit,label+': core controls have working hit targets');
        assert.ok(Math.abs(m.rail.width*factor-28)<1,label+': rail keeps a small native size');
        assert.ok(m.rail.right<=m.group.x+1,label+': rail cannot overlap the text');
        assert.equal(m.bodyScroll,0,label+': only the feed scrolls');
        if(factor===1&&width===520)await shot('compact');
        if(factor===.8&&width===1200)await shot('wide-80-percent');
        if(factor===2&&width===520)await shot('small-200-percent');
        if(factor===2&&width===520){
          await js('document.querySelector("#theme-btn").click()');await settle();
          const menuFits=await js(`(()=>{
            const menu=document.querySelector('#theme-menu'),r=menu.getBoundingClientRect();
            const app=document.querySelector('#app').getBoundingClientRect();
            const active=menu.querySelector('[aria-checked=true]'),b=active.getBoundingClientRect();
            return r.left>=app.left && r.right<=app.right && r.top>=0 && r.bottom<=innerHeight+1
              && document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)?.closest('[role=menuitemradio]')===active;
          })()`);
          assert.ok(menuFits,'theme popup stays inside the visible overlay and works at minimum size / 200%');
          const lastOption=await js(`(()=>{
            const menu=document.querySelector('#theme-menu');
            menu.dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}));
            const option=document.activeElement,r=option.getBoundingClientRect();
            const label=document.createRange();
            label.selectNodeContents(option.children[1]);
            return {
              theme:option.dataset.themeChoice,
              hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('[role=menuitemradio]')===option,
              labelLines:label.getClientRects().length,
            };
          })()`);
          assert.deepEqual(lastOption,{theme:'codex-very-light-gray-pink',hit:true,labelLines:1},'the last theme is reachable with its full label on one line at minimum size / 200%');
          await js('document.activeElement.click()');
          await until(()=>js('document.documentElement.dataset.cueTheme === "codex-very-light-gray-pink" && !document.querySelector("#theme-btn").disabled'),'last theme applies at minimum size');
          await js('document.querySelector("#theme-btn").click(); document.querySelector(\'[data-theme-choice="codex-gray"]\').click()');
          await until(()=>js('document.documentElement.dataset.cueTheme === "codex-gray" && !document.querySelector("#theme-btn").disabled'),'restore the responsive test theme');
        }
        if(factor===1&&width===1500)await shot('wide');
      }
      win.setBounds(geometry.restoreBounds({windowWidth:1200,windowHeight:850},area));await zoom(1);await settle();
      assert((await metrics()).codeScrolls,'wide code scrolls within its own block');
      await js('document.querySelector("#chat-sidebar-toggle").click()');await until(()=>js('!document.querySelector("#chat-sidebar").hidden'),'inline library open');await settle();
      let m=await metrics();assert.ok(m.scrollWidth<=m.clientWidth+1);assert.ok(m.group.width<=m.main.width);await shot('inline-sidebar');
      win.setBounds(geometry.restoreBounds({windowWidth:600,windowHeight:600},area));await settle();
      assert(await js('document.querySelector("#panel-columns").classList.contains("library-compact")'),'narrow library is a contained drawer');
      await js('document.querySelector("#chat-sidebar-close").click()');await settle();
      const draft='    def example():\n\treturn "keep every space"\n\n'+prose.repeat(10);
      await js(`document.querySelector('#input').value=${JSON.stringify(draft)};document.querySelector('#input').dispatchEvent(new Event('input'));true`);
      win.setBounds(geometry.restoreBounds({windowWidth:520,windowHeight:360},area));await zoom(1.25);await settle();
      m=await metrics();assert.ok(m.feed.height>=20,'long drafts leave answer space');assert.equal(await js('document.querySelector("#input").value'),draft,'resize preserves the complete draft');assert.ok(m.sendHit,'draft can still be sent');await shot('compact-draft');
      await js('document.querySelector("#input").value="";document.querySelector("#input").dispatchEvent(new Event("input"));true');
      await zoom(.8);
      const loaded=new Promise(resolve=>wc.once('did-finish-load',resolve));wc.reload();await loaded;await until(()=>js('document.querySelector("#theme-zoom-level").textContent === "80%" && document.querySelectorAll(".response-group").length === 16'),'saved zoom and conversation return after reload');
      assert.equal(JSON.parse(fs.readFileSync(path.join(profile,'cue-data.json'))).windowZoomFactor,.8);
      assert.equal(requests,0);assert.deepEqual(external,[]);clearTimeout(timer);
      console.log('PASS: 15 native size/zoom combinations (75-200%), shared bounded reading column, prompt/answer typography, composer alignment, non-overlapping compact controls and popup, rail scale/hit tests, contained code scrolling, inline/drawer library, long draft preservation, and saved visible zoom. No provider or capture requests.');app.exit(0);
    }catch(error){fail(error);}
  });
});
require('../main');
