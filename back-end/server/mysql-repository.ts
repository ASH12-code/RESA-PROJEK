import mysql, { type Pool, type PoolConnection, type RowDataPacket } from 'mysql2/promise';
import type {
  Alert,
  Customer,
  Depot,
  GpsLog,
  LatLng,
  ResaDatabase,
  RiskZone,
  ServiceArea,
  Trip,
  User,
  Vehicle,
  Delivery,
} from '../../shared/types/resa.ts';

type JsonGeometry = { type: string; coordinates: unknown };
type ResaRow = User | Depot | Customer | ServiceArea | RiskZone | Vehicle | Trip | Delivery | GpsLog | Alert;

const TABLES = [
  'users',
  'depots',
  'customers',
  'service_areas',
  'risk_zones',
  'vehicles',
  'trips',
  'deliveries',
  'gps_logs',
  'alerts',
] as const;

const ID_FIELDS = {
  users: 'user_id',
  depots: 'depot_id',
  customers: 'customer_id',
  service_areas: 'area_id',
  risk_zones: 'risk_zone_id',
  vehicles: 'vehicle_id',
  trips: 'trip_id',
  deliveries: 'delivery_id',
  gps_logs: 'log_id',
  alerts: 'alert_id',
} as const;

function toLatLng([lng, lat]: number[]): LatLng {
  return { lat: Number(lat), lng: Number(lng) };
}

function coordinatePair(value: unknown): number[] {
  if (
    !Array.isArray(value) ||
    value.length < 2 ||
    typeof value[0] !== 'number' ||
    typeof value[1] !== 'number'
  ) {
    throw new Error('Koordinat geometri MySQL tidak valid.');
  }
  return [value[0], value[1]];
}

function coordinateRing(value: unknown): LatLng[] {
  if (!Array.isArray(value)) throw new Error('Batas geometri MySQL tidak valid.');
  return value.map((coordinate) => toLatLng(coordinatePair(coordinate)));
}

function geometry(value: string | JsonGeometry): JsonGeometry {
  return (typeof value === 'string' ? JSON.parse(value) : value) as JsonGeometry;
}

function polygonCoordinates(value: string | JsonGeometry): LatLng[][] {
  const parsed = geometry(value);
  if (!Array.isArray(parsed.coordinates)) {
    throw new Error('Geometri polygon MySQL tidak memiliki koordinat.');
  }
  if (parsed.type === 'MultiPolygon') {
    return parsed.coordinates.map((polygon) => {
      if (!Array.isArray(polygon) || !polygon[0]) {
        throw new Error('Geometri multipolygon MySQL tidak valid.');
      }
      return coordinateRing(polygon[0]);
    });
  }
  return parsed.coordinates.map(coordinateRing);
}

function pointCoordinates(value: string | JsonGeometry): LatLng {
  return toLatLng(coordinatePair(geometry(value).coordinates));
}

function lineCoordinates(value: string | JsonGeometry): LatLng[] {
  return coordinateRing(geometry(value).coordinates);
}

function polygonRing(points: LatLng[]): string {
  if (points.length < 3) throw new Error('Batas area harus memiliki minimal 3 titik.');
  const closed = [...points, points[0]];
  return closed.map(({ lng, lat }) => `${lng} ${lat}`).join(', ');
}

function polygonWkt(points: LatLng[]): string {
  return `POLYGON((${polygonRing(points)}))`;
}

function multiPolygonWkt(rings: LatLng[][]): string {
  if (rings.length === 0) throw new Error('Wilayah layanan harus memiliki batas.');
  return `MULTIPOLYGON(${rings.map((ring) => `((${polygonRing(ring)}))`).join(', ')})`;
}

function pointWkt(location: LatLng | null): string | null {
  return location ? `POINT(${location.lng} ${location.lat})` : null;
}

function lineStringWkt(points: LatLng[]): string {
  if (points.length < 2) throw new Error('Rute trip harus memiliki minimal 2 titik.');
  return `LINESTRING(${points.map(({ lng, lat }) => `${lng} ${lat}`).join(', ')})`;
}

function dateValue(value: unknown): string {
  return value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString();
}

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function cloneDatabase(db: ResaDatabase): ResaDatabase {
  return JSON.parse(JSON.stringify(db)) as ResaDatabase;
}

export class MysqlResaRepository {
  private readonly pool: Pool;
  private saved: ResaDatabase | null = null;
  private saveQueue: Promise<void> = Promise.resolve();

  constructor() {
    this.pool = mysql.createPool({
      host: process.env.DB_HOST || '127.0.0.1',
      port: Number(process.env.DB_PORT) || 3306,
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'db_resa_distribusi',
      waitForConnections: true,
      connectionLimit: 10,
      timezone: 'Z',
    });
  }

  public async load(): Promise<ResaDatabase | null> {
    await this.ensureSchema();

    const [users] = await this.pool.query<RowDataPacket[]>(
      'SELECT user_id, full_name, phone_number, password, role, created_at FROM users ORDER BY user_id'
    );
    const [depots] = await this.pool.query<RowDataPacket[]>(
      'SELECT depot_id, depot_name, address, ST_AsGeoJSON(location) AS location FROM depots ORDER BY depot_id'
    );
    const [customers] = await this.pool.query<RowDataPacket[]>(
      'SELECT customer_id, user_id, store_name, address, ST_AsGeoJSON(location) AS location, ST_AsGeoJSON(geofence) AS geofence FROM customers ORDER BY customer_id'
    );
    const [areas] = await this.pool.query<RowDataPacket[]>(
      'SELECT area_id, area_name, ST_AsGeoJSON(boundary) AS boundary FROM service_areas ORDER BY area_id'
    );
    const [zones] = await this.pool.query<RowDataPacket[]>(
      'SELECT risk_zone_id, zone_name, zone_type, risk_level, ST_AsGeoJSON(boundary) AS boundary FROM risk_zones ORDER BY risk_zone_id'
    );
    const [vehicles] = await this.pool.query<RowDataPacket[]>(
      'SELECT vehicle_id, license_plate, vehicle_type, status FROM vehicles ORDER BY vehicle_id'
    );
    const [trips] = await this.pool.query<RowDataPacket[]>(
      'SELECT trip_id, vehicle_id, driver_id, depot_id, ST_AsGeoJSON(planned_route) AS planned_route, ST_AsGeoJSON(route_corridor) AS route_corridor, start_time, end_time, status, created_at FROM trips ORDER BY trip_id DESC'
    );
    const [deliveries] = await this.pool.query<RowDataPacket[]>(
      'SELECT delivery_id, trip_id, customer_id, stop_order, tracking_token, status, ST_AsGeoJSON(pod_location) AS pod_location, pod_photo_url, delivered_at FROM deliveries ORDER BY delivery_id'
    );
    const [gpsLogs] = await this.pool.query<RowDataPacket[]>(
      'SELECT log_id, trip_id, vehicle_id, ST_AsGeoJSON(location) AS location, speed, recorded_at FROM gps_logs ORDER BY log_id'
    );
    const [alerts] = await this.pool.query<RowDataPacket[]>(
      'SELECT alert_id, trip_id, vehicle_id, alert_type, ST_AsGeoJSON(location) AS location, created_at, status, notes FROM alerts ORDER BY alert_id DESC'
    );

    if (TABLES.every((table) => this.tableIsEmpty(table, {
      users, depots, customers, service_areas: areas, risk_zones: zones,
      vehicles, trips, deliveries, gps_logs: gpsLogs, alerts,
    }))) {
      this.saved = null;
      return null;
    }

    const db: ResaDatabase = {
      users: users.map((row) => ({
        user_id: Number(row.user_id),
        full_name: row.full_name,
        phone_number: row.phone_number,
        password: row.password || '123',
        role: row.role,
        created_at: dateValue(row.created_at),
      })),
      depots: depots.map((row) => ({
        depot_id: Number(row.depot_id),
        depot_name: row.depot_name,
        address: row.address || '',
        location: pointCoordinates(row.location),
      })),
      customers: customers.map((row) => ({
        customer_id: Number(row.customer_id),
        user_id: row.user_id === null ? null : Number(row.user_id),
        store_name: row.store_name,
        address: row.address || '',
        location: pointCoordinates(row.location),
        geofence: polygonCoordinates(row.geofence)[0] || [],
      })),
      service_areas: areas.map((row) => ({
        area_id: Number(row.area_id),
        area_name: row.area_name,
        boundary: polygonCoordinates(row.boundary),
      })),
      risk_zones: zones.map((row) => ({
        risk_zone_id: Number(row.risk_zone_id),
        zone_name: row.zone_name,
        zone_type: row.zone_type,
        risk_level: row.risk_level,
        boundary: polygonCoordinates(row.boundary)[0] || [],
      })),
      vehicles: vehicles.map((row) => ({
        vehicle_id: Number(row.vehicle_id),
        license_plate: row.license_plate,
        vehicle_type: row.vehicle_type,
        status: row.status,
      })),
      trips: trips.map((row) => ({
        trip_id: Number(row.trip_id),
        vehicle_id: Number(row.vehicle_id),
        driver_id: Number(row.driver_id),
        depot_id: Number(row.depot_id),
        planned_route: lineCoordinates(row.planned_route),
        route_corridor: polygonCoordinates(row.route_corridor)[0] || [],
        start_time: row.start_time ? dateValue(row.start_time) : null,
        end_time: row.end_time ? dateValue(row.end_time) : null,
        status: row.status,
        created_at: dateValue(row.created_at),
      })),
      deliveries: deliveries.map((row) => ({
        delivery_id: Number(row.delivery_id),
        trip_id: Number(row.trip_id),
        customer_id: Number(row.customer_id),
        stop_order: Number(row.stop_order),
        tracking_token: row.tracking_token,
        status: row.status,
        pod_location: row.pod_location
          ? pointCoordinates(row.pod_location)
          : null,
        pod_photo_url: row.pod_photo_url || null,
        delivered_at: row.delivered_at ? dateValue(row.delivered_at) : null,
      })),
      gps_logs: gpsLogs.map((row) => ({
        log_id: Number(row.log_id),
        trip_id: row.trip_id === null ? null : Number(row.trip_id),
        vehicle_id: Number(row.vehicle_id),
        location: pointCoordinates(row.location),
        speed: Number(row.speed),
        recorded_at: dateValue(row.recorded_at),
      })),
      alerts: alerts.map((row) => ({
        alert_id: Number(row.alert_id),
        trip_id: row.trip_id === null ? null : Number(row.trip_id),
        vehicle_id: Number(row.vehicle_id),
        alert_type: row.alert_type,
        location: pointCoordinates(row.location),
        created_at: dateValue(row.created_at),
        status: row.status,
        notes: row.notes || undefined,
      })),
      next_ids: {
        user_id: this.nextId(users, 'user_id'),
        depot_id: this.nextId(depots, 'depot_id'),
        customer_id: this.nextId(customers, 'customer_id'),
        area_id: this.nextId(areas, 'area_id'),
        risk_zone_id: this.nextId(zones, 'risk_zone_id'),
        vehicle_id: this.nextId(vehicles, 'vehicle_id'),
        trip_id: this.nextId(trips, 'trip_id'),
        delivery_id: this.nextId(deliveries, 'delivery_id'),
        log_id: this.nextId(gpsLogs, 'log_id'),
        alert_id: this.nextId(alerts, 'alert_id'),
      },
    };
    this.saved = cloneDatabase(db);
    return db;
  }

  public async save(db: ResaDatabase): Promise<void> {
    const snapshot = cloneDatabase(db);
    const operation = this.saveQueue.then(() => this.saveSnapshot(snapshot));
    this.saveQueue = operation.catch((error: unknown) => {
      console.error('Gagal menyimpan perubahan ke MySQL:', error);
    });
    return operation;
  }

  public async reset(db: ResaDatabase): Promise<void> {
    const snapshot = cloneDatabase(db);
    const operation = this.saveQueue.then(() => this.replaceSnapshot(snapshot));
    this.saveQueue = operation.catch((error: unknown) => {
      console.error('Gagal mereset data MySQL:', error);
    });
    return operation;
  }

  public async close(): Promise<void> {
    await this.saveQueue;
    await this.pool.end();
  }

  private async ensureSchema(): Promise<void> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      'SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()'
    );
    const available = new Set(rows.map((row) => String(row.TABLE_NAME)));
    const missing = TABLES.filter((table) => !available.has(table));
    if (missing.length > 0) {
      throw new Error(
        `Tabel MySQL belum tersedia (${missing.join(', ')}). Import skema SQL proyek ke database ${process.env.DB_NAME || 'db_resa_distribusi'} terlebih dahulu.`
      );
    }

    const [columns] = await this.pool.query<RowDataPacket[]>(
      'SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (?, ?, ?)',
      ['users', 'alerts', 'deliveries']
    );
    const existing = new Set(columns.map((row) => `${row.TABLE_NAME}.${row.COLUMN_NAME}`));
    if (!existing.has('users.password')) {
      await this.pool.execute('ALTER TABLE users ADD COLUMN password VARCHAR(255) NULL');
    }
    if (!existing.has('alerts.notes')) {
      await this.pool.execute('ALTER TABLE alerts ADD COLUMN notes TEXT NULL');
    }
    if (!existing.has('deliveries.pod_photo_url')) {
      await this.pool.execute('ALTER TABLE deliveries ADD COLUMN pod_photo_url VARCHAR(255) NULL');
    }
  }

  private tableIsEmpty(
    table: (typeof TABLES)[number],
    rows: Record<(typeof TABLES)[number], RowDataPacket[]>
  ): boolean {
    return rows[table].length === 0;
  }

  private nextId(rows: RowDataPacket[], field: string): number {
    return rows.reduce((max, row) => Math.max(max, Number(row[field]) || 0), 0) + 1;
  }

  private async replaceSnapshot(db: ResaDatabase): Promise<void> {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      for (const table of [...TABLES].reverse()) {
        await connection.execute(`DELETE FROM \`${table}\``);
      }
      for (const table of TABLES) {
        for (const row of this.rowsFor(db, table)) {
          await this.upsert(connection, table, row);
        }
      }
      await connection.commit();
      this.saved = cloneDatabase(db);
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  private async saveSnapshot(db: ResaDatabase): Promise<void> {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      if (!this.saved) {
        for (const table of TABLES) {
          for (const row of this.rowsFor(db, table)) {
            await this.upsert(connection, table, row);
          }
        }
      } else {
        for (const table of TABLES) {
          const previousRows = this.rowsFor(this.saved, table);
          const currentRows = this.rowsFor(db, table);
          const previousById = new Map(
            previousRows.map((row) => [this.idFor(table, row), row])
          );
          for (const row of currentRows) {
            const previous = previousById.get(this.idFor(table, row));
            if (!previous || !sameValue(previous, row)) {
              await this.upsert(connection, table, row);
            }
          }
        }
        for (const table of [...TABLES].reverse()) {
          const idField = ID_FIELDS[table];
          const currentIds = new Set(
            this.rowsFor(db, table).map((row) => this.idFor(table, row))
          );
          for (const row of this.rowsFor(this.saved, table)) {
            if (!currentIds.has(this.idFor(table, row))) {
              await connection.execute(
                `DELETE FROM \`${table}\` WHERE \`${idField}\` = ?`,
                [this.idFor(table, row)]
              );
            }
          }
        }
      }
      await connection.commit();
      this.saved = cloneDatabase(db);
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  private rowsFor(
    db: ResaDatabase,
    table: (typeof TABLES)[number]
  ): ResaRow[] {
    switch (table) {
      case 'users': return db.users;
      case 'depots': return db.depots;
      case 'customers': return db.customers;
      case 'service_areas': return db.service_areas;
      case 'risk_zones': return db.risk_zones;
      case 'vehicles': return db.vehicles;
      case 'trips': return db.trips;
      case 'deliveries': return db.deliveries;
      case 'gps_logs': return db.gps_logs;
      case 'alerts': return db.alerts;
    }
  }

  private idFor(table: (typeof TABLES)[number], row: ResaRow): number {
    switch (table) {
      case 'users': if ('phone_number' in row) return row.user_id; break;
      case 'depots': if ('depot_name' in row) return row.depot_id; break;
      case 'customers': if ('customer_id' in row) return row.customer_id; break;
      case 'service_areas': if ('area_id' in row) return row.area_id; break;
      case 'risk_zones': if ('risk_zone_id' in row) return row.risk_zone_id; break;
      case 'vehicles': if ('license_plate' in row) return row.vehicle_id; break;
      case 'trips': if ('planned_route' in row) return row.trip_id; break;
      case 'deliveries': if ('tracking_token' in row) return row.delivery_id; break;
      case 'gps_logs': if ('log_id' in row) return row.log_id; break;
      case 'alerts': if ('alert_type' in row) return row.alert_id; break;
    }
    throw new Error(`Tipe baris tidak cocok dengan tabel ${table}.`);
  }

  private async upsert(
    connection: PoolConnection,
    table: (typeof TABLES)[number],
    row: ResaRow
  ): Promise<void> {
    const point = "ST_GeomFromText(?, 4326, 'axis-order=long-lat')";
    const polygon = "ST_GeomFromText(?, 4326, 'axis-order=long-lat')";
    switch (table) {
      case 'users':
        if (!('phone_number' in row)) throw new Error('Data pengguna MySQL tidak valid.');
        await connection.execute(
          `INSERT INTO users (user_id, full_name, phone_number, password, role, created_at)
           VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE full_name=VALUES(full_name), phone_number=VALUES(phone_number), password=VALUES(password), role=VALUES(role), created_at=VALUES(created_at)`,
          [row.user_id, row.full_name, row.phone_number, row.password || '123', row.role, new Date(row.created_at)]
        );
        break;
      case 'depots':
        if (!('depot_name' in row)) throw new Error('Data depot MySQL tidak valid.');
        await connection.execute(
          `INSERT INTO depots (depot_id, depot_name, address, location) VALUES (?, ?, ?, ${point})
           ON DUPLICATE KEY UPDATE depot_name=VALUES(depot_name), address=VALUES(address), location=VALUES(location)`,
          [row.depot_id, row.depot_name, row.address, pointWkt(row.location)]
        );
        break;
      case 'customers':
        if (!('store_name' in row)) throw new Error('Data customer MySQL tidak valid.');
        await connection.execute(
          `INSERT INTO customers (customer_id, user_id, store_name, address, location, geofence)
           VALUES (?, ?, ?, ?, ${point}, ${polygon}) ON DUPLICATE KEY UPDATE user_id=VALUES(user_id), store_name=VALUES(store_name), address=VALUES(address), location=VALUES(location), geofence=VALUES(geofence)`,
          [row.customer_id, row.user_id, row.store_name, row.address, pointWkt(row.location), polygonWkt(row.geofence)]
        );
        break;
      case 'service_areas':
        if (!('area_id' in row)) throw new Error('Data service area MySQL tidak valid.');
        await connection.execute(
          `INSERT INTO service_areas (area_id, area_name, boundary) VALUES (?, ?, ${polygon})
           ON DUPLICATE KEY UPDATE area_name=VALUES(area_name), boundary=VALUES(boundary)`,
          [row.area_id, row.area_name, multiPolygonWkt(row.boundary)]
        );
        break;
      case 'risk_zones':
        if (!('risk_zone_id' in row)) throw new Error('Data risk zone MySQL tidak valid.');
        await connection.execute(
          `INSERT INTO risk_zones (risk_zone_id, zone_name, zone_type, risk_level, boundary) VALUES (?, ?, ?, ?, ${polygon})
           ON DUPLICATE KEY UPDATE zone_name=VALUES(zone_name), zone_type=VALUES(zone_type), risk_level=VALUES(risk_level), boundary=VALUES(boundary)`,
          [row.risk_zone_id, row.zone_name, row.zone_type, row.risk_level, polygonWkt(row.boundary)]
        );
        break;
      case 'vehicles':
        if (!('license_plate' in row)) throw new Error('Data kendaraan MySQL tidak valid.');
        await connection.execute(
          `INSERT INTO vehicles (vehicle_id, license_plate, vehicle_type, status) VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE license_plate=VALUES(license_plate), vehicle_type=VALUES(vehicle_type), status=VALUES(status)`,
          [row.vehicle_id, row.license_plate, row.vehicle_type, row.status]
        );
        break;
      case 'trips':
        if (!('planned_route' in row)) throw new Error('Data trip MySQL tidak valid.');
        await connection.execute(
          `INSERT INTO trips (trip_id, vehicle_id, driver_id, depot_id, planned_route, route_corridor, start_time, end_time, status, created_at)
           VALUES (?, ?, ?, ?, ST_GeomFromText(?, 4326, 'axis-order=long-lat'), ${polygon}, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE vehicle_id=VALUES(vehicle_id), driver_id=VALUES(driver_id), depot_id=VALUES(depot_id), planned_route=VALUES(planned_route), route_corridor=VALUES(route_corridor), start_time=VALUES(start_time), end_time=VALUES(end_time), status=VALUES(status), created_at=VALUES(created_at)`,
          [row.trip_id, row.vehicle_id, row.driver_id, row.depot_id, lineStringWkt(row.planned_route), polygonWkt(row.route_corridor), row.start_time ? new Date(row.start_time) : null, row.end_time ? new Date(row.end_time) : null, row.status, new Date(row.created_at)]
        );
        break;
      case 'deliveries':
        if (!('tracking_token' in row)) throw new Error('Data delivery MySQL tidak valid.');
        await connection.execute(
          `INSERT INTO deliveries (delivery_id, trip_id, customer_id, stop_order, tracking_token, status, pod_location, pod_photo_url, delivered_at)
           VALUES (?, ?, ?, ?, ?, ?, ${point}, ?, ?)
           ON DUPLICATE KEY UPDATE trip_id=VALUES(trip_id), customer_id=VALUES(customer_id), stop_order=VALUES(stop_order), tracking_token=VALUES(tracking_token), status=VALUES(status), pod_location=VALUES(pod_location), pod_photo_url=VALUES(pod_photo_url), delivered_at=VALUES(delivered_at)`,
          [row.delivery_id, row.trip_id, row.customer_id, row.stop_order, row.tracking_token, row.status, pointWkt(row.pod_location), row.pod_photo_url || null, row.delivered_at ? new Date(row.delivered_at) : null]
        );
        break;
      case 'gps_logs':
        if (!('log_id' in row)) throw new Error('Data GPS MySQL tidak valid.');
        await connection.execute(
          `INSERT INTO gps_logs (log_id, trip_id, vehicle_id, location, speed, recorded_at) VALUES (?, ?, ?, ${point}, ?, ?)
           ON DUPLICATE KEY UPDATE trip_id=VALUES(trip_id), vehicle_id=VALUES(vehicle_id), location=VALUES(location), speed=VALUES(speed), recorded_at=VALUES(recorded_at)`,
          [row.log_id, row.trip_id, row.vehicle_id, pointWkt(row.location), row.speed, new Date(row.recorded_at)]
        );
        break;
      case 'alerts':
        if (!('alert_type' in row)) throw new Error('Data alert MySQL tidak valid.');
        await connection.execute(
          `INSERT INTO alerts (alert_id, trip_id, vehicle_id, alert_type, location, created_at, status, notes)
           VALUES (?, ?, ?, ?, ${point}, ?, ?, ?)
           ON DUPLICATE KEY UPDATE trip_id=VALUES(trip_id), vehicle_id=VALUES(vehicle_id), alert_type=VALUES(alert_type), location=VALUES(location), created_at=VALUES(created_at), status=VALUES(status), notes=VALUES(notes)`,
          [row.alert_id, row.trip_id, row.vehicle_id, row.alert_type, pointWkt(row.location), new Date(row.created_at), row.status, row.notes || null]
        );
        break;
    }
  }
}
