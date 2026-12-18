import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { EventsGateway } from '../events/events.gateway';
import { estimateTravelMins, haversineDistanceKm } from '../common/geo.util';
import { NodeRecord } from '../nodes/nodes.service';

export interface TimelineEntry {
  status: string;
  timestamp: string;
  actor: string;
  note: string;
}

export interface SosOfferRecord {
  id: string;
  sos_id: string;
  supplier_node_id: string;
  supplier_name: string;
  part_id: string | null;
  part_name: string;
  is_compatible: number;
  settlement_mode: 'PURCHASE' | 'RETURNABLE_LOAN';
  quoted_price: number;
  distance_km: number;
  estimated_pickup_mins: number;
  note: string;
  created_at: string;
}

export interface SosRecord {
  id: string;
  requester_node_id: string;
  requester_name: string;
  machine_name: string;
  part_query: string;
  part_code: string;
  category: string;
  quantity_needed: number;
  urgency: string;
  hourly_loss_inr: number;
  radius_km: number;
  notes: string;
  status:
    | 'SOS_SENT'
    | 'PART_CONFIRMED_HELD'
    | 'OUT_FOR_PICKUP'
    | 'DELIVERED_LINE_RESTARTED'
    | 'CANCELLED';
  confirmed_supplier_id: string | null;
  confirmed_supplier_name: string | null;
  confirmed_part_id: string | null;
  confirmed_part_name: string | null;
  quoted_price: number | null;
  pickup_otp: string | null;
  hold_expires_at: string | null;
  pickup_mode: string | null;
  runner_name: string | null;
  estimated_pickup_mins: number | null;
  downtime_saved_mins: number | null;
  money_saved_inr: number | null;
  settlement_mode: 'PURCHASE' | 'RETURNABLE_LOAN';
  loan_due_at: string | null;
  loan_status: 'NONE' | 'PENDING_REPLACEMENT' | 'RETURNED';
  timeline: TimelineEntry[];
  offers: SosOfferRecord[];
  created_at: string;
  updated_at: string;
}

@Injectable()
export class SosService {
  constructor(
    private readonly dbService: DatabaseService,
    private readonly eventsGateway: EventsGateway,
  ) {}

  private hydrate(row: Record<string, unknown>): SosRecord {
    const db = this.dbService.getConnection();
    const id = String(row.id);
    const offers = db
      .prepare(
        'SELECT * FROM sos_offers WHERE sos_id = ? ORDER BY quoted_price ASC, distance_km ASC',
      )
      .all(id) as unknown as SosOfferRecord[];
    return {
      ...(row as unknown as Omit<SosRecord, 'timeline' | 'offers'>),
      timeline: JSON.parse(String(row.timeline || '[]')) as TimelineEntry[],
      offers,
    };
  }

  listAll(): SosRecord[] {
    const db = this.dbService.getConnection();
    const rows = db
      .prepare('SELECT * FROM sos_requests ORDER BY created_at DESC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.hydrate(r));
  }

  getById(id: string): SosRecord {
    const db = this.dbService.getConnection();
    const row = db
      .prepare('SELECT * FROM sos_requests WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!row) throw new NotFoundException(`SOS ${id} not found`);
    return this.hydrate(row);
  }

  createSos(input: {
    requesterNodeId: string;
    machineName: string;
    partQuery: string;
    partCode?: string;
    category?: string;
    quantityNeeded?: number;
    urgency?: string;
    hourlyLossInr?: number;
    radiusKm?: number;
    notes?: string;
  }) {
    const db = this.dbService.getConnection();
    const requester = db
      .prepare('SELECT * FROM nodes WHERE id = ?')
      .get(input.requesterNodeId) as NodeRecord | undefined;
    if (!requester) {
      throw new BadRequestException('Requester factory node not found');
    }
    if (!input.partQuery?.trim()) {
      throw new BadRequestException('partQuery is required');
    }

    const radiusKm = input.radiusKm ?? 15;
    const allNodes = db
      .prepare('SELECT * FROM nodes WHERE id != ?')
      .all(requester.id) as unknown as NodeRecord[];

    const targetNodes = allNodes
      .map((n) => ({
        id: n.id,
        name: n.name,
        type: n.type,
        zone: n.zone,
        distanceKm: haversineDistanceKm(requester.lat, requester.lng, n.lat, n.lng),
      }))
      .filter((n) => n.distanceKm <= radiusKm)
      .sort((a, b) => a.distanceKm - b.distanceKm);

    const now = new Date().toISOString();
    const id = `SOS-${Math.floor(1050 + Math.random() * 8900)}`;
    const hourlyLoss =
      input.hourlyLossInr ?? requester.downtime_cost_per_hour ?? 15000;

    const timeline: TimelineEntry[] = [
      {
        status: 'SOS_SENT',
        timestamp: now,
        actor: requester.name,
        note: `Line-Down SOS broadcast to ${targetNodes.length} verified MIDC/MIHAN nodes within ${radiusKm} km`,
      },
    ];

    db.prepare(
      `INSERT INTO sos_requests (
        id, requester_node_id, requester_name, machine_name, part_query, part_code,
        category, quantity_needed, urgency, hourly_loss_inr, radius_km, notes, status,
        timeline, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SOS_SENT', ?, ?, ?)`,
    ).run(
      id,
      requester.id,
      requester.name,
      input.machineName || 'Main Production Line',
      input.partQuery.trim(),
      (input.partCode || input.partQuery).trim(),
      input.category || 'other',
      Math.max(1, input.quantityNeeded ?? 1),
      input.urgency || 'CRITICAL_LINE_DOWN',
      hourlyLoss,
      radiusKm,
      input.notes || '',
      JSON.stringify(timeline),
      now,
      now,
    );

    const created = this.getById(id);
    const payload = { ...created, targetNodes };
    this.eventsGateway.emitSosCreated(payload);
    return payload;
  }

  submitOffer(
    sosId: string,
    input: {
      supplierNodeId: string;
      partId?: string;
      partName?: string;
      isCompatible?: boolean;
      settlementMode?: 'PURCHASE' | 'RETURNABLE_LOAN';
      quotedPrice: number;
      note?: string;
    },
  ): SosRecord {
    const db = this.dbService.getConnection();
    const sos = this.getById(sosId);
    if (sos.status !== 'SOS_SENT') {
      throw new BadRequestException(
        `SOS ${sosId} is no longer accepting offers (${sos.status})`,
      );
    }
    const supplier = db
      .prepare('SELECT * FROM nodes WHERE id = ?')
      .get(input.supplierNodeId) as NodeRecord | undefined;
    const requester = db
      .prepare('SELECT * FROM nodes WHERE id = ?')
      .get(sos.requester_node_id) as NodeRecord | undefined;
    if (!supplier || !requester) {
      throw new BadRequestException('Supplier or requester node not found');
    }

    const distKm = haversineDistanceKm(
      requester.lat,
      requester.lng,
      supplier.lat,
      supplier.lng,
    );
    const estMins = estimateTravelMins(distKm);
    const now = new Date().toISOString();
    const offerId = `OFR-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const partLabel = input.partName || sos.part_query;
    const settlementMode = input.settlementMode || 'PURCHASE';
    const price =
      settlementMode === 'RETURNABLE_LOAN' ? 0 : Number(input.quotedPrice || 0);

    // Replace existing offer from same supplier for this SOS if re-quoted
    db.prepare(
      'DELETE FROM sos_offers WHERE sos_id = ? AND supplier_node_id = ?',
    ).run(sosId, supplier.id);

    db.prepare(
      `INSERT INTO sos_offers (
        id, sos_id, supplier_node_id, supplier_name, part_id, part_name,
        is_compatible, settlement_mode, quoted_price, distance_km, estimated_pickup_mins, note, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      offerId,
      sosId,
      supplier.id,
      supplier.name,
      input.partId || null,
      partLabel,
      input.isCompatible ? 1 : 0,
      settlementMode,
      price,
      distKm,
      estMins,
      input.note || '',
      now,
    );

    const timeline = [
      ...sos.timeline,
      {
        status: 'OFFER_RECEIVED',
        timestamp: now,
        actor: supplier.name,
        note:
          settlementMode === 'RETURNABLE_LOAN'
            ? `Offered ${partLabel} as 48-Hr Returnable Factory Loan (${distKm} km • ~${estMins} mins)`
            : `Offered ${partLabel} at ₹${price} (${distKm} km • ~${estMins} mins pickup)`,
      },
    ];
    db.prepare(
      'UPDATE sos_requests SET timeline = ?, updated_at = ? WHERE id = ?',
    ).run(JSON.stringify(timeline), now, sosId);

    const updated = this.getById(sosId);
    this.eventsGateway.emitSosUpdated(updated);
    return updated;
  }

  selectOffer(sosId: string, offerId: string): SosRecord {
    const db = this.dbService.getConnection();
    const offer = db
      .prepare('SELECT * FROM sos_offers WHERE id = ? AND sos_id = ?')
      .get(offerId, sosId) as unknown as SosOfferRecord | undefined;
    if (!offer) {
      throw new NotFoundException(`Offer ${offerId} not found for ${sosId}`);
    }
    return this.confirmAndHold(sosId, {
      supplierNodeId: offer.supplier_node_id,
      partId: offer.part_id || undefined,
      partName: offer.part_name,
      settlementMode: offer.settlement_mode,
      quotedPrice: offer.quoted_price,
      note: offer.note || `Selected from competitive offers`,
    });
  }

  confirmAndHold(
    sosId: string,
    input: {
      supplierNodeId: string;
      partId?: string;
      partName?: string;
      settlementMode?: 'PURCHASE' | 'RETURNABLE_LOAN';
      quotedPrice: number;
      note?: string;
    },
  ): SosRecord {
    const db = this.dbService.getConnection();
    const sos = this.getById(sosId);
    if (sos.status !== 'SOS_SENT') {
      throw new BadRequestException(
        `SOS ${sosId} cannot be confirmed in status ${sos.status}`,
      );
    }

    const supplier = db
      .prepare('SELECT * FROM nodes WHERE id = ?')
      .get(input.supplierNodeId) as NodeRecord | undefined;
    const requester = db
      .prepare('SELECT * FROM nodes WHERE id = ?')
      .get(sos.requester_node_id) as NodeRecord | undefined;

    if (!supplier || !requester) {
      throw new BadRequestException('Supplier or requester node not found');
    }

    const distKm = haversineDistanceKm(
      requester.lat,
      requester.lng,
      supplier.lat,
      supplier.lng,
    );
    const estMins = estimateTravelMins(distKm);
    const otp = String(Math.floor(1000 + Math.random() * 9000));
    const now = new Date();
    const holdUntil = new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString();
    const partLabel = input.partName || sos.part_query;
    const settlementMode = input.settlementMode || 'PURCHASE';
    const isLoan = settlementMode === 'RETURNABLE_LOAN';
    const price = isLoan ? 0 : Number(input.quotedPrice || 0);
    const loanDueAt = isLoan
      ? new Date(now.getTime() + 48 * 60 * 60 * 1000).toISOString()
      : null;
    const loanStatus = isLoan ? 'PENDING_REPLACEMENT' : 'NONE';

    const timeline = [
      ...sos.timeline,
      {
        status: 'PART_CONFIRMED_HELD',
        timestamp: now.toISOString(),
        actor: supplier.name,
        note: isLoan
          ? `Confirmed as 48-Hr Returnable Factory Loan (${distKm} km away). Gate-Pass OTP: ${otp}${input.note ? ` — ${input.note}` : ''}`
          : `Confirmed in stock at ₹${price} (${distKm} km away). Held for 2 hrs. Gate-Pass OTP: ${otp}${input.note ? ` — ${input.note}` : ''}`,
      },
    ];

    db.prepare(
      `UPDATE sos_requests
       SET status = 'PART_CONFIRMED_HELD',
           confirmed_supplier_id = ?,
           confirmed_supplier_name = ?,
           confirmed_part_id = ?,
           confirmed_part_name = ?,
           quoted_price = ?,
           pickup_otp = ?,
           hold_expires_at = ?,
           estimated_pickup_mins = ?,
           settlement_mode = ?,
           loan_due_at = ?,
           loan_status = ?,
           timeline = ?,
           updated_at = ?
       WHERE id = ?`,
    ).run(
      supplier.id,
      supplier.name,
      input.partId || null,
      partLabel,
      price,
      otp,
      holdUntil,
      estMins,
      settlementMode,
      loanDueAt,
      loanStatus,
      JSON.stringify(timeline),
      now.toISOString(),
      sosId,
    );

    const updated = this.getById(sosId);
    this.eventsGateway.emitSosUpdated(updated);
    return updated;
  }

  dispatchPickup(
    sosId: string,
    input: {
      pickupMode: 'SELF_RUNNER' | 'LOCAL_RIDER';
      runnerName?: string;
    },
  ): SosRecord {
    const db = this.dbService.getConnection();
    const sos = this.getById(sosId);
    if (sos.status !== 'PART_CONFIRMED_HELD') {
      throw new BadRequestException(
        `SOS ${sosId} must be in PART_CONFIRMED_HELD before dispatch`,
      );
    }

    const now = new Date().toISOString();
    const runner =
      input.runnerName?.trim() ||
      (input.pickupMode === 'LOCAL_RIDER'
        ? 'MIDC Express Two-Wheeler Rider'
        : 'Factory Maintenance Runner');

    const timeline = [
      ...sos.timeline,
      {
        status: 'OUT_FOR_PICKUP',
        timestamp: now,
        actor: runner,
        note: `En route to ${sos.confirmed_supplier_name} (${input.pickupMode === 'LOCAL_RIDER' ? 'Local Express Courier' : 'Factory Staff Pickup'}, ETA ~${sos.estimated_pickup_mins || 15} mins)`,
      },
    ];

    db.prepare(
      `UPDATE sos_requests
       SET status = 'OUT_FOR_PICKUP',
           pickup_mode = ?,
           runner_name = ?,
           timeline = ?,
           updated_at = ?
       WHERE id = ?`,
    ).run(input.pickupMode, runner, JSON.stringify(timeline), now, sosId);

    const updated = this.getById(sosId);
    this.eventsGateway.emitSosUpdated(updated);
    return updated;
  }

  completeDelivery(sosId: string, input: { otp: string }): SosRecord {
    const db = this.dbService.getConnection();
    const sos = this.getById(sosId);
    if (
      sos.status !== 'PART_CONFIRMED_HELD' &&
      sos.status !== 'OUT_FOR_PICKUP'
    ) {
      throw new BadRequestException(
        `SOS ${sosId} cannot be completed in status ${sos.status}`,
      );
    }
    if (sos.pickup_otp && input.otp?.trim() !== sos.pickup_otp) {
      throw new BadRequestException(
        `Invalid Gate-Pass OTP. Expected ${sos.pickup_otp} from supplier confirmation.`,
      );
    }

    // Decrement part inventory if tied to a catalog item
    if (sos.confirmed_part_id) {
      db.prepare(
        `UPDATE parts_inventory
         SET quantity = MAX(0, quantity - ?), updated_at = ?
         WHERE id = ?`,
      ).run(sos.quantity_needed, new Date().toISOString(), sos.confirmed_part_id);
    }

    const now = new Date();
    const elapsedMins = Math.max(
      12,
      Math.round((now.getTime() - new Date(sos.created_at).getTime()) / 60000),
    );
    // Compared to typical 4-hour (240 min) regional sourcing stoppage
    const downtimeSavedMins = Math.max(180, 240 - Math.min(elapsedMins, 60));
    const moneySavedInr = Math.round(
      (downtimeSavedMins / 60) * (sos.hourly_loss_inr || 15000),
    );

    const timeline = [
      ...sos.timeline,
      {
        status: 'DELIVERED_LINE_RESTARTED',
        timestamp: now.toISOString(),
        actor: sos.requester_name,
        note: `Gate-Pass OTP ${sos.pickup_otp} verified. Production line restarted! Saved ~${Math.round(downtimeSavedMins / 60)} hrs (₹${moneySavedInr.toLocaleString('en-IN')}).`,
      },
    ];

    db.prepare(
      `UPDATE sos_requests
       SET status = 'DELIVERED_LINE_RESTARTED',
           downtime_saved_mins = ?,
           money_saved_inr = ?,
           timeline = ?,
           updated_at = ?
       WHERE id = ?`,
    ).run(
      downtimeSavedMins,
      moneySavedInr,
      JSON.stringify(timeline),
      now.toISOString(),
      sosId,
    );

    const updated = this.getById(sosId);
    this.eventsGateway.emitSosUpdated(updated);
    return updated;
  }

  escalateRadius(sosId: string, newRadiusKm?: number): SosRecord {
    const db = this.dbService.getConnection();
    const sos = this.getById(sosId);
    if (sos.status !== 'SOS_SENT') {
      throw new BadRequestException(
        `SOS ${sosId} can only escalate while in SOS_SENT`,
      );
    }
    const requester = db
      .prepare('SELECT * FROM nodes WHERE id = ?')
      .get(sos.requester_node_id) as NodeRecord | undefined;
    if (!requester) {
      throw new BadRequestException('Requester node not found');
    }

    const nextRadius =
      newRadiusKm ?? (sos.radius_km < 15 ? 15 : sos.radius_km < 30 ? 30 : 40);
    const allNodes = db
      .prepare('SELECT * FROM nodes WHERE id != ?')
      .all(requester.id) as unknown as NodeRecord[];
    const targetNodes = allNodes.filter(
      (n) =>
        haversineDistanceKm(requester.lat, requester.lng, n.lat, n.lng) <=
        nextRadius,
    );

    const now = new Date().toISOString();
    const timeline = [
      ...sos.timeline,
      {
        status: 'RADIUS_ESCALATED',
        timestamp: now,
        actor: 'SpareBridge Escalation',
        note: `Search radius expanded from ${sos.radius_km} km → ${nextRadius} km (reaching ${targetNodes.length} MIDC/MIHAN/Butibori nodes)`,
      },
    ];

    db.prepare(
      'UPDATE sos_requests SET radius_km = ?, timeline = ?, updated_at = ? WHERE id = ?',
    ).run(nextRadius, JSON.stringify(timeline), now, sosId);

    const updated = this.getById(sosId);
    this.eventsGateway.emitSosUpdated(updated);
    return updated;
  }

  markLoanReturned(sosId: string): SosRecord {
    const db = this.dbService.getConnection();
    const sos = this.getById(sosId);
    if (sos.settlement_mode !== 'RETURNABLE_LOAN') {
      throw new BadRequestException(`SOS ${sosId} is not a returnable loan`);
    }
    if (sos.loan_status === 'RETURNED') {
      return sos;
    }

    const now = new Date().toISOString();
    if (sos.confirmed_part_id) {
      db.prepare(
        'UPDATE parts_inventory SET quantity = quantity + ?, updated_at = ? WHERE id = ?',
      ).run(sos.quantity_needed, now, sos.confirmed_part_id);
    }

    const timeline = [
      ...sos.timeline,
      {
        status: 'LOAN_REPLACED',
        timestamp: now,
        actor: sos.requester_name,
        note: `Fresh replacement part returned to ${sos.confirmed_supplier_name}'s store. Factory Loan settled.`,
      },
    ];

    db.prepare(
      `UPDATE sos_requests
       SET loan_status = 'RETURNED',
           timeline = ?,
           updated_at = ?
       WHERE id = ?`,
    ).run(JSON.stringify(timeline), now, sosId);

    const updated = this.getById(sosId);
    this.eventsGateway.emitSosUpdated(updated);
    return updated;
  }
}
