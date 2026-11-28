import { AlertTriangle, Calendar, Download, FileImage, ShieldCheck } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useResa } from '../context/ResaContext';
import {
  ALERT_STATUS_META,
  ALERT_TYPE_META,
  DELIVERY_STATUS_META,
  TRIP_STATUS_META,
  downloadCsv,
  formatCoord,
  formatDateTime,
} from '../utils/formatters';
import { getShortDriverName, haversineKm, pointInPolygon } from '../utils/geo';
import { StatusTag } from './StatusTag';

type ReportTab = 'TRIPS' | 'DELIVERIES' | 'ALERTS';
type AuditPeriod = '1D' | '7D' | '30D' | '1Y' | 'ALL';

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

export function ReportsView() {
  const { state } = useResa();
  const [activeTab, setActiveTab] = useState<ReportTab>('TRIPS');
  const [period, setPeriod] = useState<AuditPeriod>('ALL');
  const [vehicleFilter, setVehicleFilter] = useState<string>('ALL');
  const [driverFilter, setDriverFilter] = useState<string>('ALL');

  const drivers = useMemo(
    () => state?.users.filter((u) => u.role === 'DRIVER') || [],
    [state]
  );

  const filteredData = useMemo(() => {
    if (!state) {
      return { trips: [], deliveries: [], alerts: [] };
    }
    const now = new Date();

    const trips = state.trips.filter((t) => {
      if (vehicleFilter !== 'ALL' && t.vehicle_id !== Number(vehicleFilter)) return false;
      if (driverFilter !== 'ALL' && t.driver_id !== Number(driverFilter)) return false;
      return matchesPeriod(t.start_time || t.end_time || t.created_at, period, now);
    });

    const deliveries = state.deliveries
      .map((d) => {
        const trip = state.trips.find((t) => t.trip_id === d.trip_id) || null;
        const customer = state.customers.find((c) => c.customer_id === d.customer_id) || null;
        const vehicle = trip
          ? state.vehicles.find((v) => v.vehicle_id === trip.vehicle_id) || null
          : null;
        const driver = trip
          ? state.users.find((u) => u.user_id === trip.driver_id) || null
          : null;
        const hasPod = Boolean(d.pod_location);
        const validGeofence =
          hasPod && customer && customer.geofence.length >= 3 && d.pod_location
            ? pointInPolygon(d.pod_location, customer.geofence)
            : false;
        const distanceKm =
          hasPod && customer && d.pod_location
            ? haversineKm(d.pod_location, customer.location)
            : null;
        return {
          delivery: d,
          trip,
          customer,
          vehicle,
          driver,
          hasPod,
          validGeofence,
          distanceKm,
        };
      })
      .filter(({ delivery, trip }) => {
        if (vehicleFilter !== 'ALL' && trip?.vehicle_id !== Number(vehicleFilter)) return false;
        if (driverFilter !== 'ALL' && trip?.driver_id !== Number(driverFilter)) return false;
        return matchesPeriod(
          delivery.delivered_at || trip?.start_time || trip?.created_at,
          period,
          now
        );
      });

    const alerts = state.alerts.filter((a) => {
      if (vehicleFilter !== 'ALL' && a.vehicle_id !== Number(vehicleFilter)) return false;
      if (driverFilter !== 'ALL') {
        const trip = a.trip_id ? state.trips.find((t) => t.trip_id === a.trip_id) : null;
        if (trip?.driver_id !== Number(driverFilter)) return false;
      }
      return matchesPeriod(a.created_at, period, now);
    });

    return { trips, deliveries, alerts };
  }, [state, period, vehicleFilter, driverFilter]);

  if (!state) return null;

  const activePeriodMeta =
    PERIOD_OPTIONS.find((p) => p.key === period) || PERIOD_OPTIONS[PERIOD_OPTIONS.length - 1];

  const handleExportCsv = () => {
    const dateSlug = new Date().toISOString().slice(0, 10);
    const periodSlug = activePeriodMeta.slug;

    if (activeTab === 'TRIPS') {
      const headers = [
        'Trip ID',
        'Plat Kendaraan',
        'Driver',
        'Depot Asal',
        'Waktu Mulai',
        'Waktu Selesai',
        'Status',
      ];
      const rows = filteredData.trips.map((t) => {
        const v = state.vehicles.find((veh) => veh.vehicle_id === t.vehicle_id);
        const d = state.users.find((u) => u.user_id === t.driver_id);
        const dep = state.depots.find((dp) => dp.depot_id === t.depot_id);
        return [
          t.trip_id,
          v?.license_plate || '',
          d?.full_name || '',
          dep?.depot_name || '',
          formatDateTime(t.start_time),
          formatDateTime(t.end_time),
          TRIP_STATUS_META[t.status].label,
        ];
      });
      downloadCsv(`laporan-trip-${periodSlug}-${dateSlug}.csv`, headers, rows);
    } else if (activeTab === 'DELIVERIES') {
      const headers = [
        'Delivery ID',
        'Trip ID',
        'Stop Order',
        'Toko Tujuan',
        'Armada',
        'Driver',
        'Tracking Token',
        'Status',
        'Bukti Pengiriman Sudah Sampai',
        'Bukti Serah Tangan',
        'Koordinat POD',
        'Waktu Terkirim',
      ];
      const rows = filteredData.deliveries.map(
        ({ delivery, customer, vehicle, driver, hasPod, validGeofence, distanceKm }) => [
          delivery.delivery_id,
          delivery.trip_id,
          delivery.stop_order,
          customer?.store_name || '',
          vehicle?.license_plate || '',
          driver?.full_name || '',
          delivery.tracking_token,
          DELIVERY_STATUS_META[delivery.status].label,
          !hasPod
            ? 'Belum POD'
            : validGeofence
              ? 'Sah (Dalam Geofence)'
              : `Luar Geofence (±${distanceKm !== null ? distanceKm.toFixed(2) : '-'} km)`,
          delivery.pod_photo_url ? 'Ada Foto' : 'Belum Ada',
          formatCoord(delivery.pod_location),
          formatDateTime(delivery.delivered_at),
        ]
      );
      downloadCsv(`laporan-pengiriman-${periodSlug}-${dateSlug}.csv`, headers, rows);
    } else {
      const headers = [
        'Alert ID',
        'Trip ID',
        'Plat Kendaraan',
        'Driver',
        'Jenis Alert',
        'Keparahan',
        'Koordinat',
        'Waktu',
        'Status',
        'Catatan',
      ];
      const rows = filteredData.alerts.map((a) => {
        const v = state.vehicles.find((veh) => veh.vehicle_id === a.vehicle_id);
        const t = a.trip_id ? state.trips.find((tr) => tr.trip_id === a.trip_id) : null;
        const drv = t ? state.users.find((u) => u.user_id === t.driver_id) : null;
        return [
          a.alert_id,
          a.trip_id ?? '-',
          v?.license_plate || '',
          drv?.full_name || '',
          ALERT_TYPE_META[a.alert_type].label,
          ALERT_TYPE_META[a.alert_type].severity,
          formatCoord(a.location),
          formatDateTime(a.created_at),
          ALERT_STATUS_META[a.status].label,
          a.notes || '',
        ];
      });
      downloadCsv(`laporan-alert-${periodSlug}-${dateSlug}.csv`, headers, rows);
    }
  };

  const completedTrips = filteredData.trips.filter((t) => t.status === 'COMPLETED').length;
  const deliveredCount = filteredData.deliveries.filter(
    (d) => d.delivery.status === 'DELIVERED'
  ).length;
  const validPodCount = filteredData.deliveries.filter(
    (d) => d.delivery.status === 'DELIVERED' && d.hasPod && d.validGeofence
  ).length;
  const outsidePodCount = filteredData.deliveries.filter(
    (d) => d.delivery.status === 'DELIVERED' && d.hasPod && !d.validGeofence
  ).length;
  const failedCount = filteredData.deliveries.filter(
    (d) => d.delivery.status === 'FAILED'
  ).length;
  const confirmedAlerts = filteredData.alerts.filter((a) => a.status === 'CONFIRMED').length;

  return (
    <div className="space-y-5">
      {/* Audit Period & Entity Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <Calendar className="w-4 h-4 text-blue-700" />
            <span>Periode Audit:</span>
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
              value={vehicleFilter}
              onChange={(e) => setVehicleFilter(e.target.value)}
              aria-label="Filter Armada Laporan"
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
            >
              <option value="ALL">Semua Armada</option>
              {state.vehicles.map((v) => (
                <option key={v.vehicle_id} value={v.vehicle_id}>
                  {v.license_plate}
                </option>
              ))}
            </select>

            <select
              value={driverFilter}
              onChange={(e) => setDriverFilter(e.target.value)}
              aria-label="Filter Driver Laporan"
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
            >
              <option value="ALL">Semua Driver</option>
              {drivers.map((d) => (
                <option key={d.user_id} value={d.user_id}>
                  {d.full_name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">
            Total Trip ({activePeriodMeta.label})
          </span>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {filteredData.trips.length}
          </div>
          <span className="text-xs text-emerald-700 font-mono">{completedTrips} selesai</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Pengiriman Terkirim (POD)</span>
          <div className="text-2xl font-semibold font-mono tabular-nums text-emerald-700 mt-1">
            {deliveredCount}
            <span className="text-xs font-normal text-slate-500 ml-1.5">
              / {filteredData.deliveries.length} stop
            </span>
          </div>
          <span className="text-xs font-mono text-slate-600">
            {validPodCount} sah ·{' '}
            <span className={outsidePodCount > 0 ? 'text-amber-700 font-semibold' : ''}>
              {outsidePodCount} luar geofence
            </span>
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Pengiriman Gagal</span>
          <div className="text-2xl font-semibold font-mono tabular-nums text-red-700 mt-1">
            {failedCount}
          </div>
          <span className="text-xs text-slate-500">
            {failedCount > 0 ? 'Perlu penjadwalan ulang / audit' : 'Tidak ada pengiriman gagal'}
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Alert Keamanan</span>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {filteredData.alerts.length}
          </div>
          <span className="text-xs text-red-700 font-mono">
            {confirmedAlerts} terkonfirmasi
          </span>
        </div>
      </div>

      {/* Report Tabs + Export CSV */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
          {(
            [
              ['TRIPS', `Laporan Trip (${filteredData.trips.length})`],
              ['DELIVERIES', `Laporan Pengiriman & POD (${filteredData.deliveries.length})`],
              ['ALERTS', `Laporan Alert Keamanan (${filteredData.alerts.length})`],
            ] as [ReportTab, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                activeTab === key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Ekspor CSV ({activePeriodMeta.label})</span>
        </button>
      </div>

      {/* Report Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          {activeTab === 'TRIPS' && (
            <table className="w-full text-left text-xs">
              <thead className="bg-blue-800 text-white border-b border-blue-900">
                <tr>
                  <th className="py-3 px-4 font-medium">Trip</th>
                  <th className="py-3 px-4 font-medium">Armada</th>
                  <th className="py-3 px-4 font-medium">Driver</th>
                  <th className="py-3 px-4 font-medium">Depot</th>
                  <th className="py-3 px-4 font-medium">Mulai</th>
                  <th className="py-3 px-4 font-medium">Selesai</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredData.trips.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      Tidak ada data trip untuk periode dan filter yang dipilih.
                    </td>
                  </tr>
                ) : (
                  filteredData.trips.map((t) => {
                    const drv = state.users.find((u) => u.user_id === t.driver_id);
                    const shortDrv = getShortDriverName(drv?.full_name);
                    return (
                      <tr key={t.trip_id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-4 font-mono font-semibold">#{t.trip_id}</td>
                        <td className="py-3 px-4 font-mono">
                          {state.vehicles.find((v) => v.vehicle_id === t.vehicle_id)
                            ?.license_plate || '—'}
                          {shortDrv && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-sans text-[10px] font-semibold">
                              {shortDrv}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">{drv?.full_name || '—'}</td>
                        <td className="py-3 px-4">
                          {state.depots.find((d) => d.depot_id === t.depot_id)?.depot_name || '—'}
                        </td>
                        <td className="py-3 px-4 font-mono">{formatDateTime(t.start_time)}</td>
                        <td className="py-3 px-4 font-mono">{formatDateTime(t.end_time)}</td>
                        <td className="py-3 px-4">
                          <StatusTag
                            label={TRIP_STATUS_META[t.status].label}
                            colorClass={TRIP_STATUS_META[t.status].colorClass}
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          {activeTab === 'DELIVERIES' && (
            <table className="w-full text-left text-xs">
              <thead className="bg-blue-800 text-white border-b border-blue-900">
                <tr>
                  <th className="py-3 px-4 font-medium">Trip / Stop</th>
                  <th className="py-3 px-4 font-medium">Toko Tujuan</th>
                  <th className="py-3 px-4 font-medium">Armada &amp; Driver</th>
                  <th className="py-3 px-4 font-medium">Validasi POD</th>
                  <th className="py-3 px-4 font-medium">Waktu POD</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredData.deliveries.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Tidak ada data pengiriman untuk periode dan filter yang dipilih.
                    </td>
                  </tr>
                ) : (
                  filteredData.deliveries.map(
                    ({ delivery, customer, vehicle, driver, hasPod, validGeofence, distanceKm }) => (
                      <tr key={delivery.delivery_id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-4 font-mono">
                          #{delivery.trip_id} / Stop {delivery.stop_order}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">
                            {customer?.store_name || '—'}
                          </div>
                          <div className="font-mono text-[11px] text-slate-400">
                            {delivery.tracking_token}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-mono text-slate-900">
                            {vehicle?.license_plate || '—'}
                          </div>
                          <div className="text-slate-500">{driver?.full_name || '—'}</div>
                        </td>
                        <td className="py-3 px-4">
                          {hasPod ? (
                            <div className="flex flex-col items-start gap-1">
                              {validGeofence ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  <ShieldCheck className="w-3 h-3" /> Sampai · Dalam Geofence
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-300">
                                  <AlertTriangle className="w-3 h-3" /> Luar Geofence
                                  {distanceKm !== null ? ` (± ${distanceKm.toFixed(2)} km)` : ''}
                                </span>
                              )}
                              {delivery.pod_photo_url ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                  <FileImage className="w-3 h-3" /> Bukti Serah Tangan
                                </span>
                              ) : (
                                <span className="text-[10px] text-red-600 font-medium">
                                  Belum Foto Serah
                                </span>
                              )}
                              <div className="font-mono text-[11px] text-slate-500">
                                {formatCoord(delivery.pod_location)}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">Belum POD</span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono">
                          {formatDateTime(delivery.delivered_at)}
                        </td>
                        <td className="py-3 px-4">
                          <StatusTag
                            label={DELIVERY_STATUS_META[delivery.status].label}
                            colorClass={DELIVERY_STATUS_META[delivery.status].colorClass}
                          />
                        </td>
                      </tr>
                    )
                  )
                )}
              </tbody>
            </table>
          )}

          {activeTab === 'ALERTS' && (
            <table className="w-full text-left text-xs">
              <thead className="bg-blue-800 text-white border-b border-blue-900">
                <tr>
                  <th className="py-3 px-4 font-medium">ID</th>
                  <th className="py-3 px-4 font-medium">Jenis Alert</th>
                  <th className="py-3 px-4 font-medium">Armada</th>
                  <th className="py-3 px-4 font-medium">Koordinat</th>
                  <th className="py-3 px-4 font-medium">Waktu</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredData.alerts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      Tidak ada data alert untuk periode dan filter yang dipilih.
                    </td>
                  </tr>
                ) : (
                  filteredData.alerts.map((a) => (
                    <tr key={a.alert_id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono">#{a.alert_id}</td>
                      <td className="py-3 px-4 font-medium">
                        {ALERT_TYPE_META[a.alert_type].label}
                      </td>
                      <td className="py-3 px-4 font-mono">
                        {state.vehicles.find((v) => v.vehicle_id === a.vehicle_id)
                          ?.license_plate || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono">{formatCoord(a.location)}</td>
                      <td className="py-3 px-4 font-mono">{formatDateTime(a.created_at)}</td>
                      <td className="py-3 px-4">
                        <StatusTag
                          label={ALERT_STATUS_META[a.status].label}
                          colorClass={ALERT_STATUS_META[a.status].colorClass}
                        />
                      </td>
                      <td className="py-3 px-4 text-slate-600">{a.notes || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
