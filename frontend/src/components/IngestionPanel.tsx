import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FileSpreadsheet,
  MessageSquareText,
  Sparkles,
  Upload,
} from 'lucide-react';
import { NodeRecord, ParsedPartCandidate } from '../types';
import { api } from '../api';

const SAMPLE_WHATSAPP_TEXT = `1) SKF 6208-2RS ball bearing - 6 pcs - Rs 540
2) Omron E2E-X5ME1 inductive sensor 24V - qty 4 @ 1350
3) Fenner B54 V-belt - 8 nos 340/-
4) AirTAC 4V210-08 solenoid valve 24V DC - 3 pcs - Rs 920`;

export const IngestionPanel: React.FC<{
  nodes: NodeRecord[];
  defaultNodeId: string;
  onCommitted: () => void;
}> = ({ nodes, defaultNodeId, onCommitted }) => {
  const [targetNodeId, setTargetNodeId] = useState(defaultNodeId);
  const [rawText, setRawText] = useState(SAMPLE_WHATSAPP_TEXT);
  const [parsing, setParsing] = useState(false);
  const [committing, setCommitting] = useState(false);

  const [parsedResult, setParsedResult] = useState<{
    engine_used: string;
    sourceType: 'excel' | 'ocr_photo' | 'whatsapp_text';
    filename: string;
    ocr_text?: string;
    detected_headers?: string[];
    items: ParsedPartCandidate[];
  } | null>(null);

  const [logs, setLogs] = useState<Array<Record<string, unknown>>>([]);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!targetNodeId && nodes.length > 0) {
      setTargetNodeId(nodes[0].id);
    }
  }, [nodes, targetNodeId]);

  const loadLogs = () => {
    api.getIngestionLogs().then(setLogs).catch(() => {});
  };

  useEffect(() => {
    loadLogs();
  }, []);

  const handleFileUpload = async (file: File) => {
    setParsing(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await api.parseFile(file, targetNodeId);
      setParsedResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'File parsing failed');
    } finally {
      setParsing(false);
    }
  };

  const handleTextParse = async () => {
    setParsing(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await api.parseText(rawText);
      setParsedResult({
        ...res,
        filename: 'WhatsApp / Paper Register Text',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Text parsing failed');
    } finally {
      setParsing(false);
    }
  };

  const handleTestMessyCsv = async () => {
    const messyCsv = [
      'Mahalaxmi Stores - Rough Stock Register Dec 2026,,,',
      ',,,',
      'Saman ka naam,Part No.,Stock,Rate (Rs)',
      'Heavy Bearing 40x80x18,SKF 6208-2RS,7 pcs,540',
      'Proximity Switch 24V PNP,SICK IME12-04BPSZC0S,5 nos,1290',
      'V Belt B-54 Industrial,PIX B54,12,315',
      'Pneumatic Valve 5/2 G1/4,JANATICS DS254,4 pcs,980',
    ].join('\n');
    const file = new File([messyCsv], 'rough_hingna_stock_register.csv', {
      type: 'text/csv',
    });
    await handleFileUpload(file);
  };

  const handleTestRegisterPhoto = async () => {
    setParsing(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const resp = await fetch('/samples/paper_stock_register.png');
      if (!resp.ok) throw new Error('Sample register image not found');
      const blob = await resp.blob();
      const file = new File([blob], 'paper_stock_register.png', {
        type: 'image/png',
      });
      await handleFileUpload(file);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to load sample image',
      );
      setParsing(false);
    }
  };

  const handleCommit = async () => {
    if (!parsedResult || parsedResult.items.length === 0) return;
    setCommitting(true);
    setErrorMsg('');
    try {
      const res = await api.commitIngestion({
        nodeId: targetNodeId,
        items: parsedResult.items,
        sourceType: parsedResult.sourceType,
        filename: parsedResult.filename,
        engineUsed: parsedResult.engine_used,
      });
      setStatusMsg(
        `Imported ${res.importedCount} normalized parts into ${res.nodeName}! Now searchable across MIDC.`,
      );
      setParsedResult(null);
      loadLogs();
      onCommitted();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Commit failed');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white">
              Imperfect Data Onboarding (Paper Register / Messy Excel / WhatsApp)
            </h2>
            <p className="text-xs text-slate-400">
              Small factories & local shops don’t need an ERP. Upload a photo of a handwritten/printed ledger, a sloppy Excel sheet, or paste WhatsApp stock messages.
            </p>
          </div>
          <div>
            <label className="block text-[10px] uppercase tracking-wider text-slate-400">
              Importing Into Store
            </label>
            <select
              value={targetNodeId}
              onChange={(e) => setTargetNodeId(e.target.value)}
              className="mt-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-white"
            >
              {nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name} ({n.zone})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {/* File / Photo Upload Box */}
          <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-300">
              <FileSpreadsheet className="h-4 w-4" />
              <Camera className="h-4 w-4" />
              Upload Excel / CSV or Register Photo (OCR)
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Supports `.xlsx`, `.xls`, `.csv` (even with messy/Hinglish headers) & `.png`/`.jpg` ledger photos via local Tesseract OCR / Gemini Vision.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300">
                <Upload className="h-3.5 w-3.5" />
                {parsing ? 'Parsing...' : 'Choose File / Photo'}
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv,.png,.jpg,.jpeg,.webp,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFileUpload(f);
                  }}
                />
              </label>
              <button
                onClick={handleTestMessyCsv}
                disabled={parsing}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:border-amber-400"
              >
                Test Messy Hinglish CSV
              </button>
              <button
                onClick={handleTestRegisterPhoto}
                disabled={parsing}
                className="rounded-lg border border-violet-500/40 bg-violet-950/50 px-3 py-2 text-xs font-medium text-violet-200 hover:border-violet-400"
              >
                Test Paper Register Photo (OCR)
              </button>
            </div>
          </div>

          {/* WhatsApp / Raw Register Text Box */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-sm font-semibold text-sky-300">
                <MessageSquareText className="h-4 w-4" />
                Paste WhatsApp / Handwritten List
              </span>
              <button
                onClick={() => setRawText(SAMPLE_WHATSAPP_TEXT)}
                className="text-[11px] text-slate-400 underline hover:text-white"
              >
                Reset sample
              </button>
            </div>
            <textarea
              rows={4}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900 p-2 font-mono text-xs text-slate-200 focus:border-sky-400 focus:outline-none"
            />
            <button
              onClick={handleTextParse}
              disabled={parsing}
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {parsing ? 'Extracting...' : 'Normalize Text into Stock'}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-3 rounded-lg bg-rose-500/20 px-3 py-2 text-xs text-rose-300">
            {errorMsg}
          </div>
        )}
        {statusMsg && (
          <div className="mt-3 flex items-center gap-2 rounded-lg bg-emerald-500/20 px-3 py-2 text-xs font-medium text-emerald-300">
            <CheckCircle2 className="h-4 w-4" />
            {statusMsg}
          </div>
        )}
      </div>

      {/* Parsed Preview Table */}
      {parsedResult && (
        <div className="rounded-xl border border-emerald-500/30 bg-slate-900/90 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
            <div>
              <h3 className="text-sm font-bold text-white">
                Extracted Preview ({parsedResult.items.length} parts detected)
              </h3>
              <p className="text-xs text-emerald-300">
                Engine: {parsedResult.engine_used}
                {parsedResult.detected_headers &&
                  parsedResult.detected_headers.length > 0 &&
                  ` • Mapped Headers: ${parsedResult.detected_headers.join(', ')}`}
              </p>
            </div>
            <button
              onClick={handleCommit}
              disabled={committing || parsedResult.items.length === 0}
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {committing ? 'Saving...' : 'Confirm & Publish to Search'}
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Code</th>
                  <th className="py-2 pr-3">Normalized Name</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Auto-Compatible</th>
                  <th className="py-2 pr-3">Qty</th>
                  <th className="py-2 pr-3">Price</th>
                  <th className="py-2">Confidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-slate-200">
                {parsedResult.items.map((item, idx) => (
                  <tr key={idx}>
                    <td className="py-2 pr-3 font-mono font-semibold text-amber-300">
                      {item.part_code}
                    </td>
                    <td className="py-2 pr-3">{item.name}</td>
                    <td className="py-2 pr-3">
                      <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px]">
                        {item.category}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-[11px] text-violet-300">
                      {item.compatible_codes.join(', ') || '—'}
                    </td>
                    <td className="py-2 pr-3 font-semibold">{item.quantity}</td>
                    <td className="py-2 pr-3">₹{item.unit_price}</td>
                    <td className="py-2 text-emerald-300">
                      {Math.round(item.confidence * 100)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Recent Ingestion Audit Log */}
      {logs.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Recent Messy-Data Ingestion Logs
          </h4>
          <div className="space-y-1.5 text-xs text-slate-300">
            {logs.map((l) => (
              <div
                key={String(l.id)}
                className="flex flex-wrap items-center justify-between gap-2 rounded bg-slate-950/60 px-3 py-1.5"
              >
                <span>
                  <strong>{String(l.node_name)}</strong> imported{' '}
                  <span className="text-emerald-300 font-semibold">
                    {String(l.items_imported)} parts
                  </span>{' '}
                  from <code>{String(l.filename)}</code>
                </span>
                <span className="text-[11px] text-slate-500">
                  {String(l.engine_used)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
