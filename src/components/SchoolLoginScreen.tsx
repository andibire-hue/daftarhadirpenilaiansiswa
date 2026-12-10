import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  PlusCircle,
  School,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import { SavedSchoolEntry } from '../types';
import {
  getSavedSchoolsOnDevice,
  loginToSchoolWorkspace,
  registerNewSchoolInCloud,
  removeSavedSchoolFromDevice,
} from '../utils/cloudSync';

interface SchoolLoginScreenProps {
  initialWorkspaceCode?: string;
  initialNeedsPin?: boolean;
  initialPromptSchoolName?: string;
  initialError?: string | null;
  onAuthenticated: (
    workspaceId: string,
    isNewRegistration?: boolean,
    rememberOnDevice?: boolean
  ) => void;
}

export const SchoolLoginScreen: React.FC<SchoolLoginScreenProps> = ({
  initialWorkspaceCode = '',
  initialNeedsPin = false,
  initialPromptSchoolName = '',
  initialError = null,
  onAuthenticated,
}) => {
  const [activeTab, setActiveTab] = useState<'login' | 'register'>('login');
  const [savedSchools, setSavedSchools] = useState<SavedSchoolEntry[]>(() =>
    getSavedSchoolsOnDevice()
  );

  // Login form state
  const [loginCode, setLoginCode] = useState(initialWorkspaceCode);
  const [loginPin, setLoginPin] = useState('');
  const [showLoginPin, setShowLoginPin] = useState(false);
  const [requiresPin, setRequiresPin] = useState(initialNeedsPin);
  const [matchedSchoolName, setMatchedSchoolName] = useState(initialPromptSchoolName);
  const [loginError, setLoginError] = useState<string | null>(initialError);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [rememberOnDevice, setRememberOnDevice] = useState(true);

  // Register form state
  const [regSchoolName, setRegSchoolName] = useState('');
  const [regTeacherName, setRegTeacherName] = useState('');
  const [regNpsn, setRegNpsn] = useState('');
  const [regPin, setRegPin] = useState('');
  const [showRegPin, setShowRegPin] = useState(false);
  const [regCustomCode, setRegCustomCode] = useState('');
  const [showCustomCodeField, setShowCustomCodeField] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [isRegistering, setIsRegistering] = useState(false);

  useEffect(() => {
    if (initialWorkspaceCode) {
      setLoginCode(initialWorkspaceCode);
      setActiveTab('login');
    }
    if (initialNeedsPin) {
      setRequiresPin(true);
    }
    if (initialPromptSchoolName) {
      setMatchedSchoolName(initialPromptSchoolName);
    }
    if (initialError) {
      setLoginError(initialError);
    }
  }, [initialWorkspaceCode, initialNeedsPin, initialPromptSchoolName, initialError]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    const trimmedCode = loginCode.trim();
    if (!trimmedCode) {
      setLoginError('Masukkan Kode Sekolah atau NPSN terlebih dahulu.');
      return;
    }

    setIsLoggingIn(true);
    try {
      const res = await loginToSchoolWorkspace({
        workspaceId: trimmedCode,
        pin: requiresPin ? loginPin : loginPin || undefined,
        rememberOnDevice,
      });

      if (res.ok) {
        setSavedSchools(getSavedSchoolsOnDevice());
        onAuthenticated(res.workspaceId, false, rememberOnDevice);
        return;
      }

      if (res.needsPin) {
        setRequiresPin(true);
        setMatchedSchoolName(res.schoolName || res.workspaceId);
        setLoginCode(res.workspaceId);
        setLoginError(res.error || 'Masukkan PIN masuk sekolah.');
      } else {
        setLoginError(res.error || 'Gagal membuka ruang sekolah.');
      }
    } catch (err) {
      setLoginError(
        err instanceof Error
          ? err.message
          : 'Gagal terhubung ke server. Periksa koneksi internet Anda.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleQuickSavedLogin = async (workspaceId: string) => {
    setLoginError(null);
    setIsLoggingIn(true);
    try {
      const res = await loginToSchoolWorkspace({
        workspaceId,
        rememberOnDevice,
      });
      if (res.ok) {
        setSavedSchools(getSavedSchoolsOnDevice());
        onAuthenticated(res.workspaceId, false, rememberOnDevice);
        return;
      }
      setActiveTab('login');
      setLoginCode(res.workspaceId);
      setRequiresPin(Boolean(res.needsPin));
      setMatchedSchoolName(res.schoolName || '');
      setLoginPin('');
      setLoginError(res.error || 'Silakan masukkan PIN untuk masuk.');
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'Gagal membuka ruang sekolah.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleRemoveSaved = (workspaceId: string) => {
    const updated = removeSavedSchoolFromDevice(workspaceId);
    setSavedSchools(updated);
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);

    if (!regSchoolName.trim()) {
      setRegError('Nama sekolah wajib diisi.');
      return;
    }
    if (!regTeacherName.trim()) {
      setRegError('Nama guru PJOK wajib diisi.');
      return;
    }
    if (regPin.trim() && regPin.trim().length < 4) {
      setRegError('PIN minimal 4 karakter jika diisi (atau kosongkan jika tanpa PIN).');
      return;
    }

    setIsRegistering(true);
    try {
      const created = await registerNewSchoolInCloud({
        schoolName: regSchoolName.trim(),
        teacherName: regTeacherName.trim(),
        npsn: regNpsn.trim() || undefined,
        pin: regPin.trim() || undefined,
        customCode:
          showCustomCodeField && regCustomCode.trim()
            ? regCustomCode.trim()
            : undefined,
        rememberOnDevice,
      });
      setSavedSchools(getSavedSchoolsOnDevice());
      onAuthenticated(created.workspaceId, true, rememberOnDevice);
    } catch (err) {
      setRegError(
        err instanceof Error
          ? err.message
          : 'Gagal mendaftarkan sekolah baru. Periksa koneksi internet Anda.'
      );
    } finally {
      setIsRegistering(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex flex-col justify-center py-8 px-4 sm:px-6">
      <div className="max-w-5xl w-full mx-auto">
        {/* Top Brand Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-blue-900 text-white flex items-center justify-center shrink-0 shadow-sm">
              <School className="w-6 h-6 text-blue-200" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
                Sistem Pengolahan Nilai &amp; Perangkat PJOK SD
              </h1>
              <p className="text-xs sm:text-sm text-slate-600">
                Masuk ke ruang sekolah Anda atau daftarkan sekolah baru · Tanpa login Google
              </p>
            </div>
          </div>
          <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 self-start sm:self-auto">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Data antar sekolah terisolasi otomatis</span>
          </div>
        </div>

        {/* Main 2-Column Portal */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Saved Schools on Device & Quick Info */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-700" />
                  <span>Sekolah Tersimpan di Perangkat Ini</span>
                </h2>
                {savedSchools.length > 0 && (
                  <span className="text-[11px] font-mono font-semibold text-slate-500">
                    {savedSchools.length} sekolah
                  </span>
                )}
              </div>

              {savedSchools.length > 0 ? (
                <div className="space-y-2.5">
                  {savedSchools.map((item) => (
                    <div
                      key={item.workspaceId}
                      className="flex items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-blue-50/40 hover:border-blue-300 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                            {item.schoolName}
                          </span>
                          {item.hasPin ? (
                            <span
                              title="Dilindungi PIN sekolah"
                              className="inline-flex shrink-0"
                            >
                              <Lock className="w-3.5 h-3.5 text-amber-600" />
                            </span>
                          ) : (
                            <span
                              title="Akses cepat tanpa PIN"
                              className="inline-flex shrink-0"
                            >
                              <Unlock className="w-3.5 h-3.5 text-slate-400" />
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600 truncate mt-0.5">
                          Guru: {item.teacherName}
                          {item.npsn ? ` · NPSN ${item.npsn}` : ''}
                        </p>
                        <code className="inline-block text-[11px] font-mono text-blue-700 mt-1">
                          {item.workspaceId}
                        </code>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isLoggingIn}
                          onClick={() => handleQuickSavedLogin(item.workspaceId)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          <span>Buka</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveSaved(item.workspaceId)}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                          title="Hapus dari daftar cepat perangkat ini"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3.5 leading-relaxed">
                  Belum ada riwayat sekolah di perangkat ini. Silakan masuk dengan{' '}
                  <b>Kode Sekolah / NPSN</b> Anda atau pilih tab{' '}
                  <b>Daftarkan Sekolah Baru</b> untuk membuat ruang kerja sekolah Anda sendiri.
                </div>
              )}
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4 text-xs text-slate-600 space-y-2">
              <div className="font-bold text-slate-800 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Cara Pakai Multi-Sekolah</span>
              </div>
              <ul className="space-y-1 text-[11px] leading-relaxed list-disc pl-4">
                <li>
                  <b>Sekolah Baru:</b> Pilih tab <b>Daftarkan Sekolah Baru</b> untuk langsung
                  mendapat ruang data mandiri (nilai siswa &amp; perangkat pembelajaran terpisah).
                </li>
                <li>
                  <b>Buka di HP / Laptop Lain:</b> Gunakan <b>Kode Sekolah / NPSN</b> (dan PIN
                  bila diatur) atau buka tautan dari tombol <b>Salin Link HP</b>.
                </li>
                <li>
                  <b>Privasi Terjaga:</b> Pengunjung baru selalu diarahkan ke halaman login ini
                  terlebih dahulu sehingga data sekolah Anda tidak terbuka ke sekolah lain.
                </li>
              </ul>
            </div>
          </div>

          {/* Right Column: Easy Login & Register Tabs */}
          <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            {/* Tabs */}
            <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('login');
                  setRegError(null);
                }}
                className={`flex items-center justify-center gap-2 py-3.5 px-4 text-xs sm:text-sm font-bold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'login'
                    ? 'border-blue-700 text-blue-800 bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <KeyRound className="w-4 h-4" />
                <span>Masuk Sekolah</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('register');
                  setLoginError(null);
                }}
                className={`flex items-center justify-center gap-2 py-3.5 px-4 text-xs sm:text-sm font-bold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'register'
                    ? 'border-blue-700 text-blue-800 bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <PlusCircle className="w-4 h-4" />
                <span>Daftarkan Sekolah Baru</span>
              </button>
            </div>

            {activeTab === 'login' ? (
              <form onSubmit={handleLoginSubmit} className="p-5 sm:p-6 space-y-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Masuk ke Ruang Data Sekolah Anda
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Masukkan Kode Sekolah atau NPSN yang sudah didaftarkan.
                  </p>
                </div>

                {loginError && (
                  <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>{loginError}</span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Kode Sekolah atau NPSN
                  </label>
                  <input
                    type="text"
                    required
                    value={loginCode}
                    onChange={(e) => {
                      setLoginCode(e.target.value);
                      if (requiresPin) {
                        setRequiresPin(false);
                        setMatchedSchoolName('');
                        setLoginPin('');
                      }
                      if (loginError) setLoginError(null);
                    }}
                    placeholder="cth: 20104567 atau sdn_harapan_1234"
                    className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-300 focus:outline-none focus:border-blue-700 focus:ring-1 focus:ring-blue-700 bg-white"
                  />
                </div>

                {requiresPin && (
                  <div className="p-3.5 rounded-lg bg-amber-50/70 border border-amber-200 space-y-2">
                    <div className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-amber-700" />
                      <span>
                        {matchedSchoolName
                          ? `PIN Masuk untuk ${matchedSchoolName}`
                          : 'Masukkan PIN Masuk Sekolah'}
                      </span>
                    </div>
                    <div className="relative">
                      <input
                        type={showLoginPin ? 'text' : 'password'}
                        autoFocus
                        required
                        value={loginPin}
                        onChange={(e) => {
                          setLoginPin(e.target.value);
                          if (loginError) setLoginError(null);
                        }}
                        placeholder="Masukkan PIN sekolah..."
                        className="w-full pl-3.5 pr-10 py-2 text-sm font-mono rounded-lg border border-amber-300 focus:outline-none focus:border-blue-700 focus:ring-1 focus:ring-blue-700 bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPin((p) => !p)}
                        className="absolute right-2.5 top-2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                        title={showLoginPin ? 'Sembunyikan PIN' : 'Lihat PIN'}
                      >
                        {showLoginPin ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberOnDevice}
                    onChange={(e) => setRememberOnDevice(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                  />
                  <span>Tetap masuk di perangkat ini</span>
                </label>

                <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('register');
                      setLoginError(null);
                    }}
                    className="text-xs font-semibold text-blue-700 hover:underline text-left cursor-pointer"
                  >
                    Sekolah belum terdaftar? Buat ruang baru di sini →
                  </button>

                  <button
                    type="submit"
                    disabled={isLoggingIn}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-bold rounded-lg bg-blue-700 hover:bg-blue-800 text-white shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <span>
                      {isLoggingIn
                        ? 'Memeriksa...'
                        : requiresPin
                          ? 'Verifikasi PIN & Masuk'
                          : 'Masuk Ruang Sekolah'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleRegisterSubmit} className="p-5 sm:p-6 space-y-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Daftarkan Ruang Data Sekolah Baru
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Sekolah Anda langsung mendapatkan ruang kerja tersendiri dengan data nilai &amp;
                    tujuan pembelajaran yang siap dipakai.
                  </p>
                </div>

                {regError && (
                  <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>{regError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nama Sekolah <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={regSchoolName}
                      onChange={(e) => setRegSchoolName(e.target.value)}
                      placeholder="cth: SDN 01 Harapan Bangsa"
                      className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 focus:outline-none focus:border-blue-700 focus:ring-1 focus:ring-blue-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nama Guru PJOK <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={regTeacherName}
                      onChange={(e) => setRegTeacherName(e.target.value)}
                      placeholder="cth: Budi Santoso, S.Pd."
                      className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 focus:outline-none focus:border-blue-700 focus:ring-1 focus:ring-blue-700"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      NPSN Sekolah (Opsional)
                    </label>
                    <input
                      type="text"
                      value={regNpsn}
                      onChange={(e) => setRegNpsn(e.target.value)}
                      placeholder="cth: 20104567"
                      className="w-full px-3 py-2 text-xs sm:text-sm font-mono rounded-lg border border-slate-300 focus:outline-none focus:border-blue-700 focus:ring-1 focus:ring-blue-700"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Jika diisi, angka NPSN bisa langsung dipakai untuk masuk.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      PIN Masuk Sekolah (Opsional)
                    </label>
                    <div className="relative">
                      <input
                        type={showRegPin ? 'text' : 'password'}
                        maxLength={12}
                        value={regPin}
                        onChange={(e) => setRegPin(e.target.value)}
                        placeholder="cth: 1234 (kosong = tanpa PIN)"
                        className="w-full pl-3 pr-9 py-2 text-xs sm:text-sm font-mono rounded-lg border border-slate-300 focus:outline-none focus:border-blue-700 focus:ring-1 focus:ring-blue-700"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPin((p) => !p)}
                        className="absolute right-2.5 top-2 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                        title={showRegPin ? 'Sembunyikan PIN' : 'Lihat PIN'}
                      >
                        {showRegPin ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Minimal 4 karakter jika diisi agar data sekolah lebih privat.
                    </p>
                  </div>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setShowCustomCodeField((prev) => !prev)}
                    className="text-[11px] font-semibold text-slate-600 hover:text-blue-700 cursor-pointer"
                  >
                    {showCustomCodeField
                      ? '− Sembunyikan kode sekolah kustom (pakai kode otomatis)'
                      : '+ Atur kode sekolah kustom sendiri (opsional)'}
                  </button>

                  {showCustomCodeField && (
                    <div className="mt-2">
                      <input
                        type="text"
                        value={regCustomCode}
                        onChange={(e) => setRegCustomCode(e.target.value)}
                        placeholder="min. 6 karakter, cth: sdn01_harapan_pjok"
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 focus:outline-none focus:border-blue-700 focus:ring-1 focus:ring-blue-700"
                      />
                    </div>
                  )}
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberOnDevice}
                    onChange={(e) => setRememberOnDevice(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                  />
                  <span>Tetap masuk di perangkat ini</span>
                </label>

                <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100">
                  <button
                    type="submit"
                    disabled={isRegistering}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <PlusCircle className="w-4 h-4" />
                    <span>
                      {isRegistering
                        ? 'Menyiapkan Ruang Sekolah...'
                        : 'Buat Ruang Sekolah & Masuk'}
                    </span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
