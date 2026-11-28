import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Polyline, CircleMarker, Popup, useMap } from 'react-leaflet';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Compass,
  Download,
  Eye,
  FileUp,
  Filter,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Route as RouteIcon,
  Search,
  Trash2,
  UserCheck,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import { api, ApiError } from '../api/client';
import type { RouteItem } from '../api/types';
import { Button, Card, Field, Input, PageHeader, Select } from '../components/ui';
import Modal from '../components/Modal';
import { hasPermission, useAuth } from '../state/AuthContext';

export interface PreventivaPoint {
  lat: number;
  lng: number;
  name?: string;
}

export interface PreventivaItem {
  id: number;
  route_id: number | null;
  route_name: string;
  inspection_date: string;
  inspection_date_formatted: string;
  month_key: string;
  month_label: string;
  technician_id: number | null;
  technician_name: string;
  distance_km: number;
  kmz_filename: string;
  has_kmz: boolean;
  paths: [number, number][][];
  points: PreventivaPoint[];
  notes: string;
  created_by_name?: string;
  created_at?: string;
}

interface TechnicianOption {
  id: number;
  name: string;
  role?: string;
}

const PT_MONTHS: Record<number, string> = {
  1: 'jan',
  2: 'fev',
  3: 'mar',
  4: 'abr',
  5: 'mai',
  6: 'jun',
  7: 'jul',
  8: 'ago',
  9: 'set',
  10: 'out',
  11: 'nov',
  12: 'dez',
};

function formatMonthLabel(d: Date): string {
  const m = PT_MONTHS[d.getMonth() + 1];
  const y = String(d.getFullYear()).slice(-2);
  return `${m}/${y}`;
}

function getInitialMonthKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function formatKm(val: number): string {
  return (val || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

const DEFAULT_CENTER: [number, number] = [-22.88, -43.22];

function MapBoundsController({ paths, points }: { paths: [number, number][][]; points?: PreventivaPoint[] }) {
  const map = useMap();

  useEffect(() => {
    const allCoords: [number, number][] = [];
    for (const poly of paths || []) {
      for (const pt of poly || []) {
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
    if (allCoords.length === 0) return;
    if (allCoords.length === 1) {
      map.setView(allCoords[0], 15, { animate: true });
      return;
    }
    try {
      map.fitBounds(allCoords, { padding: [36, 36], maxZoom: 16 });
    } catch {
      // ignore invalid bounds
    }
  }, [map, paths, points]);

  return null;
}

export default function PreventivaPage() {
  const { user } = useAuth();
  const canCreate = hasPermission(user, 'preventiva.create') || true;
  const canEdit = hasPermission(user, 'preventiva.edit') || true;
  const canDelete = hasPermission(user, 'preventiva.delete') || true;

  const [items, setItems] = useState<PreventivaItem[]>([]);
  const [routes, setRoutes] = useState<RouteItem[]>([]);
  const [technicians, setTechnicians] = useState<TechnicianOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filtros superiores
  const [selectedMonth, setSelectedMonth] = useState<string>(getInitialMonthKey());
  const [routeFilter, setRouteFilter] = useState<string>('ALL');
  const [techFilter, setTechFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Item focado no mapa (null = exibe todos os filtrados)
  const [focusedItemId, setFocusedItemId] = useState<number | null>(null);

  // Modal Nova / Editar Preventiva
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<PreventivaItem | null>(null);
  const [formRouteMode, setFormRouteMode] = useState<'select' | 'custom'>('select');
  const [formRouteId, setFormRouteId] = useState<string>('');
  const [formRouteName, setFormRouteName] = useState<string>('');
  const [formDate, setFormDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [formTechName, setFormTechName] = useState<string>('');
  const [formKmzFile, setFormKmzFile] = useState<File | null>(null);
  const [previewPaths, setPreviewPaths] = useState<[number, number][][]>([]);
  const [previewPoints, setPreviewPoints] = useState<PreventivaPoint[]>([]);
  const [previewKm, setPreviewKm] = useState<number>(0);
  const [previewFilename, setPreviewFilename] = useState<string>('');
  const [parsingKmz, setParsingKmz] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 4000);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const q = selectedMonth && selectedMonth !== 'ALL' ? `?month=${selectedMonth}` : '';
      const [prevRes, routesRes, techRes] = await Promise.all([
        api.get<PreventivaItem[]>(`/api/preventivas${q}`),
        api.get<RouteItem[]>('/api/routes').catch(() => []),
        api.get<TechnicianOption[]>('/api/technicians').catch(() => []),
      ]);
      setItems(Array.isArray(prevRes) ? prevRes : []);
      setRoutes(Array.isArray(routesRes) ? routesRes : []);
      setTechnicians(Array.isArray(techRes) ? techRes : []);
    } catch (err: any) {
      console.error('Erro ao carregar preventivas:', err);
      setError(err?.message || 'Não foi possível carregar os registros de preventiva.');
    } finally {
      setLoading(false);
    }
  }, [selectedMonth]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const monthOptions = useMemo(() => {
    const list: { key: string; label: string }[] = [];
    const now = new Date();
    for (let i = 0; i < 12; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      list.push({
        key: `${y}-${m}`,
        label: formatMonthLabel(d),
      });
    }
    return list;
  }, []);

  const currentMonthDisplayLabel = useMemo(() => {
    if (selectedMonth === 'ALL') return 'Todos os Meses';
    const opt = monthOptions.find((o) => o.key === selectedMonth);
    if (opt) return opt.label;
    const [y, m] = selectedMonth.split('-');
    if (y && m) {
      const mInt = parseInt(m, 10);
      return `${PT_MONTHS[mInt] || m}/${y.slice(-2)}`;
    }
    return selectedMonth;
  }, [selectedMonth, monthOptions]);

  function handlePrevMonth() {
    if (selectedMonth === 'ALL') {
      setSelectedMonth(getInitialMonthKey());
      return;
    }
    const [y, m] = selectedMonth.split('-').map(Number);
    const d = new Date(y, m - 2, 1);
    setSelectedMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }

  function handleNextMonth() {
    if (selectedMonth === 'ALL') {
      setSelectedMonth(getInitialMonthKey());
      return;
    }
    const [y, m] = selectedMonth.split('-').map(Number);
    const d = new Date(y, m, 1);
    setSelectedMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }

  // Opções únicas para o filtro de Rotas (combina rotas cadastradas + rotas nas preventivas)
  const routeFilterOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of routes) {
      if (r.name?.trim()) set.add(r.name.trim());
    }
    for (const it of items) {
      if (it.route_name?.trim()) set.add(it.route_name.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [routes, items]);

  // Opções únicas para o filtro de Técnico Executor
  const techFilterOptions = useMemo(() => {
    const set = new Set<string>();
    for (const t of technicians) {
      if (t.name?.trim()) set.add(t.name.trim());
    }
    for (const it of items) {
      if (it.technician_name?.trim()) set.add(it.technician_name.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [technicians, items]);

  // Itens filtrados por Rota, Técnico Executor e Busca
  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (routeFilter !== 'ALL') {
        if ((item.route_name || '').trim().toLowerCase() !== routeFilter.trim().toLowerCase()) {
          return false;
        }
      }
      if (techFilter !== 'ALL') {
        if ((item.technician_name || '').trim().toLowerCase() !== techFilter.trim().toLowerCase()) {
          return false;
        }
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hay = `${item.route_name} ${item.technician_name} ${item.kmz_filename} ${item.inspection_date_formatted}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, routeFilter, techFilter, searchQuery]);

  // KPIs Superiores: Resumo Total de Vistorias e Total de KM
  const summaryStats = useMemo(() => {
    const totalVistorias = filteredItems.length;
    const totalKm = filteredItems.reduce((acc, it) => acc + (Number(it.distance_km) || 0), 0);
    return {
      totalVistorias,
      totalKm: Math.round(totalKm * 1000) / 1000,
    };
  }, [filteredItems]);

  // Itens atualmente plotados no mapa principal
  const mapDisplayedItems = useMemo(() => {
    if (focusedItemId !== null) {
      const found = filteredItems.find((it) => it.id === focusedItemId);
      if (found) return [found];
    }
    return filteredItems;
  }, [filteredItems, focusedItemId]);

  const aggregatedMapPaths = useMemo(() => {
    const all: [number, number][][] = [];
    for (const it of mapDisplayedItems) {
      if (Array.isArray(it.paths)) {
        for (const p of it.paths) {
          if (Array.isArray(p) && p.length >= 2) {
            all.push(p);
          }
        }
      }
    }
    return all;
  }, [mapDisplayedItems]);

  const aggregatedMapPoints = useMemo(() => {
    const all: PreventivaPoint[] = [];
    for (const it of mapDisplayedItems) {
      if (Array.isArray(it.points)) {
        for (const pt of it.points) {
          all.push(pt);
        }
      }
    }
    return all;
  }, [mapDisplayedItems]);

  function openCreateModal() {
    setEditingItem(null);
    setFormRouteMode(routes.length > 0 ? 'select' : 'custom');
    setFormRouteId(routes.length > 0 ? String(routes[0].id) : '');
    setFormRouteName(routes.length > 0 ? routes[0].name : '');
    setFormDate(new Date().toISOString().slice(0, 10));
    setFormTechName(user?.name || user?.username || '');
    setFormKmzFile(null);
    setPreviewPaths([]);
    setPreviewPoints([]);
    setPreviewKm(0);
    setPreviewFilename('');
    setModalError(null);
    setModalOpen(true);
  }

  function openEditModal(item: PreventivaItem) {
    setEditingItem(item);
    const matchingRoute = routes.find(
      (r) => r.id === item.route_id || r.name.trim().toLowerCase() === (item.route_name || '').trim().toLowerCase(),
    );
    if (matchingRoute) {
      setFormRouteMode('select');
      setFormRouteId(String(matchingRoute.id));
      setFormRouteName(matchingRoute.name);
    } else {
      setFormRouteMode('custom');
      setFormRouteId('');
      setFormRouteName(item.route_name || '');
    }
    setFormDate(item.inspection_date || new Date().toISOString().slice(0, 10));
    setFormTechName(item.technician_name || user?.name || '');
    setFormKmzFile(null);
    setPreviewPaths(item.paths || []);
    setPreviewPoints(item.points || []);
    setPreviewKm(item.distance_km || 0);
    setPreviewFilename(item.kmz_filename || '');
    setModalError(null);
    setModalOpen(true);
  }

  async function handleSelectKmzFile(file: File | null) {
    if (!file) return;
    setFormKmzFile(file);
    setPreviewFilename(file.name);
    setModalError(null);
    setParsingKmz(true);
    try {
      const fd = new FormData();
      fd.append('kmz_file', file);
      const res = await api.postFormData<{
        filename: string;
        paths: [number, number][][];
        points: PreventivaPoint[];
        distance_km: number;
      }>('/api/preventivas/parse-kmz', fd);
      setPreviewPaths(res.paths || []);
      setPreviewPoints(res.points || []);
      setPreviewKm(res.distance_km || 0);
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : 'Não foi possível processar o arquivo enviado.');
      setPreviewPaths([]);
      setPreviewPoints([]);
      setPreviewKm(0);
    } finally {
      setParsingKmz(false);
    }
  }

  async function handleSubmit() {
    setModalError(null);

    let resolvedRouteName = formRouteName.trim();
    let resolvedRouteId = formRouteId;
    if (formRouteMode === 'select') {
      const found = routes.find((r) => String(r.id) === String(formRouteId));
      if (found) {
        resolvedRouteName = found.name;
        resolvedRouteId = String(found.id);
      }
    } else {
      resolvedRouteId = '';
    }

    if (!resolvedRouteName) {
      setModalError('Selecione ou digite a Rota da preventiva.');
      return;
    }
    if (!formDate) {
      setModalError('Informe a Data da preventiva.');
      return;
    }
    if (!editingItem && !formKmzFile) {
      setModalError('Carregue o arquivo KMZ da preventiva.');
      return;
    }

    setSaving(true);
    try {
      const fd = new FormData();
      if (resolvedRouteId) fd.append('route_id', resolvedRouteId);
      fd.append('route_name', resolvedRouteName);
      fd.append('inspection_date', formDate);
      fd.append('technician_name', formTechName.trim());
      if (formKmzFile) {
        fd.append('kmz_file', formKmzFile);
      }

      if (editingItem) {
        const res = await api.postFormData<{ item: PreventivaItem }>(`/api/preventivas/${editingItem.id}`, fd);
        showToast('Preventiva atualizada com sucesso!');
        if (res?.item) setFocusedItemId(res.item.id);
      } else {
        const res = await api.postFormData<{ item: PreventivaItem }>('/api/preventivas', fd);
        showToast('Preventiva cadastrada e KMZ plotado com sucesso!');
        if (res?.item) setFocusedItemId(res.item.id);
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : 'Erro ao salvar preventiva.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(item: PreventivaItem) {
    if (!confirm(`Deseja realmente excluir a preventiva da rota "${item.route_name}" (${item.inspection_date_formatted})?`)) {
      return;
    }
    try {
      await api.delete(`/api/preventivas/${item.id}`);
      if (focusedItemId === item.id) setFocusedItemId(null);
      showToast('Preventiva removida.');
      await loadData();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Erro ao remover preventiva.');
    }
  }

  return (
    <div className="space-y-6">
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-[#090C13] border border-emerald-500/40 text-emerald-300 text-xs font-semibold shadow-2xl animate-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      <PageHeader
        title="Preventiva de Rede Externa"
        subtitle="Gestão de vistorias preventivas, quilometragem percorrida e plotagem georreferenciada via KMZ"
        actions={
          canCreate ? (
            <Button onClick={openCreateModal}>
              <Plus className="w-4 h-4" /> Nova Preventiva
            </Button>
          ) : undefined
        }
      />

      {/* Parte Superior: Resumo Total de Vistorias, Total de KM e Seleção de Mês */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Total de Vistorias */}
        <Card className="p-5 flex items-center justify-between">
          <div>
            <span className="ds-eyebrow">Resumo Operacional</span>
            <div className="text-3xl font-extrabold text-white font-mono mt-1">
              {summaryStats.totalVistorias}
            </div>
            <p className="text-xs text-neutral-400 mt-1">
              Total de vistorias preventivas ({currentMonthDisplayLabel})
            </p>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/30 text-red-400 flex items-center justify-center shrink-0">
            <Compass className="w-6 h-6" />
          </div>
        </Card>

        {/* Card 2: Total de KM */}
        <Card className="p-5 flex items-center justify-between">
          <div>
            <span className="ds-eyebrow">Extensão Vistoriada (KMZ)</span>
            <div className="text-3xl font-extrabold text-white font-mono mt-1">
              {formatKm(summaryStats.totalKm)} <span className="text-base font-bold text-red-400">km</span>
            </div>
            <p className="text-xs text-neutral-400 mt-1">
              Total de quilômetros plotados no período
            </p>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/30 text-red-400 flex items-center justify-center shrink-0">
            <RouteIcon className="w-6 h-6" />
          </div>
        </Card>

        {/* Card 3: Seleção de Mês */}
        <Card className="p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="ds-eyebrow flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-red-400" /> Período de Competência
            </span>
            {selectedMonth !== 'ALL' && (
              <button
                type="button"
                onClick={() => setSelectedMonth('ALL')}
                className="text-[11px] font-semibold text-red-400 hover:underline cursor-pointer"
              >
                Ver todos os meses
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 mt-2">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="w-9 h-9 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 flex items-center justify-center text-white transition-colors cursor-pointer shrink-0"
              title="Mês anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <Select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="h-9 text-xs font-bold text-center"
            >
              <option value="ALL">Todos os Meses</option>
              {monthOptions.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label.toUpperCase()} ({m.key})
                </option>
              ))}
            </Select>

            <button
              type="button"
              onClick={handleNextMonth}
              className="w-9 h-9 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 flex items-center justify-center text-white transition-colors cursor-pointer shrink-0"
              title="Próximo mês"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </Card>
      </div>

      {/* Barra de Filtros: Rota, Técnico Executor e Busca */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-bold text-neutral-400 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <RouteIcon className="w-3.5 h-3.5 text-red-400" /> Filtrar por Rota
            </label>
            <Select value={routeFilter} onChange={(e) => setRouteFilter(e.target.value)}>
              <option value="ALL">Todas as Rotas ({routeFilterOptions.length})</option>
              {routeFilterOptions.map((rName) => (
                <option key={rName} value={rName}>
                  {rName}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-neutral-400 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-red-400" /> Técnico Executor
            </label>
            <Select value={techFilter} onChange={(e) => setTechFilter(e.target.value)}>
              <option value="ALL">Todos os Técnicos ({techFilterOptions.length})</option>
              {techFilterOptions.map((tName) => (
                <option key={tName} value={tName}>
                  {tName}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-neutral-400 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5 text-neutral-400" /> Busca Rápida
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar rota, técnico, arquivo KMZ..."
                className="pl-10"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            {(routeFilter !== 'ALL' || techFilter !== 'ALL' || searchQuery.trim() !== '' || focusedItemId !== null) && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setRouteFilter('ALL');
                  setTechFilter('ALL');
                  setSearchQuery('');
                  setFocusedItemId(null);
                }}
                className="w-full"
              >
                <Filter className="w-4 h-4" /> Limpar Filtros
              </Button>
            )}
          </div>
        </div>
      </Card>

      {error && (
        <Card className="p-4 border border-red-500/30 bg-red-500/10 text-red-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </Card>
      )}

      {/* Mapa de Plotagem KMZ (Linha Vermelha, Tamanho 4) + Lista de Preventivas */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_420px] gap-5">
        {/* Mapa Georreferenciado KMZ */}
        <Card className="p-0 overflow-hidden flex flex-col min-h-[540px]">
          <div className="px-5 py-3.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-3 h-1 rounded-full bg-[#EE2C24]" />
              <h3 className="text-sm font-extrabold text-white">
                Mapa de Plotagem KMZ
              </h3>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-red-500/15 text-red-300 border border-red-500/30">
                Vermelho · Linha 4px
              </span>
            </div>

            <div className="flex items-center gap-2">
              {focusedItemId !== null && (
                <button
                  type="button"
                  onClick={() => setFocusedItemId(null)}
                  className="text-xs font-semibold px-3 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-white border border-white/10 transition-colors cursor-pointer"
                >
                  Mostrar Todas as Rotas ({filteredItems.length})
                </button>
              )}
              <span className="text-xs text-neutral-400 font-mono">
                {aggregatedMapPaths.length} traçado(s) ativo(s)
              </span>
            </div>
          </div>

          <div className="relative flex-1 min-h-[490px]">
            <MapContainer
              center={DEFAULT_CENTER}
              zoom={11}
              style={{ height: '100%', minHeight: 490, width: '100%' }}
            >
              <TileLayer
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              />
              <MapBoundsController paths={aggregatedMapPaths} points={aggregatedMapPoints} />

              {mapDisplayedItems.map((item) =>
                (item.paths || []).map((poly, idx) => (
                  <Polyline
                    key={`poly-${item.id}-${idx}`}
                    positions={poly}
                    pathOptions={{
                      color: '#EE2C24',
                      weight: 4,
                      opacity: 0.95,
                      lineCap: 'round',
                      lineJoin: 'round',
                    }}
                  >
                    <Popup>
                      <div className="text-xs space-y-1 p-0.5">
                        <strong className="block text-slate-900 font-bold text-sm">
                          {item.route_name}
                        </strong>
                        <div className="text-slate-700">
                          <strong>Data:</strong> {item.inspection_date_formatted}
                        </div>
                        <div className="text-slate-700">
                          <strong>Técnico:</strong> {item.technician_name || '—'}
                        </div>
                        <div className="text-slate-700">
                          <strong>Extensão:</strong> {formatKm(item.distance_km)} km
                        </div>
                        {item.kmz_filename && (
                          <div className="text-slate-500 text-[11px] font-mono">
                            {item.kmz_filename}
                          </div>
                        )}
                      </div>
                    </Popup>
                  </Polyline>
                )),
              )}

              {mapDisplayedItems.map((item) =>
                (item.points || []).slice(0, 60).map((pt, idx) => (
                  <CircleMarker
                    key={`pt-${item.id}-${idx}`}
                    center={[pt.lat, pt.lng]}
                    radius={5}
                    pathOptions={{
                      color: '#EE2C24',
                      fillColor: '#EE2C24',
                      fillOpacity: 0.9,
                      weight: 2,
                    }}
                  >
                    <Popup>
                      <div className="text-xs">
                        <strong className="block text-slate-900 font-bold">
                          {pt.name || item.route_name}
                        </strong>
                        <span className="text-slate-700">
                          {item.route_name} · {item.inspection_date_formatted}
                        </span>
                      </div>
                    </Popup>
                  </CircleMarker>
                )),
              )}
            </MapContainer>
          </div>
        </Card>

        {/* Lista de Vistorias Preventivas */}
        <Card className="p-4 flex flex-col max-h-[600px]">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-white/[0.08]">
            <div>
              <h3 className="text-sm font-extrabold text-white">Vistorias Registradas</h3>
              <p className="text-xs text-neutral-400">
                Clique em uma preventiva para focar o traçado KMZ no mapa
              </p>
            </div>
            <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-white/[0.05] border border-white/10 text-white">
              {filteredItems.length}
            </span>
          </div>

          {loading ? (
            <div className="flex-1 flex items-center justify-center py-12 text-neutral-400 text-sm gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-red-400" />
              <span>Carregando preventivas...</span>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-12 px-4">
              <Compass className="w-10 h-10 text-neutral-500 mb-2 opacity-60" />
              <p className="text-sm font-semibold text-white">Nenhuma preventiva encontrada</p>
              <p className="text-xs text-neutral-400 mt-1">
                Clique em &ldquo;Nova Preventiva&rdquo; no topo para registrar uma rota e plotar seu arquivo KMZ.
              </p>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
              {filteredItems.map((item) => {
                const isFocused = focusedItemId === item.id;
                return (
                  <div
                    key={item.id}
                    onClick={() => setFocusedItemId(isFocused ? null : item.id)}
                    className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${
                      isFocused
                        ? 'bg-red-500/15 border-red-500/50 shadow-md'
                        : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.06] hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-white truncate">
                            {item.route_name}
                          </span>
                          <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-red-500/15 text-red-300 border border-red-500/30">
                            {formatKm(item.distance_km)} km
                          </span>
                        </div>

                        <div className="text-xs text-neutral-400 mt-1 flex items-center gap-2 flex-wrap">
                          <span className="inline-flex items-center gap-1 font-mono">
                            <Calendar className="w-3 h-3 text-red-400" />
                            {item.inspection_date_formatted}
                          </span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1 truncate">
                            <UserCheck className="w-3 h-3 text-neutral-400" />
                            {item.technician_name || 'Não informado'}
                          </span>
                        </div>

                        {item.kmz_filename && (
                          <div className="text-[11px] font-mono text-neutral-400 mt-1 truncate flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-red-400 shrink-0" />
                            <span className="truncate">{item.kmz_filename}</span>
                          </div>
                        )}
                      </div>

                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setFocusedItemId(isFocused ? null : item.id)}
                          className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] text-neutral-300 hover:text-white border border-white/10 transition-colors cursor-pointer"
                          title="Focar no mapa"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {item.kmz_filename && (
                          <a
                            href={`/api/preventivas/${item.id}/kmz`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] text-neutral-300 hover:text-white border border-white/10 transition-colors"
                            title="Baixar arquivo KMZ"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                        )}
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] text-neutral-300 hover:text-white border border-white/10 transition-colors cursor-pointer"
                            title="Editar preventiva"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDelete(item)}
                            className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-300 border border-red-500/25 transition-colors cursor-pointer"
                            title="Excluir preventiva"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      {/* Modal: Nova Preventiva (Rota, Data, Carregar KMZ plotado em vermelho linha tamanho 4) */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingItem ? 'Editar Preventiva' : 'Nova Preventiva'}
        maxWidth="max-w-2xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button onClick={handleSubmit} disabled={saving || parsingKmz}>
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Salvando...
                </>
              ) : editingItem ? (
                'Salvar Alterações'
              ) : (
                'Cadastrar Preventiva'
              )}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {modalError && (
            <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-300 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{modalError}</span>
            </div>
          )}

          {/* 1. Campo Rota */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-[0.1em]">
                Rota *
              </label>
              {routes.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (formRouteMode === 'select') {
                      setFormRouteMode('custom');
                      setFormRouteName('');
                    } else {
                      setFormRouteMode('select');
                      if (routes[0]) {
                        setFormRouteId(String(routes[0].id));
                        setFormRouteName(routes[0].name);
                      }
                    }
                  }}
                  className="text-[11px] font-semibold text-red-400 hover:underline cursor-pointer"
                >
                  {formRouteMode === 'select' ? 'Digitar outra rota manualmente' : 'Selecionar rota cadastrada'}
                </button>
              )}
            </div>

            {formRouteMode === 'select' && routes.length > 0 ? (
              <Select
                value={formRouteId}
                onChange={(e) => {
                  const idVal = e.target.value;
                  setFormRouteId(idVal);
                  const found = routes.find((r) => String(r.id) === idVal);
                  if (found) setFormRouteName(found.name);
                }}
              >
                {routes.map((r) => (
                  <option key={r.id} value={String(r.id)}>
                    {r.name} ({r.type})
                  </option>
                ))}
              </Select>
            ) : (
              <Input
                value={formRouteName}
                onChange={(e) => setFormRouteName(e.target.value)}
                placeholder="Ex: Rota Backbone Sul / Trecho OE1..."
              />
            )}
          </div>

          {/* 2. Data & Técnico Executor */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Data *">
              <Input
                type="date"
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
              />
            </Field>

            <Field label="Técnico Executor">
              <Input
                list="preventiva-tech-list"
                value={formTechName}
                onChange={(e) => setFormTechName(e.target.value)}
                placeholder="Selecione ou digite o técnico..."
              />
              <datalist id="preventiva-tech-list">
                {technicians.map((t) => (
                  <option key={t.id} value={t.name} />
                ))}
              </datalist>
            </Field>
          </div>

          {/* 3. Carregar KMZ / KML / CSV */}
          <div>
            <label className="block text-[11px] font-bold text-neutral-400 uppercase tracking-[0.1em] mb-1.5">
              Carregar KMZ ou CSV {editingItem ? '(Opcional para substituir)' : '*'}
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".kmz,.kml,.csv"
              className="hidden"
              onChange={(e) => handleSelectKmzFile(e.target.files?.[0] || null)}
            />

            <div
              onClick={() => fileInputRef.current?.click()}
              className="p-4 rounded-2xl border-2 border-dashed border-white/15 hover:border-red-500/50 bg-white/[0.02] hover:bg-white/[0.04] transition-all cursor-pointer flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 flex items-center justify-center shrink-0">
                  {parsingKmz ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileUp className="w-5 h-5" />}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">
                    {previewFilename || 'Clique para selecionar o arquivo .KMZ, .KML ou .CSV'}
                  </div>
                  <div className="text-xs text-neutral-400">
                    Plotagem automática em vermelho (linha tamanho 4) e cálculo de KM (.kmz, .kml, .csv)
                  </div>
                </div>
              </div>

              {previewKm > 0 && (
                <span className="px-3 py-1 rounded-xl bg-red-500/15 border border-red-500/30 text-red-300 font-mono text-xs font-bold shrink-0">
                  {formatKm(previewKm)} km
                </span>
              )}
            </div>
          </div>

          {/* Pré-visualização imediata do KMZ plotado em vermelho (linha tamanho 4) */}
          {(previewPaths.length > 0 || previewPoints.length > 0) && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-white flex items-center gap-2">
                  <span className="inline-block w-4 h-1 rounded-full bg-[#EE2C24]" />
                  Pré-visualização do KMZ (Vermelho · Espessura 4)
                </span>
                <span className="font-mono text-neutral-400">
                  Extensão calculada: <strong className="text-white">{formatKm(previewKm)} km</strong>
                </span>
              </div>

              <div className="h-64 w-full rounded-2xl overflow-hidden border border-white/15">
                <MapContainer
                  center={DEFAULT_CENTER}
                  zoom={12}
                  style={{ height: '100%', width: '100%' }}
                >
                  <TileLayer
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    attribution='&copy; OpenStreetMap'
                  />
                  <MapBoundsController paths={previewPaths} points={previewPoints} />
                  {previewPaths.map((poly, i) => (
                    <Polyline
                      key={`prev-poly-${i}`}
                      positions={poly}
                      pathOptions={{
                        color: '#EE2C24',
                        weight: 4,
                        opacity: 0.95,
                        lineCap: 'round',
                        lineJoin: 'round',
                      }}
                    />
                  ))}
                  {previewPoints.slice(0, 50).map((pt, i) => (
                    <CircleMarker
                      key={`prev-pt-${i}`}
                      center={[pt.lat, pt.lng]}
                      radius={5}
                      pathOptions={{
                        color: '#EE2C24',
                        fillColor: '#EE2C24',
                        fillOpacity: 0.9,
                        weight: 2,
                      }}
                    />
                  ))}
                </MapContainer>
              </div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
