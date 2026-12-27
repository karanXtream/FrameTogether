import {createHmac,randomBytes,randomInt,timingSafeEqual} from 'node:crypto';
import type {IncomingMessage} from 'node:http';

export const opaque=(bytes=18)=>randomBytes(bytes).toString('base64url');
export const newCode=()=>randomInt(1_000_000).toString().padStart(6,'0');
export const validOpaque=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{16,96}$/.test(v);
export const cleanName=(v:unknown)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,32):'';
export const isPlain=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
export const problem=(message:string)=>({ok:false as const,error:message});
export const isBool=(v:unknown):v is boolean=>typeof v==='boolean';

export class Secrets {
  private readonly key=randomBytes(32);
  private digest(value:string){return createHmac('sha256',this.key).update(value).digest('base64url')}
  equal(a:string,b:string){const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)}
  code(roomId:string,value:string){return this.digest('code\0'+roomId+'\0'+value)}
  resume(roomId:string,value:string){return this.digest('resume\0'+roomId+'\0'+value)}
  browser(token:string){return token+'.'+this.digest('browser\0'+token)}
  verify(raw?:string){
    const [t,s,...extra]=raw?.split('.')||[];
    return !extra.length&&validOpaque(t)&&validOpaque(s)&&this.equal(raw||'',this.browser(t))?t:null;
  }
}

export const COOKIE='ft_session';
export function cookie(req:IncomingMessage){
  return (req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)
}
export function allowedOrigin(req:IncomingMessage,configured?:string){
  const o=req.headers.origin;
  if(req.headers['sec-fetch-site']==='cross-site')return false;
  if(!o)return true; // same-origin GETs and non-browser clients still require a valid signed cookie
  try{
    const parsed=new URL(o);
    if(configured)return parsed.origin===configured&&o===parsed.origin;
    const host=req.headers.host;
    if(parsed.host===host&&parsed.origin===o)return ['http:','https:'].includes(parsed.protocol);
    const loopback=['localhost','127.0.0.1','[::1]'];
    const destination=host?new URL('http://'+host):null;
    return !!destination&&loopback.includes(destination.hostname)&&loopback.includes(parsed.hostname)&&parsed.protocol==='http:'&&parsed.origin===o;
  }catch{return false}
}
export class WindowLimits {
  private map=new Map<string,{until:number;count:number}>();
  take(key:string,max:number,windowMs:number){
    const now=Date.now();
    const existing=this.map.get(key);
    if(!existing||existing.until<=now){
      if(this.map.size>=16_000){this.sweep(now);if(this.map.size>=16_000)return false}
      this.map.set(key,{until:now+windowMs,count:1});return true
    }
    if(existing.count>=max)return false;
    existing.count++;
    return true
  }
  forgetMatching(predicate:(key:string)=>boolean){for(const key of this.map.keys())if(predicate(key))this.map.delete(key)}
  sweep(now=Date.now()){for(const [key,v] of this.map)if(v.until<=now)this.map.delete(key)}
  clear(){this.map.clear()}
}
