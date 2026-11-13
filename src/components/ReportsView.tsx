import { Download } from 'lucide-react';
import React, { useState } from 'react';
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
import { StatusTag } from './StatusTag';

type ReportTab = 'TRIPS' | 'DELIVERIES' | 'ALERTS';

export function ReportsView() {
  const { state } = useResa();
  const [activeTab, setActiveTab] = useState<ReportTab>('TRIPS');

  if (!state) return null;

  const handleExportCsv = () => {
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
      const rows = state.trips.map((t) => {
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
      downloadCsv('laporan-trip-resa.csv', headers, rows);
    } else if (activeTab === 'DELIVERIES') {
      const headers = [
        'Delivery ID',
        'Trip ID',
        'Stop Order',
        'Toko Tujuan',
        'Tracking Token',
        'Status',
        'Koordinat POD',
        'Waktu Terkirim',
      ];
      const rows = state.deliveries.map((d) => {
        const c = state.customers.find((cust) => cust.customer_id === d.customer_id);
        return [
          d.delivery_id,
          d.trip_id,
          d.stop_order,
          c?.store_name || '',
          d.tracking_token,
          DELIVERY_STATUS_META[d.status].label,
          formatCoord(d.pod_location),
          formatDateTime(d.delivered_at),
        ];
      });
      downloadCsv('laporan-pengiriman-resa.csv', headers, rows);
    } else {
      const headers = [
        'Alert ID',
        'Trip ID',
        'Plat Kendaraan',
        'Jenis Alert',
        'Koordinat',
        'Waktu',
        'Status',
        'Catatan',
      ];
      const rows = state.alerts.map((a) => {
        const v = state.vehicles.find((veh) => veh.vehicle_id === a.vehicle_id);
        return [
          a.alert_id,
          a.trip_id ?? '-',
          v?.license_plate || '',
          ALERT_TYPE_META[a.alert_type].label,
          formatCoord(a.location),
          formatDateTime(a.created_at),
          ALERT_STATUS_META[a.status].label,
          a.notes || '',
        ];
      });
      downloadCsv('laporan-alert-resa.csv', headers, rows);
    }
  };

  const completedTrips = state.trips.filter((t) => t.status === 'COMPLETED').length;
  const deliveredCount = state.deliveries.filter((d) => d.status === 'DELIVERED').length;
  const failedCount = state.deliveries.filter((d) => d.status === 'FAILED').length;
  const confirmedAlerts = state.alerts.filter((a) => a.status === 'CONFIRMED').length;

  return (
    <div className="space-y-5">
      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Total Trip Tercatat</span>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {state.trips.length}
          </div>
          <span className="text-xs text-emerald-700 font-mono">{completedTrips} selesai</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Pengiriman Sukses (POD)</span>
          <div className="text-2xl font-semibold font-mono tabular-nums text-emerald-700 mt-1">
            {deliveredCount}
          </div>
          <span className="text-xs text-slate-500 font-mono">
            dari {state.deliveries.length} stop
          </span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Pengiriman Gagal</span>
          <div className="text-2xl font-semibold font-mono tabular-nums text-red-700 mt-1">
            {failedCount}
          </div>
          <span className="text-xs text-slate-500">Butuh penjadwalan ulang</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs text-slate-500">Total Alert Operasional</span>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {state.alerts.length}
          </div>
          <span className="text-xs text-red-700 font-mono">
            {confirmedAlerts} terkonfirmasi
          </span>
        </div>
      </div>

      {/* Tabs + Export CSV */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
          {(
            [
              ['TRIPS', 'Laporan Trip Harian'],
              ['DELIVERIES', 'Laporan Pengiriman & POD'],
              ['ALERTS', 'Laporan Alert Keamanan'],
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
          <span>Ekspor CSV</span>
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
                {state.trips.map((t) => (
                  <tr key={t.trip_id}>
                    <td className="py-3 px-4 font-mono font-semibold">#{t.trip_id}</td>
                    <td className="py-3 px-4 font-mono">
                      {state.vehicles.find((v) => v.vehicle_id === t.vehicle_id)
                        ?.license_plate || '—'}
                    </td>
                    <td className="py-3 px-4">
                      {state.users.find((u) => u.user_id === t.driver_id)?.full_name || '—'}
                    </td>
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
                ))}
              </tbody>
            </table>
          )}

          {activeTab === 'DELIVERIES' && (
            <table className="w-full text-left text-xs">
              <thead className="bg-blue-800 text-white border-b border-blue-900">
                <tr>
                  <th className="py-3 px-4 font-medium">Trip / Stop</th>
                  <th className="py-3 px-4 font-medium">Customer</th>
                  <th className="py-3 px-4 font-medium">Tracking Token</th>
                  <th className="py-3 px-4 font-medium">Koordinat POD</th>
                  <th className="py-3 px-4 font-medium">Waktu POD</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {state.deliveries.map((d) => (
                  <tr key={d.delivery_id}>
                    <td className="py-3 px-4 font-mono">
                      #{d.trip_id} / Stop {d.stop_order}
                    </td>
                    <td className="py-3 px-4 font-medium">
                      {state.customers.find((c) => c.customer_id === d.customer_id)
                        ?.store_name || '—'}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600">
                      {d.tracking_token}
                    </td>
                    <td className="py-3 px-4 font-mono">{formatCoord(d.pod_location)}</td>
                    <td className="py-3 px-4 font-mono">{formatDateTime(d.delivered_at)}</td>
                    <td className="py-3 px-4">
                      <StatusTag
                        label={DELIVERY_STATUS_META[d.status].label}
                        colorClass={DELIVERY_STATUS_META[d.status].colorClass}
                      />
                    </td>
                  </tr>
                ))}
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
                {state.alerts.map((a) => (
                  <tr key={a.alert_id}>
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
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
