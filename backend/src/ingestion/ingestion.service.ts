import { Injectable, BadRequestException } from '@nestjs/common';
import * as XLSX from 'xlsx';
import { createWorker } from 'tesseract.js';
import { DatabaseService } from '../database/database.service';
import { EventsGateway } from '../events/events.gateway';
import { normalizePartCode } from '../common/geo.util';

export interface ParsedPartCandidate {
  part_code: string;
  name: string;
  category: string;
  brand: string;
  specs: string;
  compatible_codes: string[];
  quantity: number;
  unit_price: number;
  condition: string;
  confidence: number;
  raw_row: string;
}

const KNOWN_COMPATIBILITY: Record<string, string[]> = {
  '6205': ['SKF 6205-2RS', 'FAG 6205-2RSR', 'NBC 6205-2RS', 'NTN 6205LLU'],
  '6206': ['SKF 6206-2RS', 'FAG 6206-2RSR', 'NBC 6206-2RS'],
  '6208': ['SKF 6208-2RS', 'FAG 6208-2RSR', 'NBC 6208-2RS'],
  '6306': ['SKF 6306-2Z', 'FAG 6306-2ZR', 'NBC 6306-ZZ'],
  B52: ['FENNER B52', 'PIX B52', 'GATES B52'],
  B54: ['FENNER B54', 'PIX B54', 'GATES B54'],
  '4V210': ['AIRTAC 4V210-08', 'JANATICS DS254', 'SMC SY5120'],
  LC1D18: ['SCHNEIDER LC1D18M7', 'L&T MNX-18', 'SIEMENS 3RT2025'],
};

@Injectable()
export class IngestionService {
  constructor(
    private readonly dbService: DatabaseService,
    private readonly eventsGateway: EventsGateway,
  ) {}

  inferCategory(text: string): string {
    const t = text.toLowerCase();
    if (/bearing|skf|fag|nbc|ntn|uc20|620\d|630\d/.test(t)) return 'bearing';
    if (/sensor|prox|inductive|photo|omron|sick|autonics|e2b|e2e/.test(t))
      return 'sensor';
    if (/belt|v-belt|vbelt|timing|htd|fenner|pix|gates|spb|b5\d/.test(t))
      return 'belt';
    if (/valve|solenoid|pneumatic|hydraulic|festo|smc|airtac|yuken/.test(t))
      return 'valve';
    if (/seal|oil seal|viton|gasket|o-ring|nok|mechanical seal/.test(t))
      return 'seal';
    if (/contactor|relay|mcb|motor|starter|coil|schneider|siemens|l&t/.test(t))
      return 'motor_electrical';
    return 'other';
  }

  inferBrand(text: string): string {
    const brands = [
      'SKF',
      'FAG',
      'NBC',
      'NTN',
      'Omron',
      'Sick',
      'Autonics',
      'Fenner',
      'PIX',
      'Gates',
      'Festo',
      'SMC',
      'AirTAC',
      'Yuken',
      'Schneider',
      'Siemens',
      'L&T',
      'NOK',
      'Grundfos',
    ];
    const lower = text.toLowerCase();
    for (const b of brands) {
      if (lower.includes(b.toLowerCase())) return b;
    }
    return 'Generic';
  }

  inferCompatibleCodes(code: string, text: string): string[] {
    const combined = `${code} ${text}`.toUpperCase();
    for (const [key, list] of Object.entries(KNOWN_COMPATIBILITY)) {
      if (combined.includes(key)) {
        return list.filter(
          (c) => normalizePartCode(c) !== normalizePartCode(code),
        );
      }
    }
    return [];
  }

  parseSpreadsheet(buffer: Buffer, filename: string) {
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      throw new BadRequestException('Spreadsheet has no sheets');
    }
    const sheet = workbook.Sheets[firstSheetName];
    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
    });

    // Find the most likely header row (first row with >= 2 text cells matching stock keywords)
    let headerIdx = 0;
    const headerHintRe =
      /(part|code|sku|item|desc|name|saman|qty|stock|avail|price|rate|cost|brand|make|spec|size)/i;
    for (let i = 0; i < Math.min(rawRows.length, 10); i++) {
      const row = rawRows[i] || [];
      const hits = row.filter((cell) => headerHintRe.test(String(cell))).length;
      if (hits >= 2) {
        headerIdx = i;
        break;
      }
    }

    const headers = (rawRows[headerIdx] || []).map((h) => String(h).trim());
    const findCol = (patterns: RegExp[]): number => {
      for (const p of patterns) {
        const idx = headers.findIndex((h) => p.test(h));
        if (idx !== -1) return idx;
      }
      return -1;
    };

    const codeCol = findCol([
      /part\s*(no|code|num|#)/i,
      /^(code|sku|model|part)$/i,
      /item\s*(no|code)/i,
    ]);
    const nameCol = findCol([
      /(part\s*name|item\s*name|description|desc|particular|saman|material|product)/i,
      /^(name|item)$/i,
    ]);
    const qtyCol = findCol([
      /(qty|quantity|stock|avail|balance|count|nos|pcs)/i,
    ]);
    const priceCol = findCol([/(price|rate|cost|mrp|rs|inr|amount|amt)/i]);
    const brandCol = findCol([/(brand|make|mfg|company)/i]);
    const specCol = findCol([/(spec|size|dim|remark|note|detail)/i]);

    const items: ParsedPartCandidate[] = [];
    for (let r = headerIdx + 1; r < rawRows.length; r++) {
      const row = rawRows[r] || [];
      const nonEmpty = row.filter((c) => String(c).trim() !== '');
      if (nonEmpty.length === 0) continue;

      const rawCode = codeCol >= 0 ? String(row[codeCol] ?? '').trim() : '';
      const rawName = nameCol >= 0 ? String(row[nameCol] ?? '').trim() : '';
      const fallbackText = row.map((c) => String(c).trim()).filter(Boolean).join(' ');

      if (!rawCode && !rawName && fallbackText.length < 4) continue;

      const combinedText = `${rawCode} ${rawName} ${fallbackText}`;
      const qtyRaw = qtyCol >= 0 ? String(row[qtyCol] ?? '') : '';
      const priceRaw = priceCol >= 0 ? String(row[priceCol] ?? '') : '';
      const qtyMatch = qtyRaw.match(/\d+/);
      const priceMatch = priceRaw.replace(/,/g, '').match(/\d+/);

      const brand =
        (brandCol >= 0 && String(row[brandCol] ?? '').trim()) ||
        this.inferBrand(combinedText);
      const specs =
        (specCol >= 0 && String(row[specCol] ?? '').trim()) ||
        'Imported from messy spreadsheet';

      const derivedCode =
        rawCode ||
        (combinedText.match(/\b[A-Z]{1,6}[-\s]?\d{2,5}[A-Z0-9-]*\b/i)?.[0] ??
          `ITEM-${r}`);
      const derivedName = rawName || rawCode || fallbackText.slice(0, 60);

      // Skip total/summary rows
      if (/^(total|grand total|subtotal|page)/i.test(derivedName)) continue;

      items.push({
        part_code: derivedCode,
        name: derivedName,
        category: this.inferCategory(combinedText),
        brand,
        specs,
        compatible_codes: this.inferCompatibleCodes(derivedCode, combinedText),
        quantity: qtyMatch ? Math.max(1, Number(qtyMatch[0])) : 1,
        unit_price: priceMatch ? Number(priceMatch[0]) : 450,
        condition: 'New',
        confidence: rawCode && rawName ? 0.94 : 0.78,
        raw_row: row.map((c) => String(c)).join(' | '),
      });
    }

    return {
      engine_used: 'Smart SheetJS Fuzzy Column Mapper',
      detected_headers: headers.filter(Boolean),
      items,
      filename,
    };
  }

  parseRawStockText(rawText: string) {
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length >= 4);

    const items: ParsedPartCandidate[] = [];
    for (const line of lines) {
      // Skip obvious header/store-banner/date lines (unless they carry explicit qty/price tokens)
      const hasQtyOrPrice =
        /(\d+\s*(?:pcs|nos|units|pc|no|pieces)|(?:rs\.?|inr|₹|@)\s*\d+)/i.test(
          line,
        );
      if (
        /^(sr|sno|s\.no|item|part\s+name|stock\s+register|date)/i.test(line) ||
        (!hasQtyOrPrice &&
          /(stock\s*register|date\s*:|hingna|nagpur|midc|mihan|store\s*-)/i.test(
            line,
          ))
      ) {
        continue;
      }

      // Clean leading numbering like "1)" or "1."
      const cleaned = line.replace(/^\d+[\).\-\s]+/, '').trim();
      if (!cleaned) continue;

      // Extract price like "Rs 420", "₹1250", "420/-", "@ 520"
      let unitPrice = 450;
      const priceMatch =
        cleaned.match(/(?:rs\.?|inr|₹|@)\s*([\d,]+)/i) ||
        cleaned.match(/([\d,]+)\s*\/-/);
      if (priceMatch) {
        unitPrice = Number(priceMatch[1].replace(/,/g, ''));
      }

      // Extract quantity like "10 pcs", "qty 4", "6 nos", "x5"
      let quantity = 1;
      const qtyMatch =
        cleaned.match(/(?:qty[:\s-]*|stock[:\s-]*)(\d+)/i) ||
        cleaned.match(/(\d+)\s*(?:pcs|nos|units|pc|no|pieces)/i);
      if (qtyMatch) {
        quantity = Math.max(1, Number(qtyMatch[1]));
      }

      // Strip price & qty phrases for a cleaner name and accurate code extraction
      const cleanName = cleaned
        .replace(/(?:rs\.?|inr|₹|@)\s*[\d,]+/gi, '')
        .replace(/[\d,]+\s*\/-/g, '')
        .replace(/(?:qty[:\s-]*|stock[:\s-]*)\d+/gi, '')
        .replace(/\d+\s*(?:pcs|nos|units|pc|no|pieces)/gi, '')
        .replace(/[-|,]+$/g, '')
        .trim();

      // Extract industrial part code from remaining tokens (e.g. 6208-2RS, E2E-X5ME1, 4V210-08, B54, 35-52-8)
      const tokens = cleanName.split(/\s+/).filter(Boolean);
      const isVoltageOnly = (t: string) => /^\d{1,3}v(?:dc|ac)?$/i.test(t);
      const codeTokenIdx = tokens.findIndex(
        (t) =>
          /\d/.test(t) &&
          /[A-Z0-9-]{3,}/i.test(t) &&
          !isVoltageOnly(t) &&
          !/^\d{1,2}mm$/i.test(t),
      );
      let partCode = `REG-${items.length + 1}`;
      if (codeTokenIdx !== -1) {
        const prev = codeTokenIdx > 0 ? tokens[codeTokenIdx - 1] : '';
        const tok = tokens[codeTokenIdx];
        if (prev && /^[A-Z]{2,5}$/i.test(prev)) {
          partCode = `${prev} ${tok}`.toUpperCase();
        } else {
          partCode = tok.toUpperCase();
        }
      }
      const brand = this.inferBrand(cleaned);
      const category = this.inferCategory(cleaned);

      items.push({
        part_code: partCode,
        name: cleanName || cleaned,
        category,
        brand,
        specs: 'Extracted from paper/text register',
        compatible_codes: this.inferCompatibleCodes(partCode, cleaned),
        quantity,
        unit_price: unitPrice,
        condition: 'New',
        confidence: codeTokenIdx !== -1 ? 0.86 : 0.72,
        raw_row: line,
      });
    }

    return items;
  }

  async parseRegisterPhoto(
    buffer: Buffer,
    mimeType: string,
    filename: string,
  ) {
    // 1. Optional Gemini Vision upgrade if user sets GEMINI_API_KEY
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
                      text: `Extract all industrial spare parts from this stock register photo into a JSON array. Each object must have: part_code, name, brand, specs, quantity (number), unit_price (number). Return ONLY valid JSON array.`,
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
          const jsonMatch = text.match(/\[[\s\S]*\]/);
          if (jsonMatch) {
            const parsed = JSON.parse(jsonMatch[0]) as Array<
              Record<string, unknown>
            >;
            const items: ParsedPartCandidate[] = parsed.map((p, idx) => {
              const code = String(p.part_code || `IMG-${idx + 1}`);
              const name = String(p.name || code);
              const combined = `${code} ${name} ${p.specs || ''}`;
              return {
                part_code: code,
                name,
                category: this.inferCategory(combined),
                brand: String(p.brand || this.inferBrand(combined)),
                specs: String(p.specs || 'Extracted via Gemini Vision OCR'),
                compatible_codes: this.inferCompatibleCodes(code, combined),
                quantity: Math.max(1, Number(p.quantity || 1)),
                unit_price: Number(p.unit_price || 450),
                condition: 'New',
                confidence: 0.95,
                raw_row: `${code} - ${name}`,
              };
            });
            return {
              engine_used: 'Gemini Vision Multimodal OCR',
              ocr_text: text,
              items,
              filename,
            };
          }
        }
      } catch {
        // Fall back to local Tesseract OCR cleanly
      }
    }

    // 2. Built-in local Tesseract.js OCR (works 100% offline with zero API keys!)
    const worker = await createWorker('eng');
    try {
      const {
        data: { text },
      } = await worker.recognize(buffer);
      const items = this.parseRawStockText(text);
      return {
        engine_used: 'Local Tesseract.js OCR + Industrial Parser',
        ocr_text: text,
        items,
        filename,
      };
    } finally {
      await worker.terminate();
    }
  }

  commitImportedItems(params: {
    nodeId: string;
    items: ParsedPartCandidate[];
    sourceType: 'excel' | 'ocr_photo' | 'whatsapp_text';
    filename: string;
    engineUsed: string;
  }) {
    const db = this.dbService.getConnection();
    const node = db
      .prepare('SELECT id, name FROM nodes WHERE id = ?')
      .get(params.nodeId) as { id: string; name: string } | undefined;
    if (!node) {
      throw new BadRequestException('Target factory/dealer node not found');
    }

    const now = new Date().toISOString();
    const insertPart = db.prepare(`
      INSERT INTO parts_inventory (
        id, node_id, part_code, normalized_code, name, category, brand, specs,
        compatible_codes, quantity, unit_price, condition, source_type, privacy_mode, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'match_only', ?)
    `);

    const savedIds: string[] = [];
    for (const item of params.items) {
      const id = `part-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      insertPart.run(
        id,
        params.nodeId,
        item.part_code,
        normalizePartCode(item.part_code),
        item.name,
        item.category || 'other',
        item.brand || 'Generic',
        item.specs || 'Imported stock',
        JSON.stringify(item.compatible_codes || []),
        Math.max(1, Number(item.quantity || 1)),
        Number(item.unit_price || 400),
        item.condition || 'New',
        params.sourceType,
        now,
      );
      savedIds.push(id);
    }

    const avgConf =
      params.items.length > 0
        ? params.items.reduce((acc, i) => acc + (i.confidence || 0.8), 0) /
          params.items.length
        : 0;

    db.prepare(
      `INSERT INTO ingestion_logs (id, node_id, source_type, filename, items_imported, confidence, engine_used, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      `ing-${Date.now()}`,
      params.nodeId,
      params.sourceType,
      params.filename,
      savedIds.length,
      Math.round(avgConf * 100) / 100,
      params.engineUsed,
      now,
    );

    this.eventsGateway.emitInventoryUpdated({
      nodeId: params.nodeId,
      nodeName: node.name,
      itemsAdded: savedIds.length,
      sourceType: params.sourceType,
    });

    return {
      importedCount: savedIds.length,
      nodeName: node.name,
      savedIds,
    };
  }

  getIngestionLogs() {
    const db = this.dbService.getConnection();
    return db
      .prepare(
        `SELECT l.*, n.name as node_name
         FROM ingestion_logs l
         LEFT JOIN nodes n ON l.node_id = n.id
         ORDER BY l.created_at DESC
         LIMIT 20`,
      )
      .all();
  }
}
