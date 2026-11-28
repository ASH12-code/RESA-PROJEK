import { AlertTriangle, ArrowUpRight, CheckCircle2, Map, Route, Truck } from 'lucide-react';
import React from 'react';
import { useResa } from '../context/ResaContext';
import type { AlertStatus, DeliveryStatus, TripStatus } from '../../../shared/types/resa';
import {
  ALERT_STATUS_META,
  ALERT_TYPE_META,
  DELIVERY_STATUS_META,
  TRIP_STATUS_META,
  formatDateTime,
  formatTimeOnly,
} from '../utils/formatters';
import { StatusTag } from './StatusTag';

interface DashboardViewProps {
  onNavigate: (tab: string) => void;
}

export function DashboardView({ onNavigate }: DashboardViewProps) {
  const { state } = useResa();
  if (!state) return null;

  const { trips, vehicles, deliveries, alerts, users, depots } = state;

  const activeTrips = trips.filter((t) => t.status === 'ON_GOING');
  const onTripVehicles = vehicles.filter((v) => v.status === 'ON_TRIP');
  const deliveredCount = deliveries.filter((d) => d.status === 'DELIVERED').length;
  const openAlerts = alerts.filter((a) => a.status === 'NEW' || a.status === 'CHECKED');

  const tripStats: { key: TripStatus; count: number; barColor: string }[] = [
    { key: 'ON_GOING', count: trips.filter((t) => t.status === 'ON_GOING').length, barColor: 'bg-blue-600' },
    { key: 'PLANNED', count: trips.filter((t) => t.status === 'PLANNED').length, barColor: 'bg-amber-500' },
    { key: 'COMPLETED', count: trips.filter((t) => t.status === 'COMPLETED').length, barColor: 'bg-emerald-600' },
    { key: 'CANCELLED', count: trips.filter((t) => t.status === 'CANCELLED').length, barColor: 'bg-slate-400' },
  ];

  const deliveryStats: { key: DeliveryStatus; count: number; barColor: string }[] = [
    { key: 'DELIVERED', count: deliveredCount, barColor: 'bg-emerald-600' },
    { key: 'ON_THE_WAY', count: deliveries.filter((d) => d.status === 'ON_THE_WAY').length, barColor: 'bg-amber-500' },
    { key: 'PENDING', count: deliveries.filter((d) => d.status === 'PENDING').length, barColor: 'bg-slate-400' },
    { key: 'FAILED', count: deliveries.filter((d) => d.status === 'FAILED').length, barColor: 'bg-red-600' },
  ];

  const alertStatusSummary: { key: AlertStatus; count: number }[] = [
    { key: 'NEW', count: alerts.filter((a) => a.status === 'NEW').length },
    { key: 'CHECKED', count: alerts.filter((a) => a.status === 'CHECKED').length },
    { key: 'CONFIRMED', count: alerts.filter((a) => a.status === 'CONFIRMED').length },
    { key: 'FALSE_ALARM', count: alerts.filter((a) => a.status === 'FALSE_ALARM').length },
  ];

  const totalTrips = Math.max(1, trips.length);
  const totalDeliveries = Math.max(1, deliveries.length);

  return (
    <div className="space-y-6">
      {/* KPI Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Trip Aktif</span>
            <Route className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-semibold text-slate-900 tabular-nums">
              {activeTrips.length}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              dari {trips.length} total trip
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Armada Berjalan</span>
            <Truck className="w-4 h-4 text-slate-700" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-semibold text-slate-900 tabular-nums">
              {onTripVehicles.length}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              dari {vehicles.length} unit terdaftar
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Pengiriman Selesai</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-semibold text-slate-900 tabular-nums">
              {deliveredCount}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              dari {deliveries.length} stop tujuan
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Alert Perlu Tindakan</span>
            <AlertTriangle className="w-4 h-4 text-red-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-semibold text-slate-900 tabular-nums">
              {openAlerts.length}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              dari {alerts.length} total kejadian
            </span>
          </div>
        </div>
      </div>

      {/* Charts + Alert Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Distribusi Status Trip</h2>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              Total {trips.length}
            </span>
          </div>
          <div className="space-y-3">
            {tripStats.map((item) => {
              const pct = Math.round((item.count / totalTrips) * 100);
              return (
                <div key={item.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-700 font-medium">
                      {TRIP_STATUS_META[item.key].label}
                    </span>
                    <span className="font-mono tabular-nums text-slate-600">
                      {item.count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${item.barColor}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Progres Pengiriman Stop</h2>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              Total {deliveries.length}
            </span>
          </div>
          <div className="space-y-3">
            {deliveryStats.map((item) => {
              const pct = Math.round((item.count / totalDeliveries) * 100);
              return (
                <div key={item.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-700 font-medium">
                      {DELIVERY_STATUS_META[item.key].label}
                    </span>
                    <span className="font-mono tabular-nums text-slate-600">
                      {item.count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${item.barColor}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-900">Ringkasan Alert</h2>
              <button
                type="button"
                onClick={() => onNavigate('alerts')}
                className="text-xs font-medium text-blue-700 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>Buka Alerts</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {alertStatusSummary.map((s) => (
                <div
                  key={s.key}
                  className="p-2.5 rounded-md border border-slate-200 bg-slate-50/70"
                >
                  <span className="text-xs text-slate-500 block">
                    {ALERT_STATUS_META[s.key].label}
                  </span>
                  <span className="text-lg font-semibold font-mono tabular-nums text-slate-900">
                    {s.count}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('map')}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors"
          >
            <Map className="w-4 h-4" />
            <span>Buka Peta Tracking Armada</span>
          </button>
        </div>
      </div>

      {/* Bottom 2 columns: Active Trips Table & Recent Alerts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 bg-blue-800 text-white border-b border-blue-900 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Daftar Trip Aktif & Terjadwal</h2>
              <p className="text-xs text-blue-100 mt-0.5">
                Pemantauan perjalanan distribusi antar depot dan toko di Pulau Bangka
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('trips')}
              className="text-xs font-medium text-white bg-blue-700 hover:bg-blue-600 px-3 py-1.5 rounded border border-blue-500/60 whitespace-nowrap"
            >
              Kelola Trip
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-blue-50/80 text-blue-950 border-b border-blue-100">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Trip</th>
                  <th className="py-2.5 px-4 font-medium">Armada & Driver</th>
                  <th className="py-2.5 px-4 font-medium">Depot Asal</th>
                  <th className="py-2.5 px-4 font-medium">Progres Stop</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {trips.slice(0, 6).map((trip) => {
                  const vehicle = vehicles.find((v) => v.vehicle_id === trip.vehicle_id);
                  const driver = users.find((u) => u.user_id === trip.driver_id);
                  const depot = depots.find((d) => d.depot_id === trip.depot_id);
                  const tripDeliveries = deliveries.filter((d) => d.trip_id === trip.trip_id);
                  const done = tripDeliveries.filter((d) => d.status === 'DELIVERED').length;

                  return (
                    <tr key={trip.trip_id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono tabular-nums font-medium text-slate-900">
                        #{trip.trip_id}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono font-medium text-slate-900">
                          {vehicle?.license_plate || '—'}
                        </div>
                        <div className="text-slate-500">{driver?.full_name || '—'}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {depot?.depot_name || '—'}
                        <div className="text-slate-400 font-mono mt-0.5">
                          {formatDateTime(trip.start_time || trip.created_at)}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                        {done}/{tripDeliveries.length} stop
                      </td>
                      <td className="py-3 px-4">
                        <StatusTag
                          label={TRIP_STATUS_META[trip.status].label}
                          colorClass={TRIP_STATUS_META[trip.status].colorClass}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 bg-blue-800 text-white border-b border-blue-900 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Log Alert Terbaru</h2>
              <p className="text-xs text-blue-100 mt-0.5">
                Deteksi otomatis penyimpangan rute, zona rawan, dan pelabuhan
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('alerts')}
              className="text-xs font-medium text-white bg-blue-700 hover:bg-blue-600 px-3 py-1.5 rounded border border-blue-500/60 whitespace-nowrap"
            >
              Lihat Semua
            </button>
          </div>
          <div className="divide-y divide-slate-200">
            {alerts.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Belum ada peringatan operasional.
              </div>
            ) : (
              alerts.slice(0, 5).map((al) => {
                const v = vehicles.find((veh) => veh.vehicle_id === al.vehicle_id);
                const meta = ALERT_TYPE_META[al.alert_type];
                return (
                  <div key={al.alert_id} className="px-5 py-3.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {meta.label}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {v?.license_plate || `Unit #${al.vehicle_id}`} ·{' '}
                        <span className="font-mono">{formatTimeOnly(al.created_at)}</span>
                      </div>
                      {al.notes && (
                        <p className="text-xs text-slate-600 mt-1 line-clamp-1">{al.notes}</p>
                      )}
                    </div>
                    <StatusTag
                      label={ALERT_STATUS_META[al.status].label}
                      colorClass={ALERT_STATUS_META[al.status].colorClass}
                    />
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
