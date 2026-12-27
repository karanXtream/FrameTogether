import React,{useEffect,useRef,useState} from 'react';
import type {FormEvent,ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import QRCode from 'qrcode';
import {ArrowDown,ArrowRight,ArrowUpRight,Camera,Check,ChevronRight,Clapperboard,CloudOff,Copy,Crown,Ellipsis,Film,Image as ImageIcon,Link,Lock,LogOut,MessageCircle,MonitorPlay,Play,Radio,ScanLine,Send,Settings2,ShieldCheck,Signal,Smile,Upload,Users,WifiOff,X,Youtube} from 'lucide-react';
import {EMOJI,IMAGE_TYPES,MAX_IMAGES,VIDEO_TYPES,parseYouTube} from '../../shared/protocol';
import type {Chat,Member,Permissions,Room} from '../../shared/protocol';
import {roomFromPath,useSession} from './session';
import type {Session} from './session';
import {Stage,MediaInfo} from './Stage';
import './styles.css';

const inviteId=(value:string)=>{
  const trimmed=value.trim();
  if(/^[\w-]{6,64}$/.test(trimmed))return trimmed;
  try{const url=new URL(trimmed,location.origin);return url.pathname.match(/^\/room\/([\w-]{6,64})\/?$/)?.[1]||'';}catch{return '';}
};
function Brand(){return <div className="brand"><span className="brand-icon"><Play size={15} fill="currentColor"/></span><span>Frame<span className="brand-light">Together</span></span></div>;}
function Ping({good}:{good:boolean}){return <span aria-hidden className={`ping ${good?'':'ping-off'}`}/>;}
function Modal({title,label,children,onClose}:{title:string;label?:string;children:ReactNode;onClose:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const el=ref.current;if(el&&!el.open)el.showModal();return()=>{if(el?.open)el.close();};},[]);
  return <dialog className="modal" ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();onClose();}}
    onClick={e=>{if(e.target===e.currentTarget){const box=e.currentTarget.getBoundingClientRect();if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)onClose();}}}>
    <div className="modal-head"><div>{label&&<span className="eyebrow">{label}</span>}<h2>{title}</h2></div><button className="icon-button" title="Close" aria-label="Close" onClick={onClose}><X size={20}/></button></div>
    {children}
  </dialog>;
}
function App(){
  const session=useSession();
  const [mode,setMode]=useState<'create'|'join'|null>(null);
  const [name,setName]=useState('');
  const [invite,setInvite]=useState(roomFromPath);
  const [code,setCode]=useState('');
  const [formError,setFormError]=useState('');
  useEffect(()=>{if(session.room)setMode(null);else if(session.target){setMode('join');setInvite(session.target);}},[session.room,session.target]);
  const open=(m:'create'|'join')=>{session.setError('');setFormError('');setMode(m);};
  const submit=(e:FormEvent)=>{
    e.preventDefault();setFormError('');
    if(!name.trim()){setFormError('Enter a nickname first.');return;}
    const id=inviteId(invite);
    if(mode==='join'&&(!id||!/^\d{6}$/.test(code))){setFormError('Enter a valid room link or ID and the six-digit code.');return;}
    void session.enter(name.trim(),mode==='join'?{roomId:id,code}:undefined);
  };
  if(session.room)return <Watch key={session.room.id} session={session} room={session.room}/>;
  return <div className="landing">
    <div className="grain"/>
    <header className="site-nav wrap"><Brand/><span className="nav-center"><Ping good/> YOUR PRIVATE SCREENING ROOM</span>
    <button className="button secondary compact" onClick={()=>open('join')}>Join room <ArrowUpRight size={15}/></button></header>
    <main>
      <section className="hero wrap">
        <div className="hero-copy"><span className="hero-kicker"><span className="kicker-line"/>  THE REMOTE WATCH PARTY</span>
          <h1>Distance Shouldn’t Stop <em>Movie Night.</em></h1>
          <p>A private screening room for your favorite people. Play videos, share photos, and react in the moment, wherever everyone is.</p>
          <div className="hero-actions"><button className="button primary" onClick={()=>open('create')}><Play size={17} fill="currentColor"/> Create room <ArrowRight size={17}/></button><button className="button clean" onClick={()=>open('join')}>Join room <ArrowUpRight size={16}/></button></div>
          <div className="proof"><span><ShieldCheck size={15}/> Code-protected</span><span><CloudOff size={15}/> No permanent uploads</span></div>
        </div>
        <div className="hero-visual" aria-hidden>
          <div className="visual-small"><span>FRAME 01</span><span>PRIVATE / LIVE</span></div>
          <div className="cinema">
            <div className="cinema-screen">
              <svg className="scene" viewBox="0 0 640 390" preserveAspectRatio="xMidYMid slice">
                <defs><linearGradient id="night" x2="0" y2="1"><stop stopColor="#201628"/><stop offset="1" stopColor="#80513a"/></linearGradient><linearGradient id="sun" x2="0" y2="1"><stop stopColor="#ffd199"/><stop offset="1" stopColor="#d57d54"/></linearGradient></defs>
                <path fill="url(#night)" d="M0 0h640v390H0z"/>
                <circle cx="428" cy="177" r="111" fill="#e58f60" opacity=".12"/>
                <circle cx="428" cy="177" r="96" fill="url(#sun)"/>
                <path fill="none" stroke="#9a5745" strokeWidth="3" opacity=".45" d="M332 168h192M334 186h188M340 206h176M352 225h152M369 244h118"/>
                <path fill="#51353b" d="m0 288 88-53 43 10 71-77 52 54 42-24 43 49 60-17 63 77 66-65 61 1 51-26v173H0z"/>
                <path fill="#342833" d="m0 314 81-32 31 6 47-17 51 19 59-18 45 16 39-42 104 56 86-11 97 11v88H0z"/>
                <path fill="#241d29" d="m0 349 114-14 50-27 73 38 93-14 73 16 75-48 62 9 100 35v46H0z"/>
                <path fill="#161520" d="m0 378 75-22 48 13 111-16 89 37h82l88-28 147 7v21H0z"/>
                <g fill="#ffdab1" opacity=".62"><circle cx="85" cy="104" r="1.3"/><circle cx="140" cy="70" r="1"/><circle cx="154" cy="132" r="1.2"/><circle cx="249" cy="118" r="1.4"/><circle cx="299" cy="58" r="1"/><circle cx="553" cy="111" r="1.3"/><circle cx="577" cy="70" r="1.2"/><circle cx="603" cy="154" r="1.3"/></g>
              </svg>
              <span className="cinema-glow"/><div className="visual-play"><Play size={25} fill="currentColor"/></div>
              <div className="visual-caption"><span><span className="v-live"/> IN SYNC</span><span>01:14:37</span></div>
            </div>
            <div className="visual-player"><span><Play size={14} fill="currentColor"/></span><div className="visual-track"><i/></div><span><Signal size={15}/></span></div>
          </div>
          <div className="visual-chat"><span className="visual-avatars"><i>J</i><i>M</i></span><span><strong>Better together</strong><small>Same scene. Same reaction.</small></span><span className="visual-heart">♥</span></div>
        </div>
      </section>
      <section className="landing-footer wrap" aria-label="How FrameTogether works">
        <div className="features-label"><span className="eyebrow">NO PASSWORDS TO REMEMBER</span><h2>One room. Any distance.</h2></div>
        <div className="features">
          <article><div className="feature-icon"><Film size={19}/></div><div><h3>Pick what plays</h3><p>Local video, YouTube, or a photo slideshow.</p></div></article>
          <article><div className="feature-icon"><Link size={19}/></div><div><h3>Invite your people</h3><p>Share the room link and send the code separately.</p></div></article>
          <article><div className="feature-icon"><Radio size={19}/></div><div><h3>Stay in sync</h3><p>Watch, chat, and react without making an account.</p></div></article>
        </div>
        <div className="landing-legal"><span>FrameTogether</span><span><Lock size={12}/> Your room ends. Your messages go with it.</span></div>
      </section>
    </main>
    {mode&&<Modal title={mode==='create'?'Create your room':'Join a room'} label={mode==='create'?'HOST A SCREENING':'YOUR INVITATION'} onClose={()=>{setMode(null);session.setError('');setFormError('');}}>
      <form className="stack" onSubmit={submit}>
        <p className="muted">{mode==='create'?'Choose a nickname. We’ll generate a private link and a separate entry code.':'Ask the host for the room link and the separate six-digit code.'}</p>
        <label>Your nickname<input autoFocus name="name" value={name} required maxLength={25} onChange={e=>setName(e.target.value)} placeholder="e.g. Karan" autoComplete="nickname"/></label>
        {mode==='join'&&<>
          <label>Room link or ID<input name="room" value={invite} required onChange={e=>setInvite(e.target.value)} placeholder="Paste an invitation link" autoCapitalize="none" autoComplete="off"/></label>
          <label>Secret code<input name="code" value={code} required inputMode="numeric" maxLength={6} onChange={e=>setCode(e.target.value.replace(/\D/g,''))} placeholder="6 digits" autoComplete="off"/></label>
        </>}
        {(formError||session.error)&&<div className="error-box" role="alert">{formError||session.error}</div>}
        <button className="button primary" type="submit" disabled={session.joining||session.resuming}>{session.joining||session.resuming?<span className="spinner"/>:<Play size={16} fill="currentColor"/>}{mode==='create'?'Create room':'Enter room'}<ArrowRight size={16}/></button>
      </form>
    </Modal>}
    {!mode&&session.error&&<div className="toast error-toast" role="alert">{session.error}<button className="icon-button" aria-label="Dismiss notice" onClick={()=>session.setError('')}><X size={16}/></button></div>}
  </div>;
}

function Avatar({member,small=false}:{member:Member;small?:boolean}){
  const idx=Array.from(member.id).reduce((n,x)=>n+x.charCodeAt(0),0)%5;
  return <span className={`avatar color-${idx} ${small?'avatar-small':''}`} aria-label={member.name} title={member.name}>{member.name.trim().charAt(0).toLocaleUpperCase()||'?'}</span>;
}
function Watch({session,room}:{session:Session;room:Room}){
  const [modal,setModal]=useState<'invite'|'media'|'settings'|null>(()=>session.code?'invite':null);
  const [panel,setPanel]=useState<'chat'|'people'|'queue'>('chat');
  const [chatOpen,setChatOpen]=useState(false);
  const [asideVisible,setAsideVisible]=useState(true);
  const [mobile,setMobile]=useState(()=>window.matchMedia('(max-width: 800px)').matches);
  const [now,setNow]=useState(()=>Date.now());
  const [theatre,setTheatre]=useState(false);
  const [unread,setUnread]=useState(0);
  const [toast,setToast]=useState('');
  const host=room.hostId===session.me,canControl=host||room.permissions.controls==='everyone';
  const totalOnline=room.members.filter(x=>x.online).length;
  const newest=room.messages.at(-1)?.id;
  const previous=useRef(newest);
  const chatVisible=panel==='chat'&&!theatre&&(mobile?chatOpen:asideVisible);
  useEffect(()=>{
    if(chatVisible)setUnread(0);
    else if(newest&&newest!==previous.current&&room.messages.at(-1)?.by!==session.me&&room.messages.at(-1)?.kind==='chat')setUnread(n=>n+1);
    previous.current=newest;
  },[newest,chatVisible,session.me]);
  useEffect(()=>{
    const query=window.matchMedia('(max-width: 800px)');
    const changed=()=>setMobile(query.matches);
    query.addEventListener('change',changed);
    const timer=window.setInterval(()=>setNow(Date.now()),15000);
    return()=>{query.removeEventListener('change',changed);clearInterval(timer);};
  },[]);
  useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(''),2200);return()=>clearTimeout(timer);},[toast]);
  const panelSelect=(next:'chat'|'people'|'queue')=>{setPanel(next);setChatOpen(true);setAsideVisible(true);if(next==='chat')setUnread(0);};
  const copy=async(value:string,label:string)=>{
    try{await navigator.clipboard.writeText(value);setToast(label+' copied');}
    catch{setToast('Could not copy automatically. Select the text to copy it.');}
  };
  const latency=session.latency;
  const remaining=Math.max(0,Math.ceil((room.expiresAt-now)/60000));
  const signal=session.connected?(latency===null?'Connected':latency<130?'Excellent':latency<350?'Good':'High latency'):'Reconnecting';
  return <div className={`watch ${theatre?'theatre':''} ${!asideVisible?'aside-hidden':''}`}>
    <header className="watch-nav">
      <Brand/>
      <div className="room-chip"><Lock size={13}/><span>PRIVATE ROOM</span><code>{room.id}</code></div>
      <div className="nav-actions">
        <button className="button secondary compact invite-nav" onClick={()=>setModal('invite')}><Link size={15}/><span>Invite</span></button>
        {host&&<button className="icon-button nav-icon" title="Room settings" aria-label="Room settings" onClick={()=>setModal('settings')}><Settings2 size={20}/></button>}
        <button className="icon-button nav-icon desktop-chat-toggle" title={asideVisible?"Hide sidebar":"Show sidebar"} aria-label={asideVisible?"Hide sidebar":"Show sidebar"} onClick={()=>setAsideVisible(!asideVisible)}><MessageCircle size={17}/></button>
        <button className="icon-button nav-icon" title="Leave room" aria-label="Leave room" onClick={()=>void session.leave()}><LogOut size={18}/></button>
      </div>
    </header>
    <main className="watch-body">
      <div className="watch-heading">
        <div><span className="eyebrow"><Ping good={session.connected}/> {session.connected?'WATCH ROOM LIVE':'RECONNECTING'}</span>
          <h1>Movie Night<span>.</span></h1></div>
        <div className="watch-actions">
          <div className="avatar-group" aria-label={totalOnline+' participants online'}>{room.members.filter(m=>m.online).slice(0,4).map(m=><Avatar key={m.id} member={m} small/>)}</div>
          {host&&<button className="button primary compact" onClick={()=>setModal('media')}><Upload size={15}/> <span>Add media</span></button>}
          {!host&&room.permissions.suggestions&&<button className="button secondary compact" onClick={()=>setModal('media')}><Youtube size={15}/> Suggest</button>}
          <button className="button secondary compact theatre-button" aria-pressed={theatre} aria-label={theatre?'Exit theatre mode':'Theatre mode'} title={theatre?'Exit theatre mode':'Theatre mode'} onClick={()=>setTheatre(!theatre)}><MonitorPlay size={16}/></button>
        </div>
      </div>
      {!session.connected&&<div className="connection-banner" role="status"><WifiOff size={16}/> Connection interrupted. Trying to restore your session…</div>}
      <div className="room-layout">
        <section className="watch-column" aria-label="Watch party player">
          <Stage room={room} session={session} canControl={canControl} openMedia={()=>setModal('media')} theatre={theatre} setTheatre={setTheatre}/>
          <MediaInfo room={room}/>
          <div className="watch-footer">
            <div className="footer-status"><Signal size={15}/><span>{signal}{latency!==null?' · '+latency+' ms':''}</span><span className="sep">·</span><span>{room.permissions.controls==='host'?'Host controls':'Shared controls'}</span><span className="expiry"> · Session timeout in {remaining}m</span></div>
            <div className="quick-reactions" aria-label="Quick reactions">{EMOJI.map(emoji=><button key={emoji} className="emoji" title={'React '+emoji} aria-label={'React '+emoji} disabled={!session.connected||!room.permissions.chat} onClick={()=>void session.action({type:'reaction',emoji})}>{emoji}</button>)}</div>
          </div>
        </section>
        <aside className={`room-aside ${chatOpen?'aside-open':''}`} aria-label="Room sidebar">
          <div className="aside-tabs">
            <button className={panel==='chat'?'selected':''} onClick={()=>panelSelect('chat')}><MessageCircle size={15}/> Chat {unread>0&&<b>{unread}</b>}</button>
            <button className={panel==='people'?'selected':''} onClick={()=>panelSelect('people')}><Users size={15}/> People</button>
            <button className={panel==='queue'?'selected':''} onClick={()=>panelSelect('queue')}><Clapperboard size={15}/> Queue</button>
            <button className="icon-button aside-close" aria-label="Close sidebar" onClick={()=>setChatOpen(false)}><X size={17}/></button>
          </div>
          {panel==='chat'&&<ChatPanel room={room} session={session}/>}
          {panel==='people'&&<PeoplePanel room={room} session={session} host={host}/>}
          {panel==='queue'&&<QueuePanel room={room} session={session} host={host} openMedia={()=>setModal('media')}/>}
        </aside>
      </div>
      <div className="mobile-tabs" aria-label="Open room panels">
        <button className="button secondary compact" onClick={()=>panelSelect('chat')}><MessageCircle size={16}/> Chat {unread>0&&<b>{unread}</b>}</button>
        <button className="button secondary compact" onClick={()=>panelSelect('people')}><Users size={16}/> People</button>
        <button className="button secondary compact" onClick={()=>panelSelect('queue')}><Clapperboard size={16}/> Queue</button>
      </div>
    </main>
    {modal==='invite'&&<Invitation session={session} room={room} host={host} onClose={()=>setModal(null)} copy={copy}/>}
    {modal==='media'&&<MediaModal session={session} host={host} onClose={()=>setModal(null)}/>}
    {modal==='settings'&&host&&<Settings room={room} session={session} onClose={()=>setModal(null)}/>}
    {(toast||session.error)&&<div className={`toast ${session.error?'error-toast':''}`} role={session.error?'alert':'status'}>
      {session.error||<><Check size={17}/>{toast}</>}<button className="icon-button" aria-label="Dismiss notice" onClick={()=>{setToast('');session.setError('');}}><X size={16}/></button>
    </div>}
  </div>;
}
function Invitation({session,room,host,onClose,copy}:{session:Session;room:Room;host:boolean;onClose:()=>void;copy:(value:string,label:string)=>Promise<void>}){
  const link=location.origin+'/room/'+room.id;
  const [qr,setQR]=useState('');
  useEffect(()=>{
    let active=true;
    void QRCode.toDataURL(link,{margin:2,width:152,color:{dark:'#201817',light:'#fff1db'}}).then(value=>{if(active)setQR(value);}).catch(()=>{});
    return ()=>{active=false;};
  },[link]);
  return <Modal title="Bring someone in" label="ROOM INVITATION" onClose={onClose}>
    <div className="stack"><p className="muted">Share this link, then send the secret code separately. The QR code contains only the link.</p>
      <div className="invite-grid"><div className="stack">
        <label>Room link<div className="copy-field"><input readOnly aria-label="Room link" value={link}/><button type="button" className="icon-button" title="Copy room link" aria-label="Copy room link" onClick={()=>void copy(link,'Room link')}><Copy size={16}/></button></div></label>
        {session.code&&host&&<label>Secret code<div className="copy-field code-field"><input readOnly aria-label="Secret code" value={session.code}/><button type="button" className="icon-button" title="Copy secret code separately" aria-label="Copy secret code" onClick={()=>void copy(session.code,'Secret code')}><Copy size={16}/></button></div></label>}
        {!session.code&&<p className="muted small">{host?'Code not available in this tab. Generate a new code below.':'The host can send you the code separately.'}</p>}
        {!session.code&&host&&<button className="button secondary compact" onClick={()=>void session.action({type:'rotate'})}>Generate a new code</button>}
      </div>{qr&&<img className="qr" src={qr} alt="Scan to open the room link"/>}</div>
    </div>
  </Modal>;
}
function MediaModal({session,host,onClose}:{session:Session;host:boolean;onClose:()=>void}){
  const [kind,setKind]=useState<'video'|'youtube'|'images'>(host?'video':'youtube');
  const [url,setUrl]=useState('');
  const [files,setFiles]=useState<File[]>([]);
  const [progress,setProgress]=useState('');
  const conversion=useRef<AbortController|null>(null);
  useEffect(()=>()=>conversion.current?.abort(),[]);
  const [pending,setPending]=useState(false);
  const [issue,setIssue]=useState('');
  const input=useRef<HTMLInputElement>(null);
  const submit=async(e:FormEvent)=>{
    e.preventDefault();if(pending)return;setIssue('');
    let ok=false;
    if(kind==='youtube'){
      const id=parseYouTube(url);
      if(!id){setIssue('Paste a valid YouTube link or video ID.');return;}
      setPending(true);ok=await session.action({type:'youtube:add',videoId:id});
    }else{
      if(!files.length){setIssue('Choose a file to continue.');return;}
      conversion.current=new AbortController();
      setPending(true);ok=await session.selectFiles(files,kind,setProgress,conversion.current.signal);
      setProgress('');
    }
    setPending(false);if(ok)onClose();
  };
  return <Modal title={host?'Set the scene':'Suggest a YouTube video'} label="ROOM MEDIA" onClose={onClose}>
    <form className="stack" onSubmit={e=>void submit(e)}>
      {host&&<div className="media-types">
        {([{id:'video',label:'Local video',Icon:Film},{id:'youtube',label:'YouTube',Icon:Youtube},{id:'images',label:'Photos',Icon:ImageIcon}] as const).map(({id,label,Icon})=><button type="button" key={id} className={kind===id?'active':''} aria-pressed={kind===id} disabled={pending} onClick={()=>{setKind(id);setFiles([]);setIssue('');}}><Icon size={20}/>{label}</button>)}
      </div>}
      {kind==='youtube'?<><label>YouTube URL<input name="youtube" value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" autoComplete="off" autoCapitalize="none"/></label><p className="muted small">The official YouTube player runs separately on each device. Ads and embedding restrictions still apply.</p></>:
        <>
          <input className="sr-only" aria-label={kind==='video'?'Choose a local video':'Choose photos'} ref={input} disabled={pending} type="file" accept={kind==='video'?VIDEO_TYPES.join(',')+',.mov,.m4v,.mkv':IMAGE_TYPES.join(',')} multiple={kind==='images'} onChange={e=>{setFiles(Array.from(e.target.files||[]));setIssue('');}}/>
          <button className="file-zone" type="button" onClick={()=>{if(!pending)input.current?.click()}} onDragOver={e=>{e.preventDefault();if(!pending){e.dataTransfer.dropEffect='copy';e.currentTarget.classList.add('drag-over')}}} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))e.currentTarget.classList.remove('drag-over')}} onDrop={e=>{e.preventDefault();e.currentTarget.classList.remove('drag-over');if(pending)return;const dropped=Array.from(e.dataTransfer.files);if(!dropped.length)return;if(kind==='video'&&dropped.length!==1){setIssue('Drop one video file.');return}setFiles(dropped);setIssue('');if(input.current)input.current.value=''}}><Upload size={24}/><strong>{files.length===1?files[0].name:files.length>1?`${files.length} photos selected`:kind==='video'?'Choose or drop a video file':'Choose or drop photos'}</strong><span>{kind==='video'?'MP4, WebM, MKV, MOV or Ogg (browser support varies) · up to 4 GiB':`JPG, PNG, WebP, GIF and AVIF · up to ${MAX_IMAGES}`}</span></button>
          <p className="muted small">Keep this tab open while others watch. Selected files are read on demand, not permanently uploaded.</p>
        </>
      }
      {(issue||session.error)&&<div className="error-box" role="alert">{issue||session.error}</div>}
      <button className="button primary" type="submit" disabled={pending}>{pending?<span className="spinner"/>:<ArrowRight size={16}/>} {progress|| (kind==='youtube'?host?'Add to queue':'Send suggestion':'Share with room')}</button>
    </form>
  </Modal>;
}
function ChatPanel({room,session}:{room:Room;session:Session}){
  const [draft,setDraft]=useState('');
  const [expanded,setExpanded]=useState<string|null>(null);
  const [emoji,setEmoji]=useState(false);
  const list=useRef<HTMLDivElement>(null);
  const typingTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const typingActive=useRef(false);
  const statusRef=useRef(session.action);
  statusRef.current=session.action;
  const stop=()=>{
    if(typingTimer.current)clearTimeout(typingTimer.current);
    typingTimer.current=null;
    if(typingActive.current){typingActive.current=false;void statusRef.current({type:'typing',active:false},true);}
  };
  useEffect(()=>()=>{stop();},[]);
  useEffect(()=>{if(list.current)list.current.scrollTop=list.current.scrollHeight;},[room.messages.at(-1)?.id]);
  const change=(value:string)=>{
    setDraft(value.slice(0,500));
    if(!value.trim()){stop();return;}
    if(!typingActive.current){typingActive.current=true;void session.action({type:'typing',active:true},true);}
    if(typingTimer.current)clearTimeout(typingTimer.current);
    typingTimer.current=setTimeout(stop,1600);
  };
  const send=async(e:FormEvent)=>{
    e.preventDefault();const value=draft.trim();if(!value)return;
    stop();setDraft('');setEmoji(false);
    if(!await session.action({type:'chat',text:value}))setDraft(old=>old||value);
  };
  const typing=room.typing.filter(id=>id!==session.me).map(id=>room.members.find(m=>m.id===id)?.name).filter(Boolean);
  const available=room.permissions.chat&&session.connected;
  return <div className="chat-box">
    <div className="aside-title"><span><Ping good={session.connected}/> Live chat</span><Lock size={14}/></div>
    <div className="messages" ref={list} role="log" aria-label="Room messages">
      {!room.messages.some(m=>m.kind==='chat')&&<div className="chat-intro"><MessageCircle size={24}/><strong>Say hi</strong><span>Messages disappear when the room closes.</span></div>}
      {room.messages.map(message=><Message key={message.id} message={message} member={room.members.find(m=>m.id===message.by)} mine={message.by===session.me} active={expanded===message.id} allow={available}
        toggle={()=>setExpanded(expanded===message.id?null:message.id)} react={value=>{setExpanded(null);void session.action({type:'reaction',emoji:value,id:message.id});}}/>)}
    </div>
    <div className="typing" aria-live="polite">{typing.length>0?typing.slice(0,2).join(' & ')+(typing.length===1?' is':' are')+' typing…':''}</div>
    <form className="chat-form" onSubmit={e=>void send(e)}>
      {emoji&&<div className="emoji-picker">{EMOJI.map(value=><button className="emoji" key={value} type="button" onClick={()=>change(draft+value)} aria-label={'Insert '+value}>{value}</button>)}</div>}
      <label className="sr-only" htmlFor="chat-input">Message</label>
      <input id="chat-input" value={draft} onChange={e=>change(e.target.value)} maxLength={500} placeholder={room.permissions.chat?'Send a message…':'Chat is disabled'} disabled={!available} autoComplete="off"/>
      <button className="icon-button" type="button" title="Insert emoji" aria-label="Insert emoji" disabled={!available} onClick={()=>setEmoji(!emoji)}><Smile size={18}/></button>
      <button className="icon-button send-button" type="submit" title="Send message" aria-label="Send message" disabled={!available||!draft.trim()}><Send size={17}/></button>
    </form>
  </div>;
}
function Message({message,member,mine,active,allow,toggle,react}:{message:Chat;member?:Member;mine:boolean;active:boolean;allow:boolean;toggle:()=>void;react:(e:string)=>void;}){
  if(message.kind==='system')return <div className="system-message"><span/> {message.text} <span/></div>;
  const name=mine?'You':message.name;
  const time=new Date(message.at).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
  return <article className="chat-message">
    <Avatar member={member||{id:message.by,name:message.name,online:false,status:'ready'}} small/>
    <div className="message-text"><div className="message-head"><strong>{name}</strong><time dateTime={new Date(message.at).toISOString()}>{time}</time>
      {allow&&<button className="icon-button reaction-toggle" onClick={toggle} title="React to message" aria-label={'React to message from '+name}><Smile size={13}/></button>}</div>
      <p>{message.text}</p>
      {active&&<div className="message-emojis">{EMOJI.map(value=><button className="emoji" key={value} aria-label={'React '+value+' to message'} onClick={()=>react(value)}>{value}</button>)}</div>}
      {Object.keys(message.reactions).length>0&&<div className="reaction-counts">{Object.entries(message.reactions).map(([value,n])=><button key={value} disabled={!allow} onClick={()=>react(value)}>{value} {n}</button>)}</div>}
    </div>
  </article>;
}
function PeoplePanel({room,session,host}:{room:Room;session:Session;host:boolean}){
  const [chosen,setChosen]=useState<string|null>(null);
  return <div className="side-pane"><div className="aside-title"><span><Users size={16}/> People in the room</span><span className="tag">{room.members.filter(x=>x.online).length} online</span></div>
    <div className="side-content">
      {room.members.map(m=><div className="person-block" key={m.id}>
        <div className="person">
          <Avatar member={m}/>
          <div className="person-name"><strong>{m.name} {m.id===session.me&&<small>(you)</small>}</strong><span><Ping good={m.online}/> {!m.online?'Reconnecting':m.status==='buffering'?'Buffering':m.status==='watching'?'Watching':'Ready'}</span></div>
          {m.id===room.hostId&&<span className="host-label"><Crown size={14}/> Host</span>}
          {host&&m.id!==session.me&&<button className="icon-button" title={'Options for '+m.name} aria-label={'Options for '+m.name} onClick={()=>setChosen(chosen===m.id?null:m.id)}><Ellipsis size={19}/></button>}
        </div>
        {chosen===m.id&&<div className="member-actions"><button className="button secondary compact" onClick={()=>{setChosen(null);void session.action({type:'kick',memberId:m.id});}}>Remove</button>
          {room.permissions.transfer&&m.online&&<button className="button secondary compact" onClick={()=>{setChosen(null);void session.action({type:'transfer',memberId:m.id});}}>Make host</button>}</div>}
      </div>)}
    </div>
  </div>;
}
function QueuePanel({room,session,host,openMedia}:{room:Room;session:Session;host:boolean;openMedia:()=>void}){
  return <div className="side-pane"><div className="aside-title"><span><Youtube size={17}/> YouTube queue</span><span className="tag">{room.playlist.length} videos</span></div>
    <div className="side-content">
      {!room.playlist.length&&<div className="chat-intro"><Clapperboard size={24}/><strong>Queue is empty</strong><span>Add a YouTube video to watch it here.</span></div>}
      {room.playlist.map((videoId,index)=><div className="queue-row" key={videoId}><div><strong>{index+1}. {videoId}</strong>
      {room.media?.kind==='youtube'&&room.media.videoId===videoId&&<small>Now playing</small>}</div>
        {host&&<>
        <button className="icon-button" title="Select video" aria-label={'Select video '+videoId} onClick={()=>void session.action({type:'youtube:select',videoId})}><Play size={16}/></button>
        <button className="icon-button" title="Remove video" aria-label={'Remove video '+videoId} onClick={()=>void session.action({type:'youtube:remove',videoId})}><X size={15}/></button></>}
      </div>)}
      {(host||room.permissions.suggestions)&&<button className="button secondary compact queue-add" onClick={openMedia}><Youtube size={16}/> {host?'Add or change media':'Suggest a video'}</button>}
      {host&&room.playlist.length>1&&<button className="button secondary compact queue-add" onClick={()=>void session.action({type:'youtube:next'})}>Next in queue <ArrowRight size={15}/></button>}
      {host&&room.suggestions.length>0&&<><h3 className="section-small">Suggested by viewers</h3>{room.suggestions.map(s=><div className="queue-row" key={s.id}><div><strong>{s.videoId}</strong><small>Suggested by {s.name}</small></div><button className="icon-button" aria-label="Approve suggestion" title="Approve suggestion" onClick={async()=>{if(await session.action({type:'youtube:add',videoId:s.videoId}))void session.action({type:'suggestion:remove',id:s.id});}}><Check size={16}/></button><button className="icon-button" aria-label="Dismiss suggestion" title="Dismiss suggestion" onClick={()=>void session.action({type:'suggestion:remove',id:s.id})}><X size={16}/></button></div>)}</>}
    </div>
  </div>;
}
function Settings({room,session,onClose}:{room:Room;session:Session;onClose:()=>void}){
  const [confirm,setConfirm]=useState(false);
  const patch=(value:Partial<Permissions>)=>void session.action({type:'permissions',patch:value});
  const p=room.permissions;
  return <Modal title="Room settings" label="HOST CONTROLS" onClose={onClose}>
    <div className="stack">
      <label>Playback control<select value={p.controls} onChange={e=>patch({controls:e.target.value==='host'?'host':'everyone'})}><option value="everyone">Everyone</option><option value="host">Host only</option></select></label>
      <div className="settings-line"><div><strong>Enable chat and reactions</strong><small>Allow members to send messages and reactions.</small></div><input aria-label="Enable chat and reactions" type="checkbox" checked={p.chat} onChange={e=>patch({chat:e.target.checked})}/></div>
      <div className="settings-line"><div><strong>Accept media suggestions</strong><small>Viewers may suggest YouTube videos. The host chooses what plays.</small></div><input aria-label="Accept media suggestions" type="checkbox" checked={p.suggestions} onChange={e=>patch({suggestions:e.target.checked})}/></div>
      <div className="settings-line"><div><strong>Lock room</strong><small>Existing members may reconnect, but new viewers can’t join.</small></div><input aria-label="Lock room" type="checkbox" checked={p.locked} onChange={e=>patch({locked:e.target.checked})}/></div>
      <div className="settings-line"><div><strong>Allow host transfer</strong><small>Offer ownership to another online member from People.</small></div><input aria-label="Allow host transfer" type="checkbox" checked={p.transfer} onChange={e=>patch({transfer:e.target.checked})}/></div>
      <label>Participant limit<select value={p.maxParticipants} onChange={e=>patch({maxParticipants:+e.target.value})}>{Array.from({length:7},(_,i)=>i+2).map(n=><option key={n} value={n}>{n} people</option>)}</select></label>
      <div className="settings-actions"><button className="button secondary compact" onClick={()=>void session.action({type:'rotate'})}>Rotate entry code</button>
        {room.media&&<button className="button secondary compact" onClick={()=>void session.action({type:'clear'})}>Clear current media</button>}
        <button className="button warning compact" onClick={()=>setConfirm(true)}>End room</button></div>
      {session.error&&<div className="error-box" role="alert">{session.error}</div>}
      {confirm&&<div className="confirm-box"><strong>End this room for everyone?</strong><p>Everyone will be disconnected and this session will be deleted.</p><div className="settings-actions"><button className="button secondary compact" onClick={()=>setConfirm(false)}>Cancel</button><button className="button warning compact" onClick={()=>void session.action({type:'end'})}>End room for everyone</button></div></div>}
    </div>
  </Modal>;
}
createRoot(document.getElementById('root')!).render(<App/>);
