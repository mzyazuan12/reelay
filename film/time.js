// every moment of the film, in seconds, in one place: the picture and the soundtrack both read it.
// g(n) = n beats after the music's drop, so anything written with g() lands on the beat.
export const BPM = 97.5, B = 60 / BPM, DROP = 7.24, g = n => DROP + n * B;
export const T = {
  share: .62, pick: 1.16, send1: 1.58, drop: 1.68, land: 2.42, r1: 2.72, r2: 3.36, r3: 4.02, r4: 4.72, wide: 5.35, click: 6.14, dive: 6.62,
  lit: 6.9, bar: DROP, title: 7.5, spin: g(2.1), choose: g(3.5), claim: g(4), under: g(5),
  term: g(7), type: g(7) + .14, typed: g(9) + .1, enter: g(10), rows: g(10.5),
  login: g(13), user: g(13.7), pass: g(14.8), press: g(16), code: g(17), code1: g(18), codeStep: B / 2, codeEnd: g(20.5), fly: g(20.7), send: g(21.5), conn: g(22.4),
  prof: g(23.4), name: g(25.6), lift: g(24.6), spinAv: g(26), face: g(27), sys: g(28.2), chat: g(30), reel: g(32), onit: g(32.75), open: g(34), field: g(34.5), gold: g(38.5), plunge: g(39.6),
  search: g(39.6), scan: g(40.5), match: g(42), doc: g(43), c1: g(43.5), c2: g(44.5), ok2: g(45.4), move: g(45.75), inst: g(47), done: g(48.6),
  ask: g(48.6), typeNo: g(51.6), no: g(53), out: g(54.3), dive2: g(54.95), lock: g(56), url: g(56.8), end: 44.6,
};
