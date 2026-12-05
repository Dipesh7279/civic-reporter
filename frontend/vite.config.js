import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import process from 'node:process';

export default defineConfig(({command,mode})=>{
  const env=loadEnv(mode,process.cwd(),'VITE_');
  if(command==='build'){
    const api=new URL(process.env.VITE_API_URL || env.VITE_API_URL || '');
    const local=['localhost','127.0.0.1'].includes(api.hostname) && !process.env.VERCEL;
    if((api.protocol!=='https:' && !local) || !/^\/api\/?$/.test(api.pathname) || api.search || api.hash || api.username || api.password)
      throw Error('Set VITE_API_URL to the HTTPS API base ending in /api');
  }
  return {plugins:[react(),tailwindcss(),{
    name:'release-metadata',
    generateBundle(){this.emitFile({type:'asset',fileName:'release.json',source:JSON.stringify({commit:process.env.VERCEL_GIT_COMMIT_SHA || null})});}
  }]};
});
