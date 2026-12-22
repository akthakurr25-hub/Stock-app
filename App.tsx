import { useState } from 'react';
import { ScrollView, Text, TextInput, Pressable, View, StatusBar } from 'react-native';
import { analyse, parseCsv, pastRecord } from './analysis';

const C = { bg: '#07090C', panel: '#121821', line: '#243040', text: '#E6EDF5', dim: '#8291A5', up: '#3FB68B', down: '#E0656B' };
const f = (n: number | null) => (n === null ? 'n/a' : n.toFixed(2));

export default function App() {
  const [csv, setCsv] = useState('');
  const [out, setOut] = useState<(ReturnType<typeof analyse> & { past: ReturnType<typeof pastRecord> }) | null>(null);
  const [error, setError] = useState('');
  const run = () => {
    try { const k = parseCsv(csv); setOut({ ...analyse(k), past: pastRecord(k) }); setError(''); }
    catch (e) { setOut(null); setError((e as Error).message); }
  };
  const Row = ({ k, v }: { k: string; v: string }) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 9, borderBottomWidth: 1, borderColor: C.line }}>
      <Text style={{ color: C.dim }}>{k}</Text>
      <Text style={{ color: C.text, fontVariant: ['tabular-nums'], flexShrink: 1, textAlign: 'right' }}>{v}</Text>
    </View>
  );
  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 20, paddingTop: 56, paddingBottom: 56 }} keyboardShouldPersistTaps="handled">
      <StatusBar barStyle="light-content" />
      <Text style={{ color: C.text, fontSize: 26, fontWeight: '700', marginBottom: 12 }}>Analyse</Text>
      <TextInput value={csv} onChangeText={setCsv} multiline placeholder="Paste daily OHLCV CSV, including the header line" placeholderTextColor={C.dim}
        style={{ backgroundColor: C.panel, color: C.text, height: 140, padding: 12, borderRadius: 6, textAlignVertical: 'top' }} />
      <Pressable onPress={run} style={{ backgroundColor: C.text, padding: 14, borderRadius: 6, marginVertical: 12 }}>
        <Text style={{ color: C.bg, textAlign: 'center', fontWeight: '700' }}>Analyse data</Text>
      </Pressable>
      {!!error && <Text style={{ color: C.down }}>{error}</Text>}
      {out && (
        <View>
          <Text style={{ fontSize: 20, fontWeight: '700', marginBottom: 8, color: out.outlook > 0 ? C.up : out.outlook < 0 ? C.down : C.text }}>{out.direction}</Text>
          {out.blocks.map(b => <Text key={b} style={{ color: C.dim }}>{b}</Text>)}
          {out.groups.map(([k, v]) => <Row key={k} k={k} v={v} />)}
          <Row k="Outlook fails on a close beyond" v={f(out.invalidation)} />
          <Row k="Past bullish calls, 5 days later" v={out.past.bull} />
          <Row k="Past bearish calls, 5 days later" v={out.past.bear} />
          <Row k="Data" v={`Historical, last candle ${out.date}`} />
          <Row k="Probabilities" v="Unavailable: no validated model" />
          <Row k="Close" v={f(out.price)} />
          <Row k="Structure" v={out.structure} />
          <Row k="Latest candle pattern" v={out.patterns.join(', ') || 'None of the 4 checked'} />
          <Row k="EMA 20 / 50" v={`${f(out.ema20)} / ${f(out.ema50)}`} />
          <Row k="RSI 14" v={f(out.rsi)} />
          <Row k="MACD histogram" v={f(out.hist)} />
          <Row k="ATR 14" v={f(out.atr)} />
          <Row k="Volume vs 20-day average" v={out.rvol === null ? 'n/a' : `${out.rvol.toFixed(2)}×`} />
          <Row k="Support" v={f(out.support)} />
          <Row k="Resistance" v={f(out.resistance)} />
        </View>
      )}
    </ScrollView>
  );
}
