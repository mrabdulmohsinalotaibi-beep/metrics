import {readdir,readFile,writeFile} from 'node:fs/promises';
const types={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',webp:'image/webp',woff2:'font/woff2',png:'image/png',webmanifest:'application/manifest+json; charset=utf-8'};
const result={};
for(const name of (await readdir('dist')).sort()){
 const type=types[name.split('.').at(-1)];if(!type)continue;
 result['/'+name]={type,data:(await readFile('dist/'+name)).toString('base64')};
}
await writeFile('embedded.mjs','export default '+JSON.stringify(result)+';\n');
