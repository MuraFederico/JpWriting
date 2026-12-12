import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { checkReading, KANA_DATA, splitReadings, type Kana } from './kana';
import { deal } from './deck';
import { DARK, useColors, type Colors } from './theme';

type Kind = 'kun' | 'on';
const KINDS: [Kind, string][] = [['kun', "Kun'yomi · くんよみ"], ['on', "On'yomi · おんよみ"]];
const KANJI = KANA_DATA.filter((k) => k.script === 'kanji');
const shuffled = <T,>(xs: T[]) => deal(xs.map((_, i) => i), true).map((i) => xs[i]);

// The kanji's full list of that kind plus 3 other kanji's lists of the same kind, in random order. Lists that typing
// would accept for this kanji (人's ひと for 一's ひと-つ) are left out, so no wrong option is actually right.
function optionsFor(kana: Kana, kind: Kind): string[] {
  const readings = splitReadings(kana.readings!)[kind];
  const right = readings.join('、');
  const others = [...new Set(KANJI.map((k) => splitReadings(k.readings!)[kind].join('、')))].filter(
    (s) => s && s !== right && !checkReading(s, readings),
  );
  return shuffled([right, ...shuffled(others).slice(0, 3)]);
}

type Field = { text: string; wrong: boolean; options: string[] | null; picked: string[]; done: boolean };
const EMPTY: Field = { text: '', wrong: false, options: null, picked: [], done: false };

// Asks for the kanji's kun'yomi and on'yomi, typed with no hint; each can be turned into a choice of 4.
export function ReadingQuiz({ kana, onNext }: { kana: Kana; onNext: () => void }) {
  const c = useColors();
  const styles = useMemo(() => makeStyles(c), [c]);
  const readings = splitReadings(kana.readings!);
  const kinds = KINDS.filter(([k]) => readings[k].length);
  const [fields, setFields] = useState<Record<Kind, Field>>({ kun: EMPTY, on: EMPTY });
  const [mistakes, setMistakes] = useState(0);
  const set = (k: Kind, patch: Partial<Field>) => setFields((f) => ({ ...f, [k]: { ...f[k], ...patch } }));
  const complete = kinds.every(([k]) => fields[k].done);
  const typed = kinds.filter(([k]) => !fields[k].done && !fields[k].options && fields[k].text.trim());

  const check = () => {
    let wrong = 0;
    const next = { ...fields };
    for (const [k] of typed) {
      const ok = checkReading(next[k].text, readings[k]);
      next[k] = { ...next[k], done: ok, wrong: !ok };
      if (!ok) wrong++;
    }
    setFields(next);
    setMistakes((m) => m + wrong);
  };
  const pick = (k: Kind, option: string) => {
    if (option === readings[k].join('、')) return set(k, { done: true });
    set(k, { picked: [...fields[k].picked, option] });
    setMistakes((m) => m + 1);
  };

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
      <Text style={styles.kanji}>{kana.kana}</Text>
      <Text style={styles.sub}>
        {kana.romaji}
        {mistakes ? ` · ${mistakes} mistake${mistakes > 1 ? 's' : ''}` : ''}
      </Text>

      {kinds.map(([k, label]) => {
        const f = fields[k];
        return (
          <View key={k} style={styles.field}>
            <Text style={styles.label}>{label}</Text>
            {f.done ? (
              <Text style={[styles.answer, { color: c.accent }]}>✓ {readings[k].join('、')}</Text>
            ) : f.options ? (
              <View style={styles.options}>
                {f.options.map((o) => {
                  const bad = f.picked.includes(o);
                  return (
                    <Pressable key={o} onPress={() => pick(k, o)} disabled={bad} style={[styles.option, bad && styles.bad]}>
                      <Text style={[styles.optionText, bad && { color: c.onAccent }]}>{o}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <>
                <TextInput
                  value={f.text}
                  onChangeText={(text) => set(k, { text, wrong: false })}
                  onSubmitEditing={check}
                  placeholder={k === 'kun' ? 'e.g. ひと' : 'e.g. イチ'}
                  placeholderTextColor={c.muted}
                  keyboardAppearance={c === DARK ? 'dark' : 'light'}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[styles.input, f.wrong && { borderColor: c.red }]}
                  accessibilityLabel={label}
                />
                <View style={styles.row}>
                  <Text style={[styles.small, { flex: 1, color: f.wrong ? c.red : c.muted }]}>{f.wrong ? '✗ Not a reading of this kanji' : ''}</Text>
                  <Pressable onPress={() => set(k, { options: optionsFor(kana, k) })}>
                    <Text style={styles.link}>Show 4 options</Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        );
      })}

      <View style={styles.row}>
        {complete ? (
          <Pressable onPress={onNext} style={[styles.button, styles.primary]}>
            <Text style={[styles.buttonText, { color: c.onAccent }]}>Next</Text>
          </Pressable>
        ) : (
          <>
            <Pressable onPress={check} disabled={!typed.length} style={[styles.button, styles.primary, !typed.length && { opacity: 0.4 }]}>
              <Text style={[styles.buttonText, { color: c.onAccent }]}>Check</Text>
            </Pressable>
            <Pressable onPress={onNext} style={styles.button}>
              <Text style={styles.buttonText}>Skip</Text>
            </Pressable>
          </>
        )}
      </View>
    </ScrollView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    scroll: { alignSelf: 'stretch' },
    screen: { alignItems: 'center', gap: 12, paddingBottom: 16 },
    kanji: { fontSize: 96, color: c.text },
    sub: { fontSize: 15, color: c.muted, textAlign: 'center' },
    small: { fontSize: 13 },
    field: { alignSelf: 'stretch', maxWidth: 400, width: '100%', marginHorizontal: 'auto', gap: 6 },
    label: { fontSize: 16, fontWeight: '600', color: c.text },
    answer: { fontSize: 22 },
    input: { borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 10, fontSize: 20, color: c.text, backgroundColor: c.paper },
    link: { fontSize: 14, color: c.accent },
    options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    option: { flexBasis: '47%', flexGrow: 1, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: c.border, alignItems: 'center' },
    optionText: { fontSize: 18, color: c.text },
    bad: { backgroundColor: c.red, borderColor: c.red },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    button: { minWidth: 92, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: c.border, alignItems: 'center' },
    primary: { backgroundColor: c.accent, borderColor: c.accent },
    buttonText: { fontSize: 16, fontWeight: '600', color: c.text },
  });
