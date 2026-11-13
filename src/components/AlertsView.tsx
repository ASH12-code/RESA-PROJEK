import { Check, MapPin, ShieldAlert, X } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useResa } from '../context/ResaContext';
import type { Alert, AlertStatus, AlertType } from '../types/resa';
import {
  ALERT_STATUS_META,
  ALERT_TYPE_META,
  formatCoord,
  formatDateTime,
} from '../utils/formatters';
import { LeafletMap } from './LeafletMap';
import { StatusTag } from './StatusTag';

export function AlertsView() {
  const { state, currentUser, updateAlertStatus, pushToast } = useResa();
  const [statusFilter, setStatusFilter] = useState<'ALL' | AlertStatus>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | AlertType>('ALL');
  const [selectedAlert, setSelectedAlert] = useState<Alert | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [updating, setUpdating] = useState(false);

  if (!state) return null;

  const canHandleAlerts = currentUser?.role === 'ADMIN' || currentUser?.role === 'OWNER';

  const filteredAlerts = useMemo(() => {
    return state.alerts.filter((a) => {
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (typeFilter !== 'ALL' && a.alert_type !== typeFilter) return false;
      return true;
    });
  }, [state.alerts, statusFilter, typeFilter]);

  const activeAlert = selectedAlert
    ? state.alerts.find((a) => a.alert_id === selectedAlert.alert_id) || selectedAlert
    : filteredAlerts[0] || null;

  const selectAlertRow = (al: Alert) => {
    setSelectedAlert(al);
    setNotesDraft(al.notes || '');
  };

  const handleStatusUpdate = async (status: AlertStatus) => {
    if (!activeAlert) return;
    setUpdating(true);
    try {
      await updateAlertStatus(
        activeAlert.alert_id,
        status,
        notesDraft.trim() || activeAlert.notes
      );
    } catch (err) {
      pushToast({ title: 'Gagal', message: (err as Error).message, tone: 'danger' });
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
          {(
            [
              ['ALL', 'Semua'],
              ['NEW', 'Baru'],
              ['CHECKED', 'Diperiksa'],
              ['CONFIRMED', 'Terkonfirmasi'],
              ['FALSE_ALARM', 'Alarm Palsu'],
            ] as ['ALL' | AlertStatus, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                statusFilter === key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'ALL' | AlertType)}
          className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
          aria-label="Filter Jenis Alert"
        >
          <option value="ALL">Semua Jenis Alert</option>
          {(Object.keys(ALERT_TYPE_META) as AlertType[]).map((type) => (
            <option key={type} value={type}>
              {ALERT_TYPE_META[type].label}
            </option>
          ))}
        </select>
      </div>

      {/* Main Split: Alerts List & Location Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-blue-800 text-white border-b border-blue-900">
                <tr>
                  <th className="py-3 px-4 font-medium">Waktu</th>
                  <th className="py-3 px-4 font-medium">Jenis Alert</th>
                  <th className="py-3 px-4 font-medium">Armada / Trip</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredAlerts.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-slate-500">
                      Tidak ada alert untuk filter yang dipilih.
                    </td>
                  </tr>
                ) : (
                  filteredAlerts.map((al) => {
                    const vehicle = state.vehicles.find(
                      (v) => v.vehicle_id === al.vehicle_id
                    );
                    const meta = ALERT_TYPE_META[al.alert_type];
                    const isSelected = activeAlert?.alert_id === al.alert_id;
                    return (
                      <tr
                        key={al.alert_id}
                        onClick={() => selectAlertRow(al)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                          {formatDateTime(al.created_at)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{meta.label}</div>
                          <div className="text-slate-500 line-clamp-1">
                            {al.notes || meta.description}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                          {vehicle?.license_plate || `Unit #${al.vehicle_id}`}
                          <div className="text-slate-400">
                            {al.trip_id ? `Trip #${al.trip_id}` : 'Di luar trip'}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <StatusTag
                            label={ALERT_STATUS_META[al.status].label}
                            colorClass={ALERT_STATUS_META[al.status].colorClass}
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: Inspector */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          {!activeAlert ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Pilih salah satu alert untuk memeriksa lokasi dan menindaklanjuti.
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-xs font-mono text-slate-500">
                    Alert #{activeAlert.alert_id}
                  </span>
                  <h3 className="text-base font-semibold text-slate-900">
                    {ALERT_TYPE_META[activeAlert.alert_type].label}
                  </h3>
                </div>
                <StatusTag
                  label={ALERT_STATUS_META[activeAlert.status].label}
                  colorClass={ALERT_STATUS_META[activeAlert.status].colorClass}
                />
              </div>

              <LeafletMap
                depots={state.depots}
                customers={state.customers}
                serviceAreas={state.service_areas}
                riskZones={state.risk_zones}
                trips={
                  activeAlert.trip_id
                    ? state.trips.filter((t) => t.trip_id === activeAlert.trip_id)
                    : []
                }
                vehicles={state.vehicles.filter(
                  (v) => v.vehicle_id === activeAlert.vehicle_id
                )}
                users={state.users}
                gpsLogs={state.gps_logs}
                alerts={[activeAlert]}
                selectedTripId={activeAlert.trip_id}
                focusPoint={{
                  lat: activeAlert.location.lat,
                  lng: activeAlert.location.lng,
                  zoom: 13,
                  key: activeAlert.alert_id,
                }}
                className="h-[240px] w-full"
              />

              <div className="text-xs text-slate-600 space-y-1.5 bg-slate-50 border border-slate-200 rounded-md p-3">
                <div className="flex justify-between">
                  <span className="text-slate-500">Koordinat Kejadian</span>
                  <span className="font-mono text-slate-900 inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-red-600" />
                    {formatCoord(activeAlert.location)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Waktu Tercatat</span>
                  <span className="font-mono text-slate-900">
                    {formatDateTime(activeAlert.created_at)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Kendaraan</span>
                  <span className="font-mono font-medium text-slate-900">
                    {state.vehicles.find((v) => v.vehicle_id === activeAlert.vehicle_id)
                      ?.license_plate || '—'}
                  </span>
                </div>
              </div>

              {canHandleAlerts && (
                <div className="space-y-3 pt-2 border-t border-slate-200">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Catatan Tindak Lanjut Operator
                    </label>
                    <textarea
                      rows={2}
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      placeholder="Tambahkan hasil verifikasi driver / kondisi lapangan..."
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => handleStatusUpdate('CHECKED')}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Periksa</span>
                    </button>
                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => handleStatusUpdate('FALSE_ALARM')}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-300 hover:bg-slate-200 rounded"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Alarm Palsu</span>
                    </button>
                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => handleStatusUpdate('CONFIRMED')}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>Konfirmasi</span>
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
}
