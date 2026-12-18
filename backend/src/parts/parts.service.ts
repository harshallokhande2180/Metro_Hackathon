import { Injectable } from '@nestjs/common';
import { createWorker } from 'tesseract.js';
import { DatabaseService } from '../database/database.service';
import {
  estimateTravelMins,
  haversineDistanceKm,
  normalizePartCode,
} from '../common/geo.util';
import { NodeRecord } from '../nodes/nodes.service';

export interface PartRecord {
  id: string;
  node_id: string;
  part_code: string;
  normalized_code: string;
  name: string;
  category: string;
  brand: string;
  specs: string;
  compatible_codes: string;
  quantity: number;
  unit_price: number;
  condition: string;
  source_type: string;
  privacy_mode: string;
  updated_at: string;
}

export interface SearchMatch {
  part: Omit<PartRecord, 'compatible_codes'> & { compatible_codes: string[] };
  supplier: NodeRecord;
  matchType: 'EXACT_CODE' | 'COMPATIBLE_EQUIVALENT' | 'SPEC_MATCH';
  matchScore: number;
  distanceKm: number;
  estimatedPickupMins: number;
  compatibilityNote: string;
}

@Injectable()
export class PartsService {
  constructor(private readonly dbService: DatabaseService) {}

  searchParts(params: {
    q: string;
    requesterNodeId?: string;
    category?: string;
    maxRadiusKm?: number;
  }): SearchMatch[] {
    const db = this.dbService.getConnection();
    const query = (params.q || '').trim();
    const normQuery = normalizePartCode(query);
    const tokens = query
      .toLowerCase()
      .split(/[\s,/\-_]+/)
      .filter((t) => t.length >= 2);
    const maxRadius = params.maxRadiusKm ?? 30;

    let originLat = 21.1142; // Default Hingna MIDC center
    let originLng = 78.9815;
    if (params.requesterNodeId) {
      const origin = db
        .prepare('SELECT lat, lng FROM nodes WHERE id = ?')
        .get(params.requesterNodeId) as { lat: number; lng: number } | undefined;
      if (origin) {
        originLat = origin.lat;
        originLng = origin.lng;
      }
    }

    let sql = `
      SELECT p.*, n.name as s_name, n.type as s_type, n.zone as s_zone, n.address as s_address,
             n.lat as s_lat, n.lng as s_lng, n.phone as s_phone, n.contact_person as s_contact,
             n.downtime_cost_per_hour as s_downtime, n.avg_response_mins as s_resp,
             n.trust_score as s_trust, n.is_verified as s_verified, n.created_at as s_created
      FROM parts_inventory p
      JOIN nodes n ON p.node_id = n.id
      WHERE p.quantity > 0
    `;
    const args: string[] = [];

    if (params.requesterNodeId) {
      sql += ' AND p.node_id != ?';
      args.push(params.requesterNodeId);
    }
    if (params.category && params.category !== 'all') {
      sql += ' AND p.category = ?';
      args.push(params.category);
    }

    const rows = db.prepare(sql).all(...args) as Array<Record<string, unknown>>;
    const results: SearchMatch[] = [];

    for (const row of rows) {
      const distanceKm = haversineDistanceKm(
        originLat,
        originLng,
        Number(row.s_lat),
        Number(row.s_lng),
      );
      if (distanceKm > maxRadius) continue;

      const compatibleList: string[] = JSON.parse(
        String(row.compatible_codes || '[]'),
      );
      const normPart = String(row.normalized_code || '');
      const normCompat = compatibleList.map(normalizePartCode);
      const searchable = `${row.part_code} ${row.name} ${row.brand} ${row.specs} ${row.category} ${compatibleList.join(' ')}`.toLowerCase();

      let matchType: SearchMatch['matchType'] | null = null;
      let matchScore = 0;

      if (!query) {
        matchType = 'SPEC_MATCH';
        matchScore = 60;
      } else if (
        normQuery.length >= 3 &&
        (normPart === normQuery ||
          (normQuery.length >= 4 && normPart.endsWith(normQuery)))
      ) {
        matchType = 'EXACT_CODE';
        matchScore = normPart === normQuery ? 100 : 94;
      } else if (
        normQuery.length >= 3 &&
        normCompat.some(
          (c) => c === normQuery || c.includes(normQuery) || normQuery.includes(c),
        )
      ) {
        matchType = 'COMPATIBLE_EQUIVALENT';
        matchScore = 88;
      } else if (tokens.length > 0) {
        const matchedTokens = tokens.filter((t) => searchable.includes(t));
        if (matchedTokens.length > 0) {
          const ratio = matchedTokens.length / tokens.length;
          // Require meaningful overlap for multi-word queries
          if (tokens.length === 1 || ratio >= 0.5) {
            matchType = compatibleList.some((c) =>
              tokens.some((t) => c.toLowerCase().includes(t)),
            )
              ? 'COMPATIBLE_EQUIVALENT'
              : 'SPEC_MATCH';
            matchScore = Math.round(50 + ratio * 35);
          }
        }
      }

      if (!matchType) continue;

      const supplier: NodeRecord = {
        id: String(row.node_id),
        name: String(row.s_name),
        type: row.s_type as NodeRecord['type'],
        zone: String(row.s_zone),
        address: String(row.s_address),
        lat: Number(row.s_lat),
        lng: Number(row.s_lng),
        phone: String(row.s_phone),
        contact_person: String(row.s_contact),
        downtime_cost_per_hour: Number(row.s_downtime),
        avg_response_mins: Number(row.s_resp),
        trust_score: Number(row.s_trust),
        is_verified: Number(row.s_verified),
        created_at: String(row.s_created),
      };

      results.push({
        part: {
          id: String(row.id),
          node_id: String(row.node_id),
          part_code: String(row.part_code),
          normalized_code: normPart,
          name: String(row.name),
          category: String(row.category),
          brand: String(row.brand),
          specs: String(row.specs),
          compatible_codes: compatibleList,
          quantity: Number(row.quantity),
          unit_price: Number(row.unit_price),
          condition: String(row.condition),
          source_type: String(row.source_type),
          privacy_mode: String(row.privacy_mode),
          updated_at: String(row.updated_at),
        },
        supplier,
        matchType,
        matchScore,
        distanceKm,
        estimatedPickupMins: estimateTravelMins(distanceKm),
        compatibilityNote: this.getCompatibilityNote(
          String(row.category),
          String(row.specs),
          matchType,
        ),
      });
    }

    // Sort by relevance tier first, then distance ascending
    results.sort((a, b) => {
      if (Math.abs(b.matchScore - a.matchScore) >= 8) {
        return b.matchScore - a.matchScore;
      }
      return a.distanceKm - b.distanceKm;
    });

    return results;
  }

  private getCompatibilityNote(
    category: string,
    specs: string,
    matchType: SearchMatch['matchType'],
  ): string {
    if (matchType === 'EXACT_CODE') {
      return 'Exact OEM code match — drop-in replacement.';
    }
    switch (category) {
      case 'bearing':
        return `Verify bore/OD dimensions (${specs.slice(0, 32)}) & seal/clearance (2RS/C3) before press-fit.`;
      case 'sensor':
        return 'Safety check: Confirm 24V DC PNP vs NPN logic and M12 flush/non-flush wiring.';
      case 'belt':
        return 'Confirm V-belt section profile & inside length; re-check motor pulley tension.';
      case 'valve':
        return 'Confirm 5/2 coil voltage (24V DC vs 220V AC) and BSP/G port thread size.';
      case 'seal':
        return 'Check shaft/housing ID-OD tolerances and Viton temperature compatibility.';
      case 'motor_electrical':
        return 'Verify coil voltage (220V/415V) and AC-3 amp rating before energizing panel.';
      default:
        return 'Verify physical dimensions and mounting pitch with supplier before dispatch.';
    }
  }

  async identifyPartPhoto(
    buffer: Buffer,
    mimeType: string,
    filename: string,
  ) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey) {
      try {
        const base64 = buffer.toString('base64');
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text: `Identify this broken industrial spare part. Return ONLY JSON with: suggestedQuery (short search query like "6205-2RS" or "24V proximity sensor"), category (one of bearing, sensor, belt, valve, seal, motor_electrical, other), inspectionNote (1 concise sentence).`,
                    },
                    {
                      inline_data: {
                        mime_type: mimeType || 'image/png',
                        data: base64,
                      },
                    },
                  ],
                },
              ],
            }),
          },
        );
        if (resp.ok) {
          const data = (await resp.json()) as {
            candidates?: Array<{
              content?: { parts?: Array<{ text?: string }> };
            }>;
          };
          const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const jsonMatch = text.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            const parsed = JSON.parse(jsonMatch[0]) as Record<string, string>;
            return {
              suggestedQuery: parsed.suggestedQuery || '6205-2RS',
              category: parsed.category || 'all',
              inspectionNote:
                parsed.inspectionNote || 'Identified via Gemini Vision',
              engineUsed: 'Gemini Vision Part Identifier',
              confidence: 0.92,
            };
          }
        }
      } catch {
        // Fallback to local OCR + heuristics
      }
    }

    // Local Tesseract stamping OCR + filename/shape fallback
    let ocrText = '';
    try {
      const worker = await createWorker('eng');
      try {
        const res = await worker.recognize(buffer);
        ocrText = res.data.text || '';
      } finally {
        await worker.terminate();
      }
    } catch {
      ocrText = '';
    }

    const combined = `${ocrText} ${filename}`.toUpperCase();
    const codeHit = combined.match(
      /\b(6205|6206|6208|6306|UC207|E2B|E2E|WL12|LC1D18|4V210|VUVG|B52|B54|SPB[- ]?1800|35[- ]?52[- ]?8)\b/,
    );
    if (codeHit) {
      const token = codeHit[0];
      let category = 'all';
      if (/620|630|UC207/.test(token)) category = 'bearing';
      else if (/E2B|E2E|WL12/.test(token)) category = 'sensor';
      else if (/B52|B54|SPB/.test(token)) category = 'belt';
      else if (/4V210|VUVG/.test(token)) category = 'valve';
      else if (/LC1D18/.test(token)) category = 'motor_electrical';
      else if (/35/.test(token)) category = 'seal';

      return {
        suggestedQuery: token,
        category,
        inspectionNote: `Detected housing marking "${token}" from photo${ocrText.trim() ? ' via stamping OCR' : ''}. Showing exact & compatible matches nearby.`,
        engineUsed: 'Local Stamping OCR + Industrial Matcher',
        confidence: 0.87,
      };
    }

    // Broad keyword fallback if markings are completely worn off
    let suggestedQuery = '6205';
    let category = 'bearing';
    if (/SENSOR|PROX|M12|PNP/.test(combined)) {
      suggestedQuery = '24V proximity sensor';
      category = 'sensor';
    } else if (/BELT|V-BELT/.test(combined)) {
      suggestedQuery = 'B52 belt';
      category = 'belt';
    } else if (/VALVE|SOLENOID/.test(combined)) {
      suggestedQuery = '5/2 solenoid valve';
      category = 'valve';
    } else if (/SEAL/.test(combined)) {
      suggestedQuery = 'oil seal';
      category = 'seal';
    }

    return {
      suggestedQuery,
      category,
      inspectionNote:
        'Markings worn — inferred probable part class from image/metadata. Verify dimensions before hold.',
      engineUsed: 'Local Stamping OCR + Fallback Classifier',
      confidence: 0.71,
    };
  }

  getNodeOwnInventory(nodeId: string) {
    const db = this.dbService.getConnection();
    const rows = db
      .prepare(
        'SELECT * FROM parts_inventory WHERE node_id = ? ORDER BY updated_at DESC',
      )
      .all(nodeId) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      ...r,
      compatible_codes: JSON.parse(String(r.compatible_codes || '[]')),
    }));
  }
}
