import { Injectable, BadRequestException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

export interface NodeRecord {
  id: string;
  name: string;
  type: 'factory' | 'dealer' | 'repair_shop';
  zone: string;
  address: string;
  lat: number;
  lng: number;
  phone: string;
  contact_person: string;
  downtime_cost_per_hour: number;
  avg_response_mins: number;
  trust_score: number;
  is_verified: number;
  created_at: string;
}

@Injectable()
export class NodesService {
  constructor(private readonly dbService: DatabaseService) {}

  findAll(): NodeRecord[] {
    const db = this.dbService.getConnection();
    return db
      .prepare('SELECT * FROM nodes ORDER BY type ASC, name ASC')
      .all() as unknown as NodeRecord[];
  }

  findById(id: string): NodeRecord | undefined {
    const db = this.dbService.getConnection();
    return db
      .prepare('SELECT * FROM nodes WHERE id = ?')
      .get(id) as unknown as NodeRecord | undefined;
  }

  createNode(input: {
    name: string;
    type: 'factory' | 'dealer' | 'repair_shop';
    zone: string;
    address: string;
    lat?: number;
    lng?: number;
    phone: string;
    contact_person: string;
    downtime_cost_per_hour?: number;
  }): NodeRecord {
    if (!input.name || !input.type || !input.zone) {
      throw new BadRequestException('name, type, and zone are required');
    }
    const db = this.dbService.getConnection();
    const id = `node-${Date.now()}`;
    const now = new Date().toISOString();

    // Default coordinates by Nagpur industrial zone if not provided
    const zoneCoords: Record<string, [number, number]> = {
      'Hingna MIDC': [21.115 + (Math.random() - 0.5) * 0.01, 78.985 + (Math.random() - 0.5) * 0.01],
      MIHAN: [21.058 + (Math.random() - 0.5) * 0.01, 79.036 + (Math.random() - 0.5) * 0.01],
      'Butibori MIDC': [20.928 + (Math.random() - 0.5) * 0.01, 78.991 + (Math.random() - 0.5) * 0.01],
      Wadi: [21.147 + (Math.random() - 0.5) * 0.008, 78.984 + (Math.random() - 0.5) * 0.008],
    };
    const [defaultLat, defaultLng] = zoneCoords[input.zone] || [21.115, 78.985];

    db.prepare(
      `INSERT INTO nodes (
        id, name, type, zone, address, lat, lng, phone, contact_person,
        downtime_cost_per_hour, avg_response_mins, trust_score, is_verified, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 10, 4.8, 1, ?)`,
    ).run(
      id,
      input.name.trim(),
      input.type,
      input.zone,
      input.address || `${input.zone}, Nagpur`,
      input.lat ?? defaultLat,
      input.lng ?? defaultLng,
      input.phone || '+91 98230 00000',
      input.contact_person || 'Store Manager',
      input.downtime_cost_per_hour ?? (input.type === 'factory' ? 15000 : 0),
      now,
    );

    return this.findById(id)!;
  }
}
