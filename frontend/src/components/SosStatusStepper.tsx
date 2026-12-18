import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flame,
  IndianRupee,
  KeyRound,
  MessageCircle,
  Navigation,
  Printer,
  Radar,
  RefreshCw,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { NodeRecord, SosRecord } from '../types';
import { Lang, TRANSLATIONS } from '../i18n';
import { api } from '../api';

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

const STEPS: Array<{
  key: SosRecord['status'];
  label: string;
}> = [
  { key: 'SOS_SENT', label: 'SOS Sent' },
  { key: 'PART_CONFIRMED_HELD', label: 'Confirmed & Held' },
  { key: 'OUT_FOR_PICKUP', label: 'Out for Pickup' },
  { key: 'DELIVERED_LINE_RESTARTED', label: 'Line Restarted' },
];

export const SosStatusStepper: React.FC<{
  sos: SosRecord;
  nodes?: NodeRecord[];
  lang?: Lang;
  role: 'buyer' | 'supplier' | 'demo';
  onUpdated: (updated: SosRecord) => void;
}> = ({ sos, nodes = [], lang = 'en', role, onUpdated }) => {
  const t = TRANSLATIONS[lang];
  const supplierNode = nodes.find((n) => n.id === sos.confirmed_supplier_id);
  const mapsUrl = supplierNode
    ? `https://www.google.com/maps/dir/?api=1&destination=${supplierNode.lat},${supplierNode.lng}`
    : null;
  const whatsappText = encodeURIComponent(
    `${t.whatsappPrefix} (${sos.id})\nPart: ${sos.confirmed_part_name || sos.part_query} (Qty: ${sos.quantity_needed})\nPickup From: ${sos.confirmed_supplier_name}${supplierNode ? ` (${supplierNode.address})` : ''}\nGate-Pass OTP: ${sos.pickup_otp}\nPrice: ₹${sos.quoted_price}`,
  );
  const whatsappUrl = `https://wa.me/?text=${whatsappText}`;
  const [runnerName, setRunnerName] = useState('');
  const [pickupMode, setPickupMode] = useState<'SELF_RUNNER' | 'LOCAL_RIDER'>(
    'LOCAL_RIDER',
  );
  const [otpInput, setOtpInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showChallan, setShowChallan] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const isActive =
    sos.status !== 'DELIVERED_LINE_RESTARTED' && sos.status !== 'CANCELLED';

  useEffect(() => {
    if (!isActive) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [isActive]);

  const elapsedMs = Math.max(0, nowMs - new Date(sos.created_at).getTime());
  const burnedInr = Math.round(
    (elapsedMs / 3600000) * (sos.hourly_loss_inr || 15000),
  );
  const holdRemainingMs = sos.hold_expires_at
    ? Math.max(0, new Date(sos.hold_expires_at).getTime() - nowMs)
    : 0;

  const handleSelectOffer = async (offerId: string) => {
    setBusy(true);
    setError('');
    try {
      const updated = await api.selectSosOffer(sos.id, offerId);
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to lock offer');
    } finally {
      setBusy(false);
    }
  };

  const handleEscalate = async () => {
    setBusy(true);
    setError('');
    try {
      const updated = await api.escalateSos(sos.id);
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Escalation failed');
    } finally {
      setBusy(false);
    }
  };

  const handleReturnLoan = async () => {
    setBusy(true);
    setError('');
    try {
      const updated = await api.returnLoan(sos.id);
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Loan return failed');
    } finally {
      setBusy(false);
    }
  };

  const handlePrintChallan = () => {
    const win = window.open('', '_blank', 'width=760,height=820');
    if (!win) {
      setShowChallan((v) => !v);
      return;
    }
    const buyerNode = nodes.find((n) => n.id === sos.requester_node_id);
    win.document.write(`
      <html>
        <head><title>SpareBridge Nagpur Gate-Pass ${sos.id}</title></head>
        <body style="font-family:Arial,sans-serif;padding:28px;color:#111;max-width:720px;margin:auto;">
          <div style="border:2px solid #111;padding:20px;">
            <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #111;padding-bottom:10px;">
              <div>
                <h2 style="margin:0;">SPAREBRIDGE NAGPUR — SECURITY GATE-PASS & CHALLAN</h2>
                <div style="font-size:12px;color:#444;">Nagpur Emergency Industrial Spare-Part Dispatch</div>
              </div>
              <div style="text-align:right;">
                <div style="font-size:18px;font-weight:bold;">${sos.id}</div>
                <div style="font-size:12px;">OTP: <strong style="font-size:16px;">${sos.pickup_otp || 'N/A'}</strong></div>
              </div>
            </div>
            <table style="width:100%;border-collapse:collapse;margin-top:14px;font-size:13px;">
              <tr><td style="padding:6px;border:1px solid #ccc;"><strong>Receiving Factory</strong></td><td style="padding:6px;border:1px solid #ccc;">${sos.requester_name} (${buyerNode?.address || 'MIDC Nagpur'})</td></tr>
              <tr><td style="padding:6px;border:1px solid #ccc;"><strong>Issuing Store / Supplier</strong></td><td style="padding:6px;border:1px solid #ccc;">${sos.confirmed_supplier_name || ''} (${supplierNode?.address || 'Nagpur'})</td></tr>
              <tr><td style="padding:6px;border:1px solid #ccc;"><strong>Spare Part & Qty</strong></td><td style="padding:6px;border:1px solid #ccc;">${sos.confirmed_part_name || sos.part_query} — Qty: ${sos.quantity_needed}</td></tr>
              <tr><td style="padding:6px;border:1px solid #ccc;"><strong>Settlement Mode</strong></td><td style="padding:6px;border:1px solid #ccc;">${sos.settlement_mode === 'RETURNABLE_LOAN' ? '48-HR RETURNABLE FACTORY LOAN (₹0)' : `DIRECT PURCHASE (₹${sos.quoted_price})`}</td></tr>
              <tr><td style="padding:6px;border:1px solid #ccc;"><strong>Carrier / Runner</strong></td><td style="padding:6px;border:1px solid #ccc;">${sos.runner_name || 'Authorized Factory Runner'}</td></tr>
            </table>
            <div style="display:flex;justify-content:space-between;margin-top:42px;font-size:12px;">
              <div style="border-top:1px solid #111;width:30%;padding-top:6px;">Supplier Store Sign</div>
              <div style="border-top:1px solid #111;width:30%;padding-top:6px;">MIDC Security Gate Stamp</div>
              <div style="border-top:1px solid #111;width:30%;padding-top:6px;">Receiving Engineer Sign</div>
            </div>
          </div>
          <script>window.print();</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  const upiUrl = `upi://pay?pa=sparebridge.midc@upi&pn=${encodeURIComponent(
    sos.confirmed_supplier_name || 'MIDC Supplier',
  )}&am=${sos.quoted_price || 0}&tn=${encodeURIComponent(`SOS ${sos.id}`)}&cu=INR`;

  const activeIdx = Math.max(
    0,
    STEPS.findIndex((s) => s.key === sos.status),
  );

  const handleDispatch = async () => {
    setBusy(true);
    setError('');
    try {
      const updated = await api.dispatchSos(sos.id, {
        pickupMode,
        runnerName: runnerName.trim() || undefined,
      });
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to dispatch');
    } finally {
      setBusy(false);
    }
  };

  const handleComplete = async () => {
    setBusy(true);
    setError('');
    try {
      const updated = await api.completeSos(
        sos.id,
        otpInput.trim() || sos.pickup_otp || '',
      );
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-700/80 bg-slate-900/90 p-4 shadow-lg">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded bg-amber-500/20 px-2 py-0.5 font-mono text-xs font-semibold text-amber-300">
              {sos.id}
            </span>
            <span className="text-sm font-semibold text-white">
              {sos.part_query}
            </span>
            <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
              Qty: {sos.quantity_needed}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {sos.requester_name} • {sos.machine_name} •{' '}
            <span className="text-rose-400 font-medium">
              ₹{sos.hourly_loss_inr.toLocaleString('en-IN')}/hr loss
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isActive && (
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-950/60 px-2.5 py-1 font-mono text-[11px] font-bold text-rose-300">
              <Flame className="h-3.5 w-3.5 text-rose-400 animate-pulse" />
              Stopped {formatDuration(elapsedMs)} • ₹{burnedInr.toLocaleString('en-IN')} burning
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
              sos.status === 'DELIVERED_LINE_RESTARTED'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                : sos.status === 'SOS_SENT'
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30 animate-pulse'
                  : 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
            }`}
          >
            {sos.status === 'SOS_SENT' && <AlertTriangle className="h-3.5 w-3.5" />}
            {sos.status === 'DELIVERED_LINE_RESTARTED' && (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            {sos.status.replace(/_/g, ' ')}
          </span>
        </div>
      </div>

      {/* 4-Step Progress Bar */}
      <div className="my-4 grid grid-cols-4 gap-2">
        {STEPS.map((step, idx) => {
          const done = idx <= activeIdx;
          const current = idx === activeIdx;
          return (
            <div key={step.key} className="flex flex-col gap-1.5">
              <div
                className={`h-2 rounded-full transition-all ${
                  done
                    ? sos.status === 'DELIVERED_LINE_RESTARTED'
                      ? 'bg-emerald-500'
                      : 'bg-amber-400'
                    : 'bg-slate-800'
                }`}
              />
              <span
                className={`text-[11px] font-medium ${
                  current
                    ? 'text-white'
                    : done
                      ? 'text-slate-300'
                      : 'text-slate-500'
                }`}
              >
                {idx + 1}. {step.label}
              </span>
            </div>
          );
        })}
      </div>

      {/* Multi-Offer Comparison when SOS_SENT */}
      {sos.status === 'SOS_SENT' && sos.offers && sos.offers.length > 0 && (
        <div className="mb-3 rounded-lg border border-amber-500/35 bg-amber-950/20 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold text-amber-300">
              Incoming Supplier Offers ({sos.offers.length}) — Compare Price & ETA
            </span>
            <span className="text-[11px] text-slate-400">
              Sorted by best price & proximity
            </span>
          </div>
          <div className="space-y-2">
            {sos.offers.map((offer) => (
              <div
                key={offer.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-semibold text-white">
                    {offer.supplier_name}{' '}
                    {offer.is_compatible === 1 && (
                      <span className="ml-1 rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] text-violet-300">
                        Compatible
                      </span>
                    )}
                  </div>
                  <div className="text-slate-400">
                    {offer.part_name} • {offer.distance_km} km • ~
                    {offer.estimated_pickup_mins} mins pickup
                    {offer.note ? ` • "${offer.note}"` : ''}
                  </div>
                </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-bold text-emerald-300">
                      {offer.settlement_mode === 'RETURNABLE_LOAN'
                        ? '48-Hr Loan (₹0)'
                        : `₹${offer.quoted_price}`}
                    </span>
                    {(role === 'buyer' || role === 'demo') && (
                    <button
                      onClick={() => handleSelectOffer(offer.id)}
                      disabled={busy}
                      className="rounded-lg bg-emerald-500 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                    >
                      Accept & Hold 2 Hrs
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Escalate Radius when SOS_SENT */}
      {sos.status === 'SOS_SENT' && (role === 'buyer' || role === 'demo') && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs">
          <span className="text-slate-300">
            Current broadcast radius: <strong>{sos.radius_km} km</strong>
          </span>
          <button
            onClick={handleEscalate}
            disabled={busy || sos.radius_km >= 40}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20 disabled:opacity-40"
          >
            <Radar className="h-3.5 w-3.5" />
            {sos.radius_km >= 40
              ? 'Max Belt Reached (40 km)'
              : 'Escalate Radius (MIHAN / Butibori)'}
          </button>
        </div>
      )}

      {/* Gate-Pass OTP & Hold Info */}
      {sos.confirmed_supplier_name && (
        <div className="mb-3 grid gap-2 rounded-lg border border-emerald-500/25 bg-emerald-950/30 p-3 sm:grid-cols-3">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-emerald-400">
              Confirmed Supplier
            </div>
            <div className="text-xs font-semibold text-white">
              {sos.confirmed_supplier_name}
            </div>
            <div className="text-xs text-slate-300">
              {sos.confirmed_part_name} •{' '}
              {sos.settlement_mode === 'RETURNABLE_LOAN'
                ? '48-Hr Loan (₹0)'
                : `₹${sos.quoted_price}`}
            </div>
            {sos.settlement_mode === 'RETURNABLE_LOAN' && (
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                    sos.loan_status === 'RETURNED'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-violet-500/25 text-violet-200'
                  }`}
                >
                  {sos.loan_status === 'RETURNED'
                    ? 'Replacement Returned ✓'
                    : '48-Hr Replacement Pending'}
                </span>
                {sos.loan_status === 'PENDING_REPLACEMENT' &&
                  sos.status === 'DELIVERED_LINE_RESTARTED' && (
                    <button
                      onClick={handleReturnLoan}
                      disabled={busy}
                      className="inline-flex items-center gap-1 rounded bg-violet-500 px-2 py-0.5 text-[10px] font-bold text-slate-950 hover:bg-violet-400"
                    >
                      <RefreshCw className="h-2.5 w-2.5" />
                      Mark Returned
                    </button>
                  )}
              </div>
            )}
          </div>
          <div>
            <div className="flex items-center gap-1 text-[11px] uppercase tracking-wider text-amber-300">
              <KeyRound className="h-3 w-3" /> Digital Gate-Pass OTP
            </div>
            <div className="mt-0.5 font-mono text-lg font-bold tracking-widest text-amber-300">
              {sos.pickup_otp}
            </div>
          </div>
          <div>
            <div className="flex items-center gap-1 text-[11px] uppercase tracking-wider text-sky-300">
              <Clock className="h-3 w-3" /> 2-Hr Hold & Travel
            </div>
            <div className="text-xs font-semibold text-white">
              ETA ~{sos.estimated_pickup_mins || 15} mins pickup
            </div>
            {isActive && holdRemainingMs > 0 && (
              <div className="font-mono text-[11px] text-amber-300">
                Hold expires: {formatDuration(holdRemainingMs)}
              </div>
            )}
            {sos.runner_name && (
              <div className="text-xs text-sky-300">Runner: {sos.runner_name}</div>
            )}
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {mapsUrl && (
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded bg-sky-500/20 px-2 py-0.5 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/30"
                >
                  <ExternalLink className="h-2.5 w-2.5" />
                  Pickup Route
                </a>
              )}
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/30"
              >
                <MessageCircle className="h-2.5 w-2.5" />
                WhatsApp Pass
              </a>
              <button
                onClick={handlePrintChallan}
                className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/30"
              >
                <Printer className="h-2.5 w-2.5" />
                Gate-Pass Challan
              </button>
              {sos.settlement_mode !== 'RETURNABLE_LOAN' &&
                (sos.quoted_price || 0) > 0 && (
                  <a
                    href={upiUrl}
                    className="inline-flex items-center gap-1 rounded bg-violet-500/20 px-2 py-0.5 text-[10px] font-semibold text-violet-200 hover:bg-violet-500/30"
                  >
                    <IndianRupee className="h-2.5 w-2.5" />
                    UPI Pay ₹{sos.quoted_price}
                  </a>
                )}
            </div>
            {showChallan && (
              <div className="mt-2 rounded border border-slate-700 bg-slate-950 p-2 text-[11px] text-slate-300">
                Gate-Pass {sos.id} • OTP {sos.pickup_otp} • {sos.confirmed_part_name}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Action Buttons by Role & Status */}
      {error && (
        <div className="mb-2 rounded bg-rose-500/20 px-3 py-1.5 text-xs text-rose-300">
          {error}
        </div>
      )}

      {(role === 'buyer' || role === 'demo') &&
        sos.status === 'PART_CONFIRMED_HELD' && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-sky-500/30 bg-sky-950/30 p-2.5">
            <select
              value={pickupMode}
              onChange={(e) =>
                setPickupMode(e.target.value as 'SELF_RUNNER' | 'LOCAL_RIDER')
              }
              className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
            >
              <option value="LOCAL_RIDER">Assign Local MIDC Rider</option>
              <option value="SELF_RUNNER">Send Factory Bike Runner</option>
            </select>
            <input
              type="text"
              value={runnerName}
              onChange={(e) => setRunnerName(e.target.value)}
              placeholder="Runner name (optional)"
              className="flex-1 min-w-[140px] rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white placeholder-slate-500"
            />
            <button
              onClick={handleDispatch}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              <Truck className="h-3.5 w-3.5" />
              Dispatch Pickup
            </button>
          </div>
        )}

      {(role === 'buyer' || role === 'supplier' || role === 'demo') &&
        (sos.status === 'OUT_FOR_PICKUP' ||
          sos.status === 'PART_CONFIRMED_HELD') && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-emerald-500/30 bg-slate-800/60 p-2.5">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <input
              type="text"
              value={otpInput}
              onChange={(e) => setOtpInput(e.target.value)}
              placeholder={`Enter Gate-Pass OTP (${sos.pickup_otp})`}
              className="w-48 rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-white placeholder-slate-500"
            />
            <button
              onClick={handleComplete}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Verify OTP & Restart Line
            </button>
          </div>
        )}

      {sos.status === 'DELIVERED_LINE_RESTARTED' && sos.money_saved_inr && (
        <div className="mb-3 flex items-center justify-between rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          <span className="flex items-center gap-1.5 font-medium">
            <Navigation className="h-3.5 w-3.5 text-emerald-400" />
            Downtime Prevented: ~{Math.round((sos.downtime_saved_mins || 180) / 60)}{' '}
            hrs
          </span>
          <span className="font-bold text-emerald-300">
            ₹{sos.money_saved_inr.toLocaleString('en-IN')} Saved
          </span>
        </div>
      )}

      {/* Timeline */}
      <div className="space-y-1.5 border-t border-slate-800/80 pt-2.5">
        {sos.timeline.map((entry, idx) => (
          <div key={idx} className="flex items-start gap-2 text-xs">
            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
            <div className="text-slate-300">
              <span className="font-semibold text-slate-100">{entry.actor}:</span>{' '}
              {entry.note}{' '}
              <span className="text-[10px] text-slate-500">
                ({new Date(entry.timestamp).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })})
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
