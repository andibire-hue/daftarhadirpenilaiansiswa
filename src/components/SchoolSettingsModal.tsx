import React, { useState, useEffect } from 'react';
import { X, Save, School, Lock, Eye, EyeOff } from 'lucide-react';
import { SchoolInfo } from '../types';
import { hashSchoolPin } from '../utils/cloudSync';

interface SchoolSettingsModalProps {
  isOpen: boolean;
  workspaceId: string;
  schoolInfo: SchoolInfo;
  onClose: () => void;
  onSave: (info: SchoolInfo) => void;
}

export const SchoolSettingsModal: React.FC<SchoolSettingsModalProps> = ({
  isOpen,
  workspaceId,
  schoolInfo,
  onClose,
  onSave,
}) => {
  const [formData, setFormData] = useState<SchoolInfo>(schoolInfo);
  const [newPin, setNewPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [clearPin, setClearPin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setFormData(schoolInfo);
      setNewPin('');
      setShowPin(false);
      setClearPin(false);
      setPinError(null);
    }
  }, [isOpen, schoolInfo]);

  if (!isOpen) return null;

  const hasExistingPin = Boolean(schoolInfo.pinHash);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);

    const trimmedPin = newPin.trim();
    if (!clearPin && trimmedPin && trimmedPin.length < 4) {
      setPinError('PIN sekolah minimal 4 karakter.');
      return;
    }

    setIsSaving(true);
    try {
      let nextPinHash = schoolInfo.pinHash || '';
      if (clearPin) {
        nextPinHash = '';
      } else if (trimmedPin) {
        nextPinHash = await hashSchoolPin(workspaceId, trimmedPin);
      }

      onSave({
        ...formData,
        npsn: (formData.npsn || '').trim(),
        pinHash: nextPinHash,
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs no-print">
      <div className="bg-white rounded-xl shadow-xl border border-slate-200 max-w-lg w-full max-h-[92vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
        <div className="px-5 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-2">
            <School className="w-5 h-5 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Pengaturan Identitas, Rapor &amp; Keamanan Sekolah
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Satuan Pendidikan
              </label>
              <input
                type="text"
                required
                value={formData.schoolName}
                onChange={(e) =>
                  setFormData({ ...formData, schoolName: e.target.value })
                }
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                NPSN (Opsional)
              </label>
              <input
                type="text"
                value={formData.npsn || ''}
                onChange={(e) =>
                  setFormData({ ...formData, npsn: e.target.value })
                }
                placeholder="cth: 20104567"
                className="w-full px-3 py-2 text-xs sm:text-sm font-mono rounded-lg border border-slate-300 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tahun Ajaran
              </label>
              <input
                type="text"
                required
                value={formData.academicYear}
                onChange={(e) =>
                  setFormData({ ...formData, academicYear: e.target.value })
                }
                placeholder="2026/2027"
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Semester
              </label>
              <select
                value={formData.semester}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    semester: e.target.value as 'Ganjil' | 'Genap',
                  })
                }
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 focus:outline-none focus:border-blue-600 bg-white"
              >
                <option value="Ganjil">Semester 1 (Ganjil)</option>
                <option value="Genap">Semester 2 (Genap)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                KKTP / KKM Standar
              </label>
              <input
                type="number"
                min="50"
                max="100"
                required
                value={formData.kktp}
                onChange={(e) =>
                  setFormData({ ...formData, kktp: Number(e.target.value) || 70 })
                }
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mata Pelajaran
              </label>
              <input
                type="text"
                value={formData.subject}
                onChange={(e) =>
                  setFormData({ ...formData, subject: e.target.value })
                }
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100">
            <h4 className="text-xs font-bold text-slate-800 mb-2">
              Data Penandatangan Rapor
            </h4>

            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Nama Guru PJOK
                  </label>
                  <input
                    type="text"
                    value={formData.teacherName}
                    onChange={(e) =>
                      setFormData({ ...formData, teacherName: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    NIP Guru PJOK
                  </label>
                  <input
                    type="text"
                    value={formData.teacherNip}
                    onChange={(e) =>
                      setFormData({ ...formData, teacherNip: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Nama Kepala Sekolah
                  </label>
                  <input
                    type="text"
                    value={formData.principalName}
                    onChange={(e) =>
                      setFormData({ ...formData, principalName: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    NIP Kepala Sekolah
                  </label>
                  <input
                    type="text"
                    value={formData.principalNip}
                    onChange={(e) =>
                      setFormData({ ...formData, principalNip: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* School PIN Security Section */}
          <div className="pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-amber-600" />
                <span>PIN Akses Sekolah</span>
              </h4>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                  hasExistingPin && !clearPin
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                }`}
              >
                {hasExistingPin && !clearPin ? 'PIN Aktif' : 'Tanpa PIN'}
              </span>
            </div>

            <div className="space-y-2">
              <div className="relative">
                <input
                  type={showPin ? 'text' : 'password'}
                  disabled={clearPin}
                  maxLength={12}
                  value={newPin}
                  onChange={(e) => {
                    setNewPin(e.target.value);
                    if (pinError) setPinError(null);
                  }}
                  placeholder={
                    hasExistingPin
                      ? 'Isi PIN baru untuk mengganti (kosongkan jika tetap)'
                      : 'Buat PIN 4-12 karakter (opsional)'
                  }
                  className="w-full pl-3 pr-9 py-2 text-xs font-mono rounded-lg border border-slate-300 focus:outline-none focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((p) => !p)}
                  className="absolute right-2.5 top-2 p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  title={showPin ? 'Sembunyikan PIN' : 'Lihat PIN'}
                >
                  {showPin ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              {hasExistingPin && (
                <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearPin}
                    onChange={(e) => {
                      setClearPin(e.target.checked);
                      if (e.target.checked) setNewPin('');
                      setPinError(null);
                    }}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                  <span>Hapus PIN (izinkan buka sekolah tanpa PIN)</span>
                </label>
              )}

              {pinError && (
                <p className="text-[11px] font-medium text-red-600">{pinError}</p>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer shadow-xs disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
