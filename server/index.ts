import express from 'express';
import {createServer} from 'node:http';
import {dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {existsSync} from 'node:fs';
import {Server} from 'socket.io';
import {createRooms} from './rooms.ts';
import type {WatchIO} from './rooms.ts';
import {mountMedia} from './media.ts';
import {allowedOrigin,COOKIE,cookie,opaque,Secrets,WindowLimits} from './security.ts';

type WatchOptions={origin?:string;secureCookies?:boolean;idleMs?:number;reconnectMs?:number;dist?:string};
const defaultDist=resolve(dirname(fileURLToPath(import.meta.url)),'../dist/client');
export function createWatchServer(options:WatchOptions={}){
  const origin=options.origin?new URL(options.origin).origin:undefined;
  const secureCookies=options.secureCookies??(origin?.startsWith('https:')===true);
  const idleMs=options.idleMs??45*60_000;
  const reconnectMs=options.reconnectMs??45_000;
  const dist=options.dist??defaultDist;
  const app=express();const secrets=new Secrets();const limits=new WindowLimits();
  app.disable('x-powered-by');app.disable('etag');
  const server=createServer(app);
  const browsersOnline=new Map<string,number>();
  const socketLimit=1200;
  const io:WatchIO=new Server(server,{
    serveClient:false,
    transports:['websocket','polling'],
    maxHttpBufferSize:300*1024,
    perMessageDeflate:false,
    httpCompression:false,
    connectTimeout:10_000,
    pingInterval:23_000,
    pingTimeout:16_000,
    allowRequest:(req,reply)=>reply(null,io.engine.clientsCount<socketLimit&&allowedOrigin(req,origin)&&!!secrets.verify(cookie(req)))
  });
  io.use((socket,next)=>{
    if(!allowedOrigin(socket.request,origin))return next(new Error('Origin denied.'));
    const browser=secrets.verify(cookie(socket.request));
    if(!browser)return next(new Error('Open a browser session first.'));
    if((browsersOnline.get(browser)||0)>=12)return next(new Error('Too many open tabs.'));
    if(!limits.take('socket:'+browser,50,60_000)||!limits.take('socket-network:'+socket.handshake.address,400,60_000))
      return next(new Error('Too many connections.'));
    socket.data.browser=browser;next()
  });
  io.on('connection',socket=>{
    const browser=socket.data.browser;
    browsersOnline.set(browser,(browsersOnline.get(browser)||0)+1);
    socket.once('disconnect',()=>{
      const n=browsersOnline.get(browser)||0;
      if(n<=1)browsersOnline.delete(browser);else browsersOnline.set(browser,n-1)
    })
  });
  const runtime=createRooms(io,secrets,{idleMs,reconnectMs});
  app.use((_req,res,next)=>{
    res.set({
      'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin',
      'X-Frame-Options':'DENY','Permissions-Policy':'camera=(), microphone=(), geolocation=()',
      'Content-Security-Policy':[
        "default-src 'self'","base-uri 'none'","object-src 'none'","frame-ancestors 'none'","form-action 'self'",
        "script-src 'self' 'wasm-unsafe-eval' https://www.youtube.com https://s.ytimg.com","style-src 'self' 'unsafe-inline'",
        "img-src 'self' blob: data:","media-src 'self' blob:",
        "frame-src https://www.youtube.com https://www.youtube-nocookie.com",
        "connect-src 'self'"+(origin?' '+origin.replace(/^http/,'ws'):'')
      ].join('; ')
    });
    if(secureCookies)res.set('Strict-Transport-Security','max-age=31536000');
    next()
  });
  app.post('/api/session',(req,res)=>{
    res.set('Cache-Control','no-store');
    if(!allowedOrigin(req,origin))return void res.status(403).json({error:'Origin denied.'});
    if(req.headers['content-length']||req.headers['transfer-encoding']){
      if(req.headers['content-length']!=='0')return void res.status(400).json({error:'An empty request is required.'})
    }
    const existing=secrets.verify(cookie(req));
    if(existing)return void res.status(204).end();
    if(!limits.take('session:'+req.socket.remoteAddress,300,60_000))return void res.status(429).json({error:'Too many sessions.'});
    res.cookie(COOKIE,secrets.browser(opaque(24)),{httpOnly:true,sameSite:'strict',secure:secureCookies,path:'/'});
    res.status(204).end()
  });
  app.get(['/api/health','/healthz'],(_req,res)=>{res.set('Cache-Control','no-store').json({ok:true})});
  const stopMedia=mountMedia(app,runtime,secrets);
  app.use('/api',(_req,res)=>{res.status(404).json({error:'Not found.'})});
  if(existsSync(resolve(dist,'index.html'))){
    app.use(express.static(dist,{index:false,fallthrough:true}));
    app.get(['/','/room/:roomId'],(_req,res)=>{
      res.set('Cache-Control','no-cache');
      res.sendFile(resolve(dist,'index.html'))
    })
  }else{
    app.get(['/','/room/:roomId'],(_req,res)=>{res.status(503).type('text').send('The frontend is not built. Run npm run build or use the Vite development server.')})
  }
  app.use((_req,res)=>{res.status(404).type('text').send('Not found.')});
  const cleanup=setInterval(()=>limits.sweep(),60_000);cleanup.unref();
  function close():Promise<void>{
    clearInterval(cleanup);stopMedia();runtime.stop();limits.clear();browsersOnline.clear();
    return new Promise(resolve=>{void io.close(()=>resolve())})
  }
  return {app,io,server,close}
}
function durationEnv(key:string,fallback:number){
  const n=Number(process.env[key]);return Number.isSafeInteger(n)&&n>=100&&n<=21600000?n:fallback
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const port=Number(process.env.PORT??3000);
  const host=process.env.HOST||'0.0.0.0';
  const o=process.env.PUBLIC_ORIGIN;
  if(process.env.NODE_ENV==='production'&&(!o||!o.startsWith('https://'))){
    console.error('PUBLIC_ORIGIN must be an https:// origin in production.');
    process.exit(1)
  }
  const watch=createWatchServer({origin:o,secureCookies:process.env.NODE_ENV==='production'||o?.startsWith('https://')===true,
    idleMs:durationEnv('ROOM_IDLE_MS',45*60_000),reconnectMs:durationEnv('RECONNECT_MS',45_000)});
  watch.server.listen(port,host,()=>console.log(`FrameTogether listening on ${host}:${port}`));
  const shutdown=()=>{void watch.close().then(()=>process.exit(0))};
  process.once('SIGINT',shutdown);process.once('SIGTERM',shutdown)
}
