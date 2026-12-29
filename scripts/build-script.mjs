import {build} from 'esbuild';import {readFileSync} from 'node:fs';import {gzipSync} from 'node:zlib';
await build({entryPoints:['tracker/k.js'],outfile:'public/k.js',minify:true,target:'es2017',legalComments:'none'});
const b=readFileSync('public/k.js'),z=gzipSync(b,{level:9}).length;console.log(`k.js ${b.length} bytes, ${z} when compressed`);if(z>2900)throw Error('The tracking script must stay under 2,900 bytes compressed');
