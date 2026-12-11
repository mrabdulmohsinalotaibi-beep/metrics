import esbuild from 'esbuild';
import {cp,mkdir,rm} from 'node:fs/promises';
await rm('dist',{recursive:true,force:true});
await mkdir('dist');
await cp('public','dist',{recursive:true});
for(const w of [400,500,600,700])await cp('node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-'+w+'-normal.woff2','dist/plex-ar-'+w+'.woff2');
await cp('node_modules/@fontsource-variable/ibm-plex-sans/files/ibm-plex-sans-latin-wght-normal.woff2','dist/plex-latin.woff2');
await esbuild.build({entryPoints:['src/app.mjs'],bundle:true,format:'esm',minify:true,outfile:'dist/app.js',target:['es2022','safari16.4','chrome105'],legalComments:'linked'});
