-- =====================================================================
-- Database : db_resa_distribusi
-- Proyek   : Pelacakan & Pengamanan Kendaraan Distribusi Pulau Bangka
--            (Pangkalpinang, Sungailiat, Muntok)
-- DBMS     : MySQL 8.4 (Laragon) / phpMyAdmin
-- Catatan  : Rancangan sementara, dapat berubah mengikuti revisi.
--            Semua kolom spasial memakai SRID 4326 (WGS84 / koordinat GPS).
--            PENTING: pada SRID 4326 MySQL memakai urutan sumbu LAT LONG.
--            Contoh: ST_GeomFromText('POINT(-2.1316 106.1169)', 4326)
--            atau    ST_GeomFromText('POINT(106.1169 -2.1316)', 4326, 'axis-order=long-lat')
-- =====================================================================

CREATE DATABASE IF NOT EXISTS db_resa_distribusi
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE db_resa_distribusi;

-- ---------------------------------------------------------------------
-- 1. users : semua pengguna aplikasi
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  user_id      INT AUTO_INCREMENT PRIMARY KEY,
  full_name    VARCHAR(100) NOT NULL,
  phone_number VARCHAR(15)  NOT NULL UNIQUE,
  role         ENUM('OWNER','ADMIN','DRIVER','RECEIVER') NOT NULL,
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 2. depots : gudang asal distribusi
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS depots (
  depot_id   INT AUTO_INCREMENT PRIMARY KEY,
  depot_name VARCHAR(100) NOT NULL,
  address    VARCHAR(255),
  location   POINT NOT NULL SRID 4326,
  SPATIAL INDEX sp_depots_location (location)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 3. customers : toko penerima + geofence (area berhenti sah)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS customers (
  customer_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NULL,
  store_name  VARCHAR(100) NOT NULL,
  address     VARCHAR(255),
  location    POINT   NOT NULL SRID 4326,
  geofence    POLYGON NOT NULL SRID 4326,
  SPATIAL INDEX sp_customers_location (location),
  SPATIAL INDEX sp_customers_geofence (geofence),
  CONSTRAINT fk_customers_user FOREIGN KEY (user_id)
    REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 4. service_areas : wilayah operasional (Skenario B)
--    GEOMETRY agar bisa menampung POLYGON maupun MULTIPOLYGON
--    (batas kabupaten umumnya multipolygon karena ada pulau kecil)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS service_areas (
  area_id   INT AUTO_INCREMENT PRIMARY KEY,
  area_name VARCHAR(100) NOT NULL,
  boundary  GEOMETRY NOT NULL SRID 4326,
  SPATIAL INDEX sp_service_areas_boundary (boundary)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 5. risk_zones : zona rawan (Skenario C) dan pelabuhan (Skenario B)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS risk_zones (
  risk_zone_id INT AUTO_INCREMENT PRIMARY KEY,
  zone_name    VARCHAR(100) NOT NULL,
  zone_type    ENUM('CRIME','PORT') NOT NULL,
  risk_level   ENUM('LOW','MEDIUM','HIGH') NOT NULL DEFAULT 'MEDIUM',
  boundary     POLYGON NOT NULL SRID 4326,
  SPATIAL INDEX sp_risk_zones_boundary (boundary)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 6. vehicles : armada
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS vehicles (
  vehicle_id    INT AUTO_INCREMENT PRIMARY KEY,
  license_plate VARCHAR(15) NOT NULL UNIQUE,
  vehicle_type  ENUM('PICKUP','VAN','BOX_TRUCK') NOT NULL,
  status        ENUM('AVAILABLE','ON_TRIP','MAINTENANCE','MISSING') NOT NULL DEFAULT 'AVAILABLE'
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 7. trips : satu kali perjalanan pengiriman
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS trips (
  trip_id        INT AUTO_INCREMENT PRIMARY KEY,
  vehicle_id     INT NOT NULL,
  driver_id      INT NOT NULL,
  depot_id       INT NOT NULL,
  planned_route  LINESTRING NOT NULL SRID 4326,
  route_corridor POLYGON    NOT NULL SRID 4326,
  start_time     DATETIME NULL,
  end_time       DATETIME NULL,
  status         ENUM('PLANNED','ON_GOING','COMPLETED','CANCELLED') NOT NULL DEFAULT 'PLANNED',
  created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  SPATIAL INDEX sp_trips_corridor (route_corridor),
  CONSTRAINT fk_trips_vehicle FOREIGN KEY (vehicle_id)
    REFERENCES vehicles(vehicle_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_trips_driver FOREIGN KEY (driver_id)
    REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_trips_depot FOREIGN KEY (depot_id)
    REFERENCES depots(depot_id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 8. deliveries : toko yang dikunjungi dalam satu trip
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS deliveries (
  delivery_id    INT AUTO_INCREMENT PRIMARY KEY,
  trip_id        INT NOT NULL,
  customer_id    INT NOT NULL,
  stop_order     TINYINT UNSIGNED NOT NULL,
  tracking_token CHAR(32) NOT NULL UNIQUE,
  status         ENUM('PENDING','ON_THE_WAY','DELIVERED','FAILED') NOT NULL DEFAULT 'PENDING',
  pod_location   POINT NULL SRID 4326,
  delivered_at   DATETIME NULL,
  UNIQUE KEY uq_deliveries_trip_stop (trip_id, stop_order),
  CONSTRAINT fk_deliveries_trip FOREIGN KEY (trip_id)
    REFERENCES trips(trip_id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_deliveries_customer FOREIGN KEY (customer_id)
    REFERENCES customers(customer_id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 9. gps_logs : jejak posisi kendaraan
--    trip_id boleh NULL -> mobil bergerak di luar trip / jam kerja (Skenario B)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS gps_logs (
  log_id      BIGINT AUTO_INCREMENT PRIMARY KEY,
  trip_id     INT NULL,
  vehicle_id  INT NOT NULL,
  location    POINT NOT NULL SRID 4326,
  speed       DECIMAL(5,2) NOT NULL DEFAULT 0 COMMENT 'km/jam',
  recorded_at DATETIME NOT NULL,
  SPATIAL INDEX sp_gps_logs_location (location),
  INDEX idx_gps_logs_trip_time (trip_id, recorded_at),
  INDEX idx_gps_logs_vehicle_time (vehicle_id, recorded_at),
  CONSTRAINT fk_gps_logs_trip FOREIGN KEY (trip_id)
    REFERENCES trips(trip_id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_gps_logs_vehicle FOREIGN KEY (vehicle_id)
    REFERENCES vehicles(vehicle_id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 10. alerts : peringatan otomatis
--     vehicle_id ditambahkan agar alert di luar trip tetap tercatat
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS alerts (
  alert_id   INT AUTO_INCREMENT PRIMARY KEY,
  trip_id    INT NULL,
  vehicle_id INT NOT NULL,
  alert_type ENUM('UNAUTHORIZED_STOP','OFF_ROUTE','OUT_OF_AREA','PORT_ENTRY','SIGNAL_LOST','RISK_ZONE') NOT NULL,
  location   POINT NOT NULL SRID 4326,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status     ENUM('NEW','CHECKED','FALSE_ALARM','CONFIRMED') NOT NULL DEFAULT 'NEW',
  SPATIAL INDEX sp_alerts_location (location),
  CONSTRAINT fk_alerts_trip FOREIGN KEY (trip_id)
    REFERENCES trips(trip_id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_alerts_vehicle FOREIGN KEY (vehicle_id)
    REFERENCES vehicles(vehicle_id) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

