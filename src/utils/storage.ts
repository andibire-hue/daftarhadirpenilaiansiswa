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
  calculateTpAverageFromList,
  MAX_TP_COUNT,
} from './gradeCalculations';

export const DEFAULT_WORKSPACE_ID = 'sdn_lokojuli_pjok_2026_2027';

const LEGACY_STORAGE_KEY_PREFIX = 'lokojuli_pjok_grades_';
const LEGACY_ATTENDANCE_KEY_PREFIX = 'lokojuli_pjok_attendance_';
const LEGACY_SCHOOL_INFO_KEY = 'lokojuli_pjok_school_info';
const LEGACY_TP_DEFINITIONS_KEY = 'lokojuli_pjok_tp_definitions_v1';

const ALL_CLASSES: ClassGrade[] = [
  'Kelas 1',
  'Kelas 2',
  'Kelas 3',
  'Kelas 4',
  'Kelas 5',
  'Kelas 6',
];

function isDefaultWorkspace(workspaceId: string): boolean {
  return !workspaceId || workspaceId === DEFAULT_WORKSPACE_ID;
}

function scopedKey(workspaceId: string, suffix: string): string {
  const ws = workspaceId || DEFAULT_WORKSPACE_ID;
  return `pjok_ws__${ws}__${suffix}`;
}

export const defaultSchoolInfo: SchoolInfo = {
  schoolName: 'UPTD SD NEGERI LOKOJULI',
  npsn: '',
  subject: 'Pendidikan Jasmani, Olahraga, dan Kesehatan (PJOK)',
  teacherName: 'Guru PJOK, S.Pd.',
  teacherNip: '19880512 201101 1 008',
  principalName: 'Kepala Sekolah, S.Pd., M.M.',
  principalNip: '19750820 199903 1 004',
  academicYear: '2024/2025',
  semester: 'Ganjil',
  kktp: 70,
  pinHash: '',
};

export function createNeutralSchoolInfo(
  overrides?: Partial<SchoolInfo>
): SchoolInfo {
  return {
    schoolName: overrides?.schoolName?.trim() || 'Sekolah Dasar Negeri',
    npsn: overrides?.npsn?.trim() || '',
    subject:
      overrides?.subject?.trim() ||
      'Pendidikan Jasmani, Olahraga, dan Kesehatan (PJOK)',
    teacherName: overrides?.teacherName?.trim() || 'Guru PJOK',
    teacherNip: overrides?.teacherNip?.trim() || '-',
    principalName: overrides?.principalName?.trim() || 'Kepala Sekolah',
    principalNip: overrides?.principalNip?.trim() || '-',
    academicYear: overrides?.academicYear?.trim() || '2026/2027',
    semester: overrides?.semester === 'Genap' ? 'Genap' : 'Ganjil',
    kktp:
      overrides?.kktp !== undefined && !isNaN(Number(overrides.kktp))
        ? Math.min(100, Math.max(0, Number(overrides.kktp)))
        : 70,
    pinHash: overrides?.pinHash || '',
  };
}

export function createDefaultTpDefinition(kelas: ClassGrade): ClassTpDefinition {
  const defaultsByClass: Record<
    ClassGrade,
    { tp1: string; tp2: string; tp3: string; tp4: string }
  > = {
    'Kelas 1': {
      tp1: 'Mempraktikkan pola gerak dasar lokomotor (jalan, lari, lompat)',
      tp2: 'Mempraktikkan pola gerak dasar non-lokomotor (mengayun, membungkuk, menekuk)',
      tp3: 'Mempraktikkan pola gerak dasar manipulatif (melempar dan menangkap bola)',
      tp4: 'Mengenal aktivitas senam dasar dan kebiasaan hidup bersih & sehat',
    },
    'Kelas 2': {
      tp1: 'Menjelaskan & mempraktikkan variasi gerak dasar lokomotor dalam permainan sederhana',
      tp2: 'Mempraktikkan variasi gerak dasar non-lokomotor dan keseimbangan tubuh',
      tp3: 'Mempraktikkan variasi gerak manipulatif (menggelindingkan, melempar, memukul bola)',
      tp4: 'Menunjukkan sikap kerja sama, sportivitas, dan menjaga kebersihan diri',
    },
    'Kelas 3': {
      tp1: 'Mempraktikkan kombinasi gerak dasar lokomotor dalam aktivitas permainan & atletik',
      tp2: 'Mempraktikkan kombinasi gerak non-lokomotor dan kelenturan tubuh',
      tp3: 'Mempraktikkan kombinasi gerak dasar manipulatif dalam permainan bola besar/kecil',
      tp4: 'Menerapkan aktivitas kebugaran jasmani ringan dan keselamatan berolahraga',
    },
    'Kelas 4': {
      tp1: 'Menerapkan variasi gerak dasar permainan bola besar & bola kecil secara terkoordinasi',
      tp2: 'Mempraktikkan variasi gerak dasar lari, lompat, dan lempar (atletik dasar)',
      tp3: 'Mempraktikkan rangkaian gerak dasar senam lantai dan gerak berirama sederhana',
      tp4: 'Memahami kebugaran jasmani, pemeliharaan kebersihan alat reproduksi, dan P3K dasar',
    },
    'Kelas 5': {
      tp1: 'Menerapkan kombinasi gerak spesifik permainan invasi, net, dan lapangan',
      tp2: 'Mempraktikkan kombinasi teknik dasar atletik (lari cepat, lompat jauh, lempar roket)',
      tp3: 'Mempraktikkan gerak dominan senam ketangkasan dan senam irama berpasangan/kelompok',
      tp4: 'Mengukur kebugaran jasmani serta memahami pencegahan bahaya merokok & minuman keras',
    },
    'Kelas 6': {
      tp1: 'Menganalisis & mempraktikkan strategi gerak dalam permainan bola besar dan bola kecil',
      tp2: 'Mempraktikkan kombinasi gerak lanjutan cabang atletik dan bela diri dasar',
      tp3: 'Merancang dan mempraktikkan rangkaian gerak senam lantai serta aktivitas ritmik',
      tp4: 'Mengevaluasi kebugaran jasmani pribadi dan pola hidup sehat & keselamatan diri',
    },
  };

  const preset = defaultsByClass[kelas];
  return {
    kelas,
    tp1: preset.tp1,
    tp2: preset.tp2,
    tp3: preset.tp3,
    tp4: preset.tp4,
    tpList: [preset.tp1, preset.tp2, preset.tp3, preset.tp4],
    updatedAt: new Date().toISOString(),
  };
}

export function createInitialTpDefinitionsMap(): Record<
  ClassGrade,
  ClassTpDefinition
> {
  return {
    'Kelas 1': createDefaultTpDefinition('Kelas 1'),
    'Kelas 2': createDefaultTpDefinition('Kelas 2'),
    'Kelas 3': createDefaultTpDefinition('Kelas 3'),
    'Kelas 4': createDefaultTpDefinition('Kelas 4'),
    'Kelas 5': createDefaultTpDefinition('Kelas 5'),
    'Kelas 6': createDefaultTpDefinition('Kelas 6'),
  };
}

export function loadAllTpDefinitions(
  workspaceId: string = DEFAULT_WORKSPACE_ID
): Record<ClassGrade, ClassTpDefinition> {
  const base = createInitialTpDefinitionsMap();
  try {
    let raw = localStorage.getItem(scopedKey(workspaceId, 'tp_definitions'));
    if (!raw && isDefaultWorkspace(workspaceId)) {
      raw = localStorage.getItem(LEGACY_TP_DEFINITIONS_KEY);
      if (raw) {
        localStorage.setItem(scopedKey(workspaceId, 'tp_definitions'), raw);
      }
    }
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<
        Record<ClassGrade, Partial<ClassTpDefinition>>
      >;
      ALL_CLASSES.forEach((cls) => {
        if (parsed && parsed[cls]) {
          const item = parsed[cls]!;
          const rawList =
            Array.isArray(item.tpList) && item.tpList.length > 0
              ? item.tpList
                  .slice(0, MAX_TP_COUNT)
                  .map(
                    (t, idx) =>
                      String(t ?? '').trim().slice(0, 300) ||
                      `Tujuan Pembelajaran ${idx + 1}`
                  )
              : [
                  typeof item.tp1 === 'string'
                    ? item.tp1.slice(0, 300)
                    : base[cls].tp1,
                  typeof item.tp2 === 'string'
                    ? item.tp2.slice(0, 300)
                    : base[cls].tp2,
                  typeof item.tp3 === 'string'
                    ? item.tp3.slice(0, 300)
                    : base[cls].tp3,
                  typeof item.tp4 === 'string'
                    ? item.tp4.slice(0, 300)
                    : base[cls].tp4,
                ];

          base[cls] = {
            kelas: cls,
            tp1: rawList[0] ?? '',
            tp2: rawList[1] ?? '',
            tp3: rawList[2] ?? '',
            tp4: rawList[3] ?? '',
            tpList: rawList,
            updatedAt: item.updatedAt || new Date().toISOString(),
          };
        }
      });
    }
  } catch (err) {
    console.error('Error loading TP definitions:', err);
  }
  return base;
}

export function saveAllTpDefinitions(
  map: Record<ClassGrade, ClassTpDefinition>,
  workspaceId: string = DEFAULT_WORKSPACE_ID
): void {
  try {
    const serialized = JSON.stringify(map);
    localStorage.setItem(scopedKey(workspaceId, 'tp_definitions'), serialized);
    if (isDefaultWorkspace(workspaceId)) {
      localStorage.setItem(LEGACY_TP_DEFINITIONS_KEY, serialized);
    }
  } catch (err) {
    console.error('Error saving TP definitions:', err);
  }
}

export function normalizeStudentGrade(
  raw: Partial<StudentGrade>,
  kktp: number = 70
): StudentGrade {
  const fallbackDaily = Math.min(100, Math.max(0, Number(raw.dailyScore) || 0));
  const legacyTp1 =
    raw.tp1Score !== undefined && !isNaN(Number(raw.tp1Score))
      ? Math.min(100, Math.max(0, Number(raw.tp1Score)))
      : fallbackDaily;
  const legacyTp2 =
    raw.tp2Score !== undefined && !isNaN(Number(raw.tp2Score))
      ? Math.min(100, Math.max(0, Number(raw.tp2Score)))
      : fallbackDaily;
  const legacyTp3 =
    raw.tp3Score !== undefined && !isNaN(Number(raw.tp3Score))
      ? Math.min(100, Math.max(0, Number(raw.tp3Score)))
      : fallbackDaily;
  const legacyTp4 =
    raw.tp4Score !== undefined && !isNaN(Number(raw.tp4Score))
      ? Math.min(100, Math.max(0, Number(raw.tp4Score)))
      : fallbackDaily;

  const tpScores =
    Array.isArray(raw.tpScores) && raw.tpScores.length > 0
      ? raw.tpScores
          .slice(0, MAX_TP_COUNT)
          .map((v) => Math.min(100, Math.max(0, Number(v) || 0)))
      : [legacyTp1, legacyTp2, legacyTp3, legacyTp4];

  const tp1Score = tpScores[0] ?? 0;
  const tp2Score = tpScores[1] ?? 0;
  const tp3Score = tpScores[2] ?? 0;
  const tp4Score = tpScores[3] ?? 0;

  const practicalScore = Math.min(
    100,
    Math.max(0, Number(raw.practicalScore) || 0)
  );
  const midtermScore = Math.min(
    100,
    Math.max(0, Number(raw.midtermScore) || 0)
  );
  const finalScore = Math.min(100, Math.max(0, Number(raw.finalScore) || 0));

  const dailyScore = calculateTpAverageFromList(tpScores);
  const finalReportScore = calculateFinalScoreFromList(
    tpScores,
    practicalScore,
    midtermScore,
    finalScore
  );

  return {
    id: String(
      raw.id || `std_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    ),
    nis: String(raw.nis || ''),
    name: String(raw.name || 'Siswa'),
    gender: raw.gender === 'P' ? 'P' : 'L',
    tp1Score,
    tp2Score,
    tp3Score,
    tp4Score,
    tpScores,
    dailyScore,
    practicalScore,
    midtermScore,
    finalScore,
    finalReportScore,
    predicate: calculatePredicate(finalReportScore),
    status: calculateStatus(finalReportScore, kktp),
    notes: raw.notes,
    heightCm: raw.heightCm,
    weightKg: raw.weightKg,
    favoriteSport: raw.favoriteSport,
    isSelfRegistered: raw.isSelfRegistered,
    updatedAt: raw.updatedAt || new Date().toISOString(),
  };
}

// Realistic initial sample student records ONLY for SD Negeri Lokojuli default workspace
export const initialSampleData: Record<ClassGrade, StudentGrade[]> = {
  'Kelas 1': [
    createInitialStudent('101', 'Aditia Pratama', 'L', 82, 85, 84, 85, 86, 80, 85),
    createInitialStudent('102', 'Bella Safitri', 'P', 88, 86, 90, 88, 90, 85, 89),
    createInitialStudent('103', 'Christian Dapa', 'L', 75, 78, 76, 75, 78, 72, 75),
    createInitialStudent('104', 'Delsi Kalumbang', 'P', 90, 89, 91, 90, 92, 88, 91),
    createInitialStudent('105', 'Efraim Bili', 'L', 68, 70, 66, 68, 70, 65, 68),
  ],
  'Kelas 2': [
    createInitialStudent('201', 'Farel Ronaldo', 'L', 84, 86, 85, 85, 88, 82, 86),
    createInitialStudent('202', 'Grace Natalia', 'P', 90, 92, 91, 93, 90, 89, 93),
    createInitialStudent('203', 'Hendrikus Lado', 'L', 78, 76, 80, 78, 80, 75, 78),
    createInitialStudent('204', 'Intan Permata', 'P', 80, 82, 84, 82, 84, 80, 82),
  ],
  'Kelas 3': [
    createInitialStudent('301', 'Johan Maramba', 'L', 80, 82, 79, 81, 85, 82, 84),
    createInitialStudent('302', 'Kezia Rambu', 'P', 87, 89, 88, 88, 89, 86, 90),
    createInitialStudent('303', 'Leonel Umbu', 'L', 74, 72, 75, 75, 76, 70, 73),
    createInitialStudent('304', 'Maria Fatima', 'P', 85, 86, 87, 86, 88, 85, 87),
    createInitialStudent('305', 'Novrianto Bire', 'L', 90, 88, 92, 90, 95, 88, 92),
  ],
  'Kelas 4': [
    createInitialStudent('401', 'Oktovianus Dida', 'L', 82, 84, 80, 82, 85, 80, 84),
    createInitialStudent('402', 'Priskila Lodo', 'P', 88, 86, 89, 89, 90, 86, 89),
    createInitialStudent('403', 'Rivaldo Kaka', 'L', 84, 86, 85, 85, 88, 84, 86),
    createInitialStudent('404', 'Sindi Claudia', 'P', 78, 76, 79, 79, 80, 75, 77),
  ],
  'Kelas 5': [
    createInitialStudent('501', 'Tomi Robinson', 'L', 85, 86, 88, 85, 92, 85, 88),
    createInitialStudent('502', 'Ulfa Damayanti', 'P', 90, 89, 91, 90, 90, 88, 92),
    createInitialStudent('503', 'Valen Umbu Deta', 'L', 79, 81, 80, 80, 84, 78, 82),
    createInitialStudent('504', 'Widya Astuti', 'P', 84, 83, 85, 84, 86, 82, 85),
    createInitialStudent('505', 'Yanto Malo', 'L', 65, 66, 64, 65, 68, 62, 66),
  ],
  'Kelas 6': [
    createInitialStudent('601', 'Aldo Fernandez', 'L', 88, 87, 89, 88, 94, 90, 92),
    createInitialStudent('602', 'Bertha Rambu Ana', 'P', 92, 91, 93, 92, 95, 91, 94),
    createInitialStudent('603', 'Candra Wijaya', 'L', 83, 85, 84, 84, 88, 82, 85),
    createInitialStudent('604', 'Dina Mariana', 'P', 80, 79, 81, 80, 82, 78, 80),
    createInitialStudent('605', 'Emanuel Golu', 'L', 86, 85, 87, 86, 90, 85, 88),
  ],
};

function createInitialStudent(
  nis: string,
  name: string,
  gender: 'L' | 'P',
  tp1: number,
  tp2: number,
  tp3: number,
  tp4: number,
  practical: number,
  midterm: number,
  final: number
): StudentGrade {
  const tpScores = [tp1, tp2, tp3, tp4];
  const dailyScore = calculateTpAverageFromList(tpScores);
  const finalReportScore = calculateFinalScoreFromList(
    tpScores,
    practical,
    midterm,
    final
  );
  const predicate = calculatePredicate(finalReportScore);
  const status = calculateStatus(finalReportScore, 70);

  return {
    id: `std_${nis}_${Date.now()}`,
    nis,
    name,
    gender,
    tp1Score: tp1,
    tp2Score: tp2,
    tp3Score: tp3,
    tp4Score: tp4,
    tpScores,
    dailyScore,
    practicalScore: practical,
    midtermScore: midterm,
    finalScore: final,
    finalReportScore,
    predicate,
    status,
    notes: 'Aktif dalam pembelajaran PJOK',
    updatedAt: new Date().toISOString(),
  };
}

const STARTER_MALE_FIRST = [
  'Ahmad', 'Bagus', 'Candra', 'Dimas', 'Eko', 'Fajar', 'Gilang', 'Hafiz',
  'Ilham', 'Jaka', 'Kevin', 'Lutfi', 'Maulana', 'Naufal', 'Omar', 'Prasetyo',
  'Raka', 'Satria', 'Taufik', 'Vino', 'Wahyu', 'Yusuf', 'Zaki', 'Ardian',
];

const STARTER_FEMALE_FIRST = [
  'Alya', 'Bunga', 'Citra', 'Dewi', 'Elsa', 'Fitri', 'Gita', 'Hana',
  'Indah', 'Jihan', 'Kirana', 'Laras', 'Melati', 'Nadia', 'Olivia', 'Putri',
  'Qonita', 'Rani', 'Salsa', 'Tari', 'Utami', 'Vina', 'Wulan', 'Zahra',
];

const STARTER_LAST_NAMES = [
  'Saputra', 'Wibowo', 'Lestari', 'Hidayat', 'Puspita', 'Santoso', 'Permadi',
  'Maharani', 'Nugroho', 'Pratiwi', 'Gunawan', 'Ramadhan', 'Kusuma', 'Ananda',
  'Sari', 'Mahendra', 'Kurniawan', 'Rahmawati', 'Purnama', 'Setiawan',
];

function hashStringSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function nextSeededInt(state: { value: number }, min: number, max: number): number {
  state.value = (Math.imul(state.value, 1664525) + 1013904223) >>> 0;
  return min + (state.value % (max - min + 1));
}

export function generateSchoolStarterGrades(
  workspaceId: string,
  classGrade: ClassGrade,
  kktp: number = 70
): StudentGrade[] {
  const classNum = Math.max(1, ALL_CLASSES.indexOf(classGrade) + 1);
  const seedState = {
    value: hashStringSeed(`${workspaceId}::${classGrade}::starter_v1`),
  };
  const wsSlug = workspaceId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 10) || 'sch';
  const nisBase = 1000 + (hashStringSeed(workspaceId) % 8000) + classNum * 100;
  const usedNames = new Set<string>();
  const list: StudentGrade[] = [];

  for (let i = 0; i < 4; i++) {
    const isFemale = i % 2 === 1;
    const firstPool = isFemale ? STARTER_FEMALE_FIRST : STARTER_MALE_FIRST;
    let fullName = '';
    for (let attempt = 0; attempt < 8; attempt++) {
      const f = firstPool[nextSeededInt(seedState, 0, firstPool.length - 1)];
      const l = STARTER_LAST_NAMES[nextSeededInt(seedState, 0, STARTER_LAST_NAMES.length - 1)];
      const candidate = `${f} ${l}`;
      if (!usedNames.has(candidate)) {
        fullName = candidate;
        usedNames.add(candidate);
        break;
      }
    }
    if (!fullName) {
      fullName = `Siswa ${classNum}.${i + 1}`;
    }

    const tp1 = nextSeededInt(seedState, 68, 94);
    const tp2 = nextSeededInt(seedState, 68, 95);
    const tp3 = nextSeededInt(seedState, 70, 94);
    const tp4 = nextSeededInt(seedState, 69, 95);
    const tpScores = [tp1, tp2, tp3, tp4];
    const practical = nextSeededInt(seedState, 72, 95);
    const midterm = nextSeededInt(seedState, 66, 92);
    const final = nextSeededInt(seedState, 68, 94);

    const dailyScore = calculateTpAverageFromList(tpScores);
    const finalReportScore = calculateFinalScoreFromList(
      tpScores,
      practical,
      midterm,
      final
    );

    list.push({
      id: `std_${wsSlug}_k${classNum}_${i + 1}`,
      nis: String(nisBase + i + 1),
      name: fullName,
      gender: isFemale ? 'P' : 'L',
      tp1Score: tp1,
      tp2Score: tp2,
      tp3Score: tp3,
      tp4Score: tp4,
      tpScores,
      dailyScore,
      practicalScore: practical,
      midtermScore: midterm,
      finalScore: final,
      finalReportScore,
      predicate: calculatePredicate(finalReportScore),
      status: calculateStatus(finalReportScore, kktp),
      notes: 'Contoh awal (silakan edit atau hapus jika sudah siap isi data asli)',
      updatedAt: new Date().toISOString(),
    });
  }

  return list;
}

export function getStarterGradesForClass(
  classGrade: ClassGrade,
  workspaceId: string = DEFAULT_WORKSPACE_ID,
  kktp: number = 70
): StudentGrade[] {
  if (isDefaultWorkspace(workspaceId)) {
    return (initialSampleData[classGrade] || []).map((s) =>
      normalizeStudentGrade(s, kktp)
    );
  }
  return generateSchoolStarterGrades(workspaceId, classGrade, kktp);
}

export function loadClassGrades(
  classGrade: ClassGrade,
  workspaceId: string = DEFAULT_WORKSPACE_ID
): StudentGrade[] {
  const kktp = loadSchoolInfo(workspaceId).kktp;
  try {
    let raw = localStorage.getItem(scopedKey(workspaceId, `grades_${classGrade}`));
    if (!raw && isDefaultWorkspace(workspaceId)) {
      raw = localStorage.getItem(`${LEGACY_STORAGE_KEY_PREFIX}${classGrade}`);
      if (raw) {
        localStorage.setItem(
          scopedKey(workspaceId, `grades_${classGrade}`),
          raw
        );
      }
    }
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((item) => normalizeStudentGrade(item, kktp));
      }
    }
  } catch (err) {
    console.error('Error reading localStorage:', err);
  }

  // Seed initial starter grade data when this class has never been initialized in this workspace
  const initial = getStarterGradesForClass(classGrade, workspaceId, kktp);
  saveClassGrades(classGrade, initial, workspaceId);
  return initial;
}

export function saveClassGrades(
  classGrade: ClassGrade,
  data: StudentGrade[],
  workspaceId: string = DEFAULT_WORKSPACE_ID
): void {
  try {
    const serialized = JSON.stringify(data);
    localStorage.setItem(
      scopedKey(workspaceId, `grades_${classGrade}`),
      serialized
    );
    if (isDefaultWorkspace(workspaceId)) {
      localStorage.setItem(`${LEGACY_STORAGE_KEY_PREFIX}${classGrade}`, serialized);
    }
  } catch (err) {
    console.error('Error writing to localStorage:', err);
  }
}

export function loadSchoolInfo(
  workspaceId: string = DEFAULT_WORKSPACE_ID
): SchoolInfo {
  try {
    let raw = localStorage.getItem(scopedKey(workspaceId, 'school_info'));
    if (!raw && isDefaultWorkspace(workspaceId)) {
      raw = localStorage.getItem(LEGACY_SCHOOL_INFO_KEY);
      if (raw) {
        localStorage.setItem(scopedKey(workspaceId, 'school_info'), raw);
      }
    }
    if (raw) {
      const base = isDefaultWorkspace(workspaceId)
        ? defaultSchoolInfo
        : createNeutralSchoolInfo();
      return { ...base, ...JSON.parse(raw) };
    }
  } catch (err) {
    console.error('Error reading school info:', err);
  }
  return isDefaultWorkspace(workspaceId)
    ? defaultSchoolInfo
    : createNeutralSchoolInfo();
}

export function saveSchoolInfo(
  info: SchoolInfo,
  workspaceId: string = DEFAULT_WORKSPACE_ID
): void {
  try {
    const serialized = JSON.stringify(info);
    localStorage.setItem(scopedKey(workspaceId, 'school_info'), serialized);
    if (isDefaultWorkspace(workspaceId)) {
      localStorage.setItem(LEGACY_SCHOOL_INFO_KEY, serialized);
    }
  } catch (err) {
    console.error('Error writing school info:', err);
  }
}

export function loadClassAttendance(
  classGrade: ClassGrade,
  workspaceId: string = DEFAULT_WORKSPACE_ID
): ClassAttendanceSession[] {
  try {
    let raw = localStorage.getItem(
      scopedKey(workspaceId, `attendance_${classGrade}`)
    );
    if (!raw && isDefaultWorkspace(workspaceId)) {
      raw = localStorage.getItem(`${LEGACY_ATTENDANCE_KEY_PREFIX}${classGrade}`);
      if (raw) {
        localStorage.setItem(
          scopedKey(workspaceId, `attendance_${classGrade}`),
          raw
        );
      }
    }
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (err) {
    console.error('Error reading attendance from localStorage:', err);
  }
  return [];
}

export function saveClassAttendance(
  classGrade: ClassGrade,
  sessions: ClassAttendanceSession[],
  workspaceId: string = DEFAULT_WORKSPACE_ID
): void {
  try {
    const serialized = JSON.stringify(sessions);
    localStorage.setItem(
      scopedKey(workspaceId, `attendance_${classGrade}`),
      serialized
    );
    if (isDefaultWorkspace(workspaceId)) {
      localStorage.setItem(
        `${LEGACY_ATTENDANCE_KEY_PREFIX}${classGrade}`,
        serialized
      );
    }
  } catch (err) {
    console.error('Error writing attendance to localStorage:', err);
  }
}

/**
 * Seeds isolated local storage with unique school starter grades and TP definitions when registering a new school.
 */
export function initializeLocalSchoolWorkspace(
  workspaceId: string,
  schoolInfo: SchoolInfo
): void {
  saveSchoolInfo(schoolInfo, workspaceId);
  const tpMap = createInitialTpDefinitionsMap();
  saveAllTpDefinitions(tpMap, workspaceId);
  ALL_CLASSES.forEach((cls) => {
    const starterGrades = getStarterGradesForClass(
      cls,
      workspaceId,
      schoolInfo.kktp
    );
    saveClassGrades(cls, starterGrades, workspaceId);
    saveClassAttendance(cls, [], workspaceId);
  });
}
