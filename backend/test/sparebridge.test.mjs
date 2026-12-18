import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { DatabaseService } from '../dist/database/database.service.js';
import { EventsGateway } from '../dist/events/events.gateway.js';
import { PartsService } from '../dist/parts/parts.service.js';
import { IngestionService } from '../dist/ingestion/ingestion.service.js';
import { SosService } from '../dist/sos/sos.service.js';
import { AnalyticsService } from '../dist/analytics/analytics.service.js';

function createTestContext() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sparebridge-test-'));
  const origCwd = process.cwd();
  process.chdir(tmpDir);

  const dbService = new DatabaseService();
  dbService.onModuleInit();

  const eventsGateway = new EventsGateway();
  const partsService = new PartsService(dbService);
  const ingestionService = new IngestionService(dbService, eventsGateway);
  const sosService = new SosService(dbService, eventsGateway);
  const analyticsService = new AnalyticsService(dbService, eventsGateway);

  return {
    partsService,
    ingestionService,
    sosService,
    analyticsService,
    cleanup: () => {
      dbService.getConnection().close();
      process.chdir(origCwd);
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

test('PartsService matches normalized codes, compatible equivalents, and attaches safety notes', () => {
  const ctx = createTestContext();
  try {
    const hits = ctx.partsService.searchParts({
      q: '6205 2rs',
      requesterNodeId: 'node-hingna-precision',
      maxRadiusKm: 15,
    });
    assert.ok(hits.length >= 2, 'Expected exact + compatible 6205 bearings');
    assert.equal(hits[0].matchType, 'EXACT_CODE');
    assert.ok(hits.some((h) => h.matchType === 'COMPATIBLE_EQUIVALENT'));
    assert.ok(hits.every((h) => Boolean(h.compatibilityNote)));
  } finally {
    ctx.cleanup();
  }
});

test('IngestionService normalizes sloppy Hinglish CSV and raw WhatsApp stock lines', () => {
  const ctx = createTestContext();
  try {
    const csv = Buffer.from(
      [
        'Rough Register,,,',
        'Saman ka naam,Part No.,Stock,Rate (Rs)',
        'Ball Bearing 40mm,SKF 6208-2RS,7 pcs,540',
        'V Belt B54,PIX B54,12,315',
      ].join('\n'),
    );
    const parsedCsv = ctx.ingestionService.parseSpreadsheet(csv, 'messy.csv');
    assert.equal(parsedCsv.items.length, 2);
    assert.equal(parsedCsv.items[0].part_code, 'SKF 6208-2RS');
    assert.equal(parsedCsv.items[0].quantity, 7);
    assert.equal(parsedCsv.items[0].unit_price, 540);

    const textItems = ctx.ingestionService.parseRawStockText(
      '1) Omron E2E-X5ME1 24V Sensor - 4 nos - Rs 1350',
    );
    assert.equal(textItems.length, 1);
    assert.equal(textItems[0].part_code, 'OMRON E2E-X5ME1');
    assert.equal(textItems[0].quantity, 4);
    assert.equal(textItems[0].unit_price, 1350);
  } finally {
    ctx.cleanup();
  }
});

test('SosService handles escalation, returnable loan offers, OTP verification, loan return, and bottleneck analytics', () => {
  const ctx = createTestContext();
  try {
    const sos = ctx.sosService.createSos({
      requesterNodeId: 'node-hingna-precision',
      machineName: 'CNC Hobber #3',
      partQuery: '6205-2RS',
      partCode: '6205-2RS',
      category: 'bearing',
      quantityNeeded: 1,
      radiusKm: 5,
    });
    assert.equal(sos.status, 'SOS_SENT');

    const escalated = ctx.sosService.escalateRadius(sos.id);
    assert.equal(escalated.radius_km, 15);

    const withOffer = ctx.sosService.submitOffer(sos.id, {
      supplierNodeId: 'node-hingna-agro',
      partId: 'part-004',
      partName: 'FAG 6205-2RSR (Surplus Store)',
      isCompatible: true,
      settlementMode: 'RETURNABLE_LOAN',
      quotedPrice: 0,
      note: '48-Hr factory loan',
    });
    assert.equal(withOffer.offers.length, 1);
    assert.equal(withOffer.offers[0].settlement_mode, 'RETURNABLE_LOAN');

    const confirmed = ctx.sosService.selectOffer(sos.id, withOffer.offers[0].id);
    assert.equal(confirmed.status, 'PART_CONFIRMED_HELD');
    assert.equal(confirmed.settlement_mode, 'RETURNABLE_LOAN');
    assert.equal(confirmed.loan_status, 'PENDING_REPLACEMENT');

    assert.throws(
      () => ctx.sosService.completeDelivery(sos.id, { otp: '0000' }),
      /Invalid Gate-Pass OTP/,
    );

    const dispatched = ctx.sosService.dispatchPickup(sos.id, {
      pickupMode: 'SELF_RUNNER',
      runnerName: 'Mahesh Runner',
    });
    assert.equal(dispatched.status, 'OUT_FOR_PICKUP');

    const completed = ctx.sosService.completeDelivery(sos.id, {
      otp: confirmed.pickup_otp,
    });
    assert.equal(completed.status, 'DELIVERED_LINE_RESTARTED');

    const overviewBeforeReturn = ctx.analyticsService.getDashboardStats();
    assert.equal(overviewBeforeReturn.bottleneckInsights.pendingLoans.length, 1);

    const returned = ctx.sosService.markLoanReturned(sos.id);
    assert.equal(returned.loan_status, 'RETURNED');
  } finally {
    ctx.cleanup();
  }
});
