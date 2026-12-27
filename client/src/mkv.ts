/// <reference types="vite/client" />
import {FFmpeg,FFFSType} from '@ffmpeg/ffmpeg';
import coreURL from '@ffmpeg/core?url';
import wasmURL from '@ffmpeg/core/wasm?url';

export async function prepareMkv(file:File,report:(message:string)=>void,signal:AbortSignal){
  const ff=new FFmpeg();
  const stop=()=>ff.terminate();
  signal.throwIfAborted();
  signal.addEventListener('abort',stop);
  try{
    report('Loading video converter…');
    await ff.load({coreURL,wasmURL});
    await ff.createDir('/input');
    // Mount the original read-only so large inputs are never copied into WASM memory.
    await ff.mount(FFFSType.WORKERFS,{blobs:[{name:'video.mkv',data:file}]},'/input');
    const input=['-i','/input/video.mkv'];
    let h264=false;
    ff.on('log',({message})=>{
      if(/Video: h264 .*yuv420p[,( ]/.test(message))h264=true;
    });
    await ff.exec(input);
    const label=h264?'Preparing MP4':'Converting to MP4';
    report(label+'…');
    ff.on('progress',({progress})=>{
      if(progress>0&&progress<=1)report(label+' '+Math.floor(progress*100)+'%');
    });
    const codec=h264?['-c:v','copy']:['-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2'];
    const result=await ff.exec([...input,'-map','0:V:0','-map','0:a:0?',...codec,
      '-c:a','aac','-ac','2','-b:a','160k','output.mp4']);
    if(result!==0)throw new Error('MKV conversion failed');
    const data=await ff.readFile('output.mp4');
    if(typeof data==='string'||!data.length)throw new Error('Empty MP4');
    return new File([data as Uint8Array<ArrayBuffer>],file.name.replace(/\.mkv$/i,'')+'.mp4',{type:'video/mp4'});
  }finally{
    signal.removeEventListener('abort',stop);
    stop();
  }
}
