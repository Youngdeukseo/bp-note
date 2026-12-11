import { useMemo } from "react";
import { useBackend } from "./backend";
import { SLOT_LABEL, average, classify, fmtDate, sortDesc } from "./bp";

// 대한고혈압학회 분류 (수축기·이완기 중 높은 쪽 기준)
const LEVELS: { key: string; label: string; range: string }[] = [
  { key: "ok", label: "정상", range: "120/80 미만" },
  { key: "elev", label: "주의 혈압", range: "수축기 120~129 (이완기 80 미만)" },
  { key: "pre", label: "고혈압 전단계", range: "130~139 또는 80~89" },
  { key: "s1", label: "고혈압 1기", range: "140~159 또는 90~99" },
  { key: "s2", label: "고혈압 2기", range: "160 이상 또는 100 이상" },
  { key: "crisis", label: "위험 수준", range: "180 이상 또는 120 이상" },
];

export default function StageCard() {
  const { readings } = useBackend();
  const latest = useMemo(() => sortDesc(readings)[0], [readings]);
  const avg = useMemo(() => average(readings, 7), [readings]);
  if (!latest) return null;

  const ls = classify(latest.sys, latest.dia);
  const as = avg ? classify(avg.sys, avg.dia) : null;

  return (
    <section className="card stage-card" style={{ borderColor: ls.color }}>
      <div className="stage-top">
        <div>
          <div className="muted">
            가장 최근 · {fmtDate(latest.date)} {SLOT_LABEL[latest.slot]}
          </div>
          <div className="stage-val">
            {latest.sys}/{latest.dia}
          </div>
        </div>
        <div className="stage-name" style={{ color: ls.color, background: ls.bg }}>
          {ls.label}
        </div>
      </div>
      {avg && as && (
        <div className="stage-avg">
          최근 7일 평균 <b>{avg.sys}/{avg.dia}</b> →{" "}
          <span className="chip" style={{ color: as.color, background: as.bg }}>
            {as.label}
          </span>
        </div>
      )}
      <ul className="stage-list">
        {LEVELS.map((l) => {
          const mine = l.key === ls.key;
          const avgHere = as?.key === l.key;
          return (
            <li key={l.key} className={mine ? "on" : ""}>
              <span>
                {l.label}
                {mine && <em> ◀ 최근 기록</em>}
                {avgHere && !mine && <em> ◀ 7일 평균</em>}
              </span>
              <span className="muted">{l.range}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
