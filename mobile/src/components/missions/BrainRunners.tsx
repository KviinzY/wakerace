import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Brain, Check, Grid, Keyboard, Palette } from 'lucide-react-native';
import { COLORS, UI } from '../../theme';
import { useI18n } from '../../i18n';
import { DifficultyLevel, TypingPhrasePack } from '../../lib/types';

function makeMathQ(diff: DifficultyLevel): { q: string; a: number } {
  if (diff === 'easy') {
    const a = 5 + Math.floor(Math.random() * 15);
    const b = 4 + Math.floor(Math.random() * 14);
    return { q: `${a} + ${b}`, a: a + b };
  }
  if (diff === 'medium') {
    const a = 6 + Math.floor(Math.random() * 12);
    const b = 3 + Math.floor(Math.random() * 9);
    const c = 2 + Math.floor(Math.random() * 15);
    return { q: `(${a} × ${b}) + ${c}`, a: a * b + c };
  }
  if (diff === 'hard') {
    const a = 12 + Math.floor(Math.random() * 18);
    const b = 7 + Math.floor(Math.random() * 12);
    const c = 10 + Math.floor(Math.random() * 25);
    return { q: `(${a} × ${b}) - ${c}`, a: a * b - c };
  }
  const a = 15 + Math.floor(Math.random() * 20);
  const b = 12 + Math.floor(Math.random() * 15);
  const c = 18 + Math.floor(Math.random() * 30);
  return { q: `(${a} × ${b}) + ${c}`, a: a * b + c };
}

export function MathSprintRunner({
  count,
  difficulty,
  onProgress,
  onComplete,
}: {
  count: number;
  difficulty: DifficultyLevel;
  onProgress: (pct: number) => void;
  onComplete: () => void;
}) {
  const { t } = useI18n();
  const [solved, setSolved] = useState(0);
  const [q, setQ] = useState(() => makeMathQ(difficulty));
  const [ans, setAns] = useState('');
  const [err, setErr] = useState(false);

  const submit = () => {
    if (parseInt(ans.trim(), 10) === q.a) {
      const next = solved + 1;
      setSolved(next);
      setAns('');
      setErr(false);
      onProgress(Math.min(100, Math.round((next / count) * 100)));
      if (next >= count) {
        onComplete();
      } else {
        setQ(makeMathQ(difficulty));
      }
    } else {
      setErr(true);
    }
  };

  return (
    <View style={UI.cardElevated}>
      <View style={styles.row}>
        <Brain size={18} color={COLORS.cyan} />
        <Text style={styles.title}>{t.missions.math_sprint}</Text>
        <Text style={styles.val}>
          {solved}/{count}
        </Text>
      </View>
      <Text style={styles.problem}>{q.q} = ?</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput
          style={[UI.input, { flex: 1, fontSize: 20, fontWeight: '800' }, err && { borderColor: COLORS.crimson }]}
          value={ans}
          onChangeText={setAns}
          keyboardType="numeric"
          placeholder="Answer..."
          placeholderTextColor={COLORS.textDim}
          onSubmitEditing={submit}
        />
        <TouchableOpacity style={UI.primaryBtn} onPress={submit}>
          <Check size={18} color="#04120B" />
        </TouchableOpacity>
      </View>
    </View>
  );
}

export function MemoryGridRunner({
  rounds,
  gridSize,
  onProgress,
  onComplete,
}: {
  rounds: number;
  gridSize: number;
  onProgress: (pct: number) => void;
  onComplete: () => void;
}) {
  const { t } = useI18n();
  const size = Math.min(4, Math.max(3, gridSize));
  const totalTiles = size * size;
  const [round, setRound] = useState(0);
  const [pattern, setPattern] = useState<number[]>([]);
  const [showing, setShowing] = useState(true);
  const [picked, setPicked] = useState<number[]>([]);

  const genRound = (r: number) => {
    const pickCount = Math.min(totalTiles - 1, 3 + r);
    const set = new Set<number>();
    while (set.size < pickCount) set.add(Math.floor(Math.random() * totalTiles));
    setPattern(Array.from(set));
    setPicked([]);
    setShowing(true);
  };

  useEffect(() => {
    genRound(0);
  }, [rounds, size]);

  useEffect(() => {
    if (!showing) return;
    const id = setTimeout(() => setShowing(false), 1200);
    return () => clearTimeout(id);
  }, [showing, pattern]);

  const tapTile = (idx: number) => {
    if (showing) return;
    if (!pattern.includes(idx)) {
      genRound(round);
      return;
    }
    if (picked.includes(idx)) return;
    const nextPicked = [...picked, idx];
    setPicked(nextPicked);
    if (nextPicked.length === pattern.length) {
      const nextRound = round + 1;
      setRound(nextRound);
      onProgress(Math.min(100, Math.round((nextRound / rounds) * 100)));
      if (nextRound >= rounds) {
        onComplete();
      } else {
        genRound(nextRound);
      }
    }
  };

  return (
    <View style={UI.cardElevated}>
      <View style={styles.row}>
        <Grid size={18} color={COLORS.violet} />
        <Text style={styles.title}>{t.missions.memory_grid}</Text>
        <Text style={styles.val}>
          {round}/{rounds}
        </Text>
      </View>
      <Text style={styles.sub}>{showing ? 'Memorize highlighted tiles...' : 'Tap the memorized tiles!'}</Text>
      <View style={[styles.grid, { width: size * 56 }]}>
        {Array.from({ length: totalTiles }, (_, i) => {
          const lit = (showing && pattern.includes(i)) || picked.includes(i);
          return (
            <TouchableOpacity
              key={i}
              style={[styles.tile, lit && styles.tileLit]}
              onPress={() => tapTile(i)}
            />
          );
        })}
      </View>
    </View>
  );
}

export function TypingRaceRunner({
  phrasePack,
  customText,
  onProgress,
  onComplete,
}: {
  phrasePack: TypingPhrasePack;
  customText?: string | null;
  onProgress: (pct: number) => void;
  onComplete: () => void;
}) {
  const { t } = useI18n();
  const targetText =
    phrasePack === 'custom' && customText?.trim()
      ? customText.trim()
      : phrasePack === 'savage_roast'
        ? 'No snooze button can save me today'
        : 'Discipline beats sleep every morning';
  const [typed, setTyped] = useState('');

  const handleChange = (txt: string) => {
    setTyped(txt);
    onProgress(Math.min(100, Math.round((txt.length / targetText.length) * 100)));
    if (txt.trim().toLowerCase() === targetText.toLowerCase()) {
      onComplete();
    }
  };

  return (
    <View style={UI.cardElevated}>
      <View style={styles.row}>
        <Keyboard size={18} color={COLORS.emerald} />
        <Text style={styles.title}>{t.missions.typing_race}</Text>
      </View>
      <View style={styles.quoteBox}>
        <Text style={styles.quoteText}>{targetText}</Text>
      </View>
      <TextInput
        style={UI.input}
        value={typed}
        onChangeText={handleChange}
        placeholder="Type the exact phrase..."
        placeholderTextColor={COLORS.textDim}
        autoCapitalize="none"
      />
    </View>
  );
}

const STROOP_COLORS = [
  { name: 'RED', hex: '#F43F5E' },
  { name: 'GREEN', hex: '#10B981' },
  { name: 'BLUE', hex: '#38BDF8' },
  { name: 'AMBER', hex: '#F59E0B' },
];

export function StroopReflexRunner({
  targetCorrect,
  onProgress,
  onComplete,
}: {
  targetCorrect: number;
  onProgress: (pct: number) => void;
  onComplete: () => void;
}) {
  const { t } = useI18n();
  const [score, setScore] = useState(0);
  const [wordIdx, setWordIdx] = useState(0);
  const [inkIdx, setInkIdx] = useState(1);

  const nextRound = () => {
    setWordIdx(Math.floor(Math.random() * 4));
    setInkIdx(Math.floor(Math.random() * 4));
  };

  useEffect(() => {
    nextRound();
  }, []);

  const pick = (idx: number) => {
    if (idx === inkIdx) {
      const next = score + 1;
      setScore(next);
      onProgress(Math.min(100, Math.round((next / targetCorrect) * 100)));
      if (next >= targetCorrect) onComplete();
      else nextRound();
    } else {
      setScore(Math.max(0, score - 1));
      nextRound();
    }
  };

  return (
    <View style={UI.cardElevated}>
      <View style={styles.row}>
        <Palette size={18} color={COLORS.amber} />
        <Text style={styles.title}>{t.missions.stroop_reflex}</Text>
        <Text style={styles.val}>
          {score}/{targetCorrect}
        </Text>
      </View>
      <Text style={styles.sub}>Tap the COLOR of the ink (not the word!)</Text>
      <Text style={[styles.stroopWord, { color: STROOP_COLORS[inkIdx].hex }]}>
        {STROOP_COLORS[wordIdx].name}
      </Text>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {STROOP_COLORS.map((c, idx) => (
          <TouchableOpacity
            key={c.name}
            style={[UI.secondaryBtn, { flex: 1, minWidth: '45%', borderColor: c.hex }]}
            onPress={() => pick(idx)}
          >
            <Text style={{ color: c.hex, fontWeight: '800' }}>{c.name}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  title: { color: COLORS.text, fontSize: 16, fontWeight: '700', flex: 1 },
  val: { color: COLORS.cyan, fontSize: 18, fontWeight: '900' },
  problem: {
    color: COLORS.text,
    fontSize: 30,
    fontWeight: '900',
    textAlign: 'center',
    marginVertical: 14,
  },
  sub: { color: COLORS.textMuted, fontSize: 13, marginBottom: 10, textAlign: 'center' },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignSelf: 'center',
    justifyContent: 'center',
  },
  tile: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  tileLit: {
    backgroundColor: COLORS.violet,
    borderColor: '#DDD6FE',
  },
  quoteBox: {
    backgroundColor: COLORS.emeraldSoft,
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
  },
  quoteText: { color: COLORS.text, fontWeight: '700', fontSize: 15, textAlign: 'center' },
  stroopWord: { fontSize: 34, fontWeight: '900', textAlign: 'center', marginVertical: 14 },
});
