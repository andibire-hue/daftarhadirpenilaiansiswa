import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Upload,
  FileSpreadsheet,
  Download,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  RefreshCw,
  FileCheck,
  Layers,
  Info,
} from 'lucide-react';
import {
  StudentGrade,
  ClassGrade,
  SchoolInfo,
  ClassTpDefinition,
} from '../types';
import {
  parseSpreadsheetFile,
  downloadUploadTemplateExcel,
  type PartialTpDefinition,
  type ParsedClassSheet,
} from '../utils/fileUploadParser';
import {
  MAX_TP_COUNT,
  getStudentTpScores,
  getTpListFromDefinition,
} from '../utils/gradeCalculations';

interface UploadClassDataModalProps {
  isOpen: boolean;
  defaultClass: ClassGrade;
  schoolInfo: SchoolInfo;
  allClassStudents: Record<ClassGrade, StudentGrade[]>;
  allTpDefinitions: Record<ClassGrade, ClassTpDefinition>;
  onClose: () => void;
  onConfirmUpload: (
    targetClass: ClassGrade,
    students: StudentGrade[],
    mode: 'replace' | 'append',
    detectedTp?: PartialTpDefinition
  ) => void;
  onConfirmMultiClassUpload?: (
    sheets: ParsedClassSheet[],
    mode: 'replace' | 'append',
    applyTpDefinitions: boolean
  ) => void;
}

const ALL_CLASSES: ClassGrade[] = [
  'Kelas 1',
  'Kelas 2',
  'Kelas 3',
  'Kelas 4',
  'Kelas 5',
  'Kelas 6',
];

function getDetectedTpList(detectedTp?: PartialTpDefinition): string[] {
  if (!detectedTp) return [];
  if (detectedTp.tpList && detectedTp.tpList.length > 0) {
    return detectedTp.tpList;
  }
  const items: string[] = [];
  if (detectedTp.tp1) items.push(detectedTp.tp1);
  if (detectedTp.tp2) items.push(detectedTp.tp2);
  if (detectedTp.tp3) items.push(detectedTp.tp3);
  if (detectedTp.tp4) items.push(detectedTp.tp4);
  return items;
}

export const UploadClassDataModal: React.FC<UploadClassDataModalProps> = ({
  isOpen,
  defaultClass,
  schoolInfo,
  allClassStudents,
  allTpDefinitions,
  onClose,
  onConfirmUpload,
  onConfirmMultiClassUpload,
}) => {
  const [selectedClass, setSelectedClass] = useState<ClassGrade>(defaultClass);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [parsedStudents, setParsedStudents] = useState<StudentGrade[]>([]);
  const [detectedSheetName, setDetectedSheetName] = useState<string>('');
  const [detectedTp, setDetectedTp] = useState<PartialTpDefinition | undefined>(
    undefined
  );
  const [detectedClassSheets, setDetectedClassSheets] = useState<
    ParsedClassSheet[]
  >([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [applyDetectedTp, setApplyDetectedTp] = useState(true);
  const [multiClassScope, setMultiClassScope] = useState<'single' | 'all'>(
    'single'
  );
  const [importMode, setImportMode] = useState<'replace' | 'append'>('replace');
  const [isSuccess, setIsSuccess] = useState(false);
  const [importedSummary, setImportedSummary] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedClass(defaultClass);
      setSelectedFile(null);
      setParsedStudents([]);
      setDetectedSheetName('');
      setDetectedTp(undefined);
      setDetectedClassSheets([]);
      setWarnings([]);
      setApplyDetectedTp(true);
      setMultiClassScope('single');
      setErrorMessage(null);
      setIsSuccess(false);
      setImportedSummary('');
      setIsLoading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }, [isOpen, defaultClass]);

  if (!isOpen) return null;

  const currentClassStudents = allClassStudents[selectedClass] || [];
  const currentTpDef = allTpDefinitions[selectedClass];
  const currentTpList = getTpListFromDefinition(currentTpDef);
  const detectedTpList = getDetectedTpList(detectedTp);

  const previewTpCount = Math.min(
    MAX_TP_COUNT,
    Math.max(
      1,
      ...parsedStudents.map((s) => s.tpScores?.length || 4),
      detectedTpList.length || 0
    )
  );

  const processFile = async (file: File, targetCls: ClassGrade = selectedClass) => {
    setSelectedFile(file);
    setIsLoading(true);
    setErrorMessage(null);
    setParsedStudents([]);
    setDetectedSheetName('');
    setDetectedTp(undefined);
    setDetectedClassSheets([]);
    setWarnings([]);
    setIsSuccess(false);

    try {
      const res = await parseSpreadsheetFile(file, schoolInfo.kktp, targetCls);
      setParsedStudents(res.students);
      setDetectedSheetName(res.detectedSheetName);
      setDetectedTp(res.detectedTpDefinition);
      setDetectedClassSheets(res.detectedClassSheets);
      setWarnings(res.warnings);
      setApplyDetectedTp(Boolean(res.detectedTpDefinition));
      setMultiClassScope(res.detectedClassSheets.length > 1 ? 'all' : 'single');
    } catch (err: unknown) {
      const msg =
        typeof err === 'string'
          ? err
          : err instanceof Error
            ? err.message
            : 'Gagal membaca berkas Excel/CSV.';
      setErrorMessage(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSelectTargetClass = (cls: ClassGrade) => {
    setSelectedClass(cls);
    if (selectedFile) {
      processFile(selectedFile, cls);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processFile(file, selectedClass);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processFile(file, selectedClass);
    }
  };

  const handleDownloadTemplate = (mode: 'prefilled' | 'blank' | 'all-classes') => {
    downloadUploadTemplateExcel({
      targetClass: selectedClass,
      schoolInfo,
      tpDefinition: currentTpDef,
      existingStudents: currentClassStudents,
      mode,
      allClassStudents,
      allTpDefinitions,
    });
  };

  const handleSubmit = () => {
    if (
      multiClassScope === 'all' &&
      detectedClassSheets.length > 1 &&
      onConfirmMultiClassUpload
    ) {
      const totalStudents = detectedClassSheets.reduce(
        (sum, s) => sum + s.students.length,
        0
      );
      onConfirmMultiClassUpload(detectedClassSheets, importMode, applyDetectedTp);
      setImportedSummary(
        `Sebanyak ${totalStudents} siswa dari ${detectedClassSheets.length} kelas (${detectedClassSheets
          .map((s) => s.classGrade)
          .join(', ')}) berhasil dimasukkan ke aplikasi.`
      );
      setIsSuccess(true);
      return;
    }

    if (parsedStudents.length === 0) return;
    onConfirmUpload(
      selectedClass,
      parsedStudents,
      importMode,
      applyDetectedTp ? detectedTp : undefined
    );
    setImportedSummary(
      `Sebanyak ${parsedStudents.length} siswa berhasil dimasukkan ke dalam daftar ${selectedClass}.`
    );
    setIsSuccess(true);
  };

  const handleResetModal = () => {
    setSelectedFile(null);
    setParsedStudents([]);
    setDetectedSheetName('');
    setDetectedTp(undefined);
    setDetectedClassSheets([]);
    setWarnings([]);
    setErrorMessage(null);
    setIsSuccess(false);
    setImportedSummary('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs no-print overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-3xl w-full overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
        {/* Header Modal */}
        <div className="px-6 py-5 bg-gradient-to-r from-blue-900 via-blue-800 to-indigo-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-blue-200 border border-white/20">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                Pengisian &amp; Import Nilai via Excel
              </h3>
              <p className="text-xs text-blue-200">
                {schoolInfo.schoolName} · Unduh Template .xlsx, Isi di Excel, lalu Import ke Aplikasi
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-white/80 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body Modal */}
        <div className="p-6 max-h-[80vh] overflow-y-auto space-y-5">
          {isSuccess ? (
            /* Success confirmation screen */
            <div className="text-center py-8 space-y-4">
              <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-inner animate-in zoom-in duration-200">
                <CheckCircle2 className="w-10 h-10" />
              </div>
              <div>
                <h4 className="text-lg font-bold text-slate-900">
                  Nilai Excel Berhasil Dimasukkan ke Aplikasi!
                </h4>
                <p className="text-sm text-slate-600 max-w-md mx-auto mt-1">
                  {importedSummary}
                </p>
              </div>

              <div className="flex items-center justify-center gap-3 pt-4">
                <button
                  type="button"
                  onClick={handleResetModal}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Import File Lain
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 text-xs sm:text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg shadow-xs cursor-pointer"
                >
                  Tutup &amp; Lihat Tabel Nilai
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Step 1: Target Class Selection */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  1. Pilih Kelas Target <span className="text-red-500">*</span>
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {ALL_CLASSES.map((cls) => {
                    const count = (allClassStudents[cls] || []).length;
                    return (
                      <button
                        key={cls}
                        type="button"
                        onClick={() => handleSelectTargetClass(cls)}
                        className={`py-2 px-2 text-xs font-semibold rounded-lg border text-center transition-all cursor-pointer ${
                          selectedClass === cls
                            ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div>{cls}</div>
                        <div
                          className={`text-[10px] font-normal ${
                            selectedClass === cls ? 'text-blue-100' : 'text-slate-400'
                          }`}
                        >
                          {count} siswa
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: Template Download Options */}
              <div className="bg-blue-50/70 border border-blue-200/80 rounded-xl p-4 space-y-3">
                <div className="space-y-1">
                  <div className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                    <FileSpreadsheet className="w-4 h-4 text-blue-600" />
                    <span>2. Unduh Template Excel Pengisian Nilai (.xlsx)</span>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Template berisi kolom <b>No, NIS, Nama Siswa, L/P, TP 1 s.d. TP {currentTpList.length}, Nilai Praktik, STS, SAS</b> serta rumus otomatis <b>Nilai Rapor, Predikat, dan Status</b> + sheet <b>Tujuan_Pembelajaran</b> untuk {selectedClass}.
                  </p>
                </div>

                {currentTpList.length > 0 && (
                  <div className="bg-white/80 border border-blue-200/60 rounded-lg px-3 py-2 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[10px] text-slate-600">
                    {currentTpList.map((tpText, idx) => (
                      <div key={idx} className="truncate">
                        <b className="text-indigo-700">TP {idx + 1}:</b> {tpText}
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => handleDownloadTemplate('prefilled')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      {currentClassStudents.length > 0
                        ? `Unduh Template + ${currentClassStudents.length} Siswa ${selectedClass}`
                        : `Unduh Template Contoh ${selectedClass}`}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadTemplate('blank')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-white border border-blue-300 text-blue-700 hover:bg-blue-100/60 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Template Kosong (30 Baris)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadTemplate('all-classes')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-white border border-indigo-300 text-indigo-700 hover:bg-indigo-50 transition-colors cursor-pointer"
                    title="Unduh 1 file Excel berisi 6 sheet (Kelas 1 s.d. Kelas 6)"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Template Semua Kelas (1–6)</span>
                  </button>
                </div>
              </div>

              {/* Step 3: File Dropzone */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  3. Upload / Export File Excel yang Sudah Diisi (.xlsx, .xls, .csv)
                </label>
                <div
                  onDragOver={handleDragOver}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-slate-300 hover:border-blue-500 hover:bg-blue-50/30 rounded-xl p-5 text-center cursor-pointer transition-all"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx, .xls, .csv"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <div className="w-11 h-11 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center mx-auto mb-2">
                    <Upload className="w-5 h-5" />
                  </div>
                  <p className="text-xs sm:text-sm font-semibold text-slate-800">
                    {selectedFile
                      ? selectedFile.name
                      : 'Klik untuk memilih file Excel nilai atau seret ke sini'}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Mendukung file Template Excel (.xlsx), hasil Export Rekap (.xlsx/.xls), maupun CSV
                  </p>
                </div>
              </div>

              {/* Loading State */}
              {isLoading && (
                <div className="flex items-center justify-center gap-2 py-4 text-xs font-semibold text-blue-700">
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Memproses dan membaca nilai dari berkas...</span>
                </div>
              )}

              {/* Error Message */}
              {errorMessage && (
                <div className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-700 p-3 rounded-xl text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Gagal membaca berkas: </span>
                    <span>{errorMessage}</span>
                  </div>
                </div>
              )}

              {/* Warnings */}
              {warnings.length > 0 && (
                <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 text-amber-800 p-3 rounded-xl text-xs">
                  <Info className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    {warnings.map((w, idx) => (
                      <div key={idx}>{w}</div>
                    ))}
                  </div>
                </div>
              )}

              {/* Preview Parsed Data */}
              {parsedStudents.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileCheck className="w-4 h-4 text-emerald-600" />
                      <span className="text-xs font-bold text-slate-900">
                        Pratinjau Nilai: {parsedStudents.length} Siswa ({previewTpCount} TP)
                      </span>
                      {detectedSheetName && (
                        <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                          Sheet: {detectedSheetName}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-500">
                      Target: <b className="text-blue-700">{selectedClass}</b>
                    </span>
                  </div>

                  {/* Multi-class workbook selector */}
                  {detectedClassSheets.length > 1 && onConfirmMultiClassUpload && (
                    <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-3 text-xs space-y-2">
                      <div className="font-semibold text-indigo-900 flex items-center gap-1.5">
                        <Layers className="w-4 h-4 text-indigo-600" />
                        <span>
                          Terdeteksi {detectedClassSheets.length} lembar kelas dalam file Excel ini (
                          {detectedClassSheets.map((s) => s.classGrade).join(', ')})
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <label
                          className={`flex items-start gap-2 p-2 rounded-lg border cursor-pointer ${
                            multiClassScope === 'all'
                              ? 'bg-white border-indigo-400 text-indigo-900 font-semibold'
                              : 'bg-white/60 border-slate-200 text-slate-600'
                          }`}
                        >
                          <input
                            type="radio"
                            name="multiScope"
                            checked={multiClassScope === 'all'}
                            onChange={() => setMultiClassScope('all')}
                            className="mt-0.5"
                          />
                          <div>
                            <div>Impor Semua {detectedClassSheets.length} Kelas Sekaligus</div>
                            <div className="text-[10px] font-normal text-slate-500">
                              Memperbarui nilai seluruh kelas yang ada di file Excel.
                            </div>
                          </div>
                        </label>
                        <label
                          className={`flex items-start gap-2 p-2 rounded-lg border cursor-pointer ${
                            multiClassScope === 'single'
                              ? 'bg-white border-indigo-400 text-indigo-900 font-semibold'
                              : 'bg-white/60 border-slate-200 text-slate-600'
                          }`}
                        >
                          <input
                            type="radio"
                            name="multiScope"
                            checked={multiClassScope === 'single'}
                            onChange={() => setMultiClassScope('single')}
                            className="mt-0.5"
                          />
                          <div>
                            <div>Impor {selectedClass} Saja</div>
                            <div className="text-[10px] font-normal text-slate-500">
                              Hanya memperbarui nilai {selectedClass}.
                            </div>
                          </div>
                        </label>
                      </div>
                    </div>
                  )}

                  {/* Detected TP Definitions from Excel */}
                  {detectedTp && detectedTpList.length > 0 && (
                    <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-3 text-xs space-y-2">
                      <label className="flex items-center gap-2 font-semibold text-emerald-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={applyDetectedTp}
                          onChange={(e) => setApplyDetectedTp(e.target.checked)}
                        />
                        <span>
                          Perbarui Nama Tujuan Pembelajaran (TP 1–{detectedTpList.length}) dari sheet Tujuan_Pembelajaran
                        </span>
                      </label>
                      {applyDetectedTp && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[10px] text-slate-700 pl-5">
                          {detectedTpList.map((tpText, idx) => (
                            <div key={idx} className="truncate">
                              <b>TP {idx + 1}:</b> {tpText}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Mode Impor: Replace vs Append */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs space-y-2">
                    <span className="font-semibold text-slate-800 block">
                      Metode Penyimpanan ke {multiClassScope === 'all' ? 'Kelas Terpilih' : selectedClass}:
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label
                        className={`flex items-start gap-2 p-2 rounded-lg border cursor-pointer transition-all ${
                          importMode === 'replace'
                            ? 'bg-blue-50/80 border-blue-400 text-blue-900 font-semibold'
                            : 'bg-white border-slate-200 text-slate-600'
                        }`}
                      >
                        <input
                          type="radio"
                          name="importMode"
                          checked={importMode === 'replace'}
                          onChange={() => setImportMode('replace')}
                          className="mt-0.5"
                        />
                        <div>
                          <div>Ganti / Sinkronkan Penuh (Replace)</div>
                          <div className="text-[10px] font-normal text-slate-500">
                            Menjadikan isi file Excel ini sebagai daftar nilai utama kelas.
                          </div>
                        </div>
                      </label>

                      <label
                        className={`flex items-start gap-2 p-2 rounded-lg border cursor-pointer transition-all ${
                          importMode === 'append'
                            ? 'bg-blue-50/80 border-blue-400 text-blue-900 font-semibold'
                            : 'bg-white border-slate-200 text-slate-600'
                        }`}
                      >
                        <input
                          type="radio"
                          name="importMode"
                          checked={importMode === 'append'}
                          onChange={() => setImportMode('append')}
                          className="mt-0.5"
                        />
                        <div>
                          <div>Gabung &amp; Perbarui Nilai (Append)</div>
                          <div className="text-[10px] font-normal text-slate-500">
                            Memperbarui nilai siswa yang cocok &amp; menambah siswa baru.
                          </div>
                        </div>
                      </label>
                    </div>
                  </div>

                  {/* Mini Preview Table */}
                  <div className="max-h-52 overflow-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-[11px] text-left border-collapse">
                      <thead className="bg-slate-100 text-slate-700 sticky top-0">
                        <tr>
                          <th className="py-1.5 px-2 text-center w-8">No</th>
                          <th className="py-1.5 px-2 text-center w-14">NIS</th>
                          <th className="py-1.5 px-2 min-w-[140px]">Nama Siswa</th>
                          <th className="py-1.5 px-1 text-center w-8">L/P</th>
                          {Array.from({ length: previewTpCount }, (_, i) => (
                            <th key={i} className="py-1.5 px-1.5 text-right whitespace-nowrap">
                              TP{i + 1}
                            </th>
                          ))}
                          <th className="py-1.5 px-1.5 text-right">Praktik</th>
                          <th className="py-1.5 px-1.5 text-right">STS</th>
                          <th className="py-1.5 px-1.5 text-right">SAS</th>
                          <th className="py-1.5 px-2 text-right bg-blue-50 text-blue-900 font-bold">
                            Rapor
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parsedStudents.map((s, idx) => {
                          const tpVals = getStudentTpScores(s, previewTpCount);
                          return (
                            <tr key={idx} className="hover:bg-slate-50">
                              <td className="py-1 px-2 text-center text-slate-400 font-mono">
                                {idx + 1}
                              </td>
                              <td className="py-1 px-2 text-center font-mono text-slate-600">
                                {s.nis}
                              </td>
                              <td className="py-1 px-2 font-medium text-slate-900">
                                {s.name}
                              </td>
                              <td className="py-1 px-1 text-center text-slate-500">
                                {s.gender}
                              </td>
                              {tpVals.map((val, tpIdx) => (
                                <td key={tpIdx} className="py-1 px-1.5 text-right font-mono">
                                  {val}
                                </td>
                              ))}
                              <td className="py-1 px-1.5 text-right font-mono">
                                {s.practicalScore}
                              </td>
                              <td className="py-1 px-1.5 text-right font-mono">
                                {s.midtermScore}
                              </td>
                              <td className="py-1 px-1.5 text-right font-mono">
                                {s.finalScore}
                              </td>
                              <td className="py-1 px-2 text-right font-mono font-bold text-blue-900 bg-blue-50/50">
                                {s.finalReportScore.toFixed(2)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center justify-end gap-2.5 pt-3">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={handleSubmit}
                      className="inline-flex items-center gap-1.5 px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs cursor-pointer"
                    >
                      <span>
                        {multiClassScope === 'all' && detectedClassSheets.length > 1
                          ? `Simpan Semua (${detectedClassSheets.length} Kelas) ke Aplikasi`
                          : `Simpan ${parsedStudents.length} Siswa ke ${selectedClass}`}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
