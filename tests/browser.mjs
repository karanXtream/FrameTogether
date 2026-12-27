import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync,spawn} from 'node:child_process';
import {chromium} from 'playwright-core';

const temporary=await mkdtemp(join(tmpdir(),'frame-qa-'));
const clean=async()=>rm(temporary,{recursive:true,force:true});
const port=Number(process.env.BROWSER_TEST_PORT??43272);
const base=`http://127.0.0.1:${port}`;
const cli=spawn(process.execPath,['--experimental-strip-types','server/index.ts'],{
  env:{...process.env,NODE_ENV:'development',PUBLIC_ORIGIN:base,HOST:'127.0.0.1',PORT:String(port)},
  stdio:['ignore','pipe','pipe']
});
let logs='';
cli.stderr.on('data',data=>logs+=data);
cli.stdout.on('data',data=>logs+=data);
let browser;
try {
  for(let i=0;i<100;i++){
    if(await fetch(base).then(r=>r.ok).catch(()=>false))break;
    if(i===99)throw new Error('server failed to start: '+logs);
    await new Promise(r=>setTimeout(r,100));
  }
  function generate(output,args) {
    const out=join(temporary,output);
    const p=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','lavfi',...args,out],{encoding:'utf8'});
    if(p.status!==0)throw new Error(p.stderr||p.error||'ffmpeg failed');
    return out;
  }
  const video=generate(process.env.TEST_MKV?'test-pattern.mkv':'test-pattern.webm',process.env.TEST_MKV?['-i','testsrc2=size=320x180:rate=12','-f','lavfi','-i','sine=frequency=400','-t','42','-c:v','mpeg4','-c:a','ac3']:['-i','testsrc2=size=320x180:rate=12','-t','42','-an','-threads','2','-c:v','libvpx','-deadline','realtime','-b:v','220k']);
  const first=generate('blue.png',['-i','color=blue:s=160x96','-frames:v','1','-threads','1']);
  const second=generate('orange.png',['-i','color=orange:s=160x96','-frames:v','1','-threads','1']);
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  const host=await (await browser.newContext({viewport:{width:1440,height:960}})).newPage();
  const guest=await (await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2})).newPage();
  const third=await (await browser.newContext()).newPage();
  const errors=[];
  for(const p of [host,guest,third])p.on('pageerror',e=>errors.push(e.message));
  const ranges=[];
  let guestMime;
  guest.on('response',r=>{if(r.status()===206)guestMime=r.headers()['content-type']});
  host.on('console',msg=>{if(msg.type()==='warning')console.warn(msg.text())});
  guest.on('response',r=>{if(r.url().includes('/api/media/')&&r.status()===206)ranges.push(r.headers()['content-range'])});
  const click=(p,name)=>p.getByRole('button',{name,exact:true}).first().click();
  await host.goto(base);
  await host.getByRole('heading',{name:/distance shouldn.t stop movie night/i}).waitFor();
  const visual=process.env.QA_SCREENSHOTS;
  if(visual){ await mkdir(visual,{recursive:true}); await host.screenshot({path:join(visual,'landing.png'),fullPage:true});}
  // Setup labels are named semantically in the shipped UI.
  await click(host,'Create room');
  const make=host.getByRole('dialog',{name:'Create your room'});
  await make.getByLabel('Your nickname').fill('Karan');
  await make.getByRole('button',{name:'Create room',exact:true}).click();
  await host.waitForURL('**/room/**');
  const roomURL=host.url();
  assert(!new URL(roomURL).search);
  const invite=host.getByRole('dialog',{name:'Bring someone in'});
  await invite.waitFor();
  const code=await invite.getByRole('textbox',{name:'Secret code',exact:true}).inputValue();
  assert.match(code,/^\d{6}$/);
  await invite.getByRole('button',{name:'Close',exact:true}).click();
  for(const [page,name] of [[guest,'Meera'],[third,'Dev']]){
    await page.goto(roomURL);
    const form=page.getByRole('dialog',{name:'Join a room'});
    await form.getByLabel('Your nickname').fill(name);
    await form.getByLabel('Secret code').fill(code);
    await form.getByRole('button',{name:'Enter room'}).click();
    await page.getByRole('heading',{name:'Movie Night.'}).waitFor();
  }
  assert(await guest.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'No mobile horizontal overflow');
  if(visual)await guest.screenshot({path:join(visual,'room-mobile.png'),fullPage:true});
  // Local file: source selects, guest requests the original bytes via Range.
  await click(host,'Add media');
  await host.getByLabel('Choose a local video').setInputFiles(video);
  await click(host,'Share with room');
  await guest.locator('video').waitFor();
  await guest.waitForFunction(()=>document.querySelector('video')?.readyState>=1);
  await host.waitForFunction(()=>document.querySelector('video')?.readyState>=1);
  if(process.env.TEST_MKV)assert.equal(guestMime,'video/mp4');
  await click(host,'Play');
  // Some fresh browsers require a user gesture to enable media.
  const sync=guest.getByRole('button',{name:/enable playback/i});
  if(await sync.first().isVisible())await sync.first().click();
  await host.waitForFunction(()=>{const v=document.querySelector('video');return v&&!v.paused&&v.currentTime>.15});
  await click(host,'Forward 10 seconds');
  await guest.waitForFunction(()=>document.querySelector('video')?.currentTime>8.8);
  await click(host,'Pause');
  await guest.waitForFunction(()=>document.querySelector('video')?.paused===true);
  const times=await Promise.all([host,guest,third].map(p=>p.locator('video').evaluate(v=>v.currentTime)));
  assert(Math.max(...times)-Math.min(...times)<2,`drift after seek: ${times}`);
  assert(ranges.length>0,'Guest must receive a real HTTP 206 file response');
  // Shared chat and synchronized images.
  await guest.getByRole('button',{name:'Chat',exact:true}).filter({visible:true}).first().click();
  const message=guest.getByRole('textbox',{name:/message/i}).last();
  await message.fill('Two different devices, same room.');
  await guest.getByRole('button',{name:'Send message',exact:true}).click();
  await host.getByText('Two different devices, same room.',{exact:true}).waitFor();
  await click(host,'Add media');
  await click(host,'Photos');
  await host.getByLabel('Choose photos').setInputFiles([first,second]);
  await click(host,'Share with room');
  await guest.getByAltText('blue.png',{exact:true}).waitFor();
  await click(host,'Next photo');
  await guest.getByAltText('orange.png',{exact:true}).waitFor();
  await guest.reload();
  await guest.getByAltText('orange.png',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log(`Browser QA passed: 3 isolated Chromium contexts, mobile join, guest media ranges (${ranges.length}), synchronized play/pause/seek, chat, slideshow navigation and session restore.`);
} catch(e) {
  console.error(logs);
  // Browser screenshots are optional and intended for developer-run QA.
  if(process.env.QA_SCREENSHOTS&&browser)for(const [i,ctx] of browser.contexts().entries()){
    const page=ctx.pages()[0];
    if(page)await page.screenshot({path:resolve(process.env.QA_SCREENSHOTS,`failure-${i}.png`),fullPage:true}).catch(()=>{});
  }
  throw e;
} finally {
  await browser?.close();
  cli.kill('SIGTERM');
  await clean();
}
