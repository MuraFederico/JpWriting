import { useMemo, useRef, useState, type ReactNode } from 'react';
import { GestureResponderEvent, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Polygon, Polyline, Text as SvgText } from 'react-native-svg';
import { KANA_DATA } from './kana';
import { deal, draw } from './deck';
import { detectType, judge, taperedOutline, type Pt, type StrokeType, type TPt } from './strokes';
import { pct, ROWS, type Attempt, type KanjiMode, type ScriptChoice, type Settings } from './profile';
import { ReadingQuiz } from './ReadingQuiz';
import { useColors, type Colors } from './theme';

export const KANA = KANA_DATA;
const S = 109; // SVG units of the writing box; stroke widths below are tuned to this
const TYPES: [StrokeType, string][] = [['tome', '止め'], ['hane', '跳ね'], ['harai', '払い']];
const SHOW = ['off', 'shape', 'order'] as const;
const PRECISION_ZERO = 0.25; // mean deviation (box widths) that scores 0% precision
const toPoints = (pts: Pt[]) => pts.map((p) => `${p.x * S},${p.y * S}`).join(' ');
const SCRIPTS: [ScriptChoice, string][] = [['hiragana', 'あ'], ['katakana', 'ア'], ['both', 'あ ア']];
const ALL = KANA.map((_, i) => i);
const poolOf = ({ rows, script }: Pick<Settings, 'rows' | 'script'>) =>
  ALL.filter((i) => (script === 'both' ? KANA[i].script !== 'kanji' : KANA[i].script === script) && (!rows.length || rows.includes(KANA[i].row)));
// Row chip label in the chosen script(s): か, カ or か カ.
const rowLabel = (r: string, script: ScriptChoice) =>
  (['hiragana', 'katakana'] as const)
    .filter((s) => script === 'both' || s === script)
    .map((s) => KANA.find((k) => k.row === r && k.script === s)!.kana)
    .join(' ');

function ShuffleIcon({ color }: { color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Polyline points="16 3 21 3 21 8" />
      <Line x1={4} y1={20} x2={21} y2={3} />
      <Polyline points="21 16 21 21 16 21" />
      <Line x1={15} y1={15} x2={21} y2={21} />
      <Line x1={4} y1={4} x2={9} y2={9} />
    </Svg>
  );
}

// Reference stroke in SVG units; harai is drawn tapering to a point.
function RefStroke({ s, color, opacity, width }: { s: (typeof KANA)[number]['strokes'][number]; color: string; opacity: number; width: number }) {
  if (s.type !== 'harai')
    return <Polyline points={toPoints(s.pts)} stroke={color} strokeOpacity={opacity} strokeWidth={width} fill="none" strokeLinecap="round" strokeLinejoin="round" />;
  return <Polygon points={toPoints(taperedOutline(s.pts, width / S))} fill={color} fillOpacity={opacity} />;
}

type PracticeProps = {
  settings: Settings;
  onAttempt: (kana: string, a: Attempt) => void;
  onSettings: (patch: Partial<Settings>) => void;
};

// Hiragana / katakana: script and gojūon-row pickers around the writer.
export function KanaPractice(props: PracticeProps) {
  const { settings, onSettings } = props;
  const c = useColors();
  const styles = useMemo(() => makeStyles(c), [c]);
  const [rowsOpen, setRowsOpen] = useState(false);
  const pool = useMemo(() => poolOf(settings), [settings.rows, settings.script]);
  const toggleRow = (r: string | null) => onSettings({ rows: r === null ? [] : ROWS.filter((x) => (x === r) !== settings.rows.includes(x)) });
  const toggleScript = () => onSettings({ script: SCRIPTS[(SCRIPTS.findIndex(([s]) => s === settings.script) + 1) % SCRIPTS.length][0] });
  return (
    <Practice
      {...props}
      pool={pool}
      controls={
        <>
          <Pressable onPress={toggleScript} style={styles.pill} accessibilityLabel={`Script: ${settings.script}`}>
            <Text style={styles.sub}>{SCRIPTS.find(([s]) => s === settings.script)![1]}</Text>
          </Pressable>
          <Pressable onPress={() => setRowsOpen(!rowsOpen)} style={styles.pill} accessibilityState={{ expanded: rowsOpen }}>
            <Text style={styles.sub}>
              {settings.rows.length ? `Rows: ${settings.rows.join(' ')}` : 'All kana'} {rowsOpen ? '▴' : '▾'}
            </Text>
          </Pressable>
        </>
      }
      extra={
        rowsOpen && (
          <View style={styles.chips}>
            <Pressable onPress={() => toggleRow(null)} style={[styles.chip, !settings.rows.length && styles.selected]}>
              <Text style={[styles.chipText, !settings.rows.length && styles.selectedText]}>All</Text>
            </Pressable>
            {ROWS.map((r) => {
              const on = settings.rows.includes(r);
              return (
                <Pressable key={r} onPress={() => toggleRow(r)} style={[styles.chip, on && styles.selected]} accessibilityState={{ selected: on }}>
                  <Text style={[styles.chipText, on && styles.selectedText]}>
                    {rowLabel(r, settings.script)} {KANA.find((k) => k.kana === r)!.romaji}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )
      }
    />
  );
}

// The writing box for any pool of KANA indices (must not be empty); `controls` go in the top row next to shuffle.
// Kanji `mode`: write only, the reading quiz only, or both (writing first, so the kanji isn't shown before it's written).
export function Practice({
  pool,
  settings,
  onAttempt,
  onSettings,
  controls,
  extra,
  mode = 'write',
}: PracticeProps & { pool: number[]; controls?: ReactNode; extra?: ReactNode; mode?: KanjiMode }) {
  const c = useColors();
  const styles = useMemo(() => makeStyles(c), [c]);
  // The box takes whatever space is left between the header and the buttons (minus its 2px border).
  const [area, setArea] = useState({ width: 0, height: 0 });
  const size = Math.max(0, Math.min(area.width, area.height, 400) - 4);
  const [deck, setDeck] = useState(() => deal(pool, settings.shuffle));
  const [index, setIndex] = useState(() => deck[0]);
  const [done, setDone] = useState<Pt[][]>([]);
  const [dists, setDists] = useState<number[]>([]);
  const [mistakes, setMistakes] = useState(0);
  const [selected, setSelected] = useState<StrokeType | null>(null);
  const [message, setMessage] = useState('');
  const [hint, setHint] = useState(false);
  const [show, setShow] = useState<(typeof SHOW)[number]>('off');
  const [reading, setReading] = useState(false); // 'both': writing done, now the readings
  const [round, setRound] = useState(0); // fresh reading quiz even when the next kanji is the same one
  const [, redraw] = useState(0);
  const live = useRef<TPt[]>([]);
  const origin = useRef({ x: 0, y: 0 });
  const sizeRef = useRef(size);
  sizeRef.current = size;

  // A new pool (or toggling shuffle) deals a new deck, during render so a stale kana never shows.
  // The kana on screen stays if it's still in the pool; toggling shuffle always starts the new deck.
  const poolKey = pool.join(',');
  const [dealt, setDealt] = useState({ poolKey, shuffle: settings.shuffle });
  if (dealt.poolKey !== poolKey || dealt.shuffle !== settings.shuffle) {
    setDealt({ poolKey, shuffle: settings.shuffle });
    if (pool.includes(index) && dealt.shuffle === settings.shuffle) {
      setDeck(settings.shuffle ? [index, ...deal(pool.filter((i) => i !== index), true)] : pool);
    } else {
      const d = deal(pool, settings.shuffle, index);
      setDeck(d);
      goTo(d[0]);
    }
  }

  const kana = KANA[index];
  const total = kana.strokes.length;
  const complete = done.length === total;

  const finish = useRef<(pts: TPt[], releasedAt: number) => void>(() => {});
  finish.current = (pts, releasedAt) => {
    if (complete || !pts.length) return;
    const expected = kana.strokes[done.length].type;
    const type = settings.detection === 'auto' ? detectType(pts, releasedAt) : selected;
    setSelected(null);
    if (!type) return setMessage('Pick a stroke type first');
    const { dist, error } = judge(pts, kana.strokes.map((s) => s.pts), done.length, settings.tolerance);
    const err = error ?? (type !== expected ? `Should end with ${expected}, not ${type}` : undefined);
    if (err) {
      setMistakes((m) => m + 1);
      return setMessage(`✗ ${err}`);
    }
    const nextDone = [...done, pts];
    const nextDists = [...dists, dist];
    setDone(nextDone);
    setDists(nextDists);
    setHint(false);
    if (nextDone.length < total) return setMessage(`✓ ${type}`);
    const precision = nextDists.reduce((s, d) => s + Math.max(0, 1 - d / PRECISION_ZERO), 0) / total;
    const attempt = { t: Date.now(), correctness: total / (total + mistakes), precision };
    onAttempt(kana.kana, attempt);
    setMessage(`Done! Correctness ${pct(attempt.correctness)} · precision ${pct(precision)}`);
  };

  // Event timestamps, not Date.now(): touch events queue up while the JS thread redraws and arrive in
  // bursts, which would make the flick speed used for automatic detection meaningless.
  const point = (e: GestureResponderEvent): TPt => ({
    x: (e.nativeEvent.pageX - origin.current.x) / sizeRef.current,
    y: (e.nativeEvent.pageY - origin.current.y) / sizeRef.current,
    t: e.nativeEvent.timestamp,
  });
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => {
        const n = e.nativeEvent;
        origin.current = { x: n.pageX - n.locationX, y: n.pageY - n.locationY };
        live.current = [point(e)];
        redraw((c) => c + 1);
      },
      onPanResponderMove: (e) => {
        live.current.push(point(e));
        redraw((c) => c + 1);
      },
      onPanResponderRelease: (e) => {
        const pts = live.current;
        live.current = [];
        finish.current(pts, e.nativeEvent.timestamp);
        redraw((c) => c + 1);
      },
      onPanResponderTerminate: () => {
        live.current = [];
        redraw((c) => c + 1);
      },
    }),
  ).current;

  function goTo(i: number) {
    setIndex(i);
    setDone([]);
    setDists([]);
    setMistakes(0);
    setSelected(null);
    setMessage('');
    setHint(false);
    setReading(false);
    setRound((r) => r + 1);
  }
  const next = () => {
    const d = draw(deck, index, pool, settings.shuffle);
    setDeck(d.deck);
    goTo(d.next);
  };
  const toggleShuffle = () => onSettings({ shuffle: !settings.shuffle });

  const ink = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  const hinted = !complete && hint ? kana.strokes[done.length] : null;

  return (
    <View style={styles.screen}>
      <View style={styles.row}>
        {controls}
        <Pressable
          onPress={toggleShuffle}
          style={[styles.pill, settings.shuffle && styles.selected]}
          accessibilityRole="switch"
          accessibilityLabel="Shuffle"
          accessibilityState={{ checked: settings.shuffle }}
        >
          <ShuffleIcon color={settings.shuffle ? c.onAccent : c.muted} />
        </Pressable>
      </View>
      {extra}
      {mode === 'read' || (mode === 'both' && reading) ? (
        <ReadingQuiz key={round} kana={kana} onNext={next} />
      ) : (
        <>
          <Text style={styles.romaji}>{kana.romaji}</Text>
          <Text style={styles.sub}>
            {/* Readings would give away the reading quiz that follows in 'both'. */}
            {kana.script}{kana.readings && mode === 'write' ? ` · ${kana.readings}` : ''} · {complete ? kana.kana : `stroke ${done.length + 1} of ${total}`}
            {mistakes ? ` · ${mistakes} mistake${mistakes > 1 ? 's' : ''}` : ''}
          </Text>

          <View style={styles.area} onLayout={(e) => setArea(e.nativeEvent.layout)}>
            <View style={styles.box}>
              <View nativeID="canvas" style={{ width: size, height: size }} {...pan.panHandlers}>
                <View style={{ pointerEvents: 'none' }}>
                  <Svg width={size} height={size} viewBox={`0 0 ${S} ${S}`}>
                    <Line x1={S / 2} y1={0} x2={S / 2} y2={S} stroke={c.red} strokeOpacity={0.5} strokeWidth={0.6} strokeDasharray="3 3" />
                    <Line x1={0} y1={S / 2} x2={S} y2={S / 2} stroke={c.red} strokeOpacity={0.5} strokeWidth={0.6} strokeDasharray="3 3" />
                    {complete && kana.strokes.map((s, i) => <RefStroke key={i} s={s} color={c.accent} opacity={0.35} width={7} />)}
                    {!complete && show !== 'off' && kana.strokes.map((s, i) => <RefStroke key={i} s={s} color={c.guide} opacity={0.3} width={5} />)}
                    {!complete &&
                      show === 'order' &&
                      kana.strokes.map((s, i) => (
                        <G key={i}>
                          <Circle cx={s.pts[0].x * S} cy={s.pts[0].y * S} r={4} fill={c.red} />
                          <SvgText x={s.pts[0].x * S} y={s.pts[0].y * S + 2.2} fontSize={6} fontWeight="bold" fill={c.onAccent} textAnchor="middle">
                            {i + 1}
                          </SvgText>
                        </G>
                      ))}
                    {hinted && (
                      <>
                        <RefStroke s={hinted} color={c.guide} opacity={0.5} width={5} />
                        <Circle cx={hinted.pts[0].x * S} cy={hinted.pts[0].y * S} r={2.5} fill={c.red} />
                      </>
                    )}
                    {[...done, live.current].map((pts, i) => (
                      <Polyline key={i} points={toPoints(pts)} stroke={c.text} strokeWidth={4} {...ink} />
                    ))}
                  </Svg>
                </View>
              </View>
            </View>
          </View>

          <Text style={styles.message}>{message}</Text>

          {settings.detection === 'buttons' && (
            // Hidden but kept in the layout once complete, so the box doesn't jump in size.
            <View style={[styles.row, complete && styles.hidden]}>
              {TYPES.map(([t, jp]) => (
                <Pressable key={t} onPress={() => setSelected(t)} style={[styles.button, selected === t && styles.selected]}>
                  <Text style={[styles.buttonText, selected === t && styles.selectedText]}>{t}</Text>
                  <Text style={[styles.jp, selected === t && styles.selectedText]}>{jp}</Text>
                </Pressable>
              ))}
            </View>
          )}

          {complete ? (
            <View style={styles.row}>
              <Pressable onPress={() => goTo(index)} style={styles.button}>
                <Text style={styles.buttonText}>Retry</Text>
              </Pressable>
              <Pressable onPress={mode === 'both' ? () => setReading(true) : next} style={[styles.button, styles.selected]}>
                <Text style={[styles.buttonText, styles.selectedText]}>{mode === 'both' ? 'Readings' : 'Next'}</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.row}>
              <Pressable onPress={() => setHint(true)} style={styles.button}>
                <Text style={styles.buttonText}>Hint</Text>
              </Pressable>
              <Pressable onPress={() => setShow(SHOW[(SHOW.indexOf(show) + 1) % SHOW.length])} style={[styles.button, show !== 'off' && styles.selected]}>
                <Text style={[styles.buttonText, show !== 'off' && styles.selectedText]}>Show: {show}</Text>
              </Pressable>
              <Pressable onPress={next} style={styles.button}>
                <Text style={styles.buttonText}>Skip</Text>
              </Pressable>
            </View>
          )}
        </>
      )}
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    screen: { flex: 1, alignItems: 'center', padding: 16, gap: 8 },
    romaji: { fontSize: 44, fontWeight: '700', color: c.text },
    sub: { fontSize: 15, color: c.muted },
    area: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
    box: { borderWidth: 2, borderColor: c.red, backgroundColor: c.paper },
    message: { minHeight: 22, fontSize: 15, color: c.text, textAlign: 'center' },
    row: { flexDirection: 'row', gap: 8 },
    button: { minWidth: 92, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: c.border, alignItems: 'center' },
    buttonText: { fontSize: 16, fontWeight: '600', color: c.text, textTransform: 'capitalize' },
    jp: { fontSize: 13, color: c.muted },
    selected: { backgroundColor: c.accent, borderColor: c.accent },
    selectedText: { color: c.onAccent },
    hidden: { opacity: 0, pointerEvents: 'none' },
    pill: { minHeight: 30, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 15, borderWidth: 1, borderColor: c.hairline },
    chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, maxWidth: 400 },
    chip: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 14, borderWidth: 1, borderColor: c.border },
    chipText: { fontSize: 14, color: c.text },
  });
