import React, { useState, useEffect, useMemo } from 'react';
import {
  UserPlus,
  Check,
  X,
  Calculator,
  UserCheck,
  RefreshCw,
  Edit3,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  AtpRow,
  StudentGrade,
  ClassGrade,
  ClassTpDefinition,
} from '../types';
import {
  calculateFinalScoreFromList,
  calculatePredicate,
  calculateStatus,
  calculateTpAverageFromList,
  getStudentTpScores,
  getTpListFromDefinition,
  MAX_TP_COUNT,
} from '../utils/gradeCalculations';

interface GradeFormProps {
  currentClass: ClassGrade;
  students: StudentGrade[];
  editingStudent: StudentGrade | null;
  kktp: number;
  tpDefinition: ClassTpDefinition;
  atpRows?: AtpRow[];
  onUpdateTpDefinition?: (updated: ClassTpDefinition) => void;
  onSaveStudent: (
    student: Omit<StudentGrade, 'id' | 'updatedAt'>,
    editId?: string
  ) => void;
  onSelectExistingStudent: (student: StudentGrade | null) => void;
  onCancelEdit: () => void;
}

export const GradeForm: React.FC<GradeFormProps> = ({
  currentClass,
  students,
  editingStudent,
  kktp,
  tpDefinition,
  atpRows = [],
  onUpdateTpDefinition,
  onSaveStudent,
  onSelectExistingStudent,
  onCancelEdit,
}) => {
  const tpList = getTpListFromDefinition(tpDefinition);

  const [nis, setNis] = useState('');
  const [name, setName] = useState('');
  const [gender, setGender] = useState<'L' | 'P'>('L');
  const [tpScoresStr, setTpScoresStr] = useState<string[]>(() =>
    tpList.map(() => '')
  );
  const [practicalScore, setPracticalScore] = useState<string>('');
  const [midtermScore, setMidtermScore] = useState<string>('');
  const [finalScore, setFinalScore] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isEditingTpNames, setIsEditingTpNames] = useState(false);
  const [tpNameDraftList, setTpNameDraftList] = useState<string[]>(tpList);

  useEffect(() => {
    const nextTpList = getTpListFromDefinition(tpDefinition);
    setTpNameDraftList(nextTpList);
    setTpScoresStr((prev) =>
      nextTpList.map((_, idx) => (idx < prev.length ? prev[idx] : ''))
    );
  }, [currentClass, tpDefinition]);

  const resetForm = (len: number = tpList.length) => {
    setNis('');
    setName('');
    setGender('L');
    setTpScoresStr(Array.from({ length: len }, () => ''));
    setPracticalScore('');
    setMidtermScore('');
    setFinalScore('');
    setErrorMsg(null);
  };

  // Populate form when editingStudent changes
  useEffect(() => {
    const targetLen = getTpListFromDefinition(tpDefinition).length;
    if (editingStudent) {
      setNis(editingStudent.nis || '');
      setName(editingStudent.name);
      setGender(editingStudent.gender);
      const scores = getStudentTpScores(editingStudent, targetLen);
      setTpScoresStr(scores.map((s) => String(s)));
      setPracticalScore(String(editingStudent.practicalScore));
      setMidtermScore(String(editingStudent.midtermScore));
      setFinalScore(String(editingStudent.finalScore));
      setErrorMsg(null);
    } else {
      resetForm(targetLen);
    }
  }, [editingStudent]);

  // Reset form cleanly when active class changes
  useEffect(() => {
    if (!editingStudent) {
      resetForm(getTpListFromDefinition(tpDefinition).length);
    }
  }, [currentClass]);

  // Detect if typed name matches an existing student (when not explicitly editing that student)
  const matchedExistingStudent = useMemo(() => {
    const trimmedName = name.trim().toLowerCase();
    if (!trimmedName) return null;
    const match = students.find(
      (s) => s.name.trim().toLowerCase() === trimmedName
    );
    if (!match) return null;
    if (editingStudent && editingStudent.id === match.id) return null;
    return match;
  }, [name, students, editingStudent]);

  // Live calculation of Nilai Akhir / Rapor
  const parsedTpNums = tpList.map((_, idx) =>
    Math.min(100, Math.max(0, parseFloat(tpScoresStr[idx] ?? '') || 0))
  );
  const npNum = Math.min(100, Math.max(0, parseFloat(practicalScore) || 0));
  const stsNum = Math.min(100, Math.max(0, parseFloat(midtermScore) || 0));
  const sasNum = Math.min(100, Math.max(0, parseFloat(finalScore) || 0));

  const hasAnyGrade =
    tpScoresStr.some((v) => v !== '') ||
    practicalScore !== '' ||
    midtermScore !== '' ||
    finalScore !== '';

  const liveTpAvg = calculateTpAverageFromList(parsedTpNums);
  const liveFinalScore = calculateFinalScoreFromList(
    parsedTpNums,
    npNum,
    stsNum,
    sasNum
  );
  const livePredicate = calculatePredicate(liveFinalScore);
  const liveStatus = calculateStatus(liveFinalScore, kktp);

  const handleQuickPickerChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const selectedId = e.target.value;
    if (!selectedId) {
      onSelectExistingStudent(null);
      resetForm(tpList.length);
      return;
    }
    const found = students.find((s) => s.id === selectedId) || null;
    onSelectExistingStudent(found);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!name.trim()) {
      setErrorMsg('Nama siswa wajib diisi');
      return;
    }

    const vTpList = tpList.map((_, idx) => parseFloat(tpScoresStr[idx] ?? ''));
    const vPraktik = parseFloat(practicalScore);
    const vSts = parseFloat(midtermScore);
    const vSas = parseFloat(finalScore);

    const allVals = [...vTpList, vPraktik, vSts, vSas];

    if (allVals.some((v) => isNaN(v))) {
      setErrorMsg(
        `Semua kolom nilai (${tpList
          .map((_, i) => `TP${i + 1}`)
          .join(', ')}, Nilai Praktik, STS, SAS) harus diisi angka yang valid (0-100)`
      );
      return;
    }

    if (allVals.some((v) => v < 0 || v > 100)) {
      setErrorMsg('Rentang nilai harus berada di antara 0 sampai 100');
      return;
    }

    const avgTp = calculateTpAverageFromList(vTpList);
    const calculatedReportScore = calculateFinalScoreFromList(
      vTpList,
      vPraktik,
      vSts,
      vSas
    );
    const predicate = calculatePredicate(calculatedReportScore);
    const status = calculateStatus(calculatedReportScore, kktp);

    const targetEditId = editingStudent?.id || matchedExistingStudent?.id;

    onSaveStudent(
      {
        nis: nis.trim() || matchedExistingStudent?.nis || '',
        name: name.trim(),
        gender,
        tp1Score: vTpList[0] ?? 0,
        tp2Score: vTpList[1] ?? 0,
        tp3Score: vTpList[2] ?? 0,
        tp4Score: vTpList[3] ?? 0,
        tpScores: vTpList,
        dailyScore: avgTp,
        practicalScore: vPraktik,
        midtermScore: vSts,
        finalScore: vSas,
        finalReportScore: calculatedReportScore,
        predicate,
        status,
        notes:
          editingStudent?.notes ||
          matchedExistingStudent?.notes ||
          `Penilaian PJOK ${currentClass}`,
      },
      targetEditId
    );

    if (!editingStudent) {
      resetForm(tpList.length);
    }
  };

  const commitTpDefinitionList = (nextList: string[]) => {
    if (!onUpdateTpDefinition) return;
    const cleaned = nextList
      .slice(0, MAX_TP_COUNT)
      .map(
        (t, idx) =>
          String(t ?? '').trim().slice(0, 300) ||
          `Tujuan Pembelajaran ${idx + 1} (${currentClass})`
      );
    onUpdateTpDefinition({
      kelas: currentClass,
      tp1: cleaned[0] ?? '',
      tp2: cleaned[1] ?? '',
      tp3: cleaned[2] ?? '',
      tp4: cleaned[3] ?? '',
      tpList: cleaned,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSaveInlineTpNames = () => {
    commitTpDefinitionList(tpNameDraftList);
    setIsEditingTpNames(false);
  };

  const handleAddTpInline = () => {
    if (!onUpdateTpDefinition) return;
    const baseList = isEditingTpNames ? tpNameDraftList : tpList;
    if (baseList.length >= MAX_TP_COUNT) return;
    const nextIdx = baseList.length;
    const suggested = atpRows[nextIdx]?.tujuanPembelajaran
      ? atpRows[nextIdx].tujuanPembelajaran.slice(0, 300)
      : `Tujuan Pembelajaran ${nextIdx + 1} (${currentClass})`;
    const nextList = [...baseList, suggested];
    setTpNameDraftList(nextList);
    commitTpDefinitionList(nextList);
    setIsEditingTpNames(true);
  };

  const handleRemoveTpInline = (idxToRemove: number) => {
    if (tpNameDraftList.length <= 1) return;
    const nextList = tpNameDraftList.filter((_, idx) => idx !== idxToRemove);
    setTpNameDraftList(nextList);
  };

  const isUpdateMode = Boolean(editingStudent || matchedExistingStudent);
  const formulaItems = tpList.map((_, i) => `TP${i + 1}`).join(' + ');

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden no-print">
      <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-blue-600" />
            {isUpdateMode ? 'Ubah / Perbarui Nilai Siswa' : 'Form Input Nilai Siswa'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Target kelas aktif:{' '}
            <span className="font-semibold text-blue-700">{currentClass}</span>
          </p>
        </div>
        {editingStudent && (
          <button
            type="button"
            onClick={onCancelEdit}
            className="text-xs font-semibold text-slate-500 hover:text-slate-700 flex items-center gap-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Batal
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        {errorMsg && (
          <div className="text-xs text-red-600 bg-red-50 p-2.5 rounded-lg border border-red-200">
            {errorMsg}
          </div>
        )}

        {/* Quick Picker for Registered Students (Prevents Duplicate Entries) */}
        {students.length > 0 && (
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
            <label className="block text-[11px] font-bold text-slate-700 mb-1 flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-blue-600" />
              <span>Pilih Siswa Terdaftar (Ubah Nilai Langsung)</span>
            </label>
            <select
              value={editingStudent?.id || ''}
              onChange={handleQuickPickerChange}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:border-blue-600 cursor-pointer"
            >
              <option value="">+ Tambah Siswa Baru / Ketik Nama Manual</option>
              {students.map((std) => (
                <option key={std.id} value={std.id}>
                  {std.nis ? `[${std.nis}] ` : ''}
                  {std.name} — Rapor: {std.finalReportScore.toFixed(2)}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nomor Induk / NIS
            </label>
            <input
              type="text"
              value={nis}
              onChange={(e) => setNis(e.target.value)}
              placeholder="Contoh: 101"
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 bg-white"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Lengkap Siswa <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              list={`student-names-${currentClass.replace(/\s+/g, '-')}`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Masukkan nama lengkap siswa..."
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 bg-white"
            />
            <datalist id={`student-names-${currentClass.replace(/\s+/g, '-')}`}>
              {students.map((s) => (
                <option key={s.id} value={s.name} />
              ))}
            </datalist>
          </div>
        </div>

        {/* Auto-match notification when user types an existing student's name */}
        {matchedExistingStudent && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-2.5 text-xs text-blue-900 flex items-center justify-between gap-2">
            <div>
              <span className="font-bold">{matchedExistingStudent.name}</span> sudah terdaftar (Rapor:{' '}
              <b className="font-mono">{matchedExistingStudent.finalReportScore.toFixed(2)}</b>). Nilai
              lama akan langsung diperbarui tanpa mendobel nama.
            </div>
            <button
              type="button"
              onClick={() => onSelectExistingStudent(matchedExistingStudent)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold text-[11px] shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Muat Nilai</span>
            </button>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Jenis Kelamin
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setGender('L')}
              className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-all cursor-pointer text-center ${
                gender === 'L'
                  ? 'border-blue-600 bg-blue-50 text-blue-700 font-bold'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              Laki-laki (L)
            </button>
            <button
              type="button"
              onClick={() => setGender('P')}
              className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-all cursor-pointer text-center ${
                gender === 'P'
                  ? 'border-blue-600 bg-blue-50 text-blue-700 font-bold'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              Perempuan (P)
            </button>
          </div>
        </div>

        {/* Nilai Tujuan Pembelajaran (TP1 - TPN) */}
        <div className="pt-2 border-t border-slate-100 space-y-2.5">
          <div className="text-xs font-bold text-slate-800 flex flex-wrap items-center justify-between gap-2">
            <span>
              Nilai Tujuan Pembelajaran ({tpList.length} TP)
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {onUpdateTpDefinition && tpList.length < MAX_TP_COUNT && (
                <button
                  type="button"
                  onClick={handleAddTpInline}
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded border bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 cursor-pointer transition-colors"
                  title={`Tambah TP ${tpList.length + 1} untuk ${currentClass}`}
                >
                  <Plus className="w-3 h-3" />
                  <span>Tambah TP</span>
                </button>
              )}
              {onUpdateTpDefinition && (
                <button
                  type="button"
                  onClick={() => {
                    if (isEditingTpNames) {
                      handleSaveInlineTpNames();
                    } else {
                      setTpNameDraftList(getTpListFromDefinition(tpDefinition));
                      setIsEditingTpNames(true);
                    }
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded border cursor-pointer transition-colors ${
                    isEditingTpNames
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                  }`}
                >
                  {isEditingTpNames ? (
                    <>
                      <Check className="w-3 h-3" />
                      <span>Simpan Nama TP</span>
                    </>
                  ) : (
                    <>
                      <Edit3 className="w-3 h-3" />
                      <span>Ketik Nama TP</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {(isEditingTpNames ? tpNameDraftList : tpList).map((tpDesc, idx) => {
              const draftText = tpNameDraftList[idx] ?? tpDesc;
              const matchedAtpIdx = atpRows.findIndex(
                (r) => r.tujuanPembelajaran.trim().slice(0, 300) === draftText.trim()
              );
              return (
                <div
                  key={idx}
                  className="bg-indigo-50/40 border border-indigo-100 rounded-lg p-2 space-y-1.5"
                  title={tpDesc}
                >
                  <div className="flex items-center justify-between gap-1">
                    <label className="block text-[11px] font-bold text-indigo-900">
                      TP {idx + 1} <span className="text-red-500">*</span>
                    </label>
                    {isEditingTpNames && tpNameDraftList.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveTpInline(idx)}
                        title={`Hapus TP ${idx + 1}`}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  {isEditingTpNames ? (
                    <div className="space-y-1">
                      {atpRows.length > 0 && (
                        <select
                          aria-label={`Pilih nama TP ${idx + 1} dari ATP`}
                          value={matchedAtpIdx >= 0 ? String(matchedAtpIdx) : '__custom__'}
                          onChange={(e) => {
                            if (e.target.value === '__custom__') return;
                            const row = atpRows[Number(e.target.value)];
                            if (row) {
                              setTpNameDraftList((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? row.tujuanPembelajaran.slice(0, 300) : item
                                )
                              );
                            }
                          }}
                          className="w-full px-1.5 py-1 text-[10px] rounded border border-indigo-200 bg-white text-slate-700 focus:outline-none focus:border-indigo-600"
                        >
                          <option value="__custom__">Ketik manual...</option>
                          {atpRows.map((row, rIdx) => (
                            <option key={row.id || rIdx} value={String(rIdx)}>
                              ATP {row.no || rIdx + 1}: {row.tujuanPembelajaran.slice(0, 45)}
                            </option>
                          ))}
                        </select>
                      )}
                      <input
                        type="text"
                        maxLength={300}
                        aria-label={`Ketik nama TP ${idx + 1}`}
                        value={draftText}
                        onChange={(e) =>
                          setTpNameDraftList((prev) =>
                            prev.map((item, i) => (i === idx ? e.target.value : item))
                          )
                        }
                        placeholder={`Ketik nama TP ${idx + 1}...`}
                        className="w-full px-2 py-1 text-[11px] rounded border border-indigo-300 bg-white text-slate-800 focus:outline-none focus:border-indigo-600"
                      />
                    </div>
                  ) : (
                    <p
                      className="text-[10px] text-slate-500 truncate"
                      title={tpDesc}
                    >
                      {tpDesc}
                    </p>
                  )}

                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="any"
                    required
                    value={tpScoresStr[idx] ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTpScoresStr((prev) => {
                        const next = Array.from(
                          { length: tpList.length },
                          (_, i) => prev[i] ?? ''
                        );
                        next[idx] = val;
                        return next;
                      });
                    }}
                    placeholder="Nilai 0 - 100"
                    className="w-full px-2.5 py-1.5 text-xs sm:text-sm font-mono rounded-lg border border-slate-300 focus:outline-none focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 bg-white"
                  />
                </div>
              );
            })}
          </div>
        </div>

        {/* Nilai Praktik, STS, SAS */}
        <div className="pt-2 border-t border-slate-100">
          <div className="text-xs font-bold text-slate-800 mb-2">
            Nilai Praktik &amp; Sumatif Semester
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Nilai Praktik <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                min="0"
                max="100"
                step="any"
                required
                value={practicalScore}
                onChange={(e) => setPracticalScore(e.target.value)}
                placeholder="0 - 100"
                className="w-full px-2.5 py-2 text-xs sm:text-sm font-mono rounded-lg border border-slate-300 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 bg-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                STS <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                min="0"
                max="100"
                step="any"
                required
                value={midtermScore}
                onChange={(e) => setMidtermScore(e.target.value)}
                placeholder="0 - 100"
                className="w-full px-2.5 py-2 text-xs sm:text-sm font-mono rounded-lg border border-slate-300 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 bg-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                SAS <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                min="0"
                max="100"
                step="any"
                required
                value={finalScore}
                onChange={(e) => setFinalScore(e.target.value)}
                placeholder="0 - 100"
                className="w-full px-2.5 py-2 text-xs sm:text-sm font-mono rounded-lg border border-slate-300 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 bg-white"
              />
            </div>
          </div>
        </div>

        {/* Live Automatic Calculation Panel */}
        <div className="bg-gradient-to-br from-blue-50/80 to-indigo-50/50 border border-blue-200/80 rounded-xl p-3.5 flex items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-bold text-blue-900">
              <Calculator className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span>Kalkulasi Otomatis Nilai Rapor</span>
            </div>
            <p className="text-[11px] text-slate-500 truncate" title={`(${formulaItems} + Praktik + STS + SAS) ÷ ${tpList.length + 3}`}>
              ({formulaItems} + Praktik + STS + SAS) ÷ {tpList.length + 3}
            </p>
            {hasAnyGrade && (
              <p className="text-[11px] text-indigo-700 font-medium font-mono">
                Rata-rata TP: {liveTpAvg.toFixed(1)}
              </p>
            )}
          </div>

          <div className="text-right shrink-0">
            <div className="text-2xl font-extrabold text-blue-900 font-mono tracking-tight">
              {hasAnyGrade ? liveFinalScore.toFixed(2) : '0.00'}
            </div>
            <div className="text-[11px] font-medium text-slate-600">
              Predikat:{' '}
              <span className="font-bold text-blue-700">
                {hasAnyGrade ? livePredicate : '-'}
              </span>{' '}
              ·{' '}
              <span
                className={
                  liveStatus === 'Tuntas'
                    ? 'text-emerald-700 font-semibold'
                    : 'text-amber-700 font-semibold'
                }
              >
                {hasAnyGrade ? liveStatus : 'Standar'}
              </span>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="submit"
            className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold transition-colors shadow-xs cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>{isUpdateMode ? 'Perbarui Nilai Siswa' : 'Simpan Nilai Siswa'}</span>
          </button>

          {editingStudent && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="py-2.5 px-3 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-100 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
            >
              Batal
            </button>
          )}
        </div>
      </form>
    </div>
  );
};
