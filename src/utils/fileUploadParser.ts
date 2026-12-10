import * as XLSX from 'xlsx';
import {
  StudentGrade,
  ClassGrade,
  SchoolInfo,
  ClassTpDefinition,
} from '../types';
import {
  MAX_TP_COUNT,
  calculateFinalScoreFromList,
  calculatePredicate,
  calculateStatus,
  calculateTpAverageFromList,
  getStudentTpScores,
  getTpListFromDefinition,
} from './gradeCalculations';

export const ALL_CLASS_GRADES: ClassGrade[] = [
  'Kelas 1',
  'Kelas 2',
  'Kelas 3',
  'Kelas 4',
  'Kelas 5',
  'Kelas 6',
];

export interface ParsedStudentRow {
  nis: string;
  name: string;
  gender: 'L' | 'P';
  tp1Score: number;
  tp2Score: number;
  tp3Score: number;
  tp4Score: number;
  tpScores?: number[];
  dailyScore: number;
  practicalScore: number;
  midtermScore: number;
  finalScore: number;
}

export type PartialTpDefinition = Partial<
  Pick<ClassTpDefinition, 'tp1' | 'tp2' | 'tp3' | 'tp4' | 'tpList'>
>;

export interface ParsedClassSheet {
  classGrade: ClassGrade;
  sheetName: string;
  students: StudentGrade[];
  detectedTpDefinition?: PartialTpDefinition;
}

export interface SpreadsheetParseResult {
  students: StudentGrade[];
  detectedSheetName: string;
  detectedTpDefinition?: PartialTpDefinition;
  detectedClassSheets: ParsedClassSheet[];
  warnings: string[];
}

export interface DownloadTemplateOptions {
  targetClass: ClassGrade;
  schoolInfo: SchoolInfo;
  tpDefinition?: ClassTpDefinition;
  existingStudents?: StudentGrade[];
  mode?: 'prefilled' | 'blank' | 'all-classes';
  allClassStudents?: Record<ClassGrade, StudentGrade[]>;
  allTpDefinitions?: Record<ClassGrade, ClassTpDefinition>;
}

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

function clampScoreValue(raw: unknown, fallback: number): number {
  const str = String(raw ?? '').trim();
  if (str === '') return fallback;
  const num = parseFloat(str.replace(',', '.'));
  if (isNaN(num)) return fallback;
  return Math.round(Math.min(100, Math.max(0, num)) * 100) / 100;
}

function normalizeSheetLabel(name: string): string {
  return name.toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function detectClassFromSheetName(sheetName: string): ClassGrade | null {
  const norm = normalizeSheetLabel(sheetName);
  for (const cls of ALL_CLASS_GRADES) {
    const num = cls.replace('Kelas ', '');
    if (
      norm === `kelas ${num}` ||
      norm === `kls ${num}` ||
      norm.includes(`kelas ${num}`) ||
      norm.includes(`kls ${num}`)
    ) {
      return cls;
    }
  }
  return null;
}

function isTpSheetName(sheetName: string): boolean {
  const norm = normalizeSheetLabel(sheetName);
  return (
    norm === 'tujuan pembelajaran' ||
    norm === 'daftar tp' ||
    norm === 'tp' ||
    norm.includes('tujuan pembelajaran')
  );
}

function extractTpNumberFromHeader(header: string): number | null {
  const h = header.trim().toLowerCase();
  const direct = h.match(/^tp[\s._-]*(\d+)(?:$|\s|\(|:|-)/);
  if (direct) {
    const num = parseInt(direct[1], 10);
    if (num >= 1 && num <= MAX_TP_COUNT) return num;
  }
  const full = h.match(/tujuan\s+pembelajaran\s+(\d+)(?:$|\s|\(|:|-)/);
  if (full) {
    const num = parseInt(full[1], 10);
    if (num >= 1 && num <= MAX_TP_COUNT) return num;
  }
  return null;
}

function extractTpNumberFromCode(rawCode: string): number | null {
  const clean = rawCode.trim().toLowerCase();
  const m =
    clean.match(/^tp[\s._-]*(\d+)$/) ||
    clean.match(/tujuan\s+pembelajaran\s+(\d+)$/);
  if (!m) return null;
  const num = parseInt(m[1], 10);
  return num >= 1 && num <= MAX_TP_COUNT ? num : null;
}

function buildPartialTpFromNumberMap(
  map: Record<number, string>
): PartialTpDefinition | undefined {
  const nums = Object.keys(map)
    .map((k) => parseInt(k, 10))
    .filter((n) => !isNaN(n) && n >= 1 && n <= MAX_TP_COUNT);
  if (nums.length === 0) return undefined;

  const maxNum = Math.max(...nums);
  const tpList: string[] = [];
  for (let i = 1; i <= maxNum; i++) {
    tpList.push(map[i] || `Tujuan Pembelajaran ${i}`);
  }

  const out: PartialTpDefinition = { tpList };
  if (map[1]) out.tp1 = map[1];
  if (map[2]) out.tp2 = map[2];
  if (map[3]) out.tp3 = map[3];
  if (map[4]) out.tp4 = map[4];
  return out;
}

function extractTpMapFromSheet(
  workbook: XLSX.WorkBook
): Partial<Record<ClassGrade, PartialTpDefinition>> & {
  generic?: PartialTpDefinition;
} {
  const result: Partial<Record<ClassGrade, PartialTpDefinition>> & {
    generic?: PartialTpDefinition;
  } = {};

  const tpSheetName = workbook.SheetNames.find((name) => isTpSheetName(name));
  if (!tpSheetName) return result;

  const ws = workbook.Sheets[tpSheetName];
  const rows: unknown[][] = XLSX.utils.sheet_to_json(ws, {
    header: 1,
    defval: '',
  });
  if (!rows || rows.length === 0) return result;

  // Detect column layout
  let headerIdx = -1;
  let kelasCol = -1;
  let codeCol = -1;
  let descCol = -1;

  for (let i = 0; i < Math.min(10, rows.length); i++) {
    const r = rows[i];
    if (!Array.isArray(r)) continue;
    const cells = r.map((c) => String(c ?? '').trim().toLowerCase());
    const kIdx = cells.findIndex((c) => c === 'kelas' || c.includes('kelas'));
    const cIdx = cells.findIndex(
      (c) =>
        c === 'kode' ||
        c.includes('kode tp') ||
        c === 'tp' ||
        c === 'komponen'
    );
    const dIdx = cells.findIndex(
      (c) =>
        c.includes('nama') ||
        c.includes('deskripsi') ||
        c.includes('tujuan pembelajaran') ||
        c.includes('keterangan')
    );

    if (cIdx !== -1 && dIdx !== -1) {
      headerIdx = i;
      kelasCol = kIdx;
      codeCol = cIdx;
      descCol = dIdx;
      break;
    }
  }

  const startRow = headerIdx !== -1 ? headerIdx + 1 : 0;
  const classBuckets: Partial<Record<ClassGrade, Record<number, string>>> = {};
  const genericBucket: Record<number, string> = {};

  for (let i = startRow; i < rows.length; i++) {
    const r = rows[i];
    if (!Array.isArray(r)) continue;

    let clsFromRow: ClassGrade | null = null;
    let rawCode = '';
    let rawDesc = '';

    if (codeCol !== -1 && descCol !== -1) {
      if (kelasCol !== -1) {
        clsFromRow = detectClassFromSheetName(String(r[kelasCol] ?? ''));
      }
      rawCode = String(r[codeCol] ?? '').trim().toLowerCase();
      rawDesc = String(r[descCol] ?? '').trim();
    } else if (r.length >= 2) {
      const c0 = String(r[0] ?? '').trim();
      const c1 = String(r[1] ?? '').trim();
      const c2 = String(r[2] ?? '').trim();
      const detectedCls = detectClassFromSheetName(c0);
      if (detectedCls && r.length >= 3) {
        clsFromRow = detectedCls;
        rawCode = c1.toLowerCase();
        rawDesc = c2;
      } else {
        rawCode = c0.toLowerCase();
        rawDesc = c1;
      }
    }

    if (!rawCode || !rawDesc) continue;
    const cleanedDesc = rawDesc.slice(0, 300);

    const tpNum = extractTpNumberFromCode(rawCode);
    if (!tpNum) continue;

    if (clsFromRow) {
      if (!classBuckets[clsFromRow]) {
        classBuckets[clsFromRow] = {};
      }
      classBuckets[clsFromRow]![tpNum] = cleanedDesc;
    } else {
      genericBucket[tpNum] = cleanedDesc;
    }
  }

  ALL_CLASS_GRADES.forEach((cls) => {
    const bucket = classBuckets[cls];
    if (bucket) {
      const parsed = buildPartialTpFromNumberMap(bucket);
      if (parsed) result[cls] = parsed;
    }
  });

  const genericParsed = buildPartialTpFromNumberMap(genericBucket);
  if (genericParsed) {
    result.generic = genericParsed;
  }

  return result;
}

function isStopOrFooterRow(rawName: string, firstCell: string): boolean {
  const n = rawName.trim().toLowerCase();
  const c0 = firstCell.trim().toLowerCase();
  if (!n) return false;
  const prefixes = [
    'rata-rata',
    'rata rata',
    'jumlah',
    'total nilai',
    'mengetahui',
    'kepala sekolah',
    'guru pjok',
    'keterangan tujuan pembelajaran',
    'lokojuli,',
    'nip.',
    'kktp:',
  ];
  return prefixes.some((p) => n.startsWith(p) || c0.startsWith(p));
}

function findBestHeaderRowIndex(jsonRows: unknown[][]): number {
  let bestIdx = -1;
  let bestScore = -1;

  for (let i = 0; i < Math.min(25, jsonRows.length); i++) {
    const row = jsonRows[i];
    if (!Array.isArray(row)) continue;

    const cells = row
      .map((c) => String(c ?? '').trim().toLowerCase())
      .filter((c) => c.length > 0);

    // A table header row must have at least 2 distinct columns (avoid 1-cell banner rows)
    if (cells.length < 2) continue;

    const hasNameCell = cells.some(
      (h) =>
        h === 'nama' ||
        h === 'name' ||
        h === 'nama siswa' ||
        h === 'nama peserta didik' ||
        h === 'peserta didik' ||
        (h.includes('nama') && h.length <= 35)
    );
    if (!hasNameCell) continue;

    let score = 2;
    if (
      cells.some(
        (h) =>
          h === 'nis' || h === 'no induk' || h.includes('nis') || h === 'id'
      )
    ) {
      score += 2;
    }
    if (
      cells.some(
        (h) =>
          h === 'no' ||
          h === 'no.' ||
          h === 'l/p' ||
          h.includes('kelamin') ||
          h === 'jk'
      )
    ) {
      score += 1;
    }
    if (
      cells.some(
        (h) =>
          extractTpNumberFromHeader(h) !== null ||
          h.includes('praktik') ||
          h === 'sts' ||
          h === 'pts' ||
          h === 'sas' ||
          h === 'pas' ||
          h === 'nh'
      )
    ) {
      score += 4;
    }

    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return bestIdx !== -1 ? bestIdx : 0;
}

function parseStudentsFromWorksheet(
  worksheet: XLSX.WorkSheet,
  kktp: number
): {
  students: StudentGrade[];
  inlineTpDef?: PartialTpDefinition;
  warnings: string[];
} {
  const jsonRows: unknown[][] = XLSX.utils.sheet_to_json(worksheet, {
    header: 1,
    defval: '',
  });

  if (!jsonRows || jsonRows.length === 0) {
    throw new Error('Lembar kerja Excel / CSV kosong.');
  }

  const headerRowIndex = findBestHeaderRowIndex(jsonRows);
  const headers = (jsonRows[headerRowIndex] || []).map((h: unknown) =>
    String(h ?? '').trim().toLowerCase()
  );

  // Find column indices
  const nisIdx = headers.findIndex(
    (h: string) =>
      h === 'nis' || h.includes('nis') || h.includes('induk') || h === 'id'
  );
  const nameIdx = headers.findIndex(
    (h: string) =>
      h === 'nama' ||
      h === 'name' ||
      h.includes('nama siswa') ||
      h.includes('nama peserta') ||
      h.includes('nama') ||
      h.includes('peserta didik')
  );
  const genderIdx = headers.findIndex(
    (h: string) =>
      h === 'jk' ||
      h === 'l/p' ||
      h.includes('l/p') ||
      h.includes('kelamin') ||
      h.includes('gender')
  );

  // Dynamic TP 1..TP 12 column mapping
  const tpColMap = new Map<number, number>();
  headers.forEach((h, colIdx) => {
    const tpNum = extractTpNumberFromHeader(h);
    if (tpNum !== null && !tpColMap.has(tpNum)) {
      tpColMap.set(tpNum, colIdx);
    }
  });

  const detectedMaxTpNum =
    tpColMap.size > 0 ? Math.max(...Array.from(tpColMap.keys())) : 0;
  const sheetTpCount =
    detectedMaxTpNum > 0
      ? Math.max(1, Math.min(MAX_TP_COUNT, detectedMaxTpNum))
      : 4;

  const nhIdx = headers.findIndex(
    (h: string) =>
      h === 'nh' ||
      h.includes('harian') ||
      h.includes('sumatif harian') ||
      h.includes('tugas')
  );
  const npIdx = headers.findIndex(
    (h: string) =>
      h === 'np' ||
      h === 'praktik' ||
      h.includes('praktik') ||
      h.includes('keterampilan') ||
      h.includes('lapangan')
  );
  const ptsIdx = headers.findIndex(
    (h: string) =>
      h === 'pts' ||
      h === 'sts' ||
      h.includes('tengah') ||
      h.includes('uts') ||
      h.includes('mid')
  );
  const pasIdx = headers.findIndex(
    (h: string) =>
      h === 'pas' ||
      h === 'sas' ||
      h.includes('akhir semester') ||
      h === 'uas' ||
      h.includes('sumatif akhir')
  );

  if (nameIdx === -1) {
    throw new Error(
      'Kolom "Nama Siswa" tidak ditemukan. Pastikan ada baris judul dengan kolom "Nama Siswa" dan "TP 1..N / Praktik / STS / SAS".'
    );
  }

  const hasAnyScoreCols =
    tpColMap.size > 0 ||
    nhIdx !== -1 ||
    npIdx !== -1 ||
    ptsIdx !== -1 ||
    pasIdx !== -1;

  const warnings: string[] = [];
  if (!hasAnyScoreCols) {
    warnings.push(
      'Berkas tidak memiliki kolom nilai (TP/Praktik/STS/SAS); nilai awal diset ke 0.'
    );
  }

  const students: StudentGrade[] = [];
  const inlineTpMap: Record<number, string> = {};

  for (let i = headerRowIndex + 1; i < jsonRows.length; i++) {
    const row = jsonRows[i];
    if (!row || !Array.isArray(row)) continue;

    // Inspect legend rows below the table (e.g. "TP 1: Mempraktikkan..." up to TP 12)
    const nonEmptyCells = row
      .map((c) => String(c ?? '').trim())
      .filter((c) => c.length > 0);
    if (nonEmptyCells.length === 1 || nonEmptyCells.length === 2) {
      const joined = nonEmptyCells.join(' ');
      const tpLegendMatch = joined.match(/^TP\s*(\d+)\s*[:\-]\s*(.+)$/i);
      if (tpLegendMatch) {
        const tpNum = parseInt(tpLegendMatch[1], 10);
        const val = tpLegendMatch[2].trim().slice(0, 300);
        if (tpNum >= 1 && tpNum <= MAX_TP_COUNT && val) {
          inlineTpMap[tpNum] = val;
        }
        continue;
      }
    }

    const rawName = String(row[nameIdx] ?? '').trim();
    const firstCell = String(row[0] ?? '').trim();

    if (!rawName) continue;
    if (isStopOrFooterRow(rawName, firstCell)) {
      continue;
    }

    const safeName = rawName.slice(0, 150);

    // Parse NIS
    let rawNis = nisIdx !== -1 ? String(row[nisIdx] ?? '').trim() : '';
    if (!rawNis || rawNis === '-') {
      rawNis = String(100 + students.length + 1);
    }
    rawNis = rawNis.slice(0, 40);

    // Parse Gender (L/P)
    let gender: 'L' | 'P' = 'L';
    if (genderIdx !== -1) {
      const rawG = String(row[genderIdx] ?? '').toUpperCase().trim();
      if (rawG.startsWith('P') || rawG.startsWith('W') || rawG === 'FEMALE') {
        gender = 'P';
      }
    }

    // Parse dynamic TP 1..TP N scores:
    // - If TP columns exist, blank cell becomes 0 (unless specific TP col missing and legacy NH exists).
    // - If NO TP columns exist, fallback to NH or 0.
    const nhVal = nhIdx !== -1 ? clampScoreValue(row[nhIdx], 0) : 0;
    const tpScores: number[] = [];
    for (let tpNum = 1; tpNum <= sheetTpCount; tpNum++) {
      const colIdx = tpColMap.get(tpNum);
      if (colIdx !== undefined) {
        tpScores.push(clampScoreValue(row[colIdx], 0));
      } else {
        tpScores.push(nhVal);
      }
    }

    const safeNp = npIdx !== -1 ? clampScoreValue(row[npIdx], 0) : 0;
    const safeSts = ptsIdx !== -1 ? clampScoreValue(row[ptsIdx], 0) : 0;
    const safeSas = pasIdx !== -1 ? clampScoreValue(row[pasIdx], 0) : 0;

    const dailyScore = calculateTpAverageFromList(tpScores);
    const finalReportScore = calculateFinalScoreFromList(
      tpScores,
      safeNp,
      safeSts,
      safeSas
    );
    const predicate = calculatePredicate(finalReportScore);
    const status = calculateStatus(finalReportScore, kktp);

    students.push({
      id: `std_up_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      nis: rawNis,
      name: safeName,
      gender,
      tp1Score: tpScores[0] ?? 0,
      tp2Score: tpScores[1] ?? 0,
      tp3Score: tpScores[2] ?? 0,
      tp4Score: tpScores[3] ?? 0,
      tpScores,
      dailyScore,
      practicalScore: safeNp,
      midtermScore: safeSts,
      finalScore: safeSas,
      finalReportScore,
      predicate,
      status,
      notes: 'Diimpor dari berkas Excel/CSV',
      isSelfRegistered: false,
      updatedAt: new Date().toISOString(),
    });
  }

  return {
    students,
    inlineTpDef: buildPartialTpFromNumberMap(inlineTpMap),
    warnings,
  };
}

export function parseSpreadsheetFile(
  file: File,
  kktp: number = 70,
  targetClass?: ClassGrade
): Promise<SpreadsheetParseResult> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });

        if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
          throw new Error('Berkas Excel / CSV tidak memiliki lembar kerja.');
        }

        const tpMap = extractTpMapFromSheet(workbook);

        // Scan all class-named sheets in workbook (for multi-class workbooks)
        const detectedClassSheets: ParsedClassSheet[] = [];
        for (const sName of workbook.SheetNames) {
          if (isTpSheetName(sName)) continue;
          const matchedClass = detectClassFromSheetName(sName);
          if (matchedClass) {
            try {
              const parsed = parseStudentsFromWorksheet(
                workbook.Sheets[sName],
                kktp
              );
              if (parsed.students.length > 0) {
                const tpDef =
                  tpMap[matchedClass] || parsed.inlineTpDef || tpMap.generic;
                detectedClassSheets.push({
                  classGrade: matchedClass,
                  sheetName: sName,
                  students: parsed.students,
                  detectedTpDefinition: tpDef,
                });
              }
            } catch {
              // Ignore non-grade sheets even if sheet name mentions class
            }
          }
        }

        // Determine primary sheet for targetClass
        let primarySheetName =
          workbook.SheetNames.find((n) => !isTpSheetName(n)) ||
          workbook.SheetNames[0];
        if (targetClass) {
          const exactMatch = workbook.SheetNames.find(
            (n) =>
              !isTpSheetName(n) && detectClassFromSheetName(n) === targetClass
          );
          if (exactMatch) {
            primarySheetName = exactMatch;
          }
        }

        const primaryParsed = parseStudentsFromWorksheet(
          workbook.Sheets[primarySheetName],
          kktp
        );

        if (primaryParsed.students.length === 0) {
          throw new Error(
            `Tidak ada baris data siswa yang terisi pada lembar "${primarySheetName}". Pastikan kolom "Nama Siswa" telah diisi.`
          );
        }

        const matchedTargetTp =
          (targetClass ? tpMap[targetClass] : undefined) ||
          primaryParsed.inlineTpDef ||
          tpMap.generic;

        resolve({
          students: primaryParsed.students,
          detectedSheetName: primarySheetName,
          detectedTpDefinition: matchedTargetTp,
          detectedClassSheets,
          warnings: primaryParsed.warnings,
        });
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal memproses berkas Excel / CSV.';
        reject(msg);
      }
    };

    reader.onerror = () => {
      reject('Gagal membaca berkas.');
    };

    reader.readAsArrayBuffer(file);
  });
}

function buildClassTemplateWorksheet(
  classGrade: ClassGrade,
  schoolInfo: SchoolInfo,
  studentsToPopulate: StudentGrade[],
  mode: 'prefilled' | 'blank',
  tpDefinition?: ClassTpDefinition
): XLSX.WorkSheet {
  const kktp = schoolInfo.kktp || 70;
  const tpList = getTpListFromDefinition(tpDefinition);
  const tpCount = tpList.length;

  const tpHeaders = tpList.map((_, idx) => `TP ${idx + 1}`);
  const headerRow = [
    'No',
    'NIS',
    'Nama Siswa',
    'L/P',
    ...tpHeaders,
    'Nilai Praktik',
    'STS',
    'SAS',
    'Nilai Rapor',
    'Predikat',
    'Status',
  ];

  // Dynamic column index mapping
  const firstInputColIdx = 4; // E
  const sasColIdx = firstInputColIdx + tpCount + 2;
  const raporColIdx = firstInputColIdx + tpCount + 3;
  const predColIdx = firstInputColIdx + tpCount + 4;
  const statusColIdx = firstInputColIdx + tpCount + 5;
  const lastColIdx = statusColIdx;

  const firstInputLetter = colIndexToLetter(firstInputColIdx);
  const sasLetter = colIndexToLetter(sasColIdx);
  const raporLetter = colIndexToLetter(raporColIdx);
  const predLetter = colIndexToLetter(predColIdx);
  const statusLetter = colIndexToLetter(statusColIdx);

  const rows: unknown[][] = [
    [`TEMPLATE PENGISIAN NILAI PJOK - ${schoolInfo.schoolName}`],
    [
      `Kelas: ${classGrade} | Mata Pelajaran: ${schoolInfo.subject} | Semester: ${schoolInfo.semester} | T.A. ${schoolInfo.academicYear} | KKTP: ${kktp}`,
    ],
    [
      `Petunjuk: Isi nilai angka (0-100) pada kolom TP 1 s.d. TP ${tpCount}, Nilai Praktik, STS, dan SAS. Jangan ubah nama kolom di baris 5. Nilai Rapor, Predikat, dan Status otomatis terhitung di Excel.`,
    ],
    [],
    headerRow,
  ];

  const headerRowNumber = 5; // 1-indexed Excel row
  const emptyTpAndRest = new Array(tpCount + 6).fill('');

  if (mode === 'blank') {
    for (let idx = 0; idx < 30; idx++) {
      rows.push([idx + 1, '', '', '', ...emptyTpAndRest]);
    }
  } else if (studentsToPopulate.length > 0) {
    studentsToPopulate.forEach((s, idx) => {
      const scores = getStudentTpScores(s, tpCount);
      const recalculatedRapor = calculateFinalScoreFromList(
        scores,
        s.practicalScore,
        s.midtermScore,
        s.finalScore
      );
      const recalculatedPred = calculatePredicate(recalculatedRapor);
      const recalculatedStatus = calculateStatus(recalculatedRapor, kktp);

      rows.push([
        idx + 1,
        s.nis || '',
        s.name,
        s.gender,
        ...scores,
        s.practicalScore,
        s.midtermScore,
        s.finalScore,
        recalculatedRapor,
        recalculatedPred,
        recalculatedStatus,
      ]);
    });
    // Add 5 extra blank rows so teacher can also append new students in Excel
    for (let extra = 1; extra <= 5; extra++) {
      rows.push([
        studentsToPopulate.length + extra,
        '',
        '',
        '',
        ...emptyTpAndRest,
      ]);
    }
  } else {
    // Clean starter rows when class has 0 students
    const sampleTpRows = [
      [84, 86, 82, 85, 84, 87, 85, 86, 84, 88, 85, 86],
      [88, 90, 89, 92, 90, 91, 89, 90, 88, 92, 90, 91],
      [76, 78, 75, 80, 77, 79, 76, 78, 77, 80, 78, 79],
    ];
    const starterMeta: Array<[number, string, string, 'L' | 'P', number, number, number]> = [
      [1, '101', 'Contoh: Aditia Pratama', 'L', 88, 82, 86],
      [2, '102', 'Contoh: Bella Safitri', 'P', 92, 88, 91],
      [3, '103', 'Contoh: Christian Dapa', 'L', 80, 75, 78],
    ];
    starterMeta.forEach(([no, nis, name, gender, np, sts, sas], idx) => {
      const tpVals = sampleTpRows[idx].slice(0, tpCount);
      const rapor = calculateFinalScoreFromList(tpVals, np, sts, sas);
      rows.push([
        no,
        nis,
        name,
        gender,
        ...tpVals,
        np,
        sts,
        sas,
        rapor,
        calculatePredicate(rapor),
        calculateStatus(rapor, kktp),
      ]);
    });
    for (let extra = 4; extra <= 15; extra++) {
      rows.push([extra, '', '', '', ...emptyTpAndRest]);
    }
  }

  const ws = XLSX.utils.aoa_to_sheet(rows);

  // Inject live Excel formulas on Nilai Rapor, Predikat, and Status columns
  const totalDataRows = rows.length - headerRowNumber;
  for (let i = 0; i < totalDataRows; i++) {
    const excelRow = headerRowNumber + 1 + i;
    const isPrepopulatedNumeric =
      mode === 'prefilled' &&
      i < (studentsToPopulate.length > 0 ? studentsToPopulate.length : 3);

    const raporRef = `${raporLetter}${excelRow}`;
    const rangeRef = `${firstInputLetter}${excelRow}:${sasLetter}${excelRow}`;

    const raporCell: XLSX.CellObject = {
      t: isPrepopulatedNumeric ? 'n' : 's',
      f: `IF(COUNT(${rangeRef})>0,ROUND(AVERAGE(${rangeRef}),2),"")`,
    };
    if (
      isPrepopulatedNumeric &&
      typeof rows[headerRowNumber + i][raporColIdx] === 'number'
    ) {
      raporCell.v = rows[headerRowNumber + i][raporColIdx] as number;
    }

    const predCell: XLSX.CellObject = {
      t: 's',
      f: `IF(${raporRef}="","",IF(${raporRef}>=88,"A",IF(${raporRef}>=76,"B",IF(${raporRef}>=65,"C","D"))))`,
    };
    if (
      isPrepopulatedNumeric &&
      typeof rows[headerRowNumber + i][predColIdx] === 'string'
    ) {
      predCell.v = rows[headerRowNumber + i][predColIdx] as string;
    }

    const statusCell: XLSX.CellObject = {
      t: 's',
      f: `IF(${raporRef}="","",IF(${raporRef}>=${kktp},"Tuntas","Remedial"))`,
    };
    if (
      isPrepopulatedNumeric &&
      typeof rows[headerRowNumber + i][statusColIdx] === 'string'
    ) {
      statusCell.v = rows[headerRowNumber + i][statusColIdx] as string;
    }

    ws[`${raporLetter}${excelRow}`] = raporCell;
    ws[`${predLetter}${excelRow}`] = predCell;
    ws[`${statusLetter}${excelRow}`] = statusCell;
  }

  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: lastColIdx } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: lastColIdx } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: lastColIdx } },
  ];

  ws['!cols'] = [
    { wch: 5 }, // No
    { wch: 11 }, // NIS
    { wch: 30 }, // Nama Siswa
    { wch: 6 }, // L/P
    ...tpList.map(() => ({ wch: 9 })), // TP 1..N
    { wch: 13 }, // Nilai Praktik
    { wch: 9 }, // STS
    { wch: 9 }, // SAS
    { wch: 13 }, // Nilai Rapor
    { wch: 10 }, // Predikat
    { wch: 12 }, // Status
  ];

  return ws;
}

function buildTpSheet(
  classes: ClassGrade[],
  tpDefinitions: Partial<Record<ClassGrade, ClassTpDefinition>>
): XLSX.WorkSheet {
  const rows: unknown[][] = [
    ['DAFTAR TUJUAN PEMBELAJARAN (TP) PER KELAS'],
    [
      'Anda dapat membaca, mengedit, atau menambah TP baru (TP 5, TP 6, dst. maksimal TP 12) di kolom di bawah. Saat file Excel diunggah kembali, seluruh TP akan terbaca oleh aplikasi.',
    ],
    [],
    ['Kelas', 'Kode TP', 'Nama / Deskripsi Tujuan Pembelajaran'],
  ];

  classes.forEach((cls) => {
    const tpList = getTpListFromDefinition(tpDefinitions[cls]);
    tpList.forEach((tpName, idx) => {
      rows.push([cls, `TP ${idx + 1}`, tpName]);
    });
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 2 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 2 } },
  ];
  ws['!cols'] = [{ wch: 12 }, { wch: 12 }, { wch: 76 }];
  return ws;
}

/**
 * Downloads a structured Excel template (.xlsx) ready to be filled by teachers
 * and imported back into the application.
 */
export function downloadUploadTemplateExcel(
  options: ClassGrade | DownloadTemplateOptions
): void {
  const opts: DownloadTemplateOptions =
    typeof options === 'string'
      ? {
          targetClass: options,
          schoolInfo: {
            schoolName: 'UPTD SD NEGERI LOKOJULI',
            subject: 'Pendidikan Jasmani, Olahraga, dan Kesehatan (PJOK)',
            teacherName: 'Guru PJOK',
            teacherNip: '-',
            principalName: 'Kepala Sekolah',
            principalNip: '-',
            academicYear: '2024/2025',
            semester: 'Ganjil',
            kktp: 70,
          },
          mode: 'prefilled',
        }
      : options;

  const mode = opts.mode || 'prefilled';
  const workbook = XLSX.utils.book_new();

  if (mode === 'all-classes') {
    const allTp: Partial<Record<ClassGrade, ClassTpDefinition>> =
      opts.allTpDefinitions || {};

    ALL_CLASS_GRADES.forEach((cls) => {
      const list = opts.allClassStudents?.[cls] || [];
      const ws = buildClassTemplateWorksheet(
        cls,
        opts.schoolInfo,
        list,
        'prefilled',
        allTp[cls]
      );
      XLSX.utils.book_append_sheet(workbook, ws, cls);
    });

    const tpSheet = buildTpSheet(ALL_CLASS_GRADES, allTp);
    XLSX.utils.book_append_sheet(workbook, tpSheet, 'Tujuan_Pembelajaran');

    XLSX.writeFile(
      workbook,
      `Template_Nilai_PJOK_Semua_Kelas_1_sd_6_SDN_Lokojuli.xlsx`
    );
    return;
  }

  const ws = buildClassTemplateWorksheet(
    opts.targetClass,
    opts.schoolInfo,
    opts.existingStudents || [],
    mode,
    opts.tpDefinition
  );
  XLSX.utils.book_append_sheet(workbook, ws, `Nilai ${opts.targetClass}`);

  const tpMap: Partial<Record<ClassGrade, ClassTpDefinition>> = {};
  if (opts.tpDefinition) {
    tpMap[opts.targetClass] = opts.tpDefinition;
  }
  const tpSheet = buildTpSheet([opts.targetClass], tpMap);
  XLSX.utils.book_append_sheet(workbook, tpSheet, 'Tujuan_Pembelajaran');

  const suffix = mode === 'blank' ? 'Kosong' : 'Siap_Isi';
  XLSX.writeFile(
    workbook,
    `Template_Nilai_PJOK_${opts.targetClass.replace(' ', '_')}_${suffix}_SDN_Lokojuli.xlsx`
  );
}
