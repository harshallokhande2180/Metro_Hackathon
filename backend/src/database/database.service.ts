import { Injectable, OnModuleInit } from '@nestjs/common';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { seedInitialData } from './seed';

@Injectable()
export class DatabaseService implements OnModuleInit {
  private db!: DatabaseSync;

  onModuleInit(): void {
    const dataDir = path.join(process.cwd(), 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const dbPath = path.join(dataDir, 'sparebridge.db');
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.createSchema();
    seedInitialData(this.db);
  }

  getConnection(): DatabaseSync {
    return this.db;
  }

  private createSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS nodes (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        zone TEXT NOT NULL,
        address TEXT NOT NULL,
        lat REAL NOT NULL,
        lng REAL NOT NULL,
        phone TEXT NOT NULL,
        contact_person TEXT NOT NULL,
        downtime_cost_per_hour INTEGER NOT NULL DEFAULT 0,
        avg_response_mins INTEGER NOT NULL DEFAULT 12,
        trust_score REAL NOT NULL DEFAULT 4.8,
        is_verified INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS parts_inventory (
        id TEXT PRIMARY KEY,
        node_id TEXT NOT NULL,
        part_code TEXT NOT NULL,
        normalized_code TEXT NOT NULL,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        brand TEXT NOT NULL,
        specs TEXT NOT NULL,
        compatible_codes TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        unit_price INTEGER NOT NULL,
        condition TEXT NOT NULL DEFAULT 'New',
        source_type TEXT NOT NULL DEFAULT 'seeded',
        privacy_mode TEXT NOT NULL DEFAULT 'match_only',
        updated_at TEXT NOT NULL,
        FOREIGN KEY (node_id) REFERENCES nodes(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_parts_norm_code ON parts_inventory(normalized_code);
      CREATE INDEX IF NOT EXISTS idx_parts_node ON parts_inventory(node_id);

      CREATE TABLE IF NOT EXISTS sos_requests (
        id TEXT PRIMARY KEY,
        requester_node_id TEXT NOT NULL,
        requester_name TEXT NOT NULL,
        machine_name TEXT NOT NULL,
        part_query TEXT NOT NULL,
        part_code TEXT NOT NULL,
        category TEXT NOT NULL,
        quantity_needed INTEGER NOT NULL DEFAULT 1,
        urgency TEXT NOT NULL DEFAULT 'CRITICAL_LINE_DOWN',
        hourly_loss_inr INTEGER NOT NULL DEFAULT 15000,
        radius_km REAL NOT NULL DEFAULT 15,
        notes TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'SOS_SENT',
        confirmed_supplier_id TEXT,
        confirmed_supplier_name TEXT,
        confirmed_part_id TEXT,
        confirmed_part_name TEXT,
        quoted_price INTEGER,
        pickup_otp TEXT,
        hold_expires_at TEXT,
        pickup_mode TEXT,
        runner_name TEXT,
        estimated_pickup_mins INTEGER,
        downtime_saved_mins INTEGER,
        money_saved_inr INTEGER,
        settlement_mode TEXT NOT NULL DEFAULT 'PURCHASE',
        loan_due_at TEXT,
        loan_status TEXT NOT NULL DEFAULT 'NONE',
        timeline TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sos_offers (
        id TEXT PRIMARY KEY,
        sos_id TEXT NOT NULL,
        supplier_node_id TEXT NOT NULL,
        supplier_name TEXT NOT NULL,
        part_id TEXT,
        part_name TEXT NOT NULL,
        is_compatible INTEGER NOT NULL DEFAULT 0,
        settlement_mode TEXT NOT NULL DEFAULT 'PURCHASE',
        quoted_price INTEGER NOT NULL,
        distance_km REAL NOT NULL,
        estimated_pickup_mins INTEGER NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        FOREIGN KEY (sos_id) REFERENCES sos_requests(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS ingestion_logs (
        id TEXT PRIMARY KEY,
        node_id TEXT NOT NULL,
        source_type TEXT NOT NULL,
        filename TEXT NOT NULL,
        items_imported INTEGER NOT NULL,
        confidence REAL NOT NULL,
        engine_used TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);

    this.ensureColumn('sos_requests', 'settlement_mode', "TEXT NOT NULL DEFAULT 'PURCHASE'");
    this.ensureColumn('sos_requests', 'loan_due_at', 'TEXT');
    this.ensureColumn('sos_requests', 'loan_status', "TEXT NOT NULL DEFAULT 'NONE'");
    this.ensureColumn('sos_offers', 'settlement_mode', "TEXT NOT NULL DEFAULT 'PURCHASE'");
  }

  private ensureColumn(table: string, col: string, definition: string): void {
    const cols = this.db
      .prepare(`PRAGMA table_info(${table})`)
      .all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === col)) {
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${definition};`);
    }
  }
}
