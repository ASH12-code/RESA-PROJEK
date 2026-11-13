import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import { GpsSimulator } from './server/simulator.ts';
import { ResaStore } from './server/store.ts';
import type { SimulationMode, SystemStatePayload, WsServerMessage } from './src/types/resa.ts';

const PORT = Number(process.env.PORT) || 3000;

async function bootstrap() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const store = new ResaStore();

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
    if (!phone_number) {
      res.status(400).json({ error: 'Nomor telepon wajib diisi.' });
      return;
    }
    const user = store.authenticate(phone_number, password || '');
    if (!user) {
      res.status(401).json({ error: 'Nomor telepon atau kata sandi tidak valid.' });
      return;
    }
    res.json({ user });
  });

  app.post('/api/reset-seed', (_req, res) => {
    store.resetToSeed();
    simulator.syncVehiclesFromStore();
    const payload = buildPayload();
    broadcast({ type: 'master:updated', payload });
    res.json(payload);
  });

  // --- USERS ---
  app.post('/api/users', (req, res) => {
    try {
      const user = store.createUser(req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.status(201).json(user);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.patch('/api/users/:id', (req, res) => {
    try {
      const user = store.updateUser(Number(req.params.id), req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json(user);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/users/:id', (req, res) => {
    try {
      store.deleteUser(Number(req.params.id));
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- VEHICLES ---
  app.post('/api/vehicles', (req, res) => {
    try {
      const vehicle = store.createVehicle(req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.status(201).json(vehicle);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.patch('/api/vehicles/:id', (req, res) => {
    try {
      const vehicle = store.updateVehicle(Number(req.params.id), req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json(vehicle);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/vehicles/:id', (req, res) => {
    try {
      store.deleteVehicle(Number(req.params.id));
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- DEPOTS ---
  app.post('/api/depots', (req, res) => {
    try {
      const depot = store.createDepot(req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.status(201).json(depot);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.patch('/api/depots/:id', (req, res) => {
    try {
      const depot = store.updateDepot(Number(req.params.id), req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json(depot);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/depots/:id', (req, res) => {
    try {
      store.deleteDepot(Number(req.params.id));
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- CUSTOMERS ---
  app.post('/api/customers', (req, res) => {
    try {
      const customer = store.createCustomer(req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.status(201).json(customer);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.patch('/api/customers/:id', (req, res) => {
    try {
      const customer = store.updateCustomer(Number(req.params.id), req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json(customer);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/customers/:id', (req, res) => {
    try {
      store.deleteCustomer(Number(req.params.id));
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- RISK ZONES ---
  app.post('/api/risk-zones', (req, res) => {
    try {
      const rz = store.createRiskZone(req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.status(201).json(rz);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.patch('/api/risk-zones/:id', (req, res) => {
    try {
      const rz = store.updateRiskZone(Number(req.params.id), req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json(rz);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/risk-zones/:id', (req, res) => {
    try {
      store.deleteRiskZone(Number(req.params.id));
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- SERVICE AREAS ---
  app.post('/api/service-areas', (req, res) => {
    try {
      const area = store.createServiceArea(req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.status(201).json(area);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.patch('/api/service-areas/:id', (req, res) => {
    try {
      const area = store.updateServiceArea(Number(req.params.id), req.body);
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json(area);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/service-areas/:id', (req, res) => {
    try {
      store.deleteServiceArea(Number(req.params.id));
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- TRIPS & DELIVERIES ---
  app.post('/api/trips', (req, res) => {
    try {
      const result = store.createTrip(req.body);
      simulator.syncVehiclesFromStore();
      broadcast({ type: 'master:updated', payload: buildPayload() });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.patch('/api/trips/:id/status', (req, res) => {
    try {
      const result = store.updateTripStatus(Number(req.params.id), req.body.status);
      simulator.syncVehiclesFromStore();
      broadcast({ type: 'trip:updated', payload: result });
      broadcast({ type: 'simulator:updated', payload: simulator.getStatus() });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.patch('/api/deliveries/:id/status', (req, res) => {
    try {
      const result = store.updateDeliveryStatus(
        Number(req.params.id),
        req.body.status,
        req.body.pod_location
      );
      simulator.syncVehiclesFromStore();
      broadcast({ type: 'delivery:updated', payload: result });
      broadcast({ type: 'simulator:updated', payload: simulator.getStatus() });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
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
    const latestGps = vehicle
      ? [...snap.gps_logs].reverse().find((g) => g.vehicle_id === vehicle.vehicle_id) ||
        null
      : null;

    res.json({
      delivery,
      trip,
      customer,
      depot,
      vehicle,
      driver: driver ? { full_name: driver.full_name, phone_number: driver.phone_number } : null,
      latestGps,
    });
  });

  // --- ALERTS ---
  app.patch('/api/alerts/:id', (req, res) => {
    try {
      const alert = store.updateAlertStatus(
        Number(req.params.id),
        req.body.status,
        req.body.notes
      );
      broadcast({ type: 'alert:updated', payload: alert });
      res.json(alert);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- MANUAL GPS INGESTION & SIMULATOR CONTROLS ---
  app.post('/api/gps', (req, res) => {
    try {
      const { log, newAlerts } = store.recordGpsLog(req.body);
      broadcast({
        type: 'gps:update',
        payload: { log, simulator: simulator.getStatus() },
      });
      for (const a of newAlerts) {
        broadcast({ type: 'alert:created', payload: a });
      }
      res.status(201).json({ log, newAlerts });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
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

  app.post('/api/simulator/vehicle-mode', (req, res) => {
    const { vehicle_id, mode } = req.body as {
      vehicle_id: number;
      mode: SimulationMode;
    };
    simulator.setVehicleMode(Number(vehicle_id), mode);
    res.json(simulator.getStatus());
  });

  // --- VITE OR STATIC FRONTEND ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`RESA Distribution Tracking server running on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
