import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const port=process.env.API_PORT||'3000';
const children=[
  spawn(process.execPath,['--experimental-strip-types','server/index.ts'],{cwd:root,stdio:'inherit',
    env:{...process.env,NODE_ENV:'development',HOST:'127.0.0.1',PORT:port}}),
  spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','0.0.0.0',...process.argv.slice(2)],{cwd:root,stdio:'inherit',
    env:{...process.env,API_PORT:port}})
];
let exiting=false;
function stop(code) {
  if(exiting)return;
  exiting=true;
  for(const child of children)if(child.exitCode===null&&!child.killed)child.kill('SIGTERM');
  process.exitCode=code;
}
for(const child of children){
  child.on('exit',code=>stop(code??0));
  child.on('error',error=>{console.error(error.message);stop(1)});
}
process.on('SIGINT',()=>stop(0));
process.on('SIGTERM',()=>stop(0));
