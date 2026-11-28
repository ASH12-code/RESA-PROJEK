import type { ResaDatabase } from '../../shared/types/resa.ts';
import { generateCirclePolygon, generateCorridorPolygon } from './geo.ts';

// Route 1: Gudang Utama Pangkalpinang -> Merawang -> Pemali -> Sungailiat
const ROUTE_PKP_SUNGAILIAT = [
  { lat: -2.1316, lng: 106.1169 }, // Depot Pangkalpinang
  { lat: -2.1155, lng: 106.1120 },
  { lat: -2.0842, lng: 106.1095 },
  { lat: -2.0430, lng: 106.1105 }, // Toko 1: Merawang
  { lat: -2.0010, lng: 106.1128 },
  { lat: -1.9465, lng: 106.1142 }, // Toko 2: Pemali
  { lat: -1.8940, lng: 106.1168 },
  { lat: -1.8590, lng: 106.1180 },
  { lat: -1.8520, lng: 106.1225 }, // Toko 3: Sungailiat
];

// Route 2: Gudang Utama Pangkalpinang -> Kelapa -> Muntok
const ROUTE_PKP_MUNTOK = [
  { lat: -2.1316, lng: 106.1169 }, // Depot Pangkalpinang
  { lat: -2.1260, lng: 106.0680 },
  { lat: -2.1090, lng: 105.9950 },
  { lat: -2.0880, lng: 105.8850 },
  { lat: -2.0120, lng: 105.7520 },
  { lat: -1.9120, lng: 105.6420 }, // Toko 4: Kelapa
  { lat: -1.9850, lng: 105.4580 },
  { lat: -2.0420, lng: 105.2850 },
  { lat: -2.0631, lng: 105.1636 }, // Toko 5: Muntok
];

// Route 3: Gudang Cabang Sungailiat -> Sungailiat -> Pemali -> Merawang
const ROUTE_SUNGAILIAT_LOCAL = [
  { lat: -1.8562, lng: 106.1185 }, // Depot Sungailiat
  { lat: -1.8520, lng: 106.1225 }, // Toko 3: Sungailiat
  { lat: -1.8940, lng: 106.1168 },
  { lat: -1.9465, lng: 106.1142 }, // Toko 2: Pemali
  { lat: -2.0010, lng: 106.1128 },
  { lat: -2.0430, lng: 106.1105 }, // Toko 1: Merawang
];

export function createSeedDatabase(): ResaDatabase {
  const now = new Date();
  const minutesAgo = (m: number) => new Date(now.getTime() - m * 60000).toISOString();

  return {
    // 2 Role Aktif: ADMIN & DRIVER (1 Admin Operasional + 3 Driver untuk 3 Armada)
    users: [
      {
        user_id: 1,
        full_name: 'Dicky Chandra',
        phone_number: '08117100002',
        password: 'admin123',
        role: 'ADMIN',
        created_at: minutesAgo(60 * 24 * 30),
      },
      {
        user_id: 2,
        full_name: 'Budi Santoso',
        phone_number: '08127100101',
        password: 'budi1',
        role: 'DRIVER',
        created_at: minutesAgo(60 * 24 * 25),
      },
      {
        user_id: 3,
        full_name: 'Agus Pratama',
        phone_number: '08127100102',
        password: 'agus1',
        role: 'DRIVER',
        created_at: minutesAgo(60 * 24 * 20),
      },
      {
        user_id: 4,
        full_name: 'Dedi Kurniawan',
        phone_number: '08127100103',
        password: 'dedi1',
        role: 'DRIVER',
        created_at: minutesAgo(60 * 24 * 15),
      },
    ],
    depots: [
      {
        depot_id: 1,
        depot_name: 'Gudang Utama Pangkalpinang',
        address: 'Jl. Soekarno Hatta No. 88, Bukitintan, Pangkalpinang',
        location: { lat: -2.1316, lng: 106.1169 },
      },
      {
        depot_id: 2,
        depot_name: 'Gudang Cabang Sungailiat',
        address: 'Jl. Jend. Sudirman No. 45, Sungailiat, Bangka',
        location: { lat: -1.8562, lng: 106.1185 },
      },
      {
        depot_id: 3,
        depot_name: 'Gudang Transit Muntok',
        address: 'Jl. Panglima Angin No. 12, Muntok, Bangka Barat',
        location: { lat: -2.0631, lng: 105.1636 },
      },
    ],
    // 5 Toko Tujuan Distribusi RESA
    customers: [
      {
        customer_id: 1,
        user_id: null,
        store_name: 'Toko Sumber Rejeki Merawang',
        address: 'Jl. Raya Sungailiat Km. 14, Merawang, Bangka',
        location: { lat: -2.0430, lng: 106.1105 },
        geofence: generateCirclePolygon({ lat: -2.0430, lng: 106.1105 }, 340),
      },
      {
        customer_id: 2,
        user_id: null,
        store_name: 'Toko Harapan Pemali',
        address: 'Jl. Air Ruai Km. 28, Pemali, Bangka',
        location: { lat: -1.9465, lng: 106.1142 },
        geofence: generateCirclePolygon({ lat: -1.9465, lng: 106.1142 }, 320),
      },
      {
        customer_id: 3,
        user_id: null,
        store_name: 'Minimarket Berkah Jaya Sungailiat',
        address: 'Jl. Muhidin No. 22, Sri Menanti, Sungailiat',
        location: { lat: -1.8520, lng: 106.1225 },
        geofence: generateCirclePolygon({ lat: -1.8520, lng: 106.1225 }, 340),
      },
      {
        customer_id: 4,
        user_id: null,
        store_name: 'Grosir Cahaya Kelapa',
        address: 'Jl. Raya Kelapa No. 5, Bangka Barat',
        location: { lat: -1.9120, lng: 105.6420 },
        geofence: generateCirclePolygon({ lat: -1.9120, lng: 105.6420 }, 360),
      },
      {
        customer_id: 5,
        user_id: null,
        store_name: 'Swalayan Muntok Sentosa',
        address: 'Jl. Jenderal Sudirman No. 19, Muntok, Bangka Barat',
        location: { lat: -2.0631, lng: 105.1636 },
        geofence: generateCirclePolygon({ lat: -2.0631, lng: 105.1636 }, 360),
      },
    ],
    service_areas: [
      {
        area_id: 1,
        area_name: 'Wilayah Operasional Pulau Bangka Utama',
        boundary: [
          [
            { lat: -1.52, lng: 105.08 },
            { lat: -1.52, lng: 106.35 },
            { lat: -2.58, lng: 106.35 },
            { lat: -2.58, lng: 105.08 },
          ],
        ],
      },
    ],
    risk_zones: [
      {
        risk_zone_id: 1,
        zone_name: 'Pelabuhan Pangkalbalam',
        zone_type: 'PORT',
        risk_level: 'HIGH',
        boundary: [
          { lat: -2.094, lng: 106.135 },
          { lat: -2.094, lng: 106.160 },
          { lat: -2.116, lng: 106.160 },
          { lat: -2.116, lng: 106.135 },
        ],
      },
      {
        risk_zone_id: 2,
        zone_name: 'Pelabuhan Tanjung Kalian Muntok',
        zone_type: 'PORT',
        risk_level: 'HIGH',
        boundary: [
          { lat: -2.075, lng: 105.114 },
          { lat: -2.075, lng: 105.140 },
          { lat: -2.098, lng: 105.140 },
          { lat: -2.098, lng: 105.114 },
        ],
      },
      {
        risk_zone_id: 3,
        zone_name: 'Jalur Sepi Hutan Kayu Besi',
        zone_type: 'CRIME',
        risk_level: 'HIGH',
        boundary: [
          { lat: -2.035, lng: 105.840 },
          { lat: -2.035, lng: 105.905 },
          { lat: -2.075, lng: 105.905 },
          { lat: -2.075, lng: 105.840 },
        ],
      },
      {
        risk_zone_id: 4,
        zone_name: 'Area Bekas Tambang Air Anyir',
        zone_type: 'CRIME',
        risk_level: 'MEDIUM',
        boundary: [
          { lat: -2.015, lng: 106.128 },
          { lat: -2.015, lng: 106.156 },
          { lat: -2.042, lng: 106.156 },
          { lat: -2.042, lng: 106.128 },
        ],
      },
    ],
    // 3 Mobil Simulasi Aktif Distribusi RESA
    vehicles: [
      {
        vehicle_id: 1,
        license_plate: 'BN 8124 PA',
        vehicle_type: 'BOX_TRUCK',
        status: 'ON_TRIP',
      },
      {
        vehicle_id: 2,
        license_plate: 'BN 8390 QA',
        vehicle_type: 'VAN',
        status: 'ON_TRIP',
      },
      {
        vehicle_id: 3,
        license_plate: 'BN 8512 RA',
        vehicle_type: 'PICKUP',
        status: 'ON_TRIP',
      },
    ],
    trips: [
      {
        trip_id: 1,
        vehicle_id: 1,
        driver_id: 2, // Budi Santoso
        depot_id: 1,
        planned_route: ROUTE_PKP_SUNGAILIAT,
        route_corridor: generateCorridorPolygon(ROUTE_PKP_SUNGAILIAT, 1100),
        start_time: minutesAgo(42),
        end_time: null,
        status: 'ON_GOING',
        created_at: minutesAgo(95),
      },
      {
        trip_id: 2,
        vehicle_id: 2,
        driver_id: 3, // Agus Pratama
        depot_id: 1,
        planned_route: ROUTE_PKP_MUNTOK,
        route_corridor: generateCorridorPolygon(ROUTE_PKP_MUNTOK, 1400),
        start_time: minutesAgo(65),
        end_time: null,
        status: 'ON_GOING',
        created_at: minutesAgo(120),
      },
      {
        trip_id: 3,
        vehicle_id: 3,
        driver_id: 4, // Dedi Kurniawan
        depot_id: 2,
        planned_route: ROUTE_SUNGAILIAT_LOCAL,
        route_corridor: generateCorridorPolygon(ROUTE_SUNGAILIAT_LOCAL, 950),
        start_time: minutesAgo(28),
        end_time: null,
        status: 'ON_GOING',
        created_at: minutesAgo(50),
      },
    ],
    deliveries: [
      // Trip #1 (Budi): Merawang -> Pemali -> Sungailiat
      {
        delivery_id: 1,
        trip_id: 1,
        customer_id: 1,
        stop_order: 1,
        tracking_token: 'RESA2026PKP001A9B8C7D6E5F4012345',
        status: 'DELIVERED',
        pod_location: { lat: -2.0430, lng: 106.1105 },
        pod_photo_url: '/uploads/pod/sample-pod-1.svg',
        delivered_at: minutesAgo(20),
      },
      {
        delivery_id: 2,
        trip_id: 1,
        customer_id: 2,
        stop_order: 2,
        tracking_token: 'RESA2026PKP002F1E2D3C4B5A6098765',
        status: 'ON_THE_WAY',
        pod_location: null,
        pod_photo_url: null,
        delivered_at: null,
      },
      {
        delivery_id: 3,
        trip_id: 1,
        customer_id: 3,
        stop_order: 3,
        tracking_token: 'RESA2026SGL003778899AABBCCDDEEFF',
        status: 'PENDING',
        pod_location: null,
        pod_photo_url: null,
        delivered_at: null,
      },
      // Trip #2 (Agus): Kelapa -> Muntok
      {
        delivery_id: 4,
        trip_id: 2,
        customer_id: 4,
        stop_order: 1,
        tracking_token: 'RESA2026KLP004112233445566778899',
        status: 'ON_THE_WAY',
        pod_location: null,
        pod_photo_url: null,
        delivered_at: null,
      },
      {
        delivery_id: 5,
        trip_id: 2,
        customer_id: 5,
        stop_order: 2,
        tracking_token: 'RESA2026MTK005AABBCCDD1122334455',
        status: 'PENDING',
        pod_location: null,
        pod_photo_url: null,
        delivered_at: null,
      },
      // Trip #3 (Dedi): Sungailiat -> Pemali
      {
        delivery_id: 6,
        trip_id: 3,
        customer_id: 3,
        stop_order: 1,
        tracking_token: 'RESA2026SGL006998877665544332211',
        status: 'DELIVERED',
        pod_location: { lat: -1.8520, lng: 106.1225 },
        pod_photo_url: '/uploads/pod/sample-pod-6.svg',
        delivered_at: minutesAgo(14),
      },
      {
        delivery_id: 7,
        trip_id: 3,
        customer_id: 2,
        stop_order: 2,
        tracking_token: 'RESA2026PML0075544332211AABBCCDD',
        status: 'ON_THE_WAY',
        pod_location: null,
        pod_photo_url: null,
        delivered_at: null,
      },
    ],
    // Initial GPS breadcrumb trails for all 3 vehicles
    gps_logs: [
      {
        log_id: 1,
        trip_id: 1,
        vehicle_id: 1,
        location: { lat: -2.1316, lng: 106.1169 },
        speed: 40,
        recorded_at: minutesAgo(38),
      },
      {
        log_id: 2,
        trip_id: 1,
        vehicle_id: 1,
        location: { lat: -2.0842, lng: 106.1095 },
        speed: 49,
        recorded_at: minutesAgo(28),
      },
      {
        log_id: 3,
        trip_id: 1,
        vehicle_id: 1,
        location: { lat: -2.0430, lng: 106.1105 },
        speed: 12,
        recorded_at: minutesAgo(20),
      },
      {
        log_id: 4,
        trip_id: 1,
        vehicle_id: 1,
        location: { lat: -2.0010, lng: 106.1128 },
        speed: 52,
        recorded_at: minutesAgo(2),
      },
      {
        log_id: 5,
        trip_id: 2,
        vehicle_id: 2,
        location: { lat: -2.1316, lng: 106.1169 },
        speed: 44,
        recorded_at: minutesAgo(55),
      },
      {
        log_id: 6,
        trip_id: 2,
        vehicle_id: 2,
        location: { lat: -2.1090, lng: 105.9950 },
        speed: 55,
        recorded_at: minutesAgo(32),
      },
      {
        log_id: 7,
        trip_id: 2,
        vehicle_id: 2,
        location: { lat: -2.0880, lng: 105.8850 },
        speed: 58,
        recorded_at: minutesAgo(2),
      },
      {
        log_id: 8,
        trip_id: 3,
        vehicle_id: 3,
        location: { lat: -1.8562, lng: 106.1185 },
        speed: 35,
        recorded_at: minutesAgo(22),
      },
      {
        log_id: 9,
        trip_id: 3,
        vehicle_id: 3,
        location: { lat: -1.8520, lng: 106.1225 },
        speed: 10,
        recorded_at: minutesAgo(14),
      },
      {
        log_id: 10,
        trip_id: 3,
        vehicle_id: 3,
        location: { lat: -1.8940, lng: 106.1168 },
        speed: 44,
        recorded_at: minutesAgo(2),
      },
    ],
    alerts: [
      {
        alert_id: 1,
        trip_id: 2,
        vehicle_id: 2,
        alert_type: 'RISK_ZONE',
        location: { lat: -2.0550, lng: 105.8750 },
        created_at: minutesAgo(18),
        status: 'CHECKED',
        notes: 'Kendaraan melintasi Jalur Sepi Hutan Kayu Besi sesuai rute utama.',
      },
      {
        alert_id: 2,
        trip_id: 1,
        vehicle_id: 1,
        alert_type: 'UNAUTHORIZED_STOP',
        location: { lat: -2.0620, lng: 106.1100 },
        created_at: minutesAgo(28),
        status: 'FALSE_ALARM',
        notes: 'Kendaraan berhenti karena kemacetan perbaikan jalan.',
      },
    ],
    next_ids: {
      user_id: 5,
      depot_id: 4,
      customer_id: 6,
      area_id: 2,
      risk_zone_id: 5,
      vehicle_id: 4,
      trip_id: 4,
      delivery_id: 8,
      log_id: 11,
      alert_id: 3,
    },
  };
}
