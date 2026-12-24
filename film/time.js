// every moment of the film, in seconds, in one place: the picture and the soundtrack both read it.
// g(n) = n beats after the music's drop, so anything written with g() lands on the beat.
export const BPM = 97.5, B = 60 / BPM, DROP = 7.24, g = n => DROP + n * B;
export const T = {
  share: 0.22, pick: 1.42, drop: 1.55, land: 2.42, claude: 2.55, listen: 3.15, find: 3.7, check: 4.25, install: 4.75, arrow: 5.72, click: 6.14, dive: 6.62,
  lit: 6.9, bar: DROP, title: 7.5, spin: g(2.1), choose: g(3.5), claim: g(4), under: g(5),
  term: g(7), type: g(7) + .14, typed: g(9) + .1, enter: g(10), rows: g(10.5), deep: g(13),
  login: g(13), press: g(16), code: g(17), code1: g(18), codeStep: B / 2, codeEnd: g(20.5), send: g(21), conn: g(22), chat: g(23),
  reel: g(24), onit: g(24.75), open: g(26), field: g(26.5), gold: g(30.5), plunge: g(31.6),
  search: g(31.6), scan: g(32.5), match: g(34), doc: g(35), c1: g(35.5), c2: g(36.5), ok2: g(37.4), move: g(37.75), inst: g(39), done: g(40.6),
  ask: g(40.6), typeNo: g(43.6), no: g(45), out: g(46.3), dive2: g(46.95), lock: g(48), url: g(48.8), end: 39.7,
};
