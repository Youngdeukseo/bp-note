import { addDays, todayStr, weekStart, type Reading, type Weight } from "./bp";

export type Range = 7 | 30 | 90 | "all";
export const aboveHome = (r: Pick<Reading, "sys" | "dia">) => r.sys >= 135 || r.dia >= 85;
export const severe = (r: Pick<Reading, "sys" | "dia">) => r.sys >= 180 || r.dia >= 120;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs: number[]) => xs.length > 1 ? Math.sqrt(xs.reduce((a, x) => a + (x - mean(xs)) ** 2, 0) / (xs.length - 1)) : null;
export function stats(rows: Reading[]) {
  if (!rows.length) return null;
  const s = rows.map(r => r.sys), d = rows.map(r => r.dia);
  const p = rows.flatMap(r => typeof r.pulse === "number" && Number.isFinite(r.pulse) && r.pulse > 0 ? [r.pulse] : []);
  return {
    sys: mean(s), dia: mean(d), pulse: p.length ? mean(p) : null, pulseCount: p.length,
    count: rows.length, days: new Set(rows.map(r => r.date)).size,
    sysMin: Math.min(...s), sysMax: Math.max(...s), diaMin: Math.min(...d), diaMax: Math.max(...d),
    sysSD: sd(s), diaSD: sd(d), pulseMin: p.length ? Math.min(...p) : null, pulseMax: p.length ? Math.max(...p) : null,
  };
}
export function bmiOf(kg: number, cm: number) {
  if (!(Number.isFinite(kg) && kg >= 20 && kg <= 300 && Number.isFinite(cm) && cm >= 100 && cm <= 250)) return null;
  const value = kg / (cm / 100) ** 2;
  const label = value < 18.5 ? "저체중" : value < 23 ? "정상 범위" : value < 25 ? "비만 전단계" : value < 30 ? "1단계 비만" : value < 35 ? "2단계 비만" : "3단계 비만";
  return { value, label };
}
export function pearson(x: number[], y: number[]) {
  if (x.length < 8 || x.length !== y.length) return null;
  const mx = mean(x), my = mean(y);
  const dx = x.map(v => v - mx), dy = y.map(v => v - my);
  const denom = Math.sqrt(dx.reduce((a, v) => a + v * v, 0) * dy.reduce((a, v) => a + v * v, 0));
  return denom > 1e-10 ? Math.max(-1, Math.min(1, dx.reduce((a,v,i) => a + v * dy[i], 0) / denom)) : null;
}
export function analyze(readings: Reading[], weights: Weight[], range: Range, today = todayStr()) {
  const valid = readings.filter(r => r.date <= today && Number.isFinite(r.sys) && Number.isFinite(r.dia) && r.sys > r.dia && r.dia > 0);
  const from = range === "all" ? "" : addDays(today, 1 - range);
  const rows = valid.filter(r => r.date >= from);
  const prev = range === "all" ? [] : valid.filter(r => r.date >= addDays(from, -range) && r.date < from);
  const ws = weights.filter(w => w.date <= today && Number.isFinite(w.kg) && w.kg >= 20 && w.kg <= 300).sort((a,b) => a.date.localeCompare(b.date));
  const periodWeights = ws.filter(w => w.date >= from);
  const latest = ws[ws.length - 1] ?? null;
  const morning = stats(rows.filter(r => r.slot === "morning"));
  const evening = stats(rows.filter(r => r.slot === "evening"));
  const below = rows.filter(r => !aboveHome(r)), above = rows.filter(aboveHome);
  // Only pair completed calendar weeks wholly inside the selected range. One latest weight per week.
  const weekly = new Map<string, Weight>();
  periodWeights.forEach(w => weekly.set(weekStart(w.date), w));
  const pairs = [...weekly.entries()].flatMap(([week, w]) => {
    const end = addDays(week, 6);
    if (week < from || end >= today) return [];
    const bp = stats(rows.filter(r => r.date >= week && r.date <= end));
    return bp && bp.days >= 3 ? [{ week, weight: w.kg, sys: bp.sys, dia: bp.dia, count: bp.count }] : [];
  });
  const correlation = { count: pairs.length, sys: pearson(pairs.map(p => p.weight), pairs.map(p => p.sys)), dia: pearson(pairs.map(p => p.weight), pairs.map(p => p.dia)) };
  const lastReading = [...valid].sort((a,b) => b.date.localeCompare(a.date) || Number(b.slot === "evening") - Number(a.slot === "evening"))[0];
  return { rows, current: stats(rows), prior: stats(prev), morning, evening, below, above, severeRows: rows.filter(severe), latest, lastReading, periodWeights, pairs, correlation };
}
