// 헬스 커넥트(OMRON connect·삼성헬스가 내보낸 혈압)를 읽어 혈압노트 기록으로 바꾼다 — APK 안에서만 동작
import type { NewReading } from "./backend";
import type { Reading, Slot } from "./bp";

export interface HCSample {
  startDate: string; // ISO 8601
  systolic?: number;
  diastolic?: number;
  sourceName?: string;
}

interface HealthPlugin {
  isAvailable: () => Promise<{ available: boolean; reason?: string }>;
  requestAuthorization: (o: { read: string[]; write: string[] }) => Promise<{ readAuthorized?: string[]; readDenied?: string[] }>;
  checkAuthorization: (o: { read: string[]; write: string[] }) => Promise<{ readAuthorized?: string[]; readDenied?: string[] }>;
  readSamples: (o: { dataType: string; startDate: string; endDate: string; limit: number; ascending: boolean }) => Promise<{ samples: HCSample[] }>;
}

function plugin(): HealthPlugin | null {
  const c = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: { Health?: HealthPlugin } } }).Capacitor;
  if (!c?.isNativePlatform?.()) return null;
  return c.Plugins?.Health ?? null;
}
export const healthSupported = () => plugin() !== null;

/** 한국 시간 기준 날짜(YYYY-MM-DD)와 시(0~23) */
function kst(iso: string): { date: string; hour: number } | null {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return null;
  const date = t.toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
  const hour = Number(t.toLocaleString("en-GB", { timeZone: "Asia/Seoul", hour: "2-digit", hour12: false })) % 24;
  return { date, hour };
}

export interface ImportPlan {
  add: NewReading[];
  skippedExisting: number; // 이미 기록이 있어 건너뛴 칸
  invalid: number; // 수치가 이상해 버린 측정
}

/** 정오 전은 아침, 이후는 저녁. 같은 날·같은 칸의 여러 측정은 평균. 이미 기록이 있는 칸은 건드리지 않는다. */
export function planImport(samples: HCSample[], existing: Pick<Reading, "date" | "slot">[]): ImportPlan {
  const have = new Set(existing.map((r) => `${r.date}|${r.slot}`));
  const groups = new Map<string, { date: string; slot: Slot; sys: number[]; dia: number[] }>();
  let invalid = 0;
  for (const s of samples) {
    const { systolic: sys, diastolic: dia } = s;
    if (!sys || !dia || sys < 60 || sys > 260 || dia < 30 || dia > 160 || sys <= dia) {
      invalid++;
      continue;
    }
    const k = kst(s.startDate);
    if (!k) {
      invalid++;
      continue;
    }
    const slot: Slot = k.hour < 12 ? "morning" : "evening";
    const key = `${k.date}|${slot}`;
    const g = groups.get(key) ?? { date: k.date, slot, sys: [], dia: [] };
    g.sys.push(sys);
    g.dia.push(dia);
    groups.set(key, g);
  }
  const add: NewReading[] = [];
  let skippedExisting = 0;
  for (const [key, g] of groups) {
    if (have.has(key)) {
      skippedExisting++;
      continue;
    }
    const avg = (a: number[]) => Math.round(a.reduce((x, y) => x + y, 0) / a.length);
    add.push({
      date: g.date,
      slot: g.slot,
      sys: avg(g.sys),
      dia: avg(g.dia),
      meds: false,
      note: g.sys.length > 1 ? `헬스 커넥트에서 가져옴 (${g.sys.length}회 평균)` : "헬스 커넥트에서 가져옴",
    });
  }
  add.sort((a, b) => (a.date + a.slot).localeCompare(b.date + b.slot));
  return { add, skippedExisting, invalid };
}

/** 헬스 커넥트에서 최근 days일 혈압을 읽는다. 문제가 있으면 error에 안내 문구를 담는다. */
export async function readBloodPressure(days: number): Promise<{ samples: HCSample[]; error?: string }> {
  const hp = plugin();
  if (!hp) return { samples: [], error: "휴대폰에 설치한 앱(APK)에서만 쓸 수 있어요." };
  try {
    const av = await hp.isAvailable();
    if (!av.available) {
      return { samples: [], error: "헬스 커넥트를 쓸 수 없어요. Play 스토어에서 'Health Connect'를 설치하거나 업데이트해 주세요." };
    }
    const auth = await hp.requestAuthorization({ read: ["bloodPressure"], write: [] });
    if (auth.readDenied?.includes("bloodPressure") || (auth.readAuthorized && !auth.readAuthorized.includes("bloodPressure"))) {
      return { samples: [], error: "혈압 읽기 권한이 허용되지 않았어요. 헬스 커넥트 > 앱 권한에서 혈압 노트의 혈압을 허용해 주세요." };
    }
    const end = new Date();
    const start = new Date(end.getTime() - days * 86400000);
    const { samples } = await hp.readSamples({
      dataType: "bloodPressure",
      startDate: start.toISOString(),
      endDate: end.toISOString(),
      limit: 1000,
      ascending: true,
    });
    return { samples };
  } catch (e) {
    return { samples: [], error: `가져오지 못했어요: ${e instanceof Error ? e.message : String(e)}` };
  }
}
