import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
const backend='http://127.0.0.1:'+(process.env.API_PORT||'3000');
export default defineConfig({
  root:'client',
  plugins:[react()],
  optimizeDeps:{exclude:['@ffmpeg/ffmpeg','@ffmpeg/core']},
  build:{outDir:'../dist/client',emptyOutDir:true},
  server:{proxy:{'/api':{target:backend},'/socket.io':{target:backend,ws:true}}}
});
