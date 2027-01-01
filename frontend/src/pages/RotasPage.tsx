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
  Bot,
  Tv
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { RouteFile, RouteFolder, RouteItem, RouteKmzFile, RouteKmzPath, RouteKmzPoint, RouteLine } from '../api/types';
import { Button, Card, Field, Input, PageHeader, Select, Textarea } from '../components/ui';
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
      className={`${className} w-full rounded-xl overflow-hidden border border-white/15 bg-[#090D16] relative z-0`}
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
        <div className="pointer-events-none absolute bottom-2 left-2 z-[400] px-2.5 py-1 rounded-lg bg-[#090D16]/85 border border-white/15 text-[10px] text-slate-300 flex items-center gap-1">
          <Compass className="w-3 h-3 text-red-400" />
          <span>KMZ anexado</span>
        </div>
      )}
    </div>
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
  measurement: ''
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
  if (t === 'RAL') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-wide uppercase bg-red-500/10 text-red-400 border border-red-500/30">
        <AlertTriangle className="w-3 h-3 text-red-400" /> RAL
      </span>
    );
  }
  if (t === 'REC') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-wide uppercase bg-sky-500/10 text-sky-400 border border-sky-500/30">
        <Activity className="w-3 h-3 text-sky-400" /> REC
      </span>
    );
  }
  if (t === 'OUTAGE') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-wide uppercase bg-purple-500/10 text-purple-400 border border-purple-500/30">
        <Zap className="w-3 h-3 text-purple-400" /> OUTAGE
      </span>
    );
  }
  if (t === 'PREVENTIVA') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-wide uppercase bg-amber-500/10 text-amber-400 border border-amber-500/30">
        <CheckCircle2 className="w-3 h-3 text-amber-400" /> PREVENTIVA
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-wide uppercase bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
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
  const [otdrFile, setOtdrFile] = useState<File | null>(null);
  const [otdrLoading, setOtdrLoading] = useState(false);
  const [otdrResult, setOtdrResult] = useState<any>(null);
  const [showOtdrModal, setShowOtdrModal] = useState(false);
  const [copiedOtdrKey, setCopiedOtdrKey] = useState<'issues' | 'table' | null>(null);

  function copyOtdrClipboard(key: 'issues' | 'table', text: string) {
    if (!text) return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch { /* ignore */ }
      document.body.removeChild(ta);
    }
    setCopiedOtdrKey(key);
    setTimeout(() => setCopiedOtdrKey((curr) => (curr === key ? null : curr)), 2000);
  }

  function handleCopyOtdrIssues(targetResult: any = otdrResult) {
    if (!targetResult) return;
    const issues: string[] = targetResult.attenuation_issues || [];
    const header = `Análise OTDR — ${targetResult.filename || ''}`;
    const summaryLine = [
      targetResult.summary?.wavelength ? `Comprimento: ${targetResult.summary.wavelength}` : '',
      targetResult.summary?.total_distance ? `Distância: ${targetResult.summary.total_distance}` : '',
      targetResult.summary?.total_loss ? `Perda: ${targetResult.summary.total_loss}` : '',
      targetResult.summary?.avg_attenuation ? `Atenuação: ${targetResult.summary.avg_attenuation}` : '',
    ].filter(Boolean).join(' · ');
    const lines = [
      header,
      summaryLine,
      '',
      'Possíveis Problemas de Atenuação:',
      ...(issues.length ? issues.map((m) => `• ${m}`) : ['• Nenhum problema identificado.']),
    ];
    copyOtdrClipboard('issues', lines.filter((l, i) => i !== 1 || l !== '').join('\n'));
  }

  function handleCopyOtdrTable(targetResult: any = otdrResult) {
    const rows: any[] = targetResult?.measurements || [];
    if (!rows.length) return;
    const header = ['Evento', 'Distância', 'Tipo', 'Perda', 'Refletância', 'Atenuação', 'Status'].join('\t');
    const body = rows.map((row) =>
      [
        `#${row.evento ?? ''}`,
        row.distancia ?? '',
        row.tipo ?? '',
        row.perda_db ?? '',
        row.refletancia_db ?? '',
        row.atenuacao_db_km ?? '',
        row.status ?? '',
      ].join('\t')
    );
    copyOtdrClipboard('table', [header, ...body].join('\n'));
  }

  async function handleAnalyzeOtdr() {
    if (!otdrFile) {
      otdrInputRef.current?.click();
      return;
    }
    setOtdrLoading(true);
    try {
      const fd = new FormData();
      fd.append('file', otdrFile);
      const res = await fetch('/api/rotas/analyze-otdr', {
        method: 'POST',
        body: fd,
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(data?.error || 'Erro ao analisar curva OTDR.');
        return;
      }
      setOtdrResult(data);
      setShowOtdrModal(true);
    } catch (err: any) {
      alert(err?.message || 'Falha ao enviar curva OTDR.');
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
                item.id === routeId ? { ...item, visit_count: res.visit_count } : item
              )
            : prev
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
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Erro ao remover KMZ.');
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
      await api.postFormData<{ success: boolean; route: RouteItem }>(`/api/routes/${routeId}/kmz`, fd, { timeoutMs: 300000 });
      loadRoutes();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Erro ao enviar arquivo KMZ.');
    } finally {
      setUploadingCardId(null);
      uploadTargetRouteIdRef.current = null;
    }
  }

  function copyRouteDesc(r: RouteItem) {
    const text = `*ROTA: ${r.name}* (${r.type})\n\n${r.description || 'Sem descrição.'}`;
    navigator.clipboard.writeText(text);
    alert('Descrição copiada para a área de transferência!');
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
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Erro ao excluir rota.');
    }
  }

  if (selectedRoute) {
    return <RouteDetail route={selectedRoute} onBack={() => { setSelectedRoute(null); loadRoutes(); }} />;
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
    <div className="space-y-6">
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
              onChange={(e) => setOtdrFile(e.target.files?.[0] || null)}
            />
            <Button
              variant="outline"
              onClick={() => otdrInputRef.current?.click()}
              className="border-white/10 hover:border-emerald-500/40 text-slate-200"
              title="Selecionar curva OTDR em .pdf"
            >
              <Upload className="w-4 h-4 text-emerald-400 mr-1.5" />
              {otdrFile ? otdrFile.name.slice(0, 18) : 'Curva OTDR (.pdf)'}
            </Button>
            <Button
              onClick={handleAnalyzeOtdr}
              disabled={otdrLoading}
              className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold shadow-lg shadow-emerald-600/20"
              title="Analisar curva de OTDR, identificar atenuações, pontos de troca de cabos e tabela de medições"
            >
              <Play className="w-4 h-4 mr-1.5 fill-current" />
              {otdrLoading ? 'Analisando...' : 'Play OTDR'}
            </Button>
            <Button
              variant="outline"
              onClick={() => { window.location.href = '/api/routes/export'; }}
              className="border-white/10 hover:border-red-500/40 text-slate-200"
            >
              <Download className="w-4 h-4 text-red-500 mr-1.5" /> Exportar Todas as Rotas (CSV)
            </Button>
            {canCreate && (
              <Button
                onClick={openCreateRoute}
                className="bg-red-600 hover:bg-red-500 text-white font-semibold shadow-lg shadow-red-600/20"
              >
                <Plus className="w-4 h-4 mr-1.5" /> Nova Rota
              </Button>
            )}
          </div>
        }
      />

      {/* Modal Análise OTDR */}
      <Modal
        open={showOtdrModal}
        onClose={() => setShowOtdrModal(false)}
        title={`Análise da Curva OTDR — ${otdrResult?.filename || ''}`}
        footer={
          <Button onClick={() => setShowOtdrModal(false)} className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold">
            Fechar
          </Button>
        }
      >
        {otdrResult && (
          <div className="space-y-4 text-xs text-slate-200 max-h-[70vh] overflow-y-auto pr-1">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2.5">
                <div className="text-[10px] text-slate-400 uppercase">Comprimento</div>
                <div className="font-bold text-white mt-0.5">{otdrResult.summary?.wavelength}</div>
              </div>
              <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2.5">
                <div className="text-[10px] text-slate-400 uppercase">Distância Total</div>
                <div className="font-bold text-white mt-0.5">{otdrResult.summary?.total_distance}</div>
              </div>
              <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2.5">
                <div className="text-[10px] text-slate-400 uppercase">Perda Total</div>
                <div className="font-bold text-white mt-0.5">{otdrResult.summary?.total_loss}</div>
              </div>
              <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2.5">
                <div className="text-[10px] text-slate-400 uppercase">Atenuação Média</div>
                <div className="font-bold text-white mt-0.5">{otdrResult.summary?.avg_attenuation}</div>
              </div>
            </div>

            <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-amber-300 uppercase text-[11px]">Possíveis Problemas de Atenuação</div>
                <button
                  type="button"
                  onClick={() => handleCopyOtdrIssues(otdrResult)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-[11px] font-bold transition cursor-pointer"
                  title="Copiar possíveis problemas de atenuação"
                >
                  {copiedOtdrKey === 'issues' ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedOtdrKey === 'issues' ? 'Copiado!' : 'Copiar Problemas'}
                </button>
              </div>
              {(otdrResult.attenuation_issues || []).map((msg: string, i: number) => (
                <div key={i} className="text-amber-100">• {msg}</div>
              ))}
            </div>

            <div className="bg-sky-500/10 border border-sky-500/30 rounded-xl p-3 space-y-1.5">
              <div className="font-bold text-sky-300 uppercase text-[11px]">Pontos de Troca de Cabos</div>
              {(otdrResult.cable_change_points || []).map((msg: string, i: number) => (
                <div key={i} className="text-sky-100">• {msg}</div>
              ))}
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="font-bold text-slate-300 uppercase text-[11px]">
                  Tabela com as Medições do Anexo ({otdrResult.measurements?.length || 0} eventos)
                </div>
                {otdrResult.measurements?.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleCopyOtdrTable(otdrResult)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-300 text-[11px] font-bold transition cursor-pointer"
                    title="Copiar tabela de medições para colar no Excel/planilha"
                  >
                    {copiedOtdrKey === 'table' ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedOtdrKey === 'table' ? 'Planilha copiada!' : 'Copiar Planilha'}
                  </button>
                )}
              </div>
              {otdrResult.measurements?.length > 0 ? (
                <div className="overflow-x-auto border border-white/10 rounded-xl">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-white/[0.05] text-slate-300 border-b border-white/10">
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
                      {otdrResult.measurements.map((row: any, idx: number) => (
                        <tr key={idx} className="border-b border-white/5 hover:bg-white/[0.03]">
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
                <div className="text-slate-400 italic">Nenhuma linha numérica de eventos encontrada no PDF.</div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar rota por nome, trecho ou observação..."
            className="pl-10 bg-[#0F1422] border-white/10 focus:border-red-500/50 rounded-xl text-slate-100"
          />
        </div>
        <div className="flex gap-2 p-1 bg-[#0F1422] border border-white/10 rounded-xl">
          {['', 'Empresarial', 'Residencial'].map((t) => (
            <button
              key={t || 'all'}
              onClick={() => setTypeFilter(t)}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${
                typeFilter === t
                  ? 'bg-red-500/15 text-red-400 border border-red-500/30 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
              }`}
            >
              {t || 'Todas as Redes'}
            </button>
          ))}
        </div>
      </div>

      {routes === null ? (
        <div className="p-12 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
          <div className="w-4 h-4 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
          Carregando catálogo de rotas...
        </div>
      ) : filteredRoutes.length === 0 ? (
        <Card className="p-12 text-center text-sm text-slate-400 bg-[#0F1422]/60 border-white/10">
          <RouteIcon className="w-10 h-10 mx-auto text-slate-600 mb-3" />
          <div className="font-semibold text-slate-300">
            {search ? 'Nenhuma rota encontrada para o termo pesquisado.' : 'Nenhuma rota cadastrada no momento.'}
          </div>
          <p className="text-xs text-slate-500 mt-1">Clique em "Nova Rota" acima para iniciar o mapeamento.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredRoutes.map((r) => (
            <Card
              key={r.id}
              className="p-5 flex flex-col gap-3 cursor-pointer bg-[#0F1422] border-white/10 hover:border-red-500/40 hover:shadow-lg hover:shadow-red-500/5 transition-all group"
              onClick={() => setSelectedRoute(r)}
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-slate-800 text-slate-300 border border-white/5">
                  {r.type}
                </span>
                <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={(e) => openViewRoute(r, e)}
                    aria-label="Visualizar ficha técnica"
                    title="Visualizar ficha técnica"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-sky-400 bg-sky-500/10 border border-sky-500/20 hover:bg-sky-500/20 transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                  {canEdit && (
                    <button
                      onClick={(e) => openEditRoute(r, e)}
                      aria-label="Editar rota"
                      title="Editar rota"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-200 hover:bg-white/[0.07] border border-transparent transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {canDelete && (
                    <button
                      onClick={(e) => deleteRoute(r, e)}
                      aria-label="Excluir rota"
                      title="Excluir rota"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-400 hover:bg-red-500/10 border border-transparent transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div>
                <h4 className="font-bold text-base text-slate-100 flex items-center gap-2 group-hover:text-red-400 transition-colors">
                  <RouteIcon className="w-4 h-4 text-red-500 shrink-0" />
                  <span className="truncate">{r.name}</span>
                </h4>
                {r.description && (
                  <p className="text-xs text-slate-400 line-clamp-2 mt-1.5 leading-relaxed">
                    {r.description}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1.5 text-[11px] font-medium text-sky-300">
                <FolderOpen className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>
                  {r.folders_count ?? 0} {(r.folders_count ?? 0) === 1 ? 'pasta' : 'pastas'}
                </span>
              </div>

              <div className="text-[11px] text-slate-400 pt-3 border-t border-white/5 flex items-center justify-between gap-2">
                <span className="font-medium text-slate-300">{r.lines_count} medição(ões) técnica(s)</span>
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex items-center gap-1 text-slate-400" title="Visualizações">
                    <Eye className="w-3 h-3" /> {r.visit_count ?? 0}
                  </span>
                  <span>{r.created_at_fmt}</span>
                </div>
              </div>

              {/* Parte debaixo do card: Mapa KMZ (mostra o mais recente, setas para passar, até 5 por rota, ampliar, baixar e apagar) */}
              {(() => {
                const kmzList = getRouteKmzList(r);
                const rawIdx = kmzIndexByRoute[r.id] ?? 0;
                const activeIdx = kmzList.length > 0 ? Math.min(rawIdx, kmzList.length - 1) : 0;
                const activeKmz = kmzList[activeIdx] || null;

                if (activeKmz) {
                  return (
                    <div
                      className="mt-1 pt-3 border-t border-white/10 space-y-2"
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
                          <div className="absolute top-2 right-2 z-[400] flex items-center gap-1 bg-[#090D16]/85 border border-white/15 rounded-lg px-1.5 py-0.5 shadow-lg">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setKmzIndexByRoute((prev) => ({
                                  ...prev,
                                  [r.id]: (activeIdx - 1 + kmzList.length) % kmzList.length,
                                }));
                              }}
                              className="p-0.5 text-slate-300 hover:text-white cursor-pointer"
                              title="Mapa anterior"
                            >
                              <ChevronLeft className="w-3.5 h-3.5" />
                            </button>
                            <span className="text-[10px] font-mono font-bold text-slate-200 px-1">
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
                              className="p-0.5 text-slate-300 hover:text-white cursor-pointer"
                              title="Próximo mapa"
                            >
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="min-w-0 flex items-center gap-1.5 text-[11px] text-slate-300">
                          <MapPin className="w-3.5 h-3.5 text-red-400 shrink-0" />
                          <span className="truncate font-medium" title={activeKmz.kmz_filename || 'Rota KMZ'}>
                            {activeKmz.kmz_filename || 'Arquivo KMZ'}
                          </span>
                          {Number(activeKmz.kmz_distance_km || 0) > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono text-[10px] shrink-0">
                              {Number(activeKmz.kmz_distance_km).toFixed(2)} km
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => openExpandKmz(r, e, activeIdx)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 text-[11px] font-bold transition cursor-pointer"
                            title="Aumentar visualização do mapa KMZ"
                          >
                            <Maximize2 className="w-3 h-3" /> Ampliar
                          </button>
                          <button
                            type="button"
                            onClick={(e) => downloadRouteKmz(r, e, activeKmz.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold transition cursor-pointer"
                            title="Baixar arquivo KMZ"
                          >
                            <Download className="w-3 h-3" /> Baixar
                          </button>
                          {canEdit && kmzList.length < 5 && (
                            <button
                              type="button"
                              onClick={(e) => triggerCardKmzUpload(r.id, e)}
                              disabled={uploadingCardId === r.id}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 text-[11px] font-semibold transition cursor-pointer"
                              title={`Adicionar outro KMZ (${kmzList.length}/5)`}
                            >
                              {uploadingCardId === r.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <FileUp className="w-3 h-3" />
                              )}
                            </button>
                          )}
                          {(canEdit || canDelete) && (
                            <button
                              type="button"
                              onClick={(e) => deleteRouteKmz(r, activeKmz.id, e)}
                              className="inline-flex items-center justify-center p-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 transition cursor-pointer"
                              title="Apagar este KMZ"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                }

                return (canEdit || canCreate) ? (
                  <div
                    className="mt-1 pt-2.5 border-t border-white/5 flex items-center justify-between gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="text-[11px] text-slate-500">Sem KMZ anexado (0/5)</span>
                    <button
                      type="button"
                      onClick={(e) => triggerCardKmzUpload(r.id, e)}
                      disabled={uploadingCardId === r.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-red-500/15 text-slate-300 hover:text-red-300 border border-white/10 hover:border-red-500/30 text-[11px] font-semibold transition cursor-pointer"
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
                ) : null;
              })()}
            </Card>
          ))}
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
              <Button variant="outline" onClick={() => copyRouteDesc(viewingRoute)} className="border-white/10 text-slate-200">
                <Copy className="w-4 h-4 mr-1.5" /> Copiar Descrição
              </Button>
            )}
            <Button onClick={() => setViewingRoute(null)} className="bg-slate-700 hover:bg-slate-600 text-white">
              Fechar
            </Button>
          </div>
        }
      >
        {viewingRoute && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-slate-800 text-slate-300 border border-white/10">
                {viewingRoute.type}
              </span>
              <span className="text-xs text-slate-400">{viewingRoute.lines_count} medição(ões) cadastradas</span>
              <span className="text-xs text-sky-300 inline-flex items-center gap-1">
                <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
                {viewingRoute.folders_count ?? 0} {(viewingRoute.folders_count ?? 0) === 1 ? 'pasta' : 'pastas'}
              </span>
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-slate-400 block mb-2">
                Especificação da Rota / Trecho
              </label>
              <div className="p-4 rounded-xl bg-[#090D16] border border-white/10 text-slate-100 text-sm leading-relaxed whitespace-pre-wrap font-medium">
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
            <Button variant="ghost" onClick={() => setRouteModalOpen(false)} className="text-slate-400">
              Cancelar
            </Button>
            <Button
              onClick={submitRoute}
              disabled={isSaving}
              className="bg-red-600 hover:bg-red-500 text-white font-semibold"
            >
              {isSaving ? 'Salvando...' : 'Salvar Rota'}
            </Button>
          </>
        }
      >
        {error && (
          <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
            {error}
          </div>
        )}
        <div className="space-y-4">
          <Field label="Nome da Rota">
            <Input
              value={routeForm.name}
              onChange={(e) => setRouteForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Ex: ROTA_FIBRA_CENTRO_SUL_01"
              className="bg-[#090D16] border-white/10 text-slate-100"
            />
          </Field>
          <Field label="Tipo da Rede">
            <Select
              value={routeForm.type}
              onChange={(e) => setRouteForm((f) => ({ ...f, type: e.target.value }))}
              className="bg-[#090D16] border-white/10 text-slate-100"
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
              className="bg-[#090D16] border-white/10 text-slate-100"
            />
          </Field>
          <Field label="Arquivo KMZ / KML / CSV da Rota (Opcional)">
            <div className="flex items-center gap-2">
              <input
                type="file"
                accept=".kmz,.kml,.csv"
                onChange={(e) => setRouteKmzFile(e.target.files?.[0] || null)}
                className="block w-full text-xs text-slate-300 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-white/10 file:text-xs file:font-semibold file:bg-white/[0.06] file:text-slate-200 hover:file:bg-white/[0.12] cursor-pointer"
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
                  <div className="text-xs text-slate-400 flex items-center gap-2 flex-wrap">
                    <MapPin className="w-4 h-4 text-red-400" />
                    <span className="font-semibold text-slate-200">
                      {modalActiveKmz.kmz_filename || 'Arquivo KMZ'}
                    </span>
                    {Number(modalActiveKmz.kmz_distance_km || 0) > 0 && (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono text-[11px]">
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
                          className="p-0.5 text-slate-300 hover:text-white cursor-pointer"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <span className="text-[11px] font-mono text-white px-1">
                          {modalActiveIdx + 1}/{modalKmzList.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => setExpandedKmzIdx((modalActiveIdx + 1) % modalKmzList.length)}
                          className="p-0.5 text-slate-300 hover:text-white cursor-pointer"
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
                      className="border-emerald-500/30 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300"
                    >
                      <Download className="w-4 h-4 mr-1.5" /> Baixar KMZ
                    </Button>
                    <Button
                      onClick={() => setExpandedKmzRoute(null)}
                      className="bg-slate-700 hover:bg-slate-600 text-white"
                    >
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
        folder_id: currentFolderId ?? undefined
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
      measurement: l.measurement || l.cable_type || ''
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
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Erro ao excluir medição.');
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
      alert(`${res.imported} medição(ões) importada(s) com sucesso!`);
      setImportModalOpen(false);
      setCsvText('');
      loadLines();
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
      alert(err instanceof ApiError ? err.message : 'Erro ao criar pasta.');
    }
  }
  async function deleteFolder(f: RouteFolder) {
    if (!confirm(`Excluir a pasta "${f.name}"?`)) return;
    try {
      await api.delete(`/api/routes/folders/${f.id}`);
      loadContents();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Erro ao excluir pasta.');
    }
  }
  const [subOtdrLoadingId, setSubOtdrLoadingId] = useState<number | null>(null);
  const [subOtdrResult, setSubOtdrResult] = useState<any>(null);
  const [showSubOtdrModal, setShowSubOtdrModal] = useState(false);
  const [fotonLoadingId, setFotonLoadingId] = useState<number | null>(null);
  const [fotonResult, setFotonResult] = useState<{ file: RouteFile; data: any } | null>(null);
  const [showFotonModal, setShowFotonModal] = useState(false);
  const [copiedFoton, setCopiedFoton] = useState(false);
  const [sorLoadingId, setSorLoadingId] = useState<number | null>(null);
  const [sorData, setSorData] = useState<any>(null);
  const [showSorModal, setShowSorModal] = useState(false);
  const [sorHoverIdx, setSorHoverIdx] = useState<number | null>(null);
  const [copiedSubOtdrKey, setCopiedSubOtdrKey] = useState<'issues' | 'table' | null>(null);

  function copySubOtdrClipboard(key: 'issues' | 'table', text: string) {
    if (!text) return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch { /* ignore */ }
      document.body.removeChild(ta);
    }
    setCopiedSubOtdrKey(key);
    setTimeout(() => setCopiedSubOtdrKey((curr) => (curr === key ? null : curr)), 2000);
  }

  function handleCopySubOtdrIssues() {
    if (!subOtdrResult) return;
    const issues: string[] = subOtdrResult.attenuation_issues || [];
    const header = `Análise OTDR — ${subOtdrResult.filename || ''}`;
    const summaryLine = [
      subOtdrResult.summary?.wavelength ? `Comprimento: ${subOtdrResult.summary.wavelength}` : '',
      subOtdrResult.summary?.total_distance ? `Distância: ${subOtdrResult.summary.total_distance}` : '',
      subOtdrResult.summary?.total_loss ? `Perda: ${subOtdrResult.summary.total_loss}` : '',
      subOtdrResult.summary?.avg_attenuation ? `Atenuação: ${subOtdrResult.summary.avg_attenuation}` : '',
    ].filter(Boolean).join(' · ');
    const lines = [
      header,
      summaryLine,
      '',
      'Possíveis Problemas de Atenuação:',
      ...(issues.length ? issues.map((m) => `• ${m}`) : ['• Nenhum problema identificado.']),
    ];
    copySubOtdrClipboard('issues', lines.filter((l, i) => i !== 1 || l !== '').join('\n'));
  }

  function handleCopySubOtdrTable() {
    const rows: any[] = subOtdrResult?.measurements || [];
    if (!rows.length) return;
    const header = ['Evento', 'Distância', 'Tipo', 'Perda', 'Refletância', 'Atenuação', 'Status'].join('\t');
    const body = rows.map((row) =>
      [
        `#${row.evento ?? ''}`,
        row.distancia ?? '',
        row.tipo ?? '',
        row.perda_db ?? '',
        row.refletancia_db ?? '',
        row.atenuacao_db_km ?? '',
        row.status ?? '',
      ].join('\t')
    );
    copySubOtdrClipboard('table', [header, ...body].join('\n'));
  }

  async function openSorViewer(f: RouteFile) {
    setSorLoadingId(f.id);
    setSorHoverIdx(null);
    try {
      const res = await api.get<any>(`/api/routes/files/${f.id}/sor-view`);
      setSorData(res);
      setShowSorModal(true);
    } catch (err: any) {
      alert(err?.message || 'Não foi possível abrir a curva .SOR.');
    } finally {
      setSorLoadingId(null);
    }
  }

  async function analyzeRouteFoton(f: RouteFile) {
    setFotonLoadingId(f.id);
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
        alert(data?.error || 'Erro ao gerar parecer Fóton.');
        return;
      }
      setFotonResult({ file: f, data });
      setShowFotonModal(true);
    } catch (err: any) {
      alert(err?.message || 'Falha ao gerar parecer Fóton.');
    } finally {
      setFotonLoadingId(null);
    }
  }

  function evaluateFotonReport(payload: { file: RouteFile; data: any } | null) {
    if (!payload) return null;
    const { file, data } = payload;
    const measurements: any[] = data?.measurements || [];
    const issues: string[] = data?.attenuation_issues || [];
    const changes: string[] = data?.cable_change_points || [];

    const criticalEvents = measurements.filter((m) =>
      String(m.status || '').toLowerCase().includes('crítica'),
    );
    const highEvents = measurements.filter(
      (m) =>
        String(m.status || '').toLowerCase().includes('alta') ||
        String(m.status || '').toLowerCase().includes('degradado'),
    );
    const reflEvents = changes.filter((c) => c.toLowerCase().includes('reflex'));

    let status: 'APROVADO' | 'APROVADO COM PLANO DE MELHORIA' | 'REPROVADO' = 'APROVADO';
    let risk: 'Baixo' | 'Médio' | 'Alto' = 'Baixo';
    let viability = 'Fibra apta ao transporte DWDM dentro dos critérios ópticos recomendados.';
    const plan: string[] = [];

    if (criticalEvents.length > 0) {
      status = 'REPROVADO';
      risk = 'Alto';
      viability =
        'Trecho com risco elevado para transporte DWDM. Recuperação deve permanecer aberta até correção e nova medição OTDR.';
      plan.push('Refazer emendas/fusões nos eventos críticos apontados (> 0,75 dB) e limpar/inspecionar conectores.');
      plan.push('Executar novas medições OTDR nos dois sentidos (A → B e B → A) após saneamento.');
    } else if (highEvents.length > 0 || issues.length > 0 || reflEvents.length > 0) {
      status = 'APROVADO COM PLANO DE MELHORIA';
      risk = 'Médio';
      viability =
        'Enlace operacional e viável para DWDM, porém possui pontos de atenção que exigem saneamento futuro.';
      if (highEvents.length > 0) {
        plan.push('Programar refusão preventiva nos eventos com atenuação acima de 0,30 dB ou trecho degradado.');
      }
      if (reflEvents.length > 0) {
        plan.push('Verificar pontos com reflexão elevada (> -40 dB) — possível emenda mecânica ou conectorização.');
      }
    } else if (measurements.length === 0) {
      status = 'APROVADO COM PLANO DE MELHORIA';
      risk = 'Médio';
      viability =
        'PDF sem tabela numérica extraível automaticamente; validar visualmente a curva OTDR nos dois sentidos (A → B e B → A).';
      plan.push('Anexar medição complementar com tabela de eventos legível, se aplicável.');
    }

    const routeLabel = route?.name || 'Rota';
    const noteLines = [
      'RELATÓRIO FÓTON — VALIDAÇÃO TÉCNICA DWDM',
      `Rota: ${routeLabel}`,
      `Arquivo: ${file.filename}`,
      `Parecer: ${status}`,
      `Viabilidade DWDM: ${viability}`,
      `Risco Operacional: ${risk}`,
      '',
      'INVENTÁRIO DA MEDIÇÃO:',
      `- Comprimento de onda: ${data?.summary?.wavelength || '-'}`,
      `- Distância total: ${data?.summary?.total_distance || '-'}`,
      `- Perda total: ${data?.summary?.total_loss || '-'}`,
      `- Atenuação média: ${data?.summary?.avg_attenuation || '-'}`,
      `- Eventos analisados: ${measurements.length}`,
      ...(issues.length > 0 ? ['', 'EVENTOS RELEVANTES / EMENDAS CRÍTICAS:', ...issues.map((x) => `- ${x}`)] : []),
      ...(changes.length > 0 ? ['', 'PONTOS DE REFLEXÃO / TROCA DE CABO:', ...changes.map((x) => `- ${x}`)] : []),
      ...(plan.length > 0 ? ['', 'PLANO DE MELHORIA:', ...plan.map((x) => `- ${x}`)] : []),
    ];

    return {
      status,
      risk,
      viability,
      measurements,
      issues,
      changes,
      plan,
      noteText: noteLines.join('\n'),
    };
  }

  async function handleCopyFotonNote(text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedFoton(true);
    window.setTimeout(() => setCopiedFoton(false), 1800);
  }

  function handlePrintFotonPdf(noteText: string, filename: string) {
    const win = window.open('', '_blank', 'width=900,height=720');
    if (!win) return;
    const escaped = noteText
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    win.document.write(`<!doctype html><html><head><title>Relatório Fóton — ${filename}</title>
      <style>
        body { font-family: Arial, sans-serif; padding: 32px; color: #111827; line-height: 1.5; }
        h1 { font-size: 18px; margin-bottom: 12px; color: #0f172a; border-bottom: 2px solid #e20613; padding-bottom: 8px; }
        pre { white-space: pre-wrap; font-family: Consolas, monospace; font-size: 12.5px; background: #f8fafc; padding: 16px; border-radius: 8px; border: 1px solid #cbd5e1; }
      </style></head><body>
      <h1>Parecer Técnico Fóton — Validação DWDM</h1>
      <pre>${escaped}</pre>
      <script>window.onload = function(){ window.print(); };</script>
      </body></html>`);
    win.document.close();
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
        alert(data?.error || 'Erro ao analisar curva OTDR.');
        return;
      }
      setSubOtdrResult(data);
      setShowSubOtdrModal(true);
    } catch (err: any) {
      alert(err?.message || 'Falha ao analisar curva OTDR.');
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
      alert(err instanceof ApiError ? err.message : 'Erro ao excluir arquivo.');
    }
  }
  const [uploadingFiles, setUploadingFiles] = useState(false);

  async function handleFileUpload(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setUploadingFiles(true);
    const fd = new FormData();
    Array.from(fileList).forEach((f) => fd.append('files', f));
    if (currentFolderId !== null) fd.append('folder_id', String(currentFolderId));
    try {
      await api.postFormData(`/api/routes/${route.id}/upload`, fd);
      loadContents();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Erro ao enviar arquivos.');
    } finally {
      setUploadingFiles(false);
    }
  }

  const totalMedicoes = useMemo(() => lines?.length || 0, [lines]);

  return (
    <div className="space-y-6">
      <button
        onClick={onBack}
        className="text-sm font-semibold text-slate-400 hover:text-slate-200 flex items-center gap-1.5 transition-colors"
      >
        <ChevronRight className="w-4 h-4 rotate-180" /> Voltar para o Catálogo de Rotas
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
                  onClick={() => { setCsvText(''); setError(null); setImportModalOpen(true); }}
                  className="border-white/10 text-slate-200 hover:border-slate-500"
                >
                  <Upload className="w-4 h-4 mr-1.5" /> Importar CSV
                </Button>
              )}
              <Button
                variant="outline"
                onClick={() => { window.location.href = `/api/routes/${route.id}/export`; }}
                className="border-white/10 text-slate-200 hover:border-red-500/40"
              >
                <Download className="w-4 h-4 text-red-500 mr-1.5" /> Exportar Esta Rota (CSV)
              </Button>
              {canCreate && (
                <Button
                  onClick={openCreateLine}
                  className="bg-red-600 hover:bg-red-500 text-white font-semibold shadow-lg shadow-red-600/20"
                >
                  <Plus className="w-4 h-4 mr-1.5" /> Nova Medição
                </Button>
              )}
            </div>
          ) : (
            <div className="flex gap-2 flex-wrap">
              <Button
                variant="outline"
                onClick={() => setFolderModalOpen(true)}
                className="border-white/10 text-slate-200"
              >
                <FolderPlus className="w-4 h-4 mr-1.5 text-sky-400" /> Nova Pasta
              </Button>
              <label className="inline-flex">
                <input
                  type="file"
                  multiple
                  disabled={uploadingFiles}
                  className="hidden"
                  onChange={(e) => {
                    const files = e.target.files;
                    void handleFileUpload(files);
                    e.target.value = '';
                  }}
                />
                <span className={`h-10 px-5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer shadow-lg shadow-red-600/20 transition-all ${uploadingFiles ? 'opacity-60 pointer-events-none' : ''}`}>
                  {uploadingFiles ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  {uploadingFiles ? 'Enviando...' : 'Enviar Arquivos'}
                </span>
              </label>
            </div>
          )
        }
      />

      {/* Tabs */}
      <div className="flex gap-2 border-b border-white/10 pb-3">
        <button
          onClick={() => setTab('medicoes')}
          className={`px-5 py-2 rounded-xl text-sm font-bold transition-all ${
            tab === 'medicoes'
              ? 'bg-red-500/15 text-red-400 border border-red-500/30'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
          }`}
        >
          Medições Técnicas ({totalMedicoes})
        </button>
        <button
          onClick={() => setTab('arquivos')}
          className={`px-5 py-2 rounded-xl text-sm font-bold transition-all ${
            tab === 'arquivos'
              ? 'bg-red-500/15 text-red-400 border border-red-500/30'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
          }`}
        >
          Arquivos & Documentos
        </button>
      </div>

      {tab === 'medicoes' ? (
        lines === null ? (
          <div className="p-12 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
            <div className="w-4 h-4 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
            Carregando medições...
          </div>
        ) : lines.length === 0 ? (
          <Card className="p-12 text-center text-sm text-slate-400 bg-[#0F1422]/60 border-white/10">
            <Activity className="w-10 h-10 mx-auto text-slate-600 mb-3" />
            <div className="font-semibold text-slate-300">Nenhuma medição cadastrada para esta rota.</div>
            <p className="text-xs text-slate-500 mt-1">Utilize os botões acima para cadastrar manualmente ou importar CSV.</p>
          </Card>
        ) : (
          <Card className="overflow-x-auto bg-[#0F1422] border-white/10 rounded-2xl shadow-xl">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="text-[10px] uppercase tracking-wider text-slate-400 border-b border-white/10 bg-white/[0.02]">
                  <th className="px-4 py-3.5 font-bold">Data / Trecho</th>
                  <th className="px-4 py-3.5 font-bold">Tipo Evento</th>
                  <th className="px-4 py-3.5 font-bold">Caixa POP</th>
                  <th className="px-4 py-3.5 font-bold">Tipo Cabo</th>
                  <th className="px-4 py-3.5 font-bold">Medição</th>
                  <th className="px-4 py-3.5 font-bold">Endereço / Referência</th>
                  <th className="px-4 py-3.5 font-bold">Observações</th>
                  <th className="px-4 py-3.5 text-right font-bold">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {lines.map((l) => (
                  <tr key={l.id} className="hover:bg-white/[0.03] transition-colors group">
                    <td className="px-4 py-3 font-semibold text-slate-100 whitespace-nowrap">
                      {l.stretch_name}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {getEventBadge(l.event_type)}
                    </td>
                    <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-xs font-mono border border-white/5">
                        {l.pop_box || '-'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-300 whitespace-nowrap text-xs">
                      {l.cable_type || '-'}
                    </td>
                    <td className="px-4 py-3 text-slate-200 font-mono font-medium text-xs whitespace-nowrap">
                      {l.measurement || l.cable_type || '-'}
                    </td>
                    <td className="px-4 py-3 text-slate-400 text-xs max-w-xs truncate" title={l.address || ''}>
                      {l.address ? (
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-slate-500 shrink-0" /> {l.address}
                        </span>
                      ) : '-'}
                    </td>
                    <td className="px-4 py-3 text-slate-400 text-xs max-w-xs truncate" title={l.notes || ''}>
                      {l.notes || '-'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
                        {canEdit && (
                          <button
                            onClick={() => openEditLine(l)}
                            title="Editar medição"
                            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-200 hover:bg-white/[0.08] transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            onClick={() => deleteLine(l)}
                            title="Excluir medição"
                            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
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
          </Card>
        )
      ) : (
        <>
          <div className="flex items-center gap-1.5 mb-4 text-sm flex-wrap p-2.5 bg-[#0F1422] rounded-xl border border-white/5">
            {crumbs.map((c, idx) => (
              <span key={idx} className="flex items-center gap-1.5">
                {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-500" />}
                <button
                  onClick={() => goToCrumb(idx)}
                  className={`flex items-center gap-1 transition-colors ${
                    idx === crumbs.length - 1
                      ? 'font-bold text-red-400'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {idx === 0 && <Home className="w-3.5 h-3.5" />} {c.name}
                </button>
              </span>
            ))}
          </div>

          {loadingContents ? (
            <Card className="p-12 text-center text-sm text-slate-400 animate-pulse bg-[#0F1422]/60 border-white/10">
              Carregando estrutura de pastas e arquivos...
            </Card>
          ) : folders.length === 0 && files.length === 0 ? (
            <Card className="p-12 text-center text-sm text-slate-400 bg-[#0F1422]/60 border-white/10">
              <FolderOpen className="w-10 h-10 mx-auto text-slate-600 mb-3" />
              <div className="font-semibold text-slate-300">Pasta vazia.</div>
              <p className="text-xs text-slate-500 mt-1">Crie pastas ou envie arquivos KMZ, relatórios e croquis desta rota.</p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {folders.map((f) => (
                <Card
                  key={`f-${f.id}`}
                  className="p-4 flex items-center gap-3 bg-[#0F1422] border-white/10 hover:border-red-500/40 transition-all group"
                >
                  <button onClick={() => enterFolder(f)} className="flex items-center gap-3 flex-1 min-w-0 text-left">
                    <FolderOpen className="w-8 h-8 text-sky-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-200 group-hover:text-red-400 transition-colors truncate">
                        {f.name}
                      </div>
                      <div className="text-[11px] text-slate-500">Pasta técnica</div>
                    </div>
                  </button>
                  <button
                    onClick={() => deleteFolder(f)}
                    title="Excluir pasta"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-400 hover:bg-red-500/10 opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </Card>
              ))}

              {files.map((f) => (
                <Card
                  key={`file-${f.id}`}
                  className="p-4 flex items-center gap-3 bg-[#0F1422] border-white/10 hover:border-white/20 transition-all group"
                >
                  <File className="w-8 h-8 text-slate-400 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-sm text-slate-200 truncate">{f.filename}</div>
                    <div className="text-[11px] text-slate-400">
                      {formatBytes(f.filesize)} · {f.uploaded_at || ''}
                    </div>
                  </div>
                  {(f.filename.toLowerCase().endsWith('.sor') || f.filename.toLowerCase().endsWith('.csor')) && (
                    <button
                      type="button"
                      disabled={sorLoadingId === f.id}
                      onClick={() => openSorViewer(f)}
                      title="Abrir Mini TV — Visualizador de Curva .SOR / .CSOR"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-sky-400 hover:text-sky-300 hover:bg-sky-500/15 transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {sorLoadingId === f.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Tv className="w-4 h-4" />
                      )}
                    </button>
                  )}
                  {f.filename.toLowerCase().endsWith('.pdf') && (
                    <>
                      <button
                        type="button"
                        disabled={fotonLoadingId === f.id}
                        onClick={() => analyzeRouteFoton(f)}
                        title="Gerar Parecer Técnico Fóton no portal"
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-amber-400 hover:text-amber-300 hover:bg-amber-500/15 transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        {fotonLoadingId === f.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Bot className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={subOtdrLoadingId === f.id}
                        onClick={() => analyzeRoutePdf(f)}
                        title="Analisar curva OTDR com Play"
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/15 transition-colors disabled:opacity-50"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                      </button>
                    </>
                  )}
                  <a
                    href={`/uploads/${f.filepath}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-100 hover:bg-white/[0.08] transition-colors"
                    title="Baixar arquivo"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </a>
                  <button
                    onClick={() => deleteFile(f)}
                    title="Excluir arquivo"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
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
            <Button variant="ghost" onClick={() => setLineModalOpen(false)} className="text-slate-400">
              Cancelar
            </Button>
            <Button
              onClick={submitLine}
              disabled={isSaving}
              className="bg-red-600 hover:bg-red-500 text-white font-semibold"
            >
              {isSaving ? 'Salvando...' : 'Salvar Medição'}
            </Button>
          </>
        }
      >
        {error && (
          <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
            {error}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Data da Medição / Trecho">
            <Input
              value={lineForm.stretch_name}
              onChange={(e) => setLineForm((f) => ({ ...f, stretch_name: e.target.value }))}
              placeholder="Ex: 20/10/2026 - Trecho A"
              className="bg-[#090D16] border-white/10 text-slate-100"
            />
          </Field>
          <Field label="Tipo de Evento / Ocorrência">
            <Select
              value={lineForm.event_type}
              onChange={(e) => setLineForm((f) => ({ ...f, event_type: e.target.value }))}
              className="bg-[#090D16] border-white/10 text-slate-100"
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
              className="bg-[#090D16] border-white/10 text-slate-100"
            />
          </Field>
          <Field label="Tipo de Cabo / Tecnologia">
            <Input
              value={lineForm.cable_type}
              onChange={(e) => setLineForm((f) => ({ ...f, cable_type: e.target.value }))}
              placeholder="Ex: Fibra 72 FO / HFC / Drop"
              className="bg-[#090D16] border-white/10 text-slate-100"
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Medição (Distância / Atenuação)">
              <Input
                value={lineForm.measurement}
                onChange={(e) => setLineForm((f) => ({ ...f, measurement: e.target.value }))}
                placeholder="Ex: 145 metros / -18.4 dBm / 1.8 km"
                className="bg-[#090D16] border-white/10 text-slate-100"
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Endereço / Referência no Terreno">
              <Input
                value={lineForm.address}
                onChange={(e) => setLineForm((f) => ({ ...f, address: e.target.value }))}
                placeholder="Ex: Av. Presidente Vargas, 1200 - Posto Shell"
                className="bg-[#090D16] border-white/10 text-slate-100"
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
                className="bg-[#090D16] border-white/10 text-slate-100"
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
            <Button variant="ghost" onClick={() => setImportModalOpen(false)} className="text-slate-400">
              Cancelar
            </Button>
            <Button
              onClick={submitImport}
              disabled={isSaving}
              className="bg-red-600 hover:bg-red-500 text-white font-semibold"
            >
              {isSaving ? 'Processando Importação...' : 'Importar Dados'}
            </Button>
          </>
        }
      >
        {error && (
          <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
            {error}
          </div>
        )}
        <div className="space-y-3">
          <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-xs text-slate-300">
            <div className="font-bold text-red-400 mb-1">Estrutura das Colunas (separadas por ponto-e-vírgula):</div>
            <code className="text-slate-200 block font-mono">
              Data/Trecho;Caixa POP;Tipo de Cabo;Observações;Endereço;Tipo Evento;Medição
            </code>
          </div>
          <Field label="Conteúdo CSV">
            <Textarea
              rows={8}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="20/10/2026;POP-01;Fibra 72 FO;Medição nominal;Av. Brasil, 500;RAL;180m&#10;20/10/2026;POP-02;Fibra 36 FO;Atenuação corrigida;Rua das Flores, 80;REC;-19.2 dBm"
              className="bg-[#090D16] border-white/10 text-slate-100 font-mono text-xs"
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
            <Button variant="ghost" onClick={() => setFolderModalOpen(false)} className="text-slate-400">
              Cancelar
            </Button>
            <Button onClick={submitFolder} className="bg-red-600 hover:bg-red-500 text-white font-semibold">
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
            className="bg-[#090D16] border-white/10 text-slate-100"
          />
        </Field>
      </Modal>

      <Modal
        open={showSubOtdrModal}
        onClose={() => setShowSubOtdrModal(false)}
        title={`Análise da Curva OTDR — ${subOtdrResult?.filename || ''}`}
        footer={
          <Button onClick={() => setShowSubOtdrModal(false)} className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold">
            Fechar
          </Button>
        }
      >
        {subOtdrResult && (
          <div className="space-y-4 text-xs text-slate-200 max-h-[70vh] overflow-y-auto pr-1">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2.5">
                <div className="text-[10px] text-slate-400 uppercase">Comprimento</div>
                <div className="font-bold text-white mt-0.5">{subOtdrResult.summary?.wavelength}</div>
              </div>
              <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2.5">
                <div className="text-[10px] text-slate-400 uppercase">Distância Total</div>
                <div className="font-bold text-white mt-0.5">{subOtdrResult.summary?.total_distance}</div>
              </div>
              <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2.5">
                <div className="text-[10px] text-slate-400 uppercase">Perda Total</div>
                <div className="font-bold text-white mt-0.5">{subOtdrResult.summary?.total_loss}</div>
              </div>
              <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2.5">
                <div className="text-[10px] text-slate-400 uppercase">Atenuação Média</div>
                <div className="font-bold text-white mt-0.5">{subOtdrResult.summary?.avg_attenuation}</div>
              </div>
            </div>

            <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-amber-300 uppercase text-[11px]">Possíveis Problemas de Atenuação</div>
                <button
                  type="button"
                  onClick={handleCopySubOtdrIssues}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-[11px] font-bold transition cursor-pointer"
                  title="Copiar possíveis problemas de atenuação"
                >
                  {copiedSubOtdrKey === 'issues' ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedSubOtdrKey === 'issues' ? 'Copiado!' : 'Copiar Problemas'}
                </button>
              </div>
              {(subOtdrResult.attenuation_issues || []).map((msg: string, i: number) => (
                <div key={i} className="text-amber-100">• {msg}</div>
              ))}
            </div>

            <div className="bg-sky-500/10 border border-sky-500/30 rounded-xl p-3 space-y-1.5">
              <div className="font-bold text-sky-300 uppercase text-[11px]">Pontos de Troca de Cabos</div>
              {(subOtdrResult.cable_change_points || []).map((msg: string, i: number) => (
                <div key={i} className="text-sky-100">• {msg}</div>
              ))}
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="font-bold text-slate-300 uppercase text-[11px]">
                  Tabela com as Medições do Anexo ({subOtdrResult.measurements?.length || 0} eventos)
                </div>
                {subOtdrResult.measurements?.length > 0 && (
                  <button
                    type="button"
                    onClick={handleCopySubOtdrTable}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-300 text-[11px] font-bold transition cursor-pointer"
                    title="Copiar tabela de medições para colar no Excel/planilha"
                  >
                    {copiedSubOtdrKey === 'table' ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedSubOtdrKey === 'table' ? 'Planilha copiada!' : 'Copiar Planilha'}
                  </button>
                )}
              </div>
              {subOtdrResult.measurements?.length > 0 ? (
                <div className="overflow-x-auto border border-white/10 rounded-xl">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-white/[0.05] text-slate-300 border-b border-white/10">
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
                      {subOtdrResult.measurements.map((row: any, idx: number) => (
                        <tr key={idx} className="border-b border-white/5 hover:bg-white/[0.03]">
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
                <div className="text-slate-400 italic">Nenhuma linha numérica de eventos encontrada no PDF.</div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Parecer Técnico Fóton (DWDM) */}
      <Modal
        open={showFotonModal}
        onClose={() => setShowFotonModal(false)}
        title={`Parecer Técnico Fóton — ${fotonResult?.file?.filename || ''}`}
        maxWidth="max-w-3xl"
        footer={
          <div className="flex items-center justify-between w-full gap-2 flex-wrap">
            <a
              href="https://copilot.cloud.microsoft/chat/agent/T_6504c651-e525-1267-4021-b97d5baf310e.f2b26ed8-b1b1-4acb-8b25-b6c10d5f4c01.gpt.5d3b75b3-4646-46b2-ae50-584757407e6a?lhredirected=1&es=AutoSignIn"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-bold transition"
            >
              <Bot className="w-3.5 h-3.5" />
              Abrir Fóton no Copilot
            </a>
            <div className="flex items-center gap-2">
              {(() => {
                const ev = evaluateFotonReport(fotonResult);
                if (!ev) return null;
                return (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleCopyFotonNote(ev.noteText)}
                      className="gap-1.5 text-xs"
                    >
                      {copiedFoton ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedFoton ? 'Nota Copiada!' : 'Copiar Parecer'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handlePrintFotonPdf(ev.noteText, fotonResult?.file?.filename || 'foton')}
                      className="gap-1.5 text-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Salvar PDF
                    </Button>
                  </>
                );
              })()}
              <Button onClick={() => setShowFotonModal(false)} className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold">
                Fechar
              </Button>
            </div>
          </div>
        }
      >
        {(() => {
          const ev = evaluateFotonReport(fotonResult);
          if (!ev || !fotonResult) return null;
          const badgeCls =
            ev.status === 'APROVADO'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : ev.status === 'REPROVADO'
              ? 'bg-red-500/15 border-red-500/40 text-red-300'
              : 'bg-amber-500/15 border-amber-500/40 text-amber-300';
          return (
            <div className="space-y-4 text-xs">
              <div className={`rounded-xl border p-3.5 space-y-1.5 ${badgeCls}`}>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-extrabold text-sm uppercase tracking-wide">
                    Status: {ev.status}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-black/25 text-[11px] font-bold">
                    Risco Operacional: {ev.risk}
                  </span>
                </div>
                <p className="text-xs opacity-90">{ev.viability}</p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2.5">
                  <div className="text-slate-400">Comprimento</div>
                  <div className="font-bold text-white mt-0.5">{fotonResult.data?.summary?.wavelength || '-'}</div>
                </div>
                <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2.5">
                  <div className="text-slate-400">Distância Total</div>
                  <div className="font-bold text-white mt-0.5">{fotonResult.data?.summary?.total_distance || '-'}</div>
                </div>
                <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2.5">
                  <div className="text-slate-400">Perda Total</div>
                  <div className="font-bold text-white mt-0.5">{fotonResult.data?.summary?.total_loss || '-'}</div>
                </div>
                <div className="bg-white/[0.04] border border-white/10 rounded-xl p-2.5">
                  <div className="text-slate-400">Atenuação Média</div>
                  <div className="font-bold text-white mt-0.5">{fotonResult.data?.summary?.avg_attenuation || '-'}</div>
                </div>
              </div>

              {ev.issues.length > 0 && (
                <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 space-y-1">
                  <div className="font-bold text-amber-300 uppercase text-[11px]">
                    Eventos Relevantes / Emendas Críticas ({ev.issues.length})
                  </div>
                  {ev.issues.map((msg, i) => (
                    <div key={i} className="text-amber-100">• {msg}</div>
                  ))}
                </div>
              )}

              {ev.changes.length > 0 && (
                <div className="bg-sky-500/10 border border-sky-500/30 rounded-xl p-3 space-y-1">
                  <div className="font-bold text-sky-300 uppercase text-[11px]">
                    Pontos de Reflexão / Troca de Cabo ({ev.changes.length})
                  </div>
                  {ev.changes.map((msg, i) => (
                    <div key={i} className="text-sky-100">• {msg}</div>
                  ))}
                </div>
              )}

              {ev.plan.length > 0 && (
                <div className="bg-indigo-500/10 border border-indigo-500/30 rounded-xl p-3 space-y-1">
                  <div className="font-bold text-indigo-300 uppercase text-[11px]">
                    Plano de Melhoria / Recomendações
                  </div>
                  {ev.plan.map((msg, i) => (
                    <div key={i} className="text-indigo-100">• {msg}</div>
                  ))}
                </div>
              )}

              <div className="bg-white/[0.03] border border-white/10 rounded-xl p-3">
                <div className="font-bold text-slate-300 uppercase text-[11px] mb-1.5">
                  Nota Completa do Parecer (Pronta para Copiar)
                </div>
                <pre className="whitespace-pre-wrap font-mono text-[11px] text-slate-200 leading-relaxed">
                  {ev.noteText}
                </pre>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Mini TV — Visualizador de Curva .SOR */}
      <Modal
        open={showSorModal}
        onClose={() => setShowSorModal(false)}
        title={`Mini TV (.SOR) — ${sorData?.filename || ''}`}
        maxWidth="max-w-4xl"
        footer={
          <Button onClick={() => setShowSorModal(false)} className="bg-sky-600 hover:bg-sky-500 text-white font-semibold">
            Fechar
          </Button>
        }
      >
        {sorData && (() => {
          const curve: { d: number; y: number }[] = sorData.curve || [];
          const events: any[] = sorData.events || [];
          const summary = sorData.summary || {};
          const w = 780;
          const h = 270;
          const padL = 46;
          const padR = 16;
          const padT = 18;
          const padB = 30;
          const plotW = w - padL - padR;
          const plotH = h - padT - padB;
          const maxD = Math.max(0.01, ...(curve.length ? curve.map((p) => p.d) : [1]));
          const minY = curve.length ? Math.min(...curve.map((p) => p.y)) : -40;
          const maxY = curve.length ? Math.max(...curve.map((p) => p.y)) : 0;
          const spanY = Math.max(1, maxY - minY);
          const toX = (d: number) => padL + (d / maxD) * plotW;
          const toY = (y: number) => padT + ((maxY - y) / spanY) * plotH;
          const pathD = curve
            .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${toX(p.d).toFixed(1)},${toY(p.y).toFixed(1)}`)
            .join(' ');
          const hovered = sorHoverIdx !== null && curve[sorHoverIdx] ? curve[sorHoverIdx] : null;

          return (
            <div className="space-y-4 text-xs">
              {/* Carcaça da Mini TV */}
              <div className="rounded-2xl border-2 border-slate-700 bg-[#050a14] p-3 shadow-2xl space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap px-1">
                  <div className="flex items-center gap-2 text-sky-300 font-bold">
                    <Tv className="w-4 h-4" />
                    <span>OTDR TRACE VIEWER · {summary.version || 'SR-4731'}</span>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-emerald-300 font-mono">
                    <span>λ {summary.wavelength || '-'}</span>
                    <span>Alcance: {summary.range_km || '-'}</span>
                    <span>Pulso: {summary.pulse_width_ns || '-'}</span>
                    <span>Perda: {summary.total_loss_db || '-'}</span>
                  </div>
                </div>

                {curve.length > 1 ? (
                  <div className="relative rounded-xl bg-[#02060d] border border-emerald-500/25 overflow-hidden">
                    <svg
                      viewBox={`0 0 ${w} ${h}`}
                      className="w-full h-auto block select-none"
                      onMouseMove={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const relX = ((e.clientX - rect.left) / rect.width) * w;
                        const targetD = ((relX - padL) / plotW) * maxD;
                        if (targetD < 0 || targetD > maxD) {
                          setSorHoverIdx(null);
                          return;
                        }
                        let best = 0;
                        let bestDiff = Infinity;
                        for (let i = 0; i < curve.length; i++) {
                          const diff = Math.abs(curve[i].d - targetD);
                          if (diff < bestDiff) {
                            bestDiff = diff;
                            best = i;
                          }
                        }
                        setSorHoverIdx(best);
                      }}
                      onMouseLeave={() => setSorHoverIdx(null)}
                    >
                      {/* Grade do osciloscópio */}
                      {[0, 0.25, 0.5, 0.75, 1].map((frac, i) => {
                        const gy = padT + frac * plotH;
                        const yVal = maxY - frac * spanY;
                        return (
                          <g key={`gy-${i}`}>
                            <line x1={padL} y1={gy} x2={w - padR} y2={gy} stroke="#1e293b" strokeDasharray="3 3" />
                            <text x={padL - 6} y={gy + 3} textAnchor="end" fontSize="9" fill="#64748b">
                              {yVal.toFixed(1)}
                            </text>
                          </g>
                        );
                      })}
                      {[0, 0.2, 0.4, 0.6, 0.8, 1].map((frac, i) => {
                        const gx = padL + frac * plotW;
                        const dVal = frac * maxD;
                        return (
                          <g key={`gx-${i}`}>
                            <line x1={gx} y1={padT} x2={gx} y2={h - padB} stroke="#1e293b" strokeDasharray="3 3" />
                            <text x={gx} y={h - 10} textAnchor="middle" fontSize="9" fill="#64748b">
                              {dVal.toFixed(2)} km
                            </text>
                          </g>
                        );
                      })}

                      {/* Marcadores de Eventos */}
                      {events.map((ev: any, idx: number) => {
                        const ex = toX(Number(ev.distancia_km || 0));
                        if (ex < padL || ex > w - padR) return null;
                        return (
                          <g key={`ev-${idx}`}>
                            <line x1={ex} y1={padT} x2={ex} y2={h - padB} stroke="#f59e0b" strokeOpacity="0.45" strokeDasharray="2 2" />
                            <text x={ex} y={padT + 10} textAnchor="middle" fontSize="8.5" fontWeight="bold" fill="#fbbf24">
                              #{ev.evento}
                            </text>
                          </g>
                        );
                      })}

                      {/* Curva OTDR */}
                      <path d={pathD} fill="none" stroke="#22d3ee" strokeWidth="1.8" strokeLinejoin="round" />

                      {/* Crosshair */}
                      {hovered && (
                        <g>
                          <line x1={toX(hovered.d)} y1={padT} x2={toX(hovered.d)} y2={h - padB} stroke="#38bdf8" strokeOpacity="0.6" />
                          <circle cx={toX(hovered.d)} cy={toY(hovered.y)} r="4" fill="#38bdf8" stroke="#ffffff" strokeWidth="1.5" />
                        </g>
                      )}
                    </svg>
                    {hovered && (
                      <div className="px-3 py-1.5 bg-slate-900/90 border-t border-white/10 text-[11px] font-mono text-sky-300 flex items-center justify-between">
                        <span>Cursor: {hovered.d.toFixed(3)} km</span>
                        <span>Nível relativo: {hovered.y.toFixed(2)} dB</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="py-10 text-center text-slate-400">
                    Nenhuma amostra gráfica de curva encontrada neste arquivo .SOR.
                  </div>
                )}
              </div>

              {/* Tabela de Eventos do .SOR */}
              {events.length > 0 && (
                <div className="overflow-x-auto border border-white/10 rounded-xl">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-white/[0.05] text-slate-300 border-b border-white/10">
                        <th className="py-2 px-2.5">Evento</th>
                        <th className="py-2 px-2.5">Distância</th>
                        <th className="py-2 px-2.5">Tipo</th>
                        <th className="py-2 px-2.5">Perda</th>
                        <th className="py-2 px-2.5">Refletância</th>
                        <th className="py-2 px-2.5">Atenuação</th>
                        <th className="py-2 px-2.5">Comentário</th>
                      </tr>
                    </thead>
                    <tbody>
                      {events.map((ev: any, idx: number) => (
                        <tr key={idx} className="border-b border-white/5 hover:bg-white/[0.03]">
                          <td className="py-1.5 px-2.5 font-mono font-bold text-amber-300">#{ev.evento}</td>
                          <td className="py-1.5 px-2.5 font-mono">{ev.distancia}</td>
                          <td className="py-1.5 px-2.5">{ev.tipo}</td>
                          <td className="py-1.5 px-2.5 font-mono">{ev.perda_db}</td>
                          <td className="py-1.5 px-2.5 font-mono">{ev.refletancia_db}</td>
                          <td className="py-1.5 px-2.5 font-mono">{ev.atenuacao_db_km}</td>
                          <td className="py-1.5 px-2.5 text-slate-400">{ev.comentario || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
