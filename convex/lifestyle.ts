import { mutation } from "./_generated/server";
import { v } from "convex/values";
import { roleOf } from "./roles";

export const sync = mutation({
  args: {
    code: v.string(),
    rows: v.array(v.object({date:v.string(),sleep:v.optional(v.number()),steps:v.optional(v.number()),workouts:v.optional(v.number())})),
    height:v.optional(v.number()),
    goal:v.optional(v.union(v.null(),v.object({sys:v.number(),dia:v.number()}))),
  },
  handler: async(ctx,{code,rows,height,goal})=>{
    if(roleOf(code)!=="edit") throw Error("권한이 없습니다");
    if(rows.length>400)throw Error("한 번에 400일 이내");
    for(const row of rows){
      if(!/^\d{4}-\d{2}-\d{2}$/.test(row.date)||Number.isNaN(Date.parse(row.date))) throw Error("날짜 오류");
      for(const [value,max] of [[row.sleep,1440],[row.steps,200000],[row.workouts,1440]] as const)if(value!==undefined&&(!Number.isFinite(value)||value<0||value>max))throw Error("건강 수치 오류");
      const old=await ctx.db.query("lifestyle").withIndex("by_date",q=>q.eq("date",row.date)).first();
      if(old){
        const patch={...Object.fromEntries(Object.entries(row).filter(([k,v])=>k!=="date"&&v!==undefined&&old[k as "sleep"|"steps"|"workouts"]!==v))};
        if(Object.keys(patch).length)await ctx.db.patch(old._id,patch);
      }else await ctx.db.insert("lifestyle",row);
    }
    if(height!==undefined&&(!Number.isFinite(height)||height<100||height>250))throw Error("키 오류");
    if(goal&&(!Number.isInteger(goal.sys)||!Number.isInteger(goal.dia)||goal.sys<60||goal.sys>179||goal.dia<30||goal.dia>119||goal.sys<=goal.dia))throw Error("목표 혈압 오류");
    if(height!==undefined||goal!==undefined){
      const old=await ctx.db.query("analysisProfile").first();
      const patch={...(height!==undefined?{height}:{}),...(goal!==undefined?{goal}: {})};
      if(old)await ctx.db.patch(old._id,patch);
      else await ctx.db.insert("analysisProfile",patch);
    }
  },
});
