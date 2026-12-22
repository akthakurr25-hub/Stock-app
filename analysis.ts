export type Candle = { t: number; o: number; h: number; l: number; c: number; v: number };
const MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];

function date(s: string): number {
  let m = s.match(/^(\d{4})-(\d\d)-(\d\d)/);
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
  m = s.match(/^(\d{1,2})[- ]([A-Za-z]{3})[- ](\d{4})/);
  return m ? Date.UTC(+m[3], MONTHS.indexOf(m[2].toLowerCase()), +m[1]) : NaN;
}
const cells = (line: string) =>
  (line.match(/("[^"]*"|[^,]*)(,|$)/g) ?? []).map(x => x.replace(/,$/, '').replace(/"/g, '').trim());

export function parseCsv(text: string): Candle[] {
  const rows = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  const head = cells(rows[0]).map(h => h.toLowerCase());
  const col = (re: RegExp) => head.findIndex(h => re.test(h) && !h.includes('prev'));
  const i = [col(/date/), col(/^open/), col(/^high/), col(/^low/), col(/^close/), col(/volume|traded quantity|traded qty|shares traded/)];
  if (i.slice(0, 5).some(x => x < 0)) throw new Error('The first line needs Date, Open, High, Low and Close columns.');
  const num = (s?: string) => (s ? Number(s.replace(/,/g, '')) : NaN);
  return rows.slice(1).map(r => {
    const x = cells(r);
    return { t: date(x[i[0]] ?? ''), o: num(x[i[1]]), h: num(x[i[2]]), l: num(x[i[3]]), c: num(x[i[4]]), v: num(x[i[5]]) || 0 };
  }).filter(k => [k.t, k.o, k.h, k.l, k.c].every(Number.isFinite)).sort((a, b) => a.t - b.t);
}

// Exponential average seeded with a simple average. alpha 1/n gives Wilder smoothing.
function smooth(x: number[], n: number, alpha = 2 / (n + 1)): number[] {
  let prev = x.slice(0, n).reduce((a, b) => a + b, 0) / n;
  return [prev, ...x.slice(n).map(v => (prev += alpha * (v - prev)))];
}
const last = (x: number[]) => x[x.length - 1];

export function analyse(all: Candle[]) {
  const k = all.slice(-300); // same window for live reading and past record
  if (k.length < 100) throw new Error(`Only ${k.length} valid candles. At least 100 are needed.`);
  const c = k.map(x => x.c);
  const d = c.slice(1).map((v, j) => v - c[j]);
  const up = last(smooth(d.map(v => Math.max(v, 0)), 14, 1 / 14));
  const dn = last(smooth(d.map(v => Math.max(-v, 0)), 14, 1 / 14));
  const rsi = up + dn === 0 ? 50 : (100 * up) / (up + dn);
  const fast = smooth(c, 12), slow = smooth(c, 26);
  const macd = slow.map((v, j) => fast[j + 14] - v);
  const hist = last(macd) - last(smooth(macd, 9));
  const tr = k.slice(1).map((x, j) => Math.max(x.h - x.l, Math.abs(x.h - c[j]), Math.abs(x.l - c[j])));
  const atr = last(smooth(tr, 14, 1 / 14));
  const ema20 = last(smooth(c, 20)), ema50 = last(smooth(c, 50));

  // A swing is confirmed only after 3 later candles, so it does not repaint.
  const highs: number[] = [], lows: number[] = [];
  for (let j = 3; j < k.length - 3; j++) {
    const w = k.slice(j - 3, j + 4);
    if (k[j].h === Math.max(...w.map(x => x.h))) highs.push(k[j].h);
    if (k[j].l === Math.min(...w.map(x => x.l))) lows.push(k[j].l);
  }
  const [h1, h2] = highs.slice(-2), [l1, l2] = lows.slice(-2);
  const structure = h2 > h1 && l2 > l1 ? 'Uptrend (HH, HL)' : h2 < h1 && l2 < l1 ? 'Downtrend (LH, LL)' : 'Mixed or range';
  const price = last(c);
  const below = [...highs, ...lows].filter(v => v < price), above = [...highs, ...lows].filter(v => v > price);

  const a = k[k.length - 2], b = k[k.length - 1];
  const body = Math.abs(b.c - b.o), range = b.h - b.l;
  const top = b.h - Math.max(b.o, b.c), tail = Math.min(b.o, b.c) - b.l;
  const prior = c[c.length - 2] - c[c.length - 7];
  const patterns: string[] = [];
  if (a.c < a.o && b.c > b.o && b.o <= a.c && b.c >= a.o) patterns.push('Bullish engulfing');
  if (a.c > a.o && b.c < b.o && b.o >= a.c && b.c <= a.o) patterns.push('Bearish engulfing');
  if (range > 0 && body <= 0.1 * range) patterns.push('Doji');
  else if (prior < 0 && tail >= 2 * body && top <= body) patterns.push('Hammer');
  else if (prior > 0 && top >= 2 * body && tail <= body) patterns.push('Shooting star');

  const vols = k.slice(-21, -1).map(x => x.v);
  const avg = vols.reduce((s, v) => s + v, 0) / 20;
  const rvol = avg > 0 ? b.v / avg : null;
  const trend = price > ema20 && ema20 > ema50 && !structure.startsWith('Down') ? 1
    : price < ema20 && ema20 < ema50 && !structure.startsWith('Up') ? -1 : 0;
  const momentum = rsi > 50 && hist > 0 ? 1 : rsi < 50 && hist < 0 ? -1 : 0;
  const candle = patterns.some(p => p === 'Hammer' || p.startsWith('Bullish')) ? 1
    : patterns.some(p => p === 'Shooting star' || p.startsWith('Bearish')) ? -1 : 0;
  const blocks: string[] = [];
  if (trend === 0) blocks.push('Trend signals do not agree');
  if (momentum !== trend) blocks.push('Momentum does not confirm the trend');
  if (trend !== 0 && candle === -trend) blocks.push('Latest candle opposes the trend');
  if (rvol !== null && rvol < 0.7) blocks.push('Low volume');
  if (tr[tr.length - 1] > 2.5 * atr) blocks.push('Unusually large latest candle');
  const outlook = blocks.length ? 0 : trend;
  const word = (x: number) => (x > 0 ? 'Bullish' : x < 0 ? 'Bearish' : 'Neutral');
  const support = below.length ? Math.max(...below) : null;
  const resistance = above.length ? Math.min(...above) : null;

  return {
    date: new Date(b.t).toISOString().slice(0, 10), price, rsi, hist, atr, ema20, ema50, rvol,
    structure, patterns, blocks,
    outlook, support, resistance,
    direction: outlook ? `Likely ${word(outlook).toLowerCase()}` : 'No reliable setup detected',
    invalidation: outlook > 0 ? support : outlook < 0 ? resistance : null,
    groups: [['Trend', word(trend)], ['Momentum', word(momentum)], ['Candle', word(candle)]],
  };
}

// Replays the same rules on earlier data, using only candles known at that time.
export function pastRecord(k: Candle[], days = 5) {
  const bull = { n: 0, right: 0 }, bear = { n: 0, right: 0 };
  let total = 0, rose = 0, fell = 0, next = 0;
  for (let i = 99; i + days < k.length; i++) {
    const move = k[i + days].c - k[i].c;
    total++; if (move > 0) rose++; if (move < 0) fell++;
    if (i < next) continue;
    const o = analyse(k.slice(Math.max(0, i - 299), i + 1)).outlook;
    if (!o) continue;
    const side = o > 0 ? bull : bear;
    side.n++; if (move * o > 0) side.right++;
    next = i + days; // no overlapping cases
  }
  const pct = (x: number, n: number) => (n ? `${Math.round((100 * x) / n)}%` : 'n/a');
  const line = (s: { n: number; right: number }, base: number) =>
    `${s.right} of ${s.n} right (${pct(s.right, s.n)}); any day: ${pct(base, total)}${s.n < 30 ? '. Too few cases to judge' : ''}`;
  return { bull: line(bull, rose), bear: line(bear, fell) };
}
