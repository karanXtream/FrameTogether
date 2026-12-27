import type { Express, Request, Response } from 'express';
import {once} from 'node:events';
import {MAX_CHUNK_BYTES} from '../shared/protocol.ts';
import type {createRooms} from './rooms.ts';
import {cookie,validOpaque,WindowLimits} from './security.ts';
import type {Secrets} from './security.ts';

export function parseRange(value:string|undefined,size:number):{start:number;end:number}|null {
  if(value===undefined)return {start:0,end:size-1};
  if(value.length>80)return null;
  const m=/^bytes=(\d*)-(\d*)$/i.exec(value.trim());
  if(!m||(!m[1]&&!m[2]))return null;
  if(!m[1]){
    const suffix=Number(m[2]);
    return Number.isSafeInteger(suffix)&&suffix>0?{start:Math.max(0,size-suffix),end:size-1}:null
  }
  const start=Number(m[1]),end=m[2]?Number(m[2]):size-1;
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=size||end<start)return null;
  return {start,end:Math.min(end,size-1)}
}
function exactBytes(payload:unknown,bytes:number):Buffer|null{
  if(Buffer.isBuffer(payload))return payload.length===bytes?payload:null;
  if(payload instanceof ArrayBuffer&&payload.byteLength===bytes)return Buffer.from(payload);
  if(ArrayBuffer.isView(payload)&&payload.byteLength===bytes)return Buffer.from(payload.buffer,payload.byteOffset,payload.byteLength);
  return null
}

export function mountMedia(app:Express,runtime:ReturnType<typeof createRooms>,secrets:Secrets){
  const readers=new Map<string,number>();
  const limits=new WindowLimits();
  const count=(key:string)=>readers.get(key)||0;
  const open=(key:string)=>readers.set(key,count(key)+1);
  const done=(key:string)=>{const total=count(key);if(total<=1)readers.delete(key);else readers.set(key,total-1)};
  app.get('/api/media/:roomId/:fileId',async(req:Request,res:Response)=>{
    res.set({'Cache-Control':'private, no-store','Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes','X-Accel-Buffering':'no'});
    if(req.headers['sec-fetch-site']==='cross-site')return void res.status(404).end();
    const {roomId,fileId}=req.params;
    const browser=secrets.verify(cookie(req));
    if(!validOpaque(roomId)||typeof fileId!=='string'||!/^[A-Za-z0-9_-]{8,96}$/.test(fileId)||!browser)
       return void res.status(404).end();
    if(!limits.take('media:'+browser,170,60_000))return void res.status(429).end();
    const first=runtime.media(roomId,fileId,browser);
    if(!first)return void res.status(404).end();
    if(!first.socket){res.set('Retry-After','2');return void res.status(503).end()}
    const {file,ownerId}=first;
    const header=req.headers['if-range']===undefined?req.headers.range:undefined; // no representation validators are published
    const requested=parseRange(header,file.size);
    if(!requested){res.set('Content-Range','bytes */'+file.size);return void res.status(416).end()}
    const {start,end}=requested;
    const length=end-start+1;
    const streamHeaders=()=>{
      res.set('Content-Type',file.mime);
      res.set('Content-Length',String(length));
      if(header!==undefined)res.set('Content-Range',`bytes ${start}-${end}/${file.size}`);
      res.status(header!==undefined?206:200)
    };
    if(req.method==='HEAD'){streamHeaders();return void res.end()}
    const sourceKey=roomId+':source:'+ownerId;
    const readerKey=roomId+':viewer:'+browser;
    if(count(sourceKey)>=14||count(readerKey)>=6){res.set('Retry-After','1');return void res.status(429).end()}
    open(sourceKey);open(readerKey);
    const aborter=new AbortController();
    const abort=()=>aborter.abort();
    res.on('close',abort);
    try{
      const requestChunk=(pos:number)=>{
        const current=runtime.media(roomId,fileId,browser);
        if(!current?.socket||current.ownerId!==ownerId||current.media!==first.media)throw new Error('Media changed.');
        const chunkEnd=Math.min(end,pos+MAX_CHUNK_BYTES-1);
        const data=current.socket.timeout(8500).emitWithAck('media:read',{id:file.id,start:pos,end:chunkEnd}).then((value:unknown)=>({value}),(error:unknown)=>({error}));
        return {current,chunkEnd,data};
      }
      let pos=start;
      let chunk=requestChunk(pos);
      let next=chunk.chunkEnd<end?requestChunk(chunk.chunkEnd+1):undefined;
      while(pos<=end&&!aborter.signal.aborted){
        const {current,chunkEnd}=chunk;
        const result=await chunk.data;
        if(aborter.signal.aborted)break;
        if('error' in result)throw result.error;
        if(runtime.media(roomId,fileId,browser)?.socket!==current.socket||runtime.media(roomId,fileId,browser)?.media!==first.media)throw new Error('Media permission changed.');
        const binary=exactBytes(result.value,chunkEnd-pos+1);
        if(!binary)throw new Error('Media chunk rejected.');
        if(!res.headersSent)streamHeaders();
        if(!res.write(binary))await once(res,'drain',{signal:aborter.signal});
        pos=chunkEnd+1;
        if(next){chunk=next;next=chunk.chunkEnd<end?requestChunk(chunk.chunkEnd+1):undefined;}
      }

      if(!aborter.signal.aborted)res.end()
    }catch{
      if(!aborter.signal.aborted){
        if(!res.headersSent){res.set('Retry-After','2');res.status(503).end()}
        else res.destroy()
      }
    }finally{
      res.off('close',abort);
      done(readerKey);done(sourceKey)
    }
  });
  const cleanup=setInterval(()=>limits.sweep(),60_000);cleanup.unref();
  return ()=>{clearInterval(cleanup);limits.clear()}
}
