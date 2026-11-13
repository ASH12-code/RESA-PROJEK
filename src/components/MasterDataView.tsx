import { Pencil, Plus, Trash2, X } from 'lucide-react';
import React, { useState } from 'react';
import { useResa } from '../context/ResaContext';
import type {
  LatLng,
  RiskLevel,
  RiskZoneType,
  UserRole,
  VehicleStatus,
  VehicleType,
} from '../types/resa';
import {
  RISK_LEVEL_META,
  RISK_ZONE_TYPE_LABELS,
  ROLE_LABELS,
  VEHICLE_STATUS_META,
  VEHICLE_TYPE_LABELS,
  formatCoord,
} from '../utils/formatters';
import { LeafletMap } from './LeafletMap';
import { StatusTag } from './StatusTag';

type MasterTab = 'USERS' | 'VEHICLES' | 'DEPOTS' | 'CUSTOMERS' | 'RISK_ZONES' | 'SERVICE_AREAS';

function buildRectAround(center: LatLng, deltaLat = 0.015, deltaLng = 0.018): LatLng[] {
  return [
    { lat: Number((center.lat + deltaLat).toFixed(6)), lng: Number((center.lng - deltaLng).toFixed(6)) },
    { lat: Number((center.lat + deltaLat).toFixed(6)), lng: Number((center.lng + deltaLng).toFixed(6)) },
    { lat: Number((center.lat - deltaLat).toFixed(6)), lng: Number((center.lng + deltaLng).toFixed(6)) },
    { lat: Number((center.lat - deltaLat).toFixed(6)), lng: Number((center.lng - deltaLng).toFixed(6)) },
  ];
}

export function MasterDataView() {
  const {
    state,
    currentUser,
    saveUser,
    deleteUser,
    saveVehicle,
    deleteVehicle,
    saveDepot,
    deleteDepot,
    saveCustomer,
    deleteCustomer,
    saveRiskZone,
    deleteRiskZone,
    saveServiceArea,
    deleteServiceArea,
    pushToast,
  } = useResa();

  const [tab, setTab] = useState<MasterTab>('USERS');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Shared form fields
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<UserRole>('DRIVER');

  const [plate, setPlate] = useState('');
  const [vType, setVType] = useState<VehicleType>('BOX_TRUCK');
  const [vStatus, setVStatus] = useState<VehicleStatus>('AVAILABLE');

  const [nameField, setNameField] = useState('');
  const [addressField, setAddressField] = useState('');
  const [coord, setCoord] = useState<LatLng>({ lat: -2.1316, lng: 106.1169 });
  const [geofenceRadius, setGeofenceRadius] = useState<number>(300);

  const [rzType, setRzType] = useState<RiskZoneType>('PORT');
  const [rzLevel, setRzLevel] = useState<RiskLevel>('HIGH');
  const [zoneSizeDeg, setZoneSizeDeg] = useState<number>(0.015);

  if (!state) return null;

  const isAdmin = currentUser?.role === 'ADMIN';

  const openCreate = () => {
    setEditingId(null);
    setFormError('');
    setFullName('');
    setPhone('');
    setRole('DRIVER');
    setPlate('BN ');
    setVType('BOX_TRUCK');
    setVStatus('AVAILABLE');
    setNameField('');
    setAddressField('');
    setCoord({ lat: -2.05, lng: 106.05 });
    setGeofenceRadius(300);
    setRzType('PORT');
    setRzLevel('HIGH');
    setZoneSizeDeg(0.015);
    setModalOpen(true);
  };

  const openEdit = (id: number) => {
    setEditingId(id);
    setFormError('');
    if (tab === 'USERS') {
      const u = state.users.find((x) => x.user_id === id);
      if (u) {
        setFullName(u.full_name);
        setPhone(u.phone_number);
        setRole(u.role);
      }
    } else if (tab === 'VEHICLES') {
      const v = state.vehicles.find((x) => x.vehicle_id === id);
      if (v) {
        setPlate(v.license_plate);
        setVType(v.vehicle_type);
        setVStatus(v.status);
      }
    } else if (tab === 'DEPOTS') {
      const d = state.depots.find((x) => x.depot_id === id);
      if (d) {
        setNameField(d.depot_name);
        setAddressField(d.address);
        setCoord(d.location);
      }
    } else if (tab === 'CUSTOMERS') {
      const c = state.customers.find((x) => x.customer_id === id);
      if (c) {
        setNameField(c.store_name);
        setAddressField(c.address);
        setCoord(c.location);
        setGeofenceRadius(300);
      }
    } else if (tab === 'RISK_ZONES') {
      const rz = state.risk_zones.find((x) => x.risk_zone_id === id);
      if (rz) {
        setNameField(rz.zone_name);
        setRzType(rz.zone_type);
        setRzLevel(rz.risk_level);
        if (rz.boundary[0]) {
          const avgLat =
            rz.boundary.reduce((s, p) => s + p.lat, 0) / rz.boundary.length;
          const avgLng =
            rz.boundary.reduce((s, p) => s + p.lng, 0) / rz.boundary.length;
          setCoord({ lat: Number(avgLat.toFixed(6)), lng: Number(avgLng.toFixed(6)) });
        }
      }
    } else if (tab === 'SERVICE_AREAS') {
      const sa = state.service_areas.find((x) => x.area_id === id);
      if (sa) {
        setNameField(sa.area_name);
        setCoord({ lat: -2.02, lng: 105.75 });
      }
    }
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      if (tab === 'USERS') {
        await saveUser({
          ...(editingId ? { user_id: editingId } : {}),
          full_name: fullName,
          phone_number: phone,
          role,
        });
      } else if (tab === 'VEHICLES') {
        await saveVehicle({
          ...(editingId ? { vehicle_id: editingId } : {}),
          license_plate: plate,
          vehicle_type: vType,
          status: vStatus,
        });
      } else if (tab === 'DEPOTS') {
        await saveDepot({
          ...(editingId ? { depot_id: editingId } : {}),
          depot_name: nameField,
          address: addressField,
          location: coord,
        });
      } else if (tab === 'CUSTOMERS') {
        await saveCustomer({
          ...(editingId ? { customer_id: editingId } : {}),
          store_name: nameField,
          address: addressField,
          location: coord,
          geofence_radius_m: geofenceRadius,
        });
      } else if (tab === 'RISK_ZONES') {
        await saveRiskZone({
          ...(editingId ? { risk_zone_id: editingId } : {}),
          zone_name: nameField,
          zone_type: rzType,
          risk_level: rzLevel,
          boundary: buildRectAround(coord, zoneSizeDeg, zoneSizeDeg * 1.2),
        });
      } else if (tab === 'SERVICE_AREAS') {
        await saveServiceArea({
          ...(editingId ? { area_id: editingId } : {}),
          area_name: nameField,
          boundary: [buildRectAround(coord, zoneSizeDeg * 8, zoneSizeDeg * 10)],
        });
      }
      setModalOpen(false);
      pushToast({
        title: 'Data Master Tersimpan',
        message: 'Perubahan data induk berhasil diperbarui.',
        tone: 'success',
      });
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      if (tab === 'USERS') await deleteUser(id);
      else if (tab === 'VEHICLES') await deleteVehicle(id);
      else if (tab === 'DEPOTS') await deleteDepot(id);
      else if (tab === 'CUSTOMERS') await deleteCustomer(id);
      else if (tab === 'RISK_ZONES') await deleteRiskZone(id);
      else if (tab === 'SERVICE_AREAS') await deleteServiceArea(id);
      pushToast({
        title: 'Data Dihapus',
        message: 'Entitas berhasil dihapus dari database.',
        tone: 'info',
      });
    } catch (err) {
      pushToast({
        title: 'Tidak Dapat Menghapus',
        message: (err as Error).message,
        tone: 'danger',
      });
    }
  };

  const needsMapPicker =
    tab === 'DEPOTS' ||
    tab === 'CUSTOMERS' ||
    tab === 'RISK_ZONES' ||
    tab === 'SERVICE_AREAS';

  return (
    <div className="space-y-4">
      {/* Navigation Tabs + Add Button */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
          {(
            [
              ['USERS', `Pengguna (${state.users.length})`],
              ['VEHICLES', `Kendaraan (${state.vehicles.length})`],
              ['DEPOTS', `Depot (${state.depots.length})`],
              ['CUSTOMERS', `Customer (${state.customers.length})`],
              ['RISK_ZONES', `Zona Risiko (${state.risk_zones.length})`],
              ['SERVICE_AREAS', `Area Layanan (${state.service_areas.length})`],
            ] as [MasterTab, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                tab === key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Data</span>
          </button>
        )}
      </div>

      {/* Tables */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          {tab === 'USERS' && (
            <table className="w-full text-left text-xs">
              <thead className="bg-blue-800 text-white border-b border-blue-900">
                <tr>
                  <th className="py-3 px-4 font-medium">ID</th>
                  <th className="py-3 px-4 font-medium">Nama Lengkap</th>
                  <th className="py-3 px-4 font-medium">Nomor Telepon</th>
                  <th className="py-3 px-4 font-medium">Peran</th>
                  {isAdmin && <th className="py-3 px-4 font-medium text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {state.users.map((u) => (
                  <tr key={u.user_id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-mono">#{u.user_id}</td>
                    <td className="py-3 px-4 font-medium text-slate-900">{u.full_name}</td>
                    <td className="py-3 px-4 font-mono text-slate-600">{u.phone_number}</td>
                    <td className="py-3 px-4">{ROLE_LABELS[u.role]}</td>
                    {isAdmin && (
                      <td className="py-3 px-4 text-right space-x-1">
                        <button
                          type="button"
                          onClick={() => openEdit(u.user_id)}
                          className="p-1.5 rounded border border-slate-200 text-slate-600 hover:text-slate-900"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(u.user_id)}
                          className="p-1.5 rounded border border-slate-200 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'VEHICLES' && (
            <table className="w-full text-left text-xs">
              <thead className="bg-blue-800 text-white border-b border-blue-900">
                <tr>
                  <th className="py-3 px-4 font-medium">ID</th>
                  <th className="py-3 px-4 font-medium">Nomor Plat</th>
                  <th className="py-3 px-4 font-medium">Jenis Armada</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  {isAdmin && <th className="py-3 px-4 font-medium text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {state.vehicles.map((v) => (
                  <tr key={v.vehicle_id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-mono">#{v.vehicle_id}</td>
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                      {v.license_plate}
                    </td>
                    <td className="py-3 px-4">{VEHICLE_TYPE_LABELS[v.vehicle_type]}</td>
                    <td className="py-3 px-4">
                      <StatusTag
                        label={VEHICLE_STATUS_META[v.status].label}
                        colorClass={VEHICLE_STATUS_META[v.status].colorClass}
                      />
                    </td>
                    {isAdmin && (
                      <td className="py-3 px-4 text-right space-x-1">
                        <button
                          type="button"
                          onClick={() => openEdit(v.vehicle_id)}
                          className="p-1.5 rounded border border-slate-200 text-slate-600 hover:text-slate-900"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(v.vehicle_id)}
                          className="p-1.5 rounded border border-slate-200 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'DEPOTS' && (
            <table className="w-full text-left text-xs">
              <thead className="bg-blue-800 text-white border-b border-blue-900">
                <tr>
                  <th className="py-3 px-4 font-medium">ID</th>
                  <th className="py-3 px-4 font-medium">Nama Depot</th>
                  <th className="py-3 px-4 font-medium">Alamat</th>
                  <th className="py-3 px-4 font-medium">Koordinat</th>
                  {isAdmin && <th className="py-3 px-4 font-medium text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {state.depots.map((d) => (
                  <tr key={d.depot_id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-mono">#{d.depot_id}</td>
                    <td className="py-3 px-4 font-medium text-slate-900">{d.depot_name}</td>
                    <td className="py-3 px-4 text-slate-600">{d.address}</td>
                    <td className="py-3 px-4 font-mono text-slate-600">
                      {formatCoord(d.location)}
                    </td>
                    {isAdmin && (
                      <td className="py-3 px-4 text-right space-x-1">
                        <button
                          type="button"
                          onClick={() => openEdit(d.depot_id)}
                          className="p-1.5 rounded border border-slate-200 text-slate-600 hover:text-slate-900"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(d.depot_id)}
                          className="p-1.5 rounded border border-slate-200 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'CUSTOMERS' && (
            <table className="w-full text-left text-xs">
              <thead className="bg-blue-800 text-white border-b border-blue-900">
                <tr>
                  <th className="py-3 px-4 font-medium">ID</th>
                  <th className="py-3 px-4 font-medium">Nama Toko / Customer</th>
                  <th className="py-3 px-4 font-medium">Alamat</th>
                  <th className="py-3 px-4 font-medium">Koordinat & Geofence</th>
                  {isAdmin && <th className="py-3 px-4 font-medium text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {state.customers.map((c) => (
                  <tr key={c.customer_id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-mono">#{c.customer_id}</td>
                    <td className="py-3 px-4 font-medium text-slate-900">{c.store_name}</td>
                    <td className="py-3 px-4 text-slate-600">{c.address}</td>
                    <td className="py-3 px-4 font-mono text-slate-600">
                      {formatCoord(c.location)} · {c.geofence.length} titik poligon
                    </td>
                    {isAdmin && (
                      <td className="py-3 px-4 text-right space-x-1">
                        <button
                          type="button"
                          onClick={() => openEdit(c.customer_id)}
                          className="p-1.5 rounded border border-slate-200 text-slate-600 hover:text-slate-900"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(c.customer_id)}
                          className="p-1.5 rounded border border-slate-200 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'RISK_ZONES' && (
            <table className="w-full text-left text-xs">
              <thead className="bg-blue-800 text-white border-b border-blue-900">
                <tr>
                  <th className="py-3 px-4 font-medium">ID</th>
                  <th className="py-3 px-4 font-medium">Nama Zona</th>
                  <th className="py-3 px-4 font-medium">Tipe</th>
                  <th className="py-3 px-4 font-medium">Tingkat Risiko</th>
                  <th className="py-3 px-4 font-medium">Poligon</th>
                  {isAdmin && <th className="py-3 px-4 font-medium text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {state.risk_zones.map((rz) => (
                  <tr key={rz.risk_zone_id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-mono">#{rz.risk_zone_id}</td>
                    <td className="py-3 px-4 font-medium text-slate-900">{rz.zone_name}</td>
                    <td className="py-3 px-4">{RISK_ZONE_TYPE_LABELS[rz.zone_type]}</td>
                    <td className="py-3 px-4">
                      <StatusTag
                        label={RISK_LEVEL_META[rz.risk_level].label}
                        colorClass={RISK_LEVEL_META[rz.risk_level].colorClass}
                      />
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600">
                      {rz.boundary.length} titik batas
                    </td>
                    {isAdmin && (
                      <td className="py-3 px-4 text-right space-x-1">
                        <button
                          type="button"
                          onClick={() => openEdit(rz.risk_zone_id)}
                          className="p-1.5 rounded border border-slate-200 text-slate-600 hover:text-slate-900"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(rz.risk_zone_id)}
                          className="p-1.5 rounded border border-slate-200 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'SERVICE_AREAS' && (
            <table className="w-full text-left text-xs">
              <thead className="bg-blue-800 text-white border-b border-blue-900">
                <tr>
                  <th className="py-3 px-4 font-medium">ID</th>
                  <th className="py-3 px-4 font-medium">Nama Wilayah Operasional</th>
                  <th className="py-3 px-4 font-medium">Geometri</th>
                  {isAdmin && <th className="py-3 px-4 font-medium text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {state.service_areas.map((sa) => (
                  <tr key={sa.area_id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-mono">#{sa.area_id}</td>
                    <td className="py-3 px-4 font-medium text-slate-900">{sa.area_name}</td>
                    <td className="py-3 px-4 font-mono text-slate-600">
                      {sa.boundary.length} poligon · {sa.boundary[0]?.length || 0} simpul
                    </td>
                    {isAdmin && (
                      <td className="py-3 px-4 text-right space-x-1">
                        <button
                          type="button"
                          onClick={() => openEdit(sa.area_id)}
                          className="p-1.5 rounded border border-slate-200 text-slate-600 hover:text-slate-900"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(sa.area_id)}
                          className="p-1.5 rounded border border-slate-200 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-xl w-full max-h-[92vh] overflow-y-auto">
            <div className="px-6 py-4 bg-blue-800 text-white border-b border-blue-900 flex items-center justify-between rounded-t-lg">
              <h2 className="text-base font-semibold text-white">
                {editingId ? 'Ubah Data Master' : 'Tambah Data Master'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-blue-200 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              {tab === 'USERS' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Nama Lengkap
                    </label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Nomor Telepon
                      </label>
                      <input
                        type="text"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Peran
                      </label>
                      <select
                        value={role}
                        onChange={(e) => setRole(e.target.value as UserRole)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                      >
                        <option value="OWNER">Owner</option>
                        <option value="ADMIN">Admin</option>
                        <option value="DRIVER">Driver</option>
                        <option value="RECEIVER">Receiver</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              {tab === 'VEHICLES' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Nomor Plat Kendaraan
                    </label>
                    <input
                      type="text"
                      value={plate}
                      onChange={(e) => setPlate(e.target.value)}
                      placeholder="BN 8124 PA"
                      className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Jenis Kendaraan
                      </label>
                      <select
                        value={vType}
                        onChange={(e) => setVType(e.target.value as VehicleType)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                      >
                        <option value="PICKUP">Pickup</option>
                        <option value="VAN">Van Box</option>
                        <option value="BOX_TRUCK">Truk Box</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Status Kendaraan
                      </label>
                      <select
                        value={vStatus}
                        onChange={(e) => setVStatus(e.target.value as VehicleStatus)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                      >
                        <option value="AVAILABLE">Tersedia</option>
                        <option value="ON_TRIP">Dalam Trip</option>
                        <option value="MAINTENANCE">Perawatan</option>
                        <option value="MISSING">Hilang / Darurat</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              {(tab === 'DEPOTS' || tab === 'CUSTOMERS') && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {tab === 'DEPOTS' ? 'Nama Depot' : 'Nama Toko / Customer'}
                    </label>
                    <input
                      type="text"
                      value={nameField}
                      onChange={(e) => setNameField(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Alamat Lengkap
                    </label>
                    <input
                      type="text"
                      value={addressField}
                      onChange={(e) => setAddressField(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                      required
                    />
                  </div>
                  {tab === 'CUSTOMERS' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Radius Geofence Sah ({geofenceRadius} meter)
                      </label>
                      <input
                        type="range"
                        min={150}
                        max={800}
                        step={50}
                        value={geofenceRadius}
                        onChange={(e) => setGeofenceRadius(Number(e.target.value))}
                        className="w-full"
                      />
                    </div>
                  )}
                </>
              )}

              {tab === 'RISK_ZONES' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Nama Zona Risiko
                    </label>
                    <input
                      type="text"
                      value={nameField}
                      onChange={(e) => setNameField(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Tipe Zona
                      </label>
                      <select
                        value={rzType}
                        onChange={(e) => setRzType(e.target.value as RiskZoneType)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                      >
                        <option value="PORT">Pelabuhan (PORT)</option>
                        <option value="CRIME">Zona Rawan (CRIME)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Tingkat Risiko
                      </label>
                      <select
                        value={rzLevel}
                        onChange={(e) => setRzLevel(e.target.value as RiskLevel)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                      >
                        <option value="LOW">Rendah</option>
                        <option value="MEDIUM">Sedang</option>
                        <option value="HIGH">Tinggi</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              {tab === 'SERVICE_AREAS' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Wilayah Layanan
                  </label>
                  <input
                    type="text"
                    value={nameField}
                    onChange={(e) => setNameField(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                    required
                  />
                </div>
              )}

              {needsMapPicker && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">
                      Klik Peta Bangka untuk Menentukan Titik Pusat
                    </span>
                    <span className="font-mono text-slate-600">{formatCoord(coord)}</span>
                  </div>
                  <LeafletMap
                    depots={state.depots}
                    customers={state.customers}
                    serviceAreas={state.service_areas}
                    riskZones={state.risk_zones}
                    pickCoordinateMode={true}
                    pickedCoordinate={coord}
                    onPickCoordinate={(loc) => setCoord(loc)}
                    layers={{ vehicles: false, corridors: false, routes: false, alerts: false }}
                    className="h-[230px] w-full"
                  />
                </div>
              )}

              {formError && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
                  {formError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Data'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
