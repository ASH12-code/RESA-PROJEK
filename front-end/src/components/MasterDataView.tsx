import { AlertTriangle, Eye, EyeOff, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import type {
  LatLng,
  RiskLevel,
  RiskZoneType,
  UserRole,
  VehicleStatus,
  VehicleType,
} from '../../../shared/types/resa';
import { useResa } from '../context/ResaContext';
import {
  RISK_LEVEL_META,
  RISK_ZONE_TYPE_LABELS,
  ROLE_LABELS,
  VEHICLE_STATUS_META,
  VEHICLE_TYPE_LABELS,
  formatCoord,
} from '../utils/formatters';
import { estimatePolygonRadiusMeters, generateCirclePolygon } from '../utils/geo';
import { LeafletMap } from './LeafletMap';
import { StatusTag } from './StatusTag';

type MasterTab = 'USERS' | 'VEHICLES' | 'DEPOTS' | 'CUSTOMERS' | 'RISK_ZONES' | 'SERVICE_AREAS';

const TAB_ENTITY_LABELS: Record<MasterTab, string> = {
  USERS: 'Pengguna',
  VEHICLES: 'Armada',
  DEPOTS: 'Depot',
  CUSTOMERS: 'Toko Distribusi',
  RISK_ZONES: 'Zona Risiko',
  SERVICE_AREAS: 'Area Layanan',
};

const BANGKA_QUICK_LOCATIONS: { label: string; lat: number; lng: number; zoom: number }[] = [
  { label: 'Pangkalpinang', lat: -2.1316, lng: 106.1169, zoom: 13 },
  { label: 'Merawang', lat: -2.043, lng: 106.1105, zoom: 13 },
  { label: 'Pemali', lat: -1.9465, lng: 106.1142, zoom: 13 },
  { label: 'Sungailiat', lat: -1.852, lng: 106.1225, zoom: 13 },
  { label: 'Kelapa', lat: -1.912, lng: 105.642, zoom: 13 },
  { label: 'Muntok', lat: -2.0631, lng: 105.1636, zoom: 13 },
];

function buildRectKmAround(center: LatLng, halfHeightKm: number, halfWidthKm: number): LatLng[] {
  const cosLat = Math.max(0.1, Math.cos((center.lat * Math.PI) / 180));
  const dLat = halfHeightKm / 111.32;
  const dLng = halfWidthKm / (111.32 * cosLat);
  return [
    { lat: Number((center.lat + dLat).toFixed(6)), lng: Number((center.lng - dLng).toFixed(6)) },
    { lat: Number((center.lat + dLat).toFixed(6)), lng: Number((center.lng + dLng).toFixed(6)) },
    { lat: Number((center.lat - dLat).toFixed(6)), lng: Number((center.lng + dLng).toFixed(6)) },
    { lat: Number((center.lat - dLat).toFixed(6)), lng: Number((center.lng - dLng).toFixed(6)) },
  ];
}

function polygonCenterAndHalfKm(points: LatLng[]): { center: LatLng; halfKm: number } {
  if (points.length === 0) {
    return { center: { lat: -2.02, lng: 105.75 }, halfKm: 1.8 };
  }
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const center = {
    lat: Number(((minLat + maxLat) / 2).toFixed(6)),
    lng: Number(((minLng + maxLng) / 2).toFixed(6)),
  };
  const halfKm = Number((((maxLat - minLat) * 111.32) / 2).toFixed(1));
  return { center, halfKm: Math.max(0.5, halfKm) };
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
  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<{
    tab: MasterTab;
    id: number;
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  // User form fields
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [passwordField, setPasswordField] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<UserRole>('DRIVER');

  // Vehicle form fields
  const [plate, setPlate] = useState('');
  const [vType, setVType] = useState<VehicleType>('BOX_TRUCK');
  const [vStatus, setVStatus] = useState<VehicleStatus>('AVAILABLE');

  // Spatial entity fields
  const [nameField, setNameField] = useState('');
  const [addressField, setAddressField] = useState('');
  const [coord, setCoord] = useState<LatLng>({ lat: -2.1316, lng: 106.1169 });
  const [geofenceRadius, setGeofenceRadius] = useState<number>(300);

  const [rzType, setRzType] = useState<RiskZoneType>('PORT');
  const [rzLevel, setRzLevel] = useState<RiskLevel>('HIGH');
  const [zoneHalfKm, setZoneHalfKm] = useState<number>(1.8);
  const [geometryModified, setGeometryModified] = useState<boolean>(false);
  const [originalRiskBoundary, setOriginalRiskBoundary] = useState<LatLng[] | null>(null);
  const [originalServiceBoundary, setOriginalServiceBoundary] = useState<LatLng[][] | null>(null);
  const [pickerFocusPoint, setPickerFocusPoint] = useState<{
    lat: number;
    lng: number;
    zoom: number;
    key: number;
  } | null>(null);

  const isAdmin = currentUser?.role === 'ADMIN';

  const q = searchQuery.trim().toLowerCase();

  const filteredUsers = useMemo(() => {
    if (!state) return [];
    if (!q) return state.users;
    return state.users.filter(
      (u) =>
        u.full_name.toLowerCase().includes(q) ||
        u.phone_number.toLowerCase().includes(q) ||
        ROLE_LABELS[u.role].toLowerCase().includes(q)
    );
  }, [state, q]);

  const filteredVehicles = useMemo(() => {
    if (!state) return [];
    if (!q) return state.vehicles;
    return state.vehicles.filter(
      (v) =>
        v.license_plate.toLowerCase().includes(q) ||
        VEHICLE_TYPE_LABELS[v.vehicle_type].toLowerCase().includes(q) ||
        VEHICLE_STATUS_META[v.status].label.toLowerCase().includes(q)
    );
  }, [state, q]);

  const filteredDepots = useMemo(() => {
    if (!state) return [];
    if (!q) return state.depots;
    return state.depots.filter(
      (d) =>
        d.depot_name.toLowerCase().includes(q) ||
        d.address.toLowerCase().includes(q)
    );
  }, [state, q]);

  const filteredCustomers = useMemo(() => {
    if (!state) return [];
    if (!q) return state.customers;
    return state.customers.filter(
      (c) =>
        c.store_name.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q)
    );
  }, [state, q]);

  const filteredRiskZones = useMemo(() => {
    if (!state) return [];
    if (!q) return state.risk_zones;
    return state.risk_zones.filter(
      (rz) =>
        rz.zone_name.toLowerCase().includes(q) ||
        RISK_ZONE_TYPE_LABELS[rz.zone_type].toLowerCase().includes(q) ||
        RISK_LEVEL_META[rz.risk_level].label.toLowerCase().includes(q)
    );
  }, [state, q]);

  const filteredServiceAreas = useMemo(() => {
    if (!state) return [];
    if (!q) return state.service_areas;
    return state.service_areas.filter((sa) => sa.area_name.toLowerCase().includes(q));
  }, [state, q]);

  // Live preview polygon for Customer geofence, Risk Zone, or Service Area
  const livePreviewPolygon = useMemo(() => {
    if (tab === 'CUSTOMERS') {
      return {
        points: generateCirclePolygon(coord, geofenceRadius, 24),
        color: '#059669',
        label: `Pratinjau Geofence (${geofenceRadius} m)`,
      };
    }
    if (tab === 'RISK_ZONES') {
      const pts =
        editingId && !geometryModified && originalRiskBoundary
          ? originalRiskBoundary
          : buildRectKmAround(coord, zoneHalfKm, zoneHalfKm * 1.2);
      return {
        points: pts,
        color: rzType === 'PORT' ? '#d97706' : '#dc2626',
        label: `Pratinjau Zona (${rzType === 'PORT' ? 'Pelabuhan' : 'Rawan'})`,
      };
    }
    if (tab === 'SERVICE_AREAS') {
      const pts =
        editingId && !geometryModified && originalServiceBoundary?.[0]
          ? originalServiceBoundary[0]
          : buildRectKmAround(coord, zoneHalfKm, zoneHalfKm * 1.2);
      return {
        points: pts,
        color: '#1d4ed8',
        label: 'Pratinjau Area Layanan',
      };
    }
    return null;
  }, [
    tab,
    coord,
    geofenceRadius,
    editingId,
    geometryModified,
    originalRiskBoundary,
    originalServiceBoundary,
    zoneHalfKm,
    rzType,
  ]);

  if (!state) return null;

  const openCreate = () => {
    setEditingId(null);
    setFormError('');
    setFullName('');
    setPhone('');
    setPasswordField('');
    setShowPassword(false);
    setRole('DRIVER');
    setPlate('BN ');
    setVType('BOX_TRUCK');
    setVStatus('AVAILABLE');
    setNameField('');
    setAddressField('');
    const defaultCoord = { lat: -2.05, lng: 106.05 };
    setCoord(defaultCoord);
    setGeofenceRadius(300);
    setRzType('PORT');
    setRzLevel('HIGH');
    setZoneHalfKm(tab === 'SERVICE_AREAS' ? 50 : 1.8);
    setGeometryModified(true);
    setOriginalRiskBoundary(null);
    setOriginalServiceBoundary(null);
    setPickerFocusPoint({
      lat: defaultCoord.lat,
      lng: defaultCoord.lng,
      zoom: tab === 'SERVICE_AREAS' ? 8 : 10,
      key: Date.now(),
    });
    setModalOpen(true);
  };

  const openEdit = (id: number) => {
    setEditingId(id);
    setFormError('');
    setPasswordField('');
    setShowPassword(false);
    setGeometryModified(false);
    setOriginalRiskBoundary(null);
    setOriginalServiceBoundary(null);

    let targetLoc: LatLng = { lat: -2.05, lng: 106.05 };

    if (tab === 'USERS') {
      const u = state.users.find((x) => x.user_id === id);
      if (u) {
        setFullName(u.full_name);
        setPhone(u.phone_number);
        setRole(u.role === 'ADMIN' ? 'ADMIN' : 'DRIVER');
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
        targetLoc = d.location;
      }
    } else if (tab === 'CUSTOMERS') {
      const c = state.customers.find((x) => x.customer_id === id);
      if (c) {
        setNameField(c.store_name);
        setAddressField(c.address);
        setCoord(c.location);
        targetLoc = c.location;
        setGeofenceRadius(estimatePolygonRadiusMeters(c.location, c.geofence));
      }
    } else if (tab === 'RISK_ZONES') {
      const rz = state.risk_zones.find((x) => x.risk_zone_id === id);
      if (rz) {
        setNameField(rz.zone_name);
        setRzType(rz.zone_type);
        setRzLevel(rz.risk_level);
        setOriginalRiskBoundary(rz.boundary);
        const { center, halfKm } = polygonCenterAndHalfKm(rz.boundary);
        setCoord(center);
        targetLoc = center;
        setZoneHalfKm(Math.max(0.5, Math.min(8, halfKm)));
      }
    } else if (tab === 'SERVICE_AREAS') {
      const sa = state.service_areas.find((x) => x.area_id === id);
      if (sa) {
        setNameField(sa.area_name);
        setOriginalServiceBoundary(sa.boundary);
        const { center, halfKm } = polygonCenterAndHalfKm(sa.boundary[0] || []);
        setCoord(center);
        targetLoc = center;
        setZoneHalfKm(Math.max(10, Math.min(90, Math.round(halfKm))));
      }
    }

    setPickerFocusPoint({
      lat: targetLoc.lat,
      lng: targetLoc.lng,
      zoom: tab === 'SERVICE_AREAS' ? 8 : tab === 'RISK_ZONES' ? 12 : 14,
      key: Date.now(),
    });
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
          ...(passwordField.trim() ? { password: passwordField.trim() } : {}),
          role: role === 'ADMIN' ? 'ADMIN' : 'DRIVER',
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
        const boundary =
          editingId && !geometryModified && originalRiskBoundary
            ? originalRiskBoundary
            : buildRectKmAround(coord, zoneHalfKm, zoneHalfKm * 1.2);
        await saveRiskZone({
          ...(editingId ? { risk_zone_id: editingId } : {}),
          zone_name: nameField,
          zone_type: rzType,
          risk_level: rzLevel,
          boundary,
        });
      } else if (tab === 'SERVICE_AREAS') {
        const boundary =
          editingId && !geometryModified && originalServiceBoundary
            ? originalServiceBoundary
            : [buildRectKmAround(coord, zoneHalfKm, zoneHalfKm * 1.2)];
        await saveServiceArea({
          ...(editingId ? { area_id: editingId } : {}),
          area_name: nameField,
          boundary,
        });
      }
      setModalOpen(false);
      pushToast({
        title: `${TAB_ENTITY_LABELS[tab]} Tersimpan`,
        message: 'Perubahan data master berhasil disimpan ke database.',
        tone: 'success',
      });
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.tab === 'USERS') await deleteUser(deleteTarget.id);
      else if (deleteTarget.tab === 'VEHICLES') await deleteVehicle(deleteTarget.id);
      else if (deleteTarget.tab === 'DEPOTS') await deleteDepot(deleteTarget.id);
      else if (deleteTarget.tab === 'CUSTOMERS') await deleteCustomer(deleteTarget.id);
      else if (deleteTarget.tab === 'RISK_ZONES') await deleteRiskZone(deleteTarget.id);
      else if (deleteTarget.tab === 'SERVICE_AREAS') await deleteServiceArea(deleteTarget.id);
      pushToast({
        title: 'Data Dihapus',
        message: `${TAB_ENTITY_LABELS[deleteTarget.tab]} "${deleteTarget.label}" berhasil dihapus.`,
        tone: 'info',
      });
      setDeleteTarget(null);
    } catch (err) {
      pushToast({
        title: 'Tidak Dapat Menghapus',
        message: (err as Error).message,
        tone: 'danger',
      });
    } finally {
      setDeleting(false);
    }
  };

  const needsMapPicker =
    tab === 'DEPOTS' ||
    tab === 'CUSTOMERS' ||
    tab === 'RISK_ZONES' ||
    tab === 'SERVICE_AREAS';

  return (
    <div className="space-y-4">
      {/* Navigation Tabs + Search + Add Button */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                ['USERS', `Pengguna (${state.users.length})`],
                ['VEHICLES', `Armada (${state.vehicles.length})`],
                ['DEPOTS', `Depot (${state.depots.length})`],
                ['CUSTOMERS', `Toko (${state.customers.length})`],
                ['RISK_ZONES', `Zona Risiko (${state.risk_zones.length})`],
                ['SERVICE_AREAS', `Area Layanan (${state.service_areas.length})`],
              ] as [MasterTab, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setTab(key);
                  setSearchQuery('');
                }}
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
              <span>Tambah {TAB_ENTITY_LABELS[tab]}</span>
            </button>
          )}
        </div>

        <div className="relative max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Cari ${TAB_ENTITY_LABELS[tab].toLowerCase()}...`}
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
          />
        </div>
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
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      Tidak ada pengguna yang cocok.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => {
                    const isSelf = currentUser?.user_id === u.user_id;
                    return (
                      <tr key={u.user_id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-4 font-mono">#{u.user_id}</td>
                        <td className="py-3 px-4 font-medium text-slate-900">
                          <span>{u.full_name}</span>
                          {isSelf && (
                            <span className="ml-2 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-semibold">
                              Akun Anda
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600">{u.phone_number}</td>
                        <td className="py-3 px-4">{ROLE_LABELS[u.role]}</td>
                        {isAdmin && (
                          <td className="py-3 px-4 text-right space-x-1">
                            <button
                              type="button"
                              onClick={() => openEdit(u.user_id)}
                              title="Ubah pengguna"
                              className="p-1.5 rounded border border-slate-200 text-slate-600 hover:text-slate-900"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isSelf}
                              onClick={() =>
                                setDeleteTarget({
                                  tab: 'USERS',
                                  id: u.user_id,
                                  label: u.full_name,
                                })
                              }
                              title={
                                isSelf
                                  ? 'Tidak dapat menghapus akun yang sedang digunakan'
                                  : 'Hapus pengguna'
                              }
                              className="p-1.5 rounded border border-slate-200 text-red-600 hover:bg-red-50 disabled:opacity-35 disabled:cursor-not-allowed"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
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
                {filteredVehicles.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      Tidak ada armada yang cocok.
                    </td>
                  </tr>
                ) : (
                  filteredVehicles.map((v) => (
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
                            onClick={() =>
                              setDeleteTarget({
                                tab: 'VEHICLES',
                                id: v.vehicle_id,
                                label: v.license_plate,
                              })
                            }
                            className="p-1.5 rounded border border-slate-200 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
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
                {filteredDepots.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      Tidak ada depot yang cocok.
                    </td>
                  </tr>
                ) : (
                  filteredDepots.map((d) => (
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
                            onClick={() =>
                              setDeleteTarget({
                                tab: 'DEPOTS',
                                id: d.depot_id,
                                label: d.depot_name,
                              })
                            }
                            className="p-1.5 rounded border border-slate-200 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === 'CUSTOMERS' && (
            <table className="w-full text-left text-xs">
              <thead className="bg-blue-800 text-white border-b border-blue-900">
                <tr>
                  <th className="py-3 px-4 font-medium">ID</th>
                  <th className="py-3 px-4 font-medium">Nama Toko Distribusi</th>
                  <th className="py-3 px-4 font-medium">Alamat</th>
                  <th className="py-3 px-4 font-medium">Koordinat &amp; Radius Geofence</th>
                  {isAdmin && <th className="py-3 px-4 font-medium text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredCustomers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      Tidak ada toko yang cocok.
                    </td>
                  </tr>
                ) : (
                  filteredCustomers.map((c) => {
                    const estRadius = estimatePolygonRadiusMeters(c.location, c.geofence);
                    return (
                      <tr key={c.customer_id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-4 font-mono">#{c.customer_id}</td>
                        <td className="py-3 px-4 font-medium text-slate-900">{c.store_name}</td>
                        <td className="py-3 px-4 text-slate-600">{c.address}</td>
                        <td className="py-3 px-4 font-mono text-slate-600">
                          {formatCoord(c.location)} · ±{estRadius} m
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
                              onClick={() =>
                                setDeleteTarget({
                                  tab: 'CUSTOMERS',
                                  id: c.customer_id,
                                  label: c.store_name,
                                })
                              }
                              className="p-1.5 rounded border border-slate-200 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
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
                {filteredRiskZones.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Tidak ada zona risiko yang cocok.
                    </td>
                  </tr>
                ) : (
                  filteredRiskZones.map((rz) => (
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
                            onClick={() =>
                              setDeleteTarget({
                                tab: 'RISK_ZONES',
                                id: rz.risk_zone_id,
                                label: rz.zone_name,
                              })
                            }
                            className="p-1.5 rounded border border-slate-200 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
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
                {filteredServiceAreas.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500">
                      Tidak ada wilayah layanan yang cocok.
                    </td>
                  </tr>
                ) : (
                  filteredServiceAreas.map((sa) => (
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
                            onClick={() =>
                              setDeleteTarget({
                                tab: 'SERVICE_AREAS',
                                id: sa.area_id,
                                label: sa.area_name,
                              })
                            }
                            className="p-1.5 rounded border border-slate-200 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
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
                {editingId
                  ? `Ubah ${TAB_ENTITY_LABELS[tab]}`
                  : `Tambah ${TAB_ENTITY_LABELS[tab]}`}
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
                        placeholder="0812xxxxxxxx"
                        className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Peran
                      </label>
                      <select
                        value={role === 'ADMIN' ? 'ADMIN' : 'DRIVER'}
                        onChange={(e) => setRole(e.target.value as UserRole)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                      >
                        <option value="ADMIN">Admin Operasional</option>
                        <option value="DRIVER">Driver Armada</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {editingId ? 'Kata Sandi Baru (Opsional)' : 'Kata Sandi Login'}
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={passwordField}
                        onChange={(e) => setPasswordField(e.target.value)}
                        placeholder={
                          editingId
                            ? 'Kosongkan jika tidak ingin mengubah kata sandi'
                            : 'Kosongkan untuk sandi default: 123'
                        }
                        className="w-full pl-3 pr-9 py-2 text-xs bg-white border border-slate-300 rounded-md"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                        aria-label={showPassword ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
                      >
                        {showPassword ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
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
                      {tab === 'DEPOTS' ? 'Nama Depot' : 'Nama Toko Distribusi'}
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
                        Radius Geofence Sah ({geofenceRadius} meter — lingkaran hijau di peta)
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
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Ukuran Zona (± {(zoneHalfKm * 2).toFixed(1)} km ×{' '}
                      {(zoneHalfKm * 2.4).toFixed(1)} km)
                      {editingId && !geometryModified && (
                        <span className="ml-1.5 text-emerald-700 font-normal">
                          · Batas poligon asli tetap dipertahankan
                        </span>
                      )}
                    </label>
                    <input
                      type="range"
                      min={0.5}
                      max={8}
                      step={0.5}
                      value={zoneHalfKm}
                      onChange={(e) => {
                        setZoneHalfKm(Number(e.target.value));
                        setGeometryModified(true);
                      }}
                      className="w-full"
                    />
                  </div>
                </>
              )}

              {tab === 'SERVICE_AREAS' && (
                <>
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
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Jangkauan Wilayah (± {Math.round(zoneHalfKm * 2)} km ×{' '}
                      {Math.round(zoneHalfKm * 2.4)} km)
                      {editingId && !geometryModified && (
                        <span className="ml-1.5 text-emerald-700 font-normal">
                          · Batas poligon asli tetap dipertahankan
                        </span>
                      )}
                    </label>
                    <input
                      type="range"
                      min={10}
                      max={90}
                      step={5}
                      value={zoneHalfKm}
                      onChange={(e) => {
                        setZoneHalfKm(Number(e.target.value));
                        setGeometryModified(true);
                      }}
                      className="w-full"
                    />
                  </div>
                </>
              )}

              {needsMapPicker && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-700">
                      Klik di Mana Saja pada Peta (atau Geser Pin Biru)
                    </span>
                    <span className="font-mono text-blue-700 font-semibold">
                      {formatCoord(coord)}
                    </span>
                  </div>

                  {/* Quick Jump to Bangka Regions */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-500 mr-0.5">Lompat wilayah:</span>
                    {BANGKA_QUICK_LOCATIONS.map((loc) => (
                      <button
                        key={loc.label}
                        type="button"
                        onClick={() => {
                          setCoord({ lat: loc.lat, lng: loc.lng });
                          setGeometryModified(true);
                          setPickerFocusPoint({
                            lat: loc.lat,
                            lng: loc.lng,
                            zoom: loc.zoom,
                            key: Date.now(),
                          });
                        }}
                        className="px-2 py-0.5 text-[11px] rounded border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 text-slate-600 transition-colors"
                      >
                        {loc.label}
                      </button>
                    ))}
                  </div>

                  <LeafletMap
                    depots={state.depots}
                    customers={state.customers}
                    serviceAreas={state.service_areas}
                    riskZones={state.risk_zones}
                    pickCoordinateMode={true}
                    pickedCoordinate={coord}
                    previewPolygon={livePreviewPolygon}
                    onPickCoordinate={(loc) => {
                      setCoord(loc);
                      setGeometryModified(true);
                    }}
                    focusPoint={pickerFocusPoint}
                    layers={{
                      vehicles: false,
                      corridors: false,
                      routes: false,
                      trail: false,
                      alerts: false,
                    }}
                    className="h-[280px] w-full"
                  />

                  {/* Manual Coordinate Inputs (Synced 2-way with map click & drag) */}
                  <div className="grid grid-cols-2 gap-3 pt-0.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Latitude (Lintang)
                      </label>
                      <input
                        type="number"
                        step="any"
                        value={coord.lat}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (!Number.isNaN(v)) {
                            setCoord((prev) => ({ ...prev, lat: v }));
                            setGeometryModified(true);
                          }
                        }}
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Longitude (Bujur)
                      </label>
                      <input
                        type="number"
                        step="any"
                        value={coord.lng}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (!Number.isNaN(v)) {
                            setCoord((prev) => ({ ...prev, lng: v }));
                            setGeometryModified(true);
                          }
                        }}
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>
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

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4 shadow-lg">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Hapus {TAB_ENTITY_LABELS[deleteTarget.tab]}?
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Anda akan menghapus <strong>{deleteTarget.label}</strong> dari database. Tindakan
                  ini tidak dapat dibatalkan.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDelete}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md disabled:opacity-50"
              >
                {deleting ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
