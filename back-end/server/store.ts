import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type {
  Alert,
  AlertStatus,
  AlertType,
  Customer,
  Delivery,
  DeliveryStatus,
  Depot,
  GpsLog,
  LatLng,
  ResaDatabase,
  RiskZone,
  ServiceArea,
  Trip,
  TripStatus,
  User,
  Vehicle,
} from '../../shared/types/resa.ts';
import {
  distanceToPolylineMeters,
  generateCirclePolygon,
  generateCorridorPolygon,
  pointInMultiPolygon,
  pointInPolygon,
} from './geo.ts';
import { createSeedDatabase } from './seed.ts';
import { MysqlResaRepository } from './mysql-repository.ts';

export function generateTrackingToken(): string {
  return `RESA${crypto.randomBytes(14).toString('hex').toUpperCase()}`.slice(0, 32);
}

export class ResaStore {
  private db: ResaDatabase;
  private alertCooldown = new Map<string, number>();
  private repository: MysqlResaRepository;

  private constructor(db: ResaDatabase, repository: MysqlResaRepository) {
    this.db = db;
    this.repository = repository;
  }

  public static async create(repository: MysqlResaRepository): Promise<ResaStore> {
    let db = await repository.load();
    if (!db) {
      db = await ResaStore.loadLegacyDatabase() ?? createSeedDatabase();
      await repository.save(db);
    }
    return new ResaStore(db, repository);
  }

  private static async loadLegacyDatabase(): Promise<ResaDatabase | null> {
    try {
      const contents = await readFile(new URL('../../data/resa_db.json', import.meta.url), 'utf8');
      const parsed: unknown = JSON.parse(contents);
      if (typeof parsed !== 'object' || parsed === null) {
        throw new Error('Format data/resa_db.json tidak valid untuk migrasi ke MySQL.');
      }
      const data = parsed as Record<string, unknown>;
      const arrayFields = [
        'users', 'depots', 'customers', 'service_areas', 'risk_zones',
        'vehicles', 'trips', 'deliveries', 'gps_logs', 'alerts',
      ];
      const idFields = [
        'user_id', 'depot_id', 'customer_id', 'area_id', 'risk_zone_id',
        'vehicle_id', 'trip_id', 'delivery_id', 'log_id', 'alert_id',
      ];
      const nextIds = data.next_ids;
      if (
        arrayFields.some((field) => !Array.isArray(data[field])) ||
        typeof nextIds !== 'object' ||
        nextIds === null ||
        idFields.some((field) => typeof (nextIds as Record<string, unknown>)[field] !== 'number')
      ) {
        throw new Error('Format data/resa_db.json tidak valid untuk migrasi ke MySQL.');
      }
      return parsed as ResaDatabase;
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') {
        return null;
      }
      throw error;
    }
  }

  private async persist(): Promise<void> {
    await this.repository.save(this.db);
  }

  public getSnapshot(): ResaDatabase {
    return this.db;
  }

  public async resetToSeed(): Promise<ResaDatabase> {
    this.db = createSeedDatabase();
    this.alertCooldown.clear();
    await this.repository.reset(this.db);
    return this.db;
  }

  // --- AUTH ---
  public authenticate(identifier: string, password: string): User | null {
    const clean = identifier.trim();
    const cleanLower = clean.toLowerCase();
    if (!clean) return null;

    // Match by exact phone number, full name (case-insensitive), or unique first name (e.g., "budi", "agus", "dedi")
    let user =
      this.db.users.find((u) => u.phone_number === clean) ||
      this.db.users.find((u) => u.full_name.trim().toLowerCase() === cleanLower) ||
      null;

    if (!user) {
      const firstNameMatches = this.db.users.filter(
        (u) => (u.full_name.trim().split(/\s+/)[0] || '').toLowerCase() === cleanLower
      );
      if (firstNameMatches.length === 1) {
        user = firstNameMatches[0];
      }
    }

    if (!user) return null;
    if (!user.password || user.password !== password) return null;
    return user;
  }

  // --- USERS ---
  public async createUser(data: Omit<User, 'user_id' | 'created_at'>): Promise<User> {
    const exists = this.db.users.some((u) => u.phone_number === data.phone_number.trim());
    if (exists) {
      throw new Error('Nomor telepon sudah terdaftar.');
    }
    const user: User = {
      user_id: this.db.next_ids.user_id++,
      full_name: data.full_name.trim(),
      phone_number: data.phone_number.trim(),
      password: data.password || '123',
      role: data.role,
      created_at: new Date().toISOString(),
    };
    this.db.users.push(user);
    await this.persist();
    return user;
  }

  public async updateUser(id: number, data: Partial<User>): Promise<User> {
    const user = this.db.users.find((u) => u.user_id === id);
    if (!user) throw new Error('Pengguna tidak ditemukan.');
    if (data.phone_number && data.phone_number !== user.phone_number) {
      const dup = this.db.users.some(
        (u) => u.user_id !== id && u.phone_number === data.phone_number
      );
      if (dup) throw new Error('Nomor telepon sudah dipakai pengguna lain.');
    }
    Object.assign(user, {
      ...(data.full_name !== undefined ? { full_name: data.full_name.trim() } : {}),
      ...(data.phone_number !== undefined ? { phone_number: data.phone_number.trim() } : {}),
      ...(data.password && data.password.trim() ? { password: data.password.trim() } : {}),
      ...(data.role !== undefined ? { role: data.role } : {}),
    });
    await this.persist();
    return user;
  }

  public async deleteUser(id: number): Promise<void> {
    const usedInTrip = this.db.trips.some((t) => t.driver_id === id);
    if (usedInTrip) {
      throw new Error('Pengguna masih terhubung dengan data trip sebagai driver.');
    }
    this.db.users = this.db.users.filter((u) => u.user_id !== id);
    await this.persist();
  }

  // --- VEHICLES ---
  public async createVehicle(data: Omit<Vehicle, 'vehicle_id'>): Promise<Vehicle> {
    const plate = data.license_plate.trim().toUpperCase();
    if (this.db.vehicles.some((v) => v.license_plate === plate)) {
      throw new Error('Nomor plat kendaraan sudah terdaftar.');
    }
    const vehicle: Vehicle = {
      vehicle_id: this.db.next_ids.vehicle_id++,
      license_plate: plate,
      vehicle_type: data.vehicle_type,
      status: data.status || 'AVAILABLE',
    };
    this.db.vehicles.push(vehicle);
    await this.persist();
    return vehicle;
  }

  public async updateVehicle(id: number, data: Partial<Vehicle>): Promise<Vehicle> {
    const vehicle = this.db.vehicles.find((v) => v.vehicle_id === id);
    if (!vehicle) throw new Error('Kendaraan tidak ditemukan.');
    Object.assign(vehicle, {
      ...(data.license_plate !== undefined
        ? { license_plate: data.license_plate.trim().toUpperCase() }
        : {}),
      ...(data.vehicle_type !== undefined ? { vehicle_type: data.vehicle_type } : {}),
      ...(data.status !== undefined ? { status: data.status } : {}),
    });
    await this.persist();
    return vehicle;
  }

  public async deleteVehicle(id: number): Promise<void> {
    const used = this.db.trips.some((t) => t.vehicle_id === id);
    if (used) throw new Error('Kendaraan memiliki riwayat trip dan tidak dapat dihapus.');
    this.db.vehicles = this.db.vehicles.filter((v) => v.vehicle_id !== id);
    await this.persist();
  }

  // --- DEPOTS ---
  public async createDepot(data: Omit<Depot, 'depot_id'>): Promise<Depot> {
    const depot: Depot = {
      depot_id: this.db.next_ids.depot_id++,
      depot_name: data.depot_name.trim(),
      address: data.address.trim(),
      location: data.location,
    };
    this.db.depots.push(depot);
    await this.persist();
    return depot;
  }

  public async updateDepot(id: number, data: Partial<Depot>): Promise<Depot> {
    const depot = this.db.depots.find((d) => d.depot_id === id);
    if (!depot) throw new Error('Depot tidak ditemukan.');
    Object.assign(depot, data);
    await this.persist();
    return depot;
  }

  public async deleteDepot(id: number): Promise<void> {
    if (this.db.trips.some((t) => t.depot_id === id)) {
      throw new Error('Depot masih digunakan dalam data trip.');
    }
    this.db.depots = this.db.depots.filter((d) => d.depot_id !== id);
    await this.persist();
  }

  // --- CUSTOMERS ---
  public async createCustomer(
    data: Omit<Customer, 'customer_id' | 'geofence'> & { geofence_radius_m?: number; geofence?: LatLng[] }
  ): Promise<Customer> {
    const geofence =
      data.geofence && data.geofence.length >= 3
        ? data.geofence
        : generateCirclePolygon(data.location, data.geofence_radius_m || 300);

    const customer: Customer = {
      customer_id: this.db.next_ids.customer_id++,
      user_id: data.user_id ?? null,
      store_name: data.store_name.trim(),
      address: data.address.trim(),
      location: data.location,
      geofence,
    };
    this.db.customers.push(customer);
    await this.persist();
    return customer;
  }

  public async updateCustomer(
    id: number,
    data: Partial<Customer> & { geofence_radius_m?: number }
  ): Promise<Customer> {
    const customer = this.db.customers.find((c) => c.customer_id === id);
    if (!customer) throw new Error('Customer tidak ditemukan.');
    const nextLocation = data.location ?? customer.location;
    const nextGeofence =
      data.geofence && data.geofence.length >= 3
        ? data.geofence
        : data.geofence_radius_m
          ? generateCirclePolygon(nextLocation, data.geofence_radius_m)
          : data.location
            ? generateCirclePolygon(nextLocation, 300)
            : customer.geofence;

    Object.assign(customer, {
      ...(data.user_id !== undefined ? { user_id: data.user_id } : {}),
      ...(data.store_name !== undefined ? { store_name: data.store_name.trim() } : {}),
      ...(data.address !== undefined ? { address: data.address.trim() } : {}),
      location: nextLocation,
      geofence: nextGeofence,
    });
    await this.persist();
    return customer;
  }

  public async deleteCustomer(id: number): Promise<void> {
    if (this.db.deliveries.some((d) => d.customer_id === id)) {
      throw new Error('Customer masih terhubung dengan riwayat pengiriman.');
    }
    this.db.customers = this.db.customers.filter((c) => c.customer_id !== id);
    await this.persist();
  }

  // --- RISK ZONES ---
  public async createRiskZone(data: Omit<RiskZone, 'risk_zone_id'>): Promise<RiskZone> {
    const rz: RiskZone = {
      risk_zone_id: this.db.next_ids.risk_zone_id++,
      zone_name: data.zone_name.trim(),
      zone_type: data.zone_type,
      risk_level: data.risk_level,
      boundary: data.boundary,
    };
    this.db.risk_zones.push(rz);
    await this.persist();
    return rz;
  }

  public async updateRiskZone(id: number, data: Partial<RiskZone>): Promise<RiskZone> {
    const rz = this.db.risk_zones.find((r) => r.risk_zone_id === id);
    if (!rz) throw new Error('Risk zone tidak ditemukan.');
    Object.assign(rz, data);
    await this.persist();
    return rz;
  }

  public async deleteRiskZone(id: number): Promise<void> {
    this.db.risk_zones = this.db.risk_zones.filter((r) => r.risk_zone_id !== id);
    await this.persist();
  }

  // --- SERVICE AREAS ---
  public async createServiceArea(data: Omit<ServiceArea, 'area_id'>): Promise<ServiceArea> {
    const area: ServiceArea = {
      area_id: this.db.next_ids.area_id++,
      area_name: data.area_name.trim(),
      boundary: data.boundary,
    };
    this.db.service_areas.push(area);
    await this.persist();
    return area;
  }

  public async updateServiceArea(id: number, data: Partial<ServiceArea>): Promise<ServiceArea> {
    const area = this.db.service_areas.find((a) => a.area_id === id);
    if (!area) throw new Error('Service area tidak ditemukan.');
    Object.assign(area, data);
    await this.persist();
    return area;
  }

  public async deleteServiceArea(id: number): Promise<void> {
    this.db.service_areas = this.db.service_areas.filter((a) => a.area_id !== id);
    await this.persist();
  }

  // --- TRIPS & DELIVERIES ---
  public async createTrip(input: {
    vehicle_id: number;
    driver_id: number;
    depot_id: number;
    customer_ids: number[];
    corridor_width_m?: number;
  }): Promise<{ trip: Trip; deliveries: Delivery[]; vehicle: Vehicle }> {
    const vehicle = this.db.vehicles.find((v) => v.vehicle_id === input.vehicle_id);
    if (!vehicle) throw new Error('Kendaraan tidak ditemukan.');
    if (vehicle.status !== 'AVAILABLE') {
      throw new Error(`Kendaraan ${vehicle.license_plate} tidak dalam status AVAILABLE.`);
    }
    const busyVehicleTrip = this.db.trips.find(
      (t) =>
        t.vehicle_id === vehicle.vehicle_id &&
        (t.status === 'ON_GOING' || t.status === 'PLANNED')
    );
    if (busyVehicleTrip) {
      throw new Error(
        `Kendaraan ${vehicle.license_plate} sudah terjadwal pada Trip #${busyVehicleTrip.trip_id}.`
      );
    }

    const driver = this.db.users.find(
      (u) => u.user_id === input.driver_id && u.role === 'DRIVER'
    );
    if (!driver) throw new Error('Driver tidak valid.');
    const busyDriverTrip = this.db.trips.find(
      (t) =>
        t.driver_id === driver.user_id &&
        (t.status === 'ON_GOING' || t.status === 'PLANNED')
    );
    if (busyDriverTrip) {
      throw new Error(
        `Driver ${driver.full_name} masih bertugas pada Trip #${busyDriverTrip.trip_id}.`
      );
    }

    const depot = this.db.depots.find((d) => d.depot_id === input.depot_id);
    if (!depot) throw new Error('Depot asal tidak ditemukan.');

    if (!input.customer_ids || input.customer_ids.length === 0) {
      throw new Error('Pilih minimal 1 customer tujuan.');
    }

    const selectedCustomers = input.customer_ids.map((cid) => {
      const c = this.db.customers.find((cust) => cust.customer_id === cid);
      if (!c) throw new Error(`Customer ID ${cid} tidak ditemukan.`);
      return c;
    });

    // Build planned_route from depot through each customer with intermediate midpoint for smooth movement
    const planned_route: LatLng[] = [depot.location];
    for (const c of selectedCustomers) {
      const prev = planned_route[planned_route.length - 1];
      planned_route.push({
        lat: Number(((prev.lat + c.location.lat) / 2).toFixed(6)),
        lng: Number(((prev.lng + c.location.lng) / 2).toFixed(6)),
      });
      planned_route.push(c.location);
    }

    const route_corridor = generateCorridorPolygon(
      planned_route,
      input.corridor_width_m || 1100
    );

    const trip: Trip = {
      trip_id: this.db.next_ids.trip_id++,
      vehicle_id: vehicle.vehicle_id,
      driver_id: driver.user_id,
      depot_id: depot.depot_id,
      planned_route,
      route_corridor,
      start_time: null,
      end_time: null,
      status: 'PLANNED',
      created_at: new Date().toISOString(),
    };
    this.db.trips.unshift(trip);

    const createdDeliveries: Delivery[] = selectedCustomers.map((c, idx) => {
      const deliv: Delivery = {
        delivery_id: this.db.next_ids.delivery_id++,
        trip_id: trip.trip_id,
        customer_id: c.customer_id,
        stop_order: idx + 1,
        tracking_token: generateTrackingToken(),
        status: 'PENDING',
        pod_location: null,
        pod_photo_url: null,
        delivered_at: null,
      };
      this.db.deliveries.push(deliv);
      return deliv;
    });

    await this.persist();
    return { trip, deliveries: createdDeliveries, vehicle };
  }

  public async updateTripStatus(
    tripId: number,
    nextStatus: TripStatus
  ): Promise<{ trip: Trip; vehicle: Vehicle; deliveries: Delivery[] }> {
    const trip = this.db.trips.find((t) => t.trip_id === tripId);
    if (!trip) throw new Error('Trip tidak ditemukan.');
    const vehicle = this.db.vehicles.find((v) => v.vehicle_id === trip.vehicle_id);
    if (!vehicle) throw new Error('Kendaraan trip tidak ditemukan.');

    const tripDeliveries = this.db.deliveries
      .filter((d) => d.trip_id === tripId)
      .sort((a, b) => a.stop_order - b.stop_order);

    if (nextStatus === 'COMPLETED') {
      const hasUnfinished = tripDeliveries.some(
        (d) => d.status === 'PENDING' || d.status === 'ON_THE_WAY'
      );
      if (hasUnfinished) {
        throw new Error(
          'Masih ada tujuan pengiriman yang belum selesai. Selesaikan POD (Foto Serah Tangan) atau tandai Gagal terlebih dahulu.'
        );
      }
    }

    trip.status = nextStatus;

    if (nextStatus === 'ON_GOING') {
      if (!trip.start_time) trip.start_time = new Date().toISOString();
      vehicle.status = 'ON_TRIP';
      const firstPending = tripDeliveries.find((d) => d.status === 'PENDING');
      if (firstPending && !tripDeliveries.some((d) => d.status === 'ON_THE_WAY')) {
        firstPending.status = 'ON_THE_WAY';
      }
    } else if (nextStatus === 'COMPLETED') {
      trip.end_time = new Date().toISOString();
      vehicle.status = 'AVAILABLE';
    } else if (nextStatus === 'CANCELLED') {
      trip.end_time = new Date().toISOString();
      vehicle.status = 'AVAILABLE';
      for (const d of tripDeliveries) {
        if (d.status === 'PENDING' || d.status === 'ON_THE_WAY') {
          d.status = 'FAILED';
          d.delivered_at = new Date().toISOString();
        }
      }
    }

    await this.persist();
    return { trip, vehicle, deliveries: tripDeliveries };
  }

  public async updateDeliveryStatus(
    deliveryId: number,
    status: DeliveryStatus,
    podLocation?: LatLng | null,
    podPhotoUrl?: string | null
  ): Promise<{ delivery: Delivery; trip: Trip; vehicle: Vehicle; deliveries: Delivery[] }> {
    const delivery = this.db.deliveries.find((d) => d.delivery_id === deliveryId);
    if (!delivery) throw new Error('Delivery tidak ditemukan.');

    const trip = this.db.trips.find((t) => t.trip_id === delivery.trip_id);
    if (!trip) throw new Error('Trip terkait tidak ditemukan.');

    const vehicle = this.db.vehicles.find((v) => v.vehicle_id === trip.vehicle_id);
    if (!vehicle) throw new Error('Kendaraan terkait tidak ditemukan.');

    if (status === 'DELIVERED') {
      const resolvedPhoto = podPhotoUrl || delivery.pod_photo_url || null;
      if (!resolvedPhoto) {
        throw new Error(
          'Foto Bukti Serah Tangan wajib diambil sebelum menandai pengiriman terkirim.'
        );
      }
      const customer = this.db.customers.find((c) => c.customer_id === delivery.customer_id);
      const latestLog = [...this.db.gps_logs]
        .reverse()
        .find((g) => g.vehicle_id === vehicle.vehicle_id);
      delivery.status = status;
      delivery.pod_location = podLocation || latestLog?.location || customer?.location || null;
      delivery.pod_photo_url = resolvedPhoto;
      delivery.delivered_at = new Date().toISOString();
    } else {
      delivery.status = status;
      if (status === 'FAILED') {
        delivery.delivered_at = new Date().toISOString();
      }
    }

    // Advance next stop to ON_THE_WAY or complete trip if all done
    const tripDeliveries = this.db.deliveries
      .filter((d) => d.trip_id === trip.trip_id)
      .sort((a, b) => a.stop_order - b.stop_order);

    const hasRemaining = tripDeliveries.some(
      (d) => d.status === 'PENDING' || d.status === 'ON_THE_WAY'
    );

    if (!hasRemaining && trip.status === 'ON_GOING') {
      trip.status = 'COMPLETED';
      trip.end_time = new Date().toISOString();
      vehicle.status = 'AVAILABLE';
    } else if (
      (status === 'DELIVERED' || status === 'FAILED') &&
      !tripDeliveries.some((d) => d.status === 'ON_THE_WAY')
    ) {
      const nextPending = tripDeliveries.find((d) => d.status === 'PENDING');
      if (nextPending) {
        nextPending.status = 'ON_THE_WAY';
      }
    }

    await this.persist();
    return { delivery, trip, vehicle, deliveries: tripDeliveries };
  }

  // --- ALERTS ---
  public async updateAlertStatus(
    alertId: number,
    status: AlertStatus,
    notes?: string
  ): Promise<Alert> {
    const alert = this.db.alerts.find((a) => a.alert_id === alertId);
    if (!alert) throw new Error('Alert tidak ditemukan.');
    alert.status = status;
    if (notes !== undefined) alert.notes = notes;
    await this.persist();
    return alert;
  }

  public async createAlertIfNotCooledDown(
    vehicleId: number,
    tripId: number | null,
    alertType: AlertType,
    location: LatLng,
    notes?: string,
    cooldownMs = 20000
  ): Promise<Alert | null> {
    const alert = this.addAlertIfNotCooledDown(
      vehicleId,
      tripId,
      alertType,
      location,
      notes,
      cooldownMs
    );
    if (alert) await this.persist();
    return alert;
  }

  private addAlertIfNotCooledDown(
    vehicleId: number,
    tripId: number | null,
    alertType: AlertType,
    location: LatLng,
    notes?: string,
    cooldownMs = 45000
  ): Alert | null {
    // Prevent flooding duplicate unhandled NEW alerts for the same vehicle & alert type
    const hasOpenNewDuplicate = this.db.alerts.some(
      (a) =>
        a.vehicle_id === vehicleId &&
        a.alert_type === alertType &&
        a.status === 'NEW'
    );
    if (hasOpenNewDuplicate) return null;

    const key = `${vehicleId}:${alertType}`;
    const last = this.alertCooldown.get(key) || 0;
    const now = Date.now();
    if (now - last < cooldownMs) return null;

    this.alertCooldown.set(key, now);
    const alert: Alert = {
      alert_id: this.db.next_ids.alert_id++,
      trip_id: tripId,
      vehicle_id: vehicleId,
      alert_type: alertType,
      location,
      created_at: new Date().toISOString(),
      status: 'NEW',
      notes,
    };
    this.db.alerts.unshift(alert);
    // Keep alerts bounded cleanly
    if (this.db.alerts.length > 200) {
      this.db.alerts = this.db.alerts.slice(0, 200);
    }
    return alert;
  }

  // --- GPS LOG & SPATIAL RULE ENGINE ---
  public async recordGpsLog(input: {
    vehicle_id: number;
    trip_id: number | null;
    location: LatLng;
    speed: number;
    isStoppedOutside?: boolean;
  }): Promise<{ log: GpsLog; newAlerts: Alert[] }> {
    const log: GpsLog = {
      log_id: this.db.next_ids.log_id++,
      trip_id: input.trip_id,
      vehicle_id: input.vehicle_id,
      location: input.location,
      speed: Number(input.speed.toFixed(2)),
      recorded_at: new Date().toISOString(),
    };

    this.db.gps_logs.push(log);
    if (this.db.gps_logs.length > 500) {
      const latestByVehicle = new Map<number, GpsLog>();
      for (const item of this.db.gps_logs) {
        latestByVehicle.set(item.vehicle_id, item);
      }
      const recent = this.db.gps_logs.slice(-500);
      const recentIds = new Set(recent.map((g) => g.log_id));
      const preserved = [...latestByVehicle.values()].filter((g) => !recentIds.has(g.log_id));
      this.db.gps_logs = [...preserved, ...recent].sort((a, b) => a.log_id - b.log_id);
    }

    const newAlerts: Alert[] = [];

    // 1. Check Service Area (OUT_OF_AREA)
    if (this.db.service_areas.length > 0) {
      const insideAnyServiceArea = this.db.service_areas.some((area) =>
        pointInMultiPolygon(input.location, area.boundary)
      );
      if (!insideAnyServiceArea) {
        const a = this.addAlertIfNotCooledDown(
          input.vehicle_id,
          input.trip_id,
          'OUT_OF_AREA',
          input.location,
          'Kendaraan keluar dari batas wilayah operasional Pulau Bangka.'
        );
        if (a) newAlerts.push(a);
      }
    }

    // 2. Check Risk Zones (PORT_ENTRY / RISK_ZONE)
    for (const rz of this.db.risk_zones) {
      if (pointInPolygon(input.location, rz.boundary)) {
        const type: AlertType = rz.zone_type === 'PORT' ? 'PORT_ENTRY' : 'RISK_ZONE';
        const a = this.addAlertIfNotCooledDown(
          input.vehicle_id,
          input.trip_id,
          type,
          input.location,
          `Kendaraan terdeteksi memasuki zona ${rz.zone_name} (${rz.risk_level}).`
        );
        if (a) newAlerts.push(a);
      }
    }

    // 3. Check Trip Route Corridor (OFF_ROUTE)
    if (input.trip_id !== null) {
      const trip = this.db.trips.find((t) => t.trip_id === input.trip_id);
      if (trip && trip.status === 'ON_GOING') {
        const inCorridor =
          trip.route_corridor.length >= 3
            ? pointInPolygon(input.location, trip.route_corridor)
            : distanceToPolylineMeters(input.location, trip.planned_route) <= 1200;

        if (!inCorridor) {
          const a = this.addAlertIfNotCooledDown(
            input.vehicle_id,
            input.trip_id,
            'OFF_ROUTE',
            input.location,
            'Kendaraan keluar dari koridor rute yang direncanakan.'
          );
          if (a) newAlerts.push(a);
        }
      }
    }

    // 4. Check Unauthorized Stop (speed == 0 outside any customer geofence or depot)
    if (input.speed <= 1 && input.isStoppedOutside) {
      const inCustomerGeofence = this.db.customers.some((c) =>
        pointInPolygon(input.location, c.geofence)
      );
      if (!inCustomerGeofence) {
        const a = this.addAlertIfNotCooledDown(
          input.vehicle_id,
          input.trip_id,
          'UNAUTHORIZED_STOP',
          input.location,
          'Kendaraan berhenti cukup lama di luar geofence pelanggan resmi.'
        );
        if (a) newAlerts.push(a);
      }
    }

    await this.persist();
    return { log, newAlerts };
  }
}
