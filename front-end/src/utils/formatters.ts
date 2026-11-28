import type {
  AlertStatus,
  AlertType,
  DeliveryStatus,
  LatLng,
  RiskLevel,
  RiskZoneType,
  SimulationMode,
  TripStatus,
  UserRole,
  VehicleStatus,
  VehicleType,
} from '../../../shared/types/resa';

export const ROLE_LABELS: Record<UserRole, string> = {
  OWNER: 'Owner',
  ADMIN: 'Admin Operasional',
  DRIVER: 'Driver Armada',
  RECEIVER: 'Penerima / Toko',
};

export const VEHICLE_TYPE_LABELS: Record<VehicleType, string> = {
  PICKUP: 'Pickup',
  VAN: 'Van Box',
  BOX_TRUCK: 'Truk Box',
};

export const VEHICLE_STATUS_META: Record<
  VehicleStatus,
  { label: string; colorClass: string }
> = {
  AVAILABLE: { label: 'Tersedia', colorClass: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  ON_TRIP: { label: 'Dalam Trip', colorClass: 'text-blue-700 bg-blue-50 border-blue-200' },
  MAINTENANCE: { label: 'Perawatan', colorClass: 'text-amber-700 bg-amber-50 border-amber-200' },
  MISSING: { label: 'Hilang / Darurat', colorClass: 'text-red-700 bg-red-50 border-red-200' },
};

export const TRIP_STATUS_META: Record<
  TripStatus,
  { label: string; colorClass: string }
> = {
  PLANNED: { label: 'Direncanakan', colorClass: 'text-amber-700 bg-amber-50 border-amber-200' },
  ON_GOING: { label: 'Sedang Berjalan', colorClass: 'text-blue-700 bg-blue-50 border-blue-200' },
  COMPLETED: { label: 'Selesai', colorClass: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  CANCELLED: { label: 'Dibatalkan', colorClass: 'text-slate-600 bg-slate-100 border-slate-200' },
};

export const DELIVERY_STATUS_META: Record<
  DeliveryStatus,
  { label: string; colorClass: string }
> = {
  PENDING: { label: 'Menunggu', colorClass: 'text-slate-700 bg-slate-100 border-slate-200' },
  ON_THE_WAY: { label: 'Dalam Perjalanan', colorClass: 'text-amber-700 bg-amber-50 border-amber-200' },
  DELIVERED: { label: 'Terkirim (POD)', colorClass: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  FAILED: { label: 'Gagal Kirim', colorClass: 'text-red-700 bg-red-50 border-red-200' },
};

export const ALERT_TYPE_META: Record<
  AlertType,
  { label: string; description: string; severity: 'HIGH' | 'MEDIUM' }
> = {
  UNAUTHORIZED_STOP: {
    label: 'Berhenti Tidak Sah',
    description: 'Kendaraan berhenti di luar geofence pelanggan resmi.',
    severity: 'MEDIUM',
  },
  OFF_ROUTE: {
    label: 'Keluar Rute (Off Route)',
    description: 'Kendaraan keluar dari koridor rute yang telah ditetapkan.',
    severity: 'HIGH',
  },
  OUT_OF_AREA: {
    label: 'Keluar Wilayah Layanan',
    description: 'Kendaraan keluar dari batas area operasional Pulau Bangka.',
    severity: 'HIGH',
  },
  PORT_ENTRY: {
    label: 'Masuk Area Pelabuhan',
    description: 'Kendaraan terdeteksi memasuki zona pelabuhan tanpa izin.',
    severity: 'HIGH',
  },
  SIGNAL_LOST: {
    label: 'Sinyal GPS Hilang',
    description: 'Perangkat pelacak berhenti mengirim posisi terbaru.',
    severity: 'HIGH',
  },
  RISK_ZONE: {
    label: 'Masuk Zona Rawan',
    description: 'Kendaraan melintasi kawasan dengan tingkat kerawanan tinggi.',
    severity: 'MEDIUM',
  },
};

export const ALERT_STATUS_META: Record<
  AlertStatus,
  { label: string; colorClass: string }
> = {
  NEW: { label: 'Baru', colorClass: 'text-red-700 bg-red-50 border-red-200' },
  CHECKED: { label: 'Diperiksa', colorClass: 'text-amber-700 bg-amber-50 border-amber-200' },
  FALSE_ALARM: { label: 'Alarm Palsu', colorClass: 'text-slate-600 bg-slate-100 border-slate-200' },
  CONFIRMED: { label: 'Terkonfirmasi', colorClass: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
};

export const RISK_ZONE_TYPE_LABELS: Record<RiskZoneType, string> = {
  CRIME: 'Zona Rawan Kriminal',
  PORT: 'Zona Pelabuhan',
};

export const RISK_LEVEL_META: Record<
  RiskLevel,
  { label: string; colorClass: string }
> = {
  LOW: { label: 'Rendah', colorClass: 'text-slate-700 bg-slate-100 border-slate-200' },
  MEDIUM: { label: 'Sedang', colorClass: 'text-amber-700 bg-amber-50 border-amber-200' },
  HIGH: { label: 'Tinggi', colorClass: 'text-red-700 bg-red-50 border-red-200' },
};

export const SIMULATION_MODE_LABELS: Record<SimulationMode, string> = {
  NORMAL: 'Rute Normal',
  OFF_ROUTE: 'Simulasi Off Route',
  PORT_ENTRY: 'Simulasi Masuk Pelabuhan',
  RISK_ZONE: 'Simulasi Zona Rawan',
  UNAUTHORIZED_STOP: 'Simulasi Berhenti Liar',
  OUT_OF_AREA: 'Simulasi Keluar Bangka',
  SIGNAL_LOST: 'Simulasi Hilang Sinyal',
};

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatTimeOnly(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatCoord(loc: LatLng | null | undefined): string {
  if (!loc) return '—';
  return `${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}`;
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escape = (val: string | number) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csvContent =
    '\uFEFF' +
    [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
