import { useState } from "react";
import { useBackend } from "./backend";

export default function BackupNowCard() {
  const { backupNow, role } = useBackend();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  if (!backupNow || role !== "edit") return null;

  async function run() {
    setBusy(true);
    setMsg("");
    try {
      await backupNow!();
      setMsg("구글 드라이브의 '혈압노트 기록' 시트를 갱신했어요. (분석 탭 포함)");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "저장하지 못했어요");
    }
    setBusy(false);
  }

  return (
    <section className="card">
      <h2>드라이브 엑셀 저장</h2>
      <p className="muted">매일 새벽 3시에 자동으로 저장돼요. 지금 바로 갱신하려면 눌러 주세요.</p>
      <button className="btn wide" disabled={busy} onClick={() => void run()}>
        {busy ? "저장 중… (20초쯤 걸려요)" : "지금 드라이브에 저장"}
      </button>
      {msg && <p className="hint">{msg}</p>}
    </section>
  );
}
