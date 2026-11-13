import { ArrowRight, Lock, MapPin, Phone, Search, ShieldCheck, Truck, UserCheck } from 'lucide-react';
import React, { useState } from 'react';
import { useResa } from '../context/ResaContext';
import type { UserRole } from '../types/resa';
import {
  DELIVERY_STATUS_META,
  ROLE_LABELS,
  formatCoord,
  formatDateTime,
} from '../utils/formatters';
import { StatusTag } from './StatusTag';

interface TrackingLookupResult {
  delivery: {
    delivery_id: number;
    stop_order: number;
    tracking_token: string;
    status: 'PENDING' | 'ON_THE_WAY' | 'DELIVERED' | 'FAILED';
    pod_location: { lat: number; lng: number } | null;
    delivered_at: string | null;
  };
  customer: { store_name: string; address: string } | null;
  depot: { depot_name: string } | null;
  vehicle: { license_plate: string } | null;
  driver: { full_name: string; phone_number: string } | null;
}

const DEMO_ROLES: { role: UserRole; desc: string; phone: string }[] = [
  {
    role: 'OWNER',
    desc: 'Ringkasan performa armada, trip aktif, dan laporan operasional',
    phone: '08117100001',
  },
  {
    role: 'ADMIN',
    desc: 'Manajemen master data, buat trip, peta live, dan tindak lanjut alert',
    phone: '08117100002',
  },
  {
    role: 'DRIVER',
    desc: 'Trip hari ini, rute pengantaran, dan input Proof of Delivery (POD)',
    phone: '08127100101',
  },
  {
    role: 'RECEIVER',
    desc: 'Pantau status kiriman toko dan pelacakan token pengiriman',
    phone: '08137100201',
  },
];

export function LoginView() {
  const { state, loginWithCredentials, loginAsRole } = useResa();
  const [phone, setPhone] = useState('08117100002');
  const [password, setPassword] = useState('123');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Public tracking token lookup
  const [tokenInput, setTokenInput] = useState('');
  const [trackingResult, setTrackingResult] = useState<TrackingLookupResult | null>(null);
  const [trackingError, setTrackingError] = useState('');
  const [searchingToken, setSearchingToken] = useState(false);

  const sampleTokens = (state?.deliveries || []).slice(0, 3);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await loginWithCredentials(phone, password);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrackToken = async (tokenToSearch?: string) => {
    const token = (tokenToSearch ?? tokenInput).trim();
    if (!token) return;
    setTokenInput(token);
    setTrackingError('');
    setSearchingToken(true);
    try {
      const res = await fetch(`/api/tracking/${encodeURIComponent(token)}`);
      const data = await res.json();
      if (!res.ok) {
        setTrackingResult(null);
        setTrackingError(data.error || 'Token tidak ditemukan.');
      } else {
        setTrackingResult(data as TrackingLookupResult);
      }
    } catch {
      setTrackingError('Gagal terhubung ke server pelacakan.');
    } finally {
      setSearchingToken(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Blue top brand strip */}
      <header className="bg-blue-800 text-white border-b border-blue-900 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-md bg-blue-600 border border-blue-500 flex items-center justify-center">
              <Truck className="w-4 h-4 text-white" />
            </div>
            <span className="font-semibold text-base tracking-tight whitespace-nowrap">
              RESA Distribution Tracking
            </span>
          </div>
          <span className="text-xs text-blue-100 hidden sm:inline">
            Operasional Pulau Bangka · Pangkalpinang · Sungailiat · Muntok
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Login + Demo Role Switcher */}
        <section className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6 sm:p-8">
            <div className="mb-6">
              <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
                Masuk ke Konsol Operasional
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Pantau pergerakan armada, validasi koridor rute, dan kelola pengiriman secara real-time.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Nomor Telepon Terdaftar
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Contoh: 08117100002"
                    className="w-full pl-9 pr-3 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Kata Sandi
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Kata sandi demo: 123"
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    required
                  />
                </div>
              </div>

              {error && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors disabled:opacity-50"
              >
                <span>{submitting ? 'Memverifikasi...' : 'Masuk Sistem'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>

          {/* Quick Demo Switcher */}
          <div className="bg-white border border-slate-200 rounded-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Akses Demo Peran Cepat
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pilih peran untuk langsung masuk dan menguji hak akses modul.
                </p>
              </div>
              <UserCheck className="w-4 h-4 text-slate-400" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {DEMO_ROLES.map((item) => (
                <button
                  key={item.role}
                  type="button"
                  onClick={() => loginAsRole(item.role)}
                  className="text-left p-3.5 rounded-md border border-slate-200 hover:border-blue-600 hover:bg-blue-50/40 transition-colors group"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900 group-hover:text-blue-700">
                      {ROLE_LABELS[item.role]}
                    </span>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">
                      {item.phone}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1 line-clamp-2">{item.desc}</p>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Right: Public Tracking Token Lookup for Receivers */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 sm:p-8 space-y-5">
          <div>
            <div className="flex items-center gap-2 text-blue-700 text-xs font-medium mb-1">
              <ShieldCheck className="w-4 h-4" />
              <span>Portal Penerima Barang</span>
            </div>
            <h2 className="text-lg font-semibold text-slate-900">
              Lacak Status Pengiriman
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Masukkan 32 karakter tracking token pengiriman Anda untuk memeriksa posisi terkini dan status POD.
            </p>
          </div>

          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleTrackToken();
                }}
                placeholder="RESA2026PKP..."
                className="w-full pl-9 pr-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <button
              type="button"
              onClick={() => handleTrackToken()}
              disabled={searchingToken}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              {searchingToken ? 'Mencari...' : 'Lacak'}
            </button>
          </div>

          {sampleTokens.length > 0 && (
            <div className="space-y-1.5">
              <span className="text-xs text-slate-500 block">Contoh token aktif:</span>
              <div className="flex flex-col gap-1.5">
                {sampleTokens.map((d) => (
                  <button
                    key={d.delivery_id}
                    type="button"
                    onClick={() => handleTrackToken(d.tracking_token)}
                    className="text-left px-2.5 py-1.5 rounded border border-slate-200 hover:border-blue-500 text-xs font-mono text-slate-700 truncate transition-colors"
                  >
                    {d.tracking_token}
                  </button>
                ))}
              </div>
            </div>
          )}

          {trackingError && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
              {trackingError}
            </div>
          )}

          {trackingResult && (
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-xs text-slate-500 block">Tujuan Toko</span>
                  <strong className="text-sm font-semibold text-slate-900">
                    {trackingResult.customer?.store_name || '—'}
                  </strong>
                </div>
                <StatusTag
                  label={DELIVERY_STATUS_META[trackingResult.delivery.status].label}
                  colorClass={DELIVERY_STATUS_META[trackingResult.delivery.status].colorClass}
                />
              </div>

              <div className="text-xs text-slate-600 space-y-1.5">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Asal Depot</span>
                  <span className="font-medium text-slate-800 text-right">
                    {trackingResult.depot?.depot_name || '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Armada / Driver</span>
                  <span className="font-mono text-slate-800 text-right">
                    {trackingResult.vehicle?.license_plate || '—'} ·{' '}
                    {trackingResult.driver?.full_name || '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Urutan Stop</span>
                  <span className="font-mono tabular-nums text-slate-800">
                    Stop #{trackingResult.delivery.stop_order}
                  </span>
                </div>
                {trackingResult.delivery.delivered_at && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Waktu Terkirim</span>
                    <span className="font-mono text-emerald-700">
                      {formatDateTime(trackingResult.delivery.delivered_at)}
                    </span>
                  </div>
                )}
                {trackingResult.delivery.pod_location && (
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-slate-500 inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" /> Lokasi POD
                    </span>
                    <span className="font-mono text-slate-800">
                      {formatCoord(trackingResult.delivery.pod_location)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
