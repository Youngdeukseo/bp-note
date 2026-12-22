// 혈압 노트 백업 수신 스크립트 (본인 구글 계정에서 실행)
// 1) 아래 TOKEN 을 본인만 아는 긴 문자열로 바꾸세요 (Convex 의 BACKUP_TOKEN 과 같아야 합니다)
const TOKEN = "여기에_긴_비밀문자열";
const FOLDER = "혈압노트 백업";

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (body.token !== TOKEN) return out({ ok: false, error: "token" });
    const d = body.data;
    const folder = getFolder_();
    const day = Utilities.formatDate(new Date(), "Asia/Seoul", "yyyy-MM-dd");
    saveJson_(folder, "bp-note-" + day + ".json", body);
    saveJson_(folder, "bp-note-latest.json", body);
    writeSheet_(folder, d);
    return out({ ok: true, readings: d.readings.length });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}

function doGet() { return out({ ok: true, msg: "혈압노트 백업 수신 대기 중" }); }

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function getFolder_() {
  const it = DriveApp.getFoldersByName(FOLDER);
  return it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER);
}
function saveJson_(folder, name, obj) {
  const txt = JSON.stringify(obj);
  const it = folder.getFilesByName(name);
  if (it.hasNext()) it.next().setContent(txt);
  else folder.createFile(name, txt, MimeType.PLAIN_TEXT);
}
function writeSheet_(folder, d) {
  const name = "혈압노트 기록";
  const it = folder.getFilesByName(name);
  const ss = it.hasNext() ? SpreadsheetApp.open(it.next()) : SpreadsheetApp.create(name);
  if (!it.hasNext() && DriveApp.getFileById(ss.getId()).getParents().next().getId() !== folder.getId()) {
    const f = DriveApp.getFileById(ss.getId());
    folder.addFile(f);
    DriveApp.getRootFolder().removeFile(f);
  }
  const names = {};
  d.meds.forEach(function (m) { names[m.id] = m.name; });
  put_(ss, "혈압", ["날짜", "시간", "수축기", "이완기", "맥박", "약복용", "메모"],
    d.readings.sort(cmp_).map(function (r) {
      return [ser_(r.date), r.slot === "morning" ? "아침" : "저녁", r.sys, r.dia, r.pulse, r.meds ? "O" : "", r.note];
    }));
  put_(ss, "체중", ["날짜", "kg", "메모"], d.weights.sort(cmp_).map(function (w) { return [ser_(w.date), w.kg, w.note]; }));
  put_(ss, "약", ["약 이름", "계열", "용량", "시간", "복용중", "메모"],
    d.meds.map(function (m) {
      return [m.name, m.cls, m.dose, m.times.map(function (t) { return t === "morning" ? "아침" : "저녁"; }).join("/"), m.active ? "O" : "중단", m.note];
    }));
  put_(ss, "복용기록", ["날짜", "시간", "약", "복용"],
    d.medLogs.sort(cmp_).map(function (l) {
      return [ser_(l.date), l.slot === "morning" ? "아침" : "저녁", names[l.medId] || "(삭제된 약)", l.taken ? "O" : "X"];
    }));
  ss.setSpreadsheetTimeZone("Asia/Seoul");
  ["혈압", "체중", "복용기록"].forEach(function (t) {
    const sh = ss.getSheetByName(t);
    sh.getRange(2, 1, Math.max(sh.getMaxRows() - 1, 1), 1).setNumberFormat("yyyy-mm-dd");
    sh.autoResizeColumns(1, 4);
  });
  writeAnalysis_(ss, d);
  if (Array.isArray(d.lifestyle)) writeLifestyle_(ss, d);
  const first = ss.getSheetByName("Sheet1") || ss.getSheetByName("시트1");
  if (first && ss.getSheets().length > 1) ss.deleteSheet(first);
}
function cmp_(a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; }
function put_(ss, title, head, rows) {
  const sh = ss.getSheetByName(title) || ss.insertSheet(title);
  sh.clear();
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight("bold");
  if (rows.length) sh.getRange(2, 1, rows.length, head.length).setValues(rows);
  sh.setFrozenRows(1);
}

// "2026-12-10" -> 스프레드시트 날짜 숫자 (시간대 영향 없음)
function ser_(str) {
  const p = String(str).split("-").map(Number);
  return Date.UTC(p[0], p[1] - 1, p[2]) / 86400000 + 25569;
}

// 분석 시트: 수식으로 계산하므로 시트에서 값을 고쳐도 바로 반영된다
function writeAnalysis_(ss, d) {
  const sh = ss.getSheetByName("분석") || ss.insertSheet("분석", 0);
  sh.getCharts().forEach(function (c) { sh.removeChart(c); });
  sh.clear();
  ss.setActiveSheet(sh);
  ss.moveActiveSheet(1);
  const A = "'혈압'!$A$2:$A$2000", B = "'혈압'!$B$2:$B$2000", C = "'혈압'!$C$2:$C$2000", D = "'혈압'!$D$2:$D$2000";
  const today = ser_(Utilities.formatDate(new Date(), "Asia/Seoul", "yyyy-MM-dd"));
  const head = function (r, c, vals) {
    sh.getRange(r, c, 1, vals.length).setValues([vals]).setFontWeight("bold").setBackground("#e6f4f1");
  };

  sh.getRange("A1").setValue("혈압 노트 분석").setFontSize(16).setFontWeight("bold");
  sh.getRange("A2").setValue("가정혈압 목표 135/85 미만 · 기록이 바뀌면 자동으로 다시 계산됩니다 · 마지막 갱신 " +
    Utilities.formatDate(new Date(), "Asia/Seoul", "yyyy-MM-dd HH:mm")).setFontColor("#666666");

  // 1) 기간별 평균
  head(4, 1, ["기간", "일수", "측정 횟수", "수축기", "이완기", "아침 수축기", "아침 이완기", "저녁 수축기", "저녁 이완기", "목표 달성률"]);
  const periods = [["최근 7일", 7], ["최근 14일", 14], ["최근 30일", 30], ["최근 90일", 90], ["전체", 36500]];
  periods.forEach(function (p, i) {
    const r = 5 + i, cut = '">="&(TODAY()-$B' + r + ')';
    const avg = function (col, extra) {
      return '=IFERROR(ROUND(AVERAGEIFS(' + col + ',' + A + ',' + cut + (extra || "") + '),0),"-")';
    };
    const ar = ',' + B + ',"아침"', er = ',' + B + ',"저녁"';
    sh.getRange(r, 1).setValue(p[0]);
    sh.getRange(r, 2, 1, 9).setFormulas([[
      p[1],
      '=COUNTIFS(' + A + ',' + cut + ')',
      avg(C), avg(D), avg(C, ar), avg(D, ar), avg(C, er), avg(D, er),
      '=IFERROR(COUNTIFS(' + A + ',' + cut + ',' + C + ',"<135",' + D + ',"<85")/COUNTIFS(' + A + ',' + cut + '),"-")'
    ]]);
    sh.getRange(r, 10).setNumberFormat("0%");
  });
  sh.getRange("B5:B9").setFontColor("#999999");

  // 2) 혈압 단계 분포 (최근 30일)
  head(11, 1, ["단계 (최근 30일)", "횟수", "비율"]);
  const inR = '(' + A + '>=TODAY()-30)';
  const ge = {
    crisis: '(((' + C + '>=180)+(' + D + '>=120))>0)',
    s2: '(((' + C + '>=160)+(' + D + '>=100))>0)',
    s1: '(((' + C + '>=140)+(' + D + '>=90))>0)',
    pre: '(((' + C + '>=130)+(' + D + '>=80))>0)',
    elev: '(' + C + '>=120)'
  };
  const stages = [
    ["정상 (120/80 미만)", inR + '*(1-' + ge.elev + ')'],
    ["주의 (120~129)", inR + '*' + ge.elev + '*(1-' + ge.pre + ')'],
    ["고혈압 전단계", inR + '*' + ge.pre + '*(1-' + ge.s1 + ')'],
    ["고혈압 1기", inR + '*' + ge.s1 + '*(1-' + ge.s2 + ')'],
    ["고혈압 2기", inR + '*' + ge.s2 + '*(1-' + ge.crisis + ')'],
    ["위험 (180/120 이상)", inR + '*' + ge.crisis]
  ];
  stages.forEach(function (st, i) {
    const r = 12 + i;
    sh.getRange(r, 1).setValue(st[0]);
    sh.getRange(r, 2, 1, 2).setFormulas([['=SUMPRODUCT(' + st[1] + ')', '=IFERROR(B' + r + '/SUM($B$12:$B$17),"-")']]);
    sh.getRange(r, 3).setNumberFormat("0%");
  });

  // 3) 주별 평균 (최근 12주)
  head(19, 1, ["주 시작(월)", "측정 횟수", "수축기", "이완기", "목표 달성률"]);
  const dow = new Date(Date.UTC(1970, 0, 1) + (today - 25569) * 86400000).getUTCDay();
  const mon = today - ((dow + 6) % 7);
  for (let i = 0; i < 12; i++) {
    const r = 20 + i, wk = mon - 7 * (11 - i);
    const w = A + ',">="&$A' + r + ',' + A + ',"<"&($A' + r + '+7)';
    sh.getRange(r, 1, 1, 5).setFormulas([[
      wk,
      '=COUNTIFS(' + w + ')',
      '=IFERROR(ROUND(AVERAGEIFS(' + C + ',' + w + '),0),"")',
      '=IFERROR(ROUND(AVERAGEIFS(' + D + ',' + w + '),0),"")',
      '=IFERROR(COUNTIFS(' + w + ',' + C + ',"<135",' + D + ',"<85")/COUNTIFS(' + w + '),"-")'
    ]]);
  }
  sh.getRange("A20:A31").setNumberFormat("mm/dd");
  sh.getRange("E20:E31").setNumberFormat("0%");

  // 4) 약 복용 (최근 30일)
  head(33, 1, ["약 (최근 30일)", "복용", "전체", "복용률"]);
  const LA = "'복용기록'!$A$2:$A$5000", LC = "'복용기록'!$C$2:$C$5000", LD = "'복용기록'!$D$2:$D$5000";
  const meds = d.meds.filter(function (m) { return m.active; });
  const rows = meds.length ? meds.map(function (m) { return m.name; }) : [];
  rows.push("전체");
  rows.forEach(function (name, i) {
    const r = 34 + i, all = name === "전체";
    const nm = all ? '' : ',' + LC + ',$A' + r;
    sh.getRange(r, 1).setValue(name);
    sh.getRange(r, 2, 1, 3).setFormulas([[
      '=COUNTIFS(' + LA + ',">="&(TODAY()-30),' + LD + ',"O"' + nm + ')',
      '=COUNTIFS(' + LA + ',">="&(TODAY()-30)' + nm + ')',
      '=IFERROR(B' + r + '/C' + r + ',"-")'
    ]]);
    sh.getRange(r, 4).setNumberFormat("0%");
  });

  // 5) 체중
  const wr = 34 + rows.length + 1;
  head(wr, 1, ["체중", "값"]);
  const WB = "'체중'!$B$2:$B$500";
  sh.getRange(wr + 1, 1, 3, 1).setValues([["최근 체중(kg)"], ["첫 기록(kg)"], ["변화(kg)"]]);
  sh.getRange(wr + 1, 2, 3, 1).setFormulas([
    ["=IFERROR('체중'!$B$2,\"-\")"],
    ["=IFERROR(INDEX(" + WB + ",COUNT(" + WB + ")),\"-\")"],
    ["=IFERROR(ROUND(B" + (wr + 1) + "-B" + (wr + 2) + ",1),\"-\")"]
  ]);

  // 차트용 일별 평균 (최근 30일)
  head(4, 12, ["차트용 날짜", "수축기", "이완기", "목표 수축기", "목표 이완기"]);
  for (let i = 0; i < 30; i++) {
    const r = 5 + i, dt = today - 29 + i;
    const day = A + ',">="&$L' + r + ',' + A + ',"<"&($L' + r + '+1)';
    sh.getRange(r, 12, 1, 5).setFormulas([[
      dt,
      '=IFERROR(ROUND(AVERAGEIFS(' + C + ',' + day + '),0),NA())',
      '=IFERROR(ROUND(AVERAGEIFS(' + D + ',' + day + '),0),NA())',
      135, 85
    ]]);
  }
  sh.getRange("L5:L34").setNumberFormat("mm/dd");
  sh.getRange("L4:P34").setFontColor("#888888");

  const line = sh.newChart().setChartType(Charts.ChartType.LINE)
    .addRange(sh.getRange("L4:P34"))
    .setNumHeaders(1)
    .setOption("title", "일별 평균 혈압 (최근 30일)")
    .setOption("interpolateNulls", true)
    .setOption("pointSize", 4)
    .setOption("legend", { position: "bottom" })
    .setOption("series", { 2: { lineDashStyle: [4, 4], pointSize: 0 }, 3: { lineDashStyle: [4, 4], pointSize: 0 } })
    .setPosition(wr + 6, 1, 0, 0).setOption("width", 640).setOption("height", 320).build();
  sh.insertChart(line);
  const wk = sh.newChart().setChartType(Charts.ChartType.COLUMN)
    .addRange(sh.getRange("A19:A31")).addRange(sh.getRange("C19:D31"))
    .setNumHeaders(1)
    .setOption("title", "주별 평균 혈압 (최근 12주)")
    .setOption("legend", { position: "bottom" })
    .setPosition(wr + 24, 1, 0, 0).setOption("width", 640).setOption("height", 320).build();
  sh.insertChart(wk);

  sh.setColumnWidth(1, 150);
  sh.setFrozenRows(0);
}

// v1.7: optional daily totals and analysis settings, separate tabs.
function writeLifestyle_(ss, d) {
  const rows = d.lifestyle.slice().sort(cmp_).map(function(r) {
    return [ser_(r.date), r.sleep == null ? "" : r.sleep, r.steps == null ? "" : r.steps, r.workouts == null ? "" : r.workouts];
  });
  put_(ss, "생활습관", ["날짜", "수면 세션(분)", "걸음 수", "운동 세션(분)"], rows);
  const sh = ss.getSheetByName("생활습관");
  if (rows.length) sh.getRange(2, 1, rows.length, 1).setNumberFormat("yyyy-mm-dd");
  sh.autoResizeColumns(1,4);
  const p = d.profile || {}, g = p.goal || {};
  put_(ss, "개인 목표", ["키(cm)", "수축기 목표 이하", "이완기 목표 이하"], [[p.height == null ? "" : p.height, g.sys == null ? "" : g.sys, g.dia == null ? "" : g.dia]]);
  ss.getSheetByName("개인 목표").autoResizeColumns(1,3);
}
