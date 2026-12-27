import { Server, Socket } from 'socket.io';
import {
  VIDEO_TYPES,IMAGE_TYPES,MAX_IMAGES,MAX_VIDEO_BYTES,MAX_IMAGE_BYTES,YOUTUBE_ID,EMOJI,parseYouTube
} from '../shared/protocol.ts';
import type {Action,Ack,Chat,FileMeta,FromClient,FromServer,JoinResult,Media,Member,Permissions,Playback,Room,Status,Suggestion} from '../shared/protocol.ts';
import {cleanName,isBool,isPlain,newCode,opaque,problem,Secrets,validOpaque,WindowLimits} from './security.ts';

type SocketData={browser:string,roomId?:string,memberId?:string};
export type WatchSocket=Socket<FromClient,FromServer,Record<string,never>,SocketData>;
export type WatchIO=Server<FromClient,FromServer,Record<string,never>,SocketData>;
type Person=Member&{browser:string;socketId:string|null;resumeHash:string;goneAt:number};
type StoredChat=Omit<Chat,'reactions'>&{votes:Map<string,Set<string>>};
export type Local=Extract<Media,{ownerId:string}>;
export type InternalRoom={
 id:string;codeHash:string;hostId:string;members:Map<string,Person>;media:Media|null;playback:Playback;
 permissions:Permissions;messages:StoredChat[];playlist:string[];suggestions:Suggestion[];typing:Map<string,number>;
 createdAt:number;lastActive:number;version:number;bannedBrowsers:Set<string>
};
export const isLocal=(v:Media|null):v is Local=>!!v&&v.kind!=='youtube';
const maxLife=6*60*60_000;
const maxRooms=100;
const maxMessages=55;
const maxPlaylist=35;
const maxParticipants=8;
const rates=[.25,.5,.75,1,1.25,1.5,1.75,2];
const validFileId=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{8,96}$/.test(v);
const bounded=(v:unknown,min:number,max:number):v is number=>Number.isSafeInteger(v)&&Number(v)>=min&&Number(v)<=max;
const good=()=>({ok:true as const});
const hostError=()=>problem('Only the host can do that.');
const keyed=(roomId:string)=>'room:'+roomId;

function metadata(kind:'video'|'images',input:unknown){
  if(!Array.isArray(input)||input.length<1||input.length>(kind==='video'?1:MAX_IMAGES))return null;
  let total=0;const files:FileMeta[]=[];const ids=new Set<string>();
  const supported:readonly string[]=kind==='video'?VIDEO_TYPES:IMAGE_TYPES;
  for(const entry of input){
    if(!isPlain(entry)||!validFileId(entry.id)||ids.has(entry.id)||typeof entry.name!=='string'||typeof entry.mime!=='string'||!supported.includes(entry.mime)
       ||!bounded(entry.size,1,kind==='video'?MAX_VIDEO_BYTES:MAX_IMAGE_BYTES))return null;
    const name=entry.name.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,180);
    if(!name)return null;
    const normalized:FileMeta={id:entry.id,name,mime:entry.mime,size:entry.size};
    if(typeof entry.duration==='number'&&Number.isFinite(entry.duration)&&entry.duration>0&&entry.duration<=86_400*3)
       normalized.duration=entry.duration;
    ids.add(entry.id);total+=entry.size;files.push(normalized)
  }
  return kind==='images'&&total>90*1024**2?null:files
}

export function createRooms(io:WatchIO,secrets:Secrets,options:{idleMs:number;reconnectMs:number}){
  const rooms=new Map<string,InternalRoom>();
  const limits=new WindowLimits();
  const expiry=(r:InternalRoom)=>Math.min(r.lastActive+options.idleMs,r.createdAt+maxLife);
  function snapshot(r:InternalRoom):Room{
    return { id:r.id,hostId:r.hostId,members:[...r.members.values()].map(({id,name,online,status})=>({id,name,online,status})),media:r.media,
      playback:r.playback,permissions:r.permissions,messages:r.messages.map(({votes,...chat})=>({...chat,reactions:Object.fromEntries([...votes].filter(([,ids])=>ids.size).map(([emoji,ids])=>[emoji,ids.size]))})),
      playlist:r.playlist,suggestions:r.suggestions,typing:[...r.typing.keys()],expiresAt:expiry(r),version:r.version }
  }
  function emit(r:InternalRoom,qualifies=true){
    if(qualifies)r.lastActive=Date.now();
    r.version++;io.to(keyed(r.id)).emit('room:state',snapshot(r))
  }
  function notify(r:InternalRoom,text:string){
    addChat(r,{id:opaque(12),by:'',name:'Room',text,kind:'system',at:Date.now(),votes:new Map()})
  }
  function addChat(r:InternalRoom,m:StoredChat){
    r.messages.push(m);if(r.messages.length>maxMessages)r.messages.shift()
  }
  function setPlay(r:InternalRoom,position:number,playing:boolean,rate=1){
    r.playback={position,playing,rate,updatedAt:Date.now(),revision:r.playback.revision+1}
  }
  function plannedPosition(r:InternalRoom,now=Date.now()){
    const p=r.playback; const live=p.position+(p.playing?Math.max(0,now-p.updatedAt)*p.rate/1000:0);
    const duration=r.media?.kind==='video'?r.media.items[0]?.duration:undefined;
    return Math.max(0,Math.min(live,duration??259_200))
  }
  function pickHost(r:InternalRoom){
    const member=[...r.members.values()].find(p=>p.online);
    if(!member)return;
    if(r.hostId!==member.id){r.hostId=member.id;notify(r,member.name+' is now the host.')}
  }
  function destroy(r:InternalRoom,reason:string){
    if(!rooms.delete(r.id))return;
    for(const p of r.members.values()){
      if(!p.socketId)continue;
      const socket=io.sockets.sockets.get(p.socketId);
      if(socket){delete socket.data.roomId;delete socket.data.memberId;void socket.leave(keyed(r.id));socket.emit('room:closed',reason)}
    }
    r.members.clear();r.typing.clear();r.bannedBrowsers.clear();r.messages=[];r.media=null;
    limits.forgetMatching(k=>k.startsWith('member:'+r.id+':'))
  }
  function drop(r:InternalRoom,p:Person,tag:string,closeReason?:string){
    r.members.delete(p.id);r.typing.delete(p.id);
    if(p.socketId){
      const sock=io.sockets.sockets.get(p.socketId);
      if(sock){delete sock.data.roomId;delete sock.data.memberId;void sock.leave(keyed(r.id));if(closeReason)sock.emit('room:closed',closeReason)}
    }
    if(!r.members.size){destroy(r,'The room is empty.');return}
    if(isLocal(r.media)&&r.media.ownerId===p.id){r.media=null;setPlay(r,0,false)}
    notify(r,p.name+tag);
    if(r.hostId===p.id)pickHost(r);
    emit(r)
  }
  function part(socket:WatchSocket):[InternalRoom,Person]|null{
    const r=rooms.get(socket.data.roomId||'');
    const p=r?.members.get(socket.data.memberId||'');
    if(!r||!p||p.socketId!==socket.id||!p.online||p.browser!==socket.data.browser)return null;
    if(expiry(r)<=Date.now()){destroy(r,'This room expired.');return null}
    return [r,p]
  }
  function attach(r:InternalRoom,p:Person,socket:WatchSocket){
    p.socketId=socket.id;p.online=true;p.goneAt=0;
    socket.data.roomId=r.id;socket.data.memberId=p.id;void socket.join(keyed(r.id));
    if(r.hostId&&!r.members.has(r.hostId))pickHost(r)
  }
  function addPerson(r:InternalRoom,name:string,socket:WatchSocket){
    const id=opaque(16),resumeToken=opaque(24);
    const p:Person={id,name,online:true,status:'ready',browser:socket.data.browser,socketId:null,resumeHash:secrets.resume(r.id,resumeToken),goneAt:0};
    r.members.set(id,p);attach(r,p,socket);
    return {p,resumeToken}
  }
  function roomAttempts(socket:WatchSocket,kind:'create'|'join'|'resume'){
    const address=socket.handshake.address;
    const browser=socket.data.browser;
    const windowMs=60_000;
    const max=kind==='create'?5:kind==='resume'?35:18;
    return limits.take(kind+':browser:'+browser,max,windowMs)&&limits.take(kind+':network:'+address,kind==='create'?35:100,windowMs)
  }
  function create(payload:unknown,s:WatchSocket):JoinResult{
    if(part(s))return problem('Leave your current room first.');
    if(!roomAttempts(s,'create'))return problem('Too many room requests. Try again in a minute.');
    const name=isPlain(payload)?cleanName(payload.name):'';
    if(!name)return problem('Enter a display name.');
    if(rooms.size>=maxRooms)return problem('The room server is full. Try again shortly.');
    if([...rooms.values()].filter(r=>r.members.get(r.hostId)?.browser===s.data.browser).length>=4)return problem('Close an old room before creating another.');
    const id=opaque(16),code=newCode(),now=Date.now();
    const r:InternalRoom={id,codeHash:secrets.code(id,code),hostId:'',members:new Map(),media:null,
      playback:{position:0,playing:false,rate:1,updatedAt:now,revision:0},
      permissions:{controls:'everyone',chat:true,locked:false,suggestions:true,maxParticipants:6,transfer:true},
      messages:[],playlist:[],suggestions:[],typing:new Map(),createdAt:now,lastActive:now,version:0,bannedBrowsers:new Set()};
    const {p,resumeToken}=addPerson(r,name,s);
    r.hostId=p.id;rooms.set(r.id,r);notify(r,p.name+' created the room.');emit(r);
    return {ok:true,state:snapshot(r),memberId:p.id,resumeToken,code}
  }
  function join(payload:unknown,s:WatchSocket):JoinResult{
    if(part(s))return problem('Leave your current room first.');
    if(!roomAttempts(s,'join'))return problem('Too many join attempts. Try again in a minute.');
    if(!isPlain(payload)||!validOpaque(payload.roomId)||typeof payload.code!=='string'||!/^\d{6}$/.test(payload.code))return problem('Enter a valid room link and six-digit code.');
    const name=cleanName(payload.name);if(!name)return problem('Enter a display name.');
    const r=rooms.get(payload.roomId);
    if(!r||expiry(r)<=Date.now())return problem('Room or secret code not found.');
    if(!limits.take('member:'+r.id+':join-budget',180,60_000))return problem('Too many room joins. Try again in a minute.');
    if(!secrets.equal(secrets.code(payload.roomId,payload.code),r.codeHash))
      return problem('Room or secret code not found.');
    if(r.permissions.locked)return problem('This room is locked.');
    if(r.bannedBrowsers.has(s.data.browser))return problem('The host removed this browser from the room.');
    if(r.members.size>=r.permissions.maxParticipants)return problem('This room is full.');
    const {p,resumeToken}=addPerson(r,name,s);notify(r,p.name+' joined.');emit(r);
    return {ok:true,state:snapshot(r),memberId:p.id,resumeToken}
  }
  function resume(payload:unknown,s:WatchSocket):JoinResult{
    if(!roomAttempts(s,'resume'))return problem('Too many reconnect attempts.');
    if(!isPlain(payload)||!validOpaque(payload.roomId)||!validOpaque(payload.memberId)||!validOpaque(payload.resumeToken))return problem('Your session expired. Join again.');
    const r=rooms.get(payload.roomId),p=r?.members.get(payload.memberId);
    if(!r||!p||expiry(r)<=Date.now()||(!p.online&&p.goneAt+options.reconnectMs<=Date.now())||p.browser!==s.data.browser
      ||!secrets.equal(secrets.resume(payload.roomId,payload.resumeToken),p.resumeHash))return problem('Your session expired. Join again.');
    const existing=part(s);
    if(existing&&existing[1].id!==p.id)return problem('Leave your current room first.');
    if(p.socketId&&p.socketId!==s.id){
      const old=io.sockets.sockets.get(p.socketId);
      if(old){delete old.data.roomId;delete old.data.memberId;void old.leave(keyed(r.id));old.emit('room:closed','This session is open in another tab.')}
      if(isLocal(r.media)&&r.media.ownerId===p.id){const at=plannedPosition(r);r.media.available=false;setPlay(r,at,false)}
    }
    const wasOffline=!p.online;
    attach(r,p,s);if(wasOffline)notify(r,p.name+' reconnected.');emit(r);
    return {ok:true,state:snapshot(r),memberId:p.id,resumeToken:payload.resumeToken}
  }
  function act(s:WatchSocket,incoming:unknown):Ack{
    const pair=part(s);
    if(!pair)return problem('Join the room first.');
    const [r,p]=pair;
    if(!isPlain(incoming)||typeof incoming.type!=='string'||incoming.type.length>32)return problem('Invalid action.');
    const a=incoming,f=String(a.type) as Action['type'];
    const isHost=r.hostId===p.id;
    const controls=isHost||r.permissions.controls==='everyone';
    const limitKey='member:'+r.id+':'+p.id+':';
    if(!limits.take(limitKey+'all',130,10_000))return problem('Slow down, please.');
    switch(f){
      case 'status':{
        if(!['ready','buffering','watching'].includes(String(a.status)))return problem('Invalid status.');
        if(p.status!==a.status&&limits.take(limitKey+'status',25,10_000)){p.status=a.status as Status;emit(r,false)}
        return good()
      }
      case 'typing':{
        if(!r.permissions.chat)return good();
        if(!isBool(a.active))return problem('Invalid typing state.');
        if(!limits.take(limitKey+'typing',12,10_000))return good();
        const old=r.typing.has(p.id);
        if(a.active)r.typing.set(p.id,Date.now()+4500);else r.typing.delete(p.id);
        if(old!==a.active)emit(r,false);
        return good()
      }
      case 'chat':{
        if(!r.permissions.chat)return problem('Chat is disabled.');
        if(!limits.take(limitKey+'chat',9,10_000))return problem('Too many messages.');
        const text=typeof a.text==='string'?a.text.trim():'';
        if(!text||text.length>500)return problem('Messages must be between 1 and 500 characters.');
        r.typing.delete(p.id);
        addChat(r,{id:opaque(12),by:p.id,name:p.name,text,kind:'chat',at:Date.now(),votes:new Map()});break
      }
      case 'reaction':{
        const emoji=typeof a.emoji==='string'?a.emoji:'';
        if(!(EMOJI as readonly string[]).includes(emoji))return problem('Invalid reaction.');
        if(!limits.take(limitKey+'reaction',10,10_000))return problem('Too many reactions.');
        if(a.id===undefined){io.to(keyed(r.id)).emit('room:reaction',{emoji,memberId:p.id,at:Date.now()});return good()}
        if(!r.permissions.chat)return problem('Chat is disabled.');
        const m=r.messages.find(m=>m.id===a.id&&m.kind==='chat');
        if(!m)return problem('Message no longer exists.');
        const voters=m.votes.get(emoji)||new Set<string>();
        if(voters.has(p.id))voters.delete(p.id);
        else if(voters.size<64)voters.add(p.id);
        m.votes.set(emoji,voters);break
      }
      case 'permissions':{
        if(!isHost)return hostError();
        if(!isPlain(a.patch))return problem('Invalid room settings.');
        const allowed=new Set(['controls','chat','locked','suggestions','maxParticipants','transfer']);
        if(Object.keys(a.patch).some(k=>!allowed.has(k)))return problem('Invalid room settings.');
        const patch:Partial<Permissions>={};
        for(const k of ['chat','locked','suggestions','transfer'] as const){
          const v=a.patch[k];if(v!==undefined){if(!isBool(v))return problem('Invalid room settings.');patch[k]=v}
        }
        if(a.patch.controls!==undefined){
          if(a.patch.controls!=='host'&&a.patch.controls!=='everyone')return problem('Invalid playback permissions.');
          patch.controls=a.patch.controls
        }
        if(a.patch.maxParticipants!==undefined){
          if(!bounded(a.patch.maxParticipants,2,maxParticipants)||a.patch.maxParticipants<r.members.size)
            return problem('Choose a limit from 2 to 8, no lower than the current room size.');
          patch.maxParticipants=a.patch.maxParticipants
        }
        Object.assign(r.permissions,patch);
        if(!r.permissions.chat)r.typing.clear();
        if(!r.permissions.suggestions)r.suggestions=[];
        notify(r,p.name+' updated the room settings.');break
      }
      case 'playback':{
        if(!controls)return hostError();
        if(!r.media||r.media.kind==='images'||(isLocal(r.media)&&!r.media.available))return problem('There is no playable video.');
        if(typeof a.position!=='number'||!Number.isFinite(a.position)||a.position<0||a.position>259_200||!isBool(a.playing)||typeof a.rate!=='number'||!rates.includes(a.rate)
           ||!bounded(a.revision,0,Number.MAX_SAFE_INTEGER))return problem('Invalid playback command.');
        if(a.revision!==r.playback.revision)return problem('Playback changed. Try again.');
        const duration=r.media.kind==='video'?r.media.items[0]?.duration:undefined;
        setPlay(r,Math.min(a.position,duration??259_200),a.playing,a.rate);
        break
      }
      case 'local':{
        if(!isHost)return hostError();
        const kind=a.kind;
        if(kind!=='video'&&kind!=='images')return problem('Invalid media kind.');
        const items=metadata(kind,a.items);if(!items)return problem('Unsupported file type, file size, or image count.');
        if(isLocal(r.media)&&items.some(item=>isLocal(r.media)&&r.media.items.some(cur=>cur.id===item.id)))
          return problem('Select the file again to create fresh media identifiers.');
        r.media={kind,ownerId:p.id,items,index:0,available:true,interval:5};
        setPlay(r,0,false);notify(r,p.name+(kind==='video'?' shared a video.':' shared photos.'));break
      }
      case 'restore':{
        if(!isLocal(r.media)||r.media.ownerId!==p.id)return problem('No local media to restore.');
        if(!Array.isArray(a.ids)||a.ids.length!==r.media.items.length||r.media.items.some(item=>!(a.ids as unknown[]).includes(item.id)))
          return problem('Local media was lost. Select files again.');
        if(!r.media.available){r.media.available=true;notify(r,'Local media is available again.');emit(r)}
        return good()
      }
      case 'image':{
        if(!controls)return hostError();
        if(r.media?.kind!=='images'||!r.media.available||!bounded(a.index,0,r.media.items.length-1))return problem('Invalid photo index.');
        r.media.index=a.index;setPlay(r,a.index,r.playback.playing);break
      }
      case 'slideshow':{
        if(!controls)return hostError();
        if(r.media?.kind!=='images'||!r.media.available||!isBool(a.playing)||!bounded(a.interval,2,60))return problem('Choose a slideshow interval from 2 to 60 seconds.');
        r.media.interval=a.interval;setPlay(r,r.media.index,a.playing);break
      }
      case 'clear':{
        if(!isHost)return hostError();
        r.media=null;setPlay(r,0,false);break
      }
      case 'youtube:add':
      case 'youtube:select':
      case 'youtube:remove':{
        const v=typeof a.videoId==='string'&&a.videoId.length<=300?parseYouTube(a.videoId):null;
        if(!v||!YOUTUBE_ID.test(v))return problem('Invalid YouTube link.');
        if(!isHost){
          if(f!=='youtube:add'||!r.permissions.suggestions)return hostError();
          if(r.playlist.includes(v)||r.suggestions.some(suggestion=>suggestion.videoId===v))return problem('This video is already queued or suggested.');
          if(r.suggestions.length>=15)return problem('Too many pending suggestions.');
          r.suggestions.push({id:opaque(12),kind:'youtube',videoId:v,by:p.id,name:p.name});
          notify(r,p.name+' suggested a YouTube video.');break
        }
        if(f==='youtube:remove'){
          if(!r.playlist.includes(v))return problem('This video is not in the playlist.');
          r.playlist=r.playlist.filter(id=>id!==v);break
        }
        if(!r.playlist.includes(v)){
          if(r.playlist.length>=maxPlaylist)return problem('The playlist is full.');
          r.playlist.push(v)
        }
        r.suggestions=r.suggestions.filter(suggested=>suggested.videoId!==v);
        if(f==='youtube:select'||!r.media){r.media={kind:'youtube',videoId:v};setPlay(r,0,false)}
        break
      }
      case 'youtube:next':{
        if(!controls)return hostError();
        const prev=r.media?.kind==='youtube'?r.media.videoId:'';
        const next=r.playlist[r.playlist.indexOf(prev)+1];
        if(!next)return problem('There is no next video.');
        r.media={kind:'youtube',videoId:next};setPlay(r,0,false);break
      }
      case 'suggestion:remove':{
        if(!isHost)return hostError();
        r.suggestions=r.suggestions.filter(suggestion=>suggestion.id!==a.id);break
      }
      case 'transfer':{
        if(!isHost)return hostError();
        if(!r.permissions.transfer)return problem('Host transfer is disabled.');
        const target=typeof a.memberId==='string'?r.members.get(a.memberId):undefined;
        if(!target||!target.online||target.id===p.id)return problem('Choose another online participant.');
        r.hostId=target.id;notify(r,target.name+' is now the host.');break
      }
      case 'kick':{
        if(!isHost)return hostError();
        const target=typeof a.memberId==='string'?r.members.get(a.memberId):undefined;
        if(!target||target.id===p.id)return problem('Choose a different participant.');
        if(r.bannedBrowsers.size>=256){
          const oldest=r.bannedBrowsers.values().next().value;
          if(oldest)r.bannedBrowsers.delete(oldest)
        }
        r.bannedBrowsers.add(target.browser);
        drop(r,target,' was removed.','The host removed you from this room.');return good()
      }
      case 'leave':{drop(r,p,' left.');return good()}
      case 'end':{
        if(!isHost)return hostError();
        destroy(r,'The host ended the room.');return good()
      }
      case 'rotate':{
        if(!isHost)return hostError();
        if(!limits.take(limitKey+'rotate',5,60_000))return problem('Too many new codes. Try again shortly.');
        let code:string;
        do{code=newCode()}while(secrets.equal(secrets.code(r.id,code),r.codeHash));
        r.codeHash=secrets.code(r.id,code);notify(r,'The host changed the room code.');emit(r);
        return {ok:true,code}
      }
      default:return problem('Unknown action.')
    }
    emit(r);return good()
  }
  io.on('connection',socket=>{
    const command=(handler:(value:unknown,socket:WatchSocket)=>JoinResult)=>(payload:unknown,reply:(v:JoinResult)=>void)=>{
      if(typeof reply==='function')reply(handler(payload,socket))
    };
    socket.on('room:create',command(create));
    socket.on('room:join',command(join));
    socket.on('room:resume',command(resume));
    socket.on('room:action',(payload,reply)=>{
      const result=act(socket,payload);if(typeof reply==='function')reply(result)
    });
    socket.on('clock:ping',reply=>{
      if(typeof reply==='function'&&limits.take('clock:'+socket.id,15,10_000))reply(Date.now())
    });
    socket.on('disconnect',()=>{
      const pair=part(socket);if(!pair)return;
      const [r,p]=pair;p.online=false;p.socketId=null;p.goneAt=Date.now();p.status='ready';r.typing.delete(p.id);
      if(isLocal(r.media)&&r.media.ownerId===p.id){
        const position=plannedPosition(r);r.media.available=false;setPlay(r,position,false,r.playback.rate);
        notify(r,'Local media paused while '+p.name+' reconnects.')
      }
      emit(r,false)
    })
  });
  const sweep=setInterval(()=>{
    const now=Date.now();limits.sweep(now);
    for(const r of rooms.values()){
      // A playing video or slideshow counts as activity while someone remains online.
      const refreshed=r.playback.playing&&[...r.members.values()].some(p=>p.online)&&r.lastActive+15_000<=now;
      if(refreshed)r.lastActive=now;
      if(expiry(r)<=now){destroy(r,'This room expired.');continue}
      for(const p of r.members.values())if(!p.online&&p.goneAt+options.reconnectMs<=now)drop(r,p,' disconnected.');
      if(!rooms.has(r.id))continue;
      let changed=false;
      for(const [id,until] of r.typing)if(until<=now){r.typing.delete(id);changed=true}
      if(r.media?.kind==='images'&&r.media.available&&r.playback.playing&&now-r.playback.updatedAt>=r.media.interval*1000){
        if(r.media.items.length>1)r.media.index=(r.media.index+1)%r.media.items.length;
        setPlay(r,r.media.index,true);emit(r)
      }else if(changed||refreshed)emit(r,false)
    }
  },Math.max(100,Math.min(500,Math.floor(options.reconnectMs/4),Math.floor(options.idleMs/4))));
  sweep.unref();

  function media(roomId:string,fileId:string,browser:string){
    const r=rooms.get(roomId);
    if(!r||expiry(r)<=Date.now()||!isLocal(r.media))return null;
    const viewer=[...r.members.values()].find(p=>p.browser===browser&&p.online&&p.socketId&&io.sockets.sockets.has(p.socketId));
    const file=r.media.items.find(f=>f.id===fileId);
    if(!viewer||!file)return null;
    const owner=r.members.get(r.media.ownerId);
    const socket=owner?.online&&owner.socketId&&r.media.available?io.sockets.sockets.get(owner.socketId):undefined;
    return {file,socket,room:r,ownerId:r.media.ownerId,viewerId:viewer.id,media:r.media}
  }
  return {media,rooms,stop(){clearInterval(sweep);for(const r of rooms.values())destroy(r,'The server is closing.');limits.clear()}};
}
