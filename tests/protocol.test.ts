import {test} from 'node:test';
import assert from 'node:assert/strict';
import {io, type Socket} from 'socket.io-client';
import {randomUUID} from 'node:crypto';
import {createWatchServer} from '../server/index.ts';
import {MAX_CHUNK_BYTES,parseYouTube,type Room,type JoinResult,type Ack,type ReadRequest} from '../shared/protocol.ts';

type MemberSession=Extract<JoinResult,{ok:true}>;
type TestOptions={idleMs?:number;reconnectMs?:number};
async function fixture(options:TestOptions={}) {
  const instance=createWatchServer({...options,secureCookies:false});
  const sockets:Socket[]=[];
  await new Promise<void>(resolve=>instance.server.listen(0,'127.0.0.1',resolve));
  const addr=instance.server.address();
  assert(addr && typeof addr!=='string');
  const base=`http://127.0.0.1:${addr.port}`;
  async function cookie() {
    const res=await fetch(base+'/api/session',{method:'POST',headers:{Origin:base}});
    assert(res.ok, `session HTTP ${res.status}`);
    const raw=res.headers.get('set-cookie')!;
    assert.match(raw,/HttpOnly/i);
    assert.match(raw,/SameSite=Strict/i);
    return raw.split(';')[0];
  }
  async function connect(cookieValue?:string) {
    const session=cookieValue??await cookie();
    const socket=io(base,{forceNew:true,reconnection:false,autoConnect:false,extraHeaders:{Cookie:session,Origin:base}});
    const snapshots:Room[]=[];
    const closed:string[]=[];
    socket.on('room:state',(room:Room)=>snapshots.push(room));
    socket.on('room:closed',(reason:string)=>closed.push(reason));
    sockets.push(socket);
    await new Promise<void>((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('socket connect timeout')),2500);
      socket.once('connect',()=>{clearTimeout(timer);resolve()});
      socket.once('connect_error',err=>{clearTimeout(timer);reject(err)});
      socket.connect();
    });
    return {socket,cookie:session,snapshots,closed,latest:()=>snapshots.at(-1)};
  }
  return {base,connect,cookie,close:async()=>{sockets.forEach(s=>s.disconnect());await instance.close()}};
}
const req=async<T>(socket:Socket,event:string,data:unknown):Promise<T>=>await socket.timeout(2500).emitWithAck(event,data);
const action=(socket:Socket,data:unknown)=>req<Ack>(socket,'room:action',data);
function good<T extends {ok:boolean}>(r:T):Extract<T,{ok:true}> {
  assert.equal(r.ok,true,JSON.stringify(r));
  return r as Extract<T,{ok:true}>;
}
const denied=(result:{ok:boolean})=>assert.equal(result.ok,false);
async function waitFor(predicate:()=>boolean) {
  for(let n=0;n<100;n++){if(predicate())return;await new Promise(r=>setTimeout(r,20))}
  assert.fail('condition did not converge');
}
async function room(socket:Socket,name='Host'):Promise<MemberSession>{
  return good(await req<JoinResult>(socket,'room:create',{name}));
}
const join=(socket:Socket,host:MemberSession,name='Guest')=>req<JoinResult>(socket,'room:join',{roomId:host.state.id,code:host.code,name});
const actPlay=(room:Room,position:number,playing:boolean)=>({type:'playback',position,playing,rate:1,revision:room.playback.revision});

test('YouTube parser uses only valid IDs and explicit YouTube hosts',()=>{
  const id='example1234';
  assert.equal(parseYouTube('https://www.youtube.com/watch?v='+id),id);
  assert.equal(parseYouTube('https://youtu.be/'+id+'?si=invite'),id);
  assert.equal(parseYouTube('https://www.youtube.com/shorts/'+id),id);
  assert.equal(parseYouTube('https://example.invalid/watch?v='+id),null);
  assert.equal(parseYouTube('https://www.youtube.com/watch?v=VIDEO_ID'),null);
});

test('separate code, host authorization, shared clocks, lock and transient chat',async t=>{
  const f=await fixture();
  t.after(f.close);
  const host=await f.connect(),guest=await f.connect(),third=await f.connect();
  const home=await room(host.socket);
  assert.match(home.code!,/^\d{6}$/);
  assert(!JSON.stringify(home.state).includes('resumeToken'));
  assert.notEqual(home.state.id,home.code);
  denied(await req<JoinResult>(guest.socket,'room:join',{roomId:home.state.id,code:home.code==='123456'?'654321':'123456',name:'Guest'}));
  const guestRoom=good(await join(guest.socket,home));
  good(await action(host.socket,{type:'youtube:add',videoId:'example1234'}));
  good(await action(host.socket,{type:'youtube:select',videoId:'example1234'}));
  await waitFor(()=>guest.latest()?.media?.kind==='youtube');
  good(await action(host.socket,{type:'permissions',patch:{controls:'host',locked:true}}));
  denied(await action(guest.socket,actPlay(guest.latest()!,15,true)));
  denied(await join(third.socket,home,'Late viewer'));
  good(await action(host.socket,actPlay(host.latest()!,15,true)));
  await waitFor(()=>guest.latest()?.playback.playing===true);
  assert.equal(guest.latest()?.playback.position,15);
  denied(await action(guest.socket,{type:'permissions',patch:{locked:false}}));
  good(await action(host.socket,{type:'permissions',patch:{controls:'everyone',locked:false}}));
  good(await action(guest.socket,actPlay(guest.latest()!,16,false)));
  await waitFor(()=>host.latest()?.playback.playing===false);
  const friend=good(await join(third.socket,home,'Third'));
  assert.equal(friend.state.playback.position,16);
  good(await action(guest.socket,{type:'chat',text:'See you in the next scene.'}));
  await waitFor(()=>third.latest()?.messages.some(m=>m.text==='See you in the next scene.')??false);
  good(await action(host.socket,{type:'kick',memberId:guestRoom.memberId}));
  await waitFor(()=>guest.closed.length>0);
  denied(await action(guest.socket,{type:'chat',text:'I am no longer in the room.'}));
  good(await action(host.socket,{type:'end'}));
  await waitFor(()=>third.closed.length>0);
});

test('large file ranges are private and read only bounded requested slices',async t=>{
  const f=await fixture();
  t.after(f.close);
  const host=await f.connect(),guest=await f.connect(),visitor=await f.connect();
  const home=await room(host.socket);
  const id=randomUUID();
  const size=3*1024**3;
  const meta={id,name:'Synthetic video.mkv',mime:'video/x-matroska',size,duration:1200};
  const reads:ReadRequest[]=[];
  host.socket.on('media:read',(r:ReadRequest,reply:(data:ArrayBuffer)=>void)=>{
    reads.push(r);
    const chunk = new Uint8Array(r.end-r.start+1).fill(42);
    reply(chunk.buffer);
  });
  good(await action(host.socket,{type:'local',kind:'video',items:[meta]}));
  const url=`${f.base}/api/media/${home.state.id}/${id}`;
  const high=2*1024**3+17;
  const finish=high+MAX_CHUNK_BYTES+88;
  const headers={Range:`bytes=${high}-${finish}`};
  for (const cookie of [null,visitor.cookie,guest.cookie]){
    const denied=await fetch(url,{headers:cookie?{...headers,Cookie:cookie}:headers});
    assert(denied.status>=400);
  }
  assert.equal(reads.length,0);
  const guestRoom=good(await join(guest.socket,home));
  const res=await fetch(url,{headers:{...headers,Cookie:guest.cookie}});
  assert.equal(res.status,206);
  assert.equal(res.headers.get('content-type'),meta.mime);
  assert.equal(res.headers.get('content-range'),`bytes ${high}-${finish}/${size}`);
  assert.match(res.headers.get('cache-control')??'',/no-store/i);
  const received=new Uint8Array(await res.arrayBuffer());
  assert.equal(received.length,finish-high+1);
  assert(received.every(x=>x===42));
  assert(reads.length>=2);
  assert(reads.every(x=>x.id===id&&x.end-x.start+1<=MAX_CHUNK_BYTES));
  assert.equal(reads[0].start,high);
  assert.equal(reads.at(-1)?.end,finish);
  assert.equal((await fetch(url,{method:'HEAD',headers:{Cookie:guest.cookie}})).headers.get('content-length'),String(size));
  assert.equal((await fetch(url,{headers:{Cookie:guest.cookie,Range:`bytes=${size+5}-`}})).status,416);
  good(await action(host.socket,{type:'kick',memberId:guestRoom.memberId}));
  assert((await fetch(url,{headers:{...headers,Cookie:guest.cookie}})).status>=400);
});

test('temporary reconnect restores a member; foreign session cannot resume it',async t=>{
  const f=await fixture({reconnectMs:3000});
  t.after(f.close);
  const host=await f.connect(),guest=await f.connect(),stranger=await f.connect();
  const home=await room(host.socket);
  const membership=good(await join(guest.socket,home));
  const resume={roomId:home.state.id,memberId:membership.memberId,resumeToken:membership.resumeToken};
  guest.socket.disconnect();
  await waitFor(()=>host.latest()?.members.some(m=>m.id===membership.memberId&&!m.online)??false);
  denied(await req<JoinResult>(stranger.socket,'room:resume',resume));
  const reguest=await f.connect(guest.cookie);
  const restored=good(await req<JoinResult>(reguest.socket,'room:resume',resume));
  assert.equal(restored.memberId,membership.memberId);
  assert.equal(restored.state.members.filter(m=>m.id===membership.memberId&&m.online).length,1);
});

test('rotating the invite code does not remove current viewers, and chat can be disabled',async t=>{
  const f=await fixture();
  t.after(f.close);
  const host=await f.connect(),guest=await f.connect(),late=await f.connect();
  const home=await room(host.socket);
  good(await join(guest.socket,home));
  const changed=good(await action(host.socket,{type:'rotate'}));
  assert.notEqual(changed.code,home.code);
  denied(await join(late.socket,home,'Late'));
  good(await join(late.socket,{...home,code:changed.code},'Late'));
  good(await action(guest.socket,{type:'chat',text:'Still here after the code changed.'}));
  good(await action(host.socket,{type:'permissions',patch:{chat:false}}));
  denied(await action(guest.socket,{type:'chat',text:'Chat should be disabled.'}));
});

test('empty and idle rooms are no longer joinable',async t=>{
  const f=await fixture({idleMs:700,reconnectMs:300});
  t.after(f.close);
  const host=await f.connect(),guest=await f.connect();
  const first=await room(host.socket);
  good(await action(host.socket,{type:'leave'}));
  denied(await join(guest.socket,first));
  const second=await room(host.socket);
  await waitFor(()=>host.closed.length>0);
  denied(await join(guest.socket,second));
});
