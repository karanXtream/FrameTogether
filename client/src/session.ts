import {useEffect,useRef,useState} from 'react';
import {io,type Socket} from 'socket.io-client';
import {IMAGE_TYPES,MAX_CHUNK_BYTES,MAX_IMAGES,MAX_IMAGE_BYTES,MAX_VIDEO_BYTES,VIDEO_TYPES} from '../../shared/protocol';
import type {Ack,Action,FileMeta,FromClient,FromServer,JoinResult,Reaction,Room,SessionRequest} from '../../shared/protocol';

const key=(id:string)=>'frametogether:room:'+id;
const load=(id:string):SessionRequest|null=>{
  try { return JSON.parse(sessionStorage.getItem(key(id))||'null'); } catch { return null; }
};
const save=(session:SessionRequest)=>{
  try {sessionStorage.setItem(key(session.roomId),JSON.stringify(session));} catch { /* private browsing */ }
};
const drop=(id:string)=>{try {sessionStorage.removeItem(key(id));} catch { /* private browsing */ }};
export const roomFromPath=()=>location.pathname.match(/^\/room\/([\w-]{6,64})\/?$/)?.[1]||'';

export function useSession() {
  const [room,setRoom]=useState<Room|null>(null);
  const [connected,setConnected]=useState(false);
  const [joining,setJoining]=useState(false);
  const [resuming,setResuming]=useState(false);
  const [target,setTarget]=useState(roomFromPath);
  const [error,setError]=useState('');
  const [code,setCode]=useState('');
  const [latency,setLatency]=useState<number|null>(null);
  const [reaction,setReaction]=useState<Reaction|null>(null);
  const session=useRef<SessionRequest|null>(null);
  const clock=useRef(0);
  const activeRoom=useRef<Room|null>(null);
  const files=useRef(new Map<string,File>());
  const connection=useRef<Socket<FromServer,FromClient>|null>(null);
  const init=useRef<Promise<Socket<FromServer,FromClient>>|null>(null);
  const mounted=useRef(true);
  const serverNow=()=>Date.now()+clock.current;
  const update=(value:Room)=>{
    const prior=activeRoom.current;
    if(prior&&prior.id===value.id&&prior.version>value.version)return;
    activeRoom.current=value;
    setRoom(value);
  };
  const reset=()=>{
    if(session.current)drop(session.current.roomId);
    session.current=null;activeRoom.current=null;
    files.current.clear();
    setRoom(null);setCode('');setResuming(false);
  };
  const accept=(result:Extract<JoinResult,{ok:true}>,navigate=true)=>{
    const s={roomId:result.state.id,memberId:result.memberId,resumeToken:result.resumeToken};
    session.current=s;save(s);update(result.state);
    setTarget(s.roomId);
    if (result.code) setCode(result.code);
    if(navigate&&roomFromPath()!==s.roomId) history.pushState({},'', '/room/'+s.roomId);
  };
  const syncClock=(sock:Socket<FromServer,FromClient>)=>{
    const start=Date.now();
    sock.timeout(3000).emit('clock:ping',(timeout,serverTime)=>{
      if(timeout||typeof serverTime!=='number'||!Number.isFinite(serverTime))return;
      const duration=Date.now()-start;
      clock.current=serverTime-(start+duration/2);setLatency(duration);
    });
  };
  const resume=(sock:Socket<FromServer,FromClient>,s:SessionRequest)=>{
    setResuming(true);
    sock.timeout(7000).emit('room:resume',s,(network,result)=>{
      if(!mounted.current)return;
      setResuming(false);
      if(network||!result){
        setError('Couldn’t restore the connection. The room may still be open.');return;
      }
      if(!result.ok){
        reset();drop(s.roomId);setError(result.error);return;
      }
      accept(result,false);
      const media=result.state.media;
      if(media&&media.kind!=='youtube'&&media.ownerId===s.memberId&&media.items.every(item=>files.current.has(item.id))) {
        sock.emit('room:action',{type:'restore',ids:media.items.map(item=>item.id)});
      }
    });
  };
  const start=()=>{
    if(init.current)return init.current;
    init.current=(async()=>{
      const response=await fetch('/api/session',{method:'POST',credentials:'same-origin',cache:'no-store'});
      if(!response.ok)throw new Error('The room service is unavailable. Please try again.');
      if(!mounted.current)throw new Error('The session was closed.');
      const sock:Socket<FromServer,FromClient>=io({autoConnect:false,reconnection:true,reconnectionDelay:500,reconnectionDelayMax:4000});
      connection.current=sock;
      sock.on('connect',()=>{
        setConnected(true);setError('');syncClock(sock);
        const previous=session.current||(roomFromPath()?load(roomFromPath()):null);
        if(previous)resume(sock,previous);
      });
      sock.on('connect_error',()=>{setConnected(false);setError('Can’t connect to the room service. Trying again…');});
      sock.on('disconnect',()=>{setConnected(false);setLatency(null);});
      sock.on('room:state',state=>{
        if(session.current?.roomId===state.id)update(state);
      });
      sock.on('room:closed',reason=>{
        reset();setError(reason||'The room has closed.');
      });
      sock.on('room:reaction',setReaction);
      sock.on('media:read',async (request,reply)=>{
        const file=files.current.get(request.id);
        if(!file||!Number.isSafeInteger(request.start)||!Number.isSafeInteger(request.end)||request.start<0||
          request.end<request.start||request.end>=file.size||request.end-request.start+1>MAX_CHUNK_BYTES){reply(null);return;}
        try{reply(await file.slice(request.start,request.end+1).arrayBuffer());}catch{reply(null);}
      });
      sock.connect();
      return sock;
    })().catch(err=>{init.current=null;throw err;});
    return init.current;
  };
  useEffect(()=>{
    mounted.current=true;
    const open=roomFromPath();
    if(open&&load(open)){setResuming(true);void start().catch(e=>{setResuming(false);setError(e.message);});}
    const timer=window.setInterval(()=>{const sock=connection.current;if(sock?.connected)syncClock(sock);},7000);
    const pop=()=>{
      const next=roomFromPath();
      if(session.current&&next!==session.current.roomId){
        connection.current?.emit('room:action',{type:'leave'});
        reset();
      }
      setTarget(next);setError('');
      const nextSession=next?load(next):null;
      if(nextSession&&connection.current?.connected)resume(connection.current,nextSession);
    };
    addEventListener('popstate',pop);
    return ()=>{mounted.current=false;clearInterval(timer);removeEventListener('popstate',pop);connection.current?.disconnect();};
  },[]);
  const ready=async()=>{
    const sock=await start();
    if(sock.connected)return sock;
    if(!sock.active)sock.connect();
    return await new Promise<typeof sock>((resolve,reject)=>{
      const done=()=>{clearTimeout(timeout);sock.off('connect',done);resolve(sock);};
      const timeout=window.setTimeout(()=>{sock.off('connect',done);reject(new Error('Server connection timed out. Try again.'));},6500);
      sock.on('connect',done);
    });
  };
  const enter=async(name:string,invite?:{roomId:string;code:string})=>{
    if(joining)return;
    setJoining(true);setError('');
    try {
      const sock=await ready();
      const response=await new Promise<JoinResult>((resolve,reject)=>{
        const done=(err:Error|null,res:JoinResult)=>err?reject(err):resolve(res);
        if(invite)sock.timeout(6500).emit('room:join',{name,...invite},done);
        else sock.timeout(6500).emit('room:create',{name},done);
      });
      if(response.ok)accept(response);
      else setError(response.error);
    }catch(e){setError(e instanceof Error?e.message:'Could not open the room.');}
    finally{setJoining(false);}
  };
  const action=async(value:Action,quiet=false)=>{
    const sock=connection.current;
    if(!sock?.connected||!session.current){if(!quiet)setError('You’re disconnected. Try again once the connection returns.');return false;}
    const result=await new Promise<Ack>((resolve)=>{
      const timer=window.setTimeout(()=>resolve({ok:false,error:'The room didn’t respond in time.'}),5000);
      sock.emit('room:action',value,result=>{clearTimeout(timer);resolve(result);});
    });
    if(!result.ok){if(!quiet)setError(result.error);return false;}
    if(result.code)setCode(result.code);
    return true;
  };
  const leave=async()=>{if(connection.current?.connected)await action({type:'leave'},true);reset();setTarget('');history.pushState({},'','/');};
  const selectFiles=async(list:File[],kind:'video'|'images',report:(s:string)=>void,signal:AbortSignal)=>{
    if(!list.length)return false;
    if((kind==='video'&&list.length!==1)||(kind==='images'&&list.length>MAX_IMAGES)){
      setError(kind==='video'?'Choose one video.':`Choose up to ${MAX_IMAGES} photos at a time.`);return false;
    }
    const items:FileMeta[]=[];
    const added:string[]=[];
    try {
      for(const file of list){
        let mime=getMime(file);
        const types:readonly string[]=kind==='video'?VIDEO_TYPES:IMAGE_TYPES;
        if(!types.includes(mime))throw new Error(`${file.name} is not a supported ${kind==='video'?'video':'image'} format.`);
        if(file.size<1||file.size>(kind==='video'?MAX_VIDEO_BYTES:MAX_IMAGE_BYTES))throw new Error(kind==='video'?'Video files must be nonempty and under 4 GiB.':'Images must be nonempty and at most 12 MiB each.');
        const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
        let source=file;
        let nativeMkv=false;
        if(mime==='video/x-matroska'){
          source=new File([file],file.name,{type:mime});
          try{report('Checking original MKV');await readDuration(source,true);nativeMkv=true;}
          catch{if(signal.aborted)return false;}
        }
        if(mime==='video/x-matroska'&&!nativeMkv){
          try{
            const {prepareMkv}=await import('./mkv');
            source=await prepareMkv(file,report,signal);
            mime=source.type;
          }catch(error){
            if(signal.aborted)return false;
            console.warn('MKV conversion failed',error);
            report('Trying original MKV?');
            source=new File([file],file.name,{type:mime});
          }
        }
        const duration=kind==='video'?await readDuration(source):undefined;
        items.push({id,name:source.name.slice(0,150),mime,size:source.size,...(duration?{duration}:{})});
        files.current.set(id,source);added.push(id);
      }
      if(signal.aborted){for(const id of added)files.current.delete(id);return false;}
      const ok=await action({type:'local',kind,items});
      for(const id of files.current.keys())if(ok?!added.includes(id):added.includes(id))files.current.delete(id);
      return ok;
    }catch(e){for(const id of added)files.current.delete(id);setError(e instanceof Error?e.message:'Could not read that file.');return false;}
  };
  return {room,connected,joining,resuming,target,error,setError,code,latency,reaction,me:session.current?.memberId||'',enter,action,leave,selectFiles,serverNow,files};
}
export type Session=ReturnType<typeof useSession>;

function getMime(file:File) {
  const ext=file.name.toLowerCase().split('.').pop()||'';
  if(ext==='mkv'||file.type==='video/matroska'||file.type==='video/mkv')return 'video/x-matroska';
  const types:Record<string,string>={mp4:'video/mp4',m4v:'video/mp4',webm:'video/webm',mov:'video/quicktime',ogv:'video/ogg',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',avif:'image/avif'};
  return file.type==='application/octet-stream'||!file.type?types[ext]||'':file.type;
}
function readDuration(file:File,requireFrame=false):Promise<number|undefined>{
  return new Promise((resolve,reject)=>{
    const video=document.createElement('video');const source=URL.createObjectURL(file);
    const done=(duration?:number,error?:Error)=>{
      video.onloadeddata=null;clearTimeout(timer);video.onloadedmetadata=null;video.onerror=null;video.removeAttribute('src');video.load();URL.revokeObjectURL(source);
      if(error)reject(error);else resolve(duration);
    };
    const timer=window.setTimeout(()=>done(undefined,new Error('Could not read this video. Try a browser-compatible MP4 or WebM.')),9000);
    video.preload=requireFrame?'auto':'metadata';
    const loaded=()=>done(Number.isFinite(video.duration)&&video.duration>0?video.duration:undefined);if(requireFrame)video.onloadeddata=loaded;else video.onloadedmetadata=loaded;
    video.onerror=()=>done(undefined,new Error('This browser cannot play that video codec. Try a browser-compatible MP4 or WebM.'));
    video.src=source;
  });
}
