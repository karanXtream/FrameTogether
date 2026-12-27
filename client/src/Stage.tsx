import {useEffect,useRef,useState} from 'react';
import type {CSSProperties} from 'react';
import {CircleHelp,Clapperboard,Film,Image,Maximize,Minimize,Pause,PictureInPicture2,Play,RotateCcw,RotateCw,SkipBack,SkipForward,Volume2,VolumeX,ZoomIn,ZoomOut} from 'lucide-react';
import type {Action,FileMeta,Room,Status} from '../../shared/protocol';
import type {Session} from './session';

const playbackPosition=(room:Room,serverNow:()=>number)=>room.playback.position+(room.playback.playing?Math.max(0,(serverNow()-room.playback.updatedAt)/1000)*room.playback.rate:0);
export const displayTime=(n:number)=>{
  if(!Number.isFinite(n)||n<0)return '0:00';
  const x=Math.floor(n),h=Math.floor(x/3600),m=Math.floor(x%3600/60),s=x%60;
  return (h?h+':'+String(m).padStart(2,'0'):String(m))+':'+String(s).padStart(2,'0');
};
const byteLabel=(bytes:number)=>bytes>=1024**3?(bytes/1024**3).toFixed(2)+' GB':bytes>=1024**2?(bytes/1024**2).toFixed(1)+' MB':Math.ceil(bytes/1024)+' KB';
type Props={room:Room;session:Session;canControl:boolean;openMedia:()=>void;theatre:boolean;setTheatre:(value:boolean)=>void};
type Player={playVideo():void;pauseVideo():void;seekTo(n:number,allow:boolean):void;getCurrentTime():number;getDuration():number;getPlayerState():number;setVolume(n:number):void;mute():void;unMute():void;setPlaybackRate(n:number):void;destroy():void};
type YTApi={Player:new(el:HTMLElement,options:{videoId:string;playerVars:Record<string,number|string>;events:Record<string,(event:{target:Player;data?:number})=>void>})=>Player};
declare global {interface Window {YT?:YTApi;onYouTubeIframeAPIReady?:()=>void}}
let youtubePromise:Promise<YTApi>|null=null;
function loadYouTube(){
  if(window.YT?.Player)return Promise.resolve(window.YT);
  if(youtubePromise)return youtubePromise;
  youtubePromise=new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src='https://www.youtube.com/iframe_api';
    const previous=window.onYouTubeIframeAPIReady;
    const fail=()=>{clearTimeout(timer);window.onYouTubeIframeAPIReady=previous;script.remove();youtubePromise=null;reject(new Error('Could not connect to YouTube.'));};
    const timer=window.setTimeout(fail,12000);
    window.onYouTubeIframeAPIReady=()=>{clearTimeout(timer);previous?.();if(window.YT?.Player)resolve(window.YT);else fail();};
    script.onerror=fail;document.head.append(script);
  });
  return youtubePromise;
}

export function Stage({room,session,canControl,openMedia,theatre,setTheatre}:Props){
  const stage=useRef<HTMLDivElement>(null);
  const native=useRef<HTMLVideoElement>(null);
  const ytmount=useRef<HTMLDivElement>(null);
  const yt=useRef<Player|null>(null);
  const [ytReady,setYTReady]=useState(false);
  const [position,setPosition]=useState(0);
  const [duration,setDuration]=useState(0);
  const [seeking,setSeeking]=useState<number|null>(null);
  const [volume,setVolume]=useState(.75);
  const [muted,setMuted]=useState(false);
  const [fullscreen,setFullscreen]=useState(false);
  const [zoom,setZoom]=useState(1);
  const [issue,setIssue]=useState('');
  const [autoplay,setAutoplay]=useState(false);
  const [busy,setBusy]=useState(false);
  const [localUrl,setLocalUrl]=useState<{id:string;url:string}|null>(null);
  const stateRef=useRef(room);
  stateRef.current=room;
  const lastNative=useRef(-1);
  const lastYT=useRef(-1);
  const lastStatus=useRef<Status|null>(null);
  const lastCommand=useRef(0);
  const volumeRef=useRef({volume,muted});
  volumeRef.current={volume,muted};
  const media=room.media;
  const kind=media?.kind;
  const item=media&&media.kind!=='youtube'?media.items[media.index]:undefined;
  const key=media?.kind==='youtube'?media.videoId:item?.id;
  const available=media&&media.kind!=='youtube'?media.available:true;
  const url=item?((localUrl?.id===item.id?localUrl.url:null)||`/api/media/${encodeURIComponent(room.id)}/${encodeURIComponent(item.id)}`):'';

  const status=(s:Status)=>{
    if(lastStatus.current!==s&&session.connected){lastStatus.current=s;void session.action({type:'status',status:s},true);}
  };
  useEffect(()=>{lastStatus.current=null;},[session.connected]);
  useEffect(()=>{
    const local=item&&media?.kind!=='youtube'&&media?.ownerId===session.me?session.files.current.get(item.id):undefined;
    const next=local?URL.createObjectURL(local):'';
    setLocalUrl(next&&item?{id:item.id,url:next}:null);
    return ()=>{if(next)URL.revokeObjectURL(next);};
  },[item?.id,session.me]);
  useEffect(()=>{
    setDuration(item?.duration||0);setPosition(0);setSeeking(null);setZoom(1);setIssue('');setAutoplay(false);setBusy(false);
    lastNative.current=-1;lastYT.current=-1;lastStatus.current=null;
  },[kind,key,available]);
  useEffect(()=>{
    const track=()=>setFullscreen(document.fullscreenElement===stage.current);
    document.addEventListener('fullscreenchange',track);
    return ()=>document.removeEventListener('fullscreenchange',track);
  },[]);
  const applyNative=(force=false)=>{
    const video=native.current;
    const current=stateRef.current;
    if(!video||!current.media||current.media.kind!=='video'||!current.media.available)return;
    const pb=current.playback;
    const exact=force||pb.revision!==lastNative.current;
    if(video.readyState>0){
      const desired=Math.max(0,Math.min(playbackPosition(current,session.serverNow),Number.isFinite(video.duration)?video.duration:Infinity));
      const drift=Math.abs(video.currentTime-desired);
      if((exact&&drift>.22)||drift>(pb.playing?1.2:.4))try{video.currentTime=desired;}catch{/* seek when metadata is ready */}
      lastNative.current=pb.revision;
      setPosition(video.currentTime);
      if(Number.isFinite(video.duration))setDuration(video.duration);
    }
    video.playbackRate=pb.rate;
    if(!pb.playing){
      video.pause();setAutoplay(false);status(video.readyState>=2?'ready':'buffering');
    }else if(exact&&video.paused&&!video.ended){
      void video.play().then(()=>{setAutoplay(false);setIssue('');}).catch(error=>{
        if(error?.name==='NotAllowedError')setAutoplay(true);
        else if(error?.name!=='AbortError')setIssue('Playback could not start. Try reloading the video or choosing a compatible file.');
      });
    }
  };
  const applyYT=(force=false)=>{
    const player=yt.current;
    const current=stateRef.current;
    if(!player||current.media?.kind!=='youtube')return;
    const pb=current.playback;
    if(!force&&pb.revision===lastYT.current)return;
    try{
      const d=player.getDuration(),desired=Math.min(playbackPosition(current,session.serverNow),d>0?d:Infinity);
      if(Math.abs(player.getCurrentTime()-desired)>.55)player.seekTo(desired,true);
      player.setPlaybackRate(pb.rate);
      if(pb.playing)player.playVideo();
      else player.pauseVideo();
      lastYT.current=pb.revision;
    }catch{/* player readiness or embed failure will be surfaced by its events */}
  };
  useEffect(()=>{
    if(media?.kind!=='youtube'||!ytmount.current)return;
    let cancelled=false;
    const outer=ytmount.current,div=document.createElement('div');
    outer.replaceChildren(div);
    loadYouTube().then(api=>{
      if(cancelled)return;
      yt.current=new api.Player(div,{
        videoId:media.videoId,
        playerVars:{autoplay:0,controls:0,playsinline:1,origin:location.origin,rel:0,disablekb:1},
        events:{
          onReady:({target})=>{
            if(cancelled)return;
            target.setVolume(volumeRef.current.volume*100);
            if(volumeRef.current.muted)target.mute();
            setYTReady(true);applyYT(true);
          },
          onStateChange:({data})=>{
            if(cancelled)return;
            if(data===1){setAutoplay(false);status('watching');}
            if(data===2||data===0||data===5)status('ready');
            if(data===3)status('buffering');
          },
          onError:({data})=>{
            if(cancelled)return;
            setIssue(data===101||data===150||data===153?'YouTube won’t allow this video in the embedded player. Try another video.':'This YouTube video is unavailable in the player. Try another one.');
            status('ready');
          },
          onAutoplayBlocked:()=>{if(!cancelled)setAutoplay(true);},
        },
      });
    }).catch(e=>{if(!cancelled)setIssue(e.message);});
    return ()=>{cancelled=true;yt.current?.destroy();yt.current=null;setYTReady(false);};
  },[media?.kind,media?.kind==='youtube'?media.videoId:undefined]);
  useEffect(()=>{
    if(native.current){native.current.volume=volume;native.current.muted=muted;}
    if(ytReady&&yt.current){yt.current.setVolume(volume*100);if(muted)yt.current.mute();else yt.current.unMute();}
  },[volume,muted,ytReady,kind,key]);
  useEffect(()=>{
    if(kind==='video')applyNative(true);
    if(kind==='youtube'&&ytReady)applyYT();
    if(kind==='images')status(available?'watching':'ready');
  },[room.playback.revision,kind,key,available,ytReady]);
  useEffect(()=>{
    const timer=window.setInterval(()=>{
      if(kind==='video'&&native.current)applyNative();
      if(kind==='youtube'&&yt.current&&ytReady){
        const p=yt.current.getCurrentTime(),d=yt.current.getDuration();
        if(Number.isFinite(p))setPosition(p);
        if(Number.isFinite(d)&&d>0)setDuration(d);
      }
    },650);
    return ()=>clearInterval(timer);
  },[kind,key,ytReady,session.connected]);
  const playback=async(playing=room.playback.playing,point?:number,rate=room.playback.rate)=>{
    const now=Date.now();
    if(!canControl||now-lastCommand.current<180)return;
    lastCommand.current=now;
    const value=point??(
      kind==='video'&&native.current?.readyState?native.current.currentTime:
      kind==='youtube'&&ytReady&&yt.current?yt.current.getCurrentTime():
      playbackPosition(room,session.serverNow));
    const bounded=Math.max(0,Math.min(Number.isFinite(value)?value:0,duration||Infinity));
    if(playing&&kind==='video'&&native.current?.paused){
      void native.current.play().catch(()=>{ /* server update and autoplay override handle failure */ });
    }
    if(playing&&kind==='youtube'&&ytReady&&yt.current)yt.current.playVideo();
    const ok=await session.action({type:'playback',position:bounded,playing,rate,revision:room.playback.revision});
    if(!ok){if(kind==='video')applyNative(true);if(kind==='youtube'&&ytReady)applyYT(true);}
  };
  const photo=(dir:number)=>{
    if(!media||media.kind!=='images'||!canControl)return;
    const index=(media.index+dir+media.items.length)%media.items.length;
    void session.action({type:'image',index});
  };
  useEffect(()=>{
    const handle=(e:KeyboardEvent)=>{
      const target=e.target instanceof HTMLElement?e.target:null;
      if(!media||!canControl||e.altKey||e.metaKey||e.ctrlKey||e.repeat||target?.closest('input,textarea,select,button,[contenteditable]'))return;
      if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
        e.preventDefault();const dir=e.key==='ArrowRight'?1:-1;
        if(media.kind==='images')photo(dir);else void playback(undefined,position+10*dir);
      }else if(e.code==='Space'&&media.kind!=='images'){e.preventDefault();void playback(!room.playback.playing);}
    };
    window.addEventListener('keydown',handle);
    return ()=>window.removeEventListener('keydown',handle);
  },[room.media,room.playback,position,canControl,ytReady]);
  const activate=()=>{
    if(kind==='video'&&native.current)void native.current.play().then(()=>{setAutoplay(false);if(!stateRef.current.playback.playing)native.current?.pause();}).catch(()=>setIssue('This browser didn’t allow playback. Try reloading the video.'));
    if(kind==='youtube'&&yt.current){yt.current.playVideo();setAutoplay(false);if(!stateRef.current.playback.playing)yt.current.pauseVideo();}
  };
  const expand=async()=>{
    try{
      if(document.fullscreenElement)await document.exitFullscreen();
      else if(stage.current?.requestFullscreen)await stage.current.requestFullscreen();
      else {
        const video=native.current as (HTMLVideoElement&{webkitEnterFullscreen?:()=>void})|null;
        if(video?.webkitEnterFullscreen)video.webkitEnterFullscreen();else setTheatre(!theatre);
      }
    }catch{setTheatre(!theatre);}
  };
  const pip=async()=>{
    const el=native.current;
    if(!el||!document.pictureInPictureEnabled)return;
    try {if(document.pictureInPictureElement)await document.exitPictureInPicture();else await el.requestPictureInPicture();}
    catch{setIssue('Picture-in-picture is unavailable for this video.');}
  };
  const reaction=session.reaction;
  const [flash,setFlash]=useState(false);
  useEffect(()=>{
    if(!reaction)return;
    setFlash(true);const timer=setTimeout(()=>setFlash(false),1600);return()=>clearTimeout(timer);
  },[reaction]);
  const canPlay=canControl&&!!session.connected&&available&&!(kind==='youtube'&&!ytReady);
  const pickDisabled=media!==null&&!canPlay;
  const rangeValue=Math.min(seeking??position,Math.max(duration,0));
  return <div className={`stage-shell ${fullscreen?'full-stage':''}`} ref={stage}>
    <div className={`screen ${media?'screen-active':''}`}>
      {!media&&<div className="empty-stage">
        <div className="film-tile"><Clapperboard size={29}/></div>
        <span className="eyebrow">THE SCREEN IS YOURS</span>
        <h2>What are we watching?</h2>
        <p>{room.hostId===session.me?'Pick a local video, queue YouTube, or share a set of photos.':'Your host will choose what to watch. Make yourself comfortable.'}</p>
        {room.hostId===session.me&&<button className="button primary compact" onClick={openMedia}><Film size={16}/> Choose media</button>}
      </div>}
      {media&&media.kind!=='youtube'&&!media.available&&<div className="empty-stage">
        <div className="film-tile"><CircleHelp size={28}/></div>
        <h2>Waiting for the media owner</h2>
        <p>They need to keep the original tab open. If it was closed, the host can choose the media again.</p>
      </div>}
      {kind==='video'&&available&& <video aria-label={item?.name||'Watch party video'} key={key} ref={native} src={url} playsInline preload="metadata"
        onLoadedMetadata={()=>applyNative(true)}
        onCanPlay={()=>{setBusy(false);applyNative();}}
        onWaiting={()=>{if(stateRef.current.playback.playing){setBusy(true);status('buffering');}}}
        onPlaying={()=>{setBusy(false);setAutoplay(false);status('watching');}}
        onPause={()=>{if(!stateRef.current.playback.playing)status('ready');}}
        onTimeUpdate={()=>{if(native.current)setPosition(native.current.currentTime);}}
        onError={()=>{setBusy(false);setIssue('Could not play this video. Check the media owner’s connection or try MP4/WebM with a supported codec.');status('ready');}}
        onEnded={()=>{if(room.hostId===session.me&&room.playback.playing)void playback(false,native.current?.duration);}}
      />}
      {kind==='youtube'&&<div className="youtube-slot" ref={ytmount}/>}
      {kind==='images'&&available&&item&& <div className={`photo-view ${zoom>1?'photo-zoom':''}`} style={{'--zoom':zoom} as CSSProperties}>
        <img key={item.id} src={url} alt={item.name} onLoad={()=>{setBusy(false);status('watching');}} onError={()=>{setBusy(false);setIssue('Could not load this photo. Check that the media owner stayed connected.');status('ready');}}/>
      </div>}
      {busy&&kind!=='youtube'&&<span className="screen-status"><span className="spinner"/> Buffering</span>}
      {flash&&reaction&&kind!=='youtube'&&<span className="floating-reaction" key={reaction.at} aria-hidden>{reaction.emoji}</span>}
    </div>
    {(autoplay||issue)&&<div className="player-note" role="status">
      {issue&&<span>{issue}</span>}
      {autoplay&&<button className="button secondary compact" onClick={activate}><Play size={14}/> Enable playback on this device</button>}
    </div>}
    {media&&<div className="transport">
      {(kind==='video'||kind==='youtube')&&<>
        <div className="timeline">
          <span>{displayTime(rangeValue)}</span>
          <input aria-label="Playback position" type="range" min={0} max={duration||1} step=".05" value={rangeValue}
            disabled={pickDisabled||!duration}
            style={{'--fill':(rangeValue/(duration||1)*100)+'%'} as CSSProperties}
            onChange={e=>setSeeking(+e.currentTarget.value)}
            onPointerUp={e=>{void playback(undefined,+e.currentTarget.value);setSeeking(null);}}
            onKeyUp={e=>{if(e.key.startsWith('Arrow')||e.key==='Home'||e.key==='End'){void playback(undefined,+e.currentTarget.value);setSeeking(null);}}}
            onBlur={()=>setSeeking(null)}
          />
          <span>{displayTime(duration)}</span>
        </div>
        <div className="transport-buttons">
          <button className="icon-button primary-icon" type="button" disabled={pickDisabled} onClick={()=>void playback(!room.playback.playing)} title={room.playback.playing?'Pause for everyone':'Play for everyone'} aria-label={room.playback.playing?'Pause':'Play'}>{room.playback.playing?<Pause size={19}/>:<Play size={19} fill="currentColor"/>}</button>
          <button className="icon-button" disabled={pickDisabled} title="Back 10 seconds" aria-label="Back 10 seconds" onClick={()=>void playback(undefined,position-10)}><RotateCcw size={18}/><small>10</small></button>
          <button className="icon-button" disabled={pickDisabled} title="Forward 10 seconds" aria-label="Forward 10 seconds" onClick={()=>void playback(undefined,position+10)}><RotateCw size={18}/><small>10</small></button>
          <span className="transport-spacer"/>
          <button className="icon-button" title={muted?'Unmute':'Mute'} aria-label={muted?'Unmute':'Mute'} onClick={()=>setMuted(!muted)}>{muted?<VolumeX size={19}/>:<Volume2 size={19}/>}</button>
          <input className="volume-slider" type="range" min={0} max={1} step=".01" value={muted?0:volume} aria-label="Volume" onChange={e=>{setVolume(+e.target.value);setMuted(false);}}/>
          <select className="rate" aria-label="Playback speed" value={room.playback.rate} disabled={pickDisabled} onChange={e=>void playback(undefined,undefined,+e.target.value)}>
            {[.5,.75,1,1.25,1.5,2].map(v=><option key={v} value={v}>{v}×</option>)}
          </select>
          {kind==='video'&&document.pictureInPictureEnabled&&<button className="icon-button pip-button" title="Picture-in-picture" aria-label="Picture-in-picture" onClick={()=>void pip()}><PictureInPicture2 size={18}/></button>}
          <button className="icon-button" title="Fullscreen" aria-label="Fullscreen" onClick={()=>void expand()}>{fullscreen?<Minimize size={18}/>:<Maximize size={18}/>}</button>
        </div>
      </>}
      {kind==='images'&&media.kind==='images'&&<div className="transport-buttons photo-controls">
        <button className="icon-button" disabled={pickDisabled} title="Previous photo" aria-label="Previous photo" onClick={()=>photo(-1)}><SkipBack size={18}/></button>
        <span className="counter">{media.index+1} / {media.items.length}</span>
        <button className="icon-button" disabled={pickDisabled} title="Next photo" aria-label="Next photo" onClick={()=>photo(1)}><SkipForward size={18}/></button>
        <button className="icon-button" disabled={pickDisabled||media.items.length<2} title={room.playback.playing?'Pause slideshow':'Start slideshow'} aria-label={room.playback.playing?'Pause slideshow':'Start slideshow'} onClick={()=>void session.action({type:'slideshow',playing:!room.playback.playing,interval:media.interval})}>{room.playback.playing?<Pause size={18}/>:<Play size={18}/>}</button>
        <select aria-label="Slideshow interval" className="rate" value={media.interval} disabled={pickDisabled} onChange={e=>void session.action({type:'slideshow',playing:room.playback.playing,interval:+e.target.value})}>
          {[3,5,10,15,30].map(n=><option key={n} value={n}>{n} sec</option>)}
        </select>
        <span className="transport-spacer"/>
        <button className="icon-button" disabled={zoom<=1} title="Zoom out" aria-label="Zoom out" onClick={()=>setZoom(Math.max(1,zoom-.25))}><ZoomOut size={18}/></button>
        <button className="icon-button" disabled={zoom>=3} title="Zoom in" aria-label="Zoom in" onClick={()=>setZoom(Math.min(3,zoom+.25))}><ZoomIn size={18}/></button>
        <button className="icon-button" title="Fullscreen" aria-label="Fullscreen" onClick={()=>void expand()}>{fullscreen?<Minimize size={18}/>:<Maximize size={18}/>}</button>
      </div>}
    </div>}
  </div>;
}
export function MediaInfo({room}: {room:Room}){
  const media=room.media;
  if(!media)return null;
  const item:FileMeta|undefined=media.kind!=='youtube'?media.items[media.index]:undefined;
  return <div className="media-information">
    <div className="movie-icon">{media.kind==='images'?<Image size={18}/>:<Film size={18}/>}</div>
    <div><strong>{item?.name||(media.kind==='youtube'?'YouTube · '+media.videoId:'Selected media')}</strong>
      <span>{item?`${byteLabel(item.size)} · ${item.mime==='video/x-matroska'?'MKV':item.mime.split('/')[1].toUpperCase()}${item.duration?' · '+displayTime(item.duration):''}`: 'YouTube restrictions and ads apply independently'}</span>
    </div>
    <span className={`tiny-label ${media.kind!=='youtube'&&!media.available?'offline':''}`}>{media.kind==='youtube'?'EMBEDDED':media.available?'ON-DEMAND':'OFFLINE'}</span>
  </div>;
}
