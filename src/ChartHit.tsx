/** Transparent keyboard/touch hit area: select the nearest recorded x-coordinate. */
export default function ChartHit({xs,labels,left,right,top,bottom,selected,onPick}:{xs:number[];labels:string[];left:number;right:number;top:number;bottom:number;selected:number|null;onPick:(i:number)=>void}){
 return <>{xs.map((x,i)=>{
  const l=i===0?left:(xs[i-1]+x)/2,r=i===xs.length-1?right:(xs[i+1]+x)/2;
  return <g key={i}>{selected===i&&<line x1={x} x2={x} y1={top} y2={bottom} stroke="#0f766e" strokeDasharray="3 3" pointerEvents="none"/>}<rect className="chart-hit" x={l} y={top} width={Math.max(0,r-l)} height={bottom-top} role="button" tabIndex={0} aria-label={labels[i]} onClick={()=>onPick(i)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onPick(i);}}}/></g>
 })}</>;
}
