import {useState} from "react";
import {useBackend} from "./backend";
import {todayStr} from "./bp";
import {aboveHome,bmiOf} from "./analysis";
import {goalResult,LABEL,lifestyleStats,monthlyStats,readGoal,readHeight,readLifestyle} from "./lifestyle";
export default function MonthlyReport(){
 const {readings,weights,role}=useBackend();
 const today=todayStr();
 const [month,setMonth]=useState(today.slice(0,7));
 const [include,setInclude]=useState(false);
 const m=monthlyStats(readings,month,today);
 const s=m.stats,p=m.priorStats;
 const ws=weights.filter(w=>w.date>=m.first&&w.date<=m.end).sort((a,b)=>a.date.localeCompare(b.date));
 const weight=ws[ws.length-1];
 const goal=role==="edit"?readGoal():null;
 const g=goal?goalResult(m.current,goal):null;
 const bmi=weight&&role==="edit"?bmiOf(weight.kg,readHeight()??0):null;
 const life=role==="edit"?lifestyleStats(readLifestyle(),readings,m.first,m.end):[];
 const fmt=(v:number|null)=>v===null?"—":v.toFixed(1);
 const d=(v:number)=> (v>0?"+":"")+v.toFixed(1);
 return <section className={"card monthly-report"+(include?"":" no-print")}>
 <h2>월간 건강 리포트</h2>
 <label className="field no-print"><span>조회 월</span><input type="month" className="text" value={month} max={today.slice(0,7)} onChange={e=>{if(/^\d{4}-\d{2}$/.test(e.target.value)&&e.target.value<=today.slice(0,7))setMonth(e.target.value);}}/></label>
 <p className="hint">{m.first} ~ {m.end} · {s?.days??0}일 / {s?.count??0}회 측정</p>
 {s?<><div className="avg"><span>평균 혈압</span><b>{fmt(s.sys)}/{fmt(s.dia)}</b><span className="muted">mmHg</span></div>
 <div className="avg"><span>135/85 미만</span><b>{fmt(100*m.current.filter(r=>!aboveHome(r)).length/s.count)}%</b></div>
 <div className="avg"><span>평균 맥박</span><b>{fmt(s.pulse)}</b></div>
 {p?<p className="hint">이전 월 비교(종료일 {m.priorEnd}, {p.days}일 기록): {d(s.sys-p.sys)}/{d(s.dia-p.dia)} mmHg. {s.days<5||p.days<5?"측정일 부족으로 해석에 제한이 있습니다.":"측정 조건이 다를 수 있어 단순 평균 차이만 표시합니다."}</p>:<p className="hint">이전 월 비교 기록 없음.</p>}
 {g&&goal&&<p className="hint">개인 목표 {goal.sys}/{goal.dia} 이하: {fmt(g.rate)}% ({g.reached.length}/{g.count}회)</p>}
 </>:<p className="muted">혈압 기록 없음</p>}
 {weight&&<p>최근 월 기록 체중 {weight.kg}kg{ws.length>1?" · 첫 기록 대비 "+d(weight.kg-ws[0].kg)+"kg":""}{bmi?" · BMI "+fmt(bmi.value):""}</p>}
 {life.map(v=><div className="avg" key={v.metric}><span>{LABEL[v.metric]} 평균</span><b>{v.average===null?"—":v.metric==="steps"?Math.round(v.average).toLocaleString()+"보":v.metric==="sleep"?fmt(v.average/60)+"시간":fmt(v.average)+"분"}</b><span className="muted">{v.items.length}일 기록</span></div>)}
 <p className="hint">진단이 아닌 저장된 기록 요약입니다. 생활습관은 기록된 날의 평균이며 수면은 세션 길이입니다.</p>
 <label className="check no-print"><input type="checkbox" checked={include} onChange={e=>setInclude(e.target.checked)}/> 진료용 PDF에 월간 건강 분석 포함</label>
 </section>;
}
