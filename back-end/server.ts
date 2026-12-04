import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { GpsSimulator } from './server/simulator.ts';
import { ResaStore } from './server/store.ts';
import { MysqlResaRepository } from './server/mysql-repository.ts';
import type { SimulationMode, SystemStatePayload, WsServerMessage } from '../shared/types/resa.ts';

const PORT = Number(process.env.PORT) || 3000;
const serverDir = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.resolve(serverDir, 'uploads');
const podUploadsDir = path.join(uploadsDir, 'pod');

async function savePodPhotoDataUrl(deliveryId: number, dataUrl: string): Promise<string> {
  const match = dataUrl.trim().match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    throw new Error('Format foto Bukti Serah Tangan tidak valid (gunakan JPEG, PNG, atau WebP).');
  }
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (buffer.length === 0 || buffer.length > 4 * 1024 * 1024) {
    throw new Error('Ukuran foto Bukti Serah Tangan maksimal 4 MB.');
  }
  await mkdir(podUploadsDir, { recursive: true });
  const fileName = `pod-delivery-${deliveryId}-${Date.now()}.${ext}`;
  await writeFile(path.join(podUploadsDir, fileName), buffer);
  return `/uploads/pod/${fileName}`;
}

function respondWithMutationError(res: express.Response, error: unknown): void {
  const isDatabaseError =
    typeof error === 'object' && error !== null && 'code' in error;
  if (isDatabaseError) {
    console.error('MySQL operation failed:', error);
  }
  res
    .status(isDatabaseError ? 500 : 400)
    .json({ error: error instanceof Error ? error.message : 'Terjadi kesalahan server.' });
}

async function bootstrap() {
  const app = express();
  const allowedOrigins = (
    process.env.CORS_ORIGIN || 'http://localhost:5173,http://localhost,http://127.0.0.1'
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    }

    if (req.method === 'OPTIONS') {
      res.sendStatus(!origin || allowedOrigins.includes(origin) ? 204 : 403);
      return;
    }
    next();
  });
  app.use(express.json({ limit: '6mb' }));
  app.use('/uploads', express.static(uploadsDir));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const repository = new MysqlResaRepository();
  const store = await ResaStore.create(repository);

  const broadcast = (msg: WsServerMessage) => {
    const raw = JSON.stringify(msg);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(raw);
      }
    }
  };

  const simulator = new GpsSimulator(store, broadcast);
  simulator.start();

  const buildPayload = (): SystemStatePayload => ({
    ...store.getSnapshot(),
    simulator: simulator.getStatus(),
  });

  wss.on('connection', (socket) => {
    const initMsg: WsServerMessage = {
      type: 'init:state',
      payload: buildPayload(),
    };
    socket.send(JSON.stringify(initMsg));
  });

  // --- API ROUTES ---
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/state', (_req, res) => {
    res.json(buildPayload());
  });

  app.post('/api/auth/login', (req, res) => {
    const { phone_number, password } = req.body as {
      phone_number?: string;
      password?: string;
    };
    if (!phone_number || !phone_number.trim()) {
      res.status(400).json({ error: 'Nama atau nomor telepon wajib diisi.' });
      return;
    }
    const user = store.authenticate(phone_number, password || '');
    if (!user) {
      res.status(401).json({ error: 'Nama / nomor telepon atau kata sandi tidak valid.' });
      return;
    }
    res.json({ user });
  });

  app.post('/api/reset-seed', async (_req, res, next) => {
    try {
      await store.resetToSeed();
    } catch (error) {
      next(error);
      return;
    }
    simulator.syncVehiclesFromStore();
    const payload = buildPayload();
    broadcast({ type: 'master:updated', payload });
    res.json(payload);
  });

  // --- USERS ---
  app.post('/api/users', async (req, res) => {
    try {
      const user = await store.createUser(req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.status(201).json(user);
    } catch (err) {
      respondWithMutationError(res, err);
    }
  });

  app.patch('/api/users/:id', async (req, res) => {
    try {
      const user = await store.updateUser(Number(req.params.id), req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json(user);
    } catch (err) {
      respondWithMutationError(res, err);
    }
  });

  app.delete('/api/users/:id', async (req, res) => {
    try {
      await store.deleteUser(Number(req.params.id));
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json({ ok: true });
    } catch (err) {
      respondWithMutationError(res, err);
    }
  });

  // --- VEHICLES ---
  app.post('/api/vehicles', async (req, res) => {
    try {
      const vehicle = await store.createVehicle(req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.status(201).json(vehicle);
    } catch (err) {
      respondWithMutationError(res, err);
    }
  });

  app.patch('/api/vehicles/:id', async (req, res) => {
    try {
      const vehicle = await store.updateVehicle(Number(req.params.id), req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json(vehicle);
    } catch (err) {
      respondWithMutationError(res, err);
    }
  });

  app.delete('/api/vehicles/:id', async (req, res) => {
    try {
      await store.deleteVehicle(Number(req.params.id));
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json({ ok: true });
    } catch (err) {
      respondWithMutationError(res, err);
    }
  });

  // --- DEPOTS ---
  app.post('/api/depots', async (req, res) => {
    try {
      const depot = await store.createDepot(req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.status(201).json(depot);
    } catch (err) {
      respondWithMutationError(res, err);
    }
  });

  app.patch('/api/depots/:id', async (req, res) => {
    try {
      const depot = await store.updateDepot(Number(req.params.id), req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json(depot);
    } catch (err) {
      respondWithMutationError(res, err);
    }
  });

  app.delete('/api/depots/:id', async (req, res) => {
    try {
      await store.deleteDepot(Number(req.params.id));
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json({ ok: true });
    } catch (err) {
      respondWithMutationError(res, err);
    }
  });

  // --- CUSTOMERS ---
  app.post('/api/customers', async (req, res) => {
    try {
      const customer = await store.createCustomer(req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.status(201).json(customer);
    } catch (err) {
      respondWithMutationError(res, err);
    }
  });

  app.patch('/api/customers/:id', async (req, res) => {
    try {
      const customer = await store.updateCustomer(Number(req.params.id), req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json(customer);
    } catch (err) {
      respondWithMutationError(res, err);
    }
  });

  app.delete('/api/customers/:id', async (req, res) => {
    try {
      await store.deleteCustomer(Number(req.params.id));
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json({ ok: true });
    } catch (err) {
      respondWithMutationError(res, err);
    }
  });

  // --- RISK ZONES ---
  app.post('/api/risk-zones', async (req, res) => {
    try {
      const rz = await store.createRiskZone(req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.status(201).json(rz);
    } catch (err) {
      respondWithMutationError(res, err);
    }
  });

  app.patch('/api/risk-zones/:id', async (req, res) => {
    try {
      const rz = await store.updateRiskZone(Number(req.params.id), req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json(rz);
    } catch (err) {
      respondWithMutationError(res, err);
    }
  });

  app.delete('/api/risk-zones/:id', async (req, res) => {
    try {
      await store.deleteRiskZone(Number(req.params.id));
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json({ ok: true });
    } catch (err) {
      respondWithMutationError(res, err);
    }
  });

  // --- SERVICE AREAS ---
  app.post('/api/service-areas', async (req, res) => {
    try {
      const area = await store.createServiceArea(req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.status(201).json(area);
    } catch (err) {
      respondWithMutationError(res, err);
    }
  });

  app.patch('/api/service-areas/:id', async (req, res) => {
    try {
      const area = await store.updateServiceArea(Number(req.params.id), req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json(area);
    } catch (err) {
      respondWithMutationError(res, err);
    }
  });

  app.delete('/api/service-areas/:id', async (req, res) => {
    try {
      await store.deleteServiceArea(Number(req.params.id));
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json({ ok: true });
    } catch (err) {
      respondWithMutationError(res, err);
    }
  });

  // --- TRIPS & DELIVERIES ---
  app.post('/api/trips', async (req, res) => {
    try {
      const result = await store.createTrip(req.body);
      simulator.syncVehiclesFromStore();
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.status(201).json(result);
    } catch (err) {
      respondWithMutationError(res, err);
    }
  });

  app.patch('/api/trips/:id/status', async (req, res) => {
    try {
      const result = await store.updateTripStatus(Number(req.params.id), req.body.status);
      simulator.syncVehiclesFromStore();
      broadcast({ type: 'trip:updated', payload: result });
      broadcast({ type: 'simulator:updated', payload: simulator.getStatus() });
      res.json(result);
    } catch (err) {
      respondWithMutationError(res, err);
    }
  });

  app.patch('/api/deliveries/:id/status', async (req, res) => {
    try {
      const deliveryId = Number(req.params.id);
      let resolvedPhotoUrl: string | null | undefined = req.body.pod_photo_url;
      if (typeof req.body.pod_photo_data === 'string' && req.body.pod_photo_data.trim()) {
        resolvedPhotoUrl = await savePodPhotoDataUrl(deliveryId, req.body.pod_photo_data);
      }
      const result = await store.updateDeliveryStatus(
        deliveryId,
        req.body.status,
        req.body.pod_location,
        resolvedPhotoUrl
      );
      simulator.syncVehiclesFromStore();
      broadcast({ type: 'delivery:updated', payload: result });
      broadcast({ type: 'simulator:updated', payload: simulator.getStatus() });
      res.json(result);
    } catch (err) {
      respondWithMutationError(res, err);
    }
  });

  app.get('/api/tracking/:token', (req, res) => {
    const token = req.params.token.trim().toUpperCase();
    const snap = store.getSnapshot();
    const delivery = snap.deliveries.find((d) => d.tracking_token.toUpperCase() === token);
    if (!delivery) {
      res.status(404).json({ error: 'Token pelacakan tidak ditemukan.' });
      return;
    }
    const trip = snap.trips.find((t) => t.trip_id === delivery.trip_id) || null;
    const customer =
      snap.customers.find((c) => c.customer_id === delivery.customer_id) || null;
    const depot = trip
      ? snap.depots.find((d) => d.depot_id === trip.depot_id) || null
      : null;
    const vehicle = trip
      ? snap.vehicles.find((v) => v.vehicle_id === trip.vehicle_id) || null
      : null;
    const driver = trip
      ? snap.users.find((u) => u.user_id === trip.driver_id) || null
      : null;
    let latestGps = vehicle
      ? [...snap.gps_logs].reverse().find((g) => g.vehicle_id === vehicle.vehicle_id) ||
        null
      : null;

    if (!latestGps && vehicle && trip) {
      const lastDeliveredOnTrip = [...snap.deliveries]
        .filter((d) => d.trip_id === trip.trip_id && d.pod_location)
        .sort((a, b) => b.stop_order - a.stop_order)[0];
      const fallbackLoc =
        lastDeliveredOnTrip?.pod_location || depot?.location || trip.planned_route[0] || null;
      if (fallbackLoc) {
        latestGps = {
          log_id: 0,
          trip_id: trip.trip_id,
          vehicle_id: vehicle.vehicle_id,
          location: fallbackLoc,
          speed: 0,
          recorded_at:
            lastDeliveredOnTrip?.delivered_at ||
            trip.start_time ||
            trip.created_at ||
            new Date().toISOString(),
        };
      }
    }

    res.json({
      delivery,
      trip,
      customer,
      depot,
      vehicle,
      driver: driver ? { full_name: driver.full_name, phone_number: driver.phone_number } : null,
      latestGps,
      checkedAt: new Date().toISOString(),
    });
  });

  // --- ALERTS ---
  app.patch('/api/alerts/:id', async (req, res) => {
    try {
      const alert = await store.updateAlertStatus(
        Number(req.params.id),
        req.body.status,
        req.body.notes
      );
      broadcast({ type: 'alert:updated', payload: alert });
      res.json(alert);
    } catch (err) {
      respondWithMutationError(res, err);
    }
  });

  // --- MANUAL GPS INGESTION & SIMULATOR CONTROLS ---
  app.post('/api/gps', async (req, res) => {
    try {
      const { log, newAlerts } = await store.recordGpsLog(req.body);
      broadcast({
        type: 'gps:update',
        payload: { log, simulator: simulator.getStatus() },
      });
      for (const a of newAlerts) {
        broadcast({ type: 'alert:created', payload: a });
      }
      res.status(201).json({ log, newAlerts });
    } catch (err) {
      respondWithMutationError(res, err);
    }
  });

  app.post('/api/simulator/toggle', (req, res) => {
    const { running } = req.body as { running?: boolean };
    if (running) simulator.start();
    else simulator.stop();
    res.json(simulator.getStatus());
  });

  app.post('/api/simulator/speed', (req, res) => {
    const { speed_multiplier } = req.body as { speed_multiplier: number };
    simulator.setSpeedMultiplier(Number(speed_multiplier) || 1);
    res.json(simulator.getStatus());
  });

  app.post('/api/simulator/vehicle-mode', async (req, res, next) => {
    const { vehicle_id, mode } = req.body as {
      vehicle_id: number;
      mode: SimulationMode;
    };
    try {
      await simulator.setVehicleMode(Number(vehicle_id), mode);
    } catch (error) {
      next(error);
      return;
    }
    res.json(simulator.getStatus());
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`RESA Distribution Tracking server running on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
