import { useMemo, useState } from "react";
import { useBackend } from "./backend";
import { analyze, aboveHome, bmiOf, severe, type Range } from "./analysis";
import { fmtDate, SLOT_LABEL, todayStr, type Reading } from "./bp";
import { Seg } from "./ui";
import LifestyleCard, { GoalCard } from "./LifestyleCard";

const HEIGHT_KEY = "bp.analysis.height.v1";
const n = (v: number | null) => v === null ? "—" : v.toFixed(1);
const delta = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}`;
const loadHeight = () => { try { return localStorage.getItem(HEIGHT_KEY) ?? ""; } catch { return ""; } };
const bpText = (v: { sys: number; dia: number } | null) => v ? `${n(v.sys)} / ${n(v.dia)}` : "—";

function Details({ rows }: { rows: Reading[] }) {
  return <details className="analysis-details"><summary>측정 내역 {rows.length}회</summary>
    {rows.length === 0 ? <p className="muted">해당 기록 없음</p> : [...rows].sort((a,b) => b.date.localeCompare(a.date) || b.slot.localeCompare(a.slot)).map(r =>
      <div className="hist" key={r.id}><span>{fmtDate(r.date)} {SLOT_LABEL[r.slot]}</span><b>{r.sys}/{r.dia}</b>{r.pulse != null && <small>맥박 {r.pulse}</small>}</div>)}
  </details>;
}

export default function AnalysisTab() {
  const { readings, weights, role, syncAnalysis } = useBackend();
  const [range, setRange] = useState<Range>(30);
  const [savedHeight, setSavedHeight] = useState(loadHeight);
  const [height, setHeight] = useState(savedHeight);
  const [message, setMessage] = useState("");
  const [group, setGroup] = useState<"below" | "above" | null>(null);
  const today = todayStr();
  const a = useMemo(() => analyze(readings, weights, range, today), [readings, weights, range, today]);
  const s = a.current, p = a.prior;
  const bmi = a.latest ? bmiOf(a.latest.kg, Number(savedHeight)) : null;
  const ratio = s ? a.below.length / s.count * 100 : 0;
  const first = a.periodWeights[0], last = a.periodWeights[a.periodWeights.length - 1];
  const sufficient = !!s && s.days >= 5;
  const comparable = sufficient && !!p && p.days >= 5;
  const latestSevere = a.lastReading && severe(a.lastReading);
  function saveHeight(e: React.FormEvent) {
    e.preventDefault();
    const cm = Number(height);
    if (!Number.isFinite(cm) || cm < 100 || cm > 250) { setMessage("키를 100~250cm 사이로 입력해 주세요."); return; }
    try { localStorage.setItem(HEIGHT_KEY, String(cm)); setSavedHeight(String(cm)); setMessage("키를 저장했어요."); void syncAnalysis?.({rows:[],height:cm}).catch(()=>setMessage("키 저장 완료 · 드라이브 백업 동기화 실패")); }
    catch { setMessage("이 기기에 저장하지 못했어요."); }
  }
  return <div className="analysis-root">
    <div className="week-head"><Seg<Range> value={range} onChange={v => { setRange(v); setGroup(null); }} options={[{value:7,label:"7일"},{value:30,label:"30일"},{value:90,label:"90일"},{value:"all",label:"전체"}]}/></div>
    {latestSevere && <div className="alert"><b>최근 기록: {a.lastReading!.date} {a.lastReading!.sys}/{a.lastReading!.dia} mmHg</b><br/>현재도 수축기 180 이상 또는 이완기 120 이상이면, 흉통·호흡곤란·마비·언어 또는 시야 이상 등 증상이 있을 때 즉시 119에 연락하세요. 증상이 없으면 1분 이상 쉬고 다시 측정한 뒤 여전히 높다면 즉시 의료진에게 연락하세요.</div>}
    <section className="card">
      <h2>혈압 종합 분석</h2>
      {!s ? <p className="muted">선택한 기간에 측정 기록이 없어요.</p> : <>
        <div className="analysis-metrics"><div><small>평균 혈압 (mmHg)</small><strong>{bpText(s)}</strong></div><div><small>평균 맥박 (bpm)</small><strong>{n(s.pulse)}</strong></div></div>
        <p className="hint">{s.count}회 · {s.days}일 측정 · 맥박 {s.pulseCount}회 기록</p>
        <div className={aboveHome(s) ? "analysis-summary elevated" : "analysis-summary"}>
          <b>{aboveHome(s) ? "가정혈압 평균 기준 이상" : "가정혈압 평균 기준 미만"}</b>
          <p>{aboveHome(s) ? "평균 수축기 135 이상 또는 이완기 85 이상입니다. 기록을 의료진과 검토하세요." : "평균 수축기 135 미만이고 이완기 85 미만입니다. 개인 치료 목표 충족 여부는 의료진과 확인하세요."}</p>
          {!sufficient && <p>측정일이 5일 미만으로 해석에 제한이 있어요.</p>}
          <p>저장된 측정값의 단순 평균이며, 표준화된 진단용 측정과는 다를 수 있어요.</p>
        </div>
        <p className="hint">위험 기준(수축기 180 이상 또는 이완기 120 이상) 기록: {a.severeRows.length}회. {a.severeRows.length > 0 && "과거 기록은 현재 응급 여부를 의미하지 않아요."}</p>
        {a.severeRows.length > 0 && <Details rows={a.severeRows}/>}
      </>}
    </section>
    {s && <>
      <section className="card"><h2>기준별 혈압 분포</h2>
        <div className="analysis-bar" aria-hidden="true"><div style={{width: ratio+"%"}}/><span style={{width: (100-ratio)+"%"}}/></div>
        <div className="analysis-distribution">
          <button aria-pressed={group === "below"} onClick={() => setGroup(group === "below" ? null : "below")}><i className="good"/>135/85 미만 <b>{n(ratio)}%</b><small>{a.below.length}회 · 내역 보기</small></button>
          <button aria-pressed={group === "above"} onClick={() => setGroup(group === "above" ? null : "above")}><i className="high"/>기준 이상 <b>{n(100-ratio)}%</b><small>{a.above.length}회 · 내역 보기</small></button>
        </div>
        {group && <div aria-live="polite">{a[group].length ? [...a[group]].sort((x,y) => y.date.localeCompare(x.date)).map(r => <div className="hist" key={r.id}><span>{fmtDate(r.date)} {SLOT_LABEL[r.slot]}</span><b>{r.sys}/{r.dia}</b></div>) : <p className="muted">해당 기록 없음</p>}</div>}
        <p className="hint">두 수치 모두 기준 미만이어야 미만으로 집계합니다.</p>
      </section>
      <section className="card"><h2>기간별 변화</h2>
        {range === "all" ? <p className="muted">이전 동일 기간 비교는 7·30·90일을 선택해 주세요.</p> : p ? <>
          <div className="analysis-metrics"><div><small>수축기 변화</small><strong>{delta(s.sys-p.sys)}</strong><small>mmHg</small></div><div><small>이완기 변화</small><strong>{delta(s.dia-p.dia)}</strong><small>mmHg</small></div></div>
          <p className="hint">이전 {range}일 {p.days}일·{p.count}회 → 최근 {range}일 {s.days}일·{s.count}회</p>
          <p>{comparable ? "이전 기간 대비 평균값의 차이입니다. 측정 빈도·조건 차이로 변할 수 있어 개선 또는 악화로 단정할 수 없어요." : "각 기간에 5일 이상 측정되기 전에는 변화 방향을 해석하기 어려워요."}</p>
        </> : <p className="muted">이전 동일 기간에 기록이 없어요.</p>}
      </section>
      <section className="card"><h2>시간대별 평균</h2>
        {[["아침",a.morning],["저녁",a.evening]].map(([label,v]) => {
          const st = typeof v === "object" ? v : null;
          return <div className="avg" key={String(label)}><span>{String(label)}</span><b>{bpText(st)}</b><span className="muted">{st?.count ?? 0}회</span></div>;
        })}
        {a.morning && a.evening && <p className="hint">아침 − 저녁: {delta(a.morning.sys-a.evening.sys)} / {delta(a.morning.dia-a.evening.dia)} mmHg. 측정 시간대별 단순 평균 차이이며 일중 변동 진단이 아닙니다.</p>}
      </section>
      <section className="card"><h2>혈압 변동성 · 맥박</h2><table className="mini"><thead><tr><th>지표</th><th>최저~최고</th><th>표준편차</th></tr></thead><tbody>
        <tr><td>수축기</td><td>{s.sysMin}~{s.sysMax}</td><td>{n(s.sysSD)}</td></tr>
        <tr><td>이완기</td><td>{s.diaMin}~{s.diaMax}</td><td>{n(s.diaSD)}</td></tr>
        <tr><td>맥박</td><td>{s.pulseMin === null ? "—" : `${s.pulseMin}~${s.pulseMax}`}</td><td>—</td></tr>
        </tbody></table>
        <p className="hint">표준편차는 측정값의 퍼짐 정도이며 2회 이상일 때 계산합니다. 맥박은 측정 시 안정 상태인지 확인할 수 없어 진단하지 않습니다.</p>
        {s.pulse !== null && (s.pulse < 60 || s.pulse > 100) && <p>평균 맥박이 일반적인 성인 안정 시 참고 범위(60~100 bpm) 밖입니다. 활동·약물 영향을 고려해 의료진에게 문의하세요.</p>}
      </section>
    </>}
    <section className="card"><h2>신체 지표</h2>
      <form onSubmit={saveHeight}><label className="field"><span>키 (cm)</span><div className="row gap"><input inputMode="decimal" value={height} onChange={e=>{setHeight(e.target.value);setMessage("");}} placeholder="키 입력" aria-label="키(cm)"/><button type="submit" className="btn primary">저장</button></div></label></form>
      {message && <p role="status" className="hint">{message}</p>}
      <div className="analysis-metrics"><div><small>최근 체중</small><strong>{a.latest ? a.latest.kg+" kg" : "—"}</strong><small>{a.latest ? a.latest.date : "체중 기록 없음"}</small></div><div><small>성인 BMI (kg/m²)</small><strong>{bmi ? n(bmi.value) : "—"}</strong><small>{bmi?.label ?? "키와 체중 필요"}</small></div></div>
      {first && last && first.date !== last.date && <p>선택 기간 체중: {first.kg} → {last.kg} kg ({delta(last.kg-first.kg)} kg)</p>}
      <p className="hint">키는 기존 드라이브 백업에 포함되며 BMI는 선택 기간과 관계없이 최근 체중으로 계산해요. 한국 성인 BMI 분류이며 체성분, 임신 여부 등은 반영하지 못합니다.</p>
    </section>
    <section className="card"><h2>체중과 혈압의 관계</h2>
      {a.correlation.sys === null && a.correlation.dia === null ? <p className="muted">비교 가능한 주 {a.correlation.count}개. 체중 변화가 있고 혈압을 3일 이상 측정한 완전한 주가 8개 이상이어야 상관계수를 표시합니다. 90일 또는 전체를 선택해 보세요.</p> : <>
        <div className="analysis-metrics"><div><small>수축기 상관계수</small><strong>{a.correlation.sys?.toFixed(2) ?? "—"}</strong></div><div><small>이완기 상관계수</small><strong>{a.correlation.dia?.toFixed(2) ?? "—"}</strong></div></div>
        <p className="hint">{a.correlation.count}주 기준. +1에 가까우면 같은 방향, -1에 가까우면 반대 방향, 0에 가까우면 선형 관련성이 약합니다.</p>
        <details><summary>비교에 사용한 주별 기록</summary><table className="mini"><thead><tr><th>주 시작</th><th>체중</th><th>혈압 평균</th></tr></thead><tbody>{a.pairs.map(v=><tr key={v.week}><td>{v.week}</td><td>{v.weight}kg</td><td>{bpText(v)}</td></tr>)}</tbody></table></details>
      </>}
      <p className="hint">통계적 연관성만 표시하며 약물, 활동, 측정 조건 등은 보정하지 않으므로 인과관계나 치료 효과를 의미하지 않습니다.</p>
    </section>
    {role === "edit" && <GoalCard rows={a.rows}/>}
    <LifestyleCard range={range}/>
    <section className="card"><h2>분석 기준 및 안내</h2><p className="hint">성인 가정혈압 기록을 요약하며 진단, 위험도 예측 및 약 변경을 위한 기능이 아닙니다. 개인 목표는 의료진과 상의하세요.</p><ul className="plain"><li><a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC9930285/" target="_blank" rel="noreferrer">대한고혈압학회 2022 진료지침</a></li><li><a href="https://general.kosso.or.kr/html/user/core/view/reaction/main/kosso/inc/data/guideline2022_vol8.pdf" target="_blank" rel="noreferrer">대한비만학회 2022 진료지침</a></li><li><a href="https://www.heart.org/en/health-topics/high-blood-pressure/understanding-blood-pressure-readings/when-to-call-911-for-high-blood-pressure/" target="_blank" rel="noreferrer">미국심장협회 혈압 응급 안내</a></li><li><a href="https://www.heart.org/en/health-topics/arrhythmia/about-arrhythmia/tachycardia--fast-heart-rate" target="_blank" rel="noreferrer">미국심장협회 안정 시 맥박 안내</a></li></ul></section>
  </div>;
}
