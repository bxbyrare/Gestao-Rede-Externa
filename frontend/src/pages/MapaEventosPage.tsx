import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet';
import type { CircleMarker as LeafletCircleMarker } from 'leaflet';
import {
  BarChart3,
  AlertTriangle,
  TrendingUp,
  Route as RouteIcon,
  Clock,
  RefreshCw,
} from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import { api } from '../api/client';
import { Button, Card, PageHeader, SegmentedControl } from '../components/ui';
import type { EstratificacaoData } from '../api/types';

interface MapEvent {
  id: number;
  topic: string;
  designation: string;
  ticket: string;
  date: string;
  subcluster?: string;
  address: string;
  cause: string;
  event_type: string;
  lat: number;
  lng: number;
}

interface MapaData {
  total: number;
  events: MapEvent[];
  last_updated: string;
}

const EVENT_TYPES = [
  { key: 'CURTO CIRCUITO', label: 'Curto Circuito', color: '#f59e0b' },
  { key: 'REDE BAIXA', label: 'Rede Baixa', color: '#38bdf8' },
  { key: 'VANDALISMO', label: 'Vandalismo', color: '#ef4444' },
];

const RIO_CENTER: [number, number] = [-22.35, -42.9];

function formatEventLocation(ev: MapEvent): string {
  if (ev.address && !ev.address.toLowerCase().includes('sem endere')) {
    return ev.address;
  }
  if (ev.designation && ev.designation !== '-') {
    return `${ev.designation} · ${ev.subcluster || ''}`;
  }
  return ev.subcluster || 'Rede Externa';
}

function MapEventFocusController({
  focusedEvent,
  markerRefs,
}: {
  focusedEvent: MapEvent | null;
  markerRefs: React.MutableRefObject<Record<number, LeafletCircleMarker | null>>;
}) {
  const map = useMap();

  useEffect(() => {
    if (!focusedEvent) return;
    if (!Number.isFinite(focusedEvent.lat) || !Number.isFinite(focusedEvent.lng)) return;

    map.setView([focusedEvent.lat, focusedEvent.lng], Math.max(map.getZoom(), 14), { animate: true });
    const timer = window.setTimeout(() => {
      markerRefs.current[focusedEvent.id]?.openPopup();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [focusedEvent, map, markerRefs]);

  return null;
}

export default function MapaEventosPage() {
  const [activeTab, setActiveTab] = useState<'mapa' | 'estratificacao'>('mapa');

  const [data, setData] = useState<MapaData | null>(null);
  const [activeTypes, setActiveTypes] = useState<string[]>(EVENT_TYPES.map((t) => t.key));
  const [isLoading, setIsLoading] = useState(true);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [focusedEventId, setFocusedEventId] = useState<number | null>(null);
  const markerRefs = useRef<Record<number, LeafletCircleMarker | null>>({});

  const [stratData, setStratData] = useState<EstratificacaoData | null>(null);
  const [stratTopic, setStratTopic] = useState('TODAS');
  const [stratArea, setStratArea] = useState('TODAS');
  const [isStratLoading, setIsStratLoading] = useState(false);

  useEffect(() => {
    if (activeTab === 'mapa') {
      setIsLoading(true);
      api
        .get<MapaData>('/api/mapa-eventos/data', { event_types: activeTypes.join(',') })
        .then(setData)
        .catch(() => setData(null))
        .finally(() => setIsLoading(false));
    }
  }, [activeTypes, activeTab, refreshNonce]);

  useEffect(() => {
    if (activeTab === 'estratificacao') {
      setIsStratLoading(true);
      api
        .get<EstratificacaoData>('/api/mapa-eventos/estratificacao', {
          topic: stratTopic !== 'TODAS' ? stratTopic : undefined,
          area: stratArea !== 'TODAS' ? stratArea : undefined,
        })
        .then(setStratData)
        .catch(() => setStratData(null))
        .finally(() => setIsStratLoading(false));
    }
  }, [stratTopic, stratArea, activeTab]);

  const colorFor = useMemo(() => {
    const map = new Map(EVENT_TYPES.map((t) => [t.key, t.color]));
    return (type: string) => map.get(type) || '#94a3b8';
  }, []);

  const countsByType = useMemo(() => {
    const map: Record<string, number> = {};
    for (const ev of data?.events ?? []) {
      map[ev.event_type] = (map[ev.event_type] || 0) + 1;
    }
    return map;
  }, [data?.events]);

  const focusedEvent = useMemo(
    () => (focusedEventId !== null ? (data?.events ?? []).find((e) => e.id === focusedEventId) ?? null : null),
    [data?.events, focusedEventId],
  );

  function toggleType(key: string) {
    setActiveTypes((prev) => (prev.includes(key) ? prev.filter((t) => t !== key) : [...prev, key]));
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Eventos & Estratificação de Rede"
        subtitle="Monitoramento geolocalizado de ocorrências e análise de reincidências"
        actions={
          <SegmentedControl
            value={activeTab}
            onChange={setActiveTab}
            options={[
              { id: 'mapa', label: 'Mapa Geolocalizado' },
              { id: 'estratificacao', label: 'Estratificação & Análise' },
            ]}
          />
        }
      />

      {activeTab === 'mapa' ? (
        <>
          <Card className="p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 mr-1">
                Filtrar por:
              </span>
              {EVENT_TYPES.map((t) => {
                const active = activeTypes.includes(t.key);
                const count = countsByType[t.key] ?? 0;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => toggleType(t.key)}
                    className="px-3.5 h-9 rounded-xl text-xs font-semibold tracking-wide transition-colors border inline-flex items-center gap-2 cursor-pointer"
                    style={
                      active
                        ? { background: `${t.color}1f`, borderColor: t.color, color: t.color }
                        : { background: 'transparent', borderColor: 'var(--hairline-strong)', color: 'var(--ink-muted)' }
                    }
                  >
                    <span>{t.label}</span>
                    <span className="font-mono text-[11px] opacity-85">{count}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-4 ml-auto">
              <div className="text-right">
                <span className="block text-xl font-bold text-red-400 font-mono leading-none">
                  {data?.total ?? 0}
                </span>
                <span className="text-[11px] text-neutral-400">Total de eventos</span>
              </div>

              <div className="h-7 w-px bg-white/[0.08]" />

              <div className="flex items-center gap-2.5">
                <div className="text-right">
                  <span className="block text-[11px] text-neutral-400">Atualizado em</span>
                  <span className="text-xs font-mono text-neutral-200">{data?.last_updated || '—'}</span>
                </div>
                <Button
                  variant="outline"
                  onClick={() => setRefreshNonce((n) => n + 1)}
                  disabled={isLoading}
                  title="Atualizar ocorrências"
                  className="h-9 px-3 text-xs"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                  <span>Atualizar</span>
                </Button>
              </div>
            </div>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-[310px_1fr] gap-4">
            <Card className="p-4 max-h-[580px] overflow-y-auto">
              <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-3 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-red-400" /> Últimas Ocorrências
              </h3>
              <div className="space-y-2">
                {(data?.events ?? []).slice(0, 30).map((ev) => {
                  const selected = focusedEventId === ev.id;
                  const locationText = formatEventLocation(ev);
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => setFocusedEventId(ev.id)}
                      className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-red-500/10 border-red-500/40'
                          : 'bg-white/[0.03] border-white/[0.06] hover:border-white/15 hover:bg-white/[0.05]'
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: colorFor(ev.event_type) }} />
                        <span className="text-[11px] font-bold uppercase tracking-wide" style={{ color: colorFor(ev.event_type) }}>
                          {ev.event_type}
                        </span>
                      </div>
                      <p className="text-xs text-neutral-200 truncate font-medium" title={locationText}>
                        {locationText}
                      </p>
                      <p className="text-[11px] text-neutral-500 font-mono mt-0.5">
                        {ev.date} · {ev.cause}
                      </p>
                    </button>
                  );
                })}
                {!isLoading && (data?.events ?? []).length === 0 && (
                  <p className="text-xs text-neutral-500 text-center py-6">Nenhum evento no filtro atual.</p>
                )}
              </div>
            </Card>

            <Card className="p-0 overflow-hidden" style={{ minHeight: 580 }}>
              <MapContainer center={RIO_CENTER} zoom={9} style={{ height: '100%', minHeight: 580, width: '100%' }}>
                <TileLayer
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                />
                <MapEventFocusController focusedEvent={focusedEvent} markerRefs={markerRefs} />
                {(data?.events ?? []).map((ev) => (
                  <CircleMarker
                    key={ev.id}
                    ref={(instance) => {
                      markerRefs.current[ev.id] = instance;
                    }}
                    center={[ev.lat, ev.lng]}
                    radius={focusedEventId === ev.id ? 9 : 7}
                    pathOptions={{
                      color: colorFor(ev.event_type),
                      fillColor: colorFor(ev.event_type),
                      fillOpacity: 0.8,
                      weight: focusedEventId === ev.id ? 3 : 2,
                    }}
                  >
                    <Popup>
                      <div className="text-xs p-1">
                        <strong className="text-slate-900 block font-bold mb-1">{ev.event_type}</strong>
                        <div className="text-slate-700 font-medium mb-1">{formatEventLocation(ev)}</div>
                        <span className="text-slate-500 text-[11px]">{ev.date} • {ev.cause}</span>
                      </div>
                    </Popup>
                  </CircleMarker>
                ))}
              </MapContainer>
            </Card>
          </div>
        </>
      ) : (
        <div className="space-y-5">
          <Card className="p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold uppercase tracking-wider text-neutral-400">Tópico:</span>
              <SegmentedControl
                value={stratTopic}
                onChange={setStratTopic}
                options={[
                  { id: 'TODAS', label: 'Todas' },
                  { id: 'RAL', label: 'RAL' },
                  { id: 'REC', label: 'REC' },
                  { id: 'OUTAGE', label: 'OUTAGE' },
                ]}
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold uppercase tracking-wider text-neutral-400">Região:</span>
              <SegmentedControl
                value={stratArea}
                onChange={setStratArea}
                options={[
                  { id: 'TODAS', label: 'Todas' },
                  { id: 'Capital', label: 'Capital' },
                  { id: 'Interior', label: 'Interior' },
                ]}
              />
            </div>
          </Card>

          {isStratLoading ? (
            <div className="p-16 text-center text-sm text-neutral-400 flex items-center justify-center gap-2">
              <div className="w-4 h-4 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
              Calculando estratificação de rede e índices de reincidência...
            </div>
          ) : !stratData ? (
            <Card className="p-12 text-center text-sm text-neutral-400">
              Nenhum dado estratificado disponível para os filtros selecionados.
            </Card>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Card className="p-5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 mb-1">
                    Total de Ocorrências
                  </div>
                  <div className="text-3xl font-extrabold font-mono text-white">
                    {stratData.total_records.toLocaleString()}
                  </div>
                </Card>

                <Card className="p-5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400 mb-1 flex items-center justify-between">
                    <span>Taxa de Reincidência</span>
                    <AlertTriangle className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-3xl font-extrabold font-mono text-amber-400">
                    {stratData.reincidencia_rate}
                  </div>
                  <div className="text-xs text-neutral-400 mt-2">
                    {stratData.reincidencia_count} eventos em pontos reincidentes
                  </div>
                </Card>

                <Card className="p-5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-red-400 mb-1">
                    Maior Ofensor
                  </div>
                  <div className="text-lg font-bold text-white truncate mt-1" title={stratData.top_ofensor}>
                    {stratData.top_ofensor}
                  </div>
                </Card>

                <Card className="p-5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-sky-400 mb-1">
                    Principal Causa-Raiz
                  </div>
                  <div className="text-lg font-bold text-white truncate mt-1" title={stratData.top_causa}>
                    {stratData.top_causa}
                  </div>
                </Card>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <Card className="p-5 space-y-4">
                  <h3 className="font-bold text-sm text-white flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-red-400" /> Ranking de Maiores Ofensores
                  </h3>
                  <div className="space-y-2.5">
                    {stratData.maiores_ofensores.slice(0, 7).map((item, idx) => (
                      <div key={idx} className="space-y-1">
                        <div className="flex justify-between text-xs font-semibold">
                          <span className="text-neutral-200 truncate max-w-[260px]">{item.name}</span>
                          <span className="font-mono text-red-400">{item.count} ({item.pct})</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                          <div
                            className="h-full bg-red-500 rounded-full"
                            style={{ width: item.pct }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>

                <Card className="p-5 space-y-4">
                  <h3 className="font-bold text-sm text-white flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-sky-400" /> Distribuição de Causas Raiz
                  </h3>
                  <div className="space-y-2.5">
                    {stratData.principais_causas.slice(0, 7).map((item, idx) => (
                      <div key={idx} className="space-y-1">
                        <div className="flex justify-between text-xs font-semibold">
                          <span className="text-neutral-200 truncate max-w-[260px]">{item.name}</span>
                          <span className="font-mono text-sky-400">{item.count} ({item.pct})</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                          <div
                            className="h-full bg-sky-500 rounded-full"
                            style={{ width: item.pct }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>

              <Card className="p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="font-bold text-sm text-white flex items-center gap-2">
                    <RouteIcon className="w-4 h-4 text-red-400" />
                    Rotas Críticas com Reincidência ({stratData.reincidencias_routes.length})
                  </h3>
                  <span className="text-xs text-neutral-500">Ordenado por volume de ocorrências</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead>
                      <tr className="text-[10px] uppercase tracking-wider text-neutral-400 border-b border-white/[0.08]">
                        <th className="py-2.5 px-3">Rota / Identificador</th>
                        <th className="py-2.5 px-3">Ocorrências</th>
                        <th className="py-2.5 px-3">Subcluster</th>
                        <th className="py-2.5 px-3">Último Endereço</th>
                        <th className="py-2.5 px-3">Última Data</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {stratData.reincidencias_routes.slice(0, 15).map((r, idx) => (
                        <tr key={idx} className="hover:bg-white/[0.02]">
                          <td className="py-2.5 px-3 font-semibold text-neutral-200">{r.name}</td>
                          <td className="py-2.5 px-3">
                            <span className="px-2 py-0.5 rounded bg-red-500/12 text-red-300 font-mono text-xs font-bold border border-red-500/25">
                              {r.count}x
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-neutral-400 text-xs">{r.subcluster}</td>
                          <td className="py-2.5 px-3 text-neutral-400 text-xs max-w-xs truncate">{r.last_address}</td>
                          <td className="py-2.5 px-3 text-neutral-500 text-xs font-mono">{r.last_date}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )}
        </div>
      )}
    </div>
  );
}
