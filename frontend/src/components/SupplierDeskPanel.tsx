import React, { useEffect, useState } from 'react';
import { BellRing, Check, Lock, Package, Send, Store } from 'lucide-react';
import { NodeRecord, SosRecord } from '../types';
import { Lang, TRANSLATIONS } from '../i18n';
import { api } from '../api';

export const SupplierDeskPanel: React.FC<{
  nodes: NodeRecord[];
  supplierNodeId: string;
  onChangeSupplier: (id: string) => void;
  sosList: SosRecord[];
  lang?: Lang;
  onChangeLang?: (lang: Lang) => void;
  onSosUpdated: (updated: SosRecord) => void;
}> = ({
  nodes,
  supplierNodeId,
  onChangeSupplier,
  sosList,
  lang = 'en',
  onChangeLang,
  onSosUpdated,
}) => {
  const t = TRANSLATIONS[lang];
  const suppliers = nodes.filter(
    (n) => n.type === 'dealer' || n.type === 'repair_shop' || n.type === 'factory',
  );
  const currentSupplier = nodes.find((n) => n.id === supplierNodeId);

  const [inventory, setInventory] = useState<Array<Record<string, unknown>>>([]);
  const [priceBySos, setPriceBySos] = useState<Record<string, string>>({});
  const [noteBySos, setNoteBySos] = useState<Record<string, string>>({});
  const [modeBySos, setModeBySos] = useState<
    Record<string, 'PURCHASE' | 'RETURNABLE_LOAN'>
  >({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!supplierNodeId) return;
    api.getNodeInventory(supplierNodeId).then(setInventory).catch(() => {});
  }, [supplierNodeId, sosList]);

  const incomingSos = sosList.filter(
    (s) =>
      s.status === 'SOS_SENT' && s.requester_node_id !== supplierNodeId,
  );

  const findMatchedPart = (sos: SosRecord) =>
    inventory.find((item) =>
      String(item.part_code || '')
        .toLowerCase()
        .includes(sos.part_code.toLowerCase().slice(0, 4)),
    );

  const handleSubmitOffer = async (sos: SosRecord) => {
    setBusyId(sos.id);
    setError('');
    try {
      const matchedItem = findMatchedPart(sos);
      const quoted = Number(
        priceBySos[sos.id] || (matchedItem ? matchedItem.unit_price : 420),
      );
      const mode = modeBySos[sos.id] || 'PURCHASE';
      const updated = await api.submitSosOffer(sos.id, {
        supplierNodeId,
        partId: matchedItem ? String(matchedItem.id) : undefined,
        partName: matchedItem
          ? `${matchedItem.part_code} — ${matchedItem.name}`
          : sos.part_query,
        isCompatible: matchedItem
          ? !String(matchedItem.part_code)
              .toLowerCase()
              .includes(sos.part_code.toLowerCase())
          : false,
        settlementMode: mode,
        quotedPrice: mode === 'RETURNABLE_LOAN' ? 0 : quoted,
        note:
          noteBySos[sos.id] ||
          (mode === 'RETURNABLE_LOAN'
            ? '48-Hr Factory Spare Loan — replace within 2 days'
            : 'Available at counter for immediate pickup'),
      });
      onSosUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit offer');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmHold = async (sos: SosRecord) => {
    setBusyId(sos.id);
    setError('');
    try {
      const matchedItem = findMatchedPart(sos);
      const quoted = Number(
        priceBySos[sos.id] ||
          (matchedItem ? matchedItem.unit_price : 450),
      );
      const mode = modeBySos[sos.id] || 'PURCHASE';
      const updated = await api.confirmSos(sos.id, {
        supplierNodeId,
        partId: matchedItem ? String(matchedItem.id) : undefined,
        partName: matchedItem
          ? `${matchedItem.part_code} — ${matchedItem.name}`
          : sos.part_query,
        settlementMode: mode,
        quotedPrice: mode === 'RETURNABLE_LOAN' ? 0 : quoted,
        note:
          noteBySos[sos.id] ||
          (mode === 'RETURNABLE_LOAN'
            ? '48-Hr Factory Spare Loan'
            : 'Ready at counter for immediate pickup'),
      });
      onSosUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to confirm SOS');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {t.supplierHeader}
            </label>
            <select
              value={supplierNodeId}
              onChange={(e) => onChangeSupplier(e.target.value)}
              className="mt-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-medium text-white"
            >
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.type.replace('_', ' ')} • {s.zone})
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onChangeLang && (
              <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-[11px]">
                {(
                  [
                    ['en', 'EN'],
                    ['hi', 'हिंदी'],
                    ['mr', 'मराठी'],
                  ] as const
                ).map(([code, label]) => (
                  <button
                    key={code}
                    onClick={() => onChangeLang(code)}
                    className={`rounded-md px-2 py-1 font-semibold ${
                      lang === code
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {currentSupplier && (
              <div className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-300">
                <Store className="h-4 w-4 text-amber-400" />
                <span>{currentSupplier.contact_person}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-lg bg-rose-500/20 px-3 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* Live Incoming SOS Alerts */}
      <div className="rounded-xl border border-amber-500/30 bg-slate-900/90 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-bold text-amber-300">
            <BellRing className="h-4 w-4 text-amber-400" />
            {t.liveAlerts} ({incomingSos.length})
          </h3>
          <span className="text-[11px] text-slate-400">{t.realtimeSub}</span>
        </div>

        {incomingSos.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-700 p-4 text-center text-xs text-slate-400">
            {t.noAlerts}
          </div>
        ) : (
          <div className="space-y-3">
            {incomingSos.map((sos) => {
              const myOffer = sos.offers?.find(
                (o) => o.supplier_node_id === supplierNodeId,
              );
              return (
                <div
                  key={sos.id}
                  className="rounded-lg border border-amber-500/40 bg-amber-950/20 p-3.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-rose-500/20 px-2 py-0.5 font-mono text-xs font-bold text-rose-300">
                          {sos.id} {t.urgentTag}
                        </span>
                        <span className="text-sm font-bold text-white">
                          {sos.part_query} (Qty: {sos.quantity_needed})
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-slate-300">
                        {t.fromLabel}: <strong>{sos.requester_name}</strong> •{' '}
                        {sos.machine_name}
                      </div>
                      {myOffer && (
                        <div className="mt-1 text-[11px] font-medium text-emerald-300">
                          ✓ Offer sent: ₹{myOffer.quoted_price} ({myOffer.distance_km} km)
                        </div>
                      )}
                      {sos.notes && (
                        <div className="mt-0.5 text-xs text-slate-400">
                          Note: {sos.notes}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <select
                      value={modeBySos[sos.id] || 'PURCHASE'}
                      onChange={(e) =>
                        setModeBySos((prev) => ({
                          ...prev,
                          [sos.id]: e.target.value as
                            | 'PURCHASE'
                            | 'RETURNABLE_LOAN',
                        }))
                      }
                      className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200"
                    >
                      <option value="PURCHASE">Sale (₹ Cash/UPI)</option>
                      <option value="RETURNABLE_LOAN">
                        48-Hr Factory Loan (₹0)
                      </option>
                    </select>
                    {(modeBySos[sos.id] || 'PURCHASE') === 'PURCHASE' && (
                      <input
                        type="number"
                        value={priceBySos[sos.id] ?? '420'}
                        onChange={(e) =>
                          setPriceBySos((prev) => ({
                            ...prev,
                            [sos.id]: e.target.value,
                          }))
                        }
                        placeholder="Price (₹)"
                        className="w-24 rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                      />
                    )}
                    <input
                      type="text"
                      value={noteBySos[sos.id] ?? ''}
                      onChange={(e) =>
                        setNoteBySos((prev) => ({
                          ...prev,
                          [sos.id]: e.target.value,
                        }))
                      }
                      placeholder="Counter / bay note (e.g. Ready at Gate 2)"
                      className="flex-1 min-w-[140px] rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white placeholder-slate-500"
                    />
                    <button
                      onClick={() => handleSubmitOffer(sos)}
                      disabled={busyId === sos.id}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                    >
                      <Send className="h-3 w-3" />
                      {t.sendOfferBtn}
                    </button>
                    <button
                      onClick={() => handleConfirmHold(sos)}
                      disabled={busyId === sos.id}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {busyId === sos.id ? '...' : t.instantHoldBtn}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Private Store Inventory */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Package className="h-4 w-4 text-sky-400" />
            {t.privateStockTitle} ({inventory.length} SKUs)
          </h4>
          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
            <Lock className="h-3 w-3" /> {t.privateBadge}
          </span>
        </div>
        <div className="max-h-56 overflow-y-auto divide-y divide-slate-800/80">
          {inventory.map((item) => (
            <div
              key={String(item.id)}
              className="flex items-center justify-between py-2 text-xs"
            >
              <div>
                <span className="font-mono font-semibold text-amber-300">
                  {String(item.part_code)}
                </span>{' '}
                <span className="text-slate-200">{String(item.name)}</span>
                <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                  {String(item.source_type)}
                </span>
              </div>
              <div className="text-right text-slate-300">
                Qty: <strong>{String(item.quantity)}</strong> • ₹
                {String(item.unit_price)}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
