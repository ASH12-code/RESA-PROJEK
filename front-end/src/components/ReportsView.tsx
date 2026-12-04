import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  FileImage,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Truck,
  Users,
  X,
  ZoomIn,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import type { Alert, Customer, Delivery, Trip, User, Vehicle } from '../../../shared/types/resa';
import { useResa } from '../context/ResaContext';
import { mediaUrl } from '../utils/api';
import {
  ALERT_STATUS_META,
  ALERT_TYPE_META,
  DELIVERY_STATUS_META,
  VEHICLE_TYPE_LABELS,
  downloadCsv,
  formatCoord,
  formatDateTime,
} from '../utils/formatters';
import { haversineKm, pointInPolygon } from '../utils/geo';
import { LeafletMap } from './LeafletMap';
import { StatusTag } from './StatusTag';

type ReportTab = 'DELIVERY_AUDIT' | 'DRIVER_EVAL';
type AuditPeriod = '1D' | '7D' | '30D' | '1Y' | 'ALL';
type AuditVerdictFilter = 'ALL' | 'CLEAN' | 'ATTENTION';

const PERIOD_OPTIONS: { key: AuditPeriod; label: string; slug: string }[] = [
  { key: '1D', label: 'Hari Ini (1 Hari)', slug: '1hari' },
  { key: '7D', label: '7 Hari', slug: '7hari' },
  { key: '30D', label: '30 Hari', slug: '30hari' },
  { key: '1Y', label: '1 Tahun', slug: '1tahun' },
  { key: 'ALL', label: 'Semua', slug: 'semua' },
];

function matchesPeriod(iso: string | null | undefined, period: AuditPeriod, now: Date): boolean {
  if (period === 'ALL') return true;
  if (!iso) return false;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return false;

  if (period === '1D') {
    return (
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate()
    );
  }

  const diffMs = now.getTime() - date.getTime();
  const days = period === '7D' ? 7 : period === '30D' ? 30 : 365;
  return diffMs >= -86400000 && diffMs <= days * 86400000;
}

type AuditVerdict = 'CLEAN' | 'REVIEW' | 'VIOLATION';

interface AuditedDeliveryItem {
  delivery: Delivery;
  trip: Trip | null;
  customer: Customer | null;
  depotName: string;
  vehicle: Vehicle | null;
  driver: User | null;
  hasPod: boolean;
  hasPhoto: boolean;
  validGeofence: boolean;
  distanceKm: number | null;
  tripAlerts: Alert[];
  realViolations: Alert[];
  confirmedViolations: Alert[];
  falseAlarms: Alert[];
  verdict: AuditVerdict;
  verdictLabel: string;
}

export function ReportsView() {
  const { state } = useResa();
  const [activeTab, setActiveTab] = useState<ReportTab>('DELIVERY_AUDIT');
  const [period, setPeriod] = useState<AuditPeriod>('ALL');
  const [verdictFilter, setVerdictFilter] = useState<AuditVerdictFilter>('ALL');
  const [vehicleFilter, setVehicleFilter] = useState<string>('ALL');
  const [driverFilter, setDriverFilter] = useState<string>('ALL');
  const [includeOngoing, setIncludeOngoing] = useState<boolean>(false);
  const [selectedAuditId, setSelectedAuditId] = useState<number | null>(null);
  const [zoomedPhotoUrl, setZoomedPhotoUrl] = useState<string | null>(null);

  const drivers = useMemo(
    () => state?.users.filter((u) => u.role === 'DRIVER') || [],
    [state]
  );

  const auditedDeliveries = useMemo<AuditedDeliveryItem[]>(() => {
    if (!state) return [];
    const now = new Date();

    return state.deliveries
      .filter((d) => {
        if (!includeOngoing && d.status !== 'DELIVERED' && d.status !== 'FAILED') {
          return false;
        }
        const trip = state.trips.find((t) => t.trip_id === d.trip_id) || null;
        if (vehicleFilter !== 'ALL' && trip?.vehicle_id !== Number(vehicleFilter)) return false;
        if (driverFilter !== 'ALL' && trip?.driver_id !== Number(driverFilter)) return false;
        return matchesPeriod(
          d.delivered_at || trip?.end_time || trip?.start_time || trip?.created_at,
          period,
          now
        );
      })
      .map((d) => {
        const trip = state.trips.find((t) => t.trip_id === d.trip_id) || null;
        const customer = state.customers.find((c) => c.customer_id === d.customer_id) || null;
        const depot = trip ? state.depots.find((dp) => dp.depot_id === trip.depot_id) : null;
        const vehicle = trip
          ? state.vehicles.find((v) => v.vehicle_id === trip.vehicle_id) || null
          : null;
        const driver = trip
          ? state.users.find((u) => u.user_id === trip.driver_id) || null
          : null;

        const hasPod = Boolean(d.pod_location);
        const hasPhoto = Boolean(d.pod_photo_url);
        const validGeofence =
          hasPod && customer && customer.geofence.length >= 3 && d.pod_location
            ? pointInPolygon(d.pod_location, customer.geofence)
            : false;
        const distanceKm =
          hasPod && customer && d.pod_location
            ? haversineKm(d.pod_location, customer.location)
            : null;

        const tripAlerts = trip
          ? state.alerts.filter((a) => a.trip_id === trip.trip_id)
          : [];
        const realViolations = tripAlerts.filter((a) => a.status !== 'FALSE_ALARM');
        const confirmedViolations = tripAlerts.filter((a) => a.status === 'CONFIRMED');
        const falseAlarms = tripAlerts.filter((a) => a.status === 'FALSE_ALARM');

        let verdict: AuditVerdict = 'CLEAN';
        let verdictLabel = 'Aman & Sah';

        if (d.status === 'FAILED' || confirmedViolations.length > 0) {
          verdict = 'VIOLATION';
          verdictLabel =
            d.status === 'FAILED' ? 'Gagal Kirim' : 'Pelanggaran Terkonfirmasi';
        } else if (
          d.status !== 'DELIVERED' ||
          !validGeofence ||
          !hasPhoto ||
          realViolations.length > 0
        ) {
          verdict = 'REVIEW';
          verdictLabel =
            d.status !== 'DELIVERED' ? 'Masih Berjalan' : 'Perlu Evaluasi';
        }

        return {
          delivery: d,
          trip,
          customer,
          depotName: depot?.depot_name || '—',
          vehicle,
          driver,
          hasPod,
          hasPhoto,
          validGeofence,
          distanceKm,
          tripAlerts,
          realViolations,
          confirmedViolations,
          falseAlarms,
          verdict,
          verdictLabel,
        };
      })
      .filter((item) => {
        if (verdictFilter === 'CLEAN') return item.verdict === 'CLEAN';
        if (verdictFilter === 'ATTENTION') return item.verdict !== 'CLEAN';
        return true;
      })
      .sort((a, b) => {
        const ta = a.delivery.delivered_at ? new Date(a.delivery.delivered_at).getTime() : 0;
        const tb = b.delivery.delivered_at ? new Date(b.delivery.delivered_at).getTime() : 0;
        return tb - ta || b.delivery.delivery_id - a.delivery.delivery_id;
      });
  }, [state, includeOngoing, vehicleFilter, driverFilter, period, verdictFilter]);

  const driverEvaluations = useMemo(() => {
    if (!state) return [];
    const now = new Date();

    return drivers
      .filter((drv) => driverFilter === 'ALL' || drv.user_id === Number(driverFilter))
      .map((drv) => {
        const drvTrips = state.trips.filter((t) => {
          if (t.driver_id !== drv.user_id) return false;
          if (vehicleFilter !== 'ALL' && t.vehicle_id !== Number(vehicleFilter)) return false;
          return matchesPeriod(t.end_time || t.start_time || t.created_at, period, now);
        });
        const tripIds = new Set(drvTrips.map((t) => t.trip_id));
        const lastTrip = drvTrips[0] || null;
        const vehicle = lastTrip
          ? state.vehicles.find((v) => v.vehicle_id === lastTrip.vehicle_id) || null
          : null;

        const delivs = state.deliveries.filter(
          (d) => tripIds.has(d.trip_id) && (d.status === 'DELIVERED' || d.status === 'FAILED')
        );
        const delivered = delivs.filter((d) => d.status === 'DELIVERED');
        const failed = delivs.filter((d) => d.status === 'FAILED');

        let validCompletePod = 0;
        let anomalousPod = 0;
        for (const d of delivered) {
          const cust = state.customers.find((c) => c.customer_id === d.customer_id);
          const inside =
            Boolean(d.pod_location && cust && cust.geofence.length >= 3) &&
            pointInPolygon(d.pod_location!, cust!.geofence);
          if (inside && d.pod_photo_url) validCompletePod += 1;
          else anomalousPod += 1;
        }

        const drvAlerts = state.alerts.filter((a) => a.trip_id !== null && tripIds.has(a.trip_id));
        const confirmed = drvAlerts.filter((a) => a.status === 'CONFIRMED').length;
        const openOrChecked = drvAlerts.filter(
          (a) => a.status === 'NEW' || a.status === 'CHECKED'
        ).length;
        const falseAlarm = drvAlerts.filter((a) => a.status === 'FALSE_ALARM').length;

        let statusLabel = 'Disiplin & Bersih';
        let statusTone = 'text-emerald-700 bg-emerald-50 border-emerald-200';
        if (confirmed > 0 || failed.length > 0) {
          statusLabel = 'Pelanggaran / Gagal';
          statusTone = 'text-red-700 bg-red-50 border-red-200';
        } else if (openOrChecked > 0 || anomalousPod > 0) {
          statusLabel = 'Perlu Evaluasi';
          statusTone = 'text-amber-800 bg-amber-50 border-amber-300';
        }

        return {
          driver: drv,
          vehicle,
          tripCount: drvTrips.length,
          deliveredCount: delivered.length,
          failedCount: failed.length,
          validCompletePod,
          anomalousPod,
          confirmed,
          openOrChecked,
          falseAlarm,
          statusLabel,
          statusTone,
        };
      });
  }, [state, drivers, driverFilter, vehicleFilter, period]);

  if (!state) return null;

  const activePeriodMeta =
    PERIOD_OPTIONS.find((p) => p.key === period) || PERIOD_OPTIONS[PERIOD_OPTIONS.length - 1];

  const finishedItems = auditedDeliveries.filter(
    (i) => i.delivery.status === 'DELIVERED' || i.delivery.status === 'FAILED'
  );
  const cleanCount = finishedItems.filter((i) => i.verdict === 'CLEAN').length;
  const attentionCount = finishedItems.filter((i) => i.verdict !== 'CLEAN').length;
  const failedCount = finishedItems.filter((i) => i.delivery.status === 'FAILED').length;
  const totalConfirmedAlerts = state.alerts.filter((a) => {
    if (a.status !== 'CONFIRMED') return false;
    if (vehicleFilter !== 'ALL' && a.vehicle_id !== Number(vehicleFilter)) return false;
    if (driverFilter !== 'ALL') {
      const t = a.trip_id ? state.trips.find((tr) => tr.trip_id === a.trip_id) : null;
      if (t?.driver_id !== Number(driverFilter)) return false;
    }
    return matchesPeriod(a.created_at, period, new Date());
  }).length;

  const selectedAudit =
    selectedAuditId !== null
      ? auditedDeliveries.find((i) => i.delivery.delivery_id === selectedAuditId) || null
      : null;

  const selectedAuditDepot = selectedAudit?.trip
    ? state.depots.find((d) => d.depot_id === selectedAudit.trip!.depot_id) || null
    : null;

  const selectedPhotoUrl = selectedAudit ? mediaUrl(selectedAudit.delivery.pod_photo_url) : null;

  const handleExportCsv = () => {
    const dateSlug = new Date().toISOString().slice(0, 10);
    const periodSlug = activePeriodMeta.slug;

    if (activeTab === 'DELIVERY_AUDIT') {
      const headers = [
        'Waktu Selesai',
        'Trip ID',
        'Urutan Stop',
        'Toko Tujuan',
        'Gudang Asal',
        'Mobil',
        'Sopir',
        'Status Pengiriman',
        'Bukti Pengiriman Sudah Sampai',
        'Bukti Serah Tangan',
        'Jumlah Pelanggaran Trip',
        'Rincian Pelanggaran / Catatan',
        'Kesimpulan Audit',
      ];
      const rows = auditedDeliveries.map((item) => [
        formatDateTime(item.delivery.delivered_at),
        `#${item.delivery.trip_id}`,
        item.delivery.stop_order,
        item.customer?.store_name || '',
        item.depotName,
        item.vehicle?.license_plate || '',
        item.driver?.full_name || '',
        DELIVERY_STATUS_META[item.delivery.status].label,
        !item.hasPod
          ? 'Belum Tercatat'
          : item.validGeofence
            ? 'Sah (Dalam Geofence)'
            : `Luar Geofence (±${item.distanceKm !== null ? item.distanceKm.toFixed(2) : '-'} km)`,
        item.hasPhoto ? 'Ada Foto Surat' : 'Belum Ada Foto',
        item.realViolations.length,
        item.realViolations.length === 0
          ? 'Bersih (0 pelanggaran)'
          : item.realViolations
              .map(
                (a) =>
                  `${ALERT_TYPE_META[a.alert_type].label} [${ALERT_STATUS_META[a.status].label}]${a.notes ? `: ${a.notes}` : ''}`
              )
              .join(' | '),
        item.verdictLabel,
      ]);
      downloadCsv(`rekap-audit-pengiriman-${periodSlug}-${dateSlug}.csv`, headers, rows);
    } else {
      const headers = [
        'Nama Sopir',
        'No. Telepon',
        'Mobil Terakhir',
        'Jumlah Trip',
        'Terkirim Selesai',
        'Gagal Kirim',
        'POD Sah Lengkap (2 Lapis)',
        'POD Luar Area / Kurang Bukti',
        'Pelanggaran Terkonfirmasi',
        'Catatan Pelanggaran Diperiksa/Baru',
        'Alarm Palsu Diabaikan',
        'Kesimpulan Evaluasi',
      ];
      const rows = driverEvaluations.map((ev) => [
        ev.driver.full_name,
        ev.driver.phone_number,
        ev.vehicle?.license_plate || '-',
        ev.tripCount,
        ev.deliveredCount,
        ev.failedCount,
        ev.validCompletePod,
        ev.anomalousPod,
        ev.confirmed,
        ev.openOrChecked,
        ev.falseAlarm,
        ev.statusLabel,
      ]);
      downloadCsv(`evaluasi-kepatuhan-sopir-${periodSlug}-${dateSlug}.csv`, headers, rows);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Period / Driver / Verdict Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Rekap Audit Pengiriman Selesai &amp; Evaluasi Pelanggaran
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Rangkuman akhir pengiriman yang sudah sampai beserta pemeriksaan bukti POD dan
              riwayat pelanggaran rute/zona selama perjalanan.
            </p>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              Unduh CSV{' '}
              {activeTab === 'DELIVERY_AUDIT' ? 'Rekap Pengiriman' : 'Evaluasi Sopir'}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-700">
            <Calendar className="w-4 h-4 text-blue-700" />
            <span>Periode:</span>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md font-normal">
              {PERIOD_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setPeriod(opt.key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    period === opt.key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={verdictFilter}
              onChange={(e) => setVerdictFilter(e.target.value as AuditVerdictFilter)}
              aria-label="Filter Hasil Audit"
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
            >
              <option value="ALL">Semua Hasil Audit</option>
              <option value="ATTENTION">Ada Pelanggaran / Perlu Cek</option>
              <option value="CLEAN">Bersih &amp; Sah Saja</option>
            </select>

            <select
              value={vehicleFilter}
              onChange={(e) => setVehicleFilter(e.target.value)}
              aria-label="Filter Mobil Laporan"
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
            >
              <option value="ALL">Semua Mobil</option>
              {state.vehicles.map((v) => (
                <option key={v.vehicle_id} value={v.vehicle_id}>
                  {v.license_plate}
                </option>
              ))}
            </select>

            <select
              value={driverFilter}
              onChange={(e) => setDriverFilter(e.target.value)}
              aria-label="Filter Sopir Laporan"
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
            >
              <option value="ALL">Semua Sopir</option>
              {drivers.map((d) => (
                <option key={d.user_id} value={d.user_id}>
                  {d.full_name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Audit Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Pengiriman Selesai Diaudit</span>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {finishedItems.length}
          </div>
          <span className="text-xs text-slate-500">
            {finishedItems.length - failedCount} sampai ·{' '}
            <span className={failedCount > 0 ? 'text-red-600 font-semibold' : ''}>
              {failedCount} gagal
            </span>
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Pengiriman Bersih &amp; Sah</span>
          <div className="text-2xl font-semibold font-mono tabular-nums text-emerald-700 mt-1">
            {cleanCount}
          </div>
          <span className="text-xs text-emerald-700">
            POD 2-lapis lengkap &amp; 0 pelanggaran
          </span>
        </div>

        <div
          className={`bg-white border rounded-lg p-4 ${
            attentionCount > 0 ? 'border-amber-300 bg-amber-50/30' : 'border-slate-200'
          }`}
        >
          <span className="text-xs text-slate-500">Pengiriman Ada Catatan / Pelanggaran</span>
          <div
            className={`text-2xl font-semibold font-mono tabular-nums mt-1 ${
              attentionCount > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {attentionCount}
          </div>
          <span className="text-xs text-slate-500">
            Sempat melanggar rute/zona atau POD kurang
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Pelanggaran Terkonfirmasi</span>
          <div
            className={`text-2xl font-semibold font-mono tabular-nums mt-1 ${
              totalConfirmedAlerts > 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {totalConfirmedAlerts}
          </div>
          <span className="text-xs text-slate-500">
            Pelanggaran berat yang disahkan Admin
          </span>
        </div>
      </div>

      {/* Mode Switcher: Delivery Audit vs Driver Evaluation */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
          <button
            type="button"
            onClick={() => setActiveTab('DELIVERY_AUDIT')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              activeTab === 'DELIVERY_AUDIT'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5 text-blue-700" />
            <span>Rekap Pengiriman Selesai &amp; Pelanggaran ({auditedDeliveries.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('DRIVER_EVAL')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              activeTab === 'DRIVER_EVAL'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-blue-700" />
            <span>Evaluasi Kepatuhan per Sopir ({driverEvaluations.length})</span>
          </button>
        </div>

        {activeTab === 'DELIVERY_AUDIT' && (
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeOngoing}
              onChange={(e) => setIncludeOngoing(e.target.checked)}
              className="rounded border-slate-300 text-blue-700"
            />
            <span>Sertakan yang masih di jalan</span>
          </label>
        )}
      </div>

      {/* Main Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          {activeTab === 'DELIVERY_AUDIT' ? (
            <table className="w-full text-left text-xs">
              <thead className="bg-blue-800 text-white border-b border-blue-900">
                <tr>
                  <th className="py-3 px-4 font-medium">Waktu Selesai</th>
                  <th className="py-3 px-4 font-medium">Toko Tujuan</th>
                  <th className="py-3 px-4 font-medium">Mobil &amp; Sopir</th>
                  <th className="py-3 px-4 font-medium">Bukti Sampai &amp; Serah Tangan</th>
                  <th className="py-3 px-4 font-medium">Catatan Pelanggaran di Jalan</th>
                  <th className="py-3 px-4 font-medium">Kesimpulan Audit</th>
                  <th className="py-3 px-4 font-medium text-right">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {auditedDeliveries.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      Belum ada pengiriman selesai untuk filter dan periode yang dipilih.
                    </td>
                  </tr>
                ) : (
                  auditedDeliveries.map((item) => (
                    <tr key={item.delivery.delivery_id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-900">
                          {item.delivery.delivered_at
                            ? formatDateTime(item.delivery.delivered_at)
                            : 'Sedang berjalan'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Trip #{item.delivery.trip_id} · Tujuan ke-{item.delivery.stop_order}
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {item.customer?.store_name || '—'}
                        </div>
                        <div className="text-slate-500 text-[11px]">Asal: {item.depotName}</div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">
                          {item.vehicle
                            ? `${VEHICLE_TYPE_LABELS[item.vehicle.vehicle_type]} (${item.vehicle.license_plate})`
                            : '—'}
                        </div>
                        <div className="text-slate-500">{item.driver?.full_name || '—'}</div>
                      </td>

                      <td className="py-3 px-4">
                        {item.delivery.status === 'FAILED' ? (
                          <StatusTag
                            label="Pengiriman Gagal"
                            colorClass={DELIVERY_STATUS_META.FAILED.colorClass}
                          />
                        ) : item.hasPod ? (
                          <div className="flex flex-col items-start gap-1">
                            {item.validGeofence ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <ShieldCheck className="w-3 h-3" /> Sampai · Dalam Geofence
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-300">
                                <AlertTriangle className="w-3 h-3" /> Luar Geofence
                                {item.distanceKm !== null
                                  ? ` (± ${item.distanceKm.toFixed(2)} km)`
                                  : ''}
                              </span>
                            )}
                            {item.hasPhoto ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                <FileImage className="w-3 h-3" /> Bukti Serah Tangan Ada
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200">
                                Belum Ada Foto Serah
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">Belum sampai</span>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        {item.realViolations.length === 0 ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3" /> Bersih (0 Pelanggaran)
                            </span>
                            {item.falseAlarms.length > 0 && (
                              <div className="text-[10px] text-slate-400">
                                {item.falseAlarms.length} alarm palsu telah diabaikan
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-1 max-w-[230px]">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                item.confirmedViolations.length > 0
                                  ? 'bg-red-50 text-red-700 border-red-200'
                                  : 'bg-amber-50 text-amber-800 border-amber-300'
                              }`}
                            >
                              <ShieldAlert className="w-3 h-3" />
                              {item.realViolations.length} Catatan Pelanggaran
                            </span>
                            <div className="text-[11px] text-slate-600 truncate">
                              {item.realViolations
                                .map((a) => ALERT_TYPE_META[a.alert_type].label)
                                .join(', ')}
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${
                            item.verdict === 'CLEAN'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : item.verdict === 'VIOLATION'
                                ? 'bg-red-50 text-red-700 border-red-200'
                                : 'bg-amber-50 text-amber-800 border-amber-300'
                          }`}
                        >
                          {item.verdictLabel}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedAuditId(item.delivery.delivery_id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:border-blue-500 hover:text-blue-700 rounded transition-colors whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Detail Audit</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-blue-800 text-white border-b border-blue-900">
                <tr>
                  <th className="py-3 px-4 font-medium">Nama Sopir</th>
                  <th className="py-3 px-4 font-medium">Mobil Operasional</th>
                  <th className="py-3 px-4 font-medium">Pengiriman Selesai</th>
                  <th className="py-3 px-4 font-medium">Kepatuhan Bukti POD</th>
                  <th className="py-3 px-4 font-medium">Riwayat Pelanggaran di Jalan</th>
                  <th className="py-3 px-4 font-medium">Kesimpulan Evaluasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {driverEvaluations.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Tidak ada data sopir untuk filter yang dipilih.
                    </td>
                  </tr>
                ) : (
                  driverEvaluations.map((ev) => (
                    <tr key={ev.driver.user_id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{ev.driver.full_name}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {ev.driver.phone_number}
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        {ev.vehicle ? (
                          <div>
                            <div className="font-medium text-slate-900">
                              {VEHICLE_TYPE_LABELS[ev.vehicle.vehicle_type]} (
                              {ev.vehicle.license_plate})
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {ev.tripCount} trip tercatat
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">Belum ada trip</span>
                        )}
                      </td>

                      <td className="py-3 px-4 font-mono tabular-nums">
                        <span className="font-semibold text-emerald-700">
                          {ev.deliveredCount} sampai
                        </span>
                        {ev.failedCount > 0 && (
                          <span className="ml-2 text-red-600 font-semibold">
                            · {ev.failedCount} gagal
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        <div className="text-emerald-700 font-medium">
                          {ev.validCompletePod} sah lengkap (geofence + surat)
                        </div>
                        {ev.anomalousPod > 0 && (
                          <div className="text-[11px] text-amber-700">
                            {ev.anomalousPod} di luar area / bukti belum lengkap
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        {ev.confirmed === 0 && ev.openOrChecked === 0 ? (
                          <span className="text-emerald-700 font-medium">
                            0 pelanggaran aktif
                            {ev.falseAlarm > 0 ? ` (${ev.falseAlarm} alarm palsu)` : ''}
                          </span>
                        ) : (
                          <div className="space-y-0.5">
                            {ev.confirmed > 0 && (
                              <div className="text-red-700 font-semibold">
                                {ev.confirmed} pelanggaran terkonfirmasi
                              </div>
                            )}
                            {ev.openOrChecked > 0 && (
                              <div className="text-amber-800">
                                {ev.openOrChecked} catatan perlu evaluasi
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${ev.statusTone}`}
                        >
                          {ev.statusLabel}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Modal Detail Audit Pengiriman (Gabungan Kronologi + Pelanggaran + Peta POD + Foto Surat) */}
      {selectedAudit && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-5xl w-full max-h-[92vh] overflow-y-auto shadow-xl">
            <div className="px-6 py-4 bg-blue-800 text-white border-b border-blue-900 flex items-center justify-between rounded-t-lg sticky top-0 z-10">
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                <h3 className="text-base font-semibold truncate">
                  Detail Audit Pengiriman · {selectedAudit.customer?.store_name || 'Toko'}
                </h3>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                    selectedAudit.verdict === 'CLEAN'
                      ? 'bg-emerald-500/20 text-emerald-100 border-emerald-400/40'
                      : selectedAudit.verdict === 'VIOLATION'
                        ? 'bg-red-500/25 text-red-100 border-red-400/40'
                        : 'bg-amber-500/25 text-amber-100 border-amber-300/40'
                  }`}
                >
                  {selectedAudit.verdictLabel}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAuditId(null)}
                className="text-blue-200 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* 1. Ringkasan Perjalanan */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs">
                <div>
                  <div className="text-slate-500">Gudang Keberangkatan</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {selectedAudit.depotName}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500">
                    Berangkat: {formatDateTime(selectedAudit.trip?.start_time || null)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Mobil &amp; Sopir</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {selectedAudit.vehicle
                      ? `${VEHICLE_TYPE_LABELS[selectedAudit.vehicle.vehicle_type]} (${selectedAudit.vehicle.license_plate})`
                      : '—'}
                  </div>
                  <div className="text-slate-600">{selectedAudit.driver?.full_name || '—'}</div>
                </div>
                <div>
                  <div className="text-slate-500">Toko Tujuan</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    Tujuan ke-{selectedAudit.delivery.stop_order} ·{' '}
                    {selectedAudit.customer?.store_name || '—'}
                  </div>
                  <div className="text-slate-500 truncate">
                    {selectedAudit.customer?.address || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Waktu Selesai</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {selectedAudit.delivery.delivered_at
                      ? formatDateTime(selectedAudit.delivery.delivered_at)
                      : 'Belum selesai'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Trip #{selectedAudit.delivery.trip_id}
                  </div>
                </div>
              </div>

              {/* 2. Rincian Pelanggaran / Alert Selama Perjalanan */}
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-blue-700" />
                  <span>
                    Riwayat Pelanggaran &amp; Peringatan Selama Trip #
                    {selectedAudit.delivery.trip_id} ({selectedAudit.tripAlerts.length})
                  </span>
                </h4>

                {selectedAudit.tripAlerts.length === 0 ? (
                  <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      Perjalanan bersih — tidak ditemukan penyimpangan rute, zona rawan, pelabuhan,
                      maupun berhenti tidak sah pada trip ini.
                    </span>
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
                    {selectedAudit.tripAlerts.map((al) => (
                      <div
                        key={al.alert_id}
                        className="p-3 text-xs flex flex-wrap items-start justify-between gap-3"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900">
                              {ALERT_TYPE_META[al.alert_type].label}
                            </span>
                            <StatusTag
                              label={ALERT_STATUS_META[al.status].label}
                              colorClass={ALERT_STATUS_META[al.status].colorClass}
                            />
                          </div>
                          <div className="text-slate-600">
                            {al.notes || ALERT_TYPE_META[al.alert_type].description}
                          </div>
                        </div>
                        <div className="text-right font-mono text-[11px] text-slate-500 shrink-0">
                          <div>{formatDateTime(al.created_at)}</div>
                          <div>{formatCoord(al.location)}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 3. Bukti Pengiriman Sudah Sampai (Peta + Titik Alert) & Bukti Serah Tangan */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="border border-slate-200 rounded-lg overflow-hidden flex flex-col">
                  <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-blue-700" />
                      Peta Rute, Titik Pelanggaran, &amp; Lokasi Sampai
                    </span>
                    {selectedAudit.hasPod && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          selectedAudit.validGeofence
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {selectedAudit.validGeofence ? 'Dalam Geofence' : 'Luar Geofence'}
                      </span>
                    )}
                  </div>

                  <LeafletMap
                    depots={selectedAuditDepot ? [selectedAuditDepot] : []}
                    customers={selectedAudit.customer ? [selectedAudit.customer] : []}
                    riskZones={state.risk_zones}
                    trips={selectedAudit.trip ? [selectedAudit.trip] : []}
                    deliveries={[selectedAudit.delivery]}
                    alerts={selectedAudit.tripAlerts}
                    showAllAlerts={true}
                    selectedTripId={selectedAudit.trip?.trip_id ?? null}
                    podMarker={
                      selectedAudit.delivery.pod_location
                        ? {
                            location: selectedAudit.delivery.pod_location,
                            valid: selectedAudit.validGeofence,
                            label: selectedAudit.customer?.store_name || undefined,
                          }
                        : null
                    }
                    layers={{
                      serviceAreas: false,
                      riskZones: true,
                      corridors: true,
                      routes: true,
                      trail: false,
                      vehicles: false,
                      alerts: true,
                    }}
                    focusPoint={
                      selectedAudit.delivery.pod_location
                        ? {
                            ...selectedAudit.delivery.pod_location,
                            zoom: 13,
                            key: selectedAudit.delivery.delivery_id,
                          }
                        : selectedAudit.customer
                          ? {
                              ...selectedAudit.customer.location,
                              zoom: 12,
                              key: selectedAudit.delivery.delivery_id,
                            }
                          : null
                    }
                    className="h-[280px] w-full rounded-none border-0"
                  />

                  <div className="px-3.5 py-2 bg-white border-t border-slate-200 text-[11px] font-mono text-slate-600">
                    {selectedAudit.delivery.pod_location
                      ? `Titik sampai: ${formatCoord(selectedAudit.delivery.pod_location)}${selectedAudit.distanceKm !== null ? ` (± ${Math.round(selectedAudit.distanceKm * 1000)} m dari toko)` : ''}`
                      : 'Titik kedatangan belum direkam.'}
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg overflow-hidden flex flex-col">
                  <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
                      <Truck className="w-3.5 h-3.5 text-blue-700" />
                      Bukti Serah Tangan
                    </span>
                    {selectedPhotoUrl && (
                      <button
                        type="button"
                        onClick={() => setZoomedPhotoUrl(selectedPhotoUrl)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                        <span>Perbesar Foto</span>
                      </button>
                    )}
                  </div>

                  <div className="h-[280px] bg-slate-900 flex items-center justify-center p-2 overflow-hidden">
                    {selectedPhotoUrl ? (
                      <img
                        src={selectedPhotoUrl}
                        alt="Bukti Serah Tangan"
                        onClick={() => setZoomedPhotoUrl(selectedPhotoUrl)}
                        className="w-full h-full object-contain cursor-zoom-in rounded"
                      />
                    ) : (
                      <div className="text-center text-slate-400 text-xs px-6">
                        Tidak ada foto bukti serah tangan pada pengiriman ini.
                      </div>
                    )}
                  </div>

                  <div className="px-3.5 py-2 bg-white border-t border-slate-200 text-[11px] text-slate-600 flex items-center justify-between">
                    <span>
                      Penerima: <strong>{selectedAudit.customer?.store_name || '—'}</strong>
                    </span>
                    <span className="font-mono text-slate-500">
                      {selectedAudit.delivery.delivered_at
                        ? formatDateTime(selectedAudit.delivery.delivered_at)
                        : '—'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox Zoom Foto */}
      {zoomedPhotoUrl && (
        <div
          className="fixed inset-0 z-[60] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setZoomedPhotoUrl(null)}
        >
          <div className="max-w-4xl w-full space-y-2.5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between text-white">
              <span className="text-sm font-semibold">Bukti Serah Tangan</span>
              <button
                type="button"
                onClick={() => setZoomedPhotoUrl(null)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-white/15 hover:bg-white/25 text-xs"
              >
                <X className="w-4 h-4" /> Tutup
              </button>
            </div>
            <img
              src={zoomedPhotoUrl}
              alt="Bukti Serah Tangan Penuh"
              className="w-full max-h-[84vh] object-contain rounded-lg bg-slate-950 border border-slate-700"
            />
          </div>
        </div>
      )}
    </div>
  );
}
