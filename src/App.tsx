import { useEffect, useMemo, useState } from "react";
import { useBackend } from "./backend";
import { Seg, StageChip } from "./ui";
import TrendTab from "./TrendTab";
import AnalysisTab from "./AnalysisTab";
import ChartHit from "./ChartHit";
import MedsTab, { MedCheckCard } from "./MedsTab";
import ReportTab from "./ReportTab";
import ReminderCard from "./ReminderCard";
import HealthImportCard from "./HealthImportCard";
import BackupNowCard from "./BackupNowCard";
import StageCard from "./StageCard";
import { syncRemind } from "./notify";
import {
  SLOT_LABEL,
  addDays,
  average,
  classify,
  fmtDate,
  sortDesc,
  todayStr,
  validate,
  validateWeight,
  weekStart,
  type Reading,
  type Slot,
  type Weight,
} from "./bp";

type Tab = "today" | "trend" | "meds" | "report" | "history" | "analysis";

export default function App() {
  const { role, mode } = useBackend();
  const [tab, setTab] = useState<Tab>("today");
  useEffect(() => {
    syncRemind();
  }, []);

  return (
    <div className="app">
      <header className="top">
        <div>
          <h1>혈압 노트</h1>
          <span className={`badge ${role}`}>{role === "edit" ? "기록 모드" : "공유 모드"}</span>
          {mode === "local" && <span className="badge local">이 기기에만 저장</span>}
        </div>
      </header>

      <main>
        {tab === "today" && <TodayTab />}
        {tab === "trend" && <TrendTab />}
        {tab === "analysis" && <AnalysisTab />}
        {tab === "meds" && (
          <>
            <MedsTab />
            <ReminderCard />
          </>
        )}
        {tab === "report" && <ReportTab />}
        {tab === "history" && (
          <>
            <HealthImportCard />
            <BackupNowCard />
            <HistoryTab />
          </>
        )}
      </main>

      <nav className="tabs">
        {(
          [
            ["today", "혈압노트"],
            ["trend", "추이"],
            ["analysis", "분석"],
            ["meds", "약"],
            ["report", "리포트"],
            ["history", "기록"],
          ] as [Tab, string][]
        ).map(([k, label]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </nav>

      <PrintReport />
    </div>
  );
}

/* ---------------- 오늘 ---------------- */
function TodayTab() {
  const { readings } = useBackend();
  const today = todayStr();
  const latest = useMemo(() => sortDesc(readings)[0], [readings]);
  const crisis = latest && classify(latest.sys, latest.dia).key === "crisis";

  return (
    <>
      {crisis && (
        <div className="alert">
          <b>
            최근 기록 {latest.sys}/{latest.dia} — 180/120 이상입니다.
          </b>
          <br />
          흉통, 호흡곤란, 심한 두통, 시야 이상, 마비 증상이 있으면 바로 119 또는 응급실로 가세요. 증상이 없어도 5분
          쉰 뒤 다시 재고, 계속 높으면 병원에 연락하세요.
        </div>
      )}
      <StageCard />
      <div className="date-title">{fmtDate(today)}</div>
      <SlotCard slot="morning" date={today} />
      <SlotCard slot="evening" date={today} />
      <MedCheckCard />
      <WeightCard />
      <Summary />
      <Chart />
    </>
  );
}

function SlotCard({ slot, date }: { slot: Slot; date: string }) {
  const { readings, role, save } = useBackend();
  const existing = readings.find((r) => r.date === date && r.slot === slot);
  const [editing, setEditing] = useState(false);
  const canEdit = role === "edit";

  if (canEdit && (!existing || editing)) {
    return (
      <ReadingForm
        slot={slot}
        date={date}
        initial={existing}
        onDone={() => setEditing(false)}
        onCancel={existing ? () => setEditing(false) : undefined}
        save={save}
      />
    );
  }

  return (
    <section className="card">
      <div className="row between">
        <h2>{SLOT_LABEL[slot]}</h2>
        {canEdit && existing && (
          <button className="link" onClick={() => setEditing(true)}>
            수정
          </button>
        )}
      </div>
      {existing ? (
        <>
          <div className="big">
            {existing.sys}
            <span>/</span>
            {existing.dia}
            {existing.pulse ? <small> 맥박 {existing.pulse}</small> : null}
          </div>
          <div className="row gap">
            <StageChip sys={existing.sys} dia={existing.dia} />
            <span className={existing.meds ? "meds on" : "meds"}>{existing.meds ? "약 복용함" : "약 복용 안 함"}</span>
          </div>
          {existing.note && <p className="note">{existing.note}</p>}
        </>
      ) : (
        <p className="muted">아직 기록이 없어요</p>
      )}
    </section>
  );
}

function ReadingForm({
  slot,
  date,
  initial,
  onDone,
  onCancel,
  save,
}: {
  slot: Slot;
  date: string;
  initial?: Reading;
  onDone: () => void;
  onCancel?: () => void;
  save: (r: Omit<Reading, "id">) => Promise<void>;
}) {
  const [sys, setSys] = useState(initial ? String(initial.sys) : "");
  const [dia, setDia] = useState(initial ? String(initial.dia) : "");
  const [pulse, setPulse] = useState(initial?.pulse ? String(initial.pulse) : "");
  const [meds, setMeds] = useState(initial?.meds ?? false);
  const [note, setNote] = useState(initial?.note ?? "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const s = Number(sys);
  const d = Number(dia);
  const preview = sys && dia && !validate(s, d) ? classify(s, d) : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const p = pulse ? Number(pulse) : undefined;
    const msg = validate(s, d, p);
    if (msg) return setErr(msg);
    setErr("");
    setBusy(true);
    try {
      await save({ date, slot, sys: s, dia: d, pulse: p, meds, note: note.trim() || undefined });
      onDone();
    } catch {
      setErr("저장에 실패했어요. 연결을 확인하고 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>{SLOT_LABEL[slot]} 혈압</h2>
      <div className="inputs">
        <label>
          <span>수축기(위)</span>
          <input inputMode="numeric" pattern="[0-9]*" value={sys} onChange={(e) => setSys(e.target.value)} placeholder="120" />
        </label>
        <label>
          <span>이완기(아래)</span>
          <input inputMode="numeric" pattern="[0-9]*" value={dia} onChange={(e) => setDia(e.target.value)} placeholder="80" />
        </label>
        <label>
          <span>맥박</span>
          <input inputMode="numeric" pattern="[0-9]*" value={pulse} onChange={(e) => setPulse(e.target.value)} placeholder="선택" />
        </label>
      </div>
      {preview && (
        <div className="preview" style={{ color: preview.color, background: preview.bg }}>
          {preview.label}
        </div>
      )}
      <label className="check">
        <input type="checkbox" checked={meds} onChange={(e) => setMeds(e.target.checked)} />
        혈압약 복용함
      </label>
      <input className="memo" value={note} onChange={(e) => setNote(e.target.value)} placeholder="메모 (두통, 운동 후 등)" />
      <p className="hint">앉아서 5분 쉰 뒤 1~2분 간격으로 2번 재고, 평균을 입력하세요.</p>
      {err && <p className="error">{err}</p>}
      <div className="row gap">
        <button className="btn primary" type="submit" disabled={busy}>
          {busy ? "저장 중…" : "저장"}
        </button>
        {onCancel && (
          <button className="btn" type="button" onClick={onCancel}>
            취소
          </button>
        )}
      </div>
    </form>
  );
}

/* ---------------- 체중 (주 1회) ---------------- */
function sortWeights(ws: Weight[]): Weight[] {
  return [...ws].sort((a, b) => (a.date < b.date ? 1 : -1));
}

function WeightCard() {
  const { weights, role, saveWeight } = useBackend();
  const today = todayStr();
  const sorted = useMemo(() => sortWeights(weights), [weights]);
  const wk = weekStart(today);
  const thisWeek = sorted.find((w) => w.date >= wk && w.date <= today);
  const last = sorted[0];
  const prev = thisWeek ? sorted.find((w) => w.date < wk) : sorted[0];
  const canEdit = role === "edit";
  const [editing, setEditing] = useState(false);
  const [kg, setKg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const showForm = canEdit && (!thisWeek || editing);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(kg);
    const msg = validateWeight(n);
    if (msg) return setErr(msg);
    setErr("");
    setBusy(true);
    try {
      await saveWeight({ date: thisWeek?.date ?? today, kg: Math.round(n * 10) / 10 });
      setEditing(false);
      setKg("");
    } catch {
      setErr("저장에 실패했어요. 연결을 확인하고 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  const diff = thisWeek && prev ? Math.round((thisWeek.kg - prev.kg) * 10) / 10 : null;

  return (
    <section className="card">
      <div className="row between">
        <h2>몸무게 (주 1회)</h2>
        {canEdit && thisWeek && !editing && (
          <button
            className="link"
            onClick={() => {
              setKg(String(thisWeek.kg));
              setEditing(true);
            }}
          >
            수정
          </button>
        )}
      </div>
      {showForm ? (
        <form onSubmit={submit}>
          <p className="muted">
            {thisWeek ? "이번 주 몸무게를 수정해요" : "이번 주 몸무게를 아직 기록하지 않았어요"}
            {last && !thisWeek ? ` (지난 기록 ${last.kg}kg, ${fmtDate(last.date)})` : ""}
          </p>
          <div className="row gap weight-row">
            <input inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value)} placeholder="72.5" aria-label="몸무게(kg)" />
            <span className="unit">kg</span>
            <button className="btn primary" type="submit" disabled={busy}>
              {busy ? "저장 중…" : "저장"}
            </button>
            {thisWeek && (
              <button className="btn" type="button" onClick={() => setEditing(false)}>
                취소
              </button>
            )}
          </div>
          <p className="hint">매주 같은 요일 아침, 화장실 다녀온 뒤 공복에 재면 비교하기 좋아요.</p>
          {err && <p className="error">{err}</p>}
        </form>
      ) : thisWeek ? (
        <>
          <div className="big">
            {thisWeek.kg}
            <small>kg</small>
            {diff !== null && (
              <small className={diff > 0 ? "up" : diff < 0 ? "down" : ""}>
                {diff === 0 ? "지난 기록과 같음" : `지난 기록 대비 ${diff > 0 ? "+" : ""}${diff}kg`}
              </small>
            )}
          </div>
          <p className="muted">{fmtDate(thisWeek.date)} 기록</p>
        </>
      ) : (
        <p className="muted">{last ? `이번 주 기록 없음 · 마지막 ${last.kg}kg (${fmtDate(last.date)})` : "아직 기록이 없어요"}</p>
      )}
      <WeightChart weights={sorted} />
    </section>
  );
}

function WeightChart({ weights }: { weights: Weight[] }) {
  const [pick, setPick] = useState<string | null>(null);
  const pts = [...weights].reverse().slice(-12);
  if (pts.length < 2) return null;
  const W = 320, H = 110, L = 30, R = 8, T = 10, B = 20;
  const vals = pts.map((p) => p.kg);
  const lo = Math.floor(Math.min(...vals) - 1);
  const hi = Math.ceil(Math.max(...vals) + 1);
  const X = (i: number) => L + (i / (pts.length - 1)) * (W - L - R);
  const Y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const chosen = pts.find(p => p.id === pick);
  return (
    <>
    <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label="체중 추이" className="chart wchart">
      {[lo, hi].map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} className="grid" />
          <text x={L - 4} y={Y(v) + 3} className="axis" textAnchor="end">
            {v}
          </text>
        </g>
      ))}
      <polyline points={pts.map((p, i) => `${X(i)},${Y(p.kg)}`).join(" ")} className="l-w" />
      {pts.map((p, i) => (
        <circle key={p.id} cx={X(i)} cy={Y(p.kg)} r="3" className="d-w" />
      ))}
      <text x={X(0)} y={H - 5} className="axis" textAnchor="start">
        {fmtDate(pts[0].date).split(" ")[0]}
      </text>
      <text x={X(pts.length - 1)} y={H - 5} className="axis" textAnchor="end">
        {fmtDate(pts[pts.length - 1].date).split(" ")[0]}
      </text>
      <ChartHit xs={pts.map((_,i)=>X(i))} labels={pts.map(p=>p.date+" 체중 "+p.kg+"kg")} left={L} right={W-R} top={T} bottom={H-B} selected={chosen?pts.indexOf(chosen):null} onPick={i=>setPick(pts[i].id)} />
    </svg>
    {chosen&&<div className="chart-pick" role="status">{chosen.date} · 체중 <b>{chosen.kg}kg</b></div>}
    </>
  );
}

function Summary() {
  const { readings } = useBackend();
  const rows: { label: string; slot?: Slot }[] = [
    { label: "아침", slot: "morning" },
    { label: "저녁", slot: "evening" },
    { label: "전체" },
  ];
  return (
    <section className="card">
      <h2>최근 7일 평균</h2>
      {rows.map(({ label, slot }) => {
        const a = average(readings, 7, slot);
        return (
          <div className="avg" key={label}>
            <span className="avg-label">{label}</span>
            {a ? (
              <>
                <b>
                  {a.sys}/{a.dia}
                </b>
                <StageChip sys={a.sys} dia={a.dia} />
                <span className="muted">{a.count}회</span>
              </>
            ) : (
              <span className="muted">기록 없음</span>
            )}
          </div>
        );
      })}
      <p className="hint">가정혈압 기준 135/85 미만이 일반적인 목표예요. 개인 목표는 담당 의사와 정하세요.</p>
    </section>
  );
}

function Chart() {
  const { readings } = useBackend();
  const [pick,setPick]=useState<string | null>(null);
  const today = todayStr();
  const DAYS = 14;
  const start = addDays(today, -(DAYS - 1));
  const pts = readings
    .filter((r) => r.date >= start && r.date <= today)
    .map((r) => {
      const di = DAYS - 1 - daysBetween(r.date, today);
      return { ...r, x: di + (r.slot === "evening" ? 0.5 : 0) };
    })
    .sort((a, b) => a.x - b.x);

  const W = 320, H = 170, L = 28, R = 8, T = 10, B = 22;
  const lo = Math.min(60, ...pts.map((p) => p.dia - 10));
  const hi = Math.max(170, ...pts.map((p) => p.sys + 10));
  const X = (x: number) => L + (x / DAYS) * (W - L - R);
  const Y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const line = (key: "sys" | "dia") => pts.map((p) => `${X(p.x)},${Y(p[key])}`).join(" ");
  const ticks = [0, 3, 6, 9, 13];
  const chosen=pts.find(p=>p.id===pick);

  return (
    <section className="card">
      <h2>최근 14일 추이</h2>
      {pts.length === 0 ? (
        <p className="muted">기록이 쌓이면 그래프가 보여요</p>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label="최근 14일 혈압 추이" className="chart">
          {[80, 120, 160].filter((v) => v > lo && v < hi).map((v) => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} className="grid" />
              <text x={L - 4} y={Y(v) + 3} className="axis" textAnchor="end">
                {v}
              </text>
            </g>
          ))}
          <line x1={L} x2={W - R} y1={Y(135)} y2={Y(135)} className="goal" />
          <line x1={L} x2={W - R} y1={Y(85)} y2={Y(85)} className="goal" />
          <polyline points={line("sys")} className="l-sys" />
          <polyline points={line("dia")} className="l-dia" />
          {pts.map((p, i) => (
            <g key={i}>
              <circle cx={X(p.x)} cy={Y(p.sys)} r="3" className="d-sys" />
              <circle cx={X(p.x)} cy={Y(p.dia)} r="3" className="d-dia" />
            </g>
          ))}
          {ticks.map((t) => (
            <text key={t} x={X(t)} y={H - 6} className="axis" textAnchor="middle">
              {fmtDate(addDays(start, t)).split(" ")[0]}
            </text>
          ))}
          <ChartHit xs={pts.map(p=>X(p.x))} labels={pts.map(p=>p.date+" "+SLOT_LABEL[p.slot]+" "+p.sys+"/"+p.dia)} left={L} right={W-R} top={T} bottom={H-B} selected={chosen?pts.indexOf(chosen):null} onPick={i=>setPick(pts[i].id)} />
        </svg>
      )}
      {chosen&&<div className="chart-pick" role="status">{chosen.date} {SLOT_LABEL[chosen.slot]} · <b>{chosen.sys}/{chosen.dia}</b>{chosen.pulse!=null&&" · 맥박 "+chosen.pulse}</div>}
      <div className="legend">
        <span className="k-sys">● 수축기</span>
        <span className="k-dia">● 이완기</span>
        <span className="muted">점선: 135 / 85</span>
      </div>
    </section>
  );
}

function daysBetween(a: string, b: string): number {
  const ms = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return Math.round((ms(b) - ms(a)) / 86400000);
}

/* ---------------- 기록 ---------------- */
function HistoryTab() {
  const { readings, weights, role, remove, save, saveWeight, removeWeight } = useBackend();
  const sorted = useMemo(() => sortDesc(readings), [readings]);
  const dates = [...new Set(sorted.map((r) => r.date))];
  const [msg, setMsg] = useState("");

  const native = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: { ReportPrint?: { print: () => Promise<void>; saveBackup: (o: { data: string; filename: string }) => Promise<void> } } } }).Capacitor;

  async function printHistory() {
    setMsg("");
    document.body.classList.remove("print-report");
    try {
      if (native?.isNativePlatform?.()) {
        if (!native.Plugins?.ReportPrint) throw new Error("최신 APK로 업데이트해 주세요.");
        await native.Plugins.ReportPrint.print();
      } else window.print();
    } catch { setMsg("인쇄 화면을 열지 못했어요. 최신 APK를 확인해 주세요."); }
  }

  async function backup() {
    setMsg("");
    const data = JSON.stringify({ readings, weights }, null, 2);
    const filename = `bp-note-backup-${todayStr()}.json`;
    try {
      if (native?.isNativePlatform?.()) {
        if (!native.Plugins?.ReportPrint?.saveBackup) throw new Error("최신 APK로 업데이트해 주세요.");
        await native.Plugins.ReportPrint.saveBackup({ data, filename });
        setMsg("백업 파일을 저장했어요.");
        return;
      }
      const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) {
      setMsg(e instanceof Error && /cancel/i.test(e.message) ? "저장을 취소했어요." : "백업 저장에 실패했어요. 최신 APK를 확인해 주세요.");
    }
  }

  async function restore(file: File) {
    try {
      const parsed = JSON.parse(await file.text()) as Reading[] | { readings?: Reading[]; weights?: Weight[] };
      const arr = Array.isArray(parsed) ? parsed : parsed.readings ?? [];
      const warr = Array.isArray(parsed) ? [] : parsed.weights ?? [];
      let n = 0;
      for (const w of warr) {
        if (!w.date || validateWeight(w.kg)) continue;
        await saveWeight({ date: w.date, kg: w.kg, note: w.note });
        n++;
      }
      for (const r of arr) {
        if (!r.date || !r.slot || validate(r.sys, r.dia, r.pulse)) continue;
        await save({ date: r.date, slot: r.slot, sys: r.sys, dia: r.dia, pulse: r.pulse, meds: !!r.meds, note: r.note });
        n++;
      }
      setMsg(`${n}건을 불러왔어요`);
    } catch {
      setMsg("파일을 읽지 못했어요");
    }
  }

  return (
    <>
      <div className="row gap wrap tools">
        <button className="btn" onClick={() => void printHistory()}>
          진료용 인쇄/PDF
        </button>
        <button className="btn" onClick={() => void backup()}>
          백업 저장
        </button>
        {role === "edit" && (
          <label className="btn file">
            백업 불러오기
            <input type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && restore(e.target.files[0])} />
          </label>
        )}
      </div>
      {msg && <p className="hint">{msg}</p>}
      {weights.length > 0 && (
        <section className="card">
          <h2>몸무게</h2>
          {sortWeights(weights).map((w) => (
            <div className="hist" key={w.id}>
              <span className="avg-label">{fmtDate(w.date)}</span>
              <b>{w.kg}kg</b>
              {role === "edit" && (
                <button
                  className="link danger"
                  onClick={() => {
                    if (confirm(`${fmtDate(w.date)} 몸무게 기록을 삭제할까요?`)) removeWeight(w.id);
                  }}
                >
                  삭제
                </button>
              )}
            </div>
          ))}
        </section>
      )}
      {dates.length === 0 && weights.length === 0 && <p className="muted center-text">아직 기록이 없어요</p>}
      {dates.map((d) => (
        <section className="card" key={d}>
          <h2>{fmtDate(d)}</h2>
          {sorted
            .filter((r) => r.date === d)
            .map((r) => (
              <div className="hist" key={r.id}>
                <span className="avg-label">{SLOT_LABEL[r.slot]}</span>
                <b>
                  {r.sys}/{r.dia}
                </b>
                {r.pulse ? <span className="muted">{r.pulse}</span> : null}
                <StageChip sys={r.sys} dia={r.dia} />
                {r.meds && <span className="meds on">약</span>}
                {role === "edit" && (
                  <button
                    className="link danger"
                    onClick={() => {
                      if (confirm(`${fmtDate(r.date)} ${SLOT_LABEL[r.slot]} 기록을 삭제할까요?`)) remove(r.id);
                    }}
                  >
                    삭제
                  </button>
                )}
                {r.note && <div className="note full">{r.note}</div>}
              </div>
            ))}
        </section>
      ))}
    </>
  );
}

/* ---------------- 진료용 인쇄 (화면에는 숨김) ---------------- */
function PrintReport() {
  const { readings, weights } = useBackend();
  const today = todayStr();
  const from = addDays(today, -29);
  const rows = sortDesc(readings).filter((r) => r.date >= from).reverse();
  const a7 = average(readings, 7);
  const a30 = average(readings, 30);
  return (
    <div className="print-only">
      <h1>혈압 기록 (최근 30일)</h1>
      <p>
        출력일 {today} · 7일 평균 {a7 ? `${a7.sys}/${a7.dia} (${a7.count}회)` : "-"} · 30일 평균{" "}
        {a30 ? `${a30.sys}/${a30.dia} (${a30.count}회)` : "-"}
      </p>
      {weights.length > 0 && (
        <p>
          몸무게:{" "}
          {sortWeights(weights)
            .slice(0, 6)
            .map((w) => `${fmtDate(w.date).split(" ")[0]} ${w.kg}kg`)
            .join(" · ")}
        </p>
      )}
      <table>
        <thead>
          <tr>
            <th>날짜</th>
            <th>시간대</th>
            <th>수축기</th>
            <th>이완기</th>
            <th>맥박</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{fmtDate(r.date)}</td>
              <td>{SLOT_LABEL[r.slot]}</td>
              <td>{r.sys}</td>
              <td>{r.dia}</td>
              <td>{r.pulse ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
