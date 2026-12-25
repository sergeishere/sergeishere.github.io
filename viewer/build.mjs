import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
const out = '../printlook/viewer.js';
await build({ entryPoints: ['src/main.jsx'], outfile: out, bundle: true, minify: true, format: 'esm', target: ['safari16.4', 'chrome111', 'firefox113'], jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, legalComments: 'none' });
writeFileSync('../printlook/licenses.txt', ['three', 'react', 'react-dom', 'scheduler', 'glisse'].map(n => `${n}\n\n${readFileSync(`node_modules/${n}/LICENSE`, 'utf8').trim()}\n`).join(`\n${'-'.repeat(72)}\n\n`));
console.log('viewer.js', Math.round(readFileSync(out).length / 1024), 'КБ');
