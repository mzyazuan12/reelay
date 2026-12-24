import { Film, run, fonts, photos } from './common.js'; import { T } from './time.js';
await fonts([['Geist', '/kit/fonts/geist.woff2', { weight: '100 900' }], ['Geist Mono', '/kit/fonts/geist-mono.woff2', { weight: '100 900' }]]); await photos();
const film = new Film({ canvas: document.getElementById('c'), duration: T.end, shots: [], toe: 0 });
const parts = (new URLSearchParams(location.search).get('parts') || 'a,b,d,f,g,h').split(','); film.shots = (await Promise.all(parts.map(p => import(`./${p}.js`)))).flatMap(m => m.default); run(film);
