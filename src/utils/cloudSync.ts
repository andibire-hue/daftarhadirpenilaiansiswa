import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  ClassAttendanceSession,
  ClassCurriculumPackage,
  ClassGrade,
  ClassTpDefinition,
  CurriculumStoreState,
  SavedSchoolEntry,
  SchoolInfo,
  StudentGrade,
} from '../types';
import {
  createInitialTpDefinitionsMap,
  createNeutralSchoolInfo,
  DEFAULT_WORKSPACE_ID,
  initializeLocalSchoolWorkspace,
  loadAllTpDefinitions,
  loadClassAttendance,
  loadClassGrades,
  loadSchoolInfo,
  normalizeStudentGrade,
  saveAllTpDefinitions,
  saveClassAttendance,
  saveClassGrades,
  saveSchoolInfo,
} from './storage';
import { loadCurriculumStore, saveCurriculumStore } from './curriculumStorage';
import {
  ALL_CURRICULUM_CLASSES,
  createInitialCurriculumStore,
} from './curriculumGenerator';
import {
  calculateTpAverageFromList,
  getTpListFromDefinition,
  MAX_TP_COUNT,
} from './gradeCalculations';

export { DEFAULT_WORKSPACE_ID };

const WORKSPACE_STORAGE_KEY = 'lokojuli_pjok_workspace_id';
const SAVED_SCHOOLS_STORAGE_KEY = 'pjok_saved_schools_v1';
const ACTIVE_SESSION_STORAGE_KEY = 'pjok_active_session_v1';
const MANUAL_LOGOUT_STORAGE_KEY = 'pjok_manual_logout_v1';
const LEGACY_SCHOOL_INFO_KEY = 'lokojuli_pjok_school_info';
const WORKSPACE_ID_REGEX = /^[a-zA-Z0-9_-]{6,128}$/;

const ALL_CLASSES: ClassGrade[] = [
  'Kelas 1',
  'Kelas 2',
  'Kelas 3',
  'Kelas 4',
  'Kelas 5',
  'Kelas 6',
];

export function normalizeWorkspaceCode(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function isValidWorkspaceCode(raw: string): boolean {
  return WORKSPACE_ID_REGEX.test(normalizeWorkspaceCode(raw));
}

export function generateSchoolWorkspaceId(
  schoolName: string,
  npsn?: string
): string {
  const cleanNpsn = String(npsn || '').replace(/[^a-zA-Z0-9]/g, '');
  if (cleanNpsn.length >= 6) {
    return `npsn_${cleanNpsn}`.slice(0, 64);
  }
  const slug = String(schoolName || 'sekolah')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
  const rand = Math.floor(1000 + Math.random() * 9000);
  const base = slug || 'sekolah_pjok';
  return `${base}_${rand}`.slice(0, 64);
}

/**
 * Hashes school PIN using Web Crypto SHA-256 salted with workspaceId.
 * Falls back to a deterministic 64-hex hash if crypto.subtle is unavailable.
 */
export async function hashSchoolPin(
  workspaceId: string,
  pin: string
): Promise<string> {
  const cleanPin = pin.trim();
  if (!cleanPin) return '';
  const input = `pjok_school_pin_v1:${workspaceId}:${cleanPin}`;

  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await window.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  // Deterministic fallback for non-HTTPS local preview
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0')
  ).repeat(4);
}

export function getSavedSchoolsOnDevice(): SavedSchoolEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SAVED_SCHOOLS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (item) =>
            item &&
            typeof item.workspaceId === 'string' &&
            isValidWorkspaceCode(item.workspaceId)
        );
      }
    }
    // Only on the original owner's existing browser where legacy school info already exists locally,
    // surface their existing SDN Lokojuli workspace in Saved Schools without auto-logging in.
    const legacySchoolRaw = localStorage.getItem(LEGACY_SCHOOL_INFO_KEY);
    if (legacySchoolRaw) {
      const parsedLegacy = JSON.parse(legacySchoolRaw) as Partial<SchoolInfo>;
      return [
        {
          workspaceId: DEFAULT_WORKSPACE_ID,
          schoolName: String(parsedLegacy.schoolName || 'UPTD SD NEGERI LOKOJULI'),
          teacherName: String(parsedLegacy.teacherName || 'Guru PJOK'),
          npsn: parsedLegacy.npsn || '',
          hasPin: Boolean(parsedLegacy.pinHash),
          verifiedPinHash: parsedLegacy.pinHash || undefined,
          lastAccessedAt: new Date().toISOString(),
        },
      ];
    }
  } catch {
    // Ignore storage parse errors
  }
  return [];
}

export function upsertSavedSchoolOnDevice(
  entry: Omit<SavedSchoolEntry, 'lastAccessedAt'>
): SavedSchoolEntry[] {
  const current = getSavedSchoolsOnDevice();
  const nextEntry: SavedSchoolEntry = {
    ...entry,
    lastAccessedAt: new Date().toISOString(),
  };
  const filtered = current.filter((s) => s.workspaceId !== entry.workspaceId);
  const nextList = [nextEntry, ...filtered].slice(0, 15);
  try {
    localStorage.setItem(SAVED_SCHOOLS_STORAGE_KEY, JSON.stringify(nextList));
  } catch {
    // Ignore storage write errors
  }
  return nextList;
}

export function removeSavedSchoolFromDevice(
  workspaceId: string
): SavedSchoolEntry[] {
  const nextList = getSavedSchoolsOnDevice().filter(
    (s) => s.workspaceId !== workspaceId
  );
  try {
    localStorage.setItem(SAVED_SCHOOLS_STORAGE_KEY, JSON.stringify(nextList));
  } catch {
    // Ignore storage write errors
  }
  return nextList;
}

export function consumeSyncParamFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const url = new URL(window.location.href);
    const syncParam = url.searchParams.get('sync');
    if (syncParam && isValidWorkspaceCode(syncParam)) {
      const clean = normalizeWorkspaceCode(syncParam);
      url.searchParams.delete('sync');
      window.history.replaceState({}, '', url.toString());
      return clean;
    }
  } catch {
    // Ignore URL errors
  }
  return null;
}

export function getSavedWorkspaceId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const fromSession = sessionStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (fromSession && isValidWorkspaceCode(fromSession)) {
      return normalizeWorkspaceCode(fromSession);
    }
    const saved = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (saved && isValidWorkspaceCode(saved)) {
      return normalizeWorkspaceCode(saved);
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

export function hasSavedActiveSession(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (localStorage.getItem(MANUAL_LOGOUT_STORAGE_KEY) === '1') {
      return false;
    }
    const hasSession =
      sessionStorage.getItem(ACTIVE_SESSION_STORAGE_KEY) === '1' ||
      localStorage.getItem(ACTIVE_SESSION_STORAGE_KEY) === '1';
    if (!hasSession) {
      return false;
    }
    return Boolean(getSavedWorkspaceId());
  } catch {
    // Ignore storage errors
  }
  return false;
}

export function markActiveSchoolSession(rememberOnDevice: boolean = true): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(MANUAL_LOGOUT_STORAGE_KEY);
    sessionStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, '1');
    if (rememberOnDevice) {
      localStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, '1');
    } else {
      localStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearActiveSchoolSession(): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
    sessionStorage.removeItem(WORKSPACE_STORAGE_KEY);
    localStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
    localStorage.setItem(MANUAL_LOGOUT_STORAGE_KEY, '1');
  } catch {
    // Ignore storage errors
  }
}

export function getActiveWorkspaceId(): string {
  return getSavedWorkspaceId() || '';
}

export function setActiveWorkspaceId(
  rawCode: string,
  rememberOnDevice: boolean = true
): string {
  const clean = normalizeWorkspaceCode(rawCode);
  if (!WORKSPACE_ID_REGEX.test(clean)) {
    throw new Error(
      'Kode sekolah minimal 6 karakter dan hanya boleh huruf, angka, garis bawah (_), atau strip (-).'
    );
  }
  try {
    sessionStorage.setItem(WORKSPACE_STORAGE_KEY, clean);
    if (rememberOnDevice) {
      localStorage.setItem(WORKSPACE_STORAGE_KEY, clean);
    } else {
      localStorage.removeItem(WORKSPACE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage error
  }
  return clean;
}

export interface SchoolLookupResult {
  exists: boolean;
  workspaceId: string;
  schoolName?: string;
  teacherName?: string;
  npsn?: string;
  hasPin?: boolean;
  pinHash?: string;
}

export async function checkSchoolWorkspace(
  rawWorkspaceId: string
): Promise<SchoolLookupResult> {
  const workspaceId = normalizeWorkspaceCode(rawWorkspaceId);
  if (!WORKSPACE_ID_REGEX.test(workspaceId)) {
    return { exists: false, workspaceId };
  }
  const path = `workspaces/${workspaceId}/settings/schoolInfo`;
  try {
    const snap = await getDoc(
      doc(db, 'workspaces', workspaceId, 'settings', 'schoolInfo')
    );
    if (!snap.exists()) {
      return { exists: false, workspaceId };
    }
    const d = snap.data();
    const pinHash = typeof d.pinHash === 'string' ? d.pinHash : '';
    return {
      exists: true,
      workspaceId,
      schoolName: String(d.schoolName || ''),
      teacherName: String(d.teacherName || ''),
      npsn: typeof d.npsn === 'string' ? d.npsn : '',
      hasPin: Boolean(pinHash),
      pinHash,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function registerNewSchoolInCloud(params: {
  schoolName: string;
  teacherName: string;
  npsn?: string;
  pin?: string;
  customCode?: string;
  academicYear?: string;
  semester?: 'Ganjil' | 'Genap';
  rememberOnDevice?: boolean;
}): Promise<{ workspaceId: string; schoolInfo: SchoolInfo }> {
  const schoolName = params.schoolName.trim();
  const teacherName = params.teacherName.trim() || 'Guru PJOK';
  if (!schoolName) {
    throw new Error('Nama sekolah wajib diisi.');
  }

  let candidateId = '';
  const hasCustom = Boolean(params.customCode && params.customCode.trim());
  if (hasCustom) {
    candidateId = normalizeWorkspaceCode(params.customCode || '');
    if (!WORKSPACE_ID_REGEX.test(candidateId)) {
      throw new Error(
        'Kode sekolah minimal 6 karakter (huruf, angka, garis bawah _, atau strip -).'
      );
    }
    const check = await checkSchoolWorkspace(candidateId);
    if (check.exists) {
      throw new Error(
        `Kode Sekolah "${candidateId}" sudah terdaftar atas nama "${check.schoolName}". Gunakan tab Masuk Sekolah atau pilih kode lain.`
      );
    }
  } else {
    // Auto-generate guaranteed unique workspace ID so two schools never share data
    for (let attempt = 0; attempt < 5; attempt++) {
      const generated =
        attempt === 0
          ? generateSchoolWorkspaceId(schoolName, params.npsn)
          : generateSchoolWorkspaceId(`${schoolName}_${attempt}`, undefined);
      const check = await checkSchoolWorkspace(generated);
      if (!check.exists) {
        candidateId = generated;
        break;
      }
    }
    if (!candidateId) {
      candidateId = `sekolah_${Date.now()}`;
    }
  }

  const pinHash =
    params.pin && params.pin.trim()
      ? await hashSchoolPin(candidateId, params.pin.trim())
      : '';

  const schoolInfo = createNeutralSchoolInfo({
    schoolName,
    npsn: params.npsn?.trim() || '',
    teacherName,
    academicYear: params.academicYear?.trim() || '2026/2027',
    semester: params.semester === 'Genap' ? 'Genap' : 'Ganjil',
    kktp: 70,
    pinHash,
  });

  // 1. Initialize isolated local storage for the new school (0 students, clean state)
  initializeLocalSchoolWorkspace(candidateId, schoolInfo);
  const cleanCurriculum = createInitialCurriculumStore(schoolInfo, false);
  saveCurriculumStore(cleanCurriculum, candidateId);

  // 2. Persist clean school workspace (with starter TP & unique starter grades) to Cloud Firestore
  await syncSchoolInfoToCloud(candidateId, schoolInfo, false);
  const tpMap = loadAllTpDefinitions(candidateId);
  const tpKeys = new Set<string>();
  for (const cls of ALL_CLASSES) {
    await syncTpDefinitionToCloud(candidateId, tpMap[cls], tpKeys);
  }
  const studentCloudIds = new Set<string>();
  for (const cls of ALL_CLASSES) {
    const starterStudents = loadClassGrades(cls, candidateId);
    if (starterStudents.length > 0) {
      await syncClassStudentsToCloud(
        candidateId,
        cls,
        starterStudents,
        studentCloudIds
      );
    }
  }
  await syncCurriculumStoreToCloud(
    candidateId,
    cleanCurriculum,
    new Set<string>(),
    false
  );

  const remember = params.rememberOnDevice !== false;
  setActiveWorkspaceId(candidateId, remember);
  markActiveSchoolSession(remember);
  upsertSavedSchoolOnDevice({
    workspaceId: candidateId,
    schoolName: schoolInfo.schoolName,
    teacherName: schoolInfo.teacherName,
    npsn: schoolInfo.npsn,
    hasPin: Boolean(pinHash),
    verifiedPinHash: pinHash || undefined,
  });

  return { workspaceId: candidateId, schoolInfo };
}

export async function loginToSchoolWorkspace(params: {
  workspaceId: string;
  pin?: string;
  rememberOnDevice?: boolean;
}): Promise<{
  ok: boolean;
  workspaceId: string;
  needsPin?: boolean;
  schoolName?: string;
  teacherName?: string;
  error?: string;
}> {
  const workspaceId = normalizeWorkspaceCode(params.workspaceId);
  if (!WORKSPACE_ID_REGEX.test(workspaceId)) {
    return {
      ok: false,
      workspaceId,
      error:
        'Kode sekolah minimal 6 karakter (huruf, angka, garis bawah _, atau strip -).',
    };
  }

  let effectiveWorkspaceId = workspaceId;
  let lookup = await checkSchoolWorkspace(effectiveWorkspaceId);
  if (!lookup.exists && /^\d{6,16}$/.test(effectiveWorkspaceId)) {
    const npsnCandidate = `npsn_${effectiveWorkspaceId}`;
    const npsnLookup = await checkSchoolWorkspace(npsnCandidate);
    if (npsnLookup.exists) {
      effectiveWorkspaceId = npsnCandidate;
      lookup = npsnLookup;
    }
  }

  if (!lookup.exists) {
    if (effectiveWorkspaceId === DEFAULT_WORKSPACE_ID) {
      setActiveWorkspaceId(effectiveWorkspaceId);
      markActiveSchoolSession();
      const localDefault = loadSchoolInfo(DEFAULT_WORKSPACE_ID);
      upsertSavedSchoolOnDevice({
        workspaceId: effectiveWorkspaceId,
        schoolName: localDefault.schoolName,
        teacherName: localDefault.teacherName,
        npsn: localDefault.npsn,
        hasPin: false,
      });
      return {
        ok: true,
        workspaceId: effectiveWorkspaceId,
        schoolName: localDefault.schoolName,
        teacherName: localDefault.teacherName,
      };
    }

    return {
      ok: false,
      workspaceId: effectiveWorkspaceId,
      error: `Sekolah dengan kode "${workspaceId}" belum ditemukan. Pastikan kode/NPSN benar atau daftarkan sekolah baru.`,
    };
  }

  const savedEntry = getSavedSchoolsOnDevice().find(
    (s) => s.workspaceId === effectiveWorkspaceId
  );

  if (lookup.hasPin && lookup.pinHash) {
    const providedPin = (params.pin || '').trim();
    const alreadyVerifiedOnDevice =
      savedEntry?.verifiedPinHash && savedEntry.verifiedPinHash === lookup.pinHash;

    if (!providedPin && !alreadyVerifiedOnDevice) {
      return {
        ok: false,
        workspaceId: effectiveWorkspaceId,
        needsPin: true,
        schoolName: lookup.schoolName,
        teacherName: lookup.teacherName,
        error: 'Masukkan PIN masuk sekolah untuk membuka data.',
      };
    }

    if (providedPin) {
      const hashed = await hashSchoolPin(effectiveWorkspaceId, providedPin);
      if (hashed !== lookup.pinHash) {
        return {
          ok: false,
          workspaceId: effectiveWorkspaceId,
          needsPin: true,
          schoolName: lookup.schoolName,
          teacherName: lookup.teacherName,
          error: 'PIN akses sekolah salah. Silakan periksa kembali PIN Anda.',
        };
      }
    }
  }

  const remember = params.rememberOnDevice !== false;
  setActiveWorkspaceId(effectiveWorkspaceId, remember);
  markActiveSchoolSession(remember);
  upsertSavedSchoolOnDevice({
    workspaceId: effectiveWorkspaceId,
    schoolName: lookup.schoolName || effectiveWorkspaceId,
    teacherName: lookup.teacherName || 'Guru PJOK',
    npsn: lookup.npsn,
    hasPin: Boolean(lookup.hasPin),
    verifiedPinHash: lookup.pinHash || undefined,
  });

  return {
    ok: true,
    workspaceId: effectiveWorkspaceId,
    schoolName: lookup.schoolName,
    teacherName: lookup.teacherName,
  };
}

export function sanitizeDocId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
  return cleaned || `doc_${Date.now()}`;
}

export function classToKey(kelas: ClassGrade): string {
  return kelas.toLowerCase().replace(/\s+/g, '_'); // e.g. 'kelas_1'
}

export function studentDocId(kelas: ClassGrade, localId: string): string {
  return sanitizeDocId(`${classToKey(kelas)}__${localId}`);
}

export function attendanceDocId(kelas: ClassGrade, date: string): string {
  return sanitizeDocId(`${classToKey(kelas)}__${date}`);
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([k, v]) => {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    });
    return out as T;
  }
  return value;
}

function clampScore(val: number): number {
  const n = Number(val);
  if (isNaN(n)) return 0;
  return Math.max(0, Math.min(100, n));
}

function buildSchoolPayload(workspaceId: string, info: SchoolInfo) {
  return {
    workspaceId,
    schoolName: (
      String(info.schoolName || '').trim() || 'Sekolah Dasar Negeri'
    ).slice(0, 150),
    npsn: String(info.npsn || '').trim().slice(0, 20),
    subject: (String(info.subject || '').trim() || 'PJOK').slice(0, 150),
    teacherName: (String(info.teacherName || '').trim() || 'Guru PJOK').slice(
      0,
      150
    ),
    teacherNip: String(info.teacherNip || '').slice(0, 60),
    principalName: String(info.principalName || '').slice(0, 150),
    principalNip: String(info.principalNip || '').slice(0, 60),
    academicYear: (String(info.academicYear || '').trim() || '2026/2027').slice(
      0,
      40
    ),
    semester: info.semester === 'Genap' ? 'Genap' : 'Ganjil',
    kktp: clampScore(info.kktp),
    pinHash: String(info.pinHash || '').slice(0, 128),
  };
}

function buildTpDefinitionPayload(
  workspaceId: string,
  tpDef: ClassTpDefinition
) {
  const tpList = getTpListFromDefinition(tpDef)
    .slice(0, MAX_TP_COUNT)
    .map(
      (item, idx) =>
        String(item || '').trim().slice(0, 300) || `Tujuan Pembelajaran ${idx + 1}`
    );

  return {
    workspaceId,
    kelas: tpDef.kelas,
    tp1: tpList[0] ?? '',
    tp2: tpList[1] ?? '',
    tp3: tpList[2] ?? '',
    tp4: tpList[3] ?? '',
    tpList,
    clientUpdatedAt: String(tpDef.updatedAt || new Date().toISOString()).slice(
      0,
      60
    ),
  };
}

function buildStudentPayload(
  workspaceId: string,
  kelas: ClassGrade,
  s: StudentGrade
) {
  const rawTpScores =
    Array.isArray(s.tpScores) && s.tpScores.length > 0
      ? s.tpScores.slice(0, MAX_TP_COUNT).map(clampScore)
      : [
          clampScore(s.tp1Score !== undefined ? s.tp1Score : s.dailyScore),
          clampScore(s.tp2Score !== undefined ? s.tp2Score : s.dailyScore),
          clampScore(s.tp3Score !== undefined ? s.tp3Score : s.dailyScore),
          clampScore(s.tp4Score !== undefined ? s.tp4Score : s.dailyScore),
        ];

  const tp1 = rawTpScores[0] ?? 0;
  const tp2 = rawTpScores[1] ?? 0;
  const tp3 = rawTpScores[2] ?? 0;
  const tp4 = rawTpScores[3] ?? 0;
  const avgTp = calculateTpAverageFromList(rawTpScores);

  return {
    workspaceId,
    localId: sanitizeDocId(s.id),
    kelas,
    nis: String(s.nis || '').slice(0, 40),
    name: (String(s.name || '').trim() || 'Siswa').slice(0, 150),
    gender: s.gender === 'P' ? 'P' : 'L',
    tp1Score: tp1,
    tp2Score: tp2,
    tp3Score: tp3,
    tp4Score: tp4,
    tpScores: rawTpScores,
    dailyScore: avgTp,
    practicalScore: clampScore(s.practicalScore),
    midtermScore: clampScore(s.midtermScore),
    finalScore: clampScore(s.finalScore),
    finalReportScore: clampScore(s.finalReportScore),
    predicate: ['A', 'B', 'C', 'D'].includes(s.predicate) ? s.predicate : 'C',
    status: s.status === 'Remedial' ? 'Remedial' : 'Tuntas',
    notes: String(s.notes || '').slice(0, 500),
    heightCm: Math.max(0, Math.min(300, Number(s.heightCm) || 0)),
    weightKg: Math.max(0, Math.min(300, Number(s.weightKg) || 0)),
    favoriteSport: String(s.favoriteSport || '').slice(0, 100),
    isSelfRegistered: Boolean(s.isSelfRegistered),
    clientUpdatedAt: String(s.updatedAt || new Date().toISOString()).slice(
      0,
      60
    ),
  };
}

function buildAttendancePayload(
  workspaceId: string,
  kelas: ClassGrade,
  session: ClassAttendanceSession
) {
  const sanitizedRecords: Record<string, { status: string; note?: string }> =
    {};
  const entries = Object.entries(session.records || {}).slice(0, 100);
  entries.forEach(([k, v]) => {
    sanitizedRecords[sanitizeDocId(k)] = stripUndefined({
      status: v.status || 'H',
      ...(v.note ? { note: String(v.note).slice(0, 200) } : {}),
    });
  });

  return {
    workspaceId,
    kelas,
    date: (
      String(session.date || '').trim() || new Date().toISOString().slice(0, 10)
    ).slice(0, 30),
    topic: String(session.topic || '').slice(0, 200),
    records: sanitizedRecords,
    clientUpdatedAt: String(
      session.updatedAt || new Date().toISOString()
    ).slice(0, 60),
  };
}

function buildCurriculumMetaPayload(
  workspaceId: string,
  store: CurriculumStoreState
) {
  return {
    workspaceId,
    sourceFileName: String(store.sourceFileName || '').slice(0, 200),
    importedAt: String(store.importedAt || '').slice(0, 60),
    detectedSheets: (store.detectedSheets || []).slice(0, 40).map((s) => String(s)),
  };
}

function buildCurriculumClassPayload(
  workspaceId: string,
  pkg: ClassCurriculumPackage
) {
  return stripUndefined({
    workspaceId,
    kelas: pkg.kelas,
    fase: pkg.fase,
    identity: { ...pkg.identity },
    cpSourceSheet: String(pkg.cpSourceSheet || '').slice(0, 120),
    atpSourceSheet: String(pkg.atpSourceSheet || '').slice(0, 120),
    cpRows: (pkg.cpRows || []).slice(0, 30),
    atpRows: (pkg.atpRows || []).slice(0, 60),
    protaRows: (pkg.protaRows || []).slice(0, 60),
    promesRows: (pkg.promesRows || []).slice(0, 60),
    materials: (pkg.materials || []).slice(0, 60),
    modulAjarList: (pkg.modulAjarList || []).slice(0, 60),
    assessmentPackage: { ...pkg.assessmentPackage },
    totalJpSemester1: Math.max(
      0,
      Math.min(500, Number(pkg.totalJpSemester1) || 0)
    ),
    packageUpdatedAt: String(
      pkg.updatedAt || new Date().toISOString()
    ).slice(0, 60),
  });
}

export async function syncSchoolInfoToCloud(
  workspaceId: string,
  info: SchoolInfo,
  existsInCloud: boolean
): Promise<void> {
  const path = `workspaces/${workspaceId}/settings/schoolInfo`;
  const ref = doc(db, 'workspaces', workspaceId, 'settings', 'schoolInfo');
  const payload = buildSchoolPayload(workspaceId, info);
  try {
    if (existsInCloud) {
      const { workspaceId: _ignore, ...updatable } = payload;
      await updateDoc(ref, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      existsInCloud ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function syncTpDefinitionToCloud(
  workspaceId: string,
  tpDef: ClassTpDefinition,
  knownClassKeys: Set<string>
): Promise<void> {
  const key = classToKey(tpDef.kelas);
  const path = `workspaces/${workspaceId}/tpDefinitions/${key}`;
  const ref = doc(db, 'workspaces', workspaceId, 'tpDefinitions', key);
  const payload = buildTpDefinitionPayload(workspaceId, tpDef);
  const exists = knownClassKeys.has(key);
  try {
    if (exists) {
      const { workspaceId: _ignore, ...updatable } = payload;
      await updateDoc(ref, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      knownClassKeys.add(key);
    }
  } catch (error) {
    handleFirestoreError(
      error,
      exists ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function syncClassStudentsToCloud(
  workspaceId: string,
  kelas: ClassGrade,
  students: StudentGrade[],
  knownCloudIds: Set<string>
): Promise<void> {
  const prefix = `${classToKey(kelas)}__`;
  const targetDocIds = new Set(students.map((s) => studentDocId(kelas, s.id)));
  const path = `workspaces/${workspaceId}/students`;

  try {
    // Delete students removed from this class
    for (const existingId of Array.from(knownCloudIds)) {
      if (existingId.startsWith(prefix) && !targetDocIds.has(existingId)) {
        await deleteDoc(
          doc(db, 'workspaces', workspaceId, 'students', existingId)
        );
        knownCloudIds.delete(existingId);
      }
    }

    // Batch creates/updates (max 400 per batch)
    for (let i = 0; i < students.length; i += 400) {
      const batch = writeBatch(db);
      const chunk = students.slice(i, i + 400);
      chunk.forEach((student) => {
        const docId = studentDocId(kelas, student.id);
        const ref = doc(db, 'workspaces', workspaceId, 'students', docId);
        const payload = buildStudentPayload(workspaceId, kelas, student);
        if (knownCloudIds.has(docId)) {
          const { workspaceId: _ignore, ...updatable } = payload;
          batch.update(ref, {
            ...updatable,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(ref, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          knownCloudIds.add(docId);
        }
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncClassAttendanceToCloud(
  workspaceId: string,
  kelas: ClassGrade,
  sessions: ClassAttendanceSession[],
  knownCloudIds: Set<string>
): Promise<void> {
  const prefix = `${classToKey(kelas)}__`;
  const targetDocIds = new Set(
    sessions.map((s) => attendanceDocId(kelas, s.date))
  );
  const path = `workspaces/${workspaceId}/attendanceSessions`;

  try {
    for (const existingId of Array.from(knownCloudIds)) {
      if (existingId.startsWith(prefix) && !targetDocIds.has(existingId)) {
        await deleteDoc(
          doc(db, 'workspaces', workspaceId, 'attendanceSessions', existingId)
        );
        knownCloudIds.delete(existingId);
      }
    }

    for (const session of sessions) {
      const docId = attendanceDocId(kelas, session.date);
      const ref = doc(
        db,
        'workspaces',
        workspaceId,
        'attendanceSessions',
        docId
      );
      const payload = buildAttendancePayload(workspaceId, kelas, session);
      if (knownCloudIds.has(docId)) {
        const { workspaceId: _ignore, ...updatable } = payload;
        await updateDoc(ref, {
          ...updatable,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        knownCloudIds.add(docId);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncCurriculumStoreToCloud(
  workspaceId: string,
  store: CurriculumStoreState,
  knownClassKeys: Set<string>,
  hasMetaInCloud: boolean
): Promise<void> {
  const metaPath = `workspaces/${workspaceId}/curriculumMeta/active`;
  try {
    const metaRef = doc(
      db,
      'workspaces',
      workspaceId,
      'curriculumMeta',
      'active'
    );
    const metaPayload = buildCurriculumMetaPayload(workspaceId, store);
    if (hasMetaInCloud) {
      const { workspaceId: _ignore, ...updatable } = metaPayload;
      await updateDoc(metaRef, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(metaRef, {
        ...metaPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      hasMetaInCloud ? OperationType.UPDATE : OperationType.CREATE,
      metaPath
    );
  }

  for (const cls of ALL_CURRICULUM_CLASSES) {
    const pkg = store.classes[cls];
    if (!pkg) continue;
    const key = classToKey(cls);
    const classPath = `workspaces/${workspaceId}/curriculumClasses/${key}`;
    try {
      const ref = doc(db, 'workspaces', workspaceId, 'curriculumClasses', key);
      const payload = buildCurriculumClassPayload(workspaceId, pkg);
      if (knownClassKeys.has(key)) {
        const { workspaceId: _ignore, ...updatable } = payload;
        await updateDoc(ref, {
          ...updatable,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        knownClassKeys.add(key);
      }
    } catch (error) {
      handleFirestoreError(
        error,
        knownClassKeys.has(key) ? OperationType.UPDATE : OperationType.CREATE,
        classPath
      );
    }
  }
}

export interface CloudSnapshotCallbacks {
  onSchoolInfo: (info: SchoolInfo) => void;
  onTpDefinitions: (
    defs: Record<ClassGrade, ClassTpDefinition>,
    cloudKeys: Set<string>
  ) => void;
  onStudentsByClass: (
    byClass: Record<ClassGrade, StudentGrade[]>,
    cloudIds: Set<string>
  ) => void;
  onAttendanceByClass: (
    byClass: Record<ClassGrade, ClassAttendanceSession[]>,
    cloudIds: Set<string>
  ) => void;
  onCurriculumStore: (
    store: CurriculumStoreState,
    cloudClassKeys: Set<string>,
    hasMeta: boolean
  ) => void;
  onMetaStatus: (hasSettings: boolean, hasMeta: boolean) => void;
}

/**
 * Push ONLY this specific workspaceId's local storage to cloud if its cloud slices are still empty,
 * strictly isolated by workspaceId so another school's data never leaks.
 */
export async function bootstrapCloudFromLocalIfEmpty(
  workspaceId: string
): Promise<void> {
  const settingsQ = query(
    collection(db, 'workspaces', workspaceId, 'settings'),
    where('workspaceId', '==', workspaceId)
  );
  const tpDefsQ = query(
    collection(db, 'workspaces', workspaceId, 'tpDefinitions'),
    where('workspaceId', '==', workspaceId)
  );
  const studentsQ = query(
    collection(db, 'workspaces', workspaceId, 'students'),
    where('workspaceId', '==', workspaceId)
  );
  const attQ = query(
    collection(db, 'workspaces', workspaceId, 'attendanceSessions'),
    where('workspaceId', '==', workspaceId)
  );
  const currMetaQ = query(
    collection(db, 'workspaces', workspaceId, 'curriculumMeta'),
    where('workspaceId', '==', workspaceId)
  );
  const currClsQ = query(
    collection(db, 'workspaces', workspaceId, 'curriculumClasses'),
    where('workspaceId', '==', workspaceId)
  );

  let settingsSnap, tpDefsSnap, studentsSnap, attSnap, currMetaSnap, currClsSnap;

  try {
    [
      settingsSnap,
      tpDefsSnap,
      studentsSnap,
      attSnap,
      currMetaSnap,
      currClsSnap,
    ] = await Promise.all([
      getDocs(settingsQ),
      getDocs(tpDefsQ),
      getDocs(studentsQ),
      getDocs(attQ),
      getDocs(currMetaQ),
      getDocs(currClsQ),
    ]);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.LIST,
      `workspaces/${workspaceId}`
    );
  }

  // 1. Settings
  const localInfo = loadSchoolInfo(workspaceId);
  if (settingsSnap.empty) {
    await syncSchoolInfoToCloud(workspaceId, localInfo, false);
  }

  // 2. TP Definitions
  if (tpDefsSnap.empty) {
    const localDefs = loadAllTpDefinitions(workspaceId);
    const emptyTpSet = new Set<string>();
    for (const cls of ALL_CLASSES) {
      await syncTpDefinitionToCloud(workspaceId, localDefs[cls], emptyTpSet);
    }
  }

  // 3. Students (scoped strictly to workspaceId!)
  if (studentsSnap.empty) {
    const emptySet = new Set<string>();
    for (const cls of ALL_CLASSES) {
      let localStudents = loadClassGrades(cls, workspaceId);
      // If an earlier version initialized empty [] for a brand-new school without manual clear, seed starter grades
      if (
        localStudents.length === 0 &&
        typeof window !== 'undefined' &&
        !localStorage.getItem(`pjok_ws__${workspaceId}__cleared_${cls}`)
      ) {
        localStudents = loadClassGrades(cls, workspaceId);
        if (localStudents.length === 0) {
          localStorage.removeItem(`pjok_ws__${workspaceId}__grades_${cls}`);
          localStudents = loadClassGrades(cls, workspaceId);
        }
      }
      if (localStudents.length > 0) {
        await syncClassStudentsToCloud(
          workspaceId,
          cls,
          localStudents,
          emptySet
        );
      }
    }
  }

  // 4. Attendance (scoped strictly to workspaceId!)
  if (attSnap.empty) {
    const emptySet = new Set<string>();
    for (const cls of ALL_CLASSES) {
      const localSessions = loadClassAttendance(cls, workspaceId);
      if (localSessions.length > 0) {
        await syncClassAttendanceToCloud(
          workspaceId,
          cls,
          localSessions,
          emptySet
        );
      }
    }
  }

  // 5. Curriculum (scoped strictly to workspaceId!)
  const isDefault = !workspaceId || workspaceId === DEFAULT_WORKSPACE_ID;
  const needsStarterCurriculumUpgrade =
    !isDefault &&
    !currMetaSnap.empty &&
    !String(currMetaSnap.docs[0].data().sourceFileName || '').trim() &&
    currClsSnap.docs.every((d) => {
      const rows = d.data().atpRows;
      return !Array.isArray(rows) || rows.length === 0;
    });

  if (currMetaSnap.empty && currClsSnap.empty) {
    const localCurr = loadCurriculumStore(workspaceId, localInfo);
    await syncCurriculumStoreToCloud(
      workspaceId,
      localCurr,
      new Set<string>(),
      false
    );
  } else if (needsStarterCurriculumUpgrade) {
    const starterCurr = createInitialCurriculumStore(localInfo, false);
    saveCurriculumStore(starterCurr, workspaceId);
    const existingKeys = new Set(currClsSnap.docs.map((d) => d.id));
    await syncCurriculumStoreToCloud(
      workspaceId,
      starterCurr,
      existingKeys,
      true
    );
  }
}

export function subscribeWorkspaceCloudData(
  workspaceId: string,
  callbacks: CloudSnapshotCallbacks
): () => void {
  const unsubscribes: Array<() => void> = [];

  let latestMeta: {
    sourceFileName: string | null;
    importedAt: string | null;
    detectedSheets: string[];
  } = {
    sourceFileName: null,
    importedAt: null,
    detectedSheets: [],
  };
  let hasMeta = false;
  let latestCurriculumClasses: Record<ClassGrade, ClassCurriculumPackage> =
    loadCurriculumStore(workspaceId).classes;
  const knownCurriculumKeys = new Set<string>();

  const emitCurriculum = () => {
    const nextStore: CurriculumStoreState = {
      sourceFileName: latestMeta.sourceFileName,
      importedAt: latestMeta.importedAt,
      detectedSheets: latestMeta.detectedSheets,
      classes: latestCurriculumClasses,
    };
    saveCurriculumStore(nextStore, workspaceId);
    callbacks.onCurriculumStore(nextStore, knownCurriculumKeys, hasMeta);
  };

  // 1. Settings listener
  const settingsQ = query(
    collection(db, 'workspaces', workspaceId, 'settings'),
    where('workspaceId', '==', workspaceId)
  );
  unsubscribes.push(
    onSnapshot(
      settingsQ,
      (snap) => {
        if (snap.empty && snap.metadata.fromCache) return;
        const hasSettings = !snap.empty;
        callbacks.onMetaStatus(hasSettings, hasMeta);
        if (!snap.empty) {
          const data = snap.docs[0].data();
          const info: SchoolInfo = {
            schoolName: String(data.schoolName || 'Sekolah Dasar Negeri'),
            npsn: typeof data.npsn === 'string' ? data.npsn : '',
            subject: String(data.subject || 'PJOK'),
            teacherName: String(data.teacherName || ''),
            teacherNip: String(data.teacherNip || ''),
            principalName: String(data.principalName || ''),
            principalNip: String(data.principalNip || ''),
            academicYear: String(data.academicYear || '2026/2027'),
            semester: data.semester === 'Genap' ? 'Genap' : 'Ganjil',
            kktp: Number(data.kktp) || 70,
            pinHash: typeof data.pinHash === 'string' ? data.pinHash : '',
          };
          saveSchoolInfo(info, workspaceId);
          upsertSavedSchoolOnDevice({
            workspaceId,
            schoolName: info.schoolName,
            teacherName: info.teacherName || 'Guru PJOK',
            npsn: info.npsn,
            hasPin: Boolean(info.pinHash),
            verifiedPinHash: info.pinHash || undefined,
          });
          callbacks.onSchoolInfo(info);
        }
      },
      (error) =>
        handleFirestoreError(
          error,
          OperationType.LIST,
          `workspaces/${workspaceId}/settings`
        )
    )
  );

  // 2. TP Definitions listener
  const tpDefsQ = query(
    collection(db, 'workspaces', workspaceId, 'tpDefinitions'),
    where('workspaceId', '==', workspaceId)
  );
  unsubscribes.push(
    onSnapshot(
      tpDefsQ,
      (snap) => {
        if (snap.empty && snap.metadata.fromCache) return;
        const merged = createInitialTpDefinitionsMap();
        const localCurrent = loadAllTpDefinitions(workspaceId);
        ALL_CLASSES.forEach((cls) => {
          merged[cls] = localCurrent[cls];
        });
        const cloudKeys = new Set<string>();

        snap.docs.forEach((docSnap) => {
          cloudKeys.add(docSnap.id);
          const d = docSnap.data();
          const cls = d.kelas as ClassGrade;
          if (!merged[cls]) return;
          const cloudList =
            Array.isArray(d.tpList) && d.tpList.length > 0
              ? d.tpList
                  .slice(0, MAX_TP_COUNT)
                  .map(
                    (v: unknown, idx: number) =>
                      String(v ?? '').trim().slice(0, 300) ||
                      `Tujuan Pembelajaran ${idx + 1}`
                  )
              : [
                  typeof d.tp1 === 'string' ? d.tp1 : merged[cls].tp1,
                  typeof d.tp2 === 'string' ? d.tp2 : merged[cls].tp2,
                  typeof d.tp3 === 'string' ? d.tp3 : merged[cls].tp3,
                  typeof d.tp4 === 'string' ? d.tp4 : merged[cls].tp4,
                ];

          merged[cls] = {
            kelas: cls,
            tp1: cloudList[0] ?? '',
            tp2: cloudList[1] ?? '',
            tp3: cloudList[2] ?? '',
            tp4: cloudList[3] ?? '',
            tpList: cloudList,
            updatedAt: String(d.clientUpdatedAt || new Date().toISOString()),
          };
        });

        saveAllTpDefinitions(merged, workspaceId);
        callbacks.onTpDefinitions(merged, cloudKeys);
      },
      (error) =>
        handleFirestoreError(
          error,
          OperationType.LIST,
          `workspaces/${workspaceId}/tpDefinitions`
        )
    )
  );

  // 3. Students listener
  const studentsQ = query(
    collection(db, 'workspaces', workspaceId, 'students'),
    where('workspaceId', '==', workspaceId)
  );
  unsubscribes.push(
    onSnapshot(
      studentsQ,
      (snap) => {
        if (snap.empty && snap.metadata.fromCache) return;
        const byClass: Record<ClassGrade, StudentGrade[]> = {
          'Kelas 1': [],
          'Kelas 2': [],
          'Kelas 3': [],
          'Kelas 4': [],
          'Kelas 5': [],
          'Kelas 6': [],
        };
        const cloudIds = new Set<string>();
        const currentKktp = loadSchoolInfo(workspaceId).kktp;

        snap.docs.forEach((docSnap) => {
          cloudIds.add(docSnap.id);
          const d = docSnap.data();
          const cls = d.kelas as ClassGrade;
          if (!byClass[cls]) return;

          byClass[cls].push(
            normalizeStudentGrade(
              {
                id: String(d.localId || docSnap.id),
                nis: String(d.nis || ''),
                name: String(d.name || ''),
                gender: d.gender === 'P' ? 'P' : 'L',
                tp1Score:
                  d.tp1Score !== undefined ? Number(d.tp1Score) : undefined,
                tp2Score:
                  d.tp2Score !== undefined ? Number(d.tp2Score) : undefined,
                tp3Score:
                  d.tp3Score !== undefined ? Number(d.tp3Score) : undefined,
                tp4Score:
                  d.tp4Score !== undefined ? Number(d.tp4Score) : undefined,
                tpScores: Array.isArray(d.tpScores)
                  ? d.tpScores.map((n: unknown) => Number(n) || 0)
                  : undefined,
                dailyScore: Number(d.dailyScore) || 0,
                practicalScore: Number(d.practicalScore) || 0,
                midtermScore: Number(d.midtermScore) || 0,
                finalScore: Number(d.finalScore) || 0,
                finalReportScore: Number(d.finalReportScore) || 0,
                notes: d.notes ? String(d.notes) : undefined,
                heightCm:
                  Number(d.heightCm) > 0 ? Number(d.heightCm) : undefined,
                weightKg:
                  Number(d.weightKg) > 0 ? Number(d.weightKg) : undefined,
                favoriteSport: d.favoriteSport
                  ? String(d.favoriteSport)
                  : undefined,
                isSelfRegistered: Boolean(d.isSelfRegistered),
                updatedAt: String(
                  d.clientUpdatedAt || new Date().toISOString()
                ),
              },
              currentKktp
            )
          );
        });

        ALL_CLASSES.forEach((cls) => {
          byClass[cls].sort((a, b) => a.name.localeCompare(b.name, 'id'));
          saveClassGrades(cls, byClass[cls], workspaceId);
        });
        callbacks.onStudentsByClass(byClass, cloudIds);
      },
      (error) =>
        handleFirestoreError(
          error,
          OperationType.LIST,
          `workspaces/${workspaceId}/students`
        )
    )
  );

  // 4. Attendance listener
  const attQ = query(
    collection(db, 'workspaces', workspaceId, 'attendanceSessions'),
    where('workspaceId', '==', workspaceId)
  );
  unsubscribes.push(
    onSnapshot(
      attQ,
      (snap) => {
        const byClass: Record<ClassGrade, ClassAttendanceSession[]> = {
          'Kelas 1': [],
          'Kelas 2': [],
          'Kelas 3': [],
          'Kelas 4': [],
          'Kelas 5': [],
          'Kelas 6': [],
        };
        const cloudIds = new Set<string>();

        snap.docs.forEach((docSnap) => {
          cloudIds.add(docSnap.id);
          const d = docSnap.data();
          const cls = d.kelas as ClassGrade;
          if (!byClass[cls]) return;
          byClass[cls].push({
            date: String(d.date || ''),
            topic: String(d.topic || ''),
            records: (d.records || {}) as ClassAttendanceSession['records'],
            updatedAt: String(d.clientUpdatedAt || new Date().toISOString()),
          });
        });

        ALL_CLASSES.forEach((cls) => {
          byClass[cls].sort((a, b) => b.date.localeCompare(a.date));
          saveClassAttendance(cls, byClass[cls], workspaceId);
        });
        callbacks.onAttendanceByClass(byClass, cloudIds);
      },
      (error) =>
        handleFirestoreError(
          error,
          OperationType.LIST,
          `workspaces/${workspaceId}/attendanceSessions`
        )
    )
  );

  // 5. Curriculum meta listener
  const currMetaQ = query(
    collection(db, 'workspaces', workspaceId, 'curriculumMeta'),
    where('workspaceId', '==', workspaceId)
  );
  unsubscribes.push(
    onSnapshot(
      currMetaQ,
      (snap) => {
        hasMeta = !snap.empty;
        if (!snap.empty) {
          const d = snap.docs[0].data();
          latestMeta = {
            sourceFileName: d.sourceFileName ? String(d.sourceFileName) : null,
            importedAt: d.importedAt ? String(d.importedAt) : null,
            detectedSheets: Array.isArray(d.detectedSheets)
              ? d.detectedSheets
              : [],
          };
          emitCurriculum();
        }
      },
      (error) =>
        handleFirestoreError(
          error,
          OperationType.LIST,
          `workspaces/${workspaceId}/curriculumMeta`
        )
    )
  );

  // 6. Curriculum classes listener
  const currClsQ = query(
    collection(db, 'workspaces', workspaceId, 'curriculumClasses'),
    where('workspaceId', '==', workspaceId)
  );
  unsubscribes.push(
    onSnapshot(
      currClsQ,
      (snap) => {
        if (!snap.empty) {
          const updatedClasses = { ...latestCurriculumClasses };
          knownCurriculumKeys.clear();
          snap.docs.forEach((docSnap) => {
            knownCurriculumKeys.add(docSnap.id);
            const d = docSnap.data();
            const cls = d.kelas as ClassGrade;
            if (!cls || !updatedClasses[cls]) return;
            updatedClasses[cls] = {
              kelas: cls,
              fase: d.fase,
              identity: d.identity,
              cpSourceSheet: d.cpSourceSheet ? String(d.cpSourceSheet) : null,
              atpSourceSheet: d.atpSourceSheet ? String(d.atpSourceSheet) : null,
              cpRows: Array.isArray(d.cpRows) ? d.cpRows : [],
              atpRows: Array.isArray(d.atpRows) ? d.atpRows : [],
              protaRows: Array.isArray(d.protaRows) ? d.protaRows : [],
              promesRows: Array.isArray(d.promesRows) ? d.promesRows : [],
              materials: Array.isArray(d.materials) ? d.materials : [],
              modulAjarList: Array.isArray(d.modulAjarList)
                ? d.modulAjarList
                : [],
              assessmentPackage: d.assessmentPackage,
              totalJpSemester1: Number(d.totalJpSemester1) || 0,
              updatedAt: String(d.packageUpdatedAt || new Date().toISOString()),
            };
          });
          latestCurriculumClasses = updatedClasses;
          emitCurriculum();
        }
      },
      (error) =>
        handleFirestoreError(
          error,
          OperationType.LIST,
          `workspaces/${workspaceId}/curriculumClasses`
        )
    )
  );

  return () => {
    unsubscribes.forEach((u) => u());
  };
}
