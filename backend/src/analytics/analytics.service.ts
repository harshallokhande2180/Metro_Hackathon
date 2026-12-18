import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { seedInitialData } from '../database/seed';
import { EventsGateway } from '../events/events.gateway';

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly dbService: DatabaseService,
    private readonly eventsGateway: EventsGateway,
  ) {}

  resetDemoData() {
    const db = this.dbService.getConnection();
    seedInitialData(db, { forceReset: true });
    this.eventsGateway.emitInventoryUpdated({ reset: true });
    return this.getDashboardStats();
  }

  getDashboardStats() {
    const db = this.dbService.getConnection();

    const nodeCounts = db
      .prepare('SELECT type, COUNT(*) as count FROM nodes GROUP BY type')
      .all() as Array<{ type: string; count: number }>;

    const zoneCounts = db
      .prepare('SELECT zone, COUNT(*) as count FROM nodes GROUP BY zone')
      .all() as Array<{ zone: string; count: number }>;

    const totalParts = (
      db.prepare('SELECT COUNT(*) as count, COALESCE(SUM(quantity), 0) as units FROM parts_inventory').get() as {
        count: number;
        units: number;
      }
    );

    const sosStats = db
      .prepare(
        `SELECT
          COUNT(*) as total_sos,
          SUM(CASE WHEN status = 'DELIVERED_LINE_RESTARTED' THEN 1 ELSE 0 END) as resolved_sos,
          SUM(CASE WHEN status IN ('SOS_SENT', 'PART_CONFIRMED_HELD', 'OUT_FOR_PICKUP') THEN 1 ELSE 0 END) as active_sos,
          COALESCE(SUM(downtime_saved_mins), 0) as total_downtime_saved_mins,
          COALESCE(SUM(money_saved_inr), 0) as total_money_saved_inr
         FROM sos_requests`,
      )
      .get() as Record<string, number>;

    const avgResp = db
      .prepare('SELECT COALESCE(AVG(avg_response_mins), 10) as avg_mins FROM nodes')
      .get() as { avg_mins: number };

    const ingestionCount = db
      .prepare('SELECT COUNT(*) as batches, COALESCE(SUM(items_imported), 0) as items FROM ingestion_logs')
      .get() as { batches: number; items: number };

    const topCategories = db
      .prepare(
        `SELECT category, COUNT(*) as sos_count, COALESCE(SUM(hourly_loss_inr), 0) as risk_exposure_inr
         FROM sos_requests
         GROUP BY category
         ORDER BY sos_count DESC
         LIMIT 5`,
      )
      .all() as Array<{
      category: string;
      sos_count: number;
      risk_exposure_inr: number;
    }>;

    const lowStockAlerts = db
      .prepare(
        `SELECT p.part_code, p.name, p.category, p.quantity, n.name as node_name, n.zone
         FROM parts_inventory p
         JOIN nodes n ON p.node_id = n.id
         WHERE p.quantity <= 3
         ORDER BY p.quantity ASC
         LIMIT 6`,
      )
      .all() as Array<{
      part_code: string;
      name: string;
      category: string;
      quantity: number;
      node_name: string;
      zone: string;
    }>;

    const pendingLoans = db
      .prepare(
        `SELECT id, requester_name, confirmed_supplier_name, confirmed_part_name, loan_due_at
         FROM sos_requests
         WHERE settlement_mode = 'RETURNABLE_LOAN' AND loan_status = 'PENDING_REPLACEMENT'
         ORDER BY created_at DESC`,
      )
      .all() as Array<{
      id: string;
      requester_name: string;
      confirmed_supplier_name: string;
      confirmed_part_name: string;
      loan_due_at: string;
    }>;

    return {
      nodes: {
        total: nodeCounts.reduce((acc, r) => acc + r.count, 0),
        byType: nodeCounts,
        byZone: zoneCounts,
      },
      inventory: {
        uniqueSkus: totalParts.count,
        totalUnits: totalParts.units,
        messyBatchesImported: ingestionCount.batches,
        messyItemsNormalized: ingestionCount.items,
      },
      sos: {
        total: sosStats.total_sos || 0,
        resolved: sosStats.resolved_sos || 0,
        active: sosStats.active_sos || 0,
        totalDowntimeSavedHours:
          Math.round(((sosStats.total_downtime_saved_mins || 0) / 60) * 10) / 10,
        totalMoneySavedInr: sosStats.total_money_saved_inr || 0,
        avgClusterResponseMins: Math.round(avgResp.avg_mins || 10),
      },
      bottleneckInsights: {
        topCategories,
        lowStockAlerts,
        pendingLoans,
      },
      rolloutRoadmap: [
        {
          phase: 'Phase 1: Hingna MIDC Micro-Cluster',
          status: 'LIVE_PILOT',
          target: '10–15 SMEs + 5 Bearing/Sensor Dealers within 5 km',
          focus: 'WhatsApp/Excel onboarding + 2-hour Gate-Pass OTP holds',
        },
        {
          phase: 'Phase 2: MIHAN & Butibori Corridor',
          status: 'EXPANSION',
          target: '50+ manufacturing units across Nagpur industrial belt',
          focus: 'Cross-zone dedicated bike-runner dispatch + shared spares credit',
        },
        {
          phase: 'Phase 3: Vidarbha SME Network',
          status: 'SCALE',
          target: 'Regional industrial clusters (Wardha, Amravati, Chandrapur)',
          focus: 'Predictive critical spares pooling for common machinery',
        },
      ],
    };
  }
}
