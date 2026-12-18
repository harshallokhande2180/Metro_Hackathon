import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Activity,
  AlertTriangle,
  Building2,
  Clock,
  Crosshair,
  IndianRupee,
  Layers,
  MapPin,
  Phone,
  PlusCircle,
  RefreshCw,
  ZoomOut,
} from 'lucide-react';
import { AnalyticsOverview, NodeRecord, SosRecord } from '../types';
import { api } from '../api';

export const ClusterMapPanel: React.FC<{
  nodes: NodeRecord[];
  sosList: SosRecord[];
  analytics: AnalyticsOverview | null;
  onNodeCreated: () => void;
}> = ({ nodes, sosList, analytics, onNodeCreated }) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<'factory' | 'dealer' | 'repair_shop'>(
    'factory',
  );
  const [newZone, setNewZone] = useState('Hingna MIDC');
  const [newContact, setNewContact] = useState('');
  const [creating, setCreating] = useState(false);
  const [selectedNode, setSelectedNode] = useState<NodeRecord | null>(null);

  const flyToZone = (zone: string) => {
    const map = mapRef.current;
    if (!map) return;
    setSelectedNode(null);
    if (zone === 'ALL') {
      const pts = nodes.map((n) => [n.lat, n.lng] as [number, number]);
      if (pts.length > 0) {
        map.flyToBounds(L.latLngBounds(pts), { padding: [45, 45], maxZoom: 13, duration: 0.7 });
      } else {
        map.flyTo([21.114, 78.992], 12, { duration: 0.7 });
      }
      return;
    }
    const zoneNodes = nodes.filter((n) => n.zone === zone);
    if (zoneNodes.length === 1) {
      map.flyTo([zoneNodes[0].lat, zoneNodes[0].lng], 15, { duration: 0.7 });
    } else if (zoneNodes.length > 1) {
      const bounds = L.latLngBounds(
        zoneNodes.map((n) => [n.lat, n.lng] as [number, number]),
      );
      map.flyToBounds(bounds, { padding: [55, 55], maxZoom: 15, duration: 0.7 });
    }
  };

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = L.map(mapContainerRef.current).setView([21.114, 78.992], 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);
    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    const timer = setTimeout(() => map.invalidateSize(), 150);

    return () => {
      clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const group = layerGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;
    group.clearLayers();

    for (const node of nodes) {
      const isSelected = selectedNode?.id === node.id;
      const color =
        node.type === 'factory'
          ? '#f59e0b'
          : node.type === 'dealer'
            ? '#10b981'
            : '#a855f7';
      const marker = L.circleMarker([node.lat, node.lng], {
        radius: isSelected ? 13 : 9,
        color: isSelected ? '#ffffff' : '#0f172a',
        weight: isSelected ? 3 : 2,
        fillColor: color,
        fillOpacity: 0.95,
      });
      marker.bindPopup(
        `<div style="font-size:12px;color:#0f172a">
          <strong>${node.name}</strong><br/>
          <span>${node.type.replace('_', ' ').toUpperCase()} • ${node.zone}</span><br/>
          <span>${node.address}</span><br/>
          <span>Avg reply: ${node.avg_response_mins} mins</span>
        </div>`,
      );
      marker.on('click', () => {
        setSelectedNode(node);
        map.flyTo([node.lat, node.lng], 15, { duration: 0.75 });
      });
      marker.addTo(group);
    }

    // Draw dispatch lines & animate live riders for active OUT_FOR_PICKUP SOS requests
    const activeRiders: Array<{
      marker: L.CircleMarker;
      from: [number, number];
      to: [number, number];
    }> = [];

    for (const sos of sosList) {
      if (!sos.confirmed_supplier_id) continue;
      const buyer = nodes.find((n) => n.id === sos.requester_node_id);
      const supplier = nodes.find((n) => n.id === sos.confirmed_supplier_id);
      if (!buyer || !supplier) continue;

      const isDone = sos.status === 'DELIVERED_LINE_RESTARTED';
      const line = L.polyline(
        [
          [buyer.lat, buyer.lng],
          [supplier.lat, supplier.lng],
        ],
        {
          color: isDone ? '#10b981' : '#f43f5e',
          weight: 3,
          dashArray: isDone ? undefined : '6, 6',
        },
      )
        .bindPopup(
          `<b>${sos.id}</b>: ${sos.part_query}<br/>${buyer.name} ← ${supplier.name}`,
        )
        .on('click', () => {
          map.flyToBounds(line.getBounds(), {
            padding: [60, 60],
            maxZoom: 15,
            duration: 0.75,
          });
        })
        .addTo(group);

      if (sos.status === 'OUT_FOR_PICKUP') {
        const riderMarker = L.circleMarker([supplier.lat, supplier.lng], {
          radius: 7,
          color: '#ffffff',
          weight: 2,
          fillColor: '#38bdf8',
          fillOpacity: 1,
        })
          .bindTooltip(
            `🚚 ${sos.runner_name || 'Rider'} (${sos.id}) • ~${sos.estimated_pickup_mins || 12} mins`,
            { permanent: true, direction: 'top', offset: [0, -8] },
          )
          .addTo(group);
        activeRiders.push({
          marker: riderMarker,
          from: [supplier.lat, supplier.lng],
          to: [buyer.lat, buyer.lng],
        });
      }
    }

    if (activeRiders.length === 0) return;
    let progress = 0;
    const anim = setInterval(() => {
      progress = (progress + 0.025) % 1;
      for (const r of activeRiders) {
        const lat = r.from[0] + (r.to[0] - r.from[0]) * progress;
        const lng = r.from[1] + (r.to[1] - r.from[1]) * progress;
        r.marker.setLatLng([lat, lng]);
      }
    }, 120);

    return () => clearInterval(anim);
  }, [nodes, sosList, selectedNode]);

  const handleAddNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    try {
      await api.createNode({
        name: newName,
        type: newType,
        zone: newZone,
        address: `${newZone}, Nagpur`,
        phone: '+91 98230 99881',
        contact_person: newContact || 'Plant Store Manager',
      });
      setNewName('');
      setNewContact('');
      onNodeCreated();
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      {analytics && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Downtime Saved</span>
              <Clock className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-1 text-2xl font-bold text-white">
              {analytics.sos.totalDowntimeSavedHours} hrs
            </div>
            <div className="text-[11px] text-emerald-400">
              {analytics.sos.resolved} lines restarted fast
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Estimated Savings</span>
              <IndianRupee className="h-4 w-4 text-amber-400" />
            </div>
            <div className="mt-1 text-2xl font-bold text-amber-300">
              ₹{analytics.sos.totalMoneySavedInr.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-slate-400">
              Avg cluster response: {analytics.sos.avgClusterResponseMins} mins
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Nagpur Cluster Nodes</span>
              <Building2 className="h-4 w-4 text-sky-400" />
            </div>
            <div className="mt-1 text-2xl font-bold text-white">
              {analytics.nodes.total}
            </div>
            <div className="text-[11px] text-slate-400">
              {analytics.nodes.byZone.map((z) => `${z.zone}: ${z.count}`).join(' • ')}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Indexed Local Spares</span>
              <Activity className="h-4 w-4 text-violet-400" />
            </div>
            <div className="mt-1 text-2xl font-bold text-white">
              {analytics.inventory.uniqueSkus} SKUs
            </div>
            <div className="text-[11px] text-slate-400">
              {analytics.inventory.totalUnits} units • {analytics.inventory.messyItemsNormalized} from messy files
            </div>
          </div>
        </div>
      )}

      {/* Interactive Nagpur Map */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white">
              Live Nagpur Industrial Cluster Map (Click any dot to zoom in)
            </h3>
            <p className="text-xs text-slate-400">
              Lines connect distressed factories to confirmed nearby spare-part holders.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-300">
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Factory
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /> Dealer
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-purple-400" /> Repair Shop
            </span>
          </div>
        </div>

        {/* Quick Zone Zoom Buttons */}
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <span className="flex items-center gap-1 text-[11px] text-slate-400 mr-1">
            <Crosshair className="h-3 w-3 text-amber-400" /> Jump to Zone:
          </span>
          {['ALL', 'Hingna MIDC', 'MIHAN', 'Wadi', 'Butibori MIDC'].map((z) => (
            <button
              key={z}
              onClick={() => flyToZone(z)}
              className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-amber-400 hover:text-amber-300"
            >
              {z === 'ALL' ? 'All Nagpur Belt' : z}
            </button>
          ))}
        </div>

        <div
          ref={mapContainerRef}
          className="h-96 w-full rounded-lg border border-slate-800"
        />

        {selectedNode && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-slate-950/90 px-3.5 py-2.5 text-xs">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="font-bold text-white">{selectedNode.name}</span>
                <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-300">
                  {selectedNode.type.replace('_', ' ')}
                </span>
                <span className="text-slate-400">• {selectedNode.zone}</span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3 text-sky-400" />
                  {selectedNode.address}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Phone className="h-3 w-3 text-emerald-400" />
                  {selectedNode.contact_person} ({selectedNode.phone})
                </span>
                <span className="text-emerald-300">
                  Avg reply: {selectedNode.avg_response_mins} mins
                </span>
              </div>
            </div>
            <button
              onClick={() => flyToZone('ALL')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-400"
            >
              <ZoomOut className="h-3.5 w-3.5" />
              Zoom Out to Cluster
            </button>
          </div>
        )}
      </div>

      {/* Cluster Bottleneck & Low-Stock Intelligence */}
      {analytics?.bottleneckInsights && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
            <h4 className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
              <Activity className="h-4 w-4" />
              Top Breakdown Categories
            </h4>
            <div className="space-y-2 text-xs">
              {analytics.bottleneckInsights.topCategories.map((c) => (
                <div
                  key={c.category}
                  className="flex items-center justify-between rounded bg-slate-950/70 px-3 py-2"
                >
                  <span className="font-semibold uppercase text-slate-200">
                    {c.category}
                  </span>
                  <span className="text-slate-400">
                    {c.sos_count} SOS • ₹
                    {c.risk_exposure_inr.toLocaleString('en-IN')}/hr risk
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
            <h4 className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-300">
              <AlertTriangle className="h-4 w-4" />
              Dealer Low-Stock Warnings (≤3 units)
            </h4>
            <div className="space-y-2 text-xs">
              {analytics.bottleneckInsights.lowStockAlerts.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between rounded bg-slate-950/70 px-3 py-1.5"
                >
                  <div>
                    <div className="font-mono font-semibold text-amber-300">
                      {item.part_code}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {item.node_name} ({item.zone})
                    </div>
                  </div>
                  <span className="rounded bg-rose-500/20 px-2 py-0.5 font-bold text-rose-300">
                    {item.quantity} left
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
            <h4 className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-violet-300">
              <RefreshCw className="h-4 w-4" />
              Active 48-Hr Factory Loans ({analytics.bottleneckInsights.pendingLoans.length})
            </h4>
            {analytics.bottleneckInsights.pendingLoans.length === 0 ? (
              <div className="rounded border border-dashed border-slate-700 p-4 text-center text-xs text-slate-400">
                No pending peer factory spare loans right now. Factories can lend spares via "48-Hr Factory Loan" on the Dealer Desk.
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                {analytics.bottleneckInsights.pendingLoans.map((l) => (
                  <div
                    key={l.id}
                    className="rounded bg-slate-950/70 px-3 py-2"
                  >
                    <div className="font-semibold text-white">
                      {l.id}: {l.confirmed_part_name}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {l.requester_name} ← {l.confirmed_supplier_name}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Rollout Strategy + Add Node */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
          <h4 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
            <Layers className="h-4 w-4 text-amber-400" />
            Start Small & Scale Roadmap
          </h4>
          <div className="space-y-2.5">
            {analytics?.rolloutRoadmap.map((r, i) => (
              <div
                key={i}
                className="rounded-lg border border-slate-800 bg-slate-950/60 p-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-300">
                    {r.phase}
                  </span>
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    {r.status}
                  </span>
                </div>
                <div className="mt-1 text-xs text-white">{r.target}</div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  {r.focus}
                </div>
              </div>
            ))}
          </div>
        </div>

        <form
          onSubmit={handleAddNode}
          className="rounded-xl border border-slate-800 bg-slate-900/80 p-4"
        >
          <h4 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
            <PlusCircle className="h-4 w-4 text-emerald-400" />
            Onboard New Factory / Dealer into Pilot Cluster
          </h4>
          <div className="space-y-2.5 text-xs">
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Factory or Shop Name (e.g. Vidarbha Bearings)"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={newType}
                onChange={(e) =>
                  setNewType(
                    e.target.value as 'factory' | 'dealer' | 'repair_shop',
                  )
                }
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              >
                <option value="factory">SME Factory</option>
                <option value="dealer">Local Dealer</option>
                <option value="repair_shop">Repair Shop</option>
              </select>
              <select
                value={newZone}
                onChange={(e) => setNewZone(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              >
                <option value="Hingna MIDC">Hingna MIDC</option>
                <option value="MIHAN">MIHAN</option>
                <option value="Butibori MIDC">Butibori MIDC</option>
                <option value="Wadi">Wadi</option>
              </select>
            </div>
            <input
              type="text"
              value={newContact}
              onChange={(e) => setNewContact(e.target.value)}
              placeholder="Contact Person Name"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            />
            <button
              type="submit"
              disabled={creating}
              className="w-full rounded-lg bg-emerald-500 py-2 font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {creating ? 'Adding to Cluster...' : 'Add Node to Live Map'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
