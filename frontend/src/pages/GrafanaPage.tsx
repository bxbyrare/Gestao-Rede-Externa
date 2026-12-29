import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  Layers,
  LayoutGrid,
  Link2,
  MapPin,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Ticket,
  Unlink,
  Upload,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import GrafanaSgoSlideButton from '../components/GrafanaSgoSlideButton';
import TicketPhotosSection, { type TicketPhoto } from '../components/TicketPhotosSection';
import { isColaboradorClaro, isCoordenadorOuSupervisorClaro, useAuth } from '../state/AuthContext';
import { formatAreaSummary } from '../utils/areaSummary';

interface SyncMeta {
  last_sync_at: string | null;
  last_sync_by?: string | null;
  status: string;
  error: string | null;
  interval_seconds: number;
  seconds_to_next: number;
  manual_override_active?: boolean;
  manual_updated_at?: string | null;
  manual_updated_by?: string | null;
  github_last_changed_at?: string | null;
  github_stale_minutes?: number;
  github_is_stale?: boolean;
}

interface RegionalTotals {
  ral: number;
  rec: number;
  qualidade: number;
}

interface CfSummary {
  cf: string;
  label: string;
  regional: 'ES' | 'INTERIOR' | 'CAPITAL';
  ral: number;
  rec: number;
  qualidade: number;
  ral_classified?: number;
  ral_notes?: number;
  rec_classified?: number;
  rec_notes?: number;
  status_counts?: Record<string, number>;
  new_ral: number;
  new_rec: number;
  new_qualidade: number;
  overdue_ral: number;
  overdue_rec: number;
}

interface NewFeedItem {
  id: number;
  ticket_number: string;
  ticket_type: 'RAL' | 'REC';
  cf: string;
  regional: string;
  designation: string;
  cliente: string;
  tipo_ral: string;
  is_qualidade: boolean;
  abertura_raw: string;
  sla_status: string;
  sla_label: string;
}

interface TicketNote {
  id: number;
  content: string;
  author_user_id: number | null;
  author_name: string;
  created_at: string;
  updated_at: string;
}

interface GrafanaTicket {
  id: number;
  ticket_key: string;
  ticket_type: 'RAL' | 'REC';
  ticket_number: string;
  cf: string;
  cf_label: string;
  regional: string;
  cf_exec_raw: string;
  designation: string;
  tipo_ral: string;
  is_qualidade: boolean;
  cliente: string;
  anorm: string;
  abertura_raw: string;
  abertura_iso: string | null;
  duracao_raw: string;
  resp_code?: string;
  tecnico_csv?: string;
  anatel?: string;
  prejuizo?: string;
  status_andamento: string;
  responsible_user_id: number | null;
  responsible_name: string;
  responsibles?: { tech_id: number | null; user_id: number | null; name: string }[];
  distancia?: string;
  referencia?: string;
  endereco?: string;
  infra_acionada?: boolean;
  infra_acionada_at?: string | null;
  infra_wfc_number?: string;
  is_new: boolean;
  notes: TicketNote[];
  photos?: TicketPhoto[];
  sla_hours: number;
  sla_status: 'ok' | 'overdue' | 'unknown';
  sla_label: string;
  sla_whatsapp: string;
  sla_delta_minutes: number;
}

interface ClearedTicket {
  id: number;
  ticket_type: 'RAL' | 'REC';
  ticket_number: string;
  cf: string;
  regional: string;
  designation: string;
  tipo_ral: string;
  is_qualidade: boolean;
  cliente: string;
  abertura_raw: string;
  status_andamento: string;
  responsible_name: string;
  distancia?: string;
  referencia?: string;
  endereco?: string;
  photos?: TicketPhoto[];
  notes: TicketNote[];
  cleared_at: string;
}

interface PersonOption {
  key: string;
  tech_id: number | null;
  user_id: number | null;
  name: string;
  username: string;
  role: string;
  company: string;
  area?: string;
}

interface RalTimelineItem {
  ticket_type?: 'RAL' | 'REC';
  ticket_number: string;
  cf: string;
  regional: 'ES' | 'INTERIOR' | 'CAPITAL';
  designation: string;
  cliente?: string;
  abertura_raw: string;
  elapsed_minutes: number | null;
}

interface LinkedEvent {
  id: number;
  title: string;
  created_by: string;
  created_at: string;
  ticket_ids: number[];
  ticket_keys: string[];
}

type QueueType = 'RAL' | 'REC' | 'QUALIDADE';
type SortField = 'classification' | 'abertura' | 'cliente';

interface StatusStyleConfig {
  label: string;
  bgHex: string;
  textHex: string;
  borderHex: string;
  isUnclassified?: boolean;
}

const STATUS_STYLES: Record<string, StatusStyleConfig> = {
  'Equipe acionada': {
    label: 'EQUIPE ACIONADA',
    bgHex: '#5B9BD5',
    textHex: '#FFFFFF',
    borderHex: '#4A89C4',
  },
  'Transferir': {
    label: 'TRANSFERIR',
    bgHex: '#CCC1DA',
    textHex: '#1E1B2E',
    borderHex: '#B5A6C9',
  },
  'Falha concorrente': {
    label: 'FALHA CONCORRENTE',
    bgHex: '#F8CBAD',
    textHex: '#2C1810',
    borderHex: '#E8B28F',
  },
  'Validação': {
    label: 'VALIDAÇÃO',
    bgHex: '#FFFF00',
    textHex: '#141400',
    borderHex: '#D9D900',
  },
  'Conjunta': {
    label: 'CONJUNTA',
    bgHex: '#F79646',
    textHex: '#1F1206',
    borderHex: '#E07F2E',
  },
  'Área de Risco': {
    label: 'ÁREA DE RISCO',
    bgHex: '#FF0000',
    textHex: '#FFFFFF',
    borderHex: '#D40000',
  },
  'Pendencia Encerramento': {
    label: 'PEND. ENCERRAMENTO',
    bgHex: '#C4D79B',
    textHex: '#18220D',
    borderHex: '#A9C176',
  },
  'Pend. Encerramento': {
    label: 'PEND. ENCERRAMENTO',
    bgHex: '#C4D79B',
    textHex: '#18220D',
    borderHex: '#A9C176',
  },
  'Acesso': {
    label: 'ACESSO',
    bgHex: '#808080',
    textHex: '#FFFFFF',
    borderHex: '#6B6B6B',
  },
  'Indisp. Técnica': {
    label: 'INDISP. TÉCNICA',
    bgHex: '#C00000',
    textHex: '#FFFFFF',
    borderHex: '#990000',
  },
  'Capex': {
    label: 'CAPEX',
    bgHex: '#00B0F0',
    textHex: '#082F49',
    borderHex: '#0284C7',
  },
  'Sem classificação': {
    label: 'Sem classificação',
    bgHex: '#1E222A',
    textHex: '#F8FAFC',
    borderHex: '#CBD5E1',
    isUnclassified: true,
  },
};

const ALL_STATUSES = [
  'Equipe acionada',
  'Transferir',
  'Falha concorrente',
  'Validação',
  'Conjunta',
  'Área de Risco',
  'Pendencia Encerramento',
  'Acesso',
  'Indisp. Técnica',
  'Sem classificação',
];

function getStatusBadgeInlineStyle(st: StatusStyleConfig): CSSProperties {
  return {
    '--status-bg': st.bgHex,
    '--status-fg': st.textHex,
    '--status-border': st.borderHex,
    backgroundColor: st.bgHex,
    color: st.textHex,
    borderColor: st.borderHex,
  } as CSSProperties;
}

function formatCountdown(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function GrafanaCountdownBadge({
  syncSeconds,
  syncTick,
  onRefresh,
}: {
  syncSeconds: number;
  syncTick: number;
  onRefresh: () => void;
}) {
  const [sec, setSec] = useState(syncSeconds > 0 ? syncSeconds : 300);
  const onRefreshRef = useRef(onRefresh);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    setSec(syncSeconds > 0 ? syncSeconds : 300);
  }, [syncSeconds, syncTick]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSec((prev) => {
        if (prev <= 1) {
          window.setTimeout(() => onRefreshRef.current(), 0);
          return 300;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <span>
      Próxima em <strong className="font-mono text-slate-900">{formatCountdown(sec)}</strong>
    </span>
  );
}

function getCountTone(count: number, type: QueueType): string {
  if (count === 0) return 'bg-white/[0.03] border-white/5 text-slate-500';
  if (type === 'QUALIDADE') {
    return count >= 5
      ? 'bg-violet-500/20 border-violet-400/40 text-violet-200'
      : 'bg-violet-500/10 border-violet-500/25 text-violet-300';
  }
  if (count >= 10) return 'bg-[#e20613]/20 border-[#e20613]/45 text-red-200';
  if (count >= 5) return 'bg-amber-500/18 border-amber-400/40 text-amber-200';
  return 'bg-emerald-500/14 border-emerald-500/30 text-emerald-300';
}

export default function GrafanaPage() {
  const { user: currentUser } = useAuth();
  const myAreasStorageKey = useMemo(() => {
    const uid = currentUser?.id ?? currentUser?.username ?? 'anon';
    return `grafana_my_areas_${uid}`;
  }, [currentUser?.id, currentUser?.username]);
  const myAreasActiveKey = useMemo(() => `${myAreasStorageKey}_active`, [myAreasStorageKey]);

  const [myAreas, setMyAreas] = useState<string[]>([]);
  const [headerCollapsed, setHeaderCollapsed] = useState<boolean>(true);
  function toggleHeaderCollapsed() {
    setHeaderCollapsed((prev) => !prev);
  }
  const [myAreasActive, setMyAreasActive] = useState<boolean>(false);
  const [showMyAreasModal, setShowMyAreasModal] = useState<boolean>(false);
  const [draftMyAreas, setDraftMyAreas] = useState<string[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(myAreasStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      setMyAreas(Array.isArray(parsed) ? parsed : []);
      const rawActive = localStorage.getItem(myAreasActiveKey);
      setMyAreasActive(rawActive === 'true' && Array.isArray(parsed) && parsed.length > 0);
    } catch {
      setMyAreas([]);
      setMyAreasActive(false);
    }
  }, [myAreasStorageKey, myAreasActiveKey]);

  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const canManageBase = isCoordenadorOuSupervisorClaro(currentUser);
  const canUploadBase = canManageBase || isColaboradorClaro(currentUser);
  const [totals, setTotals] = useState<Record<string, RegionalTotals>>({
    ALL: { ral: 0, rec: 0, qualidade: 0 },
    ES: { ral: 0, rec: 0, qualidade: 0 },
    INTERIOR: { ral: 0, rec: 0, qualidade: 0 },
    CAPITAL: { ral: 0, rec: 0, qualidade: 0 },
  });
  const [cfs, setCfs] = useState<CfSummary[]>([]);
  const [qualChart, setQualChart] = useState<{ cf: string; label: string; count: number }[]>([]);
  const [ralTimeline, setRalTimeline] = useState<RalTimelineItem[]>([]);
  const [timelineTypeFilter, setTimelineTypeFilter] = useState<'RAL' | 'REC'>('RAL');
  const [timelineAreaFilter, setTimelineAreaFilter] = useState<string>('ALL');
  const [timelineWindowFilter, setTimelineWindowFilter] = useState<'ALL' | 'WITHIN_24H' | 'OVER_24H'>('ALL');
  const [selectedTimelineBucket, setSelectedTimelineBucket] = useState<string | null>(null);
  const [newFeed, setNewFeed] = useState<{ ral: NewFeedItem[]; rec: NewFeedItem[] }>({ ral: [], rec: [] });
  const [clearedTotal, setClearedTotal] = useState(0);
  const [syncMeta, setSyncMeta] = useState<SyncMeta>({
    last_sync_at: null,
    status: 'pending',
    error: null,
    interval_seconds: 300,
    seconds_to_next: 300,
  });
  const [syncSeconds, setSyncSeconds] = useState(300);
  const [syncTick, setSyncTick] = useState(0);
  const [serverTime, setServerTime] = useState('');
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [syncFlow, setSyncFlow] = useState<{
    request_uid: string;
    status: string;
    requested_by?: string;
    requested_time?: string | null;
    claimed_by?: string;
    claimed_time?: string | null;
    completed_time?: string | null;
    step_code?: string;
    step_message?: string;
    error_message?: string;
    ral_count?: number;
    rec_count?: number;
    qual_count?: number;
  } | null>(null);

  // Drill-down selection
  const [selectedCf, setSelectedCf] = useState<string | null>(null);
  const [selectedQueue, setSelectedQueue] = useState<QueueType>('RAL');
  const [tickets, setTickets] = useState<GrafanaTicket[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortField, setSortField] = useState<SortField>('abertura');
  const [sortAsc, setSortAsc] = useState(true);
  const [chartMode, setChartMode] = useState<QueueType>('RAL');

  // Cleared (Sanadas) drawer/modal
  const [showCleared, setShowCleared] = useState(false);
  const [clearedList, setClearedList] = useState<ClearedTicket[]>([]);
  const [clearedSearch, setClearedSearch] = useState('');
  const [loadingCleared, setLoadingCleared] = useState(false);

  // Buscador estilo Google para Sanadas
  const [globalClearedQuery, setGlobalClearedQuery] = useState('');
  const [linkedEvents, setLinkedEvents] = useState<LinkedEvent[]>([]);
  const [linkingEvents, setLinkingEvents] = useState(false);
  const [globalClearedLoading, setGlobalClearedLoading] = useState(false);
  const [globalActiveResults, setGlobalActiveResults] = useState<GrafanaTicket[] | null>(null);
  const [globalClearedResults, setGlobalClearedResults] = useState<ClearedTicket[] | null>(null);
  const [pendingFocusTicketId, setPendingFocusTicketId] = useState<number | null>(null);

  // Export menu
  const [showExportMenu, setShowExportMenu] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  // Per-ticket UI state
  const [openStatusFor, setOpenStatusFor] = useState<number | null>(null);
  const [inlineNoteFor, setInlineNoteFor] = useState<number | null>(null);
  const [inlineNoteText, setInlineNoteText] = useState('');
  const [addingNoteFor, setAddingNoteFor] = useState<number | null>(null);
  const [newNoteText, setNewNoteText] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<number | null>(null);
  const [editNoteText, setEditNoteText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedToast, setCopiedToast] = useState<string | null>(null);
  const [distRefDrafts, setDistRefDrafts] = useState<Record<number, { distancia: string; referencia: string; endereco: string }>>({});
  const [savedDistRefId, setSavedDistRefId] = useState<number | null>(null);
  const [clearedDistRefDrafts, setClearedDistRefDrafts] = useState<Record<number, { distancia: string; referencia: string; endereco: string }>>({});
  const [savedClearedDistRefId, setSavedClearedDistRefId] = useState<number | null>(null);

  // People autocomplete
  const [peopleList, setPeopleList] = useState<PersonOption[]>([]);
  const [respEditingFor, setRespEditingFor] = useState<number | null>(null);
  const [respQuery, setRespQuery] = useState('');

  // Pop-up modal de detalhamento individual do RAL/REC e seleção em lote
  const [detailTicketId, setDetailTicketId] = useState<number | null>(null);
  const [selectedTicketIds, setSelectedTicketIds] = useState<number[]>([]);
  const [showAssociarModal, setShowAssociarModal] = useState(false);
  const [associarQuery, setAssociarQuery] = useState('');
  const [associating, setAssociating] = useState(false);
  const [showFilterBar, setShowFilterBar] = useState(false);
  const [compactGrid, setCompactGrid] = useState(false);

  // Manual base upload modal
  const [showManualUpload, setShowManualUpload] = useState(false);
  const [showClassSummary, setShowClassSummary] = useState(false);
  const [showStatusSummaryModal, setShowStatusSummaryModal] = useState(false);
  const [classSummaryScope, setClassSummaryScope] = useState<'visible' | 'all' | 'INTERIOR' | 'CAPITAL' | 'ES'>('visible');
  const [editingInfraClockId, setEditingInfraClockId] = useState<number | null>(null);
  const [infraClockValue, setInfraClockValue] = useState('');
  const [wfcDrafts, setWfcDrafts] = useState<Record<number, string>>({});
  const [savingInfraId, setSavingInfraId] = useState<number | null>(null);
  const [infraNowTick, setInfraNowTick] = useState(() => Date.now());
  const [manualRalFile, setManualRalFile] = useState<File | null>(null);
  const [manualRecFile, setManualRecFile] = useState<File | null>(null);
  const [manualUploading, setManualUploading] = useState(false);
  const [manualUploadError, setManualUploadError] = useState<string | null>(null);
  const [manualUploadResult, setManualUploadResult] = useState<{
    ral_loaded: number;
    qua_loaded: number;
    rec_loaded: number;
    new_count: number;
    cleared_now: number;
    updated_types: string[];
    manual_updated_by?: string;
    manual_updated_at?: string;
  } | null>(null);

  // Plan x Port (Baixada BX1)
  const [showPlanPort, setShowPlanPort] = useState(false);
  const [planPortFile, setPlanPortFile] = useState<File | null>(null);
  const [planPortText, setPlanPortText] = useState('');
  const [planPortLoading, setPlanPortLoading] = useState(false);
  const [planPortError, setPlanPortError] = useState<string | null>(null);
  const [planPortResult, setPlanPortResult] = useState<{
    parsed_count: number;
    updated_count: number;
    notes_added: number;
    skipped_other_cf: { ticket_key: string; cf: string }[];
    not_found: string[];
  } | null>(null);

  const isExcludedBsRec = useCallback((item: { ticket_type?: string; cf_exec_raw?: string }) => {
    if (item.ticket_type && item.ticket_type !== 'REC') return false;
    const raw = (item.cf_exec_raw || '').trim().toUpperCase().replace(/[\s/]+$/, '');
    return raw.endsWith('/BS') || raw === 'BS';
  }, []);

  const fetchDashboard = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await api.get<any>('/api/grafana/dashboard');
      setTotals(data.totals || {});
      setCfs(data.cfs || []);
      setQualChart(data.qualidade_chart || []);
      setRalTimeline((data.ral_timeline || []).filter((r: any) => !isExcludedBsRec(r)));
      const rawFeed = data.new_feed || { ral: [], rec: [] };
      setNewFeed({
        ral: rawFeed.ral || [],
        rec: (rawFeed.rec || []).filter((r: any) => !isExcludedBsRec(r)),
      });
      setClearedTotal(data.cleared_total || 0);
      if (data.sync) {
        setSyncMeta(data.sync);
        setSyncSeconds(data.sync.seconds_to_next ?? 300);
        setSyncTick((n) => n + 1);
      }
      if (data.server_time_brt) setServerTime(data.server_time_brt);
    } catch (err) {
      console.error('Erro ao carregar Grafana:', err);
    } finally {
      setLoading(false);
    }
  }, [isExcludedBsRec]);

  const fetchTickets = useCallback(async (cf: string, queue: QueueType, silent = false) => {
    if (!silent) setLoadingTickets(true);
    try {
      const data = await api.get<any>('/api/grafana/tickets', { cf, queue });
      setTickets((data.tickets || []).filter((t: any) => !isExcludedBsRec(t)));
      if (data.server_time_brt) setServerTime(data.server_time_brt);
    } catch (err) {
      console.error('Erro ao carregar tickets:', err);
    } finally {
      if (!silent) setLoadingTickets(false);
    }
  }, [isExcludedBsRec]);

  const fetchPeople = useCallback(async () => {
    try {
      const data = await api.get<any>('/api/grafana/people');
      setPeopleList(data.people || []);
    } catch (err) {
      console.error('Erro ao carregar pessoas:', err);
    }
  }, []);

  const fetchCleared = useCallback(async (q = '') => {
    setLoadingCleared(true);
    try {
      const data = await api.get<any>('/api/grafana/cleared', q ? { search: q } : undefined);
      setClearedList(data.cleared || []);
    } catch (err) {
      console.error('Erro ao carregar base sanadas:', err);
    } finally {
      setLoadingCleared(false);
    }
  }, []);

  const fetchLinkedEvents = useCallback(async () => {
    try {
      const res = await api.get<{ events: LinkedEvent[] }>('/api/grafana/linked-events');
      setLinkedEvents(Array.isArray(res?.events) ? res.events : []);
    } catch {
      // ignora erro silenciosamente
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
    fetchPeople();
    fetchLinkedEvents();
  }, [fetchDashboard, fetchPeople, fetchLinkedEvents]);

  const handleAutoRefresh = useCallback(async () => {
    try {
      await api.post('/api/grafana/sync');
    } catch {
      // Se o servidor estiver fora da rede interna, apenas recarrega o painel atual
    }
    fetchDashboard(true);
    fetchLinkedEvents();
    if (selectedCf) fetchTickets(selectedCf, selectedQueue, true);
    if (showCleared) fetchCleared(clearedSearch);
  }, [fetchDashboard, fetchLinkedEvents, fetchTickets, selectedCf, selectedQueue, showCleared, fetchCleared, clearedSearch]);

  const lastSyncVersionRef = useRef<string | null>(null);
  const autoRefreshRef = useRef(handleAutoRefresh);
  useEffect(() => {
    autoRefreshRef.current = handleAutoRefresh;
  }, [handleAutoRefresh]);

  useEffect(() => {
    let active = true;
    const checkVersion = async () => {
      if (!active || document.visibilityState === 'hidden') return;
      try {
        const res = await api.get<{ version?: string }>('/api/grafana/sync-version');
        const nextVer = res?.version || '';
        if (!nextVer) return;
        if (lastSyncVersionRef.current === null) {
          lastSyncVersionRef.current = nextVer;
          return;
        }
        if (lastSyncVersionRef.current !== nextVer) {
          lastSyncVersionRef.current = nextVer;
          autoRefreshRef.current();
        }
      } catch {
        // Ignora falha temporária de rede no polling silencioso
      }
    };

    checkVersion();
    const iv = window.setInterval(checkVersion, 15000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkVersion();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      active = false;
      window.clearInterval(iv);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, []);

  const filteredPeopleOptions = useMemo(() => {
    const q = respQuery.trim().toLowerCase();
    if (!q) return peopleList.slice(0, 8);
    return peopleList
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.username.toLowerCase().includes(q) ||
          (p.area || '').toLowerCase().includes(q) ||
          formatAreaSummary(p.area).toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [peopleList, respQuery]);

  useEffect(() => {
    if (!pendingFocusTicketId) return;
    const exists = tickets.some((t) => t.id === pendingFocusTicketId);
    if (!exists) return;
    const id = pendingFocusTicketId;
    setPendingFocusTicketId(null);
    setDetailTicketId(id);
    window.setTimeout(() => {
      document.getElementById(`grafana-card-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
  }, [tickets, pendingFocusTicketId]);

  useEffect(() => {
    const q = globalClearedQuery.trim();
    if (!q) {
      setGlobalActiveResults(null);
      setGlobalClearedResults(null);
      setGlobalClearedLoading(false);
      return;
    }
    const timer = window.setTimeout(async () => {
      setGlobalClearedLoading(true);
      try {
        const [activeData, clearedData] = await Promise.all([
          api.get<{ tickets: GrafanaTicket[] }>('/api/grafana/tickets', { search: q }),
          api.get<{ cleared: ClearedTicket[] }>('/api/grafana/cleared', { search: q, limit: 30 }),
        ]);
        setGlobalActiveResults((activeData.tickets || []).slice(0, 30));
        setGlobalClearedResults(clearedData.cleared || []);
      } catch (err) {
        console.error('Erro ao buscar tickets no Grafana:', err);
      } finally {
        setGlobalClearedLoading(false);
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [globalClearedQuery]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setShowExportMenu(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  async function triggerLocalBridgeSync(requestUid?: string): Promise<{ handled: boolean; ok: boolean; error?: string }> {
    return new Promise((resolve) => {
      const reqId = `sync_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      let detected = false;
      let settled = false;

      const finish = (res: { handled: boolean; ok: boolean; error?: string }) => {
        if (settled) return;
        settled = true;
        window.removeEventListener('message', onMsg);
        clearTimeout(pingTimer);
        clearTimeout(collectTimer);
        resolve(res);
      };

      const onMsg = (ev: MessageEvent) => {
        if (ev.source !== window || !ev.data || typeof ev.data !== 'object') return;
        if (ev.data.type === 'GESTAO_EXTERNA_PONG') {
          detected = true;
          clearTimeout(pingTimer);
          window.postMessage({ type: 'GESTAO_EXTERNA_COLLECT_NOW', reqId, requestUid }, window.location.origin);
        } else if (ev.data.type === 'GESTAO_EXTERNA_COLLECT_DONE' && ev.data.reqId === reqId) {
          finish({ handled: true, ok: Boolean(ev.data.ok), error: ev.data.error || undefined });
        }
      };

      window.addEventListener('message', onMsg);
      const pingTimer = window.setTimeout(() => {
        if (!detected) finish({ handled: false, ok: false });
      }, 500);
      const collectTimer = window.setTimeout(() => {
        finish({ handled: detected, ok: false, error: 'Tempo esgotado na coleta local.' });
      }, 30000);

      window.postMessage({ type: 'GESTAO_EXTERNA_PING' }, window.location.origin);
    });
  }

  async function handleManualSync() {
    setSyncing(true);
    setSyncNotice(null);
    const nowTime = new Date().toLocaleTimeString('pt-BR');
    setSyncFlow({
      request_uid: 'web_direct',
      status: 'collecting',
      requested_by: 'Você',
      requested_time: nowTime,
      step_message: 'Conectando em 10.10.62.42:3000 (RAL e REC)...',
    });
    try {
      type DirectSyncResponse = {
        success: boolean;
        last_sync_at?: string;
        last_sync_by?: string;
        counts?: { ral: number; rec: number; qual: number };
        unreachable?: boolean;
        error?: string;
      };
      // 1. Tenta coleta direta pelo servidor (funciona se o servidor estiver na rede da empresa/VPN)
      const directRes: DirectSyncResponse = await api
        .post<DirectSyncResponse>('/api/grafana/sync')
        .catch((err: any): DirectSyncResponse => ({
          success: false,
          unreachable: err?.status === 503,
          error: err?.message || 'Sem rota direta do servidor para 10.10.62.42:3000.',
        }));

      if (directRes?.success) {
        const doneTime = new Date().toLocaleTimeString('pt-BR');
        setSyncFlow({
          request_uid: 'web_direct',
          status: 'completed',
          requested_by: directRes.last_sync_by || 'Você',
          requested_time: nowTime,
          completed_time: doneTime,
          ral_count: directRes.counts?.ral ?? 0,
          rec_count: directRes.counts?.rec ?? 0,
          qual_count: directRes.counts?.qual ?? 0,
          step_message: `Atualizado às ${doneTime}`,
        });
        await fetchDashboard(true);
        await fetchLinkedEvents();
        if (selectedCf) await fetchTickets(selectedCf, selectedQueue, true);
        return;
      }

      // 2. Se o servidor na nuvem não tem rota direta (IP interno), aciona máquinas logadas na VPN / rede da empresa
      const reqRes = await api.post<{ success: boolean; request: any }>('/api/grafana/sync-request').catch(() => null);
      const reqObj = reqRes?.request || null;
      const requestUid: string | undefined = reqObj?.request_uid;

      const localPromise = triggerLocalBridgeSync(requestUid);

      if (requestUid) {
        setSyncFlow({
          ...(reqObj || {}),
          status: 'collecting',
          step_message: 'Aguardando máquina na VPN / rede da empresa coletar 10.10.62.42:3000...',
        });

        let finished = false;
        const startedAt = Date.now();
        while (!finished && Date.now() - startedAt < 35000) {
          await new Promise((r) => setTimeout(r, 1500));
          const stRes = await api.get<{ request: any }>(`/api/grafana/sync-request/${encodeURIComponent(requestUid)}`).catch(() => null);
          const st = stRes?.request;
          if (st) {
            setSyncFlow(st);
            if (st.status === 'completed') {
              finished = true;
              await fetchDashboard(true);
              if (selectedCf) await fetchTickets(selectedCf, selectedQueue);
              return;
            }
            if (st.status === 'error') {
              finished = true;
              setSyncNotice(st.error_message || 'Erro ao coletar dados do Grafana.');
              return;
            }
          }
        }
      }

      const localRes = await localPromise;
      if (localRes.handled && localRes.ok) {
        await fetchDashboard(true);
        await fetchLinkedEvents();
        if (selectedCf) await fetchTickets(selectedCf, selectedQueue, true);
        return;
      }

      const msg =
        'Nenhuma máquina conectada à VPN ou rede da empresa respondeu. Mantenha uma máquina com acesso a 10.10.62.42:3000 ativa ou use Atualizar Base Manual.';
      setSyncFlow((prev) => (prev ? { ...prev, status: 'error', error_message: msg } : null));
      setSyncNotice(msg);
    } catch (err: any) {
      const msg = err?.message || 'Falha ao atualizar o painel Grafana.';
      setSyncFlow((prev) => (prev ? { ...prev, status: 'error', error_message: msg } : null));
      setSyncNotice(msg);
    } finally {
      setSyncing(false);
    }
  }

  function openManualUploadModal() {
    setManualUploadError(null);
    setManualUploadResult(null);
    setManualRalFile(null);
    setManualRecFile(null);
    setShowManualUpload(true);
  }

  async function handlePlanPortSubmit() {
    if (!planPortFile && !planPortText.trim()) {
      setPlanPortError('Selecione a planilha (.xlsx/.csv/.txt) ou cole os dados TXT para processar.');
      return;
    }
    setPlanPortLoading(true);
    setPlanPortError(null);
    setPlanPortResult(null);
    try {
      let res: {
        ok: boolean;
        parsed_count: number;
        updated_count: number;
        notes_added: number;
        skipped_other_cf: { ticket_key: string; cf: string }[];
        not_found: string[];
      };
      if (planPortFile) {
        const fd = new FormData();
        fd.append('file', planPortFile);
        res = await api.postFormData('/api/grafana/plan-x-port', fd, { timeoutMs: 120000 });
      } else {
        res = await api.post('/api/grafana/plan-x-port', { text: planPortText });
      }
      setPlanPortResult({
        parsed_count: res.parsed_count || 0,
        updated_count: res.updated_count || 0,
        notes_added: res.notes_added || 0,
        skipped_other_cf: res.skipped_other_cf || [],
        not_found: res.not_found || [],
      });
      await fetchDashboard(true);
      if (selectedCf) {
        await fetchTickets(selectedCf, selectedQueue);
      }
    } catch (err: any) {
      setPlanPortError(err?.message || 'Erro ao aplicar Plan x Port na Baixada.');
    } finally {
      setPlanPortLoading(false);
    }
  }

  async function handleManualUploadSubmit() {
    if (!manualRalFile && !manualRecFile) {
      setManualUploadError('Selecione ao menos uma base (RAL ou REC) para enviar.');
      return;
    }
    setManualUploading(true);
    setManualUploadError(null);
    setManualUploadResult(null);
    try {
      const fd = new FormData();
      if (manualRalFile) fd.append('ral_file', manualRalFile);
      if (manualRecFile) fd.append('rec_file', manualRecFile);
      const res = await api.postFormData<{
        success: boolean;
        updated_types: string[];
        ral_loaded: number;
        qua_loaded: number;
        rec_loaded: number;
        new_count: number;
        cleared_now: number;
      }>('/api/grafana/manual-upload', fd, { timeoutMs: 300000 });
      setManualUploadResult({
        ral_loaded: res.ral_loaded || 0,
        qua_loaded: res.qua_loaded || 0,
        rec_loaded: res.rec_loaded || 0,
        new_count: res.new_count || 0,
        cleared_now: res.cleared_now || 0,
        updated_types: res.updated_types || [],
      });
      await fetchDashboard(true);
      await fetchLinkedEvents();
      if (selectedCf) await fetchTickets(selectedCf, selectedQueue, true);
    } catch (err: any) {
      setManualUploadError(err?.message || 'Falha ao enviar base manual.');
    } finally {
      setManualUploading(false);
    }
  }

  function handleSelectQueue(cf: string, queue: QueueType) {
    setSelectedCf(cf);
    setSelectedQueue(queue);
    setSearchTerm('');
    setStatusFilter('');
    setOpenStatusFor(null);
    setInlineNoteFor(null);
    setInlineNoteText('');
    setAddingNoteFor(null);
    setRespEditingFor(null);
    setSelectedTicketIds([]);
    setDetailTicketId(null);
    setShowAssociarModal(false);
    fetchTickets(cf, queue);
  }

  function toggleSelectTicket(id: number) {
    setSelectedTicketIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleCreateLinkedEvent() {
    if (selectedTicketIds.length < 2) return;
    setLinkingEvents(true);
    try {
      await api.post('/api/grafana/linked-events', {
        ticket_ids: selectedTicketIds,
      });
      setSelectedTicketIds([]);
      await fetchLinkedEvents();
    } catch (err) {
      console.error('Erro ao ligar falhas:', err);
    } finally {
      setLinkingEvents(false);
    }
  }

  async function handleUnlinkEventItem(eventId: number, ticketKey: string) {
    try {
      await api.post(`/api/grafana/linked-events/${eventId}/unlink`, { ticket_key: ticketKey });
      await fetchLinkedEvents();
    } catch (err) {
      console.error('Erro ao desligar falha:', err);
    }
  }

  async function handleUnlinkSelectedTickets() {
    const linkedTargets = tickets
      .filter((t) => selectedTicketIds.includes(t.id))
      .map((t) => ({
        ticketKey: t.ticket_key,
        linkInfo: ticketLinkMap.get(t.ticket_key),
      }))
      .filter((item): item is { ticketKey: string; linkInfo: { event: LinkedEvent; groupNumber: number } } =>
        Boolean(item.linkInfo)
      );
    if (linkedTargets.length === 0) return;
    setLinkingEvents(true);
    try {
      for (const item of linkedTargets) {
        await api.post(`/api/grafana/linked-events/${item.linkInfo.event.id}/unlink`, {
          ticket_key: item.ticketKey,
        });
      }
      setSelectedTicketIds([]);
      await fetchLinkedEvents();
    } catch (err) {
      console.error('Erro ao desligar falhas selecionadas:', err);
    } finally {
      setLinkingEvents(false);
    }
  }

  async function handleBulkAssociate(person: PersonOption | null) {
    const targetIds =
      selectedTicketIds.length > 0
        ? selectedTicketIds
        : filteredTickets.map((t) => t.id);
    if (targetIds.length === 0) return;
    setAssociating(true);
    try {
      await Promise.all(
        targetIds.map((tid) =>
          api.put(`/api/grafana/tickets/${tid}/responsible`, {
            tech_id: person ? person.tech_id : null,
            user_id: person ? person.user_id : null,
          })
        )
      );
      setTickets((prev) =>
        prev.map((t) =>
          targetIds.includes(t.id)
            ? {
                ...t,
                responsible_user_id: person ? person.user_id : null,
                responsible_name: person ? person.name : '',
              }
            : t
        )
      );
      setSelectedTicketIds([]);
      setShowAssociarModal(false);
      setAssociarQuery('');
    } catch (err) {
      console.error('Erro ao associar responsável em lote:', err);
    } finally {
      setAssociating(false);
    }
  }

  function formatCompactSlaTime(t: GrafanaTicket): string {
    const mins = Math.abs(t.sla_delta_minutes || 0);
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (t.sla_status === 'overdue') {
      return `+${h}h${String(m).padStart(2, '0')}m`;
    }
    return `${h}h ${String(m).padStart(2, '0')}m`;
  }

  async function handleUpdateStatus(ticketId: number, statusVal: string) {
    setOpenStatusFor(null);
    const prevTicket = tickets.find((t) => t.id === ticketId);
    try {
      await api.put(`/api/grafana/tickets/${ticketId}/status`, { status_andamento: statusVal });
      setTickets((prev) =>
        prev.map((t) => (t.id === ticketId ? { ...t, status_andamento: statusVal } : t))
      );
      if (prevTicket && !prevTicket.is_qualidade) {
        const wasCls = Boolean(
          prevTicket.status_andamento &&
          prevTicket.status_andamento.trim() !== '' &&
          prevTicket.status_andamento.trim().toLowerCase() !== 'sem classificação'
        );
        const nowCls = Boolean(
          statusVal &&
          statusVal.trim() !== '' &&
          statusVal.trim().toLowerCase() !== 'sem classificação'
        );
        const delta = (nowCls ? 1 : 0) - (wasCls ? 1 : 0);
        if (delta !== 0) {
          setCfs((prev) =>
            prev.map((c) => {
              if (c.cf !== prevTicket.cf) return c;
              if (prevTicket.ticket_type === 'RAL') {
                return { ...c, ral_classified: Math.max(0, (c.ral_classified || 0) + delta) };
              }
              if (prevTicket.ticket_type === 'REC') {
                return { ...c, rec_classified: Math.max(0, (c.rec_classified || 0) + delta) };
              }
              return c;
            })
          );
        }
      }
      fetchDashboard(true);
    } catch (err) {
      console.error('Erro ao atualizar status:', err);
    }
  }

  function getTicketResponsibles(t: GrafanaTicket): { tech_id: number | null; user_id: number | null; name: string }[] {
    if (Array.isArray(t.responsibles) && t.responsibles.length > 0) {
      return t.responsibles;
    }
    if (!t.responsible_name) return [];
    return t.responsible_name
      .split(' / ')
      .map((name) => name.trim())
      .filter(Boolean)
      .slice(0, 3)
      .map((name, idx) => ({
        tech_id: null,
        user_id: idx === 0 ? t.responsible_user_id : null,
        name,
      }));
  }

  async function handleSaveResponsibles(
    ticketId: number,
    nextList: { tech_id: number | null; user_id: number | null; name: string }[]
  ) {
    setRespEditingFor(null);
    setRespQuery('');
    try {
      const data = await api.put<any>(`/api/grafana/tickets/${ticketId}/responsible`, {
        responsibles: nextList.slice(0, 3),
      });
      setTickets((prev) =>
        prev.map((t) =>
          t.id === ticketId
            ? {
                ...t,
                responsible_user_id: data.responsible_user_id ?? null,
                responsible_name: data.responsible_name ?? '',
                responsibles: Array.isArray(data.responsibles) ? data.responsibles : nextList.slice(0, 3),
              }
            : t
        )
      );
    } catch (err) {
      console.error('Erro ao definir responsáveis:', err);
    }
  }

  async function handleAddNote(ticketId: number, customText?: string) {
    const content = (customText !== undefined ? customText : newNoteText).trim();
    if (!content) return;
    try {
      const data = await api.post<any>(`/api/grafana/tickets/${ticketId}/notes`, { content });
      if (data.note) {
        setTickets((prev) =>
          prev.map((t) => (t.id === ticketId ? { ...t, notes: [...t.notes, data.note] } : t))
        );
      }
      setAddingNoteFor(null);
      setNewNoteText('');
      setInlineNoteFor(null);
      setInlineNoteText('');
    } catch (err) {
      console.error('Erro ao adicionar nota:', err);
    }
  }

  async function handleSaveEditNote(ticketId: number, noteId: number) {
    const content = editNoteText.trim();
    if (!content) return;
    try {
      const data = await api.put<any>(`/api/grafana/notes/${noteId}`, { content });
      if (data.note) {
        setTickets((prev) =>
          prev.map((t) =>
            t.id === ticketId
              ? { ...t, notes: t.notes.map((n) => (n.id === noteId ? data.note : n)) }
              : t
          )
        );
      }
      setEditingNoteId(null);
      setEditNoteText('');
    } catch (err) {
      console.error('Erro ao editar nota:', err);
    }
  }

  async function handleDeleteNote(ticketId: number, noteId: number) {
    try {
      await api.delete(`/api/grafana/notes/${noteId}`);
      setTickets((prev) =>
        prev.map((t) =>
          t.id === ticketId ? { ...t, notes: t.notes.filter((n) => n.id !== noteId) } : t
        )
      );
    } catch (err) {
      console.error('Erro ao remover nota:', err);
    }
  }

  function extractTicketNumberOnly(raw: string): string {
    const clean = (raw || '').trim();
    if (!clean) return '';
    const beforeSlash = clean.split('/')[0].trim();
    const stripped = beforeSlash.replace(/^[A-Za-z]+[-\s]*0*/, '');
    const digitsOnly = stripped.replace(/\D+/g, '');
    return digitsOnly || stripped || clean;
  }

  function buildSirTicketUrl(
    rawTicketNumber: string,
    ticketType: 'RAL' | 'REC' = 'RAL',
    aberturaRaw?: string,
    designation?: string,
  ): string {
    const clean = (rawTicketNumber || '').trim();
    const numRecup = extractTicketNumberOnly(clean);
    const slashParts = clean.split('/');
    let anoRecup =
      slashParts.length > 1 ? slashParts[1].replace(/\D+/g, '').slice(0, 4) : '';
    if (!anoRecup && aberturaRaw) {
      const m = aberturaRaw.match(/\b(20\d{2})\b/);
      if (m) anoRecup = m[1];
    }
    if (!anoRecup) {
      anoRecup = String(new Date().getFullYear());
    }
    const numInt = parseInt(numRecup, 10);
    const recuperacaoId =
      Number.isFinite(numInt) && numInt > 0 ? String(numInt + 17267511) : '18024106';
    const tipo =
      clean.toUpperCase().startsWith('REC') || ticketType === 'REC' ? 'REC' : 'RAL';
    if (tipo === 'REC') {
      const desigEnc = encodeURIComponent((designation || '').trim());
      return `http://10.13.54.150:20020/navegacao/framesetNivel2TarefaRec.cfm?exibe_msg=SIM&iorigem=Consulta&itemAtual=1&tipo=REC&num_recup=${encodeURIComponent(numRecup)}&designacao=${desigEnc}&ano_recup=${encodeURIComponent(anoRecup)}&recuperacao=${encodeURIComponent(recuperacaoId)}&acaoDesc=&flag=999`;
    }
    return `http://10.13.54.150:20020/navegacao/framesetNivel2TarefaRal.cfm?iorigem=Consulta&tipo=RAL&num_recup=${encodeURIComponent(numRecup)}&ano_recup=${encodeURIComponent(anoRecup)}&recuperacao=${encodeURIComponent(recuperacaoId)}&acaoDesc=&flag=999`;
  }

  function buildCritelDesignationUrl(designation?: string): string {
    const clean = (designation || '').trim();
    return `http://200.255.253.12/grb/critel/index.php?submitted=1&mcid=&query=${encodeURIComponent(clean)}&cliente=1&backbone=1&grafico=0&exibir=designacao&agrupar=nao&range=0.25&tipo=medias&plotar=1`;
  }

  function writeTextToSystemClipboard(text: string) {
    // 1. Execução síncrona imediata durante o clique do usuário (garante Ctrl+V em qualquer navegador)
    let execOk = false;
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.setAttribute('data-allow-copy', 'true');
      ta.style.position = 'fixed';
      ta.style.top = '0';
      ta.style.left = '0';
      ta.style.width = '1px';
      ta.style.height = '1px';
      ta.style.opacity = '0';
      ta.style.pointerEvents = 'none';
      document.body.appendChild(ta);
      ta.focus({ preventScroll: true });
      ta.select();
      ta.setSelectionRange(0, text.length);
      execOk = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch {
      // fallback para Clipboard API
    }

    // 2. Clipboard API moderna
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => {
        if (!execOk) {
          // ignore
        }
      });
    }
  }

  function copyQuickText(key: string, value: string, isTicketNum = false) {
    const clean = (value || '').trim();
    if (!clean || clean === '-') return;
    const finalVal = isTicketNum ? extractTicketNumberOnly(clean) : clean;
    writeTextToSystemClipboard(finalVal);
    setCopiedId(key);
    setCopiedToast(`Copiado (Ctrl+V): ${finalVal}`);
    setTimeout(() => setCopiedId((curr) => (curr === key ? null : curr)), 2000);
    setTimeout(() => setCopiedToast((curr) => (curr === `Copiado (Ctrl+V): ${finalVal}` ? null : curr)), 2600);
  }

  async function handleSaveDistRef(ticket: GrafanaTicket) {
    const draft = distRefDrafts[ticket.id];
    const distancia = (draft ? draft.distancia : ticket.distancia || '').trim();
    const referencia = (draft ? draft.referencia : ticket.referencia || '').trim();
    const endereco = (draft ? draft.endereco : ticket.endereco || '').trim();
    if (
      distancia === (ticket.distancia || '') &&
      referencia === (ticket.referencia || '') &&
      endereco === (ticket.endereco || '')
    ) {
      return;
    }
    try {
      const res = await api.put<{ success: boolean; distancia: string; referencia: string; endereco: string }>(
        `/api/grafana/tickets/${ticket.id}/dist-ref`,
        { distancia, referencia, endereco }
      );
      setTickets((prev) =>
        prev.map((t) =>
          t.id === ticket.id
            ? {
                ...t,
                distancia: res.distancia ?? distancia,
                referencia: res.referencia ?? referencia,
                endereco: res.endereco ?? endereco,
              }
            : t
        )
      );
      setSavedDistRefId(ticket.id);
      setTimeout(() => setSavedDistRefId((curr) => (curr === ticket.id ? null : curr)), 2000);
    } catch (err) {
      console.error('Erro ao salvar DIST/REF/Endereço:', err);
    }
  }

  async function handleSaveClearedDistRef(item: ClearedTicket) {
    const draft = clearedDistRefDrafts[item.id];
    const distancia = (draft ? draft.distancia : item.distancia || '').trim();
    const referencia = (draft ? draft.referencia : item.referencia || '').trim();
    const endereco = (draft ? draft.endereco : item.endereco || '').trim();
    if (
      distancia === (item.distancia || '') &&
      referencia === (item.referencia || '') &&
      endereco === (item.endereco || '')
    ) {
      return;
    }
    try {
      const res = await api.put<{ success: boolean; distancia: string; referencia: string; endereco: string }>(
        `/api/grafana/cleared/${item.id}/dist-ref`,
        { distancia, referencia, endereco }
      );
      setClearedList((prev) =>
        prev.map((c) =>
          c.id === item.id
            ? {
                ...c,
                distancia: res.distancia ?? distancia,
                referencia: res.referencia ?? referencia,
                endereco: res.endereco ?? endereco,
              }
            : c
        )
      );
      setSavedClearedDistRefId(item.id);
      setTimeout(() => setSavedClearedDistRefId((curr) => (curr === item.id ? null : curr)), 2000);
    } catch (err) {
      console.error('Erro ao salvar DIST/REF/Endereço no histórico:', err);
    }
  }

  useEffect(() => {
    const iv = setInterval(() => setInfraNowTick(Date.now()), 30000);
    return () => clearInterval(iv);
  }, []);

  function formatInfraClock(iso?: string | null): { hm: string; elapsed: string } {
    if (!iso) return { hm: '--:--', elapsed: '' };
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return { hm: '--:--', elapsed: '' };
    const hh = String(dt.getHours()).padStart(2, '0');
    const mm = String(dt.getMinutes()).padStart(2, '0');
    const diffMin = Math.max(0, Math.floor((infraNowTick - dt.getTime()) / 60000));
    const eh = Math.floor(diffMin / 60);
    const em = diffMin % 60;
    const elapsed = eh > 0 ? `${eh}h${String(em).padStart(2, '0')}m` : `${em}m`;
    return { hm: `${hh}:${mm}`, elapsed };
  }

  async function handleUpdateInfra(
    ticketId: number,
    payload: { infra_acionada?: boolean; infra_acionada_at?: string | null; infra_wfc_number?: string }
  ) {
    setSavingInfraId(ticketId);
    try {
      const res = await api.put<{
        success: boolean;
        infra_acionada: boolean;
        infra_acionada_at: string | null;
        infra_wfc_number: string;
      }>(`/api/grafana/tickets/${ticketId}/infra`, payload);
      setTickets((prev) =>
        prev.map((item) =>
          item.id === ticketId
            ? {
                ...item,
                infra_acionada: res.infra_acionada,
                infra_acionada_at: res.infra_acionada_at,
                infra_wfc_number: res.infra_wfc_number,
              }
            : item
        )
      );
    } catch (err) {
      console.error('Erro ao atualizar Infra Acionada / WFC:', err);
    } finally {
      setSavingInfraId(null);
    }
  }

  function formatSingleWhatsapp(t: GrafanaTicket): string {
    const lines =
      t.ticket_type === 'REC'
        ? [
            `🏷 *${t.ticket_number}* — 📍 CF ${t.cf}`,
            `📋 Designação: ${t.designation || '-'}`,
            `👤 Cliente: ${t.cliente || '-'}`,
            `📅 Abertura: ${t.abertura_raw || '-'}`,
            `⏳ SLA: ${t.sla_whatsapp}`,
          ]
        : [
            `🏷 *${t.ticket_number}* — 📍 CF ${t.cf}`,
            `📋 Designação: ${t.designation || '-'}`,
            `🛠 Tipo: ${t.tipo_ral || '-'}`,
            `📅 Abertura: ${t.abertura_raw || '-'}`,
            `⏳ SLA: ${t.sla_whatsapp}`,
          ];

    if (t.status_andamento && t.status_andamento !== 'Sem classificação') {
      lines.push(`📌 Status: ${t.status_andamento}`);
    }
    if (t.infra_acionada) {
      const ic = formatInfraClock(t.infra_acionada_at);
      lines.push(`🚧 Infra Acionada${ic.hm !== '--:--' ? ` (${ic.hm}${ic.elapsed ? ` · ${ic.elapsed}` : ''})` : ''}`);
    }
    if (t.infra_wfc_number) {
      lines.push(`🔢 WFC: ${t.infra_wfc_number}`);
    }
    if (t.responsible_name) {
      lines.push(`👷 Acionado / Responsável: ${t.responsible_name}`);
    }
    if (t.distancia) {
      lines.push(`📏 DIST (Distância): ${t.distancia}`);
    }
    if (t.referencia) {
      lines.push(`📍 REF (Referência): ${t.referencia}`);
    }
    if (t.endereco) {
      lines.push(`🗺 Endereço da Falha: ${t.endereco}`);
    }
    if (t.notes && t.notes.length > 0) {
      if (t.notes.length === 1) {
        const n = t.notes[0];
        lines.push(`📝 Observação: ${n.content} _(${n.author_name} · ${n.created_at})_`);
      } else {
        lines.push('📝 Observações:');
        for (const n of t.notes) {
          lines.push(`  • ${n.content} _(${n.author_name} · ${n.created_at})_`);
        }
      }
    }
    return lines.join('\n');
  }

  function formatClearedHistory(item: ClearedTicket): string {
    const lines = [
      `🏷 *${item.ticket_type}-${item.ticket_number}* — 📍 CF ${item.cf} (SANADA)`,
      `📋 Designação: ${item.designation || '-'}`,
      item.ticket_type === 'REC'
        ? `👤 Cliente: ${item.cliente || '-'}`
        : `🛠 Tipo: ${item.tipo_ral || '-'}`,
      `📅 Abertura: ${item.abertura_raw || '-'}`,
      `✅ Sanado em: ${item.cleared_at || '-'}`,
      `📌 Status: ${item.status_andamento || 'Sem classificação'}`,
    ];
    if (item.responsible_name) lines.push(`👷 Responsável: ${item.responsible_name}`);
    if (item.distancia) lines.push(`📏 DIST: ${item.distancia}`);
    if (item.referencia) lines.push(`📍 REF: ${item.referencia}`);
    if (item.endereco) lines.push(`🗺 Endereço: ${item.endereco}`);
    if (item.notes && item.notes.length > 0) {
      lines.push('📝 Histórico de Notas:');
      for (const n of item.notes) {
        lines.push(`  • ${n.content} _(${n.author_name || 'Operador'}${n.created_at ? ` · ${n.created_at}` : ''})_`);
      }
    }
    return lines.join('\n');
  }

  function copyText(key: string, text: string) {
    writeTextToSystemClipboard(text);
    setCopiedId(key);
    setCopiedToast('Resumo copiado para a área de transferência (Ctrl+V)!');
    setTimeout(() => setCopiedId((curr) => (curr === key ? null : curr)), 2000);
    setTimeout(() => setCopiedToast((curr) => (curr === 'Resumo copiado para a área de transferência (Ctrl+V)!' ? null : curr)), 2600);
  }

  function handleCopyAllArea() {
    if (!selectedCf || filteredTickets.length === 0) return;
    const cfInfo = cfs.find((c) => c.cf === selectedCf);
    const cfLabel = cfInfo
      ? `CF ${selectedCf} - ${cfInfo.label}`
      : selectedCf === 'ALL'
      ? isMyAreasFiltered
        ? 'MINHAS ÁREAS'
        : 'TOTAL RRE'
      : selectedCf.startsWith('REG:')
      ? `Regional ${selectedCf.slice(4)}`
      : `CF ${selectedCf}`;
    const isRec = selectedQueue === 'REC';
    const typePlural = isRec ? "REC's" : selectedQueue === 'QUALIDADE' ? "RAL's de Qualidade" : "RAL's";
    const countLabel = isRec ? 'RECs' : 'RALs';
    const stamp = serverTime || new Date().toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const header = `🚨 *COP REDE — ${typePlural} em tela (${cfLabel})*\n📊 ${filteredTickets.length} ${countLabel} · 📅 ${stamp}`;
    const body = filteredTickets.map(formatSingleWhatsapp).join('\n\n');
    copyText('batch', `${header}\n\n${body}`);
  }

  function handleExportCsv(scope: 'active' | 'filtered' | 'cleared' | 'all') {
    setShowExportMenu(false);
    const params = new URLSearchParams();
    if (scope === 'filtered') {
      params.set('scope', 'active');
      if (selectedCf) params.set('cf', selectedCf);
      if (selectedCf) params.set('queue', selectedQueue);
      if (statusFilter) params.set('status', statusFilter);
      if (searchTerm.trim()) params.set('search', searchTerm.trim());
    } else {
      params.set('scope', scope);
    }
    window.open(`/api/grafana/export?${params.toString()}`, '_blank', 'noopener,noreferrer');
  }

  const myAreaSet = useMemo(() => new Set(myAreas), [myAreas]);
  const isMyAreasFiltered = myAreasActive && myAreas.length > 0;

  const ticketLinkMap = useMemo(() => {
    const map = new Map<string, { event: LinkedEvent; groupNumber: number }>();
    linkedEvents.forEach((ev, idx) => {
      const groupNumber = idx + 1;
      (ev.ticket_keys || []).forEach((tkey) => {
        map.set(tkey, { event: ev, groupNumber });
      });
    });
    return map;
  }, [linkedEvents]);

  const filteredTickets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const isAggregateScope =
      selectedCf === 'ALL' || Boolean(selectedCf && selectedCf.startsWith('REG:'));
    const list = tickets.filter((t) => {
      if (isAggregateScope && isMyAreasFiltered && !myAreaSet.has(t.cf)) return false;
      if (statusFilter && t.status_andamento !== statusFilter) return false;
      if (!q) return true;
      return (
        t.ticket_number.toLowerCase().includes(q) ||
        t.cf.toLowerCase().includes(q) ||
        (t.cf_label || '').toLowerCase().includes(q) ||
        (t.designation || '').toLowerCase().includes(q) ||
        (t.cliente || '').toLowerCase().includes(q) ||
        (t.tipo_ral || '').toLowerCase().includes(q) ||
        (t.responsible_name || '').toLowerCase().includes(q) ||
        (t.distancia || '').toLowerCase().includes(q) ||
        (t.referencia || '').toLowerCase().includes(q) ||
        (t.endereco || '').toLowerCase().includes(q) ||
        (t.notes || []).some(
          (n) =>
            (n.content || '').toLowerCase().includes(q) ||
            (n.author_name || '').toLowerCase().includes(q)
        )
      );
    });

    list.sort((a, b) => {
      const linkA = ticketLinkMap.get(a.ticket_key);
      const linkB = ticketLinkMap.get(b.ticket_key);
      if (linkA && !linkB) return -1;
      if (!linkA && linkB) return 1;
      if (linkA && linkB && linkA.event.id !== linkB.event.id) {
        return linkB.event.id - linkA.event.id;
      }

      let cmp = 0;
      if (sortField === 'classification') {
        cmp = (a.status_andamento || '').localeCompare(b.status_andamento || '', 'pt-BR');
      } else if (sortField === 'cliente') {
        cmp = (a.cliente || a.tipo_ral || '').localeCompare(b.cliente || b.tipo_ral || '', 'pt-BR');
      } else {
        cmp = (a.abertura_iso || '').localeCompare(b.abertura_iso || '');
      }
      return sortAsc ? cmp : -cmp;
    });

    return list;
  }, [tickets, searchTerm, statusFilter, sortField, sortAsc, selectedCf, isMyAreasFiltered, myAreaSet, ticketLinkMap]);

  const visibleCfs = useMemo(() => {
    if (!isMyAreasFiltered) return cfs;
    return cfs.filter((c) => myAreaSet.has(c.cf));
  }, [cfs, isMyAreasFiltered, myAreaSet]);

  const classSummaryCfs = useMemo(() => {
    if (classSummaryScope === 'visible') return visibleCfs;
    if (classSummaryScope === 'all') return cfs;
    return cfs.filter((c) => c.regional === classSummaryScope);
  }, [cfs, visibleCfs, classSummaryScope]);

  function formatCfClassSummary(c: CfSummary): string {
    const ral = c.ral || 0;
    const ralCls = c.ral_classified || 0;
    const ralNotes = c.ral_notes || 0;
    const rec = c.rec || 0;
    const recCls = c.rec_classified || 0;
    const recNotes = c.rec_notes || 0;
    return [
      c.cf,
      `RAL = ${ral} , Classificadas = ${ralCls} , Notas = ${ralNotes}`,
      `REC = ${rec} , Classificadas = ${recCls} , Notas = ${recNotes}`,
    ].join('\n');
  }

  const classSummaryText = useMemo(() => {
    const blocks = classSummaryCfs.map(formatCfClassSummary);
    const scopeSuffix =
      classSummaryScope === 'INTERIOR'
        ? ' - Grafana - Interior'
        : classSummaryScope === 'CAPITAL'
        ? ' - Grafana - Capital'
        : classSummaryScope === 'ES'
        ? ' - Grafana - ES'
        : classSummaryScope === 'visible' && isMyAreasFiltered
        ? ' - Grafana - Minhas Áreas'
        : ' - Grafana';
    return `Resumo Classificação${scopeSuffix} :\n\n${blocks.join('\n\n')}`;
  }, [classSummaryCfs, classSummaryScope, isMyAreasFiltered]);

  function formatCfStatusSummary(c: CfSummary): string {
    const entries = Object.entries(c.status_counts || {}).filter(([, n]) => n > 0);
    if (entries.length === 0) return '';
    entries.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'));
    return `CF ${c.cf} - ${entries.map(([st, n]) => `${n} ${st}`).join(' ; ')}`;
  }

  const allAreasStatusSummaryText = useMemo(() => {
    return classSummaryCfs.map(formatCfStatusSummary).filter(Boolean).join('\n');
  }, [classSummaryCfs]);

  const visibleTotals = useMemo<Record<string, RegionalTotals>>(() => {
    if (!isMyAreasFiltered) return totals;
    const base: Record<string, RegionalTotals> = {
      ALL: { ral: 0, rec: 0, qualidade: 0 },
      ES: { ral: 0, rec: 0, qualidade: 0 },
      INTERIOR: { ral: 0, rec: 0, qualidade: 0 },
      CAPITAL: { ral: 0, rec: 0, qualidade: 0 },
    };
    for (const c of visibleCfs) {
      base.ALL.ral += c.ral;
      base.ALL.rec += c.rec;
      base.ALL.qualidade += c.qualidade;
      if (base[c.regional]) {
        base[c.regional].ral += c.ral;
        base[c.regional].rec += c.rec;
        base[c.regional].qualidade += c.qualidade;
      }
    }
    return base;
  }, [isMyAreasFiltered, totals, visibleCfs]);

  const visibleNewFeed = useMemo(() => {
    if (!isMyAreasFiltered) return newFeed;
    return {
      ral: newFeed.ral.filter((item) => myAreaSet.has(item.cf)),
      rec: newFeed.rec.filter((item) => myAreaSet.has(item.cf)),
    };
  }, [isMyAreasFiltered, newFeed, myAreaSet]);

  function openMyAreasSelector() {
    setDraftMyAreas(myAreas);
    setShowMyAreasModal(true);
  }

  function applyMyAreas(nextAreas: string[], activate = true) {
    const clean = Array.from(new Set(nextAreas));
    setMyAreas(clean);
    const shouldActivate = activate && clean.length > 0;
    setMyAreasActive(shouldActivate);
    try {
      localStorage.setItem(myAreasStorageKey, JSON.stringify(clean));
      localStorage.setItem(myAreasActiveKey, String(shouldActivate));
    } catch {
      // ignore storage errors
    }
    if (
      shouldActivate &&
      selectedCf &&
      selectedCf !== 'ALL' &&
      !selectedCf.startsWith('REG:') &&
      !clean.includes(selectedCf)
    ) {
      setSelectedCf(null);
    }
    setShowMyAreasModal(false);
  }

  function toggleMyAreasOff() {
    setMyAreasActive(false);
    try {
      localStorage.setItem(myAreasActiveKey, 'false');
    } catch {
      // ignore storage errors
    }
    setShowMyAreasModal(false);
  }

  const activeChartSeries = useMemo(() => {
    if (chartMode === 'QUALIDADE' && cfs.length === 0) {
      return isMyAreasFiltered ? qualChart.filter((q) => myAreaSet.has(q.cf)) : qualChart;
    }
    return visibleCfs.map((item) => ({
      cf: item.cf,
      label: item.label,
      count: chartMode === 'RAL' ? item.ral : chartMode === 'REC' ? item.rec : item.qualidade,
    }));
  }, [cfs.length, visibleCfs, qualChart, chartMode, isMyAreasFiltered, myAreaSet]);

  const maxChartValue = useMemo(() => {
    return Math.max(1, ...activeChartSeries.map((item) => item.count));
  }, [activeChartSeries]);

  const timelineStats = useMemo(() => {
    const areaFiltered = ralTimeline.filter((item) => {
      if ((item.ticket_type || 'RAL') !== timelineTypeFilter) return false;
      if (isMyAreasFiltered && !myAreaSet.has(item.cf)) return false;
      if (timelineAreaFilter === 'ALL') return true;
      if (timelineAreaFilter.startsWith('REG:')) {
        return item.regional === timelineAreaFilter.slice(4);
      }
      return item.cf === timelineAreaFilter;
    });

    const buckets = [
      { id: '0-2h', label: '0–2h', zone: 'within_24h' as const, min: 0, max: 120, items: [] as RalTimelineItem[] },
      { id: '2-4h', label: timelineTypeFilter === 'REC' ? '2–4h (SLA)' : '2–4h', zone: 'within_24h' as const, min: 120, max: 240, items: [] as RalTimelineItem[] },
      { id: '4-6h', label: timelineTypeFilter === 'RAL' ? '4–6h (SLA)' : '4–6h', zone: 'within_24h' as const, min: 240, max: 360, items: [] as RalTimelineItem[] },
      { id: '6-12h', label: '6–12h', zone: 'within_24h' as const, min: 360, max: 720, items: [] as RalTimelineItem[] },
      { id: '12-24h', label: '12–24h', zone: 'within_24h' as const, min: 720, max: 1440, items: [] as RalTimelineItem[] },
      { id: '24-48h', label: '24–48h', zone: 'over_24h' as const, min: 1440, max: 2880, items: [] as RalTimelineItem[] },
      { id: '48-72h', label: '48–72h', zone: 'over_24h' as const, min: 2880, max: 4320, items: [] as RalTimelineItem[] },
      { id: '72h+', label: '+72h', zone: 'over_24h' as const, min: 4320, max: Infinity, items: [] as RalTimelineItem[] },
    ];

    let within24 = 0;
    let over24 = 0;

    for (const item of areaFiltered) {
      const m = item.elapsed_minutes;
      if (m === null || m === undefined) continue;
      if (m <= 1440) within24 += 1;
      else over24 += 1;

      const target = buckets.find((b) => (b.max === Infinity ? m > b.min : m >= b.min && m <= b.max && (b.min === 0 || m > b.min)));
      if (target) target.items.push(item);
    }

    const visibleBuckets = buckets.filter((b) => {
      if (timelineWindowFilter === 'WITHIN_24H') return b.zone === 'within_24h';
      if (timelineWindowFilter === 'OVER_24H') return b.zone === 'over_24h';
      return true;
    });

    const maxBucket = Math.max(1, ...visibleBuckets.map((b) => b.items.length));
    const total = within24 + over24;
    const withinPct = total > 0 ? Math.round((within24 / total) * 100) : 0;
    const overPct = total > 0 ? 100 - withinPct : 0;

    return { buckets: visibleBuckets, maxBucket, within24, over24, total, withinPct, overPct };
  }, [ralTimeline, timelineTypeFilter, timelineAreaFilter, timelineWindowFilter, isMyAreasFiltered, myAreaSet]);

  const regionGroups: Array<{ key: 'ES' | 'INTERIOR' | 'CAPITAL'; title: string; countLabel: string }> = [
    { key: 'ES', title: 'ES', countLabel: '4 CFs' },
    { key: 'INTERIOR', title: 'INTERIOR', countLabel: '6 CFs' },
    { key: 'CAPITAL', title: 'CAPITAL', countLabel: '6 CFs' },
  ];

  const selectedCfMeta = cfs.find((c) => c.cf === selectedCf);
  const selectedScopeHeader = useMemo(() => {
    if (!selectedCf) {
      return { title: '', subtitle: '', ral: 0, rec: 0, qualidade: 0 };
    }
    if (selectedCf === 'ALL') {
      const tot = visibleTotals.ALL || { ral: 0, rec: 0, qualidade: 0 };
      return {
        title: isMyAreasFiltered ? 'MINHAS ÁREAS' : 'TOTAL RRE — Detalhamento por Área',
        subtitle: isMyAreasFiltered
          ? `Áreas selecionadas: ${myAreas.join(', ')}`
          : 'Todas as 16 áreas (ES · Interior · Capital) com notas e tratativas visíveis',
        ral: tot.ral,
        rec: tot.rec,
        qualidade: tot.qualidade,
      };
    }
    if (selectedCf.startsWith('REG:')) {
      const regKey = selectedCf.slice(4);
      const tot = visibleTotals[regKey] || { ral: 0, rec: 0, qualidade: 0 };
      return {
        title: `Regional ${regKey} — Detalhamento por Área`,
        subtitle: `Tickets ativos e notas das áreas da regional ${regKey}`,
        ral: tot.ral,
        rec: tot.rec,
        qualidade: tot.qualidade,
      };
    }
    return {
      title: `CF ${selectedCf}`,
      subtitle: selectedCfMeta?.label || selectedCf,
      ral: selectedCfMeta?.ral ?? 0,
      rec: selectedCfMeta?.rec ?? 0,
      qualidade: selectedCfMeta?.qualidade ?? 0,
    };
  }, [selectedCf, selectedCfMeta, visibleTotals, isMyAreasFiltered, myAreas]);

  return (
    <div className="space-y-6 pb-10">
      {copiedToast && (
        <div className="fixed bottom-5 right-5 z-[100] flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#090C13] border border-emerald-500/40 text-emerald-300 text-xs font-bold shadow-2xl animate-in">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{copiedToast}</span>
        </div>
      )}
      {/* Header Bar */}
      <div
        className={`flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-[#090C13]/90 border border-white/10 rounded-2xl backdrop-blur-xl transition-all ${
          headerCollapsed ? 'px-4 py-3' : 'p-5'
        }`}
      >
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
              Grafana · COP REDE
            </h1>
            {!headerCollapsed && (
              <>
                <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-slate-300">
                  RAL 6h · REC 4h
                </span>
                <span
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-extrabold font-mono shadow-sm"
                  title={
                    syncMeta.manual_updated_at
                      ? `Última carga manual: ${syncMeta.manual_updated_at} por ${syncMeta.manual_updated_by || 'Operador'}`
                      : syncMeta.last_sync_at
                      ? `Última sincronização: ${syncMeta.last_sync_at}`
                      : 'Aguardando carga da base Grafana'
                  }
                >
                  <Clock className="w-3.5 h-3.5 text-emerald-400" />
                  Atualizado em{' '}
                  {(
                    (syncMeta.manual_override_active ? syncMeta.manual_updated_at : null) ||
                    syncMeta.last_sync_at ||
                    syncMeta.manual_updated_at ||
                    ''
                  ).match(/\b(\d{2}:\d{2}(?::\d{2})?)/)?.[1] || '--:--:--'}
                  {(syncMeta.manual_updated_by || syncMeta.last_sync_by) && (
                    <span className="font-sans font-semibold opacity-90">
                      · por {syncMeta.manual_updated_by || syncMeta.last_sync_by}
                    </span>
                  )}
                </span>
              </>
            )}
          </div>
          {!headerCollapsed && (
            <p className="text-xs text-slate-400 mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                Última sincronização:{' '}
                <strong className="text-slate-200">{syncMeta.last_sync_at || 'Aguardando...'}</strong>
                {(syncMeta.last_sync_by || syncMeta.manual_updated_by) && (
                  <span className="text-slate-300">
                    ({syncMeta.last_sync_by || syncMeta.manual_updated_by})
                  </span>
                )}
              </span>
              {syncMeta.manual_updated_at && (
                <>
                  <span className="text-slate-500">•</span>
                  <span>
                    Base manual enviada em <strong className="text-slate-200">{syncMeta.manual_updated_at}</strong>
                    {syncMeta.manual_updated_by ? ` (${syncMeta.manual_updated_by})` : ''}
                  </span>
                </>
              )}
              {syncMeta.manual_override_active && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-200 font-semibold">
                  <Database className="w-3 h-3" />
                  Modo Manual Ativo ({syncMeta.manual_updated_by || 'Operador'} · {syncMeta.manual_updated_at || ''})
                </span>
              )}
              {syncMeta.status === 'error' && (
                <span className="text-red-400 inline-flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" /> Falha na última leitura CSV
                </span>
              )}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!headerCollapsed && (
            <>
              <button
            onClick={openMyAreasSelector}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
              isMyAreasFiltered
                ? 'bg-[#3b82f6]/15 border-[#3b82f6]/60 text-blue-200 hover:bg-[#3b82f6]/25 shadow-lg shadow-blue-500/10'
                : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-200'
            }`}
            title="Selecionar suas áreas (CFs) personalizadas"
          >
            <Layers className={`w-3.5 h-3.5 ${isMyAreasFiltered ? 'text-blue-300' : 'text-slate-300'}`} />
            MINHAS ÁREAS
            {myAreas.length > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                  isMyAreasFiltered
                    ? 'bg-blue-500/30 text-blue-100'
                    : 'bg-white/10 text-slate-300'
                }`}
              >
                {myAreas.length}
              </span>
            )}
          </button>

          {canUploadBase && (
            <>
              <button
                onClick={openManualUploadModal}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 transition"
                title="Subir manualmente as bases RAL (separa RAL e QUA) e/ou REC"
              >
                <Upload className="w-3.5 h-3.5" />
                Atualizar Base Manual
              </button>
              <button
                onClick={() => {
                  setPlanPortError(null);
                  setPlanPortResult(null);
                  setShowPlanPort(true);
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-purple-500/15 hover:bg-purple-500/25 border border-purple-400/40 text-purple-200 transition cursor-pointer"
                title="Colar TXT da planilha para atualizar Equipe, Status e Observação (somente Baixada - BX1)"
              >
                <ClipboardList className="w-3.5 h-3.5" />
                Plan x Port
              </button>
            </>
          )}

          <button
            onClick={handleManualSync}
            disabled={syncing}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 transition disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Sincronizando...' : 'Atualizar Agora'}
          </button>

          <a
            href="/api/grafana/sir-extension.zip"
            download="sir-collector-extension.zip"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-200 transition"
            title="Baixar extensão Chrome/Edge Coletor Grafana (v4.1.0) para teste e coleta automática de 5 em 5 min"
          >
            <Download className="w-3.5 h-3.5" />
            Extensão Coletor (.zip)
          </a>

          <button
            onClick={() => setShowClassSummary(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 transition"
            title="Visualizar e copiar resumo simples de classificações de RAL e REC"
          >
            <ClipboardList className="w-3.5 h-3.5 text-emerald-400" />
            Resumo Classificação
          </button>

          <GrafanaSgoSlideButton />

          {canManageBase && (
            <>
              <button
                onClick={() => {
                  setShowCleared(true);
                  fetchCleared();
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 transition"
              >
                <Archive className="w-3.5 h-3.5 text-amber-400" />
                Sanadas
                <span className="px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-300 text-[10px]">
                  {clearedTotal}
                </span>
              </button>

              <div className="relative" ref={exportMenuRef}>
                <button
                  onClick={() => setShowExportMenu((v) => !v)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#e20613] hover:bg-[#c80510] text-white transition shadow-lg shadow-[#e20613]/20"
                >
                  <Download className="w-3.5 h-3.5" />
                  Exportar CSV
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>

                {showExportMenu && (
                  <div className="absolute right-0 mt-2 w-60 rounded-xl bg-[#10141d] border border-white/15 shadow-2xl p-1.5 z-50">
                    <button
                      onClick={() => handleExportCsv('active')}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs text-slate-200 hover:bg-white/10 transition"
                    >
                      Base Ativa Completa (RAL + REC)
                    </button>
                    {selectedCf && (
                      <button
                        onClick={() => handleExportCsv('filtered')}
                        className="w-full text-left px-3 py-2 rounded-lg text-xs text-emerald-300 hover:bg-white/10 transition"
                      >
                        Exportar Parcial ({selectedCf} · {selectedQueue})
                      </button>
                    )}
                    <button
                      onClick={() => handleExportCsv('cleared')}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs text-amber-300 hover:bg-white/10 transition"
                    >
                      Base Apartada (Falhas Sanadas)
                    </button>
                    <button
                      onClick={() => handleExportCsv('all')}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs text-slate-300 hover:bg-white/10 transition border-t border-white/10 mt-1 pt-2"
                    >
                      Tudo (Ativas + Sanadas)
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
            </>
          )}
          <button
            type="button"
            onClick={() => setShowStatusSummaryModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 transition cursor-pointer"
            title="Resumo do status do acionamento por área (copiar todas as áreas)"
          >
            <ClipboardList className="w-3.5 h-3.5 text-emerald-400" />
            <span>Resumo Status</span>
          </button>
          <button
            type="button"
            onClick={toggleHeaderCollapsed}
            aria-expanded={!headerCollapsed}
            title={headerCollapsed ? 'Expandir parte superior' : 'Encolher parte superior'}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white transition cursor-pointer"
          >
            {headerCollapsed ? (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Expandir</span>
              </>
            ) : (
              <ChevronUp className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Barra de status da atualização minimalista e fundo branco */}
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              syncing || syncFlow?.status === 'collecting'
                ? 'bg-amber-500 animate-pulse'
                : syncFlow?.status === 'error' || syncMeta.status === 'error'
                ? 'bg-red-500'
                : 'bg-emerald-500'
            }`}
          />
          <span className="font-semibold text-slate-900 truncate">
            {syncing || syncFlow?.status === 'collecting'
              ? 'Atualizando via WEB (10.10.62.42:3000)...'
              : syncFlow?.status === 'error'
              ? syncFlow.error_message || 'Falha na coleta direta'
              : syncMeta.last_sync_at
              ? `Atualizado em ${syncMeta.last_sync_at}`
              : 'Aguardando primeira atualização'}
          </span>
          {(syncMeta.last_sync_by || syncMeta.manual_updated_by) && !syncing && (
            <span className="text-slate-500 hidden sm:inline">
              · {syncMeta.last_sync_by || syncMeta.manual_updated_by}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 flex-wrap text-[11px] text-slate-600">
          {syncFlow?.status === 'completed' && (
            <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold">
              RAL {syncFlow.ral_count ?? 0} · REC {syncFlow.rec_count ?? 0} · QUA {syncFlow.qual_count ?? 0}
            </span>
          )}
          <span className="inline-flex items-center gap-1 text-slate-600">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <GrafanaCountdownBadge syncSeconds={syncSeconds} syncTick={syncTick} onRefresh={handleAutoRefresh} />
          </span>
        </div>
      </div>

      {/* Alerta de sincronização / extensão */}
      {syncNotice && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-3 text-sm text-amber-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{syncNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSyncNotice(null)}
            className="text-xs px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-amber-100 cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Buscador estilo Google nas Sanadas */}
      <div className="max-w-3xl mx-auto w-full space-y-2.5">
        <div className="relative flex items-center">
          <Search className="w-4 h-4 text-slate-400 absolute left-4 pointer-events-none" />
          <input
            type="text"
            value={globalClearedQuery}
            onChange={(e) => setGlobalClearedQuery(e.target.value)}
            placeholder="Pesquisar número de RAL, REC, WFC, designação ou endereço (Abertas e Sanadas)..."
            className="w-full h-11 pl-11 pr-10 rounded-full bg-[#090C13]/95 border border-white/15 focus:border-amber-500/60 focus:outline-none text-sm text-white placeholder:text-slate-400 shadow-lg transition"
          />
          {globalClearedQuery && (
            <button
              type="button"
              onClick={() => {
                setGlobalClearedQuery('');
                setGlobalActiveResults(null);
                setGlobalClearedResults(null);
              }}
              className="absolute right-3 p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              title="Limpar pesquisa"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {globalClearedQuery.trim() && (
          <div className="rounded-2xl bg-[#090C13]/95 border border-white/15 shadow-2xl p-4 space-y-4">
            {globalClearedLoading ? (
              <div className="text-xs text-slate-400 py-2 text-center">Pesquisando nas Abertas e Sanadas...</div>
            ) : (!globalActiveResults || globalActiveResults.length === 0) && (!globalClearedResults || globalClearedResults.length === 0) ? (
              <div className="text-xs text-slate-400 py-2 text-center">
                Nenhum ticket encontrado nas Abertas ou Sanadas para <strong className="text-white">{globalClearedQuery}</strong>.
              </div>
            ) : (
              <>
                {globalActiveResults && globalActiveResults.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                      Tickets encontrados nas Abertas ({globalActiveResults.length})
                    </div>
                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                      {globalActiveResults.map((item) => (
                        <button
                          key={`open-${item.id}`}
                          type="button"
                          onClick={() => {
                            setSearchTerm('');
                            setStatusFilter('');
                            setGlobalClearedQuery('');
                            setGlobalActiveResults(null);
                            setGlobalClearedResults(null);
                            setPendingFocusTicketId(item.id);
                            handleSelectQueue(item.cf, item.is_qualidade ? 'QUALIDADE' : item.ticket_type);
                          }}
                          className="w-full text-left rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-emerald-500/30 p-3 space-y-1.5 transition cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold uppercase">
                                ABERTA
                              </span>
                              <span className="text-xs font-mono font-extrabold text-white">
                                {item.ticket_type}-{item.ticket_number}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 text-[10px] font-bold">
                                {item.cf}
                              </span>
                              {item.is_qualidade && (
                                <span className="px-2 py-0.5 rounded bg-purple-500/15 text-purple-300 text-[10px] font-bold">
                                  QUA
                                </span>
                              )}
                              <span className="text-[11px] text-slate-300 font-semibold">{item.designation || '-'}</span>
                            </div>
                            <span className="text-[10px] font-mono text-emerald-300">
                              {item.sla_label || item.abertura_raw || '-'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-300 flex flex-wrap gap-x-4 gap-y-1">
                            <span>Abertura: <strong>{item.abertura_raw || '-'}</strong></span>
                            <span>Status: <strong>{item.status_andamento || 'Sem classificação'}</strong></span>
                            {item.responsible_name && <span>Responsável: <strong>{item.responsible_name}</strong></span>}
                            {item.infra_wfc_number && <span>WFC: <strong>{item.infra_wfc_number}</strong></span>}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {globalClearedResults && globalClearedResults.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                      Tickets encontrados nas Sanadas ({globalClearedResults.length})
                    </div>
                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                      {globalClearedResults.map((item) => (
                        <div
                          key={`cleared-${item.id}`}
                          className="rounded-xl bg-white/[0.03] border border-amber-500/25 p-3 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold uppercase">
                                SANADA
                              </span>
                              <span className="text-xs font-mono font-extrabold text-white">
                                {item.ticket_type}-{item.ticket_number}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 text-[10px] font-bold">
                                {item.cf}
                              </span>
                              {item.is_qualidade && (
                                <span className="px-2 py-0.5 rounded bg-purple-500/15 text-purple-300 text-[10px] font-bold">
                                  QUA
                                </span>
                              )}
                              <span className="text-[11px] text-slate-300 font-semibold">{item.designation || '-'}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] font-mono text-amber-300">
                                Sanado em: {item.cleared_at || '-'}
                              </span>
                              <button
                                type="button"
                                onClick={() => copyText(`cleared-hist-${item.id}`, formatClearedHistory(item))}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-300 text-[10px] font-bold transition cursor-pointer"
                                title="Copiar histórico completo do ticket sanado"
                              >
                                {copiedId === `cleared-hist-${item.id}` ? (
                                  <Check className="w-3 h-3 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                {copiedId === `cleared-hist-${item.id}` ? 'Copiado!' : 'Copiar Histórico'}
                              </button>
                            </div>
                          </div>
                          <div className="text-[11px] text-slate-300 flex flex-wrap gap-x-4 gap-y-1">
                            <span>Abertura: <strong>{item.abertura_raw || '-'}</strong></span>
                            <span>Status: <strong>{item.status_andamento || 'Sem classificação'}</strong></span>
                            {item.responsible_name && <span>Responsável: <strong>{item.responsible_name}</strong></span>}
                            {item.distancia && <span>DIST: <strong>{item.distancia}</strong></span>}
                          </div>
                          {(item.endereco || item.referencia) && (
                            <div className="text-[11px] text-emerald-300">
                              🗺 {item.endereco || '-'} {item.referencia ? `· REF: ${item.referencia}` : ''}
                            </div>
                          )}
                          <TicketPhotosSection
                            source="grafana"
                            isCleared
                            ticketId={item.id}
                            photos={item.photos || []}
                            onPhotosChange={(nextPhotos) =>
                              setGlobalClearedResults((prev) =>
                                prev
                                  ? prev.map((c) => (c.id === item.id ? { ...c, photos: nextPhotos } : c))
                                  : prev
                              )
                            }
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Top KPI Cards */}
      <div className="grafana-board-contrast grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {(isMyAreasFiltered
          ? [
              { key: 'ALL', title: 'MINHAS ÁREAS', isCustom: true },
              ...regionGroups
                .filter((g) => visibleCfs.some((c) => c.regional === g.key))
                .map((g) => ({ key: g.key, title: g.title, isCustom: false })),
            ]
          : [
              { key: 'ALL', title: 'TOTAL RRE', isCustom: false },
              { key: 'ES', title: 'ES', isCustom: false },
              { key: 'INTERIOR', title: 'INTERIOR', isCustom: false },
              { key: 'CAPITAL', title: 'CAPITAL', isCustom: false },
            ]
        ).map((card) => {
          const t = visibleTotals[card.key] || { ral: 0, rec: 0, qualidade: 0 };
          return (
            <div
              key={card.key}
              className={`bg-[#090C13]/95 rounded-2xl p-4 flex flex-col justify-between border ${
                card.isCustom ? 'border-[#3b82f6]/50 shadow-lg shadow-blue-500/5' : 'border-white/10'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                {card.isCustom ? (
                  <button
                    onClick={openMyAreasSelector}
                    className="inline-flex items-center gap-1 text-[11px] font-bold tracking-wider uppercase text-blue-300 hover:text-blue-200 transition"
                    title="Alterar áreas selecionadas"
                  >
                    {card.title}
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <span className="text-[11px] font-bold tracking-wider uppercase text-slate-400">
                    {card.title}
                  </span>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setClassSummaryScope(
                        card.isCustom
                          ? 'visible'
                          : card.key === 'ALL'
                          ? 'all'
                          : (card.key as 'ES' | 'INTERIOR' | 'CAPITAL')
                      );
                      setShowClassSummary(true);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 transition cursor-pointer"
                    title={`Ver resumo de classificações RAL e REC (${card.title})`}
                  >
                    <ClipboardList className="w-3 h-3" />
                    Resumo
                  </button>
                  {card.isCustom && (
                    <button
                      onClick={toggleMyAreasOff}
                      className="text-[10px] font-semibold text-slate-400 hover:text-white underline underline-offset-2 transition"
                    >
                      Ver Todas
                    </button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 mt-3">
                <button
                  type="button"
                  onClick={() =>
                    handleSelectQueue(card.key === 'ALL' ? 'ALL' : `REG:${card.key}`, 'RAL')
                  }
                  title={`Ver detalhamento e notas de RAL (${card.title})`}
                  className="text-left bg-white/[0.03] hover:bg-white/[0.08] border border-white/5 hover:border-white/20 rounded-xl px-2.5 py-2 transition cursor-pointer"
                >
                  <div className="text-[10px] font-semibold text-slate-400">RAL</div>
                  <div className="text-xl font-bold text-white tabular-nums">{t.ral}</div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleSelectQueue(card.key === 'ALL' ? 'ALL' : `REG:${card.key}`, 'REC')
                  }
                  title={`Ver detalhamento e notas de REC (${card.title})`}
                  className="text-left bg-white/[0.03] hover:bg-amber-500/15 border border-white/5 hover:border-amber-400/30 rounded-xl px-2.5 py-2 transition cursor-pointer"
                >
                  <div className="text-[10px] font-semibold text-slate-400">REC</div>
                  <div className="text-xl font-bold text-amber-300 tabular-nums">{t.rec}</div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleSelectQueue(card.key === 'ALL' ? 'ALL' : `REG:${card.key}`, 'QUALIDADE')
                  }
                  title={`Ver detalhamento e notas de RAL de Qualidade (${card.title})`}
                  className="text-left bg-violet-500/10 hover:bg-violet-500/20 border border-violet-500/20 hover:border-violet-400/40 rounded-xl px-2.5 py-2 transition cursor-pointer"
                >
                  <div className="text-[10px] font-semibold text-violet-300">QUALID.</div>
                  <div className="text-xl font-bold text-violet-200 tabular-nums">{t.qualidade}</div>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Main Board: 16 CFs Grid + Right New Faults Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="grafana-board-contrast xl:col-span-9 space-y-3">
          {loading ? (
            <div className="bg-[#090C13]/90 border border-white/10 rounded-2xl p-10 text-center text-sm text-slate-400">
              Sincronizando quadro COP REDE...
            </div>
          ) : (
            regionGroups.map((group) => {
              const groupCfs = visibleCfs.filter((c) => c.regional === group.key);
              if (isMyAreasFiltered && groupCfs.length === 0) return null;
              return (
                <div
                  key={group.key}
                  className="bg-[#090C13]/90 border border-white/10 rounded-2xl p-3.5 flex flex-col lg:flex-row gap-3"
                >
                  <div className="lg:w-28 shrink-0 border-l-2 border-[#3b82f6] pl-3 flex flex-row lg:flex-col justify-between lg:justify-center">
                    <span className="text-xs font-bold tracking-wider text-white uppercase">
                      {group.title}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {groupCfs.length} {groupCfs.length === 1 ? 'CF' : 'CFs'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 flex-1">
                    {groupCfs.map((cfItem) => {
                      const hasNew = cfItem.new_ral > 0 || cfItem.new_rec > 0 || cfItem.new_qualidade > 0;
                      const isCfActive = selectedCf === cfItem.cf;
                      return (
                        <div
                          key={cfItem.cf}
                          className={`relative rounded-xl p-2.5 border transition ${
                            isCfActive
                              ? 'bg-[#121826] border-[#e20613]/70 shadow-lg shadow-[#e20613]/10'
                              : 'bg-[#0d111a] border-white/10 hover:border-white/20'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 mb-2">
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white leading-tight flex items-center gap-1.5">
                                {cfItem.cf}
                                {hasNew && (
                                  <span className="px-1.5 py-0.2 rounded-full bg-[#e20613] text-white text-[9px] font-bold uppercase animate-pulse">
                                    Novo
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate" title={cfItem.label}>
                                {cfItem.label}
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-1">
                            <button
                              onClick={() => handleSelectQueue(cfItem.cf, 'RAL')}
                              className={`rounded-lg py-1.5 px-1 border text-center transition hover:brightness-125 ${getCountTone(
                                cfItem.ral,
                                'RAL'
                              )} ${
                                isCfActive && selectedQueue === 'RAL' ? 'ring-1 ring-white/70' : ''
                              }`}
                              title={`Ver RALs de ${cfItem.cf}`}
                            >
                              <div className="text-[9px] font-semibold uppercase opacity-80">RAL</div>
                              <div className="text-sm font-bold tabular-nums">{cfItem.ral}</div>
                            </button>

                            <button
                              onClick={() => handleSelectQueue(cfItem.cf, 'REC')}
                              className={`rounded-lg py-1.5 px-1 border text-center transition hover:brightness-125 ${getCountTone(
                                cfItem.rec,
                                'REC'
                              )} ${
                                isCfActive && selectedQueue === 'REC' ? 'ring-1 ring-white/70' : ''
                              }`}
                              title={`Ver RECs de ${cfItem.cf}`}
                            >
                              <div className="text-[9px] font-semibold uppercase opacity-80">REC</div>
                              <div className="text-sm font-bold tabular-nums">{cfItem.rec}</div>
                            </button>

                            <button
                              onClick={() => handleSelectQueue(cfItem.cf, 'QUALIDADE')}
                              className={`rounded-lg py-1.5 px-1 border text-center transition hover:brightness-125 ${getCountTone(
                                cfItem.qualidade,
                                'QUALIDADE'
                              )} ${
                                isCfActive && selectedQueue === 'QUALIDADE'
                                  ? 'ring-1 ring-violet-300'
                                  : ''
                              }`}
                              title={`Ver RAL de Qualidade de ${cfItem.cf}`}
                            >
                              <div className="text-[9px] font-semibold uppercase opacity-80">QUAL</div>
                              <div className="text-sm font-bold tabular-nums">{cfItem.qualidade}</div>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Right Panel: New Faults Signal */}
        <div className="xl:col-span-3 bg-[#090C13]/95 border border-white/10 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#e20613]" />
              Novas Falhas
            </span>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white/10 text-slate-200">
              {visibleNewFeed.ral.length + visibleNewFeed.rec.length}
            </span>
          </div>

          <div className="divide-y divide-white/10">
            <div className="p-3">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-300 mb-2">
                <span>RAL</span>
                <span className="px-1.5 py-0.5 rounded bg-white/5 text-slate-400">
                  {visibleNewFeed.ral.length}
                </span>
              </div>
              {visibleNewFeed.ral.length === 0 ? (
                <p className="text-xs italic text-slate-500 py-3 text-center">
                  Nenhuma nova RAL nas suas áreas.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {visibleNewFeed.ral.map((item) => (
                    <div
                      key={item.id}
                      onClick={() =>
                        handleSelectQueue(item.cf, item.is_qualidade ? 'QUALIDADE' : 'RAL')
                      }
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          handleSelectQueue(item.cf, item.is_qualidade ? 'QUALIDADE' : 'RAL');
                        }
                      }}
                      className="w-full text-left p-2 rounded-xl bg-white/[0.03] hover:bg-white/10 border border-white/10 transition cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1 min-w-0">
                          <a
                            href={buildSirTicketUrl(item.ticket_number, 'RAL', item.abertura_raw)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => {
                              e.stopPropagation();
                              copyQuickText(`feed-ral-num-${item.id}`, item.ticket_number, true);
                            }}
                            onCopy={(e) => {
                              e.preventDefault();
                              e.clipboardData.setData('text/plain', extractTicketNumberOnly(item.ticket_number));
                            }}
                            title={`Abrir ${item.ticket_number} no SIR e copiar número (${extractTicketNumberOnly(item.ticket_number)})`}
                            className="inline-flex items-center gap-1 text-xs font-bold text-white hover:text-sky-300 hover:underline transition select-text cursor-pointer"
                            data-allow-copy="true"
                          >
                            <span>{item.ticket_number}</span>
                          </a>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              copyQuickText(`feed-ral-num-${item.id}`, item.ticket_number, true);
                            }}
                            title={`Copiar apenas o número: ${extractTicketNumberOnly(item.ticket_number)}`}
                            className="p-0.5 rounded hover:bg-white/10 text-slate-400 hover:text-sky-300 transition shrink-0 cursor-pointer"
                          >
                            {copiedId === `feed-ral-num-${item.id}` ? (
                              <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                            ) : (
                              <Copy className="w-3 h-3 shrink-0" />
                            )}
                          </button>
                        </div>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#e20613]/20 text-red-300 shrink-0">
                          {item.cf}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1 mt-0.5">
                        {item.designation && item.designation !== '-' ? (
                          <a
                            href={buildCritelDesignationUrl(item.designation)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => {
                              e.stopPropagation();
                              copyQuickText(`feed-ral-desig-${item.id}`, item.designation);
                            }}
                            title={`Abrir trecho ${item.designation} no Critel`}
                            className="text-[11px] text-slate-400 hover:text-sky-300 hover:underline truncate select-text transition cursor-pointer"
                            data-allow-copy="true"
                          >
                            {item.designation}
                          </a>
                        ) : (
                          <div className="text-[11px] text-slate-400 truncate select-text" data-allow-copy="true">
                            {item.designation}
                          </div>
                        )}
                        {item.designation && item.designation !== '-' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              copyQuickText(`feed-ral-desig-${item.id}`, item.designation);
                            }}
                            title="Copiar trecho"
                            className="p-0.5 rounded hover:bg-white/10 text-slate-500 hover:text-white transition shrink-0 cursor-pointer"
                          >
                            {copiedId === `feed-ral-desig-${item.id}` ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-3">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-300 mb-2">
                <span>REC</span>
                <span className="px-1.5 py-0.5 rounded bg-white/5 text-slate-400">
                  {visibleNewFeed.rec.length}
                </span>
              </div>
              {visibleNewFeed.rec.length === 0 ? (
                <p className="text-xs italic text-slate-500 py-3 text-center">
                  Nenhuma nova REC nas suas áreas.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {visibleNewFeed.rec.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => handleSelectQueue(item.cf, 'REC')}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          handleSelectQueue(item.cf, 'REC');
                        }
                      }}
                      className="w-full text-left p-2 rounded-xl bg-white/[0.03] hover:bg-white/10 border border-white/10 transition cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1 min-w-0">
                          <a
                            href={buildSirTicketUrl(item.ticket_number, 'REC', item.abertura_raw, item.designation)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => {
                              e.stopPropagation();
                              copyQuickText(`feed-rec-num-${item.id}`, item.ticket_number, true);
                            }}
                            onCopy={(e) => {
                              e.preventDefault();
                              e.clipboardData.setData('text/plain', extractTicketNumberOnly(item.ticket_number));
                            }}
                            title={`Abrir ${item.ticket_number} no SIR e copiar número (${extractTicketNumberOnly(item.ticket_number)})`}
                            className="inline-flex items-center gap-1 text-xs font-bold text-white hover:text-sky-300 hover:underline transition select-text cursor-pointer"
                            data-allow-copy="true"
                          >
                            <span>{item.ticket_number}</span>
                          </a>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              copyQuickText(`feed-rec-num-${item.id}`, item.ticket_number, true);
                            }}
                            title={`Copiar apenas o número: ${extractTicketNumberOnly(item.ticket_number)}`}
                            className="p-0.5 rounded hover:bg-white/10 text-slate-400 hover:text-sky-300 transition shrink-0 cursor-pointer"
                          >
                            {copiedId === `feed-rec-num-${item.id}` ? (
                              <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                            ) : (
                              <Copy className="w-3 h-3 shrink-0" />
                            )}
                          </button>
                        </div>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 shrink-0">
                          {item.cf}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1 mt-0.5">
                        {item.designation && item.designation !== '-' ? (
                          <a
                            href={buildCritelDesignationUrl(item.designation)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => {
                              e.stopPropagation();
                              copyQuickText(`feed-rec-desig-${item.id}`, item.designation || item.cliente);
                            }}
                            title={`Abrir trecho ${item.designation} no Critel`}
                            className="text-[11px] text-slate-400 hover:text-sky-300 hover:underline truncate select-text transition cursor-pointer"
                            data-allow-copy="true"
                          >
                            {item.designation || item.cliente}
                          </a>
                        ) : (
                          <div className="text-[11px] text-slate-400 truncate select-text" data-allow-copy="true">
                            {item.cliente || item.designation}
                          </div>
                        )}
                        {(item.designation || item.cliente) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              copyQuickText(`feed-rec-desig-${item.id}`, item.designation || item.cliente);
                            }}
                            title="Copiar trecho"
                            className="p-0.5 rounded hover:bg-white/10 text-slate-500 hover:text-white transition shrink-0 cursor-pointer"
                          >
                            {copiedId === `feed-rec-desig-${item.id}` ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Janela Pop-up do CF (idêntica ao layout solicitado) */}
      {selectedCf && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
          onClick={() => setSelectedCf(null)}
        >
          <div
            className="relative w-full max-w-6xl max-h-[92vh] rounded-3xl bg-[#090C13] border border-white/15 shadow-2xl flex flex-col overflow-hidden animate-in"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Header: CF Title + Action Buttons (Clipboard, Associar, CSV, Close) */}
            <div className="px-5 pt-4 pb-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-white/[0.05] border border-white/10 flex items-center justify-center text-white shrink-0">
                  <Ticket className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-extrabold text-white leading-tight tracking-tight">
                    {selectedScopeHeader.title}
                  </h2>
                  <p className="text-xs text-slate-400 truncate">
                    {selectedScopeHeader.subtitle}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {/* Green Clipboard Copy All Button */}
                <button
                  type="button"
                  onClick={handleCopyAllArea}
                  disabled={filteredTickets.length === 0}
                  title="Copiar todos os tickets desta fila"
                  className="w-9 h-9 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 flex items-center justify-center transition disabled:opacity-40 cursor-pointer"
                >
                  {copiedId === 'batch' ? (
                    <Check className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <ClipboardList className="w-4 h-4" />
                  )}
                </button>

                {/* Associar Button */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAssociarModal((v) => !v);
                      setAssociarQuery('');
                    }}
                    disabled={filteredTickets.length === 0}
                    className="h-9 px-3.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-300 text-xs font-bold inline-flex items-center gap-1.5 transition disabled:opacity-40 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>
                      Associar
                      {selectedTicketIds.length > 0 ? ` (${selectedTicketIds.length})` : ''}
                    </span>
                  </button>

                  {showAssociarModal && (
                    <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-[#10141d] border border-white/20 shadow-2xl p-3 z-50 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                          {selectedTicketIds.length > 0
                            ? `Associar ${selectedTicketIds.length} ticket(s)`
                            : `Associar todos (${filteredTickets.length})`}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowAssociarModal(false)}
                          className="p-1 rounded-lg hover:bg-white/10 text-slate-400"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        autoFocus
                        value={associarQuery}
                        onChange={(e) => setAssociarQuery(e.target.value)}
                        placeholder="Buscar técnico / responsável..."
                        className="w-full px-2.5 py-1.5 rounded-xl bg-[#090C13] border border-white/15 text-xs text-white focus:outline-none focus:border-indigo-400"
                      />
                      <div className="max-h-44 overflow-y-auto divide-y divide-white/5 rounded-xl border border-white/10">
                        <button
                          type="button"
                          disabled={associating}
                          onClick={() => handleBulkAssociate(null)}
                          className="w-full text-left px-3 py-2 text-xs text-red-300 hover:bg-white/10 transition"
                        >
                          Remover responsável atribuído
                        </button>
                        {peopleList
                          .filter((p) => {
                            const q = associarQuery.trim().toLowerCase();
                            if (!q) return true;
                            return (
                              p.name.toLowerCase().includes(q) ||
                              p.username.toLowerCase().includes(q)
                            );
                          })
                          .slice(0, 12)
                          .map((p) => (
                            <button
                              key={p.key}
                              type="button"
                              disabled={associating}
                              onClick={() => handleBulkAssociate(p)}
                              className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-white/10 flex items-center justify-between gap-2 transition"
                            >
                              <span className="truncate font-semibold">{p.name}</span>
                              <span className="text-[10px] text-slate-400 shrink-0">
                                {p.role || p.company}
                              </span>
                            </button>
                          ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* CSV Export Button */}
                <button
                  type="button"
                  onClick={() => handleExportCsv('filtered')}
                  className="h-9 px-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/15 text-white text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer"
                >
                  <span>CSV</span>
                  <Download className="w-3.5 h-3.5" />
                </button>

                {/* Close Button */}
                <button
                  type="button"
                  onClick={() => setSelectedCf(null)}
                  className="w-9 h-9 rounded-full bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-slate-300 hover:text-white flex items-center justify-center transition cursor-pointer"
                  title="Fechar janela"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Resumo do status dentro da área (desconsiderando RALs de Qualidade) */}
            {filteredTickets.length > 0 && (() => {
              const nonQualTickets = filteredTickets.filter(
                (tk) => !tk.is_qualidade && (tk.tipo_ral || '').trim().toUpperCase() !== 'QUALIDADE',
              );
              if (nonQualTickets.length === 0) return null;
              const counts: Record<string, number> = {};
              for (const tk of nonQualTickets) {
                const st = (tk.status_andamento || '').trim() || 'Sem classificação';
                counts[st] = (counts[st] || 0) + 1;
              }
              const entries = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'));
              const prefix = selectedCf.startsWith('REG:') ? `Regional ${selectedCf.slice(4)}` : selectedCf === 'ALL' ? 'Todas' : `CF ${selectedCf}`;
              const copyAreaLine = `${prefix} - ${entries.map(([st, n]) => `${n} ${st}`).join(' ; ')}`;
              return (
                <div className="px-5 py-2 border-b border-white/10 bg-white/[0.02] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="font-bold text-slate-400 mr-1">Resumo do status:</span>
                    {entries.map(([st, n]) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter((prev) => (prev === st ? '' : st))}
                        className={`px-2 py-0.5 rounded-md border font-semibold transition cursor-pointer ${
                          statusFilter === st
                            ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200'
                            : 'bg-white/[0.04] border-white/10 text-slate-200 hover:border-white/25'
                        }`}
                      >
                        <strong className="text-white">{n}</strong> {st}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText('area-status-summary', copyAreaLine)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 transition cursor-pointer shrink-0"
                  >
                    {copiedId === 'area-status-summary' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedId === 'area-status-summary' ? 'Copiado!' : 'Copiar Resumo'}
                  </button>
                </div>
              );
            })()}

            {/* Queue Tabs with Red Active Underline: RAL (n) | REC (n) | RAL Qualidade (n) */}
            <div className="px-5 border-b border-white/10 flex items-center gap-6">
              {(
                [
                  { id: 'RAL' as QueueType, label: 'RAL', count: selectedScopeHeader.ral },
                  { id: 'REC' as QueueType, label: 'REC', count: selectedScopeHeader.rec },
                  {
                    id: 'QUALIDADE' as QueueType,
                    label: 'RAL Qualidade',
                    count: selectedScopeHeader.qualidade,
                  },
                ]
              ).map((tab) => {
                const active = selectedQueue === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSelectQueue(selectedCf, tab.id)}
                    className={`py-2.5 text-xs font-bold border-b-2 transition cursor-pointer ${
                      active
                        ? 'border-[#e20613] text-[#e20613]'
                        : 'border-transparent text-slate-400 hover:text-white'
                    }`}
                  >
                    {tab.label} ({tab.count})
                  </button>
                );
              })}
            </div>

            {/* Search Input + Filter & Grid Buttons */}
            <div className="px-5 py-3 border-b border-white/10 space-y-2.5">
              <div className="flex items-center gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Filtrar tickets..."
                    className="w-full h-10 pl-10 pr-4 rounded-xl bg-[#0d111a] border border-white/15 text-xs sm:text-sm text-white placeholder-slate-400 focus:outline-none focus:border-[#e20613]"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setShowFilterBar((v) => !v)}
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center transition cursor-pointer shrink-0 ${
                    showFilterBar || statusFilter
                      ? 'bg-[#e20613]/15 border-[#e20613]/40 text-red-300'
                      : 'bg-white/[0.04] hover:bg-white/[0.1] border-white/15 text-slate-300'
                  }`}
                  title="Filtros de status e ordenação"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setCompactGrid((v) => !v)}
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center transition cursor-pointer shrink-0 ${
                    compactGrid
                      ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-300'
                      : 'bg-white/[0.04] hover:bg-white/[0.1] border-white/15 text-slate-300'
                  }`}
                  title="Alternar disposição dos cards"
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
              </div>

              {selectedTicketIds.length > 0 && (() => {
                const selectedLinkedCount = tickets.filter(
                  (t) => selectedTicketIds.includes(t.id) && ticketLinkMap.has(t.ticket_key)
                ).length;
                return (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/30 text-xs">
                  <div className="flex items-center gap-2 text-red-400 font-semibold">
                    <Link2 className="w-4 h-4 shrink-0" />
                    <span>
                      {selectedTicketIds.length === 1
                        ? selectedLinkedCount === 1
                          ? '1 falha ligada selecionada — clique em Desligar ou selecione mais para interligar'
                          : '1 falha selecionada — selecione mais falhas para interligar'
                        : `${selectedTicketIds.length} falhas selecionadas`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {selectedLinkedCount > 0 && (
                      <button
                        type="button"
                        onClick={handleUnlinkSelectedTickets}
                        disabled={linkingEvents}
                        className="h-7 px-3 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition"
                      >
                        <Unlink className="w-3.5 h-3.5" />
                        {linkingEvents
                          ? 'Desligando...'
                          : `Desligar (${selectedLinkedCount})`}
                      </button>
                    )}
                    {selectedTicketIds.length >= 2 && (
                      <button
                        type="button"
                        onClick={handleCreateLinkedEvent}
                        disabled={linkingEvents}
                        className="h-7 px-3 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        {linkingEvents
                          ? 'Ligando...'
                          : `Ligar Falhas (${selectedTicketIds.length})`}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedTicketIds([])}
                      className="h-7 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 font-semibold cursor-pointer"
                    >
                      Limpar
                    </button>
                  </div>
                </div>
                );
              })()}

              {showFilterBar && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="px-3 py-1.5 rounded-xl bg-[#0d111a] border border-white/15 text-xs text-slate-200 focus:outline-none"
                    >
                      <option value="">Todos os status</option>
                      {ALL_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    {selectedTicketIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedTicketIds([])}
                        className="text-xs text-slate-400 hover:text-white underline cursor-pointer"
                      >
                        Limpar seleção ({selectedTicketIds.length})
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-400 mr-1">Ordenar:</span>
                    {(
                      [
                        { id: 'abertura', label: 'Abertura' },
                        { id: 'classification', label: 'Status' },
                        { id: 'cliente', label: 'Tipo / Cliente' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          if (sortField === opt.id) setSortAsc((v) => !v);
                          else {
                            setSortField(opt.id);
                            setSortAsc(true);
                          }
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                          sortField === opt.id
                            ? 'bg-white/15 border-white/30 text-white'
                            : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        {opt.label} {sortField === opt.id ? (sortAsc ? '↑' : '↓') : ''}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Tickets Grid Area */}
            <div className="flex-1 overflow-y-auto p-5">
              {loadingTickets ? (
                <div className="py-16 text-center text-sm text-slate-400">
                  Carregando tickets de CF {selectedCf}...
                </div>
              ) : filteredTickets.length === 0 ? (
                <div className="py-16 text-center text-sm text-slate-400">
                  Nenhum ticket encontrado neste filtro.
                </div>
              ) : (
                <div
                  className={`grid grid-cols-1 ${
                    compactGrid ? 'md:grid-cols-2' : 'md:grid-cols-2 xl:grid-cols-3'
                  } gap-3.5`}
                >
                  {filteredTickets.map((t, idx) => {
                    const isSelected = selectedTicketIds.includes(t.id);
                    const linkInfo = ticketLinkMap.get(t.ticket_key);
                    const linkEventId = linkInfo?.event.id;
                    const sameGroup = (otherIdx: number) =>
                      Boolean(
                        linkEventId &&
                          filteredTickets[otherIdx] &&
                          ticketLinkMap.get(filteredTickets[otherIdx].ticket_key)?.event.id ===
                            linkEventId
                      );
                    const hasRightLink2Col = idx % 2 < 1 && sameGroup(idx + 1);
                    const hasBottomLink2Col = sameGroup(idx + 2);
                    const hasRightLink3Col = idx % 3 < 2 && sameGroup(idx + 1);
                    const hasBottomLink3Col = sameGroup(idx + 3);
                    const hasBottomLink1Col = sameGroup(idx + 1);

                    const hasExtraInfo =
                      Boolean(t.responsible_name) ||
                      Boolean(t.distancia) ||
                      Boolean(t.referencia) ||
                      Boolean(t.endereco) ||
                      (t.notes && t.notes.length > 0) ||
                      (t.status_andamento && t.status_andamento !== 'Sem classificação');
                    const stStyle =
                      STATUS_STYLES[t.status_andamento] || STATUS_STYLES['Sem classificação'];

                    return (
                      <div
                        key={t.id}
                        id={`grafana-card-${t.id}`}
                        onClick={() => setDetailTicketId(t.id)}
                        style={
                          t.status_andamento && t.status_andamento !== 'Sem classificação'
                            ? { borderLeftWidth: '4px', borderLeftColor: stStyle.bgHex }
                            : undefined
                        }
                        className={`relative group rounded-2xl p-4 bg-[#0d111a] border transition-all flex flex-col justify-between gap-3 cursor-pointer ${
                          isSelected
                            ? 'border-indigo-500 ring-1 ring-indigo-500/40'
                            : linkInfo
                            ? 'border-red-500/50 ring-1 ring-red-500/30 shadow-sm'
                            : 'border-white/15 hover:border-white/30 shadow-sm'
                        }`}
                      >
                        {/* Simbologia de ligação horizontal entre cards (2 cols) */}
                        {hasRightLink2Col && (
                          <div
                            className={`hidden md:flex ${
                              compactGrid ? '' : 'xl:hidden'
                            } pointer-events-none absolute -right-[21px] top-1/2 -translate-y-1/2 z-20 items-center justify-center`}
                            title="Falhas interligadas"
                          >
                            <span className="w-7 h-7 rounded-full bg-red-600 text-white shadow-md flex items-center justify-center ring-2 ring-white/90">
                              <Link2 className="w-4 h-4 stroke-[2.5]" />
                            </span>
                          </div>
                        )}
                        {/* Simbologia de ligação horizontal entre cards (3 cols) */}
                        {!compactGrid && hasRightLink3Col && (
                          <div
                            className="hidden xl:flex pointer-events-none absolute -right-[21px] top-1/2 -translate-y-1/2 z-20 items-center justify-center"
                            title="Falhas interligadas"
                          >
                            <span className="w-7 h-7 rounded-full bg-red-600 text-white shadow-md flex items-center justify-center ring-2 ring-white/90">
                              <Link2 className="w-4 h-4 stroke-[2.5]" />
                            </span>
                          </div>
                        )}
                        {/* Simbologia de ligação vertical entre cards (1 col mobile) */}
                        {hasBottomLink1Col && (
                          <div
                            className="flex md:hidden pointer-events-none absolute -bottom-[21px] left-1/2 -translate-x-1/2 z-20 items-center justify-center"
                            title="Falhas interligadas"
                          >
                            <span className="w-7 h-7 rounded-full bg-red-600 text-white shadow-md flex items-center justify-center ring-2 ring-white/90">
                              <Link2 className="w-4 h-4 stroke-[2.5] rotate-90" />
                            </span>
                          </div>
                        )}
                        {/* Simbologia de ligação vertical entre cards (2 cols) */}
                        {hasBottomLink2Col && (
                          <div
                            className={`hidden md:flex ${
                              compactGrid ? '' : 'xl:hidden'
                            } pointer-events-none absolute -bottom-[21px] left-1/2 -translate-x-1/2 z-20 items-center justify-center`}
                            title="Falhas interligadas"
                          >
                            <span className="w-7 h-7 rounded-full bg-red-600 text-white shadow-md flex items-center justify-center ring-2 ring-white/90">
                              <Link2 className="w-4 h-4 stroke-[2.5] rotate-90" />
                            </span>
                          </div>
                        )}
                        {/* Simbologia de ligação vertical entre cards (3 cols) */}
                        {!compactGrid && hasBottomLink3Col && (
                          <div
                            className="hidden xl:flex pointer-events-none absolute -bottom-[21px] left-1/2 -translate-x-1/2 z-20 items-center justify-center"
                            title="Falhas interligadas"
                          >
                            <span className="w-7 h-7 rounded-full bg-red-600 text-white shadow-md flex items-center justify-center ring-2 ring-white/90">
                              <Link2 className="w-4 h-4 stroke-[2.5] rotate-90" />
                            </span>
                          </div>
                        )}

                        <div className="space-y-2.5">
                          {linkInfo && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-red-500/15 text-red-400 border border-red-500/35">
                                <Link2 className="w-3 h-3" />
                                Falha Ligada #{linkInfo.groupNumber} ({linkInfo.event.ticket_keys.length})
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleUnlinkEventItem(linkInfo.event.id, t.ticket_key);
                                }}
                                title="Desligar esta falha do grupo"
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold text-red-400 hover:bg-red-500/15 cursor-pointer transition"
                              >
                                <Unlink className="w-3 h-3" />
                                Desligar
                              </button>
                            </div>
                          )}
                          {/* Top Row: Circle Selector + CF Pill + Ticket Number + SLA Badge */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleSelectTicket(t.id);
                                }}
                                className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition cursor-pointer ${
                                  isSelected
                                    ? 'bg-indigo-500 border-indigo-500 text-white'
                                    : 'border-slate-400/50 bg-white/[0.04] hover:border-indigo-400'
                                }`}
                                title="Selecionar ticket para associação"
                              >
                                {isSelected && <Check className="w-3 h-3" />}
                              </button>

                              <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-indigo-500/15 text-indigo-300 border border-indigo-500/25 shrink-0">
                                {t.cf}
                              </span>

                              <div className="inline-flex items-center gap-1.5 min-w-0">
                                <a
                                  href={buildSirTicketUrl(t.ticket_number, t.ticket_type, t.abertura_raw, t.designation)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    copyQuickText(`num-${t.id}`, t.ticket_number, true);
                                  }}
                                  onCopy={(e) => {
                                    e.preventDefault();
                                    e.clipboardData.setData('text/plain', extractTicketNumberOnly(t.ticket_number));
                                  }}
                                  data-allow-copy="true"
                                  title={`Abrir ${t.ticket_number} no SIR e copiar número (${extractTicketNumberOnly(t.ticket_number)})`}
                                  className="text-[15px] font-extrabold text-white hover:text-sky-300 hover:underline tracking-tight truncate select-text transition cursor-pointer"
                                >
                                  {t.ticket_number}
                                </a>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    copyQuickText(`num-${t.id}`, t.ticket_number, true);
                                  }}
                                  title={`Copiar apenas o número: ${extractTicketNumberOnly(t.ticket_number)}`}
                                  className="p-1 rounded-md hover:bg-white/10 text-slate-400 hover:text-sky-300 shrink-0 transition cursor-pointer"
                                >
                                  {copiedId === `num-${t.id}` ? (
                                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-400 shrink-0">
                                      <Check className="w-3.5 h-3.5" />
                                      {extractTicketNumberOnly(t.ticket_number)}
                                    </span>
                                  ) : (
                                    <Copy className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                </button>
                              </div>
                            </div>

                            {/* SLA Badge (identical to screenshot) */}
                            {t.sla_status === 'overdue' ? (
                              <div className="shrink-0 px-2.5 py-1 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 flex items-center gap-1.5">
                                <Clock className="w-3.5 h-3.5 shrink-0" />
                                <div className="text-right leading-none">
                                  <div className="text-[9px] font-extrabold uppercase tracking-wide">
                                    SLA PERDIDO
                                  </div>
                                  <div className="text-[10px] font-bold font-mono mt-0.5">
                                    {formatCompactSlaTime(t)}
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <div className="shrink-0 px-2.5 py-1 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 flex items-center gap-1.5 text-[11px] font-extrabold font-mono">
                                <Clock className="w-3.5 h-3.5 shrink-0" />
                                <span>{formatCompactSlaTime(t)}</span>
                              </div>
                            )}
                          </div>

                          {/* Middle Row 1: Calendar Date + Tag Tipo RAL / Cliente */}
                          <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-400 flex-wrap">
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              {t.abertura_raw || '-'}
                            </span>
                            <span className="inline-flex items-center gap-1 uppercase truncate max-w-[180px]">
                              <Tag className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span className="truncate">
                                {t.ticket_type === 'REC'
                                  ? t.cliente || 'REC'
                                  : t.tipo_ral || 'RAL'}
                              </span>
                            </span>
                          </div>

                          {/* Middle Row 2: Green Dot + Monospace Designation (clickable to Critel) */}
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                            {t.designation && t.designation !== '-' ? (
                              <a
                                href={buildCritelDesignationUrl(t.designation)}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  copyQuickText(`card-desig-${t.id}`, t.designation);
                                }}
                                data-allow-copy="true"
                                className="text-xs font-mono font-bold text-slate-200 hover:text-sky-300 hover:underline truncate select-text transition cursor-pointer"
                                title={`Abrir trecho ${t.designation} no Critel`}
                              >
                                {t.designation}
                              </a>
                            ) : (
                              <span
                                className="text-xs font-mono font-bold text-slate-200 truncate select-text"
                                title={t.designation || '-'}
                              >
                                {t.designation || '-'}
                              </span>
                            )}
                          </div>

                          {/* Detalhamento Operacional e Notas Visíveis Diretamente (sem precisar de 2º clique) */}
                          {hasExtraInfo && (
                            <div className="space-y-2 pt-1.5 border-t border-white/[0.07]">
                              {/* Badges de Status, Técnico Responsável, DIST e REF */}
                              {(
                                (t.status_andamento && t.status_andamento !== 'Sem classificação') ||
                                Boolean(t.responsible_name) ||
                                Boolean(t.distancia) ||
                                Boolean(t.referencia)
                              ) && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {t.status_andamento && t.status_andamento !== 'Sem classificação' && (
                                    <button
                                      type="button"
                                      data-status-badge="true"
                                      style={getStatusBadgeInlineStyle(stStyle)}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setOpenStatusFor((curr) => (curr === t.id ? null : t.id));
                                      }}
                                      title="Clique para alterar o status do acionamento"
                                      className="px-2.5 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide border shadow-sm transition hover:brightness-105 cursor-pointer"
                                    >
                                      {stStyle.label}
                                    </button>
                                  )}
                                  {t.responsible_name && (
                                    <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-blue-500/15 text-blue-300 border border-blue-500/30 truncate max-w-[180px]">
                                      👷 {t.responsible_name}
                                    </span>
                                  )}
                                  {t.distancia && (
                                    <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                      DIST: {t.distancia}
                                    </span>
                                  )}
                                  {t.referencia && (
                                    <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30 truncate max-w-[200px]" title={t.referencia}>
                                      REF: {t.referencia}
                                    </span>
                                  )}
                                </div>
                              )}

                              {/* Endereço visível diretamente no card */}
                              {t.endereco && (
                                <div
                                  className="text-[11px] text-emerald-300/95 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-2.5 py-1.5 flex items-start gap-1.5 select-text"
                                  data-allow-copy="true"
                                >
                                  <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                                  <span className="break-words leading-snug">{t.endereco}</span>
                                </div>
                              )}

                              {/* Notas visíveis integralmente no card sem precisar clicar novamente no quadrado */}
                              {t.notes && t.notes.length > 0 && (
                                <div
                                  className="space-y-1.5"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                                    <span>📝 Notas ({t.notes.length})</span>
                                  </div>
                                  {t.notes.map((n) => (
                                    <div
                                      key={n.id}
                                      className="rounded-xl bg-white/[0.04] border-l-2 border-[#3b82f6] border border-white/10 px-2.5 py-2 space-y-1"
                                    >
                                      {editingNoteId === n.id ? (
                                        <div className="space-y-1.5">
                                          <textarea
                                            rows={2}
                                            value={editNoteText}
                                            onChange={(e) => setEditNoteText(e.target.value)}
                                            className="w-full px-2 py-1.5 rounded-lg bg-[#090C13] border border-white/15 text-xs text-white focus:outline-none focus:border-[#3b82f6]"
                                          />
                                          <div className="flex justify-end gap-1.5">
                                            <button
                                              type="button"
                                              onClick={() => setEditingNoteId(null)}
                                              className="px-2 py-0.5 rounded text-[11px] text-slate-400 hover:text-white cursor-pointer"
                                            >
                                              Cancelar
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => handleSaveEditNote(t.id, n.id)}
                                              className="px-2.5 py-0.5 rounded bg-[#3b82f6] text-white text-[11px] font-bold cursor-pointer"
                                            >
                                              Salvar
                                            </button>
                                          </div>
                                        </div>
                                      ) : (
                                        <div className="flex items-start justify-between gap-2">
                                          <div className="min-w-0 flex-1">
                                            <p
                                              className="text-xs text-slate-100 whitespace-pre-wrap break-words leading-snug select-text"
                                              data-allow-copy="true"
                                            >
                                              {n.content}
                                            </p>
                                            <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                                              {n.author_name} · {n.created_at}
                                            </p>
                                          </div>
                                          <div className="flex items-center gap-0.5 shrink-0">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setEditingNoteId(n.id);
                                                setEditNoteText(n.content);
                                              }}
                                              className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white transition cursor-pointer"
                                              title="Editar nota"
                                            >
                                              <Pencil className="w-3 h-3" />
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => handleDeleteNote(t.id, n.id)}
                                              className="p-1 rounded hover:bg-red-500/20 text-slate-400 hover:text-red-300 transition cursor-pointer"
                                              title="Excluir nota"
                                            >
                                              <X className="w-3 h-3" />
                                            </button>
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Campo rápido de nova nota inline diretamente no card */}
                          {inlineNoteFor === t.id && (
                            <div
                              className="pt-2 border-t border-white/10 space-y-1.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <textarea
                                rows={2}
                                autoFocus
                                value={inlineNoteText}
                                onChange={(e) => setInlineNoteText(e.target.value)}
                                placeholder="Digite uma nota rápida para este ticket..."
                                className="w-full px-2.5 py-1.5 rounded-xl bg-[#090C13] border border-[#3b82f6]/50 text-xs text-white focus:outline-none focus:border-[#3b82f6]"
                              />
                              <div className="flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInlineNoteFor(null);
                                    setDetailTicketId(t.id);
                                  }}
                                  className="text-[11px] font-semibold text-sky-400 hover:underline cursor-pointer"
                                >
                                  Abrir detalhamento completo (DIST/REF)
                                </button>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setInlineNoteFor(null);
                                      setInlineNoteText('');
                                    }}
                                    className="px-2.5 py-1 rounded-lg text-[11px] text-slate-400 hover:text-white cursor-pointer"
                                  >
                                    Cancelar
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!inlineNoteText.trim()}
                                    onClick={() => handleAddNote(t.id, inlineNoteText)}
                                    className="px-3 py-1 rounded-lg bg-[#3b82f6] hover:bg-blue-500 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer"
                                  >
                                    Salvar Nota
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>

                          {/* Carimbo Infra Acionada + Relógio Configurável + Número WFC */}
                          <div
                            className="pt-2 border-t border-white/10 space-y-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <button
                                type="button"
                                disabled={savingInfraId === t.id}
                                onClick={() =>
                                  handleUpdateInfra(t.id, { infra_acionada: !t.infra_acionada })
                                }
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition cursor-pointer ${
                                  t.infra_acionada
                                    ? 'bg-amber-500/20 border-2 border-amber-500 text-amber-400 shadow-sm'
                                    : 'bg-white/[0.02] border border-dashed border-white/20 text-slate-400 hover:border-amber-500/60 hover:text-amber-300'
                                }`}
                                title={
                                  t.infra_acionada
                                    ? 'Carimbo ativo — clique para desmarcar Infra Acionada'
                                    : 'Clique para carimbar Infra Acionada'
                                }
                              >
                                {t.infra_acionada && <Check className="w-3 h-3" />}
                                Infra Acionada
                              </button>

                              {t.infra_acionada && (
                                editingInfraClockId === t.id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <input
                                      type="time"
                                      value={infraClockValue}
                                      onChange={(e) => setInfraClockValue(e.target.value)}
                                      className="h-7 px-1.5 rounded-md bg-[var(--surface-raised)] border border-[var(--color-border-strong)] text-[11px] font-mono text-[var(--ink)] focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (infraClockValue) {
                                          handleUpdateInfra(t.id, { infra_acionada_at: infraClockValue });
                                        }
                                        setEditingInfraClockId(null);
                                      }}
                                      className="h-7 px-2 rounded-md bg-emerald-600 text-white text-[10px] font-bold cursor-pointer"
                                      title="Salvar horário"
                                    >
                                      <Check className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingInfraClockId(null)}
                                      className="h-7 px-1.5 rounded-md bg-white/10 text-slate-300 text-[10px] cursor-pointer"
                                      title="Cancelar"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const { hm } = formatInfraClock(t.infra_acionada_at);
                                      setInfraClockValue(hm !== '--:--' ? hm : '');
                                      setEditingInfraClockId(t.id);
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-amber-500/10 border border-amber-500/30 text-[10px] font-mono font-bold text-amber-300 hover:bg-amber-500/20 transition cursor-pointer"
                                    title="Clique para configurar o horário do acionamento da Infra"
                                  >
                                    <Clock className="w-3 h-3" />
                                    {(() => {
                                      const ic = formatInfraClock(t.infra_acionada_at);
                                      return `${ic.hm}${ic.elapsed ? ` · ${ic.elapsed}` : ''}`;
                                    })()}
                                    <Pencil className="w-2.5 h-2.5 opacity-70 ml-0.5" />
                                  </button>
                                )
                              )}
                            </div>

                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
                                WFC:
                              </span>
                              <input
                                type="text"
                                value={wfcDrafts[t.id] ?? t.infra_wfc_number ?? ''}
                                onChange={(e) =>
                                  setWfcDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.currentTarget.blur();
                                  }
                                }}
                                onBlur={() => {
                                  const draft = (wfcDrafts[t.id] ?? t.infra_wfc_number ?? '').trim();
                                  if (draft !== (t.infra_wfc_number || '').trim()) {
                                    handleUpdateInfra(t.id, { infra_wfc_number: draft });
                                  }
                                }}
                                placeholder="Número WFC..."
                                className="flex-1 h-7 px-2 rounded-lg bg-[var(--surface-raised)] border border-[var(--color-border)] text-[11px] font-mono text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-amber-500"
                              />
                              {(wfcDrafts[t.id] ?? t.infra_wfc_number ?? '').trim() !== (t.infra_wfc_number || '').trim() && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateInfra(t.id, {
                                      infra_wfc_number: (wfcDrafts[t.id] ?? '').trim(),
                                    })
                                  }
                                  className="h-7 px-2 rounded-lg bg-emerald-600 text-white text-[10px] font-bold cursor-pointer"
                                  title="Salvar número WFC"
                                >
                                  <Check className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>

                        {/* Bottom Action Row: [+ Nota] & [Detalhar] on left, [...] (Classificar Ticket) and [Copiar] on right */}
                        <div
                          className="flex items-center justify-between pt-2 border-t border-white/10"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setOpenStatusFor(null);
                                if (inlineNoteFor === t.id) {
                                  setInlineNoteFor(null);
                                  setInlineNoteText('');
                                } else {
                                  setInlineNoteFor(t.id);
                                  setInlineNoteText('');
                                }
                              }}
                              className={`h-8 px-2.5 rounded-full border flex items-center justify-center gap-1 text-[11px] font-bold transition cursor-pointer ${
                                inlineNoteFor === t.id
                                  ? 'bg-[#3b82f6]/20 border-[#3b82f6]/50 text-blue-300'
                                  : 'bg-white/[0.04] hover:bg-white/[0.12] border-white/15 text-slate-300 hover:text-white'
                              }`}
                              title="Adicionar nota rápida neste card"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Nota</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setOpenStatusFor(null);
                                setDetailTicketId(t.id);
                              }}
                              className="h-8 px-2.5 rounded-full bg-white/[0.04] hover:bg-white/[0.12] border border-white/15 flex items-center justify-center gap-1 text-[11px] font-semibold text-slate-300 hover:text-white transition cursor-pointer"
                              title="Editar DIST, REF, Endereço e Responsável"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>DIST/REF</span>
                            </button>
                          </div>

                          <div className="flex items-center gap-2 relative">
                            <button
                              type="button"
                              onClick={() =>
                                setOpenStatusFor((curr) => (curr === t.id ? null : t.id))
                              }
                              data-status-badge={
                                t.status_andamento && t.status_andamento !== 'Sem classificação'
                                  ? 'true'
                                  : undefined
                              }
                              style={
                                t.status_andamento && t.status_andamento !== 'Sem classificação'
                                  ? getStatusBadgeInlineStyle(stStyle)
                                  : undefined
                              }
                              className={`px-3 h-8 rounded-full border flex items-center justify-center gap-1.5 text-[11px] font-extrabold transition cursor-pointer ${
                                t.status_andamento && t.status_andamento !== 'Sem classificação'
                                  ? 'shadow-sm hover:brightness-105'
                                  : 'bg-white/[0.04] hover:bg-white/[0.12] border-white/15 text-slate-300 hover:text-white'
                              }`}
                              title="Classificar status do acionamento"
                            >
                              <MoreHorizontal className="w-4 h-4" />
                            </button>

                            {/* Menu Pop-up CLASSIFICAR TICKET (idêntico à imagem de referência) */}
                            {openStatusFor === t.id && (
                              <div
                                data-status-menu="true"
                                className="absolute right-0 bottom-10 w-60 rounded-2xl border shadow-2xl p-2.5 z-50 space-y-1.5 animate-in"
                              >
                                <div
                                  data-status-menu-title="true"
                                  className="px-1.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em]"
                                >
                                  CLASSIFICAR TICKET
                                </div>
                                {ALL_STATUSES.map((st) => {
                                  const itemStyle =
                                    STATUS_STYLES[st] || STATUS_STYLES['Sem classificação'];
                                  const isActive =
                                    (t.status_andamento || 'Sem classificação') === st;
                                  return (
                                    <button
                                      key={st}
                                      type="button"
                                      data-status-badge="true"
                                      style={getStatusBadgeInlineStyle(itemStyle)}
                                      onClick={() => handleUpdateStatus(t.id, st)}
                                      className={`w-full py-2 px-3 rounded-lg text-[11px] font-extrabold tracking-wide flex items-center justify-center relative border transition hover:brightness-105 cursor-pointer ${
                                        itemStyle.isUnclassified ? '' : 'uppercase'
                                      } ${isActive ? 'ring-2 ring-white/80' : ''}`}
                                    >
                                      <span className="text-center leading-tight">
                                        {itemStyle.label}
                                      </span>
                                      {isActive && (
                                        <Check className="w-3.5 h-3.5 absolute right-2.5" />
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            <button
                              type="button"
                              onClick={() => copyText(`ticket-${t.id}`, formatSingleWhatsapp(t))}
                              className="px-3.5 h-8 rounded-full bg-[#15803d] hover:bg-[#166534] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                              title="Copiar resumo formatado do ticket"
                            >
                              {copiedId === `ticket-${t.id}` ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Copiado</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Copiar</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Bottom Summary Bar: ^ N tickets encontrados */}
            <div className="py-2.5 px-5 border-t border-white/10 bg-white/[0.02] flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-400">
              <ChevronUp className="w-3.5 h-3.5" />
              <span>
                {filteredTickets.length}{' '}
                {filteredTickets.length === 1 ? 'ticket encontrado' : 'tickets encontrados'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Janela Pop-up de Detalhamento Individual do RAL / REC */}
      {(() => {
        const detailTicket =
          detailTicketId !== null ? tickets.find((x) => x.id === detailTicketId) || null : null;
        if (!detailTicket) return null;
        const stStyle =
          STATUS_STYLES[detailTicket.status_andamento] || STATUS_STYLES['Sem classificação'];
        const draft = distRefDrafts[detailTicket.id];
        const curDist = draft !== undefined ? draft.distancia : detailTicket.distancia || '';
        const curRef = draft !== undefined ? draft.referencia : detailTicket.referencia || '';
        const curEnd = draft !== undefined ? draft.endereco : detailTicket.endereco || '';

        return (
          <div
            className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
            onClick={() => setDetailTicketId(null)}
          >
            <div
              className="relative w-full max-w-3xl max-h-[92vh] rounded-3xl bg-[#090C13] border border-white/20 shadow-2xl flex flex-col overflow-hidden animate-in"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header do Pop-up de Detalhamento */}
              <div className="px-6 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="px-2.5 py-1 rounded-lg text-xs font-extrabold uppercase bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                    {detailTicket.cf}
                  </span>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <a
                        href={buildSirTicketUrl(
                          detailTicket.ticket_number,
                          detailTicket.ticket_type,
                          detailTicket.abertura_raw,
                          detailTicket.designation,
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() =>
                          copyQuickText(
                            `detail-num-${detailTicket.id}`,
                            detailTicket.ticket_number,
                            true,
                          )
                        }
                        onCopy={(e) => {
                          e.preventDefault();
                          e.clipboardData.setData('text/plain', extractTicketNumberOnly(detailTicket.ticket_number));
                        }}
                        data-allow-copy="true"
                        title={`Abrir ${detailTicket.ticket_number} no SIR e copiar número (${extractTicketNumberOnly(detailTicket.ticket_number)})`}
                        className="text-lg font-extrabold text-white hover:text-sky-300 hover:underline tracking-tight select-text transition cursor-pointer"
                      >
                        {detailTicket.ticket_number}
                      </a>
                      <button
                        type="button"
                        onClick={() =>
                          copyQuickText(
                            `detail-num-${detailTicket.id}`,
                            detailTicket.ticket_number,
                            true,
                          )
                        }
                        title={`Copiar apenas o número: ${extractTicketNumberOnly(detailTicket.ticket_number)}`}
                        className="p-1 rounded-md hover:bg-white/10 text-slate-400 hover:text-sky-300 transition cursor-pointer"
                      >
                        {copiedId === `detail-num-${detailTicket.id}` ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400">
                            <Check className="w-3.5 h-3.5" />
                            Copiado ({extractTicketNumberOnly(detailTicket.ticket_number)})
                          </span>
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                      <span
                        className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold border ${
                          detailTicket.sla_status === 'overdue'
                            ? 'bg-red-500/15 text-red-300 border-red-500/30'
                            : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                        }`}
                      >
                        {detailTicket.sla_label}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">
                      Detalhamento operacional e histórico da falha · {detailTicket.cf_label}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      copyText(`detail-copy-${detailTicket.id}`, formatSingleWhatsapp(detailTicket))
                    }
                    className="px-3.5 h-9 rounded-full bg-[#15803d] hover:bg-[#166534] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                  >
                    {copiedId === `detail-copy-${detailTicket.id}` ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Copiado!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copiar Resumo</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setDetailTicketId(null)}
                    className="w-9 h-9 rounded-full bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-slate-300 hover:text-white flex items-center justify-center transition cursor-pointer"
                    title="Fechar detalhamento"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Corpo do Detalhamento */}
              <div className="flex-1 overflow-y-auto p-6 space-y-5">
                {/* 1. Dados Técnicos do RAL / REC */}
                <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Dados Técnicos do Ticket
                    </span>
                    {detailTicket.designation && detailTicket.designation !== '-' && (
                      <button
                        type="button"
                        onClick={() =>
                          copyQuickText(`detail-desig-${detailTicket.id}`, detailTicket.designation)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[11px] font-semibold text-slate-200 transition cursor-pointer"
                      >
                        {copiedId === `detail-desig-${detailTicket.id}` ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-400">Trecho Copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copiar Trecho</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  <div className="p-3 rounded-xl bg-[#0d111a] border border-white/10 flex items-center gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                    {detailTicket.designation && detailTicket.designation !== '-' ? (
                      <a
                        href={buildCritelDesignationUrl(detailTicket.designation)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() =>
                          copyQuickText(`detail-desig-${detailTicket.id}`, detailTicket.designation)
                        }
                        data-allow-copy="true"
                        title={`Abrir trecho ${detailTicket.designation} no Critel`}
                        className="text-sm font-mono font-bold text-white hover:text-sky-300 hover:underline break-all select-text transition cursor-pointer"
                      >
                        {detailTicket.designation}
                      </a>
                    ) : (
                      <span className="text-sm font-mono font-bold text-white break-all select-text">
                        {detailTicket.designation || '-'}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-xl bg-[#0d111a] border border-white/10">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">
                        Abertura
                      </span>
                      <span className="font-mono font-semibold text-white mt-0.5 block">
                        {detailTicket.abertura_raw || '-'}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-[#0d111a] border border-white/10">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">
                        {detailTicket.ticket_type === 'REC' ? 'Cliente' : 'Tipo RAL'}
                      </span>
                      <span className="font-semibold text-white mt-0.5 block truncate">
                        {detailTicket.ticket_type === 'REC'
                          ? detailTicket.cliente || '-'
                          : detailTicket.tipo_ral || '-'}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-[#0d111a] border border-white/10">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">
                        CF Exec.
                      </span>
                      <span className="font-mono font-semibold text-white mt-0.5 block truncate">
                        {detailTicket.cf_exec_raw || detailTicket.cf}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-[#0d111a] border border-white/10">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">
                        Anormalidade / Duração
                      </span>
                      <span className="font-semibold text-white mt-0.5 block truncate">
                        {[detailTicket.anorm, detailTicket.duracao_raw].filter(Boolean).join(' · ') ||
                          '-'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 2. Classificação de Status & Técnico Responsável */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Status de Andamento / Classificar Ticket */}
                  <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Classificar Ticket (Status do Acionamento)
                      </span>
                      <span
                        data-status-badge="true"
                        style={getStatusBadgeInlineStyle(stStyle)}
                        className="px-2.5 py-0.5 rounded-lg text-[10px] font-extrabold uppercase border"
                      >
                        {stStyle.label}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                      {ALL_STATUSES.map((st) => {
                        const itemStyle = STATUS_STYLES[st] || STATUS_STYLES['Sem classificação'];
                        const isActive = (detailTicket.status_andamento || 'Sem classificação') === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            data-status-badge="true"
                            style={getStatusBadgeInlineStyle(itemStyle)}
                            onClick={() => handleUpdateStatus(detailTicket.id, st)}
                            className={`w-full py-2 px-2.5 rounded-lg text-[11px] font-extrabold tracking-wide flex items-center justify-center relative border transition hover:brightness-105 cursor-pointer ${
                              itemStyle.isUnclassified ? 'sm:col-span-2' : 'uppercase'
                            } ${isActive ? 'ring-2 ring-white/80 shadow-md' : 'opacity-90 hover:opacity-100'}`}
                          >
                            <span className="text-center leading-tight truncate pr-4">
                              {itemStyle.label}
                            </span>
                            {isActive && <Check className="w-3.5 h-3.5 absolute right-2.5 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Responsável / Técnico Acionado (até 3) */}
                  {(() => {
                    const currentResps = getTicketResponsibles(detailTicket);
                    return (
                      <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-2.5 relative">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            Responsável / Técnico Acionado ({currentResps.length}/3)
                          </span>
                          {currentResps.length > 0 && (
                            <button
                              type="button"
                              onClick={() => handleSaveResponsibles(detailTicket.id, [])}
                              className="text-[11px] font-semibold text-red-400 hover:underline cursor-pointer"
                            >
                              Remover todos
                            </button>
                          )}
                        </div>

                        {currentResps.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {currentResps.map((r, idx) => (
                              <span
                                key={`${r.name}-${idx}`}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#3b82f6]/15 border border-[#3b82f6]/40 text-xs font-semibold text-blue-200"
                              >
                                <UserCheck className="w-3.5 h-3.5 text-[#3b82f6] shrink-0" />
                                <span>{r.name}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSaveResponsibles(
                                      detailTicket.id,
                                      currentResps.filter((_, i) => i !== idx)
                                    )
                                  }
                                  className="ml-0.5 text-slate-300 hover:text-red-400 cursor-pointer"
                                  title="Remover técnico"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}

                        {currentResps.length < 3 && (
                          respEditingFor === detailTicket.id ? (
                            <div className="space-y-1.5">
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  autoFocus
                                  value={respQuery}
                                  onChange={(e) => setRespQuery(e.target.value)}
                                  placeholder="Buscar nome do técnico ou área..."
                                  className="flex-1 h-10 px-3 rounded-xl bg-[#0d111a] border border-[#3b82f6] text-xs text-white focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRespEditingFor(null);
                                    setRespQuery('');
                                  }}
                                  className="h-10 px-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 cursor-pointer"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                              <div className="max-h-40 overflow-y-auto rounded-xl bg-[#10141d] border border-white/15 divide-y divide-white/5">
                                {filteredPeopleOptions.length === 0 ? (
                                  <div className="px-3 py-2 text-xs text-slate-400">
                                    Nenhuma pessoa encontrada.
                                  </div>
                                ) : (
                                  filteredPeopleOptions.map((p) => {
                                    const alreadyAdded = currentResps.some(
                                      (r) =>
                                        (r.tech_id && r.tech_id === p.tech_id) ||
                                        r.name.toLowerCase() === p.name.toLowerCase()
                                    );
                                    return (
                                      <button
                                        key={p.key}
                                        type="button"
                                        disabled={alreadyAdded}
                                        onClick={() =>
                                          handleSaveResponsibles(detailTicket.id, [
                                            ...currentResps,
                                            { tech_id: p.tech_id, user_id: p.user_id, name: p.name },
                                          ])
                                        }
                                        className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-white/10 disabled:opacity-40 flex items-center justify-between gap-2 cursor-pointer"
                                      >
                                        <span className="truncate font-semibold">
                                          {p.name} {alreadyAdded ? '(já incluído)' : ''}
                                        </span>
                                        <span className="inline-flex items-center gap-1.5 text-[10px] text-slate-400 shrink-0">
                                          {p.area && (
                                            <span
                                              className="px-1.5 py-0.5 rounded bg-blue-500/15 border border-blue-400/30 text-blue-300 font-bold"
                                              title={p.area}
                                            >
                                              {formatAreaSummary(p.area)}
                                            </span>
                                          )}
                                          <span>{[p.company, p.role].filter(Boolean).join(' · ')}</span>
                                        </span>
                                      </button>
                                    );
                                  })
                                )}
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setRespEditingFor(detailTicket.id);
                                setRespQuery('');
                              }}
                              className="w-full h-10 px-3 rounded-xl bg-[#0d111a] hover:bg-white/[0.06] border border-white/15 text-xs text-white flex items-center justify-between transition cursor-pointer"
                            >
                              <span className="inline-flex items-center gap-2 truncate font-semibold">
                                <UserPlus className="w-4 h-4 text-[#3b82f6] shrink-0" />
                                {currentResps.length === 0
                                  ? 'Clique para atribuir técnico (até 3)...'
                                  : `Adicionar mais um técnico (${currentResps.length}/3)...`}
                              </span>
                              <Pencil className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            </button>
                          )
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* 3. Informações de Campo: DIST, REF e Endereço da Falha */}
                <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-red-400" />
                      Localização & Detalhamento da Falha (DIST / REF / Endereço)
                    </span>
                    {savedDistRefId === detailTicket.id ? (
                      <span className="text-xs font-bold text-emerald-400 inline-flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" /> Informações salvas!
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSaveDistRef(detailTicket)}
                        className="px-3 py-1 rounded-lg bg-[#e20613] hover:bg-[#c20511] text-white text-xs font-bold transition cursor-pointer"
                      >
                        Salvar Informações
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-300 mb-1">
                        DIST (Distância do Ponto)
                      </label>
                      <input
                        type="text"
                        value={curDist}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDistRefDrafts((prev) => ({
                            ...prev,
                            [detailTicket.id]: {
                              distancia: val,
                              referencia: curRef,
                              endereco: curEnd,
                            },
                          }));
                        }}
                        onBlur={() => handleSaveDistRef(detailTicket)}
                        placeholder="Ex: 1.450m / 2,3 km"
                        className="w-full h-10 px-3 rounded-xl bg-[#0d111a] border border-white/15 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-sky-300 mb-1">
                        REF (Ponto de Referência)
                      </label>
                      <input
                        type="text"
                        value={curRef}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDistRefDrafts((prev) => ({
                            ...prev,
                            [detailTicket.id]: {
                              distancia: curDist,
                              referencia: val,
                              endereco: curEnd,
                            },
                          }));
                        }}
                        onBlur={() => handleSaveDistRef(detailTicket)}
                        placeholder="Ex: Próx. CEO-12 / Subida da Serra"
                        className="w-full h-10 px-3 rounded-xl bg-[#0d111a] border border-white/15 text-xs text-white focus:outline-none focus:border-sky-400"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-emerald-300 mb-1">
                      Endereço Completo da Falha
                    </label>
                    <input
                      type="text"
                      value={curEnd}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDistRefDrafts((prev) => ({
                          ...prev,
                          [detailTicket.id]: {
                            distancia: curDist,
                            referencia: curRef,
                            endereco: val,
                          },
                        }));
                      }}
                      onBlur={() => handleSaveDistRef(detailTicket)}
                      placeholder="Informe Rua, Número, Bairro / Município da ocorrência..."
                      className="w-full h-10 px-3 rounded-xl bg-[#0d111a] border border-white/15 text-xs text-white focus:outline-none focus:border-emerald-400"
                    />
                  </div>
                </div>

                {/* Fotos do Card (até 5 fotos) */}
                <TicketPhotosSection
                  source="grafana"
                  ticketId={detailTicket.id}
                  photos={detailTicket.photos || []}
                  onPhotosChange={(nextPhotos) => {
                    setTickets((prev) =>
                      prev.map((t) => (t.id === detailTicket.id ? { ...t, photos: nextPhotos } : t)),
                    );
                  }}
                />

                {/* 4. Notas e Observações de Tratativa */}
                <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Notas & Atualizações ({detailTicket.notes.length})
                    </span>
                  </div>

                  {/* Nova Nota */}
                  <div className="space-y-2">
                    <textarea
                      rows={2}
                      value={addingNoteFor === detailTicket.id ? newNoteText : newNoteText}
                      onFocus={() => setAddingNoteFor(detailTicket.id)}
                      onChange={(e) => {
                        setAddingNoteFor(detailTicket.id);
                        setNewNoteText(e.target.value);
                      }}
                      placeholder="Adicione informações sobre o RAL/REC (causa, equipe no local, previsão, medições OTDR)..."
                      className="w-full px-3 py-2 rounded-xl bg-[#0d111a] border border-white/15 text-xs text-white focus:outline-none focus:border-[#3b82f6]"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleAddNote(detailTicket.id)}
                        disabled={!newNoteText.trim()}
                        className="px-4 py-1.5 rounded-xl bg-[#3b82f6] hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Adicionar Nota</span>
                      </button>
                    </div>
                  </div>

                  {/* Lista de Notas Registradas */}
                  {detailTicket.notes.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-white/10">
                      {detailTicket.notes.map((n) => (
                        <div
                          key={n.id}
                          className="rounded-xl bg-[#0d111a] border-l-2 border-[#3b82f6] border border-white/10 px-3.5 py-2.5"
                        >
                          {editingNoteId === n.id ? (
                            <div className="space-y-2">
                              <textarea
                                rows={2}
                                value={editNoteText}
                                onChange={(e) => setEditNoteText(e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-[#090C13] border border-white/15 text-xs text-white focus:outline-none"
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingNoteId(null)}
                                  className="px-2.5 py-1 rounded text-xs text-slate-400 hover:text-white"
                                >
                                  Cancelar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSaveEditNote(detailTicket.id, n.id)}
                                  className="px-3 py-1 rounded bg-[#3b82f6] text-white text-xs font-semibold"
                                >
                                  Salvar
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-xs text-slate-200 whitespace-pre-wrap break-words">
                                  {n.content}
                                </p>
                                <p className="text-[10px] text-slate-400 mt-1 font-mono">
                                  {n.author_name} · {n.created_at}
                                </p>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingNoteId(n.id);
                                    setEditNoteText(n.content);
                                  }}
                                  className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white transition"
                                  title="Editar nota"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteNote(detailTicket.id, n.id)}
                                  className="p-1.5 rounded-lg hover:bg-red-500/20 text-slate-400 hover:text-red-300 transition"
                                  title="Excluir nota"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Bottom Chart: Distribuição por Área (RAL / REC / RAL de Qualidade) */}
      <div className="bg-[#090C13]/95 border border-white/10 rounded-2xl p-6 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  chartMode === 'RAL'
                    ? 'bg-emerald-400'
                    : chartMode === 'REC'
                    ? 'bg-amber-400'
                    : 'bg-violet-400'
                }`}
              />
              <div>
                <h3 className="text-sm font-semibold tracking-tight text-white">
                  {chartMode === 'RAL'
                    ? 'RAL de Falha por Área'
                    : chartMode === 'REC'
                    ? 'REC por Área'
                    : 'RAL de Qualidade por Área'}
                </h3>
                <p className="text-[11px] text-slate-500">Clique em uma coluna para filtrar o CF</p>
              </div>
            </div>

            <div className="inline-flex rounded-xl bg-[#06080d] p-0.5 border border-white/10">
              {(
                [
                  { id: 'RAL', label: 'RAL', activeCls: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' },
                  { id: 'REC', label: 'REC', activeCls: 'bg-amber-500/20 text-amber-300 border border-amber-500/40' },
                  { id: 'QUALIDADE', label: 'RAL de Qualidade', activeCls: 'bg-violet-500/20 text-violet-300 border border-violet-500/40' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setChartMode(tab.id)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition ${
                    chartMode === tab.id ? tab.activeCls : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-[#06080d] border border-white/10 text-xs text-slate-400">
            <strong className="text-white tabular-nums">
              {chartMode === 'RAL'
                ? totals.ALL?.ral ?? 0
                : chartMode === 'REC'
                ? totals.ALL?.rec ?? 0
                : totals.ALL?.qualidade ?? 0}
            </strong>
            <span>total · 16 áreas</span>
          </div>
        </div>

        <div className="relative flex gap-3">
          {/* Y-Axis Scale */}
          <div className="h-52 flex flex-col justify-between text-[10px] font-mono text-slate-500 pt-5 pb-6 select-none shrink-0 text-right w-6">
            <span>{maxChartValue}</span>
            <span>{Math.ceil(maxChartValue / 2)}</span>
            <span>0</span>
          </div>

          {/* Chart Canvas with Hairline Grid */}
          <div className="relative flex-1 h-52 flex items-end justify-between gap-1.5 sm:gap-2.5 pt-5 pb-6 border-b border-white/10">
            <div className="pointer-events-none absolute inset-x-0 top-5 border-t border-dashed border-white/[0.06]" />
            <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-white/[0.06]" />

            {activeChartSeries.map((bar) => {
              const pct = bar.count > 0 ? Math.max(8, Math.round((bar.count / maxChartValue) * 100)) : 0;
              const isSelected = selectedCf === bar.cf && selectedQueue === chartMode;
              const barStyle =
                chartMode === 'RAL'
                  ? 'from-emerald-500/30 via-emerald-500/75 to-emerald-400 border-t border-emerald-300/70'
                  : chartMode === 'REC'
                  ? 'from-amber-500/30 via-amber-500/75 to-amber-400 border-t border-amber-200/70'
                  : 'from-violet-500/30 via-violet-500/75 to-violet-400 border-t border-violet-300/70';
              const selectedText =
                chartMode === 'RAL'
                  ? 'text-emerald-300'
                  : chartMode === 'REC'
                  ? 'text-amber-300'
                  : 'text-violet-300';
              return (
                <button
                  key={bar.cf}
                  onClick={() => handleSelectQueue(bar.cf, chartMode)}
                  className="relative flex-1 h-full flex flex-col items-center justify-end group rounded-lg hover:bg-white/[0.025] transition px-0.5"
                  title={`${bar.cf} (${bar.label}): ${bar.count} ${chartMode}`}
                >
                  <span className="text-[11px] font-semibold text-slate-300 mb-1 tabular-nums h-4 leading-4">
                    {bar.count > 0 ? bar.count : ''}
                  </span>
                  <div className="w-full max-w-[30px] flex-1 flex items-end justify-center">
                    {bar.count > 0 ? (
                      <div
                        style={{ height: `${pct}%` }}
                        className={`w-full rounded-t-md bg-gradient-to-t ${barStyle} transition-all duration-500 group-hover:brightness-115 ${
                          isSelected ? 'ring-1 ring-white/80' : ''
                        }`}
                      />
                    ) : (
                      <div className="w-full h-[2px] bg-white/[0.08] rounded-full" />
                    )}
                  </div>
                  <span
                    className={`absolute -bottom-5 text-[10px] font-medium tracking-tight ${
                      isSelected ? selectedText : 'text-slate-400 group-hover:text-white'
                    }`}
                  >
                    {bar.cf}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Linha do Tempo · RAL / REC (Dentro de 24h vs Mais de 24h por Área) */}
      <div className="bg-[#090C13]/95 border border-white/10 rounded-2xl p-6 space-y-5 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2.5">
              <span className={`w-2 h-2 rounded-full ${timelineTypeFilter === 'REC' ? 'bg-amber-400' : 'bg-sky-400'}`} />
              <div>
                <h3 className="text-sm font-semibold tracking-tight text-white">
                  Linha do Tempo · {timelineTypeFilter}
                </h3>
                <p className="text-[11px] text-slate-500">Distribuição por tempo decorrido (≤ 24h vs &gt; 24h)</p>
              </div>
            </div>

            <div className="inline-flex rounded-xl bg-[#06080d] p-0.5 border border-white/10">
              {(
                [
                  { id: 'RAL', label: 'RAL', activeCls: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' },
                  { id: 'REC', label: 'REC', activeCls: 'bg-amber-500/20 text-amber-300 border border-amber-500/40' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => {
                    setTimelineTypeFilter(tab.id);
                    setSelectedTimelineBucket(null);
                  }}
                  className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition ${
                    timelineTypeFilter === tab.id ? tab.activeCls : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-xl bg-[#06080d] p-0.5 border border-white/10">
              {(
                [
                  { id: 'ALL', label: 'Todas', activeCls: 'bg-white/10 text-white border border-white/15' },
                  { id: 'WITHIN_24H', label: '≤ 24h', activeCls: 'bg-sky-500/20 text-sky-300 border border-sky-500/40' },
                  { id: 'OVER_24H', label: '> 24h', activeCls: 'bg-[#e20613]/20 text-red-300 border border-[#e20613]/40' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => {
                    setTimelineWindowFilter(tab.id);
                    setSelectedTimelineBucket(null);
                  }}
                  className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition ${
                    timelineWindowFilter === tab.id ? tab.activeCls : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={timelineAreaFilter}
              onChange={(e) => {
                setTimelineAreaFilter(e.target.value);
                setSelectedTimelineBucket(null);
              }}
              className="px-3 py-1.5 rounded-xl bg-[#06080d] border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-white/30"
            >
              <option value="ALL">Todas as áreas (16 CFs)</option>
              <optgroup label="Regionais">
                <option value="REG:ES">Regional ES (4 CFs)</option>
                <option value="REG:INTERIOR">Regional INTERIOR (6 CFs)</option>
                <option value="REG:CAPITAL">Regional CAPITAL (6 CFs)</option>
              </optgroup>
              <optgroup label="Centros Funcionais (CF)">
                {cfs.map((c) => (
                  <option key={c.cf} value={c.cf}>
                    {c.cf} — {c.label}
                  </option>
                ))}
              </optgroup>
            </select>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#06080d] border border-white/10 text-xs text-slate-400">
              <strong className="text-white tabular-nums">{timelineStats.total}</strong>
              <span>{timelineTypeFilter === 'REC' ? 'RECs' : 'RALs de falha'}</span>
            </div>
          </div>
        </div>

        {/* 24h Split Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            onClick={() =>
              setTimelineWindowFilter((curr) => (curr === 'WITHIN_24H' ? 'ALL' : 'WITHIN_24H'))
            }
            className={`text-left rounded-xl p-3.5 border transition ${
              timelineWindowFilter === 'WITHIN_24H'
                ? 'bg-sky-500/10 border-sky-400/45'
                : 'bg-[#06080d]/70 border-white/10 hover:border-sky-500/30'
            }`}
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-sky-300">Dentro de 24h (≤ 24h)</span>
              <span className="font-semibold text-white tabular-nums">
                {timelineStats.within24} <span className="text-slate-400 font-normal">({timelineStats.withinPct}%)</span>
              </span>
            </div>
            <div className="h-1.5 w-full bg-white/[0.06] rounded-full overflow-hidden mt-2.5">
              <div
                className="h-full bg-gradient-to-r from-sky-500 to-cyan-300 rounded-full transition-all duration-500"
                style={{ width: `${timelineStats.withinPct}%` }}
              />
            </div>
          </button>

          <button
            onClick={() =>
              setTimelineWindowFilter((curr) => (curr === 'OVER_24H' ? 'ALL' : 'OVER_24H'))
            }
            className={`text-left rounded-xl p-3.5 border transition ${
              timelineWindowFilter === 'OVER_24H'
                ? 'bg-[#e20613]/10 border-[#e20613]/45'
                : 'bg-[#06080d]/70 border-white/10 hover:border-[#e20613]/30'
            }`}
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-red-300">Mais de 24h (&gt; 24h)</span>
              <span className="font-semibold text-white tabular-nums">
                {timelineStats.over24} <span className="text-slate-400 font-normal">({timelineStats.overPct}%)</span>
              </span>
            </div>
            <div className="h-1.5 w-full bg-white/[0.06] rounded-full overflow-hidden mt-2.5">
              <div
                className="h-full bg-gradient-to-r from-amber-500 to-[#e20613] rounded-full transition-all duration-500"
                style={{ width: `${timelineStats.overPct}%` }}
              />
            </div>
          </button>
        </div>

        {/* Timeline Bars with Y-Axis & Hairline Grid */}
        <div className="relative flex gap-3">
          <div className="h-48 flex flex-col justify-between text-[10px] font-mono text-slate-500 pt-5 pb-6 select-none shrink-0 text-right w-6">
            <span>{timelineStats.maxBucket}</span>
            <span>{Math.ceil(timelineStats.maxBucket / 2)}</span>
            <span>0</span>
          </div>

          <div className="relative flex-1 h-48 flex items-end justify-between gap-2 sm:gap-3 pt-5 pb-6 border-b border-white/10">
            <div className="pointer-events-none absolute inset-x-0 top-5 border-t border-dashed border-white/[0.06]" />
            <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-white/[0.06]" />

            {timelineStats.buckets.map((b, idx) => {
              const count = b.items.length;
              const pct = count > 0 ? Math.max(8, Math.round((count / timelineStats.maxBucket) * 100)) : 0;
              const isOver = b.zone === 'over_24h';
              const isSelected = selectedTimelineBucket === b.id;
              const prevZone = idx > 0 ? timelineStats.buckets[idx - 1].zone : b.zone;
              const showDivider = idx > 0 && prevZone !== b.zone;

              return (
                <div key={b.id} className="relative flex-1 h-full flex items-end gap-2">
                  {showDivider && (
                    <div
                      className="h-full w-px border-l border-dashed border-white/20 shrink-0 relative"
                      title="Limite de 24 horas"
                    >
                      <span className="absolute -top-4 -left-2.5 text-[9px] font-mono text-slate-500 bg-[#090C13] px-1">
                        24h
                      </span>
                    </div>
                  )}
                  <button
                    onClick={() => setSelectedTimelineBucket((curr) => (curr === b.id ? null : b.id))}
                    className="relative flex-1 h-full flex flex-col items-center justify-end group rounded-lg hover:bg-white/[0.025] transition px-0.5"
                    title={`${b.label}: ${count} ${timelineTypeFilter}(s)`}
                  >
                    <span className="text-[11px] font-semibold text-slate-300 mb-1 tabular-nums h-4 leading-4">
                      {count > 0 ? count : ''}
                    </span>
                    <div className="w-full max-w-[38px] flex-1 flex items-end justify-center">
                      {count > 0 ? (
                        <div
                          style={{ height: `${pct}%` }}
                          className={`w-full rounded-t-md bg-gradient-to-t transition-all duration-500 group-hover:brightness-115 ${
                            isOver
                              ? 'from-[#e20613]/30 via-[#e20613]/75 to-red-400 border-t border-red-300/70'
                              : 'from-sky-500/30 via-sky-500/75 to-sky-400 border-t border-sky-300/70'
                          } ${isSelected ? 'ring-1 ring-white/80' : ''}`}
                        />
                      ) : (
                        <div className="w-full h-[2px] bg-white/[0.08] rounded-full" />
                      )}
                    </div>
                    <span
                      className={`absolute -bottom-5 text-[10px] font-medium whitespace-nowrap tracking-tight ${
                        isSelected
                          ? isOver
                            ? 'text-red-300'
                            : 'text-sky-300'
                          : 'text-slate-400 group-hover:text-white'
                      }`}
                    >
                      {b.label}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Optional Bucket Drill-down List */}
        {selectedTimelineBucket && (() => {
          const activeBucket = timelineStats.buckets.find((b) => b.id === selectedTimelineBucket);
          if (!activeBucket) return null;
          return (
            <div className="rounded-xl bg-[#0d111a] border border-white/10 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-white">
                  Faixa {activeBucket.label} · {activeBucket.items.length} {timelineTypeFilter}(s)
                </span>
                <button
                  onClick={() => setSelectedTimelineBucket(null)}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {activeBucket.items.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Nenhuma {timelineTypeFilter} nesta faixa para a área selecionada.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                  {activeBucket.items.map((item) => (
                    <div
                      key={item.ticket_number}
                      onClick={() => handleSelectQueue(item.cf, timelineTypeFilter)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          handleSelectQueue(item.cf, timelineTypeFilter);
                        }
                      }}
                      className="text-left p-2 rounded-lg bg-white/[0.03] hover:bg-white/10 border border-white/10 transition cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1 min-w-0">
                          <a
                            href={buildSirTicketUrl(
                              item.ticket_number,
                              item.ticket_type || timelineTypeFilter,
                              item.abertura_raw,
                              item.designation,
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => {
                              e.stopPropagation();
                              copyQuickText(`tl-num-${item.ticket_number}`, item.ticket_number, true);
                            }}
                            onCopy={(e) => {
                              e.preventDefault();
                              e.clipboardData.setData('text/plain', extractTicketNumberOnly(item.ticket_number));
                            }}
                            data-allow-copy="true"
                            title={`Abrir ${item.ticket_number} no SIR e copiar número (${extractTicketNumberOnly(item.ticket_number)})`}
                            className="inline-flex items-center gap-1 text-xs font-bold text-white hover:text-sky-300 hover:underline transition select-text cursor-pointer"
                          >
                            <span>{item.ticket_number}</span>
                          </a>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              copyQuickText(`tl-num-${item.ticket_number}`, item.ticket_number, true);
                            }}
                            title={`Copiar apenas o número: ${extractTicketNumberOnly(item.ticket_number)}`}
                            className="p-0.5 rounded hover:bg-white/10 text-slate-400 hover:text-sky-300 transition shrink-0 cursor-pointer"
                          >
                            {copiedId === `tl-num-${item.ticket_number}` ? (
                              <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                            ) : (
                              <Copy className="w-3 h-3 shrink-0" />
                            )}
                          </button>
                        </div>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 shrink-0">
                          {item.cf}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1 mt-0.5">
                        {item.designation && item.designation !== '-' ? (
                          <a
                            href={buildCritelDesignationUrl(item.designation)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => {
                              e.stopPropagation();
                              copyQuickText(`tl-desig-${item.ticket_number}`, item.designation);
                            }}
                            title={`Abrir trecho ${item.designation} no Critel`}
                            className="text-[11px] font-mono text-slate-300 hover:text-sky-300 hover:underline truncate select-text transition cursor-pointer"
                            data-allow-copy="true"
                          >
                            {item.designation}
                          </a>
                        ) : (
                          <div className="text-[11px] font-mono text-slate-300 truncate select-text" data-allow-copy="true">
                            {item.designation}
                          </div>
                        )}
                        {item.designation && item.designation !== '-' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              copyQuickText(`tl-desig-${item.ticket_number}`, item.designation);
                            }}
                            title="Copiar trecho"
                            className="p-0.5 rounded hover:bg-white/10 text-slate-500 hover:text-white transition shrink-0 cursor-pointer"
                          >
                            {copiedId === `tl-desig-${item.ticket_number}` ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5 flex items-center justify-between gap-2">
                        <span>{item.abertura_raw}</span>
                        {item.cliente && <span className="truncate text-amber-300/90">{item.cliente}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* Cleared Faults (Base Sanadas) Modal */}
      {showCleared && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0d111a] border border-white/15 rounded-2xl w-full max-w-4xl max-h-[85vh] flex flex-col shadow-2xl">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Archive className="w-4 h-4 text-amber-400" />
                  Base Apartada — Falhas Sanadas ({clearedTotal})
                </h3>
                <p className="text-xs text-slate-400">
                  Falhas removidas da base ativa automaticamente. Não entram nos gráficos nem nos contadores ativos.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleExportCsv('cleared')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5" />
                  Exportar Sanadas
                </button>
                <button
                  onClick={() => setShowCleared(false)}
                  className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 border-b border-white/10 flex gap-2">
              <input
                type="text"
                value={clearedSearch}
                onChange={(e) => setClearedSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && fetchCleared(clearedSearch)}
                placeholder="Buscar na base sanadas por número, designação ou cliente..."
                className="flex-1 px-3.5 py-2 rounded-xl bg-[#090C13] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
              />
              <button
                onClick={() => fetchCleared(clearedSearch)}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
              >
                Buscar
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {loadingCleared ? (
                <div className="py-10 text-center text-xs text-slate-400">Carregando base sanadas...</div>
              ) : clearedList.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Nenhuma falha sanada registrada até o momento.
                </div>
              ) : (
                clearedList.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-xl bg-[#090C13] border border-white/10 space-y-2.5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-0.5 rounded bg-white/10 text-[10px] font-bold text-slate-200">
                            {item.ticket_type}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-[10px] font-bold text-indigo-300">
                            {item.cf}
                          </span>
                          <a
                            href={buildSirTicketUrl(item.ticket_number, item.ticket_type, item.abertura_raw, item.designation)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => copyQuickText(`clr-num-${item.id}`, item.ticket_number, true)}
                            onCopy={(e) => {
                              e.preventDefault();
                              e.clipboardData.setData('text/plain', extractTicketNumberOnly(item.ticket_number));
                            }}
                            data-allow-copy="true"
                            title={`Abrir ${item.ticket_number} no SIR e copiar número (${extractTicketNumberOnly(item.ticket_number)})`}
                            className="inline-flex items-center gap-1 text-xs font-bold text-white hover:text-sky-300 hover:underline transition select-text cursor-pointer"
                          >
                            <span>{item.ticket_number}</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => copyQuickText(`clr-num-${item.id}`, item.ticket_number, true)}
                            title={`Copiar apenas o número: ${extractTicketNumberOnly(item.ticket_number)}`}
                            className="p-0.5 rounded hover:bg-white/10 text-slate-400 hover:text-sky-300 transition cursor-pointer"
                          >
                            {copiedId === `clr-num-${item.id}` ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                          <span className="text-[11px] text-slate-400">
                            {item.cliente || item.tipo_ral}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          {item.designation && item.designation !== '-' ? (
                            <a
                              href={buildCritelDesignationUrl(item.designation)}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => copyQuickText(`clr-desig-${item.id}`, item.designation)}
                              title={`Abrir trecho ${item.designation} no Critel`}
                              className="text-xs font-mono text-slate-300 hover:text-sky-300 hover:underline truncate select-text transition cursor-pointer"
                              data-allow-copy="true"
                            >
                              {item.designation}
                            </a>
                          ) : (
                            <div className="text-xs font-mono text-slate-300 truncate select-text">
                              {item.designation}
                            </div>
                          )}
                          {item.designation && item.designation !== '-' && (
                            <button
                              type="button"
                              onClick={() => copyQuickText(`clr-desig-${item.id}`, item.designation)}
                              title="Copiar trecho"
                              className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/[0.04] hover:bg-white/10 border border-white/10 text-[10px] text-slate-300 hover:text-white transition cursor-pointer"
                            >
                              {copiedId === `clr-desig-${item.id}` ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          )}
                        </div>
                        {item.responsible_name && (
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            Responsável: {item.responsible_name}
                          </div>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[11px] font-semibold text-amber-300">
                          Sanada em {item.cleared_at}
                        </div>
                        <div className="text-[10px] text-slate-500 mt-1 flex justify-end">
                          <span
                            data-status-badge="true"
                            style={getStatusBadgeInlineStyle(
                              STATUS_STYLES[item.status_andamento] || STATUS_STYLES['Sem classificação']
                            )}
                            className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase border"
                          >
                            {(STATUS_STYLES[item.status_andamento] || STATUS_STYLES['Sem classificação']).label}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-white/5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 shrink-0 w-14">
                            DIST:
                          </span>
                          <input
                            type="text"
                            value={
                              clearedDistRefDrafts[item.id] !== undefined
                                ? clearedDistRefDrafts[item.id].distancia
                                : item.distancia || ''
                            }
                            onChange={(e) => {
                              const val = e.target.value;
                              setClearedDistRefDrafts((prev) => ({
                                ...prev,
                                [item.id]: {
                                  distancia: val,
                                  referencia:
                                    prev[item.id] !== undefined
                                      ? prev[item.id].referencia
                                      : item.referencia || '',
                                  endereco:
                                    prev[item.id] !== undefined
                                      ? prev[item.id].endereco
                                      : item.endereco || '',
                                },
                              }));
                            }}
                            onBlur={() => handleSaveClearedDistRef(item)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSaveClearedDistRef(item);
                              }
                            }}
                            placeholder="Distância (ex: 1.450m)"
                            className="flex-1 px-2.5 py-1 rounded-lg bg-[#0d111a] border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-amber-400/60"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300 shrink-0 w-14">
                            REF:
                          </span>
                          <input
                            type="text"
                            value={
                              clearedDistRefDrafts[item.id] !== undefined
                                ? clearedDistRefDrafts[item.id].referencia
                                : item.referencia || ''
                            }
                            onChange={(e) => {
                              const val = e.target.value;
                              setClearedDistRefDrafts((prev) => ({
                                ...prev,
                                [item.id]: {
                                  distancia:
                                    prev[item.id] !== undefined
                                      ? prev[item.id].distancia
                                      : item.distancia || '',
                                  referencia: val,
                                  endereco:
                                    prev[item.id] !== undefined
                                      ? prev[item.id].endereco
                                      : item.endereco || '',
                                },
                              }));
                            }}
                            onBlur={() => handleSaveClearedDistRef(item)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSaveClearedDistRef(item);
                              }
                            }}
                            placeholder="Referência (ex: CEO-12)"
                            className="flex-1 px-2.5 py-1 rounded-lg bg-[#0d111a] border border-white/10 text-xs text-white focus:outline-none focus:border-sky-400/60"
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 shrink-0 w-14">
                          END.:
                        </span>
                        <input
                          type="text"
                          value={
                            clearedDistRefDrafts[item.id] !== undefined
                              ? clearedDistRefDrafts[item.id].endereco
                              : item.endereco || ''
                          }
                          onChange={(e) => {
                            const val = e.target.value;
                            setClearedDistRefDrafts((prev) => ({
                              ...prev,
                              [item.id]: {
                                distancia:
                                  prev[item.id] !== undefined
                                    ? prev[item.id].distancia
                                    : item.distancia || '',
                                referencia:
                                  prev[item.id] !== undefined
                                    ? prev[item.id].referencia
                                    : item.referencia || '',
                                endereco: val,
                              },
                            }));
                          }}
                          onBlur={() => handleSaveClearedDistRef(item)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveClearedDistRef(item);
                            }
                          }}
                          placeholder="Endereço da falha (Rua, Nº, Bairro)..."
                          className="flex-1 px-2.5 py-1 rounded-lg bg-[#0d111a] border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-400/60"
                        />
                        {savedClearedDistRefId === item.id && (
                          <span className="text-[10px] font-semibold text-emerald-400 shrink-0">
                            Salvo ✓
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pt-2">
                      <TicketPhotosSection
                        source="grafana"
                        isCleared
                        ticketId={item.id}
                        photos={item.photos || []}
                        onPhotosChange={(nextPhotos) => {
                          setClearedList((prev) =>
                            prev.map((c) => (c.id === item.id ? { ...c, photos: nextPhotos } : c)),
                          );
                        }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Selecionar Minhas Áreas */}
      {showMyAreasModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-[#090C13] border border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Layers className="w-4 h-4 text-blue-400" />
                <div>
                  <h3 className="text-sm font-bold text-white">Minhas Áreas (CFs Personalizados)</h3>
                  <p className="text-[11px] text-slate-400">
                    Selecione os CFs que deseja acompanhar. A preferência fica salva para o seu usuário.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowMyAreasModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 bg-white/[0.02]">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => setDraftMyAreas(cfs.map((c) => c.cf))}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 transition"
                >
                  Selecionar Todas
                </button>
                <button
                  onClick={() => setDraftMyAreas([])}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 transition"
                >
                  Limpar
                </button>
              </div>
              <span className="text-[11px] text-blue-300 font-semibold">
                {draftMyAreas.length} área{draftMyAreas.length === 1 ? '' : 's'} selecionada{draftMyAreas.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {regionGroups.map((group) => {
                const groupItems = cfs.filter((c) => c.regional === group.key);
                if (groupItems.length === 0) return null;
                const allGroupSelected = groupItems.every((c) => draftMyAreas.includes(c.cf));
                return (
                  <div key={group.key} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                        {group.title}
                      </span>
                      <button
                        onClick={() => {
                          const groupCodes = groupItems.map((c) => c.cf);
                          if (allGroupSelected) {
                            setDraftMyAreas((prev) => prev.filter((cf) => !groupCodes.includes(cf)));
                          } else {
                            setDraftMyAreas((prev) => Array.from(new Set([...prev, ...groupCodes])));
                          }
                        }}
                        className="text-[11px] text-blue-400 hover:text-blue-300 font-semibold"
                      >
                        {allGroupSelected ? `Desmarcar ${group.title}` : `Marcar toda ${group.title}`}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {groupItems.map((item) => {
                        const checked = draftMyAreas.includes(item.cf);
                        return (
                          <button
                            key={item.cf}
                            type="button"
                            onClick={() =>
                              setDraftMyAreas((prev) =>
                                prev.includes(item.cf)
                                  ? prev.filter((x) => x !== item.cf)
                                  : [...prev, item.cf]
                              )
                            }
                            className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-left transition ${
                              checked
                                ? 'bg-blue-500/15 border-blue-400/60 text-white'
                                : 'bg-white/[0.02] border-white/10 text-slate-300 hover:border-white/25'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold leading-tight">{item.cf}</div>
                              <div className="text-[10px] text-slate-400 truncate">{item.label}</div>
                            </div>
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                checked
                                  ? 'bg-blue-500 border-blue-400 text-white'
                                  : 'border-white/20 bg-white/5'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3 stroke-[3]" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="px-5 py-3.5 border-t border-white/10 bg-white/[0.02] flex flex-wrap items-center justify-between gap-2">
              {isMyAreasFiltered ? (
                <button
                  onClick={toggleMyAreasOff}
                  className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/10 transition"
                >
                  Mostrar Todas as Áreas
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowMyAreasModal(false)}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/10 transition"
                >
                  Cancelar
                </button>
                <button
                  onClick={() => applyMyAreas(draftMyAreas, draftMyAreas.length > 0)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#e20613] hover:bg-[#c80510] text-white transition shadow-lg shadow-[#e20613]/20"
                >
                  {draftMyAreas.length > 0
                    ? `Aplicar Minhas Áreas (${draftMyAreas.length})`
                    : 'Aplicar (Mostrar Todas)'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Atualização Manual das Bases (RAL -> RAL + QUA, REC -> REC) */}
      {showManualUpload && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-xl bg-[#0B0F17] border border-white/15 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between bg-white/[0.02]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center text-amber-300">
                  <Upload className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Atualização Manual de Bases Grafana</h3>
                  <p className="text-[11px] text-slate-400">
                    Envie RAL (separa automaticamente RAL + QUA) e/ou REC (.csv, .xlsx, .xlsm, .xls)
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowManualUpload(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-3 text-xs text-amber-100/90 leading-relaxed">
                Enquanto os arquivos do GitHub não receberem uma nova atualização, seus dados manuais ficam protegidos e não serão sobrescritos. Assim que o GitHub atualizar, a sincronização automática retorna sozinha.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* Base RAL */}
                <label className="block cursor-pointer rounded-xl border border-dashed border-white/20 hover:border-amber-400/60 bg-white/[0.02] hover:bg-white/[0.04] p-4 transition">
                  <input
                    type="file"
                    accept=".csv,.xlsx,.xlsm,.xls"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setManualRalFile(f);
                      setManualUploadError(null);
                    }}
                  />
                  <div className="flex items-center gap-2 text-xs font-bold text-white mb-1">
                    <FileSpreadsheet className="w-4 h-4 text-[#e20613]" />
                    Base RAL (RAL + QUA)
                  </div>
                  <p className="text-[11px] text-slate-400 mb-2">
                    Separa automaticamente filas RAL e QUALIDADE.
                  </p>
                  <div className="text-[11px] font-medium truncate px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/10 text-slate-200">
                    {manualRalFile ? manualRalFile.name : 'Selecionar arquivo RAL...'}
                  </div>
                </label>

                {/* Base REC */}
                <label className="block cursor-pointer rounded-xl border border-dashed border-white/20 hover:border-amber-400/60 bg-white/[0.02] hover:bg-white/[0.04] p-4 transition">
                  <input
                    type="file"
                    accept=".csv,.xlsx,.xlsm,.xls"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setManualRecFile(f);
                      setManualUploadError(null);
                    }}
                  />
                  <div className="flex items-center gap-2 text-xs font-bold text-white mb-1">
                    <FileSpreadsheet className="w-4 h-4 text-sky-400" />
                    Base REC
                  </div>
                  <p className="text-[11px] text-slate-400 mb-2">
                    Atualiza exclusivamente a fila de Reclamações (REC).
                  </p>
                  <div className="text-[11px] font-medium truncate px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/10 text-slate-200">
                    {manualRecFile ? manualRecFile.name : 'Selecionar arquivo REC...'}
                  </div>
                </label>
              </div>

              {manualUploadError && (
                <div className="rounded-xl bg-red-500/15 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-red-400" />
                  <span>{manualUploadError}</span>
                </div>
              )}

              {manualUploadResult && (
                <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3.5 py-2.5 text-xs text-emerald-100 space-y-1">
                  <div className="font-semibold flex items-center gap-1.5 text-emerald-300">
                    <Check className="w-4 h-4" />
                    Base manual aplicada com sucesso!
                  </div>
                  <div className="text-[11px] text-emerald-100/90">
                    {manualUploadResult.updated_types.includes('RAL') && (
                      <span>RAL carregadas: <strong>{manualUploadResult.ral_loaded}</strong> · QUA carregadas: <strong>{manualUploadResult.qua_loaded}</strong>{' · '}</span>
                    )}
                    {manualUploadResult.updated_types.includes('REC') && (
                      <span>REC carregadas: <strong>{manualUploadResult.rec_loaded}</strong>{' · '}</span>
                    )}
                    Novos: <strong>{manualUploadResult.new_count}</strong> · Sanados: <strong>{manualUploadResult.cleared_now}</strong>
                  </div>
                  {(manualUploadResult.manual_updated_by || manualUploadResult.manual_updated_at) && (
                    <div className="text-[11px] text-emerald-200/90">
                      Enviado em <strong>{manualUploadResult.manual_updated_at || '-'}</strong>
                      {manualUploadResult.manual_updated_by ? ` (${manualUploadResult.manual_updated_by})` : ''}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-white/10 bg-white/[0.02] flex items-center justify-end gap-2">
              <button
                onClick={() => setShowManualUpload(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/10 transition"
              >
                Fechar
              </button>
              <button
                onClick={handleManualUploadSubmit}
                disabled={manualUploading || (!manualRalFile && !manualRecFile)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 transition disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                {manualUploading ? 'Processando...' : 'Aplicar Base Manual'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Plan x Port (Baixada BX1 e Metropolitana MTP) */}
      {showPlanPort && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-white/15 bg-[#0F1422] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between bg-white/[0.02]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-purple-500/15 border border-purple-400/30 flex items-center justify-center text-purple-300">
                  <ClipboardList className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Plan x Port — Baixada (BX1) e Metropolitana (MTP)</h3>
                  <p className="text-[11px] text-slate-400">
                    Aceita automaticamente tanto o modelo da Baixada quanto a planilha .csv exportada do portal para atualizar Equipe, Status e Notas.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowPlanPort(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-xl border border-dashed border-purple-400/40 bg-purple-500/[0.06] p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-purple-200">
                    Upload da Planilha (.xlsx, .xlsm, .xls, .csv, .txt)
                  </div>
                  <div className="text-[11px] text-slate-400 truncate mt-0.5">
                    {planPortFile ? `Selecionado: ${planPortFile.name}` : 'Envie o arquivo Controle da Área.xlsx ou cole o texto abaixo.'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {planPortFile && (
                    <button
                      type="button"
                      onClick={() => setPlanPortFile(null)}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-slate-300 hover:bg-white/10 cursor-pointer"
                    >
                      Limpar
                    </button>
                  )}
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-purple-600 hover:bg-purple-500 text-white cursor-pointer transition">
                    <Upload className="w-3.5 h-3.5" />
                    Escolher Arquivo
                    <input
                      type="file"
                      accept=".xlsx,.xlsm,.xls,.csv,.txt"
                      className="hidden"
                      onChange={(e) => {
                        setPlanPortFile(e.target.files?.[0] || null);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>

              <textarea
                rows={8}
                value={planPortText}
                onChange={(e) => setPlanPortText(e.target.value)}
                disabled={!!planPortFile}
                placeholder="Cole aqui o TXT da planilha (modelo Baixada/MTP) OU o conteúdo da planilha .csv exportada do portal..."
                className="w-full rounded-xl bg-[#090D16] border border-white/15 p-3 text-xs text-slate-200 placeholder:text-slate-500 font-mono focus:outline-none focus:border-purple-400/60 disabled:opacity-40"
              />

              {planPortError && (
                <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
                  {planPortError}
                </div>
              )}

              {planPortResult && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-3 text-xs text-emerald-100 space-y-1.5">
                  <div className="font-bold text-emerald-300">
                    Plan x Port aplicado (BX1 / MTP): {planPortResult.updated_count} ticket(s) atualizado(s) · {planPortResult.notes_added} nota(s) inserida(s) (de {planPortResult.parsed_count} identificado(s)).
                  </div>
                  {planPortResult.skipped_other_cf.length > 0 && (
                    <div className="text-[11px] text-amber-200">
                      Ignorado(s) por pertencerem a outra área (não-BX1/MTP):{' '}
                      {planPortResult.skipped_other_cf.map((s) => `${s.ticket_key} (${s.cf})`).join(', ')}
                    </div>
                  )}
                  {planPortResult.not_found.length > 0 && (
                    <div className="text-[11px] text-slate-300">
                      Não encontrado(s) no painel ativo: {planPortResult.not_found.join(', ')}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-white/10 bg-white/[0.02] flex items-center justify-end gap-2">
              <button
                onClick={() => setShowPlanPort(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/10 transition cursor-pointer"
              >
                Fechar
              </button>
              <button
                onClick={handlePlanPortSubmit}
                disabled={planPortLoading || (!planPortFile && !planPortText.trim())}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-purple-600 hover:bg-purple-500 text-white transition disabled:opacity-50 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                {planPortLoading ? 'Processando...' : 'Aplicar na Baixada (BX1)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Resumo do Status do Acionamento (Todas as Áreas) */}
      {showStatusSummaryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl border border-[var(--color-border-strong)] bg-[var(--surface-card)] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--color-border)] flex items-center justify-between bg-[var(--surface-raised)]">
              <div>
                <h3 className="text-sm font-bold text-[var(--ink)] flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-emerald-500" />
                  Resumo do Status do Acionamento — Grafana
                </h3>
                <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                  Copie o resumo de todas as áreas para enviar como mensagem.
                </p>
              </div>
              <button
                onClick={() => setShowStatusSummaryModal(false)}
                className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-card)] transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'visible', label: isMyAreasFiltered ? 'Minhas Áreas' : 'Visíveis' },
                      { id: 'all', label: 'Todas as CFs' },
                      { id: 'INTERIOR', label: 'Interior' },
                      { id: 'CAPITAL', label: 'Capital' },
                      { id: 'ES', label: 'ES' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setClassSummaryScope(opt.id)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                        classSummaryScope === opt.id
                          ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-500'
                          : 'bg-[var(--surface-raised)] border-[var(--color-border)] text-[var(--ink)] hover:opacity-80'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => copyText('all-areas-status', allAreasStatusSummaryText)}
                  disabled={!allAreasStatusSummaryText}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition disabled:opacity-40 cursor-pointer"
                >
                  {copiedId === 'all-areas-status' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedId === 'all-areas-status' ? 'Copiado!' : 'Copiar Todas as Áreas'}
                </button>
              </div>

              <pre className="p-4 rounded-xl bg-[var(--surface-raised)] border border-[var(--color-border)] text-xs text-[var(--ink)] font-mono whitespace-pre-wrap max-h-96 overflow-y-auto leading-relaxed">
                {allAreasStatusSummaryText || 'Nenhum ticket ativo nas áreas selecionadas.'}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* Modal Resumo Classificação (RAL e REC) */}
      {showClassSummary && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowClassSummary(false)}
        >
          <div
            className="w-full max-w-3xl bg-[var(--surface)] text-[var(--ink)] border border-[var(--color-border-strong)] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[var(--color-border)] flex items-center justify-between bg-[var(--surface-raised)]">
              <div className="flex items-center gap-2.5">
                <ClipboardList className="w-5 h-5 text-emerald-500" />
                <div>
                  <h2 className="text-sm font-bold text-[var(--ink)]">Resumo Classificação — RAL e REC</h2>
                  <p className="text-[11px] text-[var(--ink-muted)]">
                    Total ativo, classificadas e tickets com notas por CF
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowClassSummary(false)}
                className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-black/10 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {([
                    { id: 'visible', label: isMyAreasFiltered ? 'Minhas Áreas' : 'Todas em Tela' },
                    { id: 'all', label: 'Todas (16)' },
                    { id: 'INTERIOR', label: 'Interior' },
                    { id: 'CAPITAL', label: 'Capital' },
                    { id: 'ES', label: 'ES' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => setClassSummaryScope(opt.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                        classSummaryScope === opt.id
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-[var(--surface-raised)] border-[var(--color-border)] text-[var(--ink)] hover:opacity-80'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => copyText('class-summary', classSummaryText)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition"
                >
                  {copiedId === 'class-summary' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedId === 'class-summary' ? 'Copiado!' : 'Copiar Resumo'}
                </button>
              </div>

              <div className="overflow-x-auto border border-[var(--color-border)] rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[var(--surface-raised)] text-[var(--ink)] border-b border-[var(--color-border)] text-[11px] uppercase">
                      <th className="py-2 px-3">CF</th>
                      <th className="py-2 px-2.5 text-center">RAL</th>
                      <th className="py-2 px-2.5 text-center">RAL Classif.</th>
                      <th className="py-2 px-2.5 text-center">RAL Notas</th>
                      <th className="py-2 px-2.5 text-center">REC</th>
                      <th className="py-2 px-2.5 text-center">REC Classif.</th>
                      <th className="py-2 px-2.5 text-center">REC Notas</th>
                      <th className="py-2 px-2.5 text-right">Copiar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {classSummaryCfs.map((c) => {
                      const rowCopyKey = `class-summary-${c.cf}`;
                      const isRowCopied = copiedId === rowCopyKey;
                      return (
                        <tr key={c.cf} className="border-b border-[var(--color-border)] hover:bg-[var(--surface-raised)]/60">
                          <td className="py-2 px-3 font-bold text-[var(--ink)]">
                            {c.cf} <span className="text-[10px] font-normal text-[var(--ink-muted)]">({c.regional})</span>
                          </td>
                          <td className="py-2 px-2.5 text-center font-mono text-[var(--ink)]">{c.ral || 0}</td>
                          <td className="py-2 px-2.5 text-center font-mono font-semibold text-emerald-500">{c.ral_classified || 0}</td>
                          <td className="py-2 px-2.5 text-center font-mono font-semibold text-sky-500">{c.ral_notes || 0}</td>
                          <td className="py-2 px-2.5 text-center font-mono text-[var(--ink)]">{c.rec || 0}</td>
                          <td className="py-2 px-2.5 text-center font-mono font-semibold text-emerald-500">{c.rec_classified || 0}</td>
                          <td className="py-2 px-2.5 text-center font-mono font-semibold text-sky-500">{c.rec_notes || 0}</td>
                          <td className="py-2 px-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => copyText(rowCopyKey, formatCfClassSummary(c))}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold bg-[var(--surface-raised)] border border-[var(--color-border)] text-[var(--ink)] hover:border-emerald-500/60 transition cursor-pointer"
                              title={`Copiar resumo de ${c.cf}`}
                            >
                              {isRowCopied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                              {isRowCopied ? 'Copiado' : 'Copiar'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[var(--surface-raised)] font-bold text-[var(--ink)] border-t border-[var(--color-border-strong)]">
                      <td className="py-2 px-3">TOTAL</td>
                      <td className="py-2 px-2.5 text-center font-mono">{classSummaryCfs.reduce((a, c) => a + (c.ral || 0), 0)}</td>
                      <td className="py-2 px-2.5 text-center font-mono text-emerald-500">{classSummaryCfs.reduce((a, c) => a + (c.ral_classified || 0), 0)}</td>
                      <td className="py-2 px-2.5 text-center font-mono text-sky-500">{classSummaryCfs.reduce((a, c) => a + (c.ral_notes || 0), 0)}</td>
                      <td className="py-2 px-2.5 text-center font-mono">{classSummaryCfs.reduce((a, c) => a + (c.rec || 0), 0)}</td>
                      <td className="py-2 px-2.5 text-center font-mono text-emerald-500">{classSummaryCfs.reduce((a, c) => a + (c.rec_classified || 0), 0)}</td>
                      <td className="py-2 px-2.5 text-center font-mono text-sky-500">{classSummaryCfs.reduce((a, c) => a + (c.rec_notes || 0), 0)}</td>
                      <td className="py-2 px-2.5" />
                    </tr>
                  </tfoot>
                </table>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-[var(--ink-muted)] uppercase mb-1.5">
                  Pré-visualização para WhatsApp
                </div>
                <pre className="p-3 rounded-xl bg-[var(--surface-raised)] border border-[var(--color-border)] text-[11px] text-[var(--ink)] font-mono whitespace-pre-wrap max-h-48 overflow-y-auto">
                  {classSummaryText}
                </pre>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-[var(--color-border)] bg-[var(--surface-raised)] flex justify-end">
              <button
                onClick={() => setShowClassSummary(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[var(--ink)] border border-[var(--color-border)] hover:opacity-80 transition"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
