import React, { useState, useEffect, useRef } from 'react';
import { Header, type CloudSyncStatus } from './components/Header';
import { ClassNavigation } from './components/ClassNavigation';
import { StatsCards } from './components/StatsCards';
import { ClassAnalyticsDashboard } from './components/ClassAnalyticsDashboard';
import { GradeForm } from './components/GradeForm';
import { GradeTable, GradeScoreField } from './components/GradeTable';
import { SchoolSettingsModal } from './components/SchoolSettingsModal';
import { SelfRegistrationModal } from './components/SelfRegistrationModal';
import { UploadClassDataModal } from './components/UploadClassDataModal';
import { AttendancePanel } from './components/AttendancePanel';
import { ConfirmModal } from './components/ConfirmModal';
import { PrintSheet } from './components/PrintSheet';
import { PrintAttendanceSheet } from './components/PrintAttendanceSheet';
import { PrintPreviewModal } from './components/PrintPreviewModal';
import { LearningToolsPanel } from './components/LearningToolsPanel';
import { TpDefinitionPanel } from './components/TpDefinitionPanel';
import { SchoolLoginScreen } from './components/SchoolLoginScreen';
import {
  StudentGrade,
  ClassGrade,
  ClassTpDefinition,
  SchoolInfo,
  ClassAttendanceSession,
  CurriculumStoreState,
} from './types';
import {
  createInitialTpDefinitionsMap,
  createNeutralSchoolInfo,
  getStarterGradesForClass,
  loadAllTpDefinitions,
  saveAllTpDefinitions,
  loadClassGrades,
  saveClassGrades,
  loadSchoolInfo,
  saveSchoolInfo,
  loadClassAttendance,
  saveClassAttendance,
} from './utils/storage';
import { createInitialCurriculumStore } from './utils/curriculumGenerator';
import {
  loadCurriculumStore,
  saveCurriculumStore,
} from './utils/curriculumStorage';
import {
  bootstrapCloudFromLocalIfEmpty,
  clearActiveSchoolSession,
  consumeSyncParamFromUrl,
  getSavedWorkspaceId,
  hasSavedActiveSession,
  loginToSchoolWorkspace,
  markActiveSchoolSession,
  setActiveWorkspaceId,
  subscribeWorkspaceCloudData,
  syncClassAttendanceToCloud,
  syncClassStudentsToCloud,
  syncCurriculumStoreToCloud,
  syncSchoolInfoToCloud,
  syncTpDefinitionToCloud,
  upsertSavedSchoolOnDevice,
} from './utils/cloudSync';
import {
  calculateFinalScoreFromList,
  calculatePredicate,
  calculateStatus,
  calculateTpAverageFromList,
  getStudentTpScores,
  getTpListFromDefinition,
  recalculateStudentWithTpCount,
} from './utils/gradeCalculations';
import {
  exportToExcel,
  exportToCsv,
  exportAttendanceToExcel,
} from './utils/exportExcel';
import {
  type PartialTpDefinition,
  type ParsedClassSheet,
} from './utils/fileUploadParser';
import { downloadStandaloneHtmlFile } from './utils/generateStandaloneHtml';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
} from 'lucide-react';

const ALL_CLASSES: ClassGrade[] = [
  'Kelas 1',
  'Kelas 2',
  'Kelas 3',
  'Kelas 4',
  'Kelas 5',
  'Kelas 6',
];

export default function App() {
  const [pendingSyncCode] = useState<string | null>(() => consumeSyncParamFromUrl());
  const [initialAuthWorkspace] = useState<string>(() => {
    if (hasSavedActiveSession()) {
      return getSavedWorkspaceId() || '';
    }
    return '';
  });
  const [workspaceId, setWorkspaceId] = useState<string>(initialAuthWorkspace);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(
    () => !pendingSyncCode && Boolean(initialAuthWorkspace)
  );
  const [isResolvingSyncLink, setIsResolvingSyncLink] = useState<boolean>(() =>
    Boolean(pendingSyncCode)
  );
  const [loginPrompt, setLoginPrompt] = useState<{
    code: string;
    needsPin: boolean;
    schoolName: string;
    error: string | null;
  }>({
    code: '',
    needsPin: false,
    schoolName: '',
    error: null,
  });

  const [currentClass, setCurrentClass] = useState<ClassGrade>('Kelas 1');
  const [activeSection, setActiveSection] = useState<
    'grades' | 'attendance' | 'curriculum'
  >('grades');
  const [students, setStudents] = useState<StudentGrade[]>([]);
  const [attendanceSessions, setAttendanceSessions] = useState<ClassAttendanceSession[]>([]);
  const [curriculumStore, setCurriculumStore] = useState<CurriculumStoreState>(() => {
    if (initialAuthWorkspace) {
      return loadCurriculumStore(
        initialAuthWorkspace,
        loadSchoolInfo(initialAuthWorkspace)
      );
    }
    return createInitialCurriculumStore(createNeutralSchoolInfo(), false);
  });
  const [tpDefinitions, setTpDefinitions] = useState<
    Record<ClassGrade, ClassTpDefinition>
  >(() =>
    initialAuthWorkspace
      ? loadAllTpDefinitions(initialAuthWorkspace)
      : createInitialTpDefinitionsMap()
  );
  const [editingStudent, setEditingStudent] = useState<StudentGrade | null>(null);
  const [schoolInfo, setSchoolInfo] = useState<SchoolInfo>(() =>
    initialAuthWorkspace
      ? loadSchoolInfo(initialAuthWorkspace)
      : createNeutralSchoolInfo()
  );
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isSelfRegOpen, setIsSelfRegOpen] = useState(false);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [printPreviewMode, setPrintPreviewMode] = useState<'grades' | 'attendance' | null>(null);
  const [notification, setNotification] = useState<{
    message: string;
    type: 'success' | 'error';
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    variant: 'danger' | 'primary';
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    confirmLabel: 'Ya, Hapus',
    variant: 'danger',
    onConfirm: () => {},
  });

  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('syncing');
  const currentClassRef = useRef<ClassGrade>(currentClass);
  const cloudStudentIdsRef = useRef<Set<string>>(new Set());
  const cloudSessionIdsRef = useRef<Set<string>>(new Set());
  const cloudCurriculumKeysRef = useRef<Set<string>>(new Set());
  const cloudTpKeysRef = useRef<Set<string>>(new Set());
  const hasCloudSettingsRef = useRef<boolean>(false);
  const hasCloudCurriculumMetaRef = useRef<boolean>(false);

  useEffect(() => {
    currentClassRef.current = currentClass;
  }, [currentClass]);

  // Student counts cache for each class
  const [studentCounts, setStudentCounts] = useState<Record<ClassGrade, number>>({
    'Kelas 1': 0,
    'Kelas 2': 0,
    'Kelas 3': 0,
    'Kelas 4': 0,
    'Kelas 5': 0,
    'Kelas 6': 0,
  });

  const refreshAllCounts = (wsId: string = workspaceId) => {
    const counts: Record<ClassGrade, number> = {
      'Kelas 1': 0,
      'Kelas 2': 0,
      'Kelas 3': 0,
      'Kelas 4': 0,
      'Kelas 5': 0,
      'Kelas 6': 0,
    };
    ALL_CLASSES.forEach((cls) => {
      const list = loadClassGrades(cls, wsId);
      counts[cls] = list.length;
    });
    setStudentCounts(counts);
  };

  const loadScopedWorkspaceIntoState = (wsId: string, resetClass = true) => {
    const info = loadSchoolInfo(wsId);
    const tpDefs = loadAllTpDefinitions(wsId);
    const curr = loadCurriculumStore(wsId, info);
    const targetCls: ClassGrade = resetClass ? 'Kelas 1' : currentClassRef.current;

    if (resetClass) {
      setCurrentClass('Kelas 1');
    }
    setEditingStudent(null);
    setSchoolInfo(info);
    setTpDefinitions(tpDefs);
    setCurriculumStore(curr);
    setStudents(loadClassGrades(targetCls, wsId));
    setAttendanceSessions(loadClassAttendance(targetCls, wsId));
    refreshAllCounts(wsId);
  };

  // Update browser tab title dynamically to match the active school
  useEffect(() => {
    if (isAuthenticated && schoolInfo.schoolName) {
      document.title = `Sistem Nilai PJOK - ${schoolInfo.schoolName}`;
    } else {
      document.title = 'Sistem Pengolahan Nilai PJOK SD';
    }
  }, [isAuthenticated, schoolInfo.schoolName]);

  // Resolve incoming ?sync= link on startup
  useEffect(() => {
    if (!pendingSyncCode) return;
    let active = true;

    const resolveSyncLink = async () => {
      try {
        const res = await loginToSchoolWorkspace({ workspaceId: pendingSyncCode });
        if (!active) return;
        if (res.ok) {
          setWorkspaceId(res.workspaceId);
          loadScopedWorkspaceIntoState(res.workspaceId, true);
          setActiveSection('grades');
          setIsAuthenticated(true);
          showToast(
            `Terhubung ke ruang data "${res.schoolName || res.workspaceId}".`
          );
        } else {
          setLoginPrompt({
            code: res.workspaceId || pendingSyncCode,
            needsPin: Boolean(res.needsPin),
            schoolName: res.schoolName || '',
            error: res.error || null,
          });
          setIsAuthenticated(false);
        }
      } catch {
        if (!active) return;
        setLoginPrompt({
          code: pendingSyncCode,
          needsPin: false,
          schoolName: '',
          error: 'Gagal membuka link sinkronisasi sekolah. Silakan coba masuk manual.',
        });
        setIsAuthenticated(false);
      } finally {
        if (active) setIsResolvingSyncLink(false);
      }
    };

    void resolveSyncLink();
    return () => {
      active = false;
    };
  }, [pendingSyncCode]);

  // Load students and attendance for active class & workspace
  useEffect(() => {
    if (!isAuthenticated || !workspaceId) return;
    const loaded = loadClassGrades(currentClass, workspaceId);
    const loadedAttendance = loadClassAttendance(currentClass, workspaceId);
    setStudents(loaded);
    setAttendanceSessions(loadedAttendance);
    refreshAllCounts(workspaceId);
  }, [currentClass, workspaceId, isAuthenticated]);

  // Automatic Cross-Device Cloud Sync (Komputer & HP) strictly scoped to workspaceId
  useEffect(() => {
    if (!isAuthenticated || !workspaceId) return;
    let unsubCloud: (() => void) | null = null;
    let isMounted = true;

    cloudStudentIdsRef.current = new Set();
    cloudSessionIdsRef.current = new Set();
    cloudCurriculumKeysRef.current = new Set();
    cloudTpKeysRef.current = new Set();
    hasCloudSettingsRef.current = false;
    hasCloudCurriculumMetaRef.current = false;
    setCloudSyncStatus('syncing');

    const startSync = async () => {
      try {
        await bootstrapCloudFromLocalIfEmpty(workspaceId);
        if (!isMounted) return;

        unsubCloud = subscribeWorkspaceCloudData(workspaceId, {
          onSchoolInfo: (info) => {
            if (!isMounted) return;
            setSchoolInfo(info);
            setCloudSyncStatus('synced');
          },
          onTpDefinitions: (defs, cloudKeys) => {
            if (!isMounted) return;
            cloudTpKeysRef.current = cloudKeys;
            setTpDefinitions(defs);
            setCloudSyncStatus('synced');
          },
          onStudentsByClass: (byClass, cloudIds) => {
            if (!isMounted) return;
            cloudStudentIdsRef.current = cloudIds;
            const activeCls = currentClassRef.current;
            setStudents(byClass[activeCls] || []);
            refreshAllCounts(workspaceId);
            setCloudSyncStatus('synced');
          },
          onAttendanceByClass: (byClass, cloudIds) => {
            if (!isMounted) return;
            cloudSessionIdsRef.current = cloudIds;
            const activeCls = currentClassRef.current;
            setAttendanceSessions(byClass[activeCls] || []);
            setCloudSyncStatus('synced');
          },
          onCurriculumStore: (nextStore, cloudKeys, hasMeta) => {
            if (!isMounted) return;
            cloudCurriculumKeysRef.current = cloudKeys;
            hasCloudCurriculumMetaRef.current = hasMeta;
            setCurriculumStore(nextStore);
            setCloudSyncStatus('synced');
          },
          onMetaStatus: (hasSettings, hasMeta) => {
            hasCloudSettingsRef.current = hasSettings;
            hasCloudCurriculumMetaRef.current = hasMeta;
          },
        });
      } catch (err) {
        console.error('Cloud sync bootstrap error:', err);
        if (isMounted) {
          setCloudSyncStatus('error');
          showToast(
            'Gagal menyinkronkan data ke cloud. Data lokal tetap aman tersimpan.',
            'error'
          );
        }
      }
    };

    void startSync();

    return () => {
      isMounted = false;
      if (unsubCloud) unsubCloud();
    };
  }, [workspaceId, isAuthenticated]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setNotification({ message: msg, type });
    toastTimerRef.current = window.setTimeout(() => {
      setNotification(null);
      toastTimerRef.current = null;
    }, 3500);
  };

  const closeConfirmDialog = () => {
    setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
  };

  const handleAuthenticatedSchool = (
    nextWorkspaceId: string,
    isNewRegistration = false,
    rememberOnDevice = true
  ) => {
    setActiveWorkspaceId(nextWorkspaceId, rememberOnDevice);
    markActiveSchoolSession(rememberOnDevice);
    setWorkspaceId(nextWorkspaceId);
    setLoginPrompt({ code: '', needsPin: false, schoolName: '', error: null });
    loadScopedWorkspaceIntoState(nextWorkspaceId, true);
    setActiveSection('grades');
    setIsAuthenticated(true);
    if (isNewRegistration) {
      showToast(
        `Ruang sekolah baru siap! Kode Sekolah Anda: "${nextWorkspaceId}". Simpan kode ini untuk login di perangkat lain.`
      );
    } else {
      const info = loadSchoolInfo(nextWorkspaceId);
      showToast(`Selamat datang di ruang data ${info.schoolName}.`);
    }
  };

  const handleExitToSchoolPortal = (message: string) => {
    clearActiveSchoolSession();
    setEditingStudent(null);
    setIsSettingsOpen(false);
    setIsSelfRegOpen(false);
    setIsUploadModalOpen(false);
    setPrintPreviewMode(null);
    setLoginPrompt({ code: '', needsPin: false, schoolName: '', error: null });
    setIsAuthenticated(false);
    showToast(message);
  };

  const handleCopySyncLink = () => {
    const url = new URL(window.location.href);
    url.searchParams.set('sync', workspaceId);
    const shareUrl = url.toString();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(shareUrl)
        .then(() => {
          showToast(
            'Link sinkronisasi sekolah berhasil disalin! Buka link ini di HP/komputer lain tanpa login Google.'
          );
        })
        .catch(() => {
          showToast(`Gunakan kode sekolah "${workspaceId}" di perangkat lain.`, 'success');
        });
    } else {
      showToast(`Gunakan kode sekolah "${workspaceId}" di perangkat lain.`, 'success');
    }
  };

  const pushStudentsCloud = (cls: ClassGrade, list: StudentGrade[]) => {
    setCloudSyncStatus('syncing');
    syncClassStudentsToCloud(workspaceId, cls, list, cloudStudentIdsRef.current)
      .then(() => setCloudSyncStatus('synced'))
      .catch(() => setCloudSyncStatus('error'));
  };

  const pushAttendanceCloud = (cls: ClassGrade, sessions: ClassAttendanceSession[]) => {
    setCloudSyncStatus('syncing');
    syncClassAttendanceToCloud(workspaceId, cls, sessions, cloudSessionIdsRef.current)
      .then(() => setCloudSyncStatus('synced'))
      .catch(() => setCloudSyncStatus('error'));
  };

  const handleManualCloudSync = async () => {
    setCloudSyncStatus('syncing');
    try {
      await syncSchoolInfoToCloud(
        workspaceId,
        loadSchoolInfo(workspaceId),
        hasCloudSettingsRef.current
      );
      hasCloudSettingsRef.current = true;
      const latestTpMap = loadAllTpDefinitions(workspaceId);
      for (const cls of ALL_CLASSES) {
        await syncTpDefinitionToCloud(
          workspaceId,
          latestTpMap[cls],
          cloudTpKeysRef.current
        );
        await syncClassStudentsToCloud(
          workspaceId,
          cls,
          loadClassGrades(cls, workspaceId),
          cloudStudentIdsRef.current
        );
        await syncClassAttendanceToCloud(
          workspaceId,
          cls,
          loadClassAttendance(cls, workspaceId),
          cloudSessionIdsRef.current
        );
      }
      await syncCurriculumStoreToCloud(
        workspaceId,
        curriculumStore,
        cloudCurriculumKeysRef.current,
        hasCloudCurriculumMetaRef.current
      );
      hasCloudCurriculumMetaRef.current = true;
      setCloudSyncStatus('synced');
      showToast('Seluruh data (Nilai, Absensi, Pengaturan & Perangkat Pembelajaran) tersinkron ke Cloud!');
    } catch {
      setCloudSyncStatus('error');
      showToast('Sebagian data gagal disinkronkan ke Cloud.', 'error');
    }
  };

  const handleSelectClass = (cls: ClassGrade) => {
    if (cls !== currentClass) {
      setCurrentClass(cls);
      setEditingStudent(null);
    }
  };

  // Add or Edit student (automatically updates existing student by ID or normalized Name without duplicate rows)
  const handleSaveStudent = (
    data: Omit<StudentGrade, 'id' | 'updatedAt'>,
    editId?: string
  ) => {
    const normalizedName = data.name.trim().toLowerCase();
    const matchedById = editId ? students.find((s) => s.id === editId) : undefined;
    const matchedByName = students.find(
      (s) => s.name.trim().toLowerCase() === normalizedName
    );
    const existingTarget = matchedById || matchedByName;

    let updatedList: StudentGrade[];

    if (existingTarget) {
      updatedList = students.map((s) =>
        s.id === existingTarget.id
          ? {
              ...s,
              ...data,
              nis: data.nis || s.nis,
              updatedAt: new Date().toISOString(),
            }
          : s
      );
      showToast(
        `Nilai siswa "${data.name}" berhasil diperbarui (tanpa duplikasi nama).`
      );
    } else {
      const newStudent: StudentGrade = {
        ...data,
        id: `std_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        updatedAt: new Date().toISOString(),
      };
      updatedList = [newStudent, ...students];
      showToast(`Nilai siswa "${data.name}" berhasil disimpan ke ${currentClass}.`);
    }

    setStudents(updatedList);
    saveClassGrades(currentClass, updatedList, workspaceId);
    pushStudentsCloud(currentClass, updatedList);
    setEditingStudent(null);
    refreshAllCounts(workspaceId);
  };

  // Inline quick grade update directly from GradeTable
  const handleQuickUpdateGrade = (
    studentId: string,
    field: GradeScoreField,
    value: number,
    tpIndex?: number
  ) => {
    const clamped = Math.min(100, Math.max(0, Number(value) || 0));
    const activeTpCount = getTpListFromDefinition(
      tpDefinitions[currentClass]
    ).length;

    const updatedList = students.map((s) => {
      if (s.id !== studentId) return s;

      const nextTpScores = getStudentTpScores(s, activeTpCount);
      if (field === 'tpScore' && typeof tpIndex === 'number') {
        if (tpIndex >= 0 && tpIndex < nextTpScores.length) {
          nextTpScores[tpIndex] = clamped;
        }
      }

      const nextPractical =
        field === 'practicalScore' ? clamped : s.practicalScore;
      const nextMidterm = field === 'midtermScore' ? clamped : s.midtermScore;
      const nextFinal = field === 'finalScore' ? clamped : s.finalScore;

      const dailyScore = calculateTpAverageFromList(nextTpScores);
      const finalReportScore = calculateFinalScoreFromList(
        nextTpScores,
        nextPractical,
        nextMidterm,
        nextFinal
      );

      return {
        ...s,
        tp1Score: nextTpScores[0] ?? 0,
        tp2Score: nextTpScores[1] ?? 0,
        tp3Score: nextTpScores[2] ?? 0,
        tp4Score: nextTpScores[3] ?? 0,
        tpScores: nextTpScores,
        practicalScore: nextPractical,
        midtermScore: nextMidterm,
        finalScore: nextFinal,
        dailyScore,
        finalReportScore,
        predicate: calculatePredicate(finalReportScore),
        status: calculateStatus(finalReportScore, schoolInfo.kktp),
        updatedAt: new Date().toISOString(),
      };
    });

    setStudents(updatedList);
    saveClassGrades(currentClass, updatedList, workspaceId);
    pushStudentsCloud(currentClass, updatedList);
    setEditingStudent((curr) => {
      if (!curr || curr.id !== studentId) return curr;
      return updatedList.find((s) => s.id === studentId) || null;
    });
  };

  // Save student from self-registration portal
  const handleSaveSelfStudent = (
    targetClass: ClassGrade,
    data: Omit<StudentGrade, 'id' | 'updatedAt'>
  ) => {
    const existingList = loadClassGrades(targetClass, workspaceId);
    const normalizedName = data.name.trim().toLowerCase();
    // Prioritize exact name match (or matching NIS when name matches / self-reg)
    const existingIndex = existingList.findIndex(
      (s) =>
        s.name.trim().toLowerCase() === normalizedName ||
        (data.nis && s.nis && s.nis.trim().toLowerCase() === data.nis.trim().toLowerCase() && s.name.trim().toLowerCase() === normalizedName)
    );

    let updatedList: StudentGrade[];
    if (existingIndex >= 0) {
      const old = existingList[existingIndex];
      const updatedStudent: StudentGrade = {
        ...old,
        ...data,
        nis: data.nis || old.nis,
        updatedAt: new Date().toISOString(),
      };
      updatedList = [...existingList];
      updatedList[existingIndex] = updatedStudent;
      showToast(`Data siswa "${data.name}" di ${targetClass} berhasil diperbarui.`);
    } else {
      const newStudent: StudentGrade = {
        ...data,
        id: `std_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        updatedAt: new Date().toISOString(),
      };
      updatedList = [newStudent, ...existingList];
      showToast(`Data mandiri "${data.name}" berhasil ditambahkan ke ${targetClass}.`);
    }

    saveClassGrades(targetClass, updatedList, workspaceId);
    pushStudentsCloud(targetClass, updatedList);
    if (targetClass === currentClass) {
      setStudents(updatedList);
    } else {
      setCurrentClass(targetClass);
    }
    refreshAllCounts(workspaceId);
  };

  // Batch add/update students from text import (merges existing names instead of duplicating)
  const handleBatchAddStudents = (
    targetClass: ClassGrade,
    newStudentsData: Array<Omit<StudentGrade, 'id' | 'updatedAt'>>
  ) => {
    const existingList = [...loadClassGrades(targetClass, workspaceId)];
    let addedCount = 0;
    let updatedCount = 0;
    const toPrepend: StudentGrade[] = [];

    newStudentsData.forEach((data, idx) => {
      const normName = data.name.trim().toLowerCase();
      const existingIdx = existingList.findIndex(
        (s) => s.name.trim().toLowerCase() === normName
      );
      if (existingIdx >= 0) {
        existingList[existingIdx] = {
          ...existingList[existingIdx],
          ...data,
          nis: data.nis || existingList[existingIdx].nis,
          updatedAt: new Date().toISOString(),
        };
        updatedCount++;
      } else {
        toPrepend.push({
          ...data,
          id: `std_batch_${Date.now()}_${idx}_${Math.random().toString(36).substr(2, 4)}`,
          updatedAt: new Date().toISOString(),
        });
        addedCount++;
      }
    });

    const updatedList = [...toPrepend, ...existingList];
    saveClassGrades(targetClass, updatedList, workspaceId);
    pushStudentsCloud(targetClass, updatedList);
    if (targetClass === currentClass) {
      setStudents(updatedList);
    } else {
      setCurrentClass(targetClass);
    }
    refreshAllCounts(workspaceId);
    showToast(
      `Berhasil memproses ${newStudentsData.length} siswa di ${targetClass} (${addedCount} baru, ${updatedCount} diperbarui).`
    );
  };

  const mergeUploadedStudentsWithExisting = (
    existingList: StudentGrade[],
    uploadedStudents: StudentGrade[],
    mode: 'replace' | 'append'
  ): StudentGrade[] => {
    const findMatch = (up: StudentGrade) => {
      const normName = up.name.trim().toLowerCase();
      const normNis = (up.nis || '').trim().toLowerCase();
      return existingList.find(
        (s) =>
          (normNis && normNis !== '-' && (s.nis || '').trim().toLowerCase() === normNis) ||
          s.name.trim().toLowerCase() === normName
      );
    };

    const mergeRecord = (existing: StudentGrade, up: StudentGrade): StudentGrade => ({
      ...existing,
      ...up,
      id: existing.id,
      heightCm: up.heightCm ?? existing.heightCm,
      weightKg: up.weightKg ?? existing.weightKg,
      favoriteSport: up.favoriteSport ?? existing.favoriteSport,
      isSelfRegistered: existing.isSelfRegistered,
      updatedAt: new Date().toISOString(),
    });

    if (mode === 'replace') {
      return uploadedStudents.map((up) => {
        const match = findMatch(up);
        return match ? mergeRecord(match, up) : up;
      });
    }

    const updatedExisting = [...existingList];
    const toPrepend: StudentGrade[] = [];
    uploadedStudents.forEach((up) => {
      const normName = up.name.trim().toLowerCase();
      const normNis = (up.nis || '').trim().toLowerCase();
      const existingIdx = updatedExisting.findIndex(
        (s) =>
          (normNis && normNis !== '-' && (s.nis || '').trim().toLowerCase() === normNis) ||
          s.name.trim().toLowerCase() === normName
      );
      if (existingIdx >= 0) {
        updatedExisting[existingIdx] = mergeRecord(updatedExisting[existingIdx], up);
      } else {
        toPrepend.push(up);
      }
    });
    return [...toPrepend, ...updatedExisting];
  };

  const buildUpdatedTpFromPartial = (
    targetClass: ClassGrade,
    prevTp: ClassTpDefinition,
    detectedTp: PartialTpDefinition
  ): ClassTpDefinition => {
    const prevList = getTpListFromDefinition(prevTp);
    let nextList: string[];

    if (detectedTp.tpList && detectedTp.tpList.length > 0) {
      nextList = detectedTp.tpList.map(
        (item, idx) =>
          item?.trim() || prevList[idx] || `Tujuan Pembelajaran ${idx + 1}`
      );
    } else {
      nextList = [...prevList];
      if (detectedTp.tp1) nextList[0] = detectedTp.tp1;
      if (detectedTp.tp2) nextList[1] = detectedTp.tp2;
      if (detectedTp.tp3) nextList[2] = detectedTp.tp3;
      if (detectedTp.tp4) nextList[3] = detectedTp.tp4;
    }

    return {
      kelas: targetClass,
      tp1: nextList[0] || prevTp.tp1,
      tp2: nextList[1] || prevTp.tp2,
      tp3: nextList[2] || prevTp.tp3,
      tp4: nextList[3] || prevTp.tp4,
      tpList: nextList,
      updatedAt: new Date().toISOString(),
    };
  };

  // Upload student data per class from Excel/CSV file
  const handleConfirmUpload = (
    targetClass: ClassGrade,
    uploadedStudents: StudentGrade[],
    mode: 'replace' | 'append',
    detectedTp?: PartialTpDefinition
  ) => {
    let effectiveTp = tpDefinitions[targetClass];

    if (detectedTp && Object.keys(detectedTp).length > 0) {
      effectiveTp = buildUpdatedTpFromPartial(
        targetClass,
        effectiveTp,
        detectedTp
      );
      const nextMap: Record<ClassGrade, ClassTpDefinition> = {
        ...tpDefinitions,
        [targetClass]: effectiveTp,
      };
      setTpDefinitions(nextMap);
      saveAllTpDefinitions(nextMap, workspaceId);
      syncTpDefinitionToCloud(workspaceId, effectiveTp, cloudTpKeysRef.current).catch(
        () => setCloudSyncStatus('error')
      );
    }

    const activeTpCount = getTpListFromDefinition(effectiveTp).length;
    const existingList = loadClassGrades(targetClass, workspaceId);
    const mergedList = mergeUploadedStudentsWithExisting(
      existingList,
      uploadedStudents,
      mode
    );
    const finalList = mergedList.map((s) =>
      recalculateStudentWithTpCount(s, activeTpCount, schoolInfo.kktp)
    );

    saveClassGrades(targetClass, finalList, workspaceId);
    pushStudentsCloud(targetClass, finalList);
    if (targetClass === currentClass) {
      setStudents(finalList);
    } else {
      setCurrentClass(targetClass);
    }

    refreshAllCounts(workspaceId);
    showToast(
      `Berhasil mengimpor ${uploadedStudents.length} siswa dari Excel ke ${targetClass} (${
        mode === 'replace' ? 'Sinkron Penuh' : 'Gabung & Perbarui'
      })!`
    );
  };

  // Upload multiple classes at once from a multi-sheet Excel workbook
  const handleConfirmMultiClassUpload = (
    sheets: ParsedClassSheet[],
    mode: 'replace' | 'append',
    applyTpDefinitions: boolean
  ) => {
    let totalImported = 0;
    const nextTpMap: Record<ClassGrade, ClassTpDefinition> = { ...tpDefinitions };
    let tpUpdated = false;

    sheets.forEach((sheet) => {
      let effectiveTp = nextTpMap[sheet.classGrade];

      if (
        applyTpDefinitions &&
        sheet.detectedTpDefinition &&
        Object.keys(sheet.detectedTpDefinition).length > 0
      ) {
        effectiveTp = buildUpdatedTpFromPartial(
          sheet.classGrade,
          effectiveTp,
          sheet.detectedTpDefinition
        );
        nextTpMap[sheet.classGrade] = effectiveTp;
        tpUpdated = true;
        syncTpDefinitionToCloud(
          workspaceId,
          effectiveTp,
          cloudTpKeysRef.current
        ).catch(() => setCloudSyncStatus('error'));
      }

      const activeTpCount = getTpListFromDefinition(effectiveTp).length;
      const existingList = loadClassGrades(sheet.classGrade, workspaceId);
      const mergedList = mergeUploadedStudentsWithExisting(
        existingList,
        sheet.students,
        mode
      );
      const finalList = mergedList.map((s) =>
        recalculateStudentWithTpCount(s, activeTpCount, schoolInfo.kktp)
      );

      saveClassGrades(sheet.classGrade, finalList, workspaceId);
      pushStudentsCloud(sheet.classGrade, finalList);
      if (sheet.classGrade === currentClass) {
        setStudents(finalList);
      }
      totalImported += sheet.students.length;
    });

    if (tpUpdated) {
      setTpDefinitions(nextTpMap);
      saveAllTpDefinitions(nextTpMap, workspaceId);
    }

    refreshAllCounts(workspaceId);
    showToast(
      `Berhasil mengimpor ${totalImported} siswa ke ${sheets.length} kelas dari file Excel!`
    );
  };

  // Delete student (using in-app ConfirmModal instead of blocked window.confirm)
  const handleDeleteStudent = (id: string, name: string) => {
    const targetClass = currentClass;
    setConfirmDialog({
      isOpen: true,
      title: 'Hapus Data Siswa',
      message: `Apakah Anda yakin ingin menghapus data nilai "${name}" dari ${targetClass}? Data yang dihapus tidak dapat dikembalikan.`,
      confirmLabel: 'Ya, Hapus Siswa',
      variant: 'danger',
      onConfirm: () => {
        const currentList = loadClassGrades(targetClass, workspaceId);
        const updatedList = currentList.filter((s) => s.id !== id);
        saveClassGrades(targetClass, updatedList, workspaceId);
        pushStudentsCloud(targetClass, updatedList);
        setStudents(updatedList);
        setEditingStudent((curr) => (curr?.id === id ? null : curr));

        // Clean deleted student's record from attendance sessions in this class
        const currentSessions = loadClassAttendance(targetClass, workspaceId);
        if (currentSessions.length > 0) {
          const cleanedSessions = currentSessions.map((ses) => {
            if (!(id in ses.records)) return ses;
            const nextRecords = { ...ses.records };
            delete nextRecords[id];
            return { ...ses, records: nextRecords };
          });
          saveClassAttendance(targetClass, cleanedSessions, workspaceId);
          pushAttendanceCloud(targetClass, cleanedSessions);
          setAttendanceSessions(cleanedSessions);
        }

        refreshAllCounts(workspaceId);
        closeConfirmDialog();
        showToast(`Data nilai "${name}" telah dihapus.`);
      },
    });
  };

  // Clear all students in active class
  const handleClearClassData = () => {
    const targetClass = currentClass;
    setConfirmDialog({
      isOpen: true,
      title: `Hapus Semua Data ${targetClass}`,
      message: `Semua data nilai siswa di ${targetClass} (${students.length} siswa) akan dihapus hingga kosong. Lanjutkan?`,
      confirmLabel: 'Ya, Hapus Semua',
      variant: 'danger',
      onConfirm: () => {
        try {
          localStorage.setItem(`pjok_ws__${workspaceId}__cleared_${targetClass}`, '1');
        } catch {
          // Ignore storage error
        }
        saveClassGrades(targetClass, [], workspaceId);
        pushStudentsCloud(targetClass, []);
        setStudents([]);
        setEditingStudent(null);
        refreshAllCounts(workspaceId);
        closeConfirmDialog();
        showToast(`Seluruh data siswa di ${targetClass} telah dikosongkan.`);
      },
    });
  };

  // Reset class starter/sample data (unique per school workspace)
  const handleResetClassData = () => {
    const targetClass = currentClass;
    setConfirmDialog({
      isOpen: true,
      title: `Muat Ulang Data Contoh ${targetClass}`,
      message: `Muat ulang contoh data siswa & nilai untuk ${targetClass} (${schoolInfo.schoolName})? Data saat ini di ${targetClass} akan diganti dengan data contoh.`,
      confirmLabel: 'Ya, Muat Ulang',
      variant: 'primary',
      onConfirm: () => {
        try {
          localStorage.removeItem(`pjok_ws__${workspaceId}__cleared_${targetClass}`);
        } catch {
          // Ignore storage error
        }
        const activeTpCount = getTpListFromDefinition(
          tpDefinitions[targetClass]
        ).length;
        const sample = getStarterGradesForClass(
          targetClass,
          workspaceId,
          schoolInfo.kktp
        ).map((s) =>
          recalculateStudentWithTpCount(s, activeTpCount, schoolInfo.kktp)
        );
        setStudents(sample);
        saveClassGrades(targetClass, sample, workspaceId);
        pushStudentsCloud(targetClass, sample);
        setEditingStudent(null);
        refreshAllCounts(workspaceId);
        closeConfirmDialog();
        showToast(`Data contoh ${targetClass} berhasil dimuat ulang.`);
      },
    });
  };

  // Export to Excel
  const handleExportExcel = () => {
    if (students.length === 0) {
      showToast('Tidak ada data siswa di kelas ini untuk diekspor.', 'error');
      return;
    }
    exportToExcel(currentClass, students, schoolInfo, tpDefinitions[currentClass]);
    showToast(`File Excel rekap nilai PJOK ${currentClass} berhasil diunduh.`);
  };

  // Export to CSV
  const handleExportCsv = () => {
    if (students.length === 0) {
      showToast('Tidak ada data siswa di kelas ini untuk diekspor.', 'error');
      return;
    }
    exportToCsv(currentClass, students, schoolInfo, tpDefinitions[currentClass]);
    showToast(`File CSV rekap nilai ${currentClass} berhasil diunduh.`);
  };

  // Download Standalone HTML
  const handleDownloadStandaloneHtml = () => {
    downloadStandaloneHtmlFile();
    showToast('File mandiri index.html berhasil diunduh! Siap dijalankan offline.');
  };

  // Save attendance sessions for active class
  const handleSaveAttendanceSessions = (updatedSessions: ClassAttendanceSession[]) => {
    setAttendanceSessions(updatedSessions);
    saveClassAttendance(currentClass, updatedSessions, workspaceId);
    pushAttendanceCloud(currentClass, updatedSessions);
  };

  // Request delete attendance session via ConfirmModal
  const handleRequestDeleteAttendanceSession = (dateToDelete: string, formattedDate: string) => {
    const targetClass = currentClass;
    setConfirmDialog({
      isOpen: true,
      title: 'Hapus Pertemuan Absensi',
      message: `Hapus data absensi pertemuan tanggal ${formattedDate} untuk ${targetClass}?`,
      confirmLabel: 'Ya, Hapus Pertemuan',
      variant: 'danger',
      onConfirm: () => {
        const currentSessions = loadClassAttendance(targetClass, workspaceId);
        const next = currentSessions.filter((s) => s.date !== dateToDelete);
        saveClassAttendance(targetClass, next, workspaceId);
        pushAttendanceCloud(targetClass, next);
        setAttendanceSessions(next);
        closeConfirmDialog();
        showToast(`Data absensi tanggal ${formattedDate} telah dihapus.`);
      },
    });
  };

  // Export attendance to Excel
  const handleExportAttendanceExcel = () => {
    if (students.length === 0) {
      showToast('Belum ada data siswa di kelas ini untuk diekspor!', 'error');
      return;
    }
    exportAttendanceToExcel(currentClass, students, attendanceSessions, schoolInfo);
    showToast(`File Excel Daftar Hadir ${currentClass} berhasil diunduh.`);
  };

  // Save school configuration & recalculate student statuses across all classes for new KKTP
  const handleSaveSettings = (newInfo: SchoolInfo) => {
    setSchoolInfo(newInfo);
    saveSchoolInfo(newInfo, workspaceId);
    upsertSavedSchoolOnDevice({
      workspaceId,
      schoolName: newInfo.schoolName,
      teacherName: newInfo.teacherName || 'Guru PJOK',
      npsn: newInfo.npsn,
      hasPin: Boolean(newInfo.pinHash),
      verifiedPinHash: newInfo.pinHash || undefined,
    });
    setCloudSyncStatus('syncing');
    syncSchoolInfoToCloud(workspaceId, newInfo, hasCloudSettingsRef.current)
      .then(() => {
        hasCloudSettingsRef.current = true;
        setCloudSyncStatus('synced');
      })
      .catch(() => setCloudSyncStatus('error'));

    ALL_CLASSES.forEach((cls) => {
      const list = loadClassGrades(cls, workspaceId);
      const updated = list.map((s) => ({
        ...s,
        status: calculateStatus(s.finalReportScore, newInfo.kktp),
      }));
      saveClassGrades(cls, updated, workspaceId);
      pushStudentsCloud(cls, updated);
      if (cls === currentClass) {
        setStudents(updated);
      }
    });

    showToast('Pengaturan sekolah, PIN akses, dan standar KKTP berhasil disimpan.');
  };

  const handleUpdateCurriculumStore = (nextStore: CurriculumStoreState) => {
    setCurriculumStore(nextStore);
    saveCurriculumStore(nextStore, workspaceId);
    setCloudSyncStatus('syncing');
    syncCurriculumStoreToCloud(
      workspaceId,
      nextStore,
      cloudCurriculumKeysRef.current,
      hasCloudCurriculumMetaRef.current
    )
      .then(() => {
        hasCloudCurriculumMetaRef.current = true;
        setCloudSyncStatus('synced');
      })
      .catch(() => setCloudSyncStatus('error'));
  };

  const handleSaveTpDefinition = (updated: ClassTpDefinition) => {
    const nextTpList = getTpListFromDefinition(updated);
    const normalizedUpdated: ClassTpDefinition = {
      ...updated,
      tp1: nextTpList[0] || 'Tujuan Pembelajaran 1',
      tp2: nextTpList[1] || 'Tujuan Pembelajaran 2',
      tp3: nextTpList[2] || 'Tujuan Pembelajaran 3',
      tp4: nextTpList[3] || 'Tujuan Pembelajaran 4',
      tpList: nextTpList,
      updatedAt: new Date().toISOString(),
    };

    const nextMap: Record<ClassGrade, ClassTpDefinition> = {
      ...tpDefinitions,
      [updated.kelas]: normalizedUpdated,
    };
    setTpDefinitions(nextMap);
    saveAllTpDefinitions(nextMap, workspaceId);
    setCloudSyncStatus('syncing');
    syncTpDefinitionToCloud(workspaceId, normalizedUpdated, cloudTpKeysRef.current)
      .then(() => setCloudSyncStatus('synced'))
      .catch(() => setCloudSyncStatus('error'));

    // Recalculate all students in this class against the new TP count so averages & Nilai Rapor stay consistent
    const existingClassStudents =
      updated.kelas === currentClass
        ? students
        : loadClassGrades(updated.kelas, workspaceId);
    if (existingClassStudents.length > 0) {
      const recalculated = existingClassStudents.map((s) =>
        recalculateStudentWithTpCount(s, nextTpList.length, schoolInfo.kktp)
      );
      saveClassGrades(updated.kelas, recalculated, workspaceId);
      pushStudentsCloud(updated.kelas, recalculated);
      if (updated.kelas === currentClass) {
        setStudents(recalculated);
      }
    }

    showToast(
      `Tujuan Pembelajaran (${nextTpList.length} TP) untuk ${updated.kelas} berhasil disimpan & nilai siswa disesuaikan.`
    );
  };

  const toastElement = notification ? (
    <div
      className={`fixed bottom-5 right-5 z-[70] flex items-center gap-2 px-4 py-3 rounded-xl shadow-xl text-xs sm:text-sm font-semibold border animate-in fade-in slide-in-from-bottom-3 duration-200 no-print ${
        notification.type === 'error'
          ? 'bg-red-950 text-white border-red-800'
          : 'bg-slate-900 text-white border-slate-700'
      }`}
    >
      {notification.type === 'error' ? (
        <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
      ) : (
        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
      )}
      <span>{notification.message}</span>
    </div>
  ) : null;

  if (isResolvingSyncLink) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs px-6 py-5 text-center space-y-2">
          <div className="w-6 h-6 border-2 border-blue-700 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-bold text-slate-900">Membuka ruang data sekolah...</p>
          <p className="text-xs text-slate-500">Memeriksa akses dan menyinkronkan data</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        <SchoolLoginScreen
          initialWorkspaceCode={loginPrompt.code}
          initialNeedsPin={loginPrompt.needsPin}
          initialPromptSchoolName={loginPrompt.schoolName}
          initialError={loginPrompt.error}
          onAuthenticated={handleAuthenticatedSchool}
        />
        {toastElement}
      </>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 pb-16">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 pt-5">
        <div className="no-print">
          {/* Header */}
          <Header
            schoolInfo={schoolInfo}
            workspaceId={workspaceId}
            cloudSyncStatus={cloudSyncStatus}
            onManualCloudSync={handleManualCloudSync}
            onSwitchSchool={() =>
              handleExitToSchoolPortal(
                'Pilih atau daftarkan sekolah pada portal di bawah ini.'
              )
            }
            onLogoutSchool={() =>
              handleExitToSchoolPortal('Berhasil keluar dari ruang sekolah.')
            }
            onCopySyncLink={handleCopySyncLink}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onDownloadStandalone={handleDownloadStandaloneHtml}
            onOpenSelfRegistration={() => setIsSelfRegOpen(true)}
            onOpenUploadModal={() => setIsUploadModalOpen(true)}
            onPrint={() =>
              setPrintPreviewMode(
                activeSection === 'attendance' ? 'attendance' : 'grades'
              )
            }
          />

          {toastElement}

          {/* Class Navigation Tabs */}
          <ClassNavigation
            currentClass={currentClass}
            onSelectClass={handleSelectClass}
            studentCounts={studentCounts}
          />

        {/* Workspace Mode Switcher: Nilai vs Absensi vs Perangkat Pembelajaran */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 no-print">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-white rounded-xl border border-slate-200 shadow-xs self-start">
            <button
              type="button"
              onClick={() => setActiveSection('grades')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                activeSection === 'grades'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <GraduationCap className="w-4 h-4" />
              <span>Nilai &amp; Statistik Kelas</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('attendance')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                activeSection === 'attendance'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>Daftar Hadir / Absensi</span>
              <span
                className={`text-[11px] font-mono px-1.5 py-0.5 rounded-full ${
                  activeSection === 'attendance'
                    ? 'bg-blue-700/80 text-blue-100'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {attendanceSessions.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('curriculum')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                activeSection === 'curriculum'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              <span>Perangkat Pembelajaran</span>
              <span
                className={`text-[11px] font-mono px-1.5 py-0.5 rounded-full ${
                  activeSection === 'curriculum'
                    ? 'bg-blue-700/80 text-blue-100'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {curriculumStore.classes[currentClass]?.atpRows.length || 0} ATP
              </span>
            </button>
          </div>

          <div className="text-xs text-slate-500">
            Kelas Aktif: <b className="text-slate-800">{currentClass}</b> ·{' '}
            {students.length} siswa terdaftar
          </div>
        </div>

        {activeSection === 'grades' ? (
          <>
            {/* Per-Class Customizable Tujuan Pembelajaran (TP 1-4) */}
            <TpDefinitionPanel
              currentClass={currentClass}
              tpDefinition={tpDefinitions[currentClass]}
              atpRows={curriculumStore.classes[currentClass]?.atpRows || []}
              onSaveTpDefinition={handleSaveTpDefinition}
              onNotify={showToast}
            />

            {/* Class Statistics Overview */}
            <StatsCards students={students} kktp={schoolInfo.kktp} />

            {/* Interactive Class Analytics Dashboard (Recharts) */}
            <ClassAnalyticsDashboard
              currentClass={currentClass}
              students={students}
              kktp={schoolInfo.kktp}
              tpDefinition={tpDefinitions[currentClass]}
            />

            {/* Main 2-Column Work Area */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Form: Input Nilai Siswa */}
              <div className="lg:col-span-4 lg:sticky lg:top-5">
                <GradeForm
                  currentClass={currentClass}
                  students={students}
                  editingStudent={editingStudent}
                  kktp={schoolInfo.kktp}
                  tpDefinition={tpDefinitions[currentClass]}
                  atpRows={curriculumStore.classes[currentClass]?.atpRows || []}
                  onUpdateTpDefinition={handleSaveTpDefinition}
                  onSaveStudent={handleSaveStudent}
                  onSelectExistingStudent={(s) => setEditingStudent(s)}
                  onCancelEdit={() => setEditingStudent(null)}
                />
              </div>

              {/* Right Table: Rekapitulasi Data Siswa */}
              <div className="lg:col-span-8">
                <GradeTable
                  currentClass={currentClass}
                  students={students}
                  schoolInfo={schoolInfo}
                  tpDefinition={tpDefinitions[currentClass]}
                  onEditStudent={(s) => setEditingStudent(s)}
                  onDeleteStudent={handleDeleteStudent}
                  onQuickUpdateGrade={handleQuickUpdateGrade}
                  onExportExcel={handleExportExcel}
                  onExportCsv={handleExportCsv}
                  onPrint={() => setPrintPreviewMode('grades')}
                  onResetClassData={handleResetClassData}
                  onClearClassData={handleClearClassData}
                  onOpenSelfRegistration={() => setIsSelfRegOpen(true)}
                  onOpenUploadModal={() => setIsUploadModalOpen(true)}
                />
              </div>
            </div>
          </>
        ) : activeSection === 'attendance' ? (
          <AttendancePanel
            currentClass={currentClass}
            students={students}
            sessions={attendanceSessions}
            schoolInfo={schoolInfo}
            onSaveSessions={handleSaveAttendanceSessions}
            onRequestDeleteSession={handleRequestDeleteAttendanceSession}
            onExportAttendanceExcel={handleExportAttendanceExcel}
            onPrintAttendance={() => setPrintPreviewMode('attendance')}
            onNotify={showToast}
          />
        ) : (
          <LearningToolsPanel
            currentClass={currentClass}
            onSelectClass={handleSelectClass}
            store={curriculumStore}
            schoolInfo={schoolInfo}
            onUpdateStore={handleUpdateCurriculumStore}
            onNotify={showToast}
          />
        )}
        </div>

        {/* Print Sheet View (Hidden on screen, rendered on paper/PDF print) */}
        {(printPreviewMode || activeSection) === 'attendance' ? (
          <PrintAttendanceSheet
            currentClass={currentClass}
            students={students}
            sessions={attendanceSessions}
            schoolInfo={schoolInfo}
          />
        ) : (
          <PrintSheet
            currentClass={currentClass}
            students={students}
            schoolInfo={schoolInfo}
            tpDefinition={tpDefinitions[currentClass]}
          />
        )}

        {/* School Settings Modal */}
        <SchoolSettingsModal
          isOpen={isSettingsOpen}
          workspaceId={workspaceId}
          schoolInfo={schoolInfo}
          onClose={() => setIsSettingsOpen(false)}
          onSave={handleSaveSettings}
        />

        {/* Self Registration Modal (Mode Siswa Mandiri & Input Massal) */}
        <SelfRegistrationModal
          isOpen={isSelfRegOpen}
          defaultClass={currentClass}
          schoolInfo={schoolInfo}
          allTpDefinitions={tpDefinitions}
          onClose={() => setIsSelfRegOpen(false)}
          onSaveSelfStudent={handleSaveSelfStudent}
          onBatchAddStudents={handleBatchAddStudents}
        />

        {/* Upload Data Siswa & Import Nilai Excel Modal */}
        <UploadClassDataModal
          isOpen={isUploadModalOpen}
          defaultClass={currentClass}
          schoolInfo={schoolInfo}
          allClassStudents={{
            'Kelas 1':
              currentClass === 'Kelas 1'
                ? students
                : loadClassGrades('Kelas 1', workspaceId),
            'Kelas 2':
              currentClass === 'Kelas 2'
                ? students
                : loadClassGrades('Kelas 2', workspaceId),
            'Kelas 3':
              currentClass === 'Kelas 3'
                ? students
                : loadClassGrades('Kelas 3', workspaceId),
            'Kelas 4':
              currentClass === 'Kelas 4'
                ? students
                : loadClassGrades('Kelas 4', workspaceId),
            'Kelas 5':
              currentClass === 'Kelas 5'
                ? students
                : loadClassGrades('Kelas 5', workspaceId),
            'Kelas 6':
              currentClass === 'Kelas 6'
                ? students
                : loadClassGrades('Kelas 6', workspaceId),
          }}
          allTpDefinitions={tpDefinitions}
          onClose={() => setIsUploadModalOpen(false)}
          onConfirmUpload={handleConfirmUpload}
          onConfirmMultiClassUpload={handleConfirmMultiClassUpload}
        />

        {/* In-App Confirmation Modal */}
        <ConfirmModal
          isOpen={confirmDialog.isOpen}
          title={confirmDialog.title}
          message={confirmDialog.message}
          confirmLabel={confirmDialog.confirmLabel}
          variant={confirmDialog.variant}
          onConfirm={confirmDialog.onConfirm}
          onCancel={closeConfirmDialog}
        />

        {/* Print Preview Modal */}
        <PrintPreviewModal
          isOpen={printPreviewMode !== null}
          mode={
            printPreviewMode ||
            (activeSection === 'attendance' ? 'attendance' : 'grades')
          }
          currentClass={currentClass}
          students={students}
          sessions={attendanceSessions}
          schoolInfo={schoolInfo}
          tpDefinition={tpDefinitions[currentClass]}
          onClose={() => setPrintPreviewMode(null)}
          onNotify={showToast}
        />
      </div>
    </div>
  );
}
