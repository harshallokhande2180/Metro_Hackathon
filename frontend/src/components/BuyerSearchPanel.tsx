import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Camera,
  MapPin,
  Mic,
  MicOff,
  Radio,
  Search,
  Sparkles,
  Timer,
  Zap,
} from 'lucide-react';
import { NodeRecord, SearchMatch, SosRecord } from '../types';
import { api } from '../api';

const QUICK_QUERIES = [
  '6205-2RS',
  '24V proximity sensor',
  'B52 belt',
  '5/2 solenoid valve',
  'LC1D18 contactor',
];

export const BuyerSearchPanel: React.FC<{
  nodes: NodeRecord[];
  requesterNodeId: string;
  onChangeRequester: (id: string) => void;
  onSosCreated: (sos: SosRecord) => void;
}> = ({ nodes, requesterNodeId, onChangeRequester, onSosCreated }) => {
  const factories = nodes.filter((n) => n.type === 'factory');
  const currentFactory =
    nodes.find((n) => n.id === requesterNodeId) || factories[0];

  const [query, setQuery] = useState('6205-2RS');
  const [category, setCategory] = useState('all');
  const [radiusKm, setRadiusKm] = useState(15);
  const [matches, setMatches] = useState<SearchMatch[]>([]);
  const [searching, setSearching] = useState(false);

  const [machineName, setMachineName] = useState('CNC Gear Hobber Line #3');
  const [qtyNeeded, setQtyNeeded] = useState(1);
  const [sosNotes, setSosNotes] = useState(
    'Line stopped mid-shift, need urgent pickup',
  );
  const [broadcasting, setBroadcasting] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [identifyingPhoto, setIdentifyingPhoto] = useState(false);
  const [listening, setListening] = useState(false);
  const [photoInsight, setPhotoInsight] = useState<{
    note: string;
    engine: string;
    confidence: number;
  } | null>(null);

  const runSearch = async (overrideQ?: string, overrideCat?: string) => {
    const q = overrideQ !== undefined ? overrideQ : query;
    const cat = overrideCat !== undefined ? overrideCat : category;
    setSearching(true);
    try {
      const res = await api.searchParts({
        q,
        requesterNodeId,
        category: cat,
        maxRadiusKm: radiusKm,
      });
      setMatches(res);
    } finally {
      setSearching(false);
    }
  };

  const handleBrokenPhotoUpload = async (file: File) => {
    setIdentifyingPhoto(true);
    setPhotoInsight(null);
    try {
      const res = await api.identifyPartPhoto(file);
      setQuery(res.suggestedQuery);
      setCategory(res.category || 'all');
      setPhotoInsight({
        note: res.inspectionNote,
        engine: res.engineUsed,
        confidence: res.confidence,
      });
      await runSearch(res.suggestedQuery, res.category || 'all');
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Photo identification failed',
      );
    } finally {
      setIdentifyingPhoto(false);
    }
  };

  const handleTestBrokenBearing = async () => {
    setIdentifyingPhoto(true);
    try {
      const resp = await fetch('/samples/broken_bearing_6205.png');
      const blob = await resp.blob();
      const file = new File([blob], 'broken_bearing_6205.png', {
        type: 'image/png',
      });
      await handleBrokenPhotoUpload(file);
    } catch {
      setIdentifyingPhoto(false);
    }
  };

  const handleVoiceSearch = () => {
    const SpeechRec =
      (
        window as unknown as {
          SpeechRecognition?: new () => {
            lang: string;
            interimResults: boolean;
            onresult: (e: {
              results: ArrayLike<ArrayLike<{ transcript: string }>>;
            }) => void;
            onerror: () => void;
            onend: () => void;
            start: () => void;
          };
          webkitSpeechRecognition?: new () => {
            lang: string;
            interimResults: boolean;
            onresult: (e: {
              results: ArrayLike<ArrayLike<{ transcript: string }>>;
            }) => void;
            onerror: () => void;
            onend: () => void;
            start: () => void;
          };
        }
      ).SpeechRecognition ||
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => {
            lang: string;
            interimResults: boolean;
            onresult: (e: {
              results: ArrayLike<ArrayLike<{ transcript: string }>>;
            }) => void;
            onerror: () => void;
            onend: () => void;
            start: () => void;
          };
        }
      ).webkitSpeechRecognition;

    if (!SpeechRec) {
      setFeedback(
        'Voice input requires Chrome/Edge Web Speech API. Type or use Broken Part Photo.',
      );
      return;
    }

    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (e) => {
      const spoken = e.results?.[0]?.[0]?.transcript?.trim();
      if (spoken) {
        setQuery(spoken);
        void runSearch(spoken);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  useEffect(() => {
    if (requesterNodeId) {
      void runSearch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requesterNodeId, category, radiusKm]);

  const handleBroadcastSos = async (prefillMatch?: SearchMatch) => {
    setBroadcasting(true);
    setFeedback('');
    try {
      const created = await api.createSos({
        requesterNodeId,
        machineName,
        partQuery: prefillMatch ? prefillMatch.part.part_code : query || 'Urgent Spare Part',
        partCode: prefillMatch ? prefillMatch.part.part_code : query,
        category: prefillMatch ? prefillMatch.part.category : category,
        quantityNeeded: qtyNeeded,
        urgency: 'CRITICAL_LINE_DOWN',
        hourlyLossInr: currentFactory?.downtime_cost_per_hour || 18500,
        radiusKm,
        notes: prefillMatch
          ? `Targeting ${prefillMatch.supplier.name} (${prefillMatch.distanceKm} km) + nearby cluster`
          : sosNotes,
      });
      onSosCreated(created);
      setFeedback(
        `SOS ${created.id} broadcast to ${created.targetNodes?.length ?? 0} nearby nodes within ${radiusKm} km!`,
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'SOS failed');
    } finally {
      setBroadcasting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Factory Selector + Downtime Meter */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Your Factory (Line-Down Requester)
            </label>
            <select
              value={requesterNodeId}
              onChange={(e) => onChangeRequester(e.target.value)}
              className="mt-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-medium text-white"
            >
              {factories.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.zone})
                </option>
              ))}
            </select>
          </div>
          {currentFactory && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3.5 py-2 text-right">
              <div className="text-[11px] text-rose-300">
                Line Stoppage Burn Rate
              </div>
              <div className="text-lg font-bold text-rose-400">
                ₹{currentFactory.downtime_cost_per_hour.toLocaleString('en-IN')} / hr
              </div>
            </div>
          )}
        </div>

        {/* Search Bar */}
        <div className="mt-4 flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && runSearch()}
              placeholder="Part code, specs, or keyword (e.g. 6205, 24V sensor, B52)"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-10 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleVoiceSearch}
              title="Hands-free Voice Search (en-IN)"
              className={`absolute right-2 top-1.5 rounded-md p-1 transition ${
                listening
                  ? 'bg-rose-500 text-white animate-pulse'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-amber-300'
              }`}
            >
              {listening ? (
                <MicOff className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </button>
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
          >
            <option value="all">All Categories</option>
            <option value="bearing">Bearings</option>
            <option value="sensor">Sensors</option>
            <option value="belt">Belts</option>
            <option value="valve">Valves</option>
            <option value="seal">Oil Seals</option>
            <option value="motor_electrical">Contactors / Electrical</option>
          </select>
          <select
            value={radiusKm}
            onChange={(e) => setRadiusKm(Number(e.target.value))}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
          >
            <option value={5}>Within 5 km</option>
            <option value={10}>Within 10 km</option>
            <option value={15}>Within 15 km</option>
            <option value={30}>Within 30 km (MIDC + MIHAN + Butibori)</option>
          </select>
          <button
            onClick={() => runSearch()}
            className="rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-300"
          >
            {searching ? 'Searching...' : 'Find Nearby'}
          </button>
        </div>

        {/* Quick-test Chips & Broken Part Photo Search */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-400">Try urgent queries:</span>
            {QUICK_QUERIES.map((q) => (
              <button
                key={q}
                onClick={() => {
                  setQuery(q);
                  void runSearch(q);
                }}
                className="rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-0.5 text-[11px] text-slate-300 hover:border-amber-400 hover:text-amber-300"
              >
                {q}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-sky-500/40 bg-sky-950/50 px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:border-sky-400">
              <Camera className="h-3 w-3" />
              {identifyingPhoto ? 'Scanning Part...' : 'Broken Part Photo'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleBrokenPhotoUpload(f);
                }}
              />
            </label>
            <button
              onClick={handleTestBrokenBearing}
              disabled={identifyingPhoto}
              className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] text-slate-300 hover:border-sky-400"
            >
              Test Sample Bearing Photo
            </button>
          </div>
        </div>
        {photoInsight && (
          <div className="mt-2.5 rounded-lg border border-sky-500/30 bg-sky-950/30 px-3 py-2 text-xs text-sky-200">
            <strong>{photoInsight.engine}</strong> ({Math.round(photoInsight.confidence * 100)}%):{' '}
            {photoInsight.note}
          </div>
        )}
      </div>

      {/* Live Line-Down SOS Broadcast Bar */}
      <div className="rounded-xl border border-rose-500/30 bg-gradient-to-r from-rose-950/40 via-slate-900 to-slate-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-rose-300">
              <Radio className="h-4 w-4 animate-pulse text-rose-400" />
              Can’t wait or part not listed? Broadcast Live Line-Down SOS
            </h3>
            <p className="text-xs text-slate-400">
              Instantly pings nearby MIDC dealers, repair shops & partner factory stores within {radiusKm} km.
            </p>
          </div>
          <button
            onClick={() => handleBroadcastSos()}
            disabled={broadcasting}
            className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold uppercase tracking-wide text-white shadow-lg shadow-rose-950/50 hover:bg-rose-500 disabled:opacity-50"
          >
            <Zap className="h-4 w-4" />
            {broadcasting ? 'Broadcasting...' : 'Broadcast SOS Now'}
          </button>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <input
            type="text"
            value={machineName}
            onChange={(e) => setMachineName(e.target.value)}
            placeholder="Stopped Machine / Line"
            className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
          />
          <input
            type="number"
            min={1}
            value={qtyNeeded}
            onChange={(e) => setQtyNeeded(Math.max(1, Number(e.target.value)))}
            placeholder="Qty needed"
            className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
          />
          <input
            type="text"
            value={sosNotes}
            onChange={(e) => setSosNotes(e.target.value)}
            placeholder="Urgency / dimension note"
            className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
          />
        </div>
        {feedback && (
          <div className="mt-2 rounded bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-300">
            {feedback}
          </div>
        )}
      </div>

      {/* Matched Results */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Matched Nearby Stock ({matches.length} found)
          </h4>
          <span className="text-[11px] text-slate-500">
            Privacy-safe: only matching items shown, full stores remain hidden
          </span>
        </div>

        {matches.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">
            No pre-indexed stock matched "{query}" within {radiusKm} km. Hit{' '}
            <strong className="text-rose-300">Broadcast SOS Now</strong> above to ping unindexed shops & factory stores!
          </div>
        ) : (
          matches.map((m) => (
            <div
              key={m.part.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 hover:border-amber-400/50"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold text-amber-300">
                    {m.part.part_code}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      m.matchType === 'EXACT_CODE'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : m.matchType === 'COMPATIBLE_EQUIVALENT'
                          ? 'bg-violet-500/20 text-violet-300'
                          : 'bg-sky-500/20 text-sky-300'
                    }`}
                  >
                    {m.matchType === 'COMPATIBLE_EQUIVALENT' && (
                      <Sparkles className="h-2.5 w-2.5" />
                    )}
                    {m.matchType.replace(/_/g, ' ')}
                  </span>
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                    {m.supplier.type === 'factory'
                      ? 'Partner Factory Surplus'
                      : m.supplier.type === 'repair_shop'
                        ? 'Repair Shop'
                        : 'Local Dealer'}
                  </span>
                </div>
                <div className="text-sm font-medium text-white">
                  {m.part.name}
                </div>
                <div className="text-xs text-slate-400">
                  {m.part.specs} •{' '}
                  <span className="text-slate-300">
                    Qty: {m.part.quantity} ({m.part.condition})
                  </span>
                </div>
                {m.part.compatible_codes.length > 0 && (
                  <div className="text-[11px] text-violet-300">
                    Compatible with: {m.part.compatible_codes.join(', ')}
                  </div>
                )}
                {m.compatibilityNote && (
                  <div className="inline-flex items-center gap-1 rounded bg-slate-800/90 px-2 py-0.5 text-[11px] text-amber-200/90">
                    <AlertCircle className="h-3 w-3 shrink-0 text-amber-400" />
                    {m.compatibilityNote}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-slate-300">
                  <span className="font-semibold text-white">
                    {m.supplier.name}
                  </span>
                  <span className="inline-flex items-center gap-1 text-sky-300">
                    <MapPin className="h-3 w-3" />
                    {m.distanceKm} km ({m.supplier.zone})
                  </span>
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <Timer className="h-3 w-3" />~{m.estimatedPickupMins} mins pickup
                  </span>
                </div>
              </div>

              <div className="flex flex-col items-end gap-2">
                <div className="text-right">
                  <div className="text-lg font-bold text-white">
                    ₹{m.part.unit_price}
                  </div>
                  <div className="text-[11px] text-slate-400">per unit</div>
                </div>
                <button
                  onClick={() => handleBroadcastSos(m)}
                  disabled={broadcasting}
                  className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
                >
                  Request & Hold Now
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
