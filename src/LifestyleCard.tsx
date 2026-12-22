import {useEffect,useRef,useState} from "react";
import {useBackend} from "./backend";
import {addDays,todayStr,type Reading} from "./bp";
import type {Range} from "./analysis";
import {backupRows,goalResult,LABEL,lifestyleStats,lifestyleSupported,readGoal,readHeight,readLifestyle,saveGoal,saveLifestyle,syncLifestyle,validGoal} from "./lifestyle";

export function GoalCard({rows}:{rows:Reading[]}){
 const {syncAnalysis}=useBackend();
 const [goal,setGoal]=useState(readGoal);
 const [sys,setSys]=useState(goal?String(goal.sys):"");
 const [dia,setDia]=useState(goal?String(goal.dia):"");
 const [message,setMessage]=useState("");
 const result=goal?goalResult(rows,goal):null;
 return <section className="card"><h2>개인 목표 혈압</h2><p className="hint">담당 의료진과 합의한 목표값을 입력하세요. 일반 가정혈압 기준과는 별개입니다.</p>
 <form onSubmit={e=>{e.preventDefault();const s=Number(sys),d=Number(dia);if(!validGoal(s,d)){setMessage("수축기 60~179, 이완기 30~119 범위의 정수로 확인하세요.");return;}try{saveGoal({sys:s,dia:d});setGoal({sys:s,dia:d});setMessage("저장했어요.");void syncAnalysis?.({rows:[],goal:{sys:s,dia:d}}).catch(()=>setMessage("기기 저장 완료 · 드라이브 백업 동기화 실패"));}catch{setMessage("저장하지 못했어요.");}}}>
 <div className="inputs goal-input"><label><span>수축기 이하</span><input inputMode="numeric" value={sys} onChange={e=>setSys(e.target.value)} aria-label="목표 수축기"/></label><label><span>이완기 이하</span><input inputMode="numeric" value={dia} onChange={e=>setDia(e.target.value)} aria-label="목표 이완기"/></label><button className="btn primary" type="submit">저장</button></div></form>
 {goal&&<><div className="avg"><b>{goal.sys}/{goal.dia} 이하</b><span className="muted">목표 달성 {result?.rate==null?"—":result.rate.toFixed(1)+"%"} ({result?.reached.length}/{result?.count}회)</span></div><details><summary>달성 기록 보기</summary>{result?.reached.map(r=><div className="hist" key={r.id}>{r.date} {r.slot==="morning"?"아침":"저녁"} <b>{r.sys}/{r.dia}</b></div>)}</details><button className="link" type="button" onClick={()=>{try{saveGoal(null);setGoal(null);setSys("");setDia("");setMessage("목표 해제");void syncAnalysis?.({rows:[],goal:null}).catch(()=>setMessage("기기 목표 해제 · 백업 동기화 실패"));}catch{setMessage("해제 실패");}}}>목표 해제</button></>}
 {message&&<p role="status" className="hint">{message}</p>}</section>;
}
const format=(v:number|null,m:string)=>v===null?"—":m==="steps"?Math.round(v).toLocaleString()+"보":m==="sleep"?(v/60).toFixed(1)+"시간":Math.round(v)+"분";
export default function LifestyleCard({range}:{range:Range}){
 const {readings,role,syncAnalysis,backupNow}=useBackend();
 const [data,setData]=useState(readLifestyle);
 const [message,setMessage]=useState("");
 const [busy,setBusy]=useState(false);
 const running=useRef(false);
 const supported=lifestyleSupported();
 const today=todayStr(),from=range==="all"?"":addDays(today,1-range);
 async function run(prompt:boolean){
   if(running.current)return;running.current=true;setBusy(true);
   try{const {result,messages}=await syncLifestyle(readLifestyle(),prompt);saveLifestyle(result);setData(result);setMessage(messages.join(" · "));
     if(syncAnalysis){try{await syncAnalysis({rows:backupRows(result),height:readHeight(),goal:readGoal()??undefined});setMessage(messages.join(" · ")+" · 드라이브 백업 대기");}catch{setMessage(messages.join(" · ")+" · 드라이브 백업 동기화 실패");}}}
   catch{setMessage("동기화하지 못했어요. 권한과 연결 상태를 확인해 주세요.");}
   finally{running.current=false;setBusy(false);}
 }
 useEffect(()=>{ if(role==="edit"&&supported&&readLifestyle().updated)void run(false); },[role,supported]);
 if(role!=="edit")return null;
 const summaries=lifestyleStats(data,readings,from,today);
 return <section className="card"><h2>생활습관 분석</h2>
 <p className="hint">삼성헬스에서 헬스 커넥트에 공유한 수면 세션·걸음 수·운동 세션을 읽기 전용으로 가져옵니다. 최초 권한 승인 후 분석 탭을 열 때 갱신합니다. 일별 합계만 기존 드라이브 백업에 포함하며 원본 세션은 전송하지 않아요.</p>
 {supported?<button className="btn wide" disabled={busy} onClick={()=>void run(true)}>{busy?"동기화 중…":"헬스 커넥트 생활습관 동기화"}</button>:<p className="muted">스마트폰 APK에서 연동할 수 있어요.</p>}
 {syncAnalysis&&backupNow&&<button className="btn wide ghost" disabled={busy} onClick={async()=>{setBusy(true);try{await syncAnalysis({rows:backupRows(readLifestyle()),height:readHeight(),goal:readGoal()??undefined});await backupNow();setMessage("드라이브 백업 전송 완료.");}catch{setMessage("드라이브 백업 전송 실패.");}finally{setBusy(false);}}}>지금 드라이브에 저장</button>}
 {message&&<p role="status" className="hint">{message}</p>}
 {data.updated&&<p className="hint">마지막 동기화 시도: {new Date(data.updated).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"})}</p>}
 <div className="analysis-metrics lifestyle-metrics">{summaries.map(s=><div key={s.metric}><small>{LABEL[s.metric]} 평균</small><strong>{format(s.average,s.metric)}</strong><small>{s.items.length}일 기록</small></div>)}</div>
 {summaries.map(s=><details key={s.metric}><summary>{LABEL[s.metric]} · 상세 / 다음 아침 혈압 비교</summary>
 <p className="hint">{s.metric==="sleep"?"전날 저녁~당일 오전 종료 세션과 당일 아침 혈압": "전날 기록과 다음 날 아침 혈압"} · {s.pairs.length}개 대응 기록. {s.sys===null&&s.dia===null?"8개 이상 및 수치 변화가 있어야 상관계수를 표시해요.":`상관계수 수축기 ${s.sys?.toFixed(2)??"—"} / 이완기 ${s.dia?.toFixed(2)??"—"}`}</p>
 <table className="mini"><thead><tr><th>기록일</th><th>값</th><th>비교 아침 혈압</th></tr></thead><tbody>{[...s.items].reverse().map(([d,v])=>{const p=s.pairs.find(p=>p.date===(s.metric==="sleep"?d:addDays(d,1)));return <tr key={d}><td>{d}</td><td>{format(v,s.metric)}</td><td>{p?`${p.sys}/${p.dia}`:"—"}</td></tr>;})}</tbody></table>
 </details>)}
 <p className="hint">수면은 실제 수면 단계가 아닌 세션 길이입니다. 운동은 기록된 세션이 있는 날의 평균이며 기록 없는 날은 0으로 간주하지 않아요. 당일 걸음·운동은 하루가 끝난 뒤 표시합니다. 측정 전후 정확한 순서는 확인할 수 없고 상관관계는 인과관계가 아닙니다.</p>
 </section>;
}
