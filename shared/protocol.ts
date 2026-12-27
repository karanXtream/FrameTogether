export type Controls = 'host' | 'everyone';
export type Status = 'ready' | 'buffering' | 'watching';
export type FileMeta = {id:string;name:string;mime:string;size:number;duration?:number};
export type Media =
  | {kind:'youtube';videoId:string}
  | {kind:'video'|'images';ownerId:string;items:FileMeta[];index:number;available:boolean;interval:number};
export type Playback = {position:number;playing:boolean;rate:number;updatedAt:number;revision:number};
export type Permissions = {controls:Controls;chat:boolean;locked:boolean;suggestions:boolean;maxParticipants:number;transfer:boolean};
export type Member = {id:string;name:string;online:boolean;status:Status};
export type Chat = {id:string;by:string;name:string;text:string;at:number;kind:'chat'|'system';reactions:Record<string,number>};
export type Suggestion = {id:string;kind:'youtube';videoId:string;by:string;name:string};
export type Room = {id:string;hostId:string;members:Member[];media:Media|null;playback:Playback;permissions:Permissions;messages:Chat[];playlist:string[];suggestions:Suggestion[];typing:string[];expiresAt:number;version:number};
export type SessionRequest = {roomId:string;memberId:string;resumeToken:string};
export type JoinResult = {ok:true;state:Room;memberId:string;resumeToken:string;code?:string}|{ok:false;error:string};
export type Action =
  | {type:'playback';position:number;playing:boolean;rate:number;revision:number}
  | {type:'local';kind:'video'|'images';items:FileMeta[]}
  | {type:'clear'}
  | {type:'image';index:number}
  | {type:'slideshow';playing:boolean;interval:number}
  | {type:'restore';ids:string[]}
  | {type:'youtube:add'|'youtube:select'|'youtube:remove';videoId:string}
  | {type:'youtube:next'}
  | {type:'suggestion:remove';id:string}
  | {type:'chat';text:string}
  | {type:'typing';active:boolean}
  | {type:'reaction';emoji:string;id?:string}
  | {type:'status';status:Status}
  | {type:'permissions';patch:Partial<Permissions>}
  | {type:'kick'|'transfer';memberId:string}
  | {type:'leave'|'end'|'rotate'};
export type Ack = {ok:true;code?:string}|{ok:false;error:string};
export type ReadRequest={id:string;start:number;end:number}; // inclusive
export type Reaction={emoji:string;memberId:string;at:number};
export interface FromServer {
  'room:state':(state:Room)=>void;
  'room:closed':(reason:string)=>void;
  'room:reaction':(reaction:Reaction)=>void;
  'media:read':(request:ReadRequest,reply:(value:ArrayBuffer|null)=>void)=>void;
}
export interface FromClient {
  'room:create':(payload:{name:string},reply:(result:JoinResult)=>void)=>void;
  'room:join':(payload:{roomId:string;name:string;code:string},reply:(result:JoinResult)=>void)=>void;
  'room:resume':(payload:SessionRequest,reply:(result:JoinResult)=>void)=>void;
  'room:action':(action:Action,reply?:(result:Ack)=>void)=>void;
  'clock:ping':(reply:(time:number)=>void)=>void;
}
export const MAX_VIDEO_BYTES=4*1024**3;
export const MAX_IMAGE_BYTES=12*1024**2;
export const MAX_IMAGES=15;
export const MAX_CHUNK_BYTES=256*1024;
export const VIDEO_TYPES=['video/mp4','video/webm','video/quicktime','video/ogg','video/x-matroska'] as const;
export const IMAGE_TYPES=['image/jpeg','image/png','image/webp','image/gif','image/avif'] as const;
export const EMOJI=['❤️','😂','👏','😮','🔥','🙌'] as const;
export const YOUTUBE_ID=/^[A-Za-z0-9_-]{11}$/;
export function parseYouTube(input:string):string|null{
  const text=input.trim();
  if(YOUTUBE_ID.test(text)) return text;
  try{
    const url=new URL(text);
    if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.port) return null;
    const path=url.pathname.split('/').filter(Boolean);
    let entry:string|null|undefined;
    if(url.hostname==='youtu.be'&&path.length===1)entry=path[0];
    else if(['youtube.com','www.youtube.com','m.youtube.com','www.youtube-nocookie.com'].includes(url.hostname)){
      if(url.pathname==='/watch')entry=url.searchParams.get('v');
      else if(path.length===2&&['shorts','embed','live'].includes(path[0]))entry=path[1];
    }
    return entry&&YOUTUBE_ID.test(entry)?entry:null;
  }catch{return null}
}
