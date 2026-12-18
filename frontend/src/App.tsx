import React, { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import {
  Factory,
  FileUp,
  Map as MapIcon,
  Moon,
  Radio,
  RotateCcw,
  SplitSquareHorizontal,
  Store,
  Sun,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { AnalyticsOverview, NodeRecord, SosRecord } from './types';
import { Lang } from './i18n';
import { api } from './api';
import { BuyerSearchPanel } from './components/BuyerSearchPanel';
import { SupplierDeskPanel } from './components/SupplierDeskPanel';
import { SosStatusStepper } from './components/SosStatusStepper';
import { IngestionPanel } from './components/IngestionPanel';
import { ClusterMapPanel } from './components/ClusterMapPanel';

type Tab = 'split_demo' | 'buyer' | 'supplier' | 'ingestion' | 'map';

export function App() {
  const [tab, setTab] = useState<Tab>('split_demo');
  const [nodes, setNodes] = useState<NodeRecord[]>([]);
  const [sosList, setSosList] = useState<SosRecord[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsOverview | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);

  const [requesterNodeId, setRequesterNodeId] = useState('node-hingna-precision');
  const [supplierNodeId, setSupplierNodeId] = useState('node-dealer-mahalaxmi');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [resetting, setResetting] = useState(false);
  const [lang, setLang] = useState<Lang>('en');
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem('sparebridge-theme') === 'light'
        ? 'light'
        : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('light', theme === 'light');
    try {
      localStorage.setItem('sparebridge-theme', theme);
    } catch {
      // Ignore storage failures
    }
  }, [theme]);

  const playSosChime = useCallback(() => {
    if (!soundEnabled) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(740, ctx.currentTime);
      osc.frequency.setValueAtTime(980, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
    } catch {
      // Ignore if browser blocks audio before user gesture
    }
  }, [soundEnabled]);

  const refreshAll = useCallback(async () => {
    const [n, s, a] = await Promise.all([
      api.getNodes(),
      api.listSos(),
      api.getAnalytics(),
    ]);
    setNodes(n);
    setSosList(s);
    setAnalytics(a);
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    const socket = io('/', { transports: ['websocket', 'polling'] });
    socket.on('connect', () => setSocketConnected(true));
    socket.on('disconnect', () => setSocketConnected(false));

    socket.on('sos:new', (created: SosRecord) => {
      setSosList((prev) => {
        if (prev.some((p) => p.id === created.id)) return prev;
        return [created, ...prev];
      });
      playSosChime();
      void api.getAnalytics().then(setAnalytics).catch(() => {});
    });

    socket.on('sos:updated', (updated: SosRecord) => {
      setSosList((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      void api.getAnalytics().then(setAnalytics).catch(() => {});
    });

    socket.on('inventory:updated', () => {
      void refreshAll();
    });

    return () => {
      socket.disconnect();
    };
  }, [playSosChime, refreshAll]);

  const handleResetDemo = async () => {
    setResetting(true);
    try {
      await api.resetDemo();
      await refreshAll();
    } finally {
      setResetting(false);
    }
  };

  const handleSosCreated = (created: SosRecord) => {
    setSosList((prev) =>
      prev.some((p) => p.id === created.id) ? prev : [created, ...prev],
    );
    void api.getAnalytics().then(setAnalytics).catch(() => {});
  };

  const handleSosUpdated = (updated: SosRecord) => {
    setSosList((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item)),
    );
    void api.getAnalytics().then(setAnalytics).catch(() => {});
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400 text-slate-950 shadow-lg shadow-amber-500/20">
              <Wrench className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-extrabold tracking-tight text-white">
                  SpareBridge <span className="text-amber-400">Nagpur</span>
                </h1>
                <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                  Nagpur • Hingna • MIHAN • Butibori
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Emergency Industrial Spare-Part Discovery & Real-Time SOS Dispatch
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-slate-700 bg-slate-900 p-0.5 text-[11px]">
              {(
                [
                  ['en', 'EN'],
                  ['hi', 'हिंदी'],
                  ['mr', 'मराठी'],
                ] as const
              ).map(([code, label]) => (
                <button
                  key={code}
                  onClick={() => setLang(code)}
                  className={`rounded-full px-2 py-0.5 font-semibold ${
                    lang === code
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              onClick={() =>
                setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
              }
              title={
                theme === 'dark'
                  ? 'Switch to Light Mode'
                  : 'Switch to Dark Mode'
              }
              aria-label={
                theme === 'dark'
                  ? 'Switch to Light Mode'
                  : 'Switch to Dark Mode'
              }
              className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:border-amber-400"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-amber-400" />
                  Light
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-sky-400" />
                  Dark
                </>
              )}
            </button>
            <button
              onClick={() => setSoundEnabled((s) => !s)}
              title={soundEnabled ? 'Mute SOS alert chime' : 'Enable SOS alert chime'}
              className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 hover:border-amber-400"
            >
              {soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5 text-amber-400" />
              ) : (
                <VolumeX className="h-3.5 w-3.5 text-slate-500" />
              )}
              Alert Sound
            </button>
            <button
              onClick={handleResetDemo}
              disabled={resetting}
              className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:border-rose-400 hover:text-rose-200 disabled:opacity-50"
            >
              <RotateCcw className="h-3 w-3" />
              {resetting ? 'Resetting...' : 'Reset Demo'}
            </button>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                socketConnected
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
              }`}
            >
              <Radio className="h-3 w-3 animate-pulse" />
              {socketConnected ? 'Live WebSocket Active' : 'Connecting Socket...'}
            </span>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 pb-2">
          {[
            {
              id: 'split_demo' as Tab,
              label: 'Live 2-Sided Demo',
              icon: SplitSquareHorizontal,
            },
            { id: 'buyer' as Tab, label: 'Factory SOS & Search', icon: Factory },
            { id: 'supplier' as Tab, label: 'Dealer / Store Desk', icon: Store },
            {
              id: 'ingestion' as Tab,
              label: 'Messy Excel / Photo OCR',
              icon: FileUp,
            },
            {
              id: 'map' as Tab,
              label: 'Nagpur Cluster Map & Impact',
              icon: MapIcon,
            },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? 'bg-amber-400 text-slate-950 shadow'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-5">
        {tab === 'split_demo' && (
          <div className="space-y-5">
            <div className="grid gap-5 lg:grid-cols-2">
              <BuyerSearchPanel
                nodes={nodes}
                requesterNodeId={requesterNodeId}
                onChangeRequester={setRequesterNodeId}
                onSosCreated={handleSosCreated}
              />
              <SupplierDeskPanel
                nodes={nodes}
                supplierNodeId={supplierNodeId}
                onChangeSupplier={setSupplierNodeId}
                sosList={sosList}
                lang={lang}
                onChangeLang={setLang}
                onSosUpdated={handleSosUpdated}
              />
            </div>
            <section className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Live SOS Dispatch Tracker ({sosList.length})
              </h3>
              {sosList.map((sos) => (
                <SosStatusStepper
                  key={sos.id}
                  sos={sos}
                  nodes={nodes}
                  lang={lang}
                  role="demo"
                  onUpdated={handleSosUpdated}
                />
              ))}
            </section>
          </div>
        )}

        {tab === 'buyer' && (
          <div className="grid gap-5 lg:grid-cols-5">
            <div className="lg:col-span-3">
              <BuyerSearchPanel
                nodes={nodes}
                requesterNodeId={requesterNodeId}
                onChangeRequester={setRequesterNodeId}
                onSosCreated={handleSosCreated}
              />
            </div>
            <div className="space-y-3 lg:col-span-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Your Active & Past SOS Requests
              </h3>
              {sosList.map((sos) => (
                <SosStatusStepper
                  key={sos.id}
                  sos={sos}
                  nodes={nodes}
                  lang={lang}
                  role="buyer"
                  onUpdated={handleSosUpdated}
                />
              ))}
            </div>
          </div>
        )}

        {tab === 'supplier' && (
          <div className="grid gap-5 lg:grid-cols-5">
            <div className="lg:col-span-3">
              <SupplierDeskPanel
                nodes={nodes}
                supplierNodeId={supplierNodeId}
                onChangeSupplier={setSupplierNodeId}
                sosList={sosList}
                lang={lang}
                onChangeLang={setLang}
                onSosUpdated={handleSosUpdated}
              />
            </div>
            <div className="space-y-3 lg:col-span-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Active Pickup & OTP Handovers
              </h3>
              {sosList
                .filter((s) => s.status !== 'SOS_SENT')
                .map((sos) => (
                  <SosStatusStepper
                    key={sos.id}
                    sos={sos}
                    nodes={nodes}
                    lang={lang}
                    role="supplier"
                    onUpdated={handleSosUpdated}
                  />
                ))}
            </div>
          </div>
        )}

        {tab === 'ingestion' && (
          <IngestionPanel
            nodes={nodes}
            defaultNodeId={supplierNodeId}
            onCommitted={() => void refreshAll()}
          />
        )}

        {tab === 'map' && (
          <ClusterMapPanel
            nodes={nodes}
            sosList={sosList}
            analytics={analytics}
            onNodeCreated={() => void refreshAll()}
          />
        )}
      </main>
    </div>
  );
}

export default App;
