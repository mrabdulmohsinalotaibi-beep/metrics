import esbuild from 'esbuild';
import {cp,mkdir,rm} from 'node:fs/promises';
await rm('dist',{recursive:true,force:true});
await mkdir('dist');
await cp('public','dist',{recursive:true});
for(const n of ['arabic','latin'])await cp('node_modules/@fontsource-variable/vazirmatn/files/vazirmatn-'+n+'-wght-normal.woff2','dist/'+n+'.woff2');
await esbuild.build({entryPoints:['src/app.mjs'],bundle:true,format:'esm',minify:true,outfile:'dist/app.js',target:['es2022','safari16.4','chrome105'],legalComments:'linked'});
