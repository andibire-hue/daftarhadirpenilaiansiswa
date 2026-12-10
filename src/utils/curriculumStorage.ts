import { CurriculumStoreState, SchoolInfo } from '../types';
import {
  ALL_CURRICULUM_CLASSES,
  ATTACHED_KELAS_6_CP_ROWS,
  buildCurriculumPackageForClass,
  createInitialCurriculumStore,
} from './curriculumGenerator';
import { DEFAULT_WORKSPACE_ID, loadSchoolInfo } from './storage';

const LEGACY_CURRICULUM_STORAGE_KEY = 'lokojuli_pjok_perangkat_v1';

function isDefaultWorkspace(workspaceId: string): boolean {
  return !workspaceId || workspaceId === DEFAULT_WORKSPACE_ID;
}

function scopedCurriculumKey(workspaceId: string): string {
  const ws = workspaceId || DEFAULT_WORKSPACE_ID;
  return `pjok_ws__${ws}__perangkat_v1`;
}

export function loadCurriculumStore(
  workspaceId: string = DEFAULT_WORKSPACE_ID,
  schoolInfoOverride?: Partial<SchoolInfo> | null
): CurriculumStoreState {
  const isDefault = isDefaultWorkspace(workspaceId);
  const schoolInfo = schoolInfoOverride || loadSchoolInfo(workspaceId);

  try {
    let raw = localStorage.getItem(scopedCurriculumKey(workspaceId));
    if (!raw && isDefault) {
      raw = localStorage.getItem(LEGACY_CURRICULUM_STORAGE_KEY);
      if (raw) {
        localStorage.setItem(scopedCurriculumKey(workspaceId), raw);
      }
    }
    if (raw) {
      const parsed = JSON.parse(raw) as CurriculumStoreState;
      if (parsed && parsed.classes) {
        const hasAnyAtp = ALL_CURRICULUM_CLASSES.some(
          (cls) => (parsed.classes[cls]?.atpRows?.length || 0) > 0
        );
        if (!isDefault && !parsed.sourceFileName && !hasAnyAtp) {
          const upgraded = createInitialCurriculumStore(schoolInfo, false);
          saveCurriculumStore(upgraded, workspaceId);
          return upgraded;
        }
        const classes = { ...parsed.classes };
        ALL_CURRICULUM_CLASSES.forEach((cls) => {
          if (!classes[cls]) {
            const initCp =
              isDefault && cls === 'Kelas 6' ? ATTACHED_KELAS_6_CP_ROWS : [];
            const cpSheet =
              isDefault && cls === 'Kelas 6'
                ? 'Lampiran CSV (CP Kelas 6 / Fase C)'
                : null;
            classes[cls] = buildCurriculumPackageForClass(
              cls,
              initCp,
              [],
              cpSheet,
              null,
              schoolInfo
            );
          }
        });
        return {
          ...parsed,
          classes,
        };
      }
    }
  } catch (err) {
    console.error('Error loading curriculum store:', err);
  }

  const initial = createInitialCurriculumStore(schoolInfo, isDefault);
  saveCurriculumStore(initial, workspaceId);
  return initial;
}

export function saveCurriculumStore(
  store: CurriculumStoreState,
  workspaceId: string = DEFAULT_WORKSPACE_ID
): void {
  try {
    const serialized = JSON.stringify(store);
    localStorage.setItem(scopedCurriculumKey(workspaceId), serialized);
    if (isDefaultWorkspace(workspaceId)) {
      localStorage.setItem(LEGACY_CURRICULUM_STORAGE_KEY, serialized);
    }
  } catch (err) {
    console.error('Error saving curriculum store:', err);
  }
}
