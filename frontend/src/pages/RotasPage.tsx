import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { MapContainer, TileLayer, Polyline, CircleMarker, Popup, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  Download,
  Eye,
  File,
  FileUp,
  FolderOpen,
  FolderPlus,
  Home,
  Loader2,
  Maximize2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  Route as RouteIcon,
  Activity,
  MapPin,
  CheckCircle2,
  AlertTriangle,
  Zap,
  Play,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import type {
  RouteFile,
  RouteFolder,
  RouteItem,
  RouteKmzFile,
  RouteKmzPath,
  RouteKmzPoint,
  RouteLine,
} from '../api/types';
import {
  Button,
  Card,
  Field,
  Input,
  PageHeader,
  SegmentedControl,
  Select,
  StatusNotice,
  Textarea,
} from '../components/ui';
import Modal from '../components/Modal';
import { hasPermission, useAuth } from '../state/AuthContext';

const DEFAULT_MAP_CENTER: [number, number] = [-22.88, -43.22];

function normalizeRoutePath(item: RouteKmzPath): { coords: [number, number][]; color: string } {
  if (Array.isArray(item)) {
    return { coords: item, color: '#EE2C24' };
  }
  return {
    coords: Array.isArray(item?.coords) ? item.coords : [],
    color: item?.color || '#EE2C24',
  };
}

function getRouteKmzList(r: RouteItem): RouteKmzFile[] {
  if (r.kmz_files && r.kmz_files.length > 0) return r.kmz_files;
  if (r.has_kmz) {
    return [
      {
        id: 'legacy',
        kmz_filename: r.kmz_filename || 'Arquivo KMZ',
        kmz_distance_km: Number(r.kmz_distance_km || 0),
        kmz_paths: r.kmz_paths || [],
        kmz_points: r.kmz_points || [],
      },
    ];
  }
  return [];
}

function RouteMapBounds({ paths, points }: { paths: RouteKmzPath[]; points?: RouteKmzPoint[] }) {
  const map = useMap();

  useEffect(() => {
    const allCoords: [number, number][] = [];
    for (const rawPoly of paths || []) {
      const { coords } = normalizeRoutePath(rawPoly);
      for (const pt of coords) {
        if (Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
          allCoords.push([pt[0], pt[1]]);
        }
      }
    }
    for (const p of points || []) {
      if (Number.isFinite(p.lat) && Number.isFinite(p.lng)) {
        allCoords.push([p.lat, p.lng]);
      }
    }

    const fit = () => {
      try {
        map.invalidateSize();
      } catch {
        // ignore
      }
      if (allCoords.length === 0) return;
      if (allCoords.length === 1) {
        map.setView(allCoords[0], 15, { animate: false });
        return;
      }
      try {
        map.fitBounds(allCoords, { padding: [24, 24], maxZoom: 16 });
      } catch {
        // ignore invalid bounds
      }
    };

    fit();
    const t1 = window.setTimeout(fit, 180);
    const t2 = window.setTimeout(fit, 450);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [map, paths, points]);

  return null;
}

function RouteKmzMap({
  paths,
  points,
  interactive = false,
  className = '',
}: {
  paths: RouteKmzPath[];
  points?: RouteKmzPoint[];
  interactive?: boolean;
  className?: string;
}) {
  const hasGeo = (paths && paths.length > 0) || (points && points.length > 0);
  const mapHeight = interactive ? '62vh' : '160px';
  const minHeight = interactive ? 420 : 160;

  return (
    <div
      className={`${className} w-full rounded-xl overflow-hidden border border-white/12 bg-[#06080D] relative z-0`}
      style={{ height: mapHeight, minHeight }}
    >
      <MapContainer
        key={`${interactive ? 'modal' : 'card'}-${paths?.length || 0}-${points?.length || 0}`}
        center={DEFAULT_MAP_CENTER}
        zoom={11}
        style={{ height: mapHeight, minHeight, width: '100%' }}
        zoomControl={interactive}
        dragging={interactive}
        scrollWheelZoom={interactive}
        doubleClickZoom={interactive}
        touchZoom={interactive}
        attributionControl={false}
      >
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution="&copy; OpenStreetMap"
        />
        <RouteMapBounds paths={paths} points={points} />
        {(paths || []).map((rawPoly, idx) => {
          const { coords, color } = normalizeRoutePath(rawPoly);
          if (coords.length < 2) return null;
          return (
            <Polyline
              key={`poly-${idx}`}
              positions={coords}
              pathOptions={{
                color,
                weight: interactive ? 4 : 3,
                opacity: 0.95,
                lineCap: 'round',
                lineJoin: 'round',
              }}
            />
          );
        })}
        {(points || []).slice(0, interactive ? 200 : 40).map((pt, idx) => (
          <CircleMarker
            key={`pt-${idx}`}
            center={[pt.lat, pt.lng]}
            radius={interactive ? 5 : 3.5}
            pathOptions={{ color: '#EE2C24', fillColor: '#EE2C24', fillOpacity: 0.9, weight: 2 }}
          >
            {interactive && pt.name ? <Popup>{pt.name}</Popup> : null}
          </CircleMarker>
        ))}
      </MapContainer>
      {!hasGeo && (
        <div className="pointer-events-none absolute bottom-2 left-2 z-[400] px-2.5 py-1 rounded-lg bg-[#090C13]/90 border border-white/15 text-[10px] text-neutral-300 flex items-center gap-1">
          <Compass className="w-3 h-3 text-red-400" />
          <span>KMZ anexado</span>
        </div>
      )}
    </div>
  );
}

interface OtdrResultData {
  filename?: string;
  summary?: {
    wavelength?: string;
    total_distance?: string;
    total_loss?: string;
    avg_attenuation?: string;
  };
  attenuation_issues?: string[];
  cable_change_points?: string[];
  measurements?: Array<{
    evento: string | number;
    distancia: string;
    tipo: string;
    perda_db: string;
    refletancia_db: string;
    atenuacao_db_km: string;
    status: string;
  }>;
}

function OtdrResultModal({
  open,
  onClose,
  result,
}: {
  open: boolean;
  onClose: () => void;
  result: OtdrResultData | null;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidth="max-w-4xl"
      title={`Análise da Curva OTDR — ${result?.filename || ''}`}
      footer={
        <Button variant="outline" onClick={onClose}>
          Fechar
        </Button>
      }
    >
      {result && (
        <div className="space-y-4 text-xs text-neutral-200 max-h-[70vh] overflow-y-auto pr-1">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="bg-white/[0.04] border border-white/10 rounded-xl p-3">
              <div className="text-[10px] text-neutral-400 uppercase">Comprimento</div>
              <div className="font-bold text-white mt-0.5 font-mono">{result.summary?.wavelength || '—'}</div>
            </div>
            <div className="bg-white/[0.04] border border-white/10 rounded-xl p-3">
              <div className="text-[10px] text-neutral-400 uppercase">Distância Total</div>
              <div className="font-bold text-white mt-0.5 font-mono">{result.summary?.total_distance || '—'}</div>
            </div>
            <div className="bg-white/[0.04] border border-white/10 rounded-xl p-3">
              <div className="text-[10px] text-neutral-400 uppercase">Perda Total</div>
              <div className="font-bold text-white mt-0.5 font-mono">{result.summary?.total_loss || '—'}</div>
            </div>
            <div className="bg-white/[0.04] border border-white/10 rounded-xl p-3">
              <div className="text-[10px] text-neutral-400 uppercase">Atenuação Média</div>
              <div className="font-bold text-white mt-0.5 font-mono">{result.summary?.avg_attenuation || '—'}</div>
            </div>
          </div>

          <div className="bg-amber-500/10 border border-amber-500/25 rounded-xl p-3 space-y-1.5">
            <div className="font-bold text-amber-300 uppercase text-[11px]">Possíveis Problemas de Atenuação</div>
            {(result.attenuation_issues || []).map((msg, i) => (
              <div key={i} className="text-amber-100">• {msg}</div>
            ))}
          </div>

          <div className="bg-sky-500/10 border border-sky-500/25 rounded-xl p-3 space-y-1.5">
            <div className="font-bold text-sky-300 uppercase text-[11px]">Pontos de Troca de Cabos</div>
            {(result.cable_change_points || []).map((msg, i) => (
              <div key={i} className="text-sky-100">• {msg}</div>
            ))}
          </div>

          <div>
            <div className="font-bold text-neutral-300 uppercase text-[11px] mb-2">
              Tabela com as Medições do Anexo ({result.measurements?.length || 0} eventos)
            </div>
            {result.measurements && result.measurements.length > 0 ? (
              <div className="overflow-x-auto border border-white/10 rounded-xl">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-white/[0.05] text-neutral-300 border-b border-white/10">
                      <th className="py-2 px-2.5">Evento</th>
                      <th className="py-2 px-2.5">Distância</th>
                      <th className="py-2 px-2.5">Tipo</th>
                      <th className="py-2 px-2.5">Perda</th>
                      <th className="py-2 px-2.5">Refletância</th>
                      <th className="py-2 px-2.5">Atenuação</th>
                      <th className="py-2 px-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.measurements.map((row, idx) => (
                      <tr key={idx} className="border-b border-white/[0.05] hover:bg-white/[0.03]">
                        <td className="py-1.5 px-2.5 font-mono">#{row.evento}</td>
                        <td className="py-1.5 px-2.5 font-mono">{row.distancia}</td>
                        <td className="py-1.5 px-2.5">{row.tipo}</td>
                        <td className="py-1.5 px-2.5 font-mono">{row.perda_db}</td>
                        <td className="py-1.5 px-2.5 font-mono">{row.refletancia_db}</td>
                        <td className="py-1.5 px-2.5 font-mono">{row.atenuacao_db_km}</td>
                        <td className="py-1.5 px-2.5 font-semibold">{row.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-neutral-400 italic">Nenhuma linha numérica de eventos encontrada no PDF.</div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

const emptyRouteForm = { name: '', type: 'Empresarial', description: '' };
const emptyLineForm = {
  stretch_name: '',
  pop_box: '',
  cable_type: '',
  notes: '',
  address: '',
  event_type: 'RAL',
  measurement: '',
};

interface Crumb {
  id: number | null;
  name: string;
}

function formatBytes(n?: number | null) {
  if (!n || isNaN(Number(n))) return '0 B';
  const num = Number(n);
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

function getEventBadge(type?: string | null) {
  const t = (type || '').trim().toUpperCase();
  if (t === 'OUTAGE') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold tracking-wide uppercase bg-red-500/12 text-red-300 border border-red-500/25">
        <Zap className="w-3 h-3 text-red-400" /> OUTAGE
      </span>
    );
  }
  if (t === 'REC') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold tracking-wide uppercase bg-sky-500/12 text-sky-300 border border-sky-500/25">
        <Activity className="w-3 h-3 text-sky-400" /> REC
      </span>
    );
  }
  if (t === 'RAL') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold tracking-wide uppercase bg-amber-500/12 text-amber-300 border border-amber-500/25">
        <AlertTriangle className="w-3 h-3 text-amber-400" /> RAL
      </span>
    );
  }
  if (t === 'PREVENTIVA') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold tracking-wide uppercase bg-white/[0.06] text-neutral-200 border border-white/15">
        <CheckCircle2 className="w-3 h-3 text-neutral-300" /> PREVENTIVA
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-semibold tracking-wide uppercase bg-emerald-500/12 text-emerald-300 border border-emerald-500/25">
      <CheckCircle2 className="w-3 h-3 text-emerald-400" /> {t || 'NORMAL'}
    </span>
  );
}

export default function RotasPage() {
  const { user } = useAuth();
  const canCreate = hasPermission(user, 'rotas.create');
  const canEdit = hasPermission(user, 'rotas.edit');
  const canDelete = hasPermission(user, 'rotas.delete');
  const [routes, setRoutes] = useState<RouteItem[] | null>(null);
  const [typeFilter, setTypeFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selectedRoute, setSelectedRoute] = useState<RouteItem | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [routeModalOpen, setRouteModalOpen] = useState(false);
  const [viewingRoute, setViewingRoute] = useState<RouteItem | null>(null);
  const [expandedKmzRoute, setExpandedKmzRoute] = useState<RouteItem | null>(null);
  const [expandedKmzIdx, setExpandedKmzIdx] = useState(0);
  const [kmzIndexByRoute, setKmzIndexByRoute] = useState<Record<number, number>>({});
  const [routeKmzFile, setRouteKmzFile] = useState<File | null>(null);
  const [uploadingCardId, setUploadingCardId] = useState<number | null>(null);
  const cardKmzInputRef = useRef<HTMLInputElement>(null);
  const uploadTargetRouteIdRef = useRef<number | null>(null);
  const otdrInputRef = useRef<HTMLInputElement | null>(null);
  const [otdrLoading, setOtdrLoading] = useState(false);
  const [otdrResult, setOtdrResult] = useState<OtdrResultData | null>(null);
  const [showOtdrModal, setShowOtdrModal] = useState(false);

  function showNotice(message: string, type: 'success' | 'error' = 'success') {
    setNotice({ type, message });
    setTimeout(() => {
      setNotice((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  }

  async function analyzeOtdr(file: File | null) {
    if (!file) return;
    setOtdrLoading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/rotas/analyze-otdr', {
        method: 'POST',
        body: fd,
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showNotice(data?.error || 'Erro ao analisar curva OTDR.', 'error');
        return;
      }
      setOtdrResult(data);
      setShowOtdrModal(true);
    } catch (err: any) {
      showNotice(err?.message || 'Falha ao enviar curva OTDR.', 'error');
    } finally {
      setOtdrLoading(false);
    }
  }

  function recordVisit(routeId: number) {
    api
      .post<{ success: boolean; visit_count: number }>(`/api/routes/${routeId}/visit`)
      .then((res) => {
        setRoutes((prev) =>
          prev
            ? prev.map((item) =>
                item.id === routeId ? { ...item, visit_count: res.visit_count } : item,
              )
            : prev,
        );
      })
      .catch(() => {});
  }

  function openViewRoute(r: RouteItem, e: MouseEvent) {
    e.stopPropagation();
    setViewingRoute(r);
    recordVisit(r.id);
  }

  function openExpandKmz(r: RouteItem, e: MouseEvent, idx = 0) {
    e.stopPropagation();
    setExpandedKmzIdx(idx);
    setExpandedKmzRoute(r);
    recordVisit(r.id);
  }

  function downloadRouteKmz(r: RouteItem, e: MouseEvent, kmzId?: string) {
    e.stopPropagation();
    const qs = kmzId ? `?kmz_id=${encodeURIComponent(kmzId)}` : '';
    window.open(`/api/routes/${r.id}/kmz${qs}`, '_blank');
  }

  async function deleteRouteKmz(r: RouteItem, kmzId: string, e: MouseEvent) {
    e.stopPropagation();
    if (!confirm('Remover este arquivo KMZ da rota?')) return;
    try {
      await api.delete(`/api/routes/${r.id}/kmz?kmz_id=${encodeURIComponent(kmzId)}`);
      setKmzIndexByRoute((prev) => ({ ...prev, [r.id]: 0 }));
      setExpandedKmzIdx(0);
      loadRoutes();
      showNotice('Arquivo KMZ removido da rota.');
    } catch (err) {
      showNotice(err instanceof ApiError ? err.message : 'Erro ao remover KMZ.', 'error');
    }
  }

  function triggerCardKmzUpload(routeId: number, e: MouseEvent) {
    e.stopPropagation();
    uploadTargetRouteIdRef.current = routeId;
    if (cardKmzInputRef.current) {
      cardKmzInputRef.current.value = '';
      cardKmzInputRef.current.click();
    }
  }

  async function handleCardKmzSelected(file: File | null) {
    const routeId = uploadTargetRouteIdRef.current;
    if (!file || !routeId) return;
    setUploadingCardId(routeId);
    try {
      const fd = new FormData();
      fd.append('kmz_file', file);
      await api.postFormData<{ success: boolean; route: RouteItem }>(
        `/api/routes/${routeId}/kmz`,
        fd,
        { timeoutMs: 300000 },
      );
      loadRoutes();
      showNotice('Arquivo KMZ anexado à rota.');
    } catch (err) {
      showNotice(err instanceof ApiError ? err.message : 'Erro ao enviar arquivo KMZ.', 'error');
    } finally {
      setUploadingCardId(null);
      uploadTargetRouteIdRef.current = null;
    }
  }

  function copyRouteDesc(r: RouteItem) {
    const text = `*ROTA: ${r.name}* (${r.type})\n\n${r.description || 'Sem descrição.'}`;
    navigator.clipboard.writeText(text);
    showNotice('Descrição copiada para a área de transferência!');
  }

  const [editingRoute, setEditingRoute] = useState<RouteItem | null>(null);
  const [routeForm, setRouteForm] = useState(emptyRouteForm);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  function loadRoutes() {
    api
      .get<RouteItem[]>('/api/routes', typeFilter ? { type: typeFilter } : undefined)
      .then(setRoutes)
      .catch(() => setRoutes([]));
  }
  useEffect(loadRoutes, [typeFilter]);

  function openCreateRoute() {
    setEditingRoute(null);
    setRouteForm(emptyRouteForm);
    setRouteKmzFile(null);
    setError(null);
    setRouteModalOpen(true);
  }

  function openEditRoute(r: RouteItem, e: MouseEvent) {
    e.stopPropagation();
    setEditingRoute(r);
    setRouteForm({ name: r.name, type: r.type, description: r.description || '' });
    setRouteKmzFile(null);
    setError(null);
    setRouteModalOpen(true);
  }

  async function submitRoute() {
    if (!routeForm.name.trim()) {
      setError('Nome da rota é obrigatório.');
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      if (routeKmzFile) {
        const fd = new FormData();
        fd.append('name', routeForm.name);
        fd.append('type', routeForm.type);
        fd.append('description', routeForm.description);
        fd.append('kmz_file', routeKmzFile);
        if (editingRoute) await api.putFormData(`/api/routes/${editingRoute.id}`, fd, { timeoutMs: 300000 });
        else await api.postFormData('/api/routes', fd, { timeoutMs: 300000 });
      } else {
        if (editingRoute) await api.put(`/api/routes/${editingRoute.id}`, routeForm);
        else await api.post('/api/routes', routeForm);
      }
      setRouteModalOpen(false);
      setRouteKmzFile(null);
      loadRoutes();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao salvar rota.');
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteRoute(r: RouteItem, e: MouseEvent) {
    e.stopPropagation();
    if (!confirm(`Excluir permanentemente a rota "${r.name}"? Todas as medições e arquivos serão removidos.`)) return;
    try {
      await api.delete(`/api/routes/${r.id}`);
      loadRoutes();
      showNotice(`Rota "${r.name}" removida.`);
    } catch (err) {
      showNotice(err instanceof ApiError ? err.message : 'Erro ao excluir rota.', 'error');
    }
  }

  if (selectedRoute) {
    return (
      <RouteDetail
        route={selectedRoute}
        onBack={() => {
          setSelectedRoute(null);
          loadRoutes();
        }}
      />
    );
  }

  const filteredRoutes = (routes || [])
    .filter((r) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return r.name.toLowerCase().includes(q) || (r.description || '').toLowerCase().includes(q);
    })
    .slice()
    .sort((a, b) => {
      const aKmz = a.has_kmz ? 1 : 0;
      const bKmz = b.has_kmz ? 1 : 0;
      if (aKmz !== bKmz) return bKmz - aKmz;
      const aVisits = a.visit_count ?? 0;
      const bVisits = b.visit_count ?? 0;
      if (aVisits !== bVisits) return bVisits - aVisits;
      return b.id - a.id;
    });

  return (
    <div className="space-y-5">
      <input
        ref={cardKmzInputRef}
        type="file"
        accept=".kmz,.kml,.csv"
        className="hidden"
        onChange={(e) => handleCardKmzSelected(e.target.files?.[0] || null)}
      />

      <PageHeader
        title="Gestão de Rotas"
        subtitle="Catalogação técnica de trechos ópticos, medições de campo e histórico de ocorrências"
        actions={
          <div className="flex gap-2 flex-wrap">
            <input
              ref={otdrInputRef}
              type="file"
              accept=".pdf,application/pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0] || null;
                e.target.value = '';
                analyzeOtdr(file);
              }}
            />
            <Button
              variant="outline"
              onClick={() => otdrInputRef.current?.click()}
              disabled={otdrLoading}
              title="Selecionar curva OTDR (.pdf) para análise imediata"
            >
              {otdrLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                  <span>Analisando OTDR...</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 text-emerald-400" />
                  <span>Analisar OTDR (.pdf)</span>
                </>
              )}
            </Button>

            <Button
              variant="outline"
              onClick={() => {
                window.location.href = '/api/routes/export';
              }}
            >
              <Download className="w-4 h-4 text-emerald-400" /> Exportar Todas (CSV)
            </Button>

            {canCreate && (
              <Button onClick={openCreateRoute}>
                <Plus className="w-4 h-4" /> Nova Rota
              </Button>
            )}
          </div>
        }
      />

      {notice && (
        <StatusNotice type={notice.type} message={notice.message} onDismiss={() => setNotice(null)} />
      )}

      <OtdrResultModal
        open={showOtdrModal}
        onClose={() => setShowOtdrModal(false)}
        result={otdrResult}
      />

      <Card className="p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400 pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar rota por nome, trecho ou observação..."
            className="pl-10"
          />
        </div>
        <SegmentedControl
          value={typeFilter}
          onChange={setTypeFilter}
          options={[
            { id: '', label: 'Todas as Redes' },
            { id: 'Empresarial', label: 'Empresarial' },
            { id: 'Residencial', label: 'Residencial' },
          ]}
        />
      </Card>

      {routes === null ? (
        <div className="p-12 text-center text-sm text-neutral-400 flex items-center justify-center gap-2">
          <div className="w-4 h-4 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
          Carregando catálogo de rotas...
        </div>
      ) : filteredRoutes.length === 0 ? (
        <Card className="p-12 text-center text-sm text-neutral-400">
          <RouteIcon className="w-10 h-10 mx-auto text-neutral-500 mb-3" />
          <div className="font-semibold text-neutral-200">
            {search ? 'Nenhuma rota encontrada para o termo pesquisado.' : 'Nenhuma rota cadastrada no momento.'}
          </div>
          <p className="text-xs text-neutral-500 mt-1">Clique em &ldquo;Nova Rota&rdquo; acima para iniciar o mapeamento.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredRoutes.map((r) => {
            const kmzList = getRouteKmzList(r);
            const rawIdx = kmzIndexByRoute[r.id] ?? 0;
            const activeIdx = kmzList.length > 0 ? Math.min(rawIdx, kmzList.length - 1) : 0;
            const activeKmz = kmzList[activeIdx] || null;

            return (
              <Card
                key={r.id}
                className="p-4 flex flex-col gap-3 cursor-pointer hover:border-white/25 transition-colors group"
                onClick={() => setSelectedRoute(r)}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-white/[0.06] text-neutral-300 border border-white/10">
                    {r.type}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={(e) => openViewRoute(r, e)}
                      aria-label="Visualizar ficha técnica"
                      title="Visualizar ficha técnica"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={(e) => openEditRoute(r, e)}
                        aria-label="Editar rota"
                        title="Editar rota"
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={(e) => deleteRoute(r, e)}
                        aria-label="Excluir rota"
                        title="Excluir rota"
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-red-400 hover:bg-red-500/12 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <h4 className="font-bold text-base text-white flex items-center gap-2 group-hover:text-red-400 transition-colors">
                    <RouteIcon className="w-4 h-4 text-red-400 shrink-0" />
                    <span className="truncate">{r.name}</span>
                  </h4>
                  {r.description && (
                    <p className="text-xs text-neutral-400 line-clamp-2 mt-1.5 leading-relaxed">
                      {r.description}
                    </p>
                  )}
                </div>

                <div className="text-[11px] text-neutral-400 pt-2.5 border-t border-white/[0.06] flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-3">
                    <span className="font-medium text-neutral-200">{r.lines_count} medição(ões)</span>
                    <span className="inline-flex items-center gap-1 text-sky-300">
                      <FolderOpen className="w-3 h-3 text-sky-400" />
                      {r.folders_count ?? 0} {(r.folders_count ?? 0) === 1 ? 'pasta' : 'pastas'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex items-center gap-1 text-neutral-400" title="Visualizações">
                      <Eye className="w-3 h-3" /> {r.visit_count ?? 0}
                    </span>
                    <span className="font-mono">{r.created_at_fmt}</span>
                  </div>
                </div>

                {activeKmz ? (
                  <div
                    className="pt-2.5 border-t border-white/[0.08] space-y-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="relative">
                      <RouteKmzMap
                        paths={activeKmz.kmz_paths || []}
                        points={activeKmz.kmz_points || []}
                        interactive={false}
                        className="h-36 w-full"
                      />
                      {kmzList.length > 1 && (
                        <div className="absolute top-2 right-2 z-[400] flex items-center gap-1 bg-[#090C13]/90 border border-white/15 rounded-lg px-1.5 py-0.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setKmzIndexByRoute((prev) => ({
                                ...prev,
                                [r.id]: (activeIdx - 1 + kmzList.length) % kmzList.length,
                              }));
                            }}
                            className="p-0.5 text-neutral-300 hover:text-white cursor-pointer"
                            title="Mapa anterior"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <span className="text-[10px] font-mono font-bold text-white px-1">
                            {activeIdx + 1}/{kmzList.length}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setKmzIndexByRoute((prev) => ({
                                ...prev,
                                [r.id]: (activeIdx + 1) % kmzList.length,
                              }));
                            }}
                            className="p-0.5 text-neutral-300 hover:text-white cursor-pointer"
                            title="Próximo mapa"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-1.5 text-[11px] text-neutral-300">
                        <MapPin className="w-3.5 h-3.5 text-red-400 shrink-0" />
                        <span className="truncate font-medium" title={activeKmz.kmz_filename || 'Rota KMZ'}>
                          {activeKmz.kmz_filename || 'Arquivo KMZ'}
                        </span>
                        {Number(activeKmz.kmz_distance_km || 0) > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/12 text-emerald-300 font-mono text-[10px] shrink-0">
                            {Number(activeKmz.kmz_distance_km).toFixed(2)} km
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => openExpandKmz(r, e, activeIdx)}
                          className="w-7 h-7 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] text-sky-300 border border-white/10 inline-flex items-center justify-center transition-colors cursor-pointer"
                          title="Ampliar mapa KMZ"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => downloadRouteKmz(r, e, activeKmz.id)}
                          className="w-7 h-7 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] text-emerald-300 border border-white/10 inline-flex items-center justify-center transition-colors cursor-pointer"
                          title="Baixar arquivo KMZ"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        {canEdit && kmzList.length < 5 && (
                          <button
                            type="button"
                            onClick={(e) => triggerCardKmzUpload(r.id, e)}
                            disabled={uploadingCardId === r.id}
                            className="w-7 h-7 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] text-neutral-300 border border-white/10 inline-flex items-center justify-center transition-colors cursor-pointer"
                            title={`Adicionar outro KMZ (${kmzList.length}/5)`}
                          >
                            {uploadingCardId === r.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <FileUp className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                        {(canEdit || canDelete) && (
                          <button
                            type="button"
                            onClick={(e) => deleteRouteKmz(r, activeKmz.id, e)}
                            className="w-7 h-7 rounded-lg bg-white/[0.04] hover:bg-red-500/15 text-neutral-400 hover:text-red-400 border border-white/10 inline-flex items-center justify-center transition-colors cursor-pointer"
                            title="Apagar este KMZ"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (canEdit || canCreate) ? (
                  <div
                    className="pt-2.5 border-t border-white/[0.06] flex items-center justify-between gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="text-[11px] text-neutral-500">Sem KMZ anexado (0/5)</span>
                    <button
                      type="button"
                      onClick={(e) => triggerCardKmzUpload(r.id, e)}
                      disabled={uploadingCardId === r.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-neutral-300 hover:text-white border border-white/10 text-[11px] font-semibold transition-colors cursor-pointer"
                    >
                      {uploadingCardId === r.id ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Enviando...
                        </>
                      ) : (
                        <>
                          <Upload className="w-3.5 h-3.5" /> Subir KMZ
                        </>
                      )}
                    </button>
                  </div>
                ) : null}
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal Visualizar Rota */}
      <Modal
        open={!!viewingRoute}
        onClose={() => setViewingRoute(null)}
        title={viewingRoute ? `Ficha Técnica: ${viewingRoute.name}` : ''}
        footer={
          <div className="flex items-center justify-between w-full">
            {viewingRoute && (
              <Button variant="outline" onClick={() => copyRouteDesc(viewingRoute)}>
                <Copy className="w-4 h-4" /> Copiar Descrição
              </Button>
            )}
            <Button variant="ghost" onClick={() => setViewingRoute(null)}>
              Fechar
            </Button>
          </div>
        }
      >
        {viewingRoute && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-white/[0.06] text-neutral-200 border border-white/10">
                {viewingRoute.type}
              </span>
              <span className="text-xs text-neutral-400">{viewingRoute.lines_count} medição(ões) cadastradas</span>
              <span className="text-xs text-sky-300 inline-flex items-center gap-1">
                <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
                {viewingRoute.folders_count ?? 0} {(viewingRoute.folders_count ?? 0) === 1 ? 'pasta' : 'pastas'}
              </span>
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-neutral-400 block mb-2">
                Especificação da Rota / Trecho
              </label>
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 text-neutral-200 text-sm leading-relaxed whitespace-pre-wrap font-medium">
                {viewingRoute.description || 'Nenhuma descrição técnica detalhada informada.'}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Criar / Editar Rota */}
      <Modal
        open={routeModalOpen}
        onClose={() => setRouteModalOpen(false)}
        title={editingRoute ? 'Editar Rota' : 'Nova Rota'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRouteModalOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={submitRoute} disabled={isSaving}>
              {isSaving ? 'Salvando...' : 'Salvar Rota'}
            </Button>
          </>
        }
      >
        {error && (
          <div className="mb-4">
            <StatusNotice type="error" message={error} onDismiss={() => setError(null)} />
          </div>
        )}
        <div className="space-y-4">
          <Field label="Nome da Rota">
            <Input
              value={routeForm.name}
              onChange={(e) => setRouteForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Ex: ROTA_FIBRA_CENTRO_SUL_01"
            />
          </Field>
          <Field label="Tipo da Rede">
            <Select
              value={routeForm.type}
              onChange={(e) => setRouteForm((f) => ({ ...f, type: e.target.value }))}
            >
              <option value="Empresarial">Empresarial</option>
              <option value="Residencial">Residencial</option>
            </Select>
          </Field>
          <Field label="Descrição Técnica da Rota">
            <Textarea
              rows={4}
              value={routeForm.description}
              onChange={(e) => setRouteForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="Descreva POPs de origem/destino, anéis de fibra, bandejas e observações de infraestrutura..."
            />
          </Field>
          <Field label="Arquivo KMZ / KML / CSV da Rota (Opcional)">
            <div className="flex items-center gap-2">
              <input
                type="file"
                accept=".kmz,.kml,.csv"
                onChange={(e) => setRouteKmzFile(e.target.files?.[0] || null)}
                className="block w-full text-xs text-neutral-300 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-white/10 file:text-xs file:font-semibold file:bg-white/[0.06] file:text-neutral-200 hover:file:bg-white/[0.12] cursor-pointer"
              />
            </div>
            {editingRoute?.has_kmz && !routeKmzFile && (
              <p className="text-[11px] text-emerald-400 mt-1">
                KMZ atual: {editingRoute.kmz_filename || 'Anexado'} (envie outro arquivo apenas se desejar substituir)
              </p>
            )}
          </Field>
        </div>
      </Modal>

      {/* Modal Ampliar Visualização do KMZ da Rota */}
      {(() => {
        const modalKmzList = expandedKmzRoute ? getRouteKmzList(expandedKmzRoute) : [];
        const modalActiveIdx = modalKmzList.length > 0 ? Math.min(expandedKmzIdx, modalKmzList.length - 1) : 0;
        const modalActiveKmz = modalKmzList[modalActiveIdx] || null;
        return (
          <Modal
            open={!!expandedKmzRoute && !!modalActiveKmz}
            onClose={() => setExpandedKmzRoute(null)}
            maxWidth="max-w-5xl"
            title={expandedKmzRoute ? `Mapa KMZ — ${expandedKmzRoute.name}` : ''}
            footer={
              expandedKmzRoute && modalActiveKmz ? (
                <div className="flex items-center justify-between w-full gap-2 flex-wrap">
                  <div className="text-xs text-neutral-400 flex items-center gap-2 flex-wrap">
                    <MapPin className="w-4 h-4 text-red-400" />
                    <span className="font-semibold text-neutral-200">
                      {modalActiveKmz.kmz_filename || 'Arquivo KMZ'}
                    </span>
                    {Number(modalActiveKmz.kmz_distance_km || 0) > 0 && (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/12 text-emerald-300 font-mono text-[11px]">
                        {Number(modalActiveKmz.kmz_distance_km).toFixed(2)} km
                      </span>
                    )}
                    {modalKmzList.length > 1 && (
                      <div className="inline-flex items-center gap-1 bg-white/5 border border-white/10 rounded-lg px-2 py-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedKmzIdx((modalActiveIdx - 1 + modalKmzList.length) % modalKmzList.length)
                          }
                          className="p-0.5 text-neutral-300 hover:text-white cursor-pointer"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <span className="text-[11px] font-mono text-white px-1">
                          {modalActiveIdx + 1}/{modalKmzList.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => setExpandedKmzIdx((modalActiveIdx + 1) % modalKmzList.length)}
                          className="p-0.5 text-neutral-300 hover:text-white cursor-pointer"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      onClick={(e) => downloadRouteKmz(expandedKmzRoute, e, modalActiveKmz.id)}
                    >
                      <Download className="w-4 h-4 text-emerald-400" /> Baixar KMZ
                    </Button>
                    <Button variant="ghost" onClick={() => setExpandedKmzRoute(null)}>
                      Fechar
                    </Button>
                  </div>
                </div>
              ) : null
            }
          >
            {expandedKmzRoute && modalActiveKmz && (
              <RouteKmzMap
                paths={modalActiveKmz.kmz_paths || []}
                points={modalActiveKmz.kmz_points || []}
                interactive={true}
                className="h-[62vh] w-full"
              />
            )}
          </Modal>
        );
      })()}
    </div>
  );
}

function RouteDetail({ route, onBack }: { route: RouteItem; onBack: () => void }) {
  const { user } = useAuth();
  const canCreate = hasPermission(user, 'rotas.create');
  const canEdit = hasPermission(user, 'rotas.edit');
  const canDelete = hasPermission(user, 'rotas.delete');
  const [tab, setTab] = useState<'medicoes' | 'arquivos'>('medicoes');
  const [lines, setLines] = useState<RouteLine[] | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [lineModalOpen, setLineModalOpen] = useState(false);
  const [editingLine, setEditingLine] = useState<RouteLine | null>(null);
  const [lineForm, setLineForm] = useState(emptyLineForm);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [crumbs, setCrumbs] = useState<Crumb[]>([{ id: null, name: 'Arquivos Técnicos' }]);
  const [loadingContents, setLoadingContents] = useState(false);
  const [folders, setFolders] = useState<RouteFolder[]>([]);
  const [files, setFiles] = useState<RouteFile[]>([]);
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [folderName, setFolderName] = useState('');
  const currentFolderId = crumbs[crumbs.length - 1]?.id ?? null;

  const [subOtdrLoadingId, setSubOtdrLoadingId] = useState<number | null>(null);
  const [subOtdrResult, setSubOtdrResult] = useState<OtdrResultData | null>(null);
  const [showSubOtdrModal, setShowSubOtdrModal] = useState(false);

  function showNotice(message: string, type: 'success' | 'error' = 'success') {
    setNotice({ type, message });
    setTimeout(() => {
      setNotice((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  }

  function loadLines() {
    api
      .get<{ route: RouteItem; lines: RouteLine[] }>(`/api/routes/${route.id}`)
      .then((res) => setLines(Array.isArray(res?.lines) ? res.lines : []))
      .catch(() => setLines([]));
  }

  function loadContents() {
    setLoadingContents(true);
    api
      .get<{ folders?: RouteFolder[]; files?: RouteFile[] }>(`/api/routes/${route.id}/contents`, {
        folder_id: currentFolderId ?? undefined,
      })
      .then((res) => {
        setFolders(Array.isArray(res?.folders) ? res.folders : []);
        setFiles(Array.isArray(res?.files) ? res.files : []);
      })
      .catch((err) => {
        console.error('Erro ao carregar conteúdos da rota:', err);
        setFolders([]);
        setFiles([]);
      })
      .finally(() => {
        setLoadingContents(false);
      });
  }

  useEffect(() => {
    if (tab === 'medicoes') loadLines();
  }, [tab, route.id]);

  useEffect(() => {
    if (tab === 'arquivos') loadContents();
  }, [tab, currentFolderId, route.id]);

  function openCreateLine() {
    setEditingLine(null);
    setLineForm(emptyLineForm);
    setError(null);
    setLineModalOpen(true);
  }

  function openEditLine(l: RouteLine) {
    setEditingLine(l);
    setLineForm({
      stretch_name: l.stretch_name,
      pop_box: l.pop_box || '',
      cable_type: l.cable_type || '',
      notes: l.notes || '',
      address: l.address || '',
      event_type: l.event_type || 'RAL',
      measurement: l.measurement || '',
    });
    setError(null);
    setLineModalOpen(true);
  }

  async function submitLine() {
    if (!lineForm.stretch_name.trim()) {
      setError('Data da medição / Trecho é obrigatória.');
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      if (editingLine) await api.put(`/api/routes/lines/${editingLine.id}`, lineForm);
      else await api.post(`/api/routes/${route.id}/lines`, lineForm);
      setLineModalOpen(false);
      loadLines();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao salvar medição.');
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteLine(l: RouteLine) {
    if (!confirm('Excluir esta medição técnica da rota?')) return;
    try {
      await api.delete(`/api/routes/lines/${l.id}`);
      loadLines();
      showNotice('Medição excluída.');
    } catch (err) {
      showNotice(err instanceof ApiError ? err.message : 'Erro ao excluir medição.', 'error');
    }
  }

  async function submitImport() {
    if (!csvText.trim()) {
      setError('Cole os dados no formato CSV para importar.');
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      const res = await api.post<{ imported: number }>(`/api/routes/${route.id}/bulk`, { csv_data: csvText });
      setImportModalOpen(false);
      setCsvText('');
      loadLines();
      showNotice(`${res.imported} medição(ões) importada(s) com sucesso!`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao importar medições.');
    } finally {
      setIsSaving(false);
    }
  }

  function enterFolder(f: RouteFolder) {
    setCrumbs((c) => [...c, { id: f.id, name: f.name }]);
  }

  function goToCrumb(idx: number) {
    setCrumbs((c) => c.slice(0, idx + 1));
  }

  async function submitFolder() {
    if (!folderName.trim()) return;
    try {
      await api.post(`/api/routes/${route.id}/folders`, { name: folderName, parent_id: currentFolderId });
      setFolderModalOpen(false);
      setFolderName('');
      loadContents();
    } catch (err) {
      showNotice(err instanceof ApiError ? err.message : 'Erro ao criar pasta.', 'error');
    }
  }

  async function deleteFolder(f: RouteFolder) {
    if (!confirm(`Excluir a pasta "${f.name}"?`)) return;
    try {
      await api.delete(`/api/routes/folders/${f.id}`);
      loadContents();
    } catch (err) {
      showNotice(err instanceof ApiError ? err.message : 'Erro ao excluir pasta.', 'error');
    }
  }

  async function analyzeRoutePdf(f: RouteFile) {
    setSubOtdrLoadingId(f.id);
    try {
      const fileResp = await fetch(`/uploads/${f.filepath}`, { credentials: 'include' });
      if (!fileResp.ok) throw new Error('Não foi possível baixar o PDF da rota.');
      const blob = await fileResp.blob();
      const fd = new FormData();
      fd.append('file', blob, f.filename);
      const res = await fetch('/api/rotas/analyze-otdr', {
        method: 'POST',
        body: fd,
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showNotice(data?.error || 'Erro ao analisar curva OTDR.', 'error');
        return;
      }
      setSubOtdrResult(data);
      setShowSubOtdrModal(true);
    } catch (err: any) {
      showNotice(err?.message || 'Falha ao analisar curva OTDR.', 'error');
    } finally {
      setSubOtdrLoadingId(null);
    }
  }

  async function deleteFile(f: RouteFile) {
    if (!confirm(`Excluir o arquivo "${f.filename}"?`)) return;
    try {
      await api.delete(`/api/routes/files/${f.id}`);
      loadContents();
    } catch (err) {
      showNotice(err instanceof ApiError ? err.message : 'Erro ao excluir arquivo.', 'error');
    }
  }

  async function handleFileUpload(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const fd = new FormData();
    Array.from(fileList).forEach((f) => fd.append('files', f));
    if (currentFolderId !== null) fd.append('folder_id', String(currentFolderId));
    try {
      await api.postFormData(`/api/routes/${route.id}/upload`, fd);
      loadContents();
      showNotice('Arquivo(s) enviados com sucesso.');
    } catch (err) {
      showNotice(err instanceof ApiError ? err.message : 'Erro ao enviar arquivos.', 'error');
    }
  }

  const totalMedicoes = useMemo(() => lines?.length || 0, [lines]);

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="text-sm font-semibold text-neutral-400 hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer"
      >
        <ChevronLeft className="w-4 h-4" /> Voltar para o Catálogo de Rotas
      </button>

      <PageHeader
        title={route.name}
        subtitle={`${route.type} · ${totalMedicoes} medições registradas`}
        actions={
          tab === 'medicoes' ? (
            <div className="flex gap-2 flex-wrap">
              {canCreate && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setCsvText('');
                    setError(null);
                    setImportModalOpen(true);
                  }}
                >
                  <Upload className="w-4 h-4" /> Importar CSV
                </Button>
              )}
              <Button
                variant="outline"
                onClick={() => {
                  window.location.href = `/api/routes/${route.id}/export`;
                }}
              >
                <Download className="w-4 h-4 text-emerald-400" /> Exportar Rota (CSV)
              </Button>
              {canCreate && (
                <Button onClick={openCreateLine}>
                  <Plus className="w-4 h-4" /> Nova Medição
                </Button>
              )}
            </div>
          ) : (
            <div className="flex gap-2 flex-wrap">
              <Button variant="outline" onClick={() => setFolderModalOpen(true)}>
                <FolderPlus className="w-4 h-4 text-sky-400" /> Nova Pasta
              </Button>
              <label className="inline-flex">
                <input type="file" multiple className="hidden" onChange={(e) => handleFileUpload(e.target.files)} />
                <span className="h-10 px-4 rounded-xl bg-[#e20613] hover:bg-[#c80510] text-white text-sm font-semibold flex items-center gap-2 cursor-pointer transition-colors">
                  <Upload className="w-4 h-4" /> Enviar Arquivos
                </span>
              </label>
            </div>
          )
        }
      />

      {notice && (
        <StatusNotice type={notice.type} message={notice.message} onDismiss={() => setNotice(null)} />
      )}

      <div className="border-b border-white/[0.08] pb-3">
        <SegmentedControl
          value={tab}
          onChange={setTab}
          options={[
            { id: 'medicoes', label: 'Medições Técnicas', count: totalMedicoes },
            { id: 'arquivos', label: 'Arquivos & Documentos' },
          ]}
        />
      </div>

      {tab === 'medicoes' ? (
        lines === null ? (
          <div className="p-12 text-center text-sm text-neutral-400 flex items-center justify-center gap-2">
            <div className="w-4 h-4 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
            Carregando medições...
          </div>
        ) : lines.length === 0 ? (
          <Card className="p-12 text-center text-sm text-neutral-400">
            <Activity className="w-10 h-10 mx-auto text-neutral-500 mb-3" />
            <div className="font-semibold text-neutral-200">Nenhuma medição cadastrada para esta rota.</div>
            <p className="text-xs text-neutral-500 mt-1">
              Utilize os botões acima para cadastrar manualmente ou importar CSV.
            </p>
          </Card>
        ) : (
          <Card className="p-0 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="text-[10px] uppercase tracking-wider text-neutral-400 border-b border-white/[0.08] bg-white/[0.02]">
                    <th className="px-4 py-3 font-bold">Data / Trecho</th>
                    <th className="px-4 py-3 font-bold">Tipo Evento</th>
                    <th className="px-4 py-3 font-bold">Caixa POP</th>
                    <th className="px-4 py-3 font-bold">Tipo Cabo</th>
                    <th className="px-4 py-3 font-bold">Medição</th>
                    <th className="px-4 py-3 font-bold">Endereço / Referência</th>
                    <th className="px-4 py-3 font-bold">Observações</th>
                    <th className="px-4 py-3 text-right font-bold">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {lines.map((l) => (
                    <tr key={l.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="px-4 py-3 font-semibold text-white whitespace-nowrap">
                        {l.stretch_name}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {getEventBadge(l.event_type)}
                      </td>
                      <td className="px-4 py-3 text-neutral-300 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded bg-white/[0.05] text-xs font-mono border border-white/10">
                          {l.pop_box || '-'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-neutral-300 whitespace-nowrap text-xs">
                        {l.cable_type || '-'}
                      </td>
                      <td className="px-4 py-3 text-neutral-200 font-mono font-medium text-xs whitespace-nowrap">
                        {l.measurement || '-'}
                      </td>
                      <td className="px-4 py-3 text-neutral-400 text-xs max-w-xs truncate" title={l.address || ''}>
                        {l.address ? (
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-neutral-500 shrink-0" /> {l.address}
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="px-4 py-3 text-neutral-400 text-xs max-w-xs truncate" title={l.notes || ''}>
                        {l.notes || '-'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEditLine(l)}
                              title="Editar medição"
                              className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => deleteLine(l)}
                              title="Excluir medição"
                              className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-red-400 hover:bg-red-500/12 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )
      ) : (
        <>
          <div className="flex items-center gap-1.5 text-sm flex-wrap">
            {crumbs.map((c, idx) => (
              <span key={idx} className="flex items-center gap-1.5">
                {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-neutral-500" />}
                <button
                  type="button"
                  onClick={() => goToCrumb(idx)}
                  className={`flex items-center gap-1 transition-colors cursor-pointer ${
                    idx === crumbs.length - 1 ? 'font-bold text-white' : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  {idx === 0 && <Home className="w-3.5 h-3.5" />} {c.name}
                </button>
              </span>
            ))}
          </div>

          {loadingContents ? (
            <Card className="p-12 text-center text-sm text-neutral-400 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-red-400" />
              <span>Carregando estrutura de pastas e arquivos...</span>
            </Card>
          ) : folders.length === 0 && files.length === 0 ? (
            <Card className="p-12 text-center text-sm text-neutral-400">
              <FolderOpen className="w-10 h-10 mx-auto text-neutral-500 mb-3" />
              <div className="font-semibold text-neutral-200">Pasta vazia.</div>
              <p className="text-xs text-neutral-500 mt-1">
                Crie pastas ou envie arquivos KMZ, relatórios e croquis desta rota.
              </p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {folders.map((f) => (
                <Card key={`f-${f.id}`} className="p-4 flex items-center gap-3 group">
                  <button
                    type="button"
                    onClick={() => enterFolder(f)}
                    className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <FolderOpen className="w-7 h-7 text-sky-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-white group-hover:text-red-400 transition-colors truncate">
                        {f.name}
                      </div>
                      <div className="text-[11px] text-neutral-500">Pasta técnica</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteFolder(f)}
                    title="Excluir pasta"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-red-400 hover:bg-red-500/12 opacity-65 sm:opacity-35 sm:group-hover:opacity-100 transition-opacity cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </Card>
              ))}

              {files.map((f) => (
                <Card key={`file-${f.id}`} className="p-4 flex items-center gap-3">
                  <File className="w-7 h-7 text-neutral-400 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-sm text-white truncate">{f.filename}</div>
                    <div className="text-[11px] text-neutral-400">
                      {formatBytes(f.filesize)} · {f.uploaded_at || ''}
                    </div>
                  </div>
                  {f.filename.toLowerCase().endsWith('.pdf') && (
                    <button
                      type="button"
                      disabled={subOtdrLoadingId === f.id}
                      onClick={() => analyzeRoutePdf(f)}
                      title="Analisar curva OTDR"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/15 transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {subOtdrLoadingId === f.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-current" />
                      )}
                    </button>
                  )}
                  <a
                    href={`/uploads/${f.filepath}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-white hover:bg-white/[0.08] transition-colors"
                    title="Baixar arquivo"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => deleteFile(f)}
                    title="Excluir arquivo"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-red-400 hover:bg-red-500/12 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </Card>
              ))}
            </div>
          )}
        </>
      )}

      {/* Modal Nova / Editar Medição */}
      <Modal
        open={lineModalOpen}
        onClose={() => setLineModalOpen(false)}
        title={editingLine ? 'Editar Medição Técnica' : 'Nova Medição Técnica'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setLineModalOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={submitLine} disabled={isSaving}>
              {isSaving ? 'Salvando...' : 'Salvar Medição'}
            </Button>
          </>
        }
      >
        {error && (
          <div className="mb-4">
            <StatusNotice type="error" message={error} onDismiss={() => setError(null)} />
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Data da Medição / Trecho">
            <Input
              value={lineForm.stretch_name}
              onChange={(e) => setLineForm((f) => ({ ...f, stretch_name: e.target.value }))}
              placeholder="Ex: 20/10/2026 - Trecho A"
            />
          </Field>
          <Field label="Tipo de Evento / Ocorrência">
            <Select
              value={lineForm.event_type}
              onChange={(e) => setLineForm((f) => ({ ...f, event_type: e.target.value }))}
            >
              <option value="RAL">RAL</option>
              <option value="REC">REC</option>
              <option value="OUTAGE">OUTAGE</option>
              <option value="PREVENTIVA">PREVENTIVA</option>
              <option value="NORMAL">NORMAL / ROTINA</option>
            </Select>
          </Field>
          <Field label="Caixa / POP">
            <Input
              value={lineForm.pop_box}
              onChange={(e) => setLineForm((f) => ({ ...f, pop_box: e.target.value }))}
              placeholder="Ex: CX-04 / POP_CENTRO"
            />
          </Field>
          <Field label="Tipo de Cabo / Tecnologia">
            <Input
              value={lineForm.cable_type}
              onChange={(e) => setLineForm((f) => ({ ...f, cable_type: e.target.value }))}
              placeholder="Ex: Fibra 72 FO / HFC / Drop"
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Medição (Distância / Atenuação)">
              <Input
                value={lineForm.measurement}
                onChange={(e) => setLineForm((f) => ({ ...f, measurement: e.target.value }))}
                placeholder="Ex: 145 metros / -18.4 dBm / 1.8 km"
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Endereço / Referência no Terreno">
              <Input
                value={lineForm.address}
                onChange={(e) => setLineForm((f) => ({ ...f, address: e.target.value }))}
                placeholder="Ex: Av. Presidente Vargas, 1200 - Posto Shell"
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Observações Técnicas">
              <Textarea
                rows={2}
                value={lineForm.notes}
                onChange={(e) => setLineForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder="Detalhes de emenda, atenuação, fibra rompida ou intervenção realizada..."
              />
            </Field>
          </div>
        </div>
      </Modal>

      {/* Modal Importar CSV */}
      <Modal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        title="Importar Medições em Lote (CSV)"
        footer={
          <>
            <Button variant="ghost" onClick={() => setImportModalOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={submitImport} disabled={isSaving}>
              {isSaving ? 'Processando Importação...' : 'Importar Dados'}
            </Button>
          </>
        }
      >
        {error && (
          <div className="mb-4">
            <StatusNotice type="error" message={error} onDismiss={() => setError(null)} />
          </div>
        )}
        <div className="space-y-3">
          <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-xs text-neutral-300">
            <div className="font-bold text-red-400 mb-1">Estrutura das Colunas (separadas por ponto-e-vírgula):</div>
            <code className="text-neutral-200 block font-mono">
              Data/Trecho;Caixa POP;Tipo de Cabo;Observações;Endereço;Tipo Evento;Medição
            </code>
          </div>
          <Field label="Conteúdo CSV">
            <Textarea
              rows={8}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="20/10/2026;POP-01;Fibra 72 FO;Medição nominal;Av. Brasil, 500;RAL;180m&#10;20/10/2026;POP-02;Fibra 36 FO;Atenuação corrigida;Rua das Flores, 80;REC;-19.2 dBm"
              className="font-mono text-xs"
            />
          </Field>
        </div>
      </Modal>

      {/* Modal Nova Pasta */}
      <Modal
        open={folderModalOpen}
        onClose={() => setFolderModalOpen(false)}
        title="Criar Nova Pasta Técnica"
        footer={
          <>
            <Button variant="ghost" onClick={() => setFolderModalOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={submitFolder}>
              Criar Pasta
            </Button>
          </>
        }
      >
        <Field label="Nome da Pasta">
          <Input
            value={folderName}
            onChange={(e) => setFolderName(e.target.value)}
            placeholder="Ex: Croquis_KMZ / Relatorios_OTDR"
          />
        </Field>
      </Modal>

      <OtdrResultModal
        open={showSubOtdrModal}
        onClose={() => setShowSubOtdrModal(false)}
        result={subOtdrResult}
      />
    </div>
  );
}
