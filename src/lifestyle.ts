import { addDays, todayStr, type Reading } from "./bp";
import { stats, pearson } from "./analysis";

export type Metric = "sleep" | "steps" | "workouts";
export type DayValues = Record<string, number>;
export type Lifestyle = { sleep: DayValues; steps: DayValues; workouts: DayValues; updated: string };
export type Interval = { startDate: string; endDate: string };
type Sample = Interval & { value: number; unit: string };
const KEY = "bp.lifestyle.v1";
export const METRICS: Metric[] = ["sleep", "steps", "workouts"];
export const LABEL: Record<Metric,string> = { sleep: "수면 세션", steps: "걸음 수", workouts: "운동 세션" };
export const emptyLifestyle = (): Lifestyle => ({ sleep:{},steps:{},workouts:{},updated:"" });
export function readLifestyle(): Lifestyle {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!raw) return emptyLifestyle();
    const result = emptyLifestyle();
    for (const m of METRICS) for (const [d,v] of Object.entries(raw[m] || {})) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(d) && typeof v === "number" && Number.isFinite(v) && v >= 0) result[m][d]=v;
    }
    result.updated = typeof raw.updated === "string" ? raw.updated : "";
    return result;
  } catch { return emptyLifestyle(); }
}
export function saveLifestyle(data: Lifestyle) { localStorage.setItem(KEY,JSON.stringify(data)); }
const dateKST = (ms: number) => todayStr(new Date(ms));
const midnight = (d:string) => Date.parse(d+"T00:00:00+09:00");
function unionMinutes(intervals: [number,number][]) {
  const sorted = [...intervals].sort((a,b)=>a[0]-b[0]); let total=0, end=-Infinity;
  for (const [s,e] of sorted) { if(e>end) { total+=e-Math.max(s,end); end=e; } }
  return Math.round(total/60000);
}
/** Sleep session duration (not sleep stages). Group overnight sessions by wake date, union overlaps. */
export function sleepByWake(samples: Interval[]): DayValues {
  const groups: Record<string,[number,number][]> = {};
  for(const s of samples) {
    const start=Date.parse(s.startDate), end=Date.parse(s.endDate);
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end-start>24*3600000) continue;
    const day=dateKST(end);
    // Only prev-evening/overnight to before noon; no naps or afternoon sessions.
    if (end > midnight(day)+12*3600000 || start < midnight(addDays(day,-1))+18*3600000) continue;
    (groups[day]??=[]).push([start,end]);
  }
  return Object.fromEntries(Object.entries(groups).map(([d,vs])=>[d,unionMinutes(vs)]));
}
/** Split recorded exercise sessions across KST days; merge overlaps to avoid duplicate minutes. */
export function workoutByDay(samples: Interval[]): DayValues {
  const groups: Record<string,[number,number][]> = {};
  for(const s of samples) {
    const start=Date.parse(s.startDate), end=Date.parse(s.endDate);
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end-start>48*3600000) continue;
    for(let d=dateKST(start); midnight(d)<end; d=addDays(d,1)){
      (groups[d]??=[]).push([Math.max(start,midnight(d)),Math.min(end,midnight(addDays(d,1)))]);
    }
  }
  return Object.fromEntries(Object.entries(groups).map(([d,vs])=>[d,unionMinutes(vs)]));
}
export function stepsByDay(samples: Sample[]): DayValues {
  return Object.fromEntries(samples.filter(s=>s.unit==="count"&&Number.isFinite(s.value)&&s.value>=0&&Number.isFinite(Date.parse(s.startDate))).map(s=>[dateKST(Date.parse(s.startDate)),s.value]));
}
interface HealthPlugin {
  isAvailable(): Promise<{available:boolean}>;
  requestAuthorization(o:{read:Metric[];write:never[]}):Promise<{readAuthorized:Metric[]}>;
  checkAuthorization(o:{read:Metric[];write:never[]}):Promise<{readAuthorized:Metric[]}>;
  readSamples(o:{dataType:"sleep";startDate:string;endDate:string;limit:number;ascending:boolean}):Promise<{samples:Interval[]}>;
  queryAggregated(o:{dataType:"steps";startDate:string;endDate:string;bucket:"day";aggregation:"sum"}):Promise<{samples:Sample[]}>;
  queryWorkouts(o:{startDate:string;endDate:string;limit:number;ascending:boolean;anchor?:string}):Promise<{workouts:Interval[];anchor?:string}>;
}
function plugin(): HealthPlugin | null {
  const c=(window as unknown as {Capacitor?:{isNativePlatform?:()=>boolean;Plugins?:{Health?:HealthPlugin}}}).Capacitor;
  return c?.isNativePlatform?.() ? c.Plugins?.Health ?? null : null;
}
export const lifestyleSupported=()=>!!plugin();
/** Explicit read-only consent first, afterward only check permission, on tab visit. Retain older days locally. */
export async function syncLifestyle(previous:Lifestyle, prompt:boolean, hp=plugin(), now=new Date()) {
  if(!hp || !(await hp.isAvailable()).available) throw Error("헬스 커넥트를 사용할 수 없어요.");
  const options={read:METRICS,write:[] as never[]};
  const auth=await (prompt?hp.requestAuthorization(options):hp.checkAuthorization(options));
  const today=todayStr(now), from=addDays(today,-28);
  const startDate=new Date(midnight(addDays(from,-1))).toISOString();
  const endDate=now.toISOString(), completeEnd=new Date(midnight(today)).toISOString();
  const result:Lifestyle={...previous,updated:now.toISOString()};
  const messages:string[]=[];
  for(const m of METRICS){
    if(!auth.readAuthorized.includes(m)) { result[m]={}; messages.push(LABEL[m]+" 권한 없음"); continue; }
    try{
      let data:DayValues;
      if(m==="steps") data=stepsByDay((await hp.queryAggregated({dataType:"steps",startDate:new Date(midnight(from)).toISOString(),endDate:completeEnd,bucket:"day",aggregation:"sum"})).samples);
      else if(m==="sleep") {
        const samples=(await hp.readSamples({dataType:"sleep",startDate,endDate,limit:1000,ascending:true})).samples;
        if(samples.length>=1000) throw Error("수면 기록 조회 한도");
        data=sleepByWake(samples);
      } else {
        const samples:Interval[]=[]; let anchor:string|undefined; let pages=0;
        do { const page=await hp.queryWorkouts({startDate,endDate:completeEnd,limit:100,ascending:true,anchor}); samples.push(...page.workouts); anchor=page.anchor; if(++pages>20)throw Error("운동 기록 조회 한도"); } while(anchor);
        data=workoutByDay(samples);
      }
      const upper=m==="sleep"?today:addDays(today,-1);
      const old=Object.fromEntries(Object.entries(previous[m]).filter(([d])=>d<from));
      result[m]={...old,...Object.fromEntries(Object.entries(data).filter(([d])=>d>=from&&d<=upper))};
      messages.push(LABEL[m]+" "+Object.keys(data).filter(d=>d>=from&&d<=upper).length+"일");
    }catch {messages.push(LABEL[m]+" 가져오기 실패 (기존 기록 유지)");}
  }
  return {result,messages};
}
export function lifestyleStats(data:Lifestyle, rows:Reading[], from:string, to:string){
  const morning=rows.filter(r=>r.slot==="morning"&&r.date>=from&&r.date<=to&&Number.isFinite(r.sys)&&Number.isFinite(r.dia)&&r.sys>r.dia&&r.dia>0);
  return METRICS.map(metric=>{
    const items=Object.entries(data[metric]).filter(([d])=>d>=from&&d<=to).sort(([a],[b])=>a.localeCompare(b));
    const pairs=morning.flatMap(r=>{
      const d=metric==="sleep"?r.date:addDays(r.date,-1);
      const value=data[metric][d]; return typeof value==="number"?[{date:r.date,value,sys:r.sys,dia:r.dia}]:[];
    });
    return {metric,items, average:items.length?items.reduce((s,[,v])=>s+v,0)/items.length:null,pairs,
      sys:pearson(pairs.map(p=>p.value),pairs.map(p=>p.sys)),dia:pearson(pairs.map(p=>p.value),pairs.map(p=>p.dia))};
  });
}
export type Goal={sys:number;dia:number};
const GOAL_KEY="bp.personal.goal.v1";
export function validGoal(sys:number,dia:number):boolean { return Number.isInteger(sys)&&Number.isInteger(dia)&&sys>=60&&sys<=179&&dia>=30&&dia<=119&&sys>dia; }
export function readGoal():Goal|null { try{const g=JSON.parse(localStorage.getItem(GOAL_KEY)||"null");return g&&validGoal(g.sys,g.dia)?g:null;}catch{return null;} }
export function saveGoal(g:Goal|null){if(g) localStorage.setItem(GOAL_KEY,JSON.stringify(g));else localStorage.removeItem(GOAL_KEY);}
export function goalResult(rows:Reading[],g:Goal) { const valid=rows.filter(r=>Number.isFinite(r.sys)&&Number.isFinite(r.dia)&&r.sys>r.dia&&r.dia>0); const reached=valid.filter(r=>r.sys<=g.sys&&r.dia<=g.dia);return {reached,count:valid.length,rate:valid.length?100*reached.length/valid.length:null}; }
export function monthlyStats(rows:Reading[], month:string,today=todayStr()){
  const [y,m]=month.split("-").map(Number);
  const first=month+"-01", last=addDays(new Date(Date.UTC(y,m,1)).toISOString().slice(0,10),-1);
  const priorMonth=new Date(Date.UTC(y,m-2,1)).toISOString().slice(0,7);
  const end=last>today?today:last;
  const prevLast=addDays(first,-1);
  const priorEnd=month===today.slice(0,7)?[priorMonth+"-"+today.slice(8,10),prevLast].sort()[0]:prevLast;
  const valid=rows.filter(r=>Number.isFinite(r.sys)&&Number.isFinite(r.dia)&&r.sys>r.dia&&r.dia>0);
  const current=valid.filter(r=>r.date>=first&&r.date<=end);
  const prior=valid.filter(r=>r.date>=priorMonth+"-01"&&r.date<=priorEnd);
  return {first,end,current,prior,stats:stats(current),priorStats:stats(prior),priorEnd};
}

// Back up daily totals only, never raw sessions, device IDs, or sources.
export function backupRows(data:Lifestyle){
  const days=[...new Set(METRICS.flatMap(m=>Object.keys(data[m])))].sort().slice(-400);
  return days.map(date=>({date,...Object.fromEntries(METRICS.flatMap(m=>typeof data[m][date]==="number"?[[m,data[m][date]]]:[]))}));
}
export function readHeight():number|undefined {
 try {const n=Number(localStorage.getItem("bp.analysis.height.v1"));return Number.isFinite(n)&&n>=100&&n<=250?n:undefined;}catch{return undefined;}
}
