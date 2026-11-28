import {
  AlertTriangle,
  Check,
  Copy,
  Map as MapIcon,
  MapPin,
  Phone,
  ShieldAlert,
  User as UserIcon,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import type { Alert, AlertStatus, AlertType } from '../../../shared/types/resa';
import { useResa } from '../context/ResaContext';
import {
  ALERT_STATUS_META,
  ALERT_TYPE_META,
  VEHICLE_STATUS_META,
  formatCoord,
  formatDateTime,
} from '../utils/formatters';
import { getShortDriverName } from '../utils/geo';
import { LeafletMap } from './LeafletMap';
import { StatusTag } from './StatusTag';

interface AlertsViewProps {
  onNavigate?: (tab: string) => void;
}

export function AlertsView({ onNavigate }: AlertsViewProps) {
  const { state, currentUser, updateAlertStatus, saveVehicle, pushToast } = useResa();
  const [statusFilter, setStatusFilter] = useState<'ALL' | AlertStatus>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | AlertType>('ALL');
  const [vehicleFilter, setVehicleFilter] = useState<string>('ALL');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | 'HIGH' | 'MEDIUM'>('ALL');
  const [selectedAlertId, setSelectedAlertId] = useState<number | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [updating, setUpdating] = useState(false);
  const [escalating, setEscalating] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);

  const canHandleAlerts = currentUser?.role === 'ADMIN';

  const statusCounts = useMemo(() => {
    const list = state?.alerts || [];
    return {
      ALL: list.length,
      NEW: list.filter((a) => a.status === 'NEW').length,
      CHECKED: list.filter((a) => a.status === 'CHECKED').length,
      CONFIRMED: list.filter((a) => a.status === 'CONFIRMED').length,
      FALSE_ALARM: list.filter((a) => a.status === 'FALSE_ALARM').length,
    };
  }, [state?.alerts]);

  const filteredAlerts = useMemo(() => {
    if (!state) return [];
    return state.alerts.filter((a) => {
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (typeFilter !== 'ALL' && a.alert_type !== typeFilter) return false;
      if (vehicleFilter !== 'ALL' && a.vehicle_id !== Number(vehicleFilter)) return false;
      if (severityFilter !== 'ALL' && ALERT_TYPE_META[a.alert_type].severity !== severityFilter) {
        return false;
      }
      return true;
    });
  }, [state, statusFilter, typeFilter, vehicleFilter, severityFilter]);

  const activeAlert: Alert | null = useMemo(() => {
    if (!state) return null;
    if (selectedAlertId !== null) {
      const exact = state.alerts.find((a) => a.alert_id === selectedAlertId);
      if (exact) return exact;
    }
    return filteredAlerts[0] || null;
  }, [state, selectedAlertId, filteredAlerts]);

  // Keep notes textarea synced whenever activeAlert changes (including initial auto-selection)
  useEffect(() => {
    setNotesDraft(activeAlert?.notes || '');
  }, [activeAlert?.alert_id, activeAlert?.notes]);

  const activeContext = useMemo(() => {
    if (!state || !activeAlert) return null;
    const vehicle = state.vehicles.find((v) => v.vehicle_id === activeAlert.vehicle_id) || null;
    const trip = activeAlert.trip_id
      ? state.trips.find((t) => t.trip_id === activeAlert.trip_id) || null
      : state.trips.find(
          (t) => t.vehicle_id === activeAlert.vehicle_id && t.status === 'ON_GOING'
        ) || null;
    const driver = trip
      ? state.users.find((u) => u.user_id === trip.driver_id) || null
      : null;
    const meta = ALERT_TYPE_META[activeAlert.alert_type];
    return { vehicle, trip, driver, meta };
  }, [state, activeAlert]);

  if (!state) return null;

  const handleStatusUpdate = async (status: AlertStatus) => {
    if (!activeAlert) return;
    setUpdating(true);
    try {
      await updateAlertStatus(
        activeAlert.alert_id,
        status,
        notesDraft.trim() || activeAlert.notes
      );
      pushToast({
        title: `Alert #${activeAlert.alert_id} Diperbarui`,
        message: `Status diubah menjadi ${ALERT_STATUS_META[status].label}.`,
        tone: status === 'CONFIRMED' ? 'warning' : 'success',
      });
    } catch (err) {
      pushToast({ title: 'Gagal', message: (err as Error).message, tone: 'danger' });
    } finally {
      setUpdating(false);
    }
  };

  const handleToggleVehicleEmergency = async () => {
    if (!activeContext?.vehicle) return;
    const v = activeContext.vehicle;
    const nextStatus = v.status === 'MISSING' ? 'AVAILABLE' : 'MISSING';
    setEscalating(true);
    try {
      await saveVehicle({
        vehicle_id: v.vehicle_id,
        license_plate: v.license_plate,
        vehicle_type: v.vehicle_type,
        status: nextStatus,
      });
      pushToast({
        title:
          nextStatus === 'MISSING'
            ? `Armada ${v.license_plate} Ditandai Darurat`
            : `Status Armada ${v.license_plate} Dipulihkan`,
        message:
          nextStatus === 'MISSING'
            ? 'Status kendaraan diubah ke Hilang / Darurat (MISSING).'
            : 'Status kendaraan dikembalikan ke Tersedia (AVAILABLE).',
        tone: nextStatus === 'MISSING' ? 'danger' : 'success',
      });
    } catch (err) {
      pushToast({ title: 'Gagal', message: (err as Error).message, tone: 'danger' });
    } finally {
      setEscalating(false);
    }
  };

  const handleCopyPhone = async (phone: string) => {
    try {
      await navigator.clipboard.writeText(phone);
      setCopiedPhone(true);
      pushToast({
        title: 'Nomor Driver Disalin',
        message: phone,
        tone: 'info',
      });
      window.setTimeout(() => setCopiedPhone(false), 1800);
    } catch {
      pushToast({ title: 'Nomor Driver', message: phone, tone: 'info' });
    }
  };

  return (
    <div className="space-y-4">
      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          className={`bg-white border rounded-lg p-4 ${
            statusCounts.NEW > 0 ? 'border-red-200 bg-red-50/30' : 'border-slate-200'
          }`}
        >
          <div className="text-xs text-slate-500">Alert Baru (Perlu Cek)</div>
          <div
            className={`text-2xl font-semibold font-mono tabular-nums mt-1 ${
              statusCounts.NEW > 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {statusCounts.NEW}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Sedang Diperiksa</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-amber-700 mt-1">
            {statusCounts.CHECKED}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Insiden Terkonfirmasi</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-emerald-700 mt-1">
            {statusCounts.CONFIRMED}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Alarm Palsu</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-600 mt-1">
            {statusCounts.FALSE_ALARM}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
          {(
            [
              ['ALL', `Semua (${statusCounts.ALL})`],
              ['NEW', `Baru (${statusCounts.NEW})`],
              ['CHECKED', `Diperiksa (${statusCounts.CHECKED})`],
              ['CONFIRMED', `Terkonfirmasi (${statusCounts.CONFIRMED})`],
              ['FALSE_ALARM', `Alarm Palsu (${statusCounts.FALSE_ALARM})`],
            ] as ['ALL' | AlertStatus, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                statusFilter === key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value as 'ALL' | 'HIGH' | 'MEDIUM')}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
            aria-label="Filter Tingkat Bahaya"
          >
            <option value="ALL">Semua Keparahan</option>
            <option value="HIGH">Kritis (HIGH)</option>
            <option value="MEDIUM">Sedang (MEDIUM)</option>
          </select>

          <select
            value={vehicleFilter}
            onChange={(e) => setVehicleFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
            aria-label="Filter Armada"
          >
            <option value="ALL">Semua Armada</option>
            {state.vehicles.map((v) => (
              <option key={v.vehicle_id} value={v.vehicle_id}>
                {v.license_plate}
              </option>
            ))}
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'ALL' | AlertType)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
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
      </div>

      {/* Main Split: Scrollable Alerts List & Sticky Location Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="max-h-[640px] overflow-y-auto overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-blue-800 text-white border-b border-blue-900 sticky top-0 z-10">
                <tr>
                  <th className="py-3 px-4 font-medium">Waktu</th>
                  <th className="py-3 px-4 font-medium">Jenis Alert</th>
                  <th className="py-3 px-4 font-medium">Armada / Driver</th>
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
                    const trip = al.trip_id
                      ? state.trips.find((t) => t.trip_id === al.trip_id)
                      : null;
                    const driver = trip
                      ? state.users.find((u) => u.user_id === trip.driver_id)
                      : null;
                    const shortDriver = getShortDriverName(driver?.full_name);
                    const meta = ALERT_TYPE_META[al.alert_type];
                    const isSelected = activeAlert?.alert_id === al.alert_id;
                    const isHigh = meta.severity === 'HIGH';

                    return (
                      <tr
                        key={al.alert_id}
                        onClick={() => setSelectedAlertId(al.alert_id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-blue-50/80'
                            : al.status === 'NEW'
                              ? 'bg-red-50/25 hover:bg-red-50/45'
                              : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                          {formatDateTime(al.created_at)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-slate-900">{meta.label}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                isHigh
                                  ? 'bg-red-100 text-red-700 border border-red-200'
                                  : 'bg-amber-100 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {isHigh ? 'Kritis' : 'Sedang'}
                            </span>
                          </div>
                          <div className="text-slate-500 line-clamp-1 mt-0.5">
                            {al.notes || meta.description}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-medium text-slate-800">
                              {vehicle?.license_plate || `Unit #${al.vehicle_id}`}
                            </span>
                            {shortDriver && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                {shortDriver}
                              </span>
                            )}
                          </div>
                          <div className="text-slate-400 font-mono">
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

        {/* Right: Sticky Inspector */}
        <div className="xl:col-span-5 xl:sticky xl:top-20 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          {!activeAlert || !activeContext ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Pilih salah satu alert untuk memeriksa lokasi dan menindaklanjuti.
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-slate-500">
                      Alert #{activeAlert.alert_id}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                        activeContext.meta.severity === 'HIGH'
                          ? 'bg-red-100 text-red-700 border border-red-200'
                          : 'bg-amber-100 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {activeContext.meta.severity === 'HIGH' ? 'Keparahan Kritis' : 'Keparahan Sedang'}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 mt-0.5">
                    {activeContext.meta.label}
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
                trips={activeContext.trip ? [activeContext.trip] : []}
                deliveries={state.deliveries}
                vehicles={activeContext.vehicle ? [activeContext.vehicle] : []}
                users={state.users}
                gpsLogs={state.gps_logs}
                alerts={[activeAlert]}
                showAllAlerts
                selectedTripId={activeContext.trip?.trip_id ?? null}
                selectedVehicleId={activeAlert.vehicle_id}
                focusPoint={{
                  lat: activeAlert.location.lat,
                  lng: activeAlert.location.lng,
                  zoom: 13,
                  key: activeAlert.alert_id,
                }}
                className="h-[240px] w-full"
              />

              {/* Incident + Driver Contact Details */}
              <div className="text-xs text-slate-600 space-y-2 bg-slate-50 border border-slate-200 rounded-md p-3">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Koordinat Kejadian</span>
                  <span className="font-mono text-slate-900 inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-red-600" />
                    {formatCoord(activeAlert.location)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Waktu Tercatat</span>
                  <span className="font-mono text-slate-900">
                    {formatDateTime(activeAlert.created_at)}
                  </span>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-500">Kendaraan</span>
                  <div className="inline-flex items-center gap-1.5">
                    <span className="font-mono font-medium text-slate-900">
                      {activeContext.vehicle?.license_plate || '—'}
                    </span>
                    {activeContext.vehicle && (
                      <StatusTag
                        label={VEHICLE_STATUS_META[activeContext.vehicle.status].label}
                        colorClass={VEHICLE_STATUS_META[activeContext.vehicle.status].colorClass}
                      />
                    )}
                  </div>
                </div>

                {/* Driver Name + Phone for Immediate Verification Call */}
                <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 text-slate-700 min-w-0">
                    <UserIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="font-semibold text-slate-900 truncate">
                      {activeContext.driver?.full_name || 'Driver tidak tercatat'}
                    </span>
                  </div>
                  {activeContext.driver?.phone_number && (
                    <div className="inline-flex items-center gap-1.5 shrink-0">
                      <a
                        href={`tel:${activeContext.driver.phone_number}`}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 font-mono font-semibold"
                      >
                        <Phone className="w-3 h-3" />
                        <span>{activeContext.driver.phone_number}</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => handleCopyPhone(activeContext.driver!.phone_number)}
                        title="Salin nomor driver"
                        className="p-1 rounded border border-slate-200 bg-white text-slate-500 hover:text-slate-900"
                      >
                        {copiedPhone ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  )}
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
                      placeholder="Tambahkan hasil konfirmasi dengan driver / kondisi lapangan..."
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => handleStatusUpdate('CHECKED')}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Periksa</span>
                    </button>
                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => handleStatusUpdate('FALSE_ALARM')}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-300 hover:bg-slate-200 rounded disabled:opacity-50"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Alarm Palsu</span>
                    </button>
                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => handleStatusUpdate('CONFIRMED')}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded disabled:opacity-50"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>Konfirmasi</span>
                    </button>
                  </div>

                  {/* Escalation & Live Map Shortcut */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    {activeContext.vehicle && (
                      <button
                        type="button"
                        disabled={escalating}
                        onClick={handleToggleVehicleEmergency}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium border transition-colors disabled:opacity-50 ${
                          activeContext.vehicle.status === 'MISSING'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-white text-red-700 border-red-200 hover:bg-red-50'
                        }`}
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>
                          {activeContext.vehicle.status === 'MISSING'
                            ? 'Pulihkan Status Armada'
                            : 'Tandai Armada Darurat (MISSING)'}
                        </span>
                      </button>
                    )}

                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate('map')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 ml-auto"
                      >
                        <MapIcon className="w-3.5 h-3.5" />
                        <span>Buka Peta Live</span>
                      </button>
                    )}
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
