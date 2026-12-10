import * as XLSX from 'xlsx';
import {
  StudentGrade,
  ClassGrade,
  SchoolInfo,
  ClassAttendanceSession,
  ClassTpDefinition,
} from '../types';
import {
  calculateFinalScoreFromList,
  calculatePredicate,
  calculateStatus,
  getPredicateDescription,
  getStudentTpScores,
  getTpListFromDefinition,
} from './gradeCalculations';

function colIndexToLetter(colIdx: number): string {
  let n = colIdx + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export function exportToExcel(
  classGrade: ClassGrade,
  students: StudentGrade[],
  schoolInfo: SchoolInfo,
  tpDefinition?: ClassTpDefinition
): void {
  const dateStr = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const kktp = schoolInfo.kktp || 70;
  const count = students.length;

  const tpList = getTpListFromDefinition(tpDefinition);
  const tpCount = tpList.length;

  const tpAverages: number[] = new Array(tpCount).fill(0);
  let avgPractical = 0;
  let avgMidterm = 0;
  let avgFinal = 0;
  let avgReport = 0;

  if (count > 0) {
    const tpSums = new Array(tpCount).fill(0);
    let sumReport = 0;

    students.forEach((s) => {
      const scores = getStudentTpScores(s, tpCount);
      scores.forEach((val, idx) => {
        tpSums[idx] += val;
      });
      sumReport += calculateFinalScoreFromList(
        scores,
        s.practicalScore,
        s.midtermScore,
        s.finalScore
      );
    });

    for (let i = 0; i < tpCount; i++) {
      tpAverages[i] = tpSums[i] / count;
    }
    avgPractical = students.reduce((acc, s) => acc + s.practicalScore, 0) / count;
    avgMidterm = students.reduce((acc, s) => acc + s.midtermScore, 0) / count;
    avgFinal = students.reduce((acc, s) => acc + s.finalScore, 0) / count;
    avgReport = sumReport / count;
  }

  // Dynamic column positions:
  // 0: No, 1: NIS, 2: Nama Siswa, 3: L/P
  // 4 .. 4+tpCount-1: TP 1 .. TP N
  // 4+tpCount: Nilai Praktik
  // 5+tpCount: STS
  // 6+tpCount: SAS
  // 7+tpCount: Nilai Rapor
  // 8+tpCount: Predikat
  // 9+tpCount: Status
  // 10+tpCount: Keterangan
  const firstInputColIdx = 4; // E
  const sasColIdx = firstInputColIdx + tpCount + 2;
  const raporColIdx = firstInputColIdx + tpCount + 3;
  const predColIdx = firstInputColIdx + tpCount + 4;
  const statusColIdx = firstInputColIdx + tpCount + 5;
  const lastColIdx = firstInputColIdx + tpCount + 6;

  const firstInputLetter = colIndexToLetter(firstInputColIdx);
  const sasLetter = colIndexToLetter(sasColIdx);
  const raporLetter = colIndexToLetter(raporColIdx);
  const predLetter = colIndexToLetter(predColIdx);
  const statusLetter = colIndexToLetter(statusColIdx);

  const rows: unknown[][] = [
    ['DAFTAR NILAI HASIL BELAJAR PESERTA DIDIK'],
    [schoolInfo.schoolName],
    [
      `Mata Pelajaran: ${schoolInfo.subject} | ${classGrade} | Semester ${schoolInfo.semester} | Tahun Ajaran ${schoolInfo.academicYear} | KKTP: ${kktp}`,
    ],
    [],
    [
      'No',
      'NIS',
      'Nama Siswa',
      'L/P',
      ...tpList.map((_, idx) => `TP ${idx + 1}`),
      'Nilai Praktik',
      'STS',
      'SAS',
      'Nilai Rapor',
      'Predikat',
      'Status',
      'Keterangan',
    ],
  ];

  const headerRowNumber = 5; // 1-indexed row in Excel
  const firstStudentExcelRow = headerRowNumber + 1;

  const computedStudentMetrics = students.map((s) => {
    const scores = getStudentTpScores(s, tpCount);
    const rapor = calculateFinalScoreFromList(
      scores,
      s.practicalScore,
      s.midtermScore,
      s.finalScore
    );
    const predicate = calculatePredicate(rapor);
    const status = calculateStatus(rapor, kktp);
    return { scores, rapor, predicate, status };
  });

  students.forEach((s, idx) => {
    const m = computedStudentMetrics[idx];
    rows.push([
      idx + 1,
      s.nis || '-',
      s.name,
      s.gender,
      ...m.scores,
      s.practicalScore,
      s.midtermScore,
      s.finalScore,
      m.rapor,
      m.predicate,
      m.status,
      getPredicateDescription(m.predicate),
    ]);
  });

  const lastStudentExcelRow = firstStudentExcelRow + Math.max(0, count - 1);
  const avgRowIndex = rows.length; // 0-indexed

  rows.push([
    'RATA-RATA KELAS',
    '',
    '',
    '',
    ...tpAverages.map((v) => Number(v.toFixed(1))),
    Number(avgPractical.toFixed(1)),
    Number(avgMidterm.toFixed(1)),
    Number(avgFinal.toFixed(1)),
    Number(avgReport.toFixed(2)),
    `KKTP: ${kktp}`,
    '',
    '',
  ]);

  const buildSignatureRow = (leftText: string, rightText: string): unknown[] => {
    const arr = new Array(lastColIdx + 1).fill('');
    arr[0] = leftText;
    arr[raporColIdx] = rightText;
    return arr;
  };

  rows.push([]);
  rows.push(buildSignatureRow('Mengetahui,', `Lokojuli, ${dateStr}`));
  rows.push(buildSignatureRow('Kepala Sekolah', 'Guru PJOK'));
  rows.push([]);
  rows.push([]);
  rows.push(buildSignatureRow(schoolInfo.principalName, schoolInfo.teacherName));
  rows.push(
    buildSignatureRow(
      `NIP. ${schoolInfo.principalNip}`,
      `NIP. ${schoolInfo.teacherNip}`
    )
  );

  const ws = XLSX.utils.aoa_to_sheet(rows);

  // Add live formulas for each student row
  for (let i = 0; i < count; i++) {
    const excelRow = firstStudentExcelRow + i;
    const m = computedStudentMetrics[i];
    const rangeRef = `${firstInputLetter}${excelRow}:${sasLetter}${excelRow}`;
    const raporRef = `${raporLetter}${excelRow}`;

    ws[`${raporLetter}${excelRow}`] = {
      t: 'n',
      v: m.rapor,
      f: `ROUND(AVERAGE(${rangeRef}),2)`,
    };
    ws[`${predLetter}${excelRow}`] = {
      t: 's',
      v: m.predicate,
      f: `IF(${raporRef}>=88,"A",IF(${raporRef}>=76,"B",IF(${raporRef}>=65,"C","D")))`,
    };
    ws[`${statusLetter}${excelRow}`] = {
      t: 's',
      v: m.status,
      f: `IF(${raporRef}>=${kktp},"Tuntas","Remedial")`,
    };
  }

  // Add live AVERAGE formulas on class average row if count > 0
  if (count > 0) {
    const avgExcelRow = avgRowIndex + 1;
    const precomputed = [
      ...tpAverages,
      avgPractical,
      avgMidterm,
      avgFinal,
      avgReport,
    ];
    for (let cOffset = 0; cOffset < precomputed.length; cOffset++) {
      const colLetter = colIndexToLetter(firstInputColIdx + cOffset);
      const isReportCol = cOffset === precomputed.length - 1;
      const decimals = isReportCol ? 2 : 1;
      ws[`${colLetter}${avgExcelRow}`] = {
        t: 'n',
        v: Number(precomputed[cOffset].toFixed(decimals)),
        f: `ROUND(AVERAGE(${colLetter}${firstStudentExcelRow}:${colLetter}${lastStudentExcelRow}),${decimals})`,
      };
    }
  }

  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: lastColIdx } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: lastColIdx } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: lastColIdx } },
    { s: { r: avgRowIndex, c: 0 }, e: { r: avgRowIndex, c: 3 } },
    { s: { r: avgRowIndex, c: predColIdx }, e: { r: avgRowIndex, c: lastColIdx } },
  ];

  ws['!cols'] = [
    { wch: 5 },  // No
    { wch: 11 }, // NIS
    { wch: 28 }, // Nama Siswa
    { wch: 6 },  // L/P
    ...tpList.map(() => ({ wch: 9 })), // TP 1..N
    { wch: 13 }, // Nilai Praktik
    { wch: 9 },  // STS
    { wch: 9 },  // SAS
    { wch: 13 }, // Nilai Rapor
    { wch: 10 }, // Predikat
    { wch: 11 }, // Status
    { wch: 20 }, // Keterangan
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, ws, `Nilai ${classGrade}`);

  if (tpDefinition) {
    const tpRows: unknown[][] = [
      [`KETERANGAN TUJUAN PEMBELAJARAN - ${classGrade}`],
      [
        `Anda dapat mengedit atau menambah TP (maksimal 12 TP) di Excel dan mengunggahnya kembali ke aplikasi.`,
      ],
      [],
      ['Kelas', 'Kode TP', 'Nama / Deskripsi Tujuan Pembelajaran'],
      ...tpList.map((tpName, idx) => [classGrade, `TP ${idx + 1}`, tpName]),
    ];
    const tpWs = XLSX.utils.aoa_to_sheet(tpRows);
    tpWs['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 2 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 2 } },
    ];
    tpWs['!cols'] = [{ wch: 12 }, { wch: 12 }, { wch: 76 }];
    XLSX.utils.book_append_sheet(workbook, tpWs, 'Tujuan_Pembelajaran');
  }

  XLSX.writeFile(
    workbook,
    `Rekap_Nilai_PJOK_${classGrade.replace(' ', '_')}_SDN_Lokojuli.xlsx`
  );
}

export function exportToCsv(
  classGrade: ClassGrade,
  students: StudentGrade[],
  schoolInfo: SchoolInfo,
  tpDefinition?: ClassTpDefinition
): void {
  const kktp = schoolInfo.kktp || 70;
  const tpList = getTpListFromDefinition(tpDefinition);
  const tpCount = tpList.length;

  const headers = [
    'No',
    'NIS',
    'Nama Siswa',
    'L/P',
    ...tpList.map((_, idx) => `TP${idx + 1}`),
    'Nilai Praktik',
    'STS',
    'SAS',
    'Nilai Rapor',
    'Predikat',
    'Status',
    'Keterangan',
  ];

  const rows = students.map((s, idx) => {
    const scores = getStudentTpScores(s, tpCount);
    const rapor = calculateFinalScoreFromList(
      scores,
      s.practicalScore,
      s.midtermScore,
      s.finalScore
    );
    const predicate = calculatePredicate(rapor);
    const status = calculateStatus(rapor, kktp);

    return [
      idx + 1,
      `"${s.nis || ''}"`,
      `"${s.name.replace(/"/g, '""')}"`,
      s.gender,
      ...scores,
      s.practicalScore,
      s.midtermScore,
      s.finalScore,
      rapor.toFixed(2),
      predicate,
      status,
      `"${getPredicateDescription(predicate)}"`,
    ];
  });

  const schoolMeta = [
    `"DAFTAR NILAI PJOK - ${schoolInfo.schoolName}"`,
    `"Kelas: ${classGrade} | Semester: ${schoolInfo.semester} | Tahun Ajaran: ${schoolInfo.academicYear}"`,
    '',
  ];

  const csvContent =
    '\uFEFF' +
    [...schoolMeta, headers.join(','), ...rows.map((r) => r.join(','))].join(
      '\r\n'
    );

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `Nilai_PJOK_${classGrade.replace(' ', '_')}_SDN_Lokojuli.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function exportAttendanceToExcel(
  classGrade: ClassGrade,
  students: StudentGrade[],
  sessions: ClassAttendanceSession[],
  schoolInfo: SchoolInfo
): void {
  const dateStr = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const sortedSessions = [...sessions].sort((a, b) => a.date.localeCompare(b.date));
  const totalCols = 4 + sortedSessions.length + 5; // No, NIS, Nama, L/P + dates + H, S, I, A, %

  const sessionHeaders = sortedSessions
    .map((ses) => {
      const shortDate = ses.date.split('-').reverse().slice(0, 2).join('/');
      return `<th style="background-color: #1e40af; color: #ffffff; min-width: 50px;">${shortDate}</th>`;
    })
    .join('');

  let tableRows = '';
  students.forEach((student, idx) => {
    const bgColor = idx % 2 === 0 ? '#ffffff' : '#f8fafc';
    let hadir = 0;
    let sakit = 0;
    let izin = 0;
    let alpa = 0;

    const dateCells = sortedSessions
      .map((ses) => {
        const entry = ses.records[student.id];
        const status = entry?.status || '-';
        if (status === 'H') hadir++;
        else if (status === 'S') sakit++;
        else if (status === 'I') izin++;
        else if (status === 'A') alpa++;

        let color = '#64748b';
        if (status === 'H') color = '#15803d';
        else if (status === 'S') color = '#d97706';
        else if (status === 'I') color = '#2563eb';
        else if (status === 'A') color = '#dc2626';

        return `<td style="border: 1px solid #cbd5e1; text-align: center; padding: 6px; font-weight: bold; color: ${color};">${status}</td>`;
      })
      .join('');

    const totalSessions = sortedSessions.length;
    const pct = totalSessions > 0 ? Math.round((hadir / totalSessions) * 100) : 0;

    tableRows += `
      <tr style="background-color: ${bgColor};">
        <td style="border: 1px solid #cbd5e1; text-align: center; padding: 6px;">${idx + 1}</td>
        <td style="border: 1px solid #cbd5e1; text-align: center; padding: 6px; mso-number-format:'\\@';">${student.nis || '-'}</td>
        <td style="border: 1px solid #cbd5e1; text-align: left; padding: 6px; font-weight: 500;">${student.name}</td>
        <td style="border: 1px solid #cbd5e1; text-align: center; padding: 6px;">${student.gender}</td>
        ${dateCells}
        <td style="border: 1px solid #cbd5e1; text-align: center; padding: 6px; font-weight: bold; color: #15803d; background-color: #f0fdf4;">${hadir}</td>
        <td style="border: 1px solid #cbd5e1; text-align: center; padding: 6px; font-weight: bold; color: #d97706;">${sakit}</td>
        <td style="border: 1px solid #cbd5e1; text-align: center; padding: 6px; font-weight: bold; color: #2563eb;">${izin}</td>
        <td style="border: 1px solid #cbd5e1; text-align: center; padding: 6px; font-weight: bold; color: #dc2626;">${alpa}</td>
        <td style="border: 1px solid #cbd5e1; text-align: right; padding: 6px; font-weight: bold; background-color: #e0f2fe;">${pct}%</td>
      </tr>
    `;
  });

  const htmlContent = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office"
          xmlns:x="urn:schemas-microsoft-com:office:excel"
          xmlns="http://www.w3.org/TR/REC-html40">
    <head>
      <meta http-equiv="Content-Type" content="text/html; charset=utf-8">
      <!--[if gte mso 9]>
      <xml>
        <x:ExcelWorkbook>
          <x:ExcelWorksheets>
            <x:ExcelWorksheet>
              <x:Name>Absensi PJOK ${classGrade}</x:Name>
              <x:WorksheetOptions>
                <x:DisplayGridlines/>
              </x:WorksheetOptions>
            </x:ExcelWorksheet>
          </x:ExcelWorksheets>
        </x:ExcelWorkbook>
      </xml>
      <![endif]-->
      <style>
        body { font-family: 'Segoe UI', Arial, sans-serif; }
        table { border-collapse: collapse; width: 100%; }
        th { background-color: #1e3a8a; color: #ffffff; border: 1px solid #1e3a8a; padding: 8px; text-align: center; }
      </style>
    </head>
    <body>
      <table>
        <tr>
          <td colspan="${totalCols}" style="font-size: 16pt; font-weight: bold; text-align: center; color: #1e3a8a; padding: 8px;">
            DAFTAR HADIR PESERTA DIDIK (ABSENSI PJOK)
          </td>
        </tr>
        <tr>
          <td colspan="${totalCols}" style="font-size: 14pt; font-weight: bold; text-align: center; padding: 4px;">
            ${schoolInfo.schoolName}
          </td>
        </tr>
        <tr>
          <td colspan="${totalCols}" style="font-size: 11pt; text-align: center; color: #475569; padding-bottom: 12px;">
            Mata Pelajaran: ${schoolInfo.subject} | ${classGrade} | Semester ${schoolInfo.semester} | Tahun Ajaran ${schoolInfo.academicYear}
          </td>
        </tr>
        <tr><td colspan="${totalCols}"></td></tr>
        <tr>
          <th style="background-color: #1e40af; color: #ffffff;">No</th>
          <th style="background-color: #1e40af; color: #ffffff;">NIS</th>
          <th style="background-color: #1e40af; color: #ffffff;">Nama Siswa</th>
          <th style="background-color: #1e40af; color: #ffffff;">L/P</th>
          ${sessionHeaders}
          <th style="background-color: #15803d; color: #ffffff;">H</th>
          <th style="background-color: #d97706; color: #ffffff;">S</th>
          <th style="background-color: #2563eb; color: #ffffff;">I</th>
          <th style="background-color: #dc2626; color: #ffffff;">A</th>
          <th style="background-color: #0369a1; color: #ffffff;">% Hadir</th>
        </tr>
        ${tableRows}
        <tr><td colspan="${totalCols}"></td></tr>
        <tr>
          <td colspan="${totalCols}" style="font-size: 10pt; color: #475569;">
            Keterangan: H = Hadir, S = Sakit, I = Izin, A = Alpa (Tanpa Keterangan) | Total Pertemuan Tercatat: ${sortedSessions.length}
          </td>
        </tr>
        <tr><td colspan="${totalCols}"></td></tr>
        <tr>
          <td colspan="3" style="text-align: center; font-size: 10pt;">
            Mengetahui,<br>
            Kepala Sekolah<br><br><br><br>
            <b><u>${schoolInfo.principalName}</u></b><br>
            NIP. ${schoolInfo.principalNip}
          </td>
          <td colspan="${Math.max(1, totalCols - 6)}"></td>
          <td colspan="3" style="text-align: center; font-size: 10pt;">
            Lokojuli, ${dateStr}<br>
            Guru PJOK<br><br><br><br>
            <b><u>${schoolInfo.teacherName}</u></b><br>
            NIP. ${schoolInfo.teacherNip}
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;

  const blob = new Blob([htmlContent], { type: 'application/vnd.ms-excel;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `Daftar_Hadir_PJOK_${classGrade.replace(' ', '_')}_SDN_Lokojuli.xls`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
