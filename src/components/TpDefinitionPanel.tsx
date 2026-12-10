import React, { useState, useEffect } from 'react';
import {
  Target,
  Edit3,
  Check,
  X,
  RotateCcw,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Type,
  Plus,
  Trash2,
} from 'lucide-react';
import { AtpRow, ClassGrade, ClassTpDefinition } from '../types';
import { createDefaultTpDefinition } from '../utils/storage';
import {
  getTpListFromDefinition,
  MAX_TP_COUNT,
} from '../utils/gradeCalculations';

interface TpDefinitionPanelProps {
  currentClass: ClassGrade;
  tpDefinition: ClassTpDefinition;
  atpRows?: AtpRow[];
  onSaveTpDefinition: (updated: ClassTpDefinition) => void;
  onNotify?: (msg: string, type?: 'success' | 'error') => void;
}

export const TpDefinitionPanel: React.FC<TpDefinitionPanelProps> = ({
  currentClass,
  tpDefinition,
  atpRows = [],
  onSaveTpDefinition,
  onNotify,
}) => {
  const activeTpList = getTpListFromDefinition(tpDefinition);

  const [isEditing, setIsEditing] = useState(false);
  const [isPreviewExpanded, setIsPreviewExpanded] = useState(true);
  const [focusedTpIdx, setFocusedTpIdx] = useState<number | null>(null);
  const [draftList, setDraftList] = useState<string[]>(activeTpList);

  useEffect(() => {
    setDraftList(getTpListFromDefinition(tpDefinition));
    setIsEditing(false);
    setFocusedTpIdx(null);
  }, [currentClass, tpDefinition]);

  const buildDefinitionFromList = (list: string[]): ClassTpDefinition => {
    const cleaned = list
      .slice(0, MAX_TP_COUNT)
      .map(
        (item, idx) =>
          String(item ?? '').trim().slice(0, 300) ||
          `Tujuan Pembelajaran ${idx + 1} (${currentClass})`
      );
    const safeList =
      cleaned.length > 0
        ? cleaned
        : [`Tujuan Pembelajaran 1 (${currentClass})`];

    return {
      kelas: currentClass,
      tp1: safeList[0] ?? '',
      tp2: safeList[1] ?? '',
      tp3: safeList[2] ?? '',
      tp4: safeList[3] ?? '',
      tpList: safeList,
      updatedAt: new Date().toISOString(),
    };
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const updated = buildDefinitionFromList(draftList);
    onSaveTpDefinition(updated);
    setIsEditing(false);
    setFocusedTpIdx(null);
  };

  const handleAddTpInEditor = () => {
    if (draftList.length >= MAX_TP_COUNT) {
      if (onNotify) {
        onNotify(`Maksimal ${MAX_TP_COUNT} Tujuan Pembelajaran per kelas.`, 'error');
      }
      return;
    }
    const nextIdx = draftList.length;
    const suggestedFromAtp = atpRows[nextIdx]?.tujuanPembelajaran
      ? atpRows[nextIdx].tujuanPembelajaran.slice(0, 300)
      : '';
    setDraftList((prev) => [...prev, suggestedFromAtp]);
    setFocusedTpIdx(nextIdx);
  };

  const handleQuickAddTpFromPreview = () => {
    const baseList = getTpListFromDefinition(tpDefinition);
    if (baseList.length >= MAX_TP_COUNT) {
      if (onNotify) {
        onNotify(`Maksimal ${MAX_TP_COUNT} Tujuan Pembelajaran per kelas.`, 'error');
      }
      return;
    }
    const nextIdx = baseList.length;
    const suggestedFromAtp = atpRows[nextIdx]?.tujuanPembelajaran
      ? atpRows[nextIdx].tujuanPembelajaran.slice(0, 300)
      : '';
    setDraftList([...baseList, suggestedFromAtp]);
    setFocusedTpIdx(nextIdx);
    setIsEditing(true);
  };

  const handleRemoveTpAt = (idxToRemove: number) => {
    if (draftList.length <= 1) return;
    setDraftList((prev) => prev.filter((_, idx) => idx !== idxToRemove));
    setFocusedTpIdx(null);
  };

  const handleLoadFromAtp = () => {
    if (!atpRows || atpRows.length === 0) return;
    const targetLen = Math.max(
      draftList.length,
      Math.min(MAX_TP_COUNT, atpRows.length)
    );
    const nextList: string[] = [];
    for (let i = 0; i < targetLen; i++) {
      nextList.push(
        (atpRows[i]?.tujuanPembelajaran || draftList[i] || `Tujuan Pembelajaran ${i + 1}`).slice(
          0,
          300
        )
      );
    }
    setDraftList(nextList);
    if (onNotify) {
      onNotify(
        `Tujuan Pembelajaran ${currentClass} diisi dari ATP (${nextList.length} TP). Klik Simpan untuk menerapkan.`
      );
    }
  };

  const handleResetDefault = () => {
    const def = createDefaultTpDefinition(currentClass);
    setDraftList(getTpListFromDefinition(def));
    setFocusedTpIdx(null);
  };

  const handleOpenEditorForIdx = (idx?: number) => {
    setDraftList(getTpListFromDefinition(tpDefinition));
    setFocusedTpIdx(idx !== undefined ? idx : null);
    setIsEditing(true);
  };

  return (
    <section className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden mb-6 no-print">
      <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-xs shrink-0">
            <Target className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <span>
                Tujuan Pembelajaran (TP 1 – TP {activeTpList.length})
              </span>
              <span className="text-indigo-700">· {currentClass}</span>
            </h2>
            <p className="text-xs text-slate-500">
              Ketik nama TP sendiri, tambah TP baru (TP {activeTpList.length + 1}, dst.), atau ambil langsung dari ATP.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isEditing && (
            <button
              type="button"
              onClick={() => setIsPreviewExpanded((prev) => !prev)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <span>{isPreviewExpanded ? 'Ringkas' : `Lihat ${activeTpList.length} TP`}</span>
              {isPreviewExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          {!isEditing && activeTpList.length < MAX_TP_COUNT && (
            <button
              type="button"
              onClick={handleQuickAddTpFromPreview}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors cursor-pointer"
              title={`Tambahkan TP ${activeTpList.length + 1} ke daftar penilaian ${currentClass}`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah TP</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (isEditing) {
                setIsEditing(false);
                setFocusedTpIdx(null);
              } else {
                handleOpenEditorForIdx();
              }
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
              isEditing
                ? 'bg-slate-200 text-slate-800 border-slate-300'
                : 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-600 shadow-xs'
            }`}
          >
            {isEditing ? (
              <>
                <X className="w-3.5 h-3.5" />
                <span>Tutup Editor</span>
              </>
            ) : (
              <>
                <Edit3 className="w-3.5 h-3.5" />
                <span>Ketik / Edit Nama TP</span>
              </>
            )}
          </button>
        </div>
      </div>

      {isEditing ? (
        <form onSubmit={handleSave} className="p-5 space-y-4 bg-indigo-50/25">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/70">
            <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Type className="w-3.5 h-3.5 text-indigo-600" />
              <span>
                Kelola Tujuan Pembelajaran (TP 1 – TP {draftList.length}) untuk{' '}
                <b className="text-indigo-700">{currentClass}</b>:
              </span>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {draftList.length < MAX_TP_COUNT && (
                <button
                  type="button"
                  onClick={handleAddTpInEditor}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah TP {draftList.length + 1}</span>
                </button>
              )}
              {atpRows.length > 0 && (
                <button
                  type="button"
                  onClick={handleLoadFromAtp}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 transition-colors cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Isi dari ATP ({atpRows.length} tersedia)</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleResetDefault}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Default (4 TP)</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {draftList.map((tpText, index) => {
              const matchedAtpIdx = atpRows.findIndex(
                (r) => r.tujuanPembelajaran.trim().slice(0, 300) === tpText.trim()
              );
              return (
                <div
                  key={index}
                  className={`bg-white rounded-lg border p-3 shadow-2xs space-y-2 ${
                    focusedTpIdx === index
                      ? 'border-indigo-500 ring-1 ring-indigo-300'
                      : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                      <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 font-mono text-[11px]">
                        TP {index + 1}
                      </span>
                      <span>Nama Tujuan Pembelajaran {index + 1}</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-slate-400 font-mono">
                        {tpText.length}/300
                      </span>
                      {draftList.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveTpAt(index)}
                          title={`Hapus TP ${index + 1}`}
                          className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {atpRows.length > 0 && (
                    <div>
                      <select
                        aria-label={`Pilih sumber nama TP ${index + 1}`}
                        value={matchedAtpIdx >= 0 ? String(matchedAtpIdx) : '__custom__'}
                        onChange={(e) => {
                          if (e.target.value === '__custom__') return;
                          const row = atpRows[Number(e.target.value)];
                          if (row) {
                            setDraftList((prev) =>
                              prev.map((item, idx) =>
                                idx === index
                                  ? row.tujuanPembelajaran.slice(0, 300)
                                  : item
                              )
                            );
                          }
                        }}
                        className="w-full px-2.5 py-1.5 text-[11px] rounded-lg border border-slate-200 bg-slate-50 text-slate-700 focus:outline-none focus:border-indigo-600 cursor-pointer"
                      >
                        <option value="__custom__">
                          Ketik nama TP {index + 1} secara manual...
                        </option>
                        {atpRows.map((row, rIdx) => (
                          <option key={row.id || rIdx} value={String(rIdx)}>
                            [ATP {row.no || rIdx + 1}] {row.tujuanPembelajaran.slice(0, 90)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <input
                    type="text"
                    maxLength={300}
                    autoFocus={focusedTpIdx === index}
                    value={tpText}
                    onChange={(e) =>
                      setDraftList((prev) =>
                        prev.map((item, idx) => (idx === index ? e.target.value : item))
                      )
                    }
                    placeholder={`Ketik nama Tujuan Pembelajaran ${index + 1} untuk ${currentClass}...`}
                    className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 bg-white"
                  />
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-slate-500">
              Total aktif: <b>{draftList.length} TP</b> (maks. {MAX_TP_COUNT} TP per kelas).
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsEditing(false);
                  setFocusedTpIdx(null);
                }}
                className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg border border-slate-200 bg-white cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-xs cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Simpan {draftList.length} TP {currentClass}</span>
              </button>
            </div>
          </div>
        </form>
      ) : (
        isPreviewExpanded && (
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {activeTpList.map((tpText, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleOpenEditorForIdx(idx)}
                title={`Klik untuk mengetik / mengubah nama TP ${idx + 1}`}
                className="text-left rounded-lg border border-slate-200/80 hover:border-indigo-300 bg-slate-50/70 hover:bg-indigo-50/40 p-3 flex flex-col gap-1.5 transition-colors cursor-pointer group"
              >
                <div className="flex items-center justify-between w-full">
                  <span className="inline-flex items-center px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 font-mono font-bold text-[11px]">
                    TP {idx + 1}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-600 opacity-75 group-hover:opacity-100">
                    <Edit3 className="w-3 h-3" />
                    <span>Ketik</span>
                  </span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed line-clamp-3" title={tpText}>
                  {tpText || `Belum diisi untuk ${currentClass}`}
                </p>
              </button>
            ))}

            {activeTpList.length < MAX_TP_COUNT && (
              <button
                type="button"
                onClick={handleQuickAddTpFromPreview}
                className="rounded-lg border-2 border-dashed border-slate-200 hover:border-emerald-400 bg-slate-50/40 hover:bg-emerald-50/40 p-3 flex flex-col items-center justify-center gap-1 text-slate-500 hover:text-emerald-700 transition-colors cursor-pointer min-h-[82px]"
              >
                <Plus className="w-5 h-5" />
                <span className="text-xs font-semibold">
                  Tambah TP {activeTpList.length + 1}
                </span>
              </button>
            )}
          </div>
        )
      )}
    </section>
  );
};
