import { useState } from "react";
import { useBackend } from "./backend";
import { healthSupported, planImport, readBloodPressure } from "./healthimport";

export default function HealthImportCard() {
  const { readings, save, role } = useBackend();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [days, setDays] = useState(30);
  const supported = healthSupported();

  async function run() {
    setBusy(true);
    setMsg("");
    const { samples, error } = await readBloodPressure(days);
    if (error) {
      setBusy(false);
      setMsg(error);
      return;
    }
    if (samples.length === 0) {
      setBusy(false);
      setMsg("헬스 커넥트에 혈압 기록이 없어요. OMRON connect에서 헬스 커넥트 내보내기를 켜고 동기화한 뒤 다시 눌러 주세요.");
      return;
    }
    const plan = planImport(samples, readings);
    let ok = 0;
    try {
      for (const r of plan.add) {
        await save(r);
        ok++;
      }
    } catch (e) {
      setBusy(false);
      setMsg(`${ok}건 저장 후 멈췄어요: ${e instanceof Error ? e.message : String(e)}`);
      return;
    }
    setBusy(false);
    const parts = [`새 기록 ${ok}건을 가져왔어요.`];
    if (plan.skippedExisting) parts.push(`이미 기록이 있는 ${plan.skippedExisting}칸은 그대로 뒀어요.`);
    if (plan.invalid) parts.push(`수치가 이상한 ${plan.invalid}건은 제외했어요.`);
    setMsg(parts.join(" "));
  }

  return (
    <section className="card">
      <h2>혈압계 기록 가져오기</h2>
      {!supported ? (
        <p className="muted">OMRON connect·삼성헬스에 쌓인 혈압을 가져오는 기능은 휴대폰에 설치한 앱(APK)에서 쓸 수 있어요.</p>
      ) : role !== "edit" ? (
        <p className="muted">기록 모드에서만 가져올 수 있어요.</p>
      ) : (
        <>
          <p className="muted">헬스 커넥트에 저장된 혈압을 가져와요. 정오 전은 아침, 이후는 저녁 칸에 넣고, 이미 입력한 칸은 바꾸지 않아요.</p>
          <label className="row between remind-row">
            <span>가져올 기간</span>
            <select value={days} onChange={(e) => setDays(Number(e.target.value))} disabled={busy}>
              <option value={7}>최근 7일</option>
              <option value={30}>최근 30일</option>
            </select>
          </label>
          <button className="btn wide" disabled={busy} onClick={() => void run()}>
            {busy ? "가져오는 중…" : "헬스 커넥트에서 가져오기"}
          </button>
        </>
      )}
      {msg && <p className="hint">{msg}</p>}
    </section>
  );
}
