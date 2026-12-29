import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  Layers,
  LayoutGrid,
  MapPin,
  MoreHorizontal,
  Network,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Ticket,
  Upload,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import GrafanaSgoSlideButton from '../components/GrafanaSgoSlideButton';
import TicketPhotosSection, { type TicketPhoto } from '../components/TicketPhotosSection';
import { isCoordenadorOuSupervisorClaro, useAuth } from '../state/AuthContext';
import { formatAreaSummary } from '../utils/areaSummary';

export type SgoQueueType = 'FO' | 'MDU' | 'GPON' | 'HFC' | 'HFC_MDU';
type SortField = 'inicio' | 'classification' | 'city';

interface SgoSyncMeta {
  updated_hm: string;
  last_sync_at: string | null;
  updated_by: string;
  status: string;
}

interface SgoTotals {
  fo: number;
  mdu: number;
  gpon: number;
  hfc: number;
}

interface SgoCfSummary {
  cf: string;
  label: string;
  regional: 'INTERIOR' | 'CAPITAL';
  fo: number;
  mdu: number;
  gpon: number;
  hfc: number;
  new_fo: number;
  new_mdu: number;
  new_gpon: number;
  new_hfc: number;
  status_counts?: Record<string, number>;
}

interface SgoNewFeedItem {
  id: number;
  incident_number: string;
  queue_type: SgoQueueType;
  cf: string;
  regional: string;
  city: string;
  topologia: string;
  inicio_raw: string;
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

interface SgoTicket {
  id: number;
  ticket_key: string;
  incident_number: string;
  queue_type: SgoQueueType;
  city: string;
  cf: string;
  cf_label: string;
  regional: string;
  rede_raw: string;
  topologia: string;
  outage_type: string;
  node_name: string;
  inicio_raw: string;
  inicio_iso: string | null;
  status_andamento: string;
  responsible_user_id: number | null;
  responsible_name: string;
  responsibles?: { tech_id: number | null; user_id: number | null; name: string }[];
  distancia: string;
  referencia: string;
  endereco: string;
  is_new: boolean;
  notes: TicketNote[];
  photos?: TicketPhoto[];
  sla_hours: number;
  sla_deadline?: string;
  sla_status: 'ok' | 'overdue' | 'unknown';
  sla_label: string;
  sla_whatsapp: string;
  sla_delta_minutes: number;
}

interface SgoClearedTicket {
  id: number;
  incident_number: string;
  queue_type: SgoQueueType;
  city: string;
  cf: string;
  regional: string;
  rede_raw: string;
  topologia: string;
  outage_type: string;
  node_name: string;
  inicio_raw: string;
  status_andamento: string;
  responsible_name: string;
  distancia: string;
  referencia: string;
  endereco: string;
  notes: TicketNote[];
  photos?: TicketPhoto[];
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

interface SgoTimelineItem {
  queue_type: SgoQueueType;
  incident_number: string;
  cf: string;
  regional: 'INTERIOR' | 'CAPITAL';
  city: string;
  topologia: string;
  inicio_raw: string;
  elapsed_minutes: number | null;
}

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

const SGO_QUEUES: SgoQueueType[] = ['FO', 'MDU', 'GPON', 'HFC', 'HFC_MDU'];

const QUEUE_BADGE_CLS: Record<SgoQueueType, string> = {
  FO: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35',
  MDU: 'bg-sky-500/20 text-sky-300 border-sky-500/35',
  GPON: 'bg-violet-500/20 text-violet-300 border-violet-500/35',
  HFC: 'bg-amber-500/20 text-amber-300 border-amber-500/35',
  HFC_MDU: 'bg-orange-500/20 text-orange-300 border-orange-500/35',
};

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

function getQueueBoxTone(count: number, queue: SgoQueueType): string {
  if (count === 0) return 'bg-white/[0.03] border-white/5 text-slate-500';
  if (queue === 'FO') {
    return count >= 5
      ? 'bg-[#e20613]/20 border-[#e20613]/45 text-red-200'
      : 'bg-emerald-500/14 border-emerald-500/30 text-emerald-300';
  }
  if (queue === 'MDU') {
    return count >= 5
      ? 'bg-sky-500/20 border-sky-400/45 text-sky-200'
      : 'bg-sky-500/12 border-sky-500/30 text-sky-300';
  }
  if (queue === 'GPON') {
    return count >= 5
      ? 'bg-violet-500/22 border-violet-400/45 text-violet-200'
      : 'bg-violet-500/12 border-violet-500/30 text-violet-300';
  }
  // HFC
  if (count >= 10) return 'bg-[#e20613]/20 border-[#e20613]/45 text-red-200';
  return 'bg-amber-500/16 border-amber-400/35 text-amber-200';
}

function writeTextToSystemClipboard(text: string) {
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
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).catch(() => {
      if (!execOk) {
        // ignore
      }
    });
  }
}

export default function SgoPage() {
  const { user: currentUser } = useAuth();
  const myAreasStorageKey = useMemo(() => {
    const uid = currentUser?.id ?? currentUser?.username ?? 'anon';
    return `sgo_my_areas_${uid}`;
  }, [currentUser?.id, currentUser?.username]);
  const myAreasActiveKey = useMemo(() => `${myAreasStorageKey}_active`, [myAreasStorageKey]);

  const [myAreas, setMyAreas] = useState<string[]>([]);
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
  const canManageBase = isCoordenadorOuSupervisorClaro(currentUser);
  const [totals, setTotals] = useState<Record<string, SgoTotals>>({
    ALL: { fo: 0, mdu: 0, gpon: 0, hfc: 0 },
    INTERIOR: { fo: 0, mdu: 0, gpon: 0, hfc: 0 },
    CAPITAL: { fo: 0, mdu: 0, gpon: 0, hfc: 0 },
  });
  const [cfs, setCfs] = useState<SgoCfSummary[]>([]);
  const [timeline, setTimeline] = useState<SgoTimelineItem[]>([]);
  const [timelineQueueFilter, setTimelineQueueFilter] = useState<SgoQueueType>('FO');
  const [timelineAreaFilter, setTimelineAreaFilter] = useState<string>('ALL');
  const [timelineWindowFilter, setTimelineWindowFilter] = useState<'ALL' | 'WITHIN_24H' | 'OVER_24H'>('ALL');
  const [selectedTimelineBucket, setSelectedTimelineBucket] = useState<string | null>(null);
  const [newFeed, setNewFeed] = useState<Record<'fo' | 'mdu' | 'gpon' | 'hfc', SgoNewFeedItem[]>>({
    fo: [],
    mdu: [],
    gpon: [],
    hfc: [],
  });
  const [clearedTotal, setClearedTotal] = useState(0);
  const [syncMeta, setSyncMeta] = useState<SgoSyncMeta>({
    updated_hm: '00:00',
    last_sync_at: null,
    updated_by: '',
    status: 'pending',
  });
  const [serverTime, setServerTime] = useState('');

  // Drill-down selection
  const [selectedCf, setSelectedCf] = useState<string | null>(null);
  const [selectedQueue, setSelectedQueue] = useState<SgoQueueType>('FO');
  const [tickets, setTickets] = useState<SgoTicket[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortField, setSortField] = useState<SortField>('inicio');
  const [sortAsc, setSortAsc] = useState(true);
  const [chartMode, setChartMode] = useState<SgoQueueType>('FO');
  const [showFilterBar, setShowFilterBar] = useState(false);
  const [compactGrid, setCompactGrid] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(120);

  // Buscador Google-style (Node -> Endereços.xlsx | Número -> Sanadas)
  const [globalQuery, setGlobalQuery] = useState('');
  const [globalSearching, setGlobalSearching] = useState(false);
  const [globalActiveTickets, setGlobalActiveTickets] = useState<SgoTicket[]>([]);
  const [pendingFocusTicketId, setPendingFocusTicketId] = useState<number | null>(null);
  const [globalResult, setGlobalResult] = useState<{
    mode: 'empty' | 'node' | 'cleared';
    query: string;
    addresses: {
      node: string;
      col_aa?: string;
      col_ab?: string;
      col_d?: string;
      endereco: string;
      numero_ref: string;
      maps_url?: string;
    }[];
    cleared: SgoClearedTicket[];
  } | null>(null);

  // Selection & Detail Modal
  const [selectedTicketIds, setSelectedTicketIds] = useState<number[]>([]);
  const [detailTicketId, setDetailTicketId] = useState<number | null>(null);
  const [showAssociarModal, setShowAssociarModal] = useState(false);
  const [associarQuery, setAssociarQuery] = useState('');
  const [associating, setAssociating] = useState(false);

  // Cleared (Sanadas) modal
  const [showCleared, setShowCleared] = useState(false);
  const [clearedList, setClearedList] = useState<SgoClearedTicket[]>([]);
  const [clearedSearch, setClearedSearch] = useState('');
  const [loadingCleared, setLoadingCleared] = useState(false);

  // Export menu
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showStatusSummaryModal, setShowStatusSummaryModal] = useState(false);
  const [statusSummaryScope, setStatusSummaryScope] = useState<'visible' | 'all' | 'INTERIOR' | 'CAPITAL'>('visible');
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const [headerCollapsed, setHeaderCollapsed] = useState<boolean>(true);
  function toggleHeaderCollapsed() {
    setHeaderCollapsed((prev) => !prev);
  }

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
  const [distRefDrafts, setDistRefDrafts] = useState<
    Record<number, { distancia: string; referencia: string; endereco: string }>
  >({});
  const [savedDistRefId, setSavedDistRefId] = useState<number | null>(null);
  const [clearedDistRefDrafts, setClearedDistRefDrafts] = useState<
    Record<number, { distancia: string; referencia: string; endereco: string }>
  >({});
  const [savedClearedDistRefId, setSavedClearedDistRefId] = useState<number | null>(null);

  // People autocomplete (shared with Grafana people endpoint)
  const [peopleList, setPeopleList] = useState<PersonOption[]>([]);
  const [respEditingFor, setRespEditingFor] = useState<number | null>(null);
  const [respQuery, setRespQuery] = useState('');

  // Manual Upload Modal
  const [showManualUpload, setShowManualUpload] = useState(false);
  const [manualSgoFile, setManualSgoFile] = useState<File | null>(null);
  const [manualUploading, setManualUploading] = useState(false);
  const [manualUploadError, setManualUploadError] = useState<string | null>(null);
  const [manualUploadResult, setManualUploadResult] = useState<{
    total_loaded: number;
    fo_loaded: number;
    mdu_loaded: number;
    gpon_loaded: number;
    hfc_loaded: number;
    new_count: number;
    cleared_now: number;
    updated_hm: string;
  } | null>(null);

  // Carga Automática (AUT) — outage.claro.com.br/inc/list (Aberto até Segurança Pública)
  const [showAutModal, setShowAutModal] = useState(false);
  const [autText, setAutText] = useState('');
  const [autToken, setAutToken] = useState('sgo_8f4c19a7e2b64d0391f5c8a2d7e4b609');
  const [autLoading, setAutLoading] = useState(false);
  const [autError, setAutError] = useState<string | null>(null);
  const [autSuccess, setAutSuccess] = useState<string | null>(null);
  const [autCycleRunning, setAutCycleRunning] = useState(false);
  const [autCycleStep, setAutCycleStep] = useState(0); // 1..5
  const [autCountdownSec, setAutCountdownSec] = useState(0);
  const [autToast, setAutToast] = useState<string | null>(null);
  const autDirHandleRef = useRef<any>(null);
  const autLastFileKeyRef = useRef<string>('');
  const [syncingExt, setSyncingExt] = useState(false);
  const [syncExtFeedback, setSyncExtFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  function triggerSgoExtensionSync(): Promise<{ handled: boolean; ok: boolean; error?: string }> {
    return new Promise((resolve) => {
      const reqId = `sgo_sync_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      let extensionDetected = false;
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
        if (ev.data.type === 'GESTAO_EXTERNA_SGO_PONG') {
          extensionDetected = true;
          clearTimeout(pingTimer);
          window.postMessage({ type: 'GESTAO_EXTERNA_SGO_COLLECT_NOW', reqId }, window.location.origin);
        } else if (ev.data.type === 'GESTAO_EXTERNA_SGO_COLLECT_DONE' && ev.data.reqId === reqId) {
          finish({
            handled: true,
            ok: Boolean(ev.data.ok),
            error: ev.data.error || undefined,
          });
        }
      };

      window.addEventListener('message', onMsg);
      const pingTimer = window.setTimeout(() => {
        if (!extensionDetected) {
          finish({ handled: false, ok: false });
        }
      }, 650);
      const collectTimer = window.setTimeout(() => {
        finish({ handled: extensionDetected, ok: false, error: 'Tempo esgotado na coleta do Coletor SGO.' });
      }, 35000);

      window.postMessage({ type: 'GESTAO_EXTERNA_SGO_PING' }, window.location.origin);
    });
  }

  async function handleSgoManualSync() {
    setSyncingExt(true);
    setSyncExtFeedback(null);
    try {
      const extRes = await triggerSgoExtensionSync();
      if (!extRes.handled) {
        setSyncExtFeedback({
          ok: false,
          msg: 'Extensão Coletor SGO não detectada neste navegador. Baixe em "Extensão Coletor (.zip)" e instale no Chrome/Edge.',
        });
      } else if (!extRes.ok) {
        setSyncExtFeedback({
          ok: false,
          msg: extRes.error || 'Falha ao coletar dados na aba do SGO.',
        });
      } else {
        setSyncExtFeedback({ ok: true, msg: 'Base SGO atualizada automaticamente via Coletor SGO!' });
      }
      await fetchDashboard(true);
      if (selectedCf) await fetchTickets(selectedCf, selectedQueue);
    } catch (err: any) {
      setSyncExtFeedback({ ok: false, msg: err?.message || 'Erro ao sincronizar SGO.' });
    } finally {
      setSyncingExt(false);
    }
  }

  const fetchDashboard = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await api.get<any>('/api/sgo/dashboard');
      if (data.totals) setTotals(data.totals);
      if (Array.isArray(data.cfs)) setCfs(data.cfs);
      if (Array.isArray(data.timeline)) setTimeline(data.timeline);
      if (data.new_feed) setNewFeed(data.new_feed);
      setClearedTotal(data.cleared_total ?? 0);
      if (data.sync) setSyncMeta(data.sync);
      if (data.server_time_brt) setServerTime(data.server_time_brt);
    } catch (err) {
      console.error('Erro ao carregar SGO:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchTickets = useCallback(async (cf: string, queue: SgoQueueType) => {
    setLoadingTickets(true);
    try {
      const data = await api.get<any>('/api/sgo/tickets', { cf, queue });
      setTickets(data.tickets || []);
      if (data.server_time_brt) setServerTime(data.server_time_brt);
    } catch (err) {
      console.error('Erro ao carregar incidentes SGO:', err);
    } finally {
      setLoadingTickets(false);
    }
  }, []);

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
      const data = await api.get<any>('/api/sgo/cleared', q ? { search: q } : undefined);
      setClearedList(data.cleared || []);
    } catch (err) {
      console.error('Erro ao carregar sanadas SGO:', err);
    } finally {
      setLoadingCleared(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
    fetchPeople();
  }, [fetchDashboard, fetchPeople]);

  // Atualização silenciosa periódica para recalcular SLA 6h em tempo real
  useEffect(() => {
    const timer = window.setInterval(() => {
      fetchDashboard(true);
      if (selectedCf) fetchTickets(selectedCf, selectedQueue);
    }, 60000);
    return () => window.clearInterval(timer);
  }, [fetchDashboard, fetchTickets, selectedCf, selectedQueue]);

  useEffect(() => {
    if (!pendingFocusTicketId) return;
    const exists = tickets.some((t) => t.id === pendingFocusTicketId);
    if (!exists) return;
    const id = pendingFocusTicketId;
    setPendingFocusTicketId(null);
    setDetailTicketId(id);
    window.setTimeout(() => {
      document.getElementById(`sgo-card-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
  }, [tickets, pendingFocusTicketId]);

  useEffect(() => {
    const q = globalQuery.trim();
    if (!q) {
      setGlobalResult(null);
      setGlobalActiveTickets([]);
      setGlobalSearching(false);
      return;
    }
    const timer = window.setTimeout(async () => {
      setGlobalSearching(true);
      try {
        const [res, activeRes] = await Promise.all([
          api.get<{
            mode: 'empty' | 'node' | 'cleared';
            query: string;
            addresses: {
      node: string;
      col_aa?: string;
      col_ab?: string;
      col_d?: string;
      endereco: string;
      numero_ref: string;
      maps_url?: string;
    }[];
            cleared: SgoClearedTicket[];
          }>('/api/sgo/search', { q }),
          api.get<{ tickets: SgoTicket[] }>('/api/sgo/tickets', { search: q }),
        ]);
        setGlobalResult(res);
        setGlobalActiveTickets((activeRes.tickets || []).slice(0, 30));
      } catch (err) {
        console.error('Erro no buscador SGO:', err);
      } finally {
        setGlobalSearching(false);
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [globalQuery]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setShowExportMenu(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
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

  function openManualUploadModal() {
    setManualUploadError(null);
    setManualUploadResult(null);
    setManualSgoFile(null);
    setShowManualUpload(true);
  }

  async function handleManualUploadSubmit() {
    if (!manualSgoFile) {
      setManualUploadError('Selecione o arquivo da base SGO (.xlsx, .xlsm, .xls ou .csv).');
      return;
    }
    setManualUploading(true);
    setManualUploadError(null);
    setManualUploadResult(null);
    // Carga manual tem prioridade máxima: cancela qualquer processo automático em andamento
    setAutCycleRunning(false);
    setAutCycleStep(0);
    setAutCountdownSec(0);
    try {
      const fd = new FormData();
      fd.append('sgo_file', manualSgoFile);
      const res = await api.postFormData<{
        success: boolean;
        total_loaded: number;
        fo_loaded: number;
        mdu_loaded: number;
        gpon_loaded: number;
        hfc_loaded: number;
        new_count: number;
        cleared_now: number;
        updated_hm: string;
      }>('/api/sgo/manual-upload', fd, { timeoutMs: 300000 });
      setManualUploadResult(res);
      await fetchDashboard(true);
      if (selectedCf) await fetchTickets(selectedCf, selectedQueue);
    } catch (err: any) {
      setManualUploadError(err?.message || 'Falha ao carregar base SGO.');
    } finally {
      setManualUploading(false);
    }
  }

  async function uploadSgoFileDirect(file: File) {
    setAutLoading(true);
    setAutError(null);
    try {
      const fd = new FormData();
      fd.append('sgo_file', file);
      const res = await api.postFormData<{
        success: boolean;
        total_loaded: number;
        updated_hm: string;
      }>('/api/sgo/manual-upload', fd, { timeoutMs: 300000 });
      const msg = `SGO atualizado! (${res.total_loaded} incidentes · ${res.updated_hm})`;
      setAutSuccess(msg);
      setAutToast(msg);
      setTimeout(() => setAutToast((curr) => (curr === msg ? null : curr)), 6000);
      await fetchDashboard(true);
      if (selectedCf) await fetchTickets(selectedCf, selectedQueue);
      return true;
    } catch (err: any) {
      setAutError(err?.message || 'Falha ao carregar arquivo SGO.');
      return false;
    } finally {
      setAutLoading(false);
    }
  }

  async function startAutGuidedCycle() {
    setAutError(null);
    setAutSuccess(null);
    // Tenta vincular pasta Downloads via File System Access API (Edge/Chrome) para detectar o arquivo baixado automaticamente
    if (!autDirHandleRef.current && typeof (window as any).showDirectoryPicker === 'function') {
      try {
        autDirHandleRef.current = await (window as any).showDirectoryPicker({ mode: 'read' });
      } catch {
        // Usuário cancelou ou navegador bloqueou; segue com seleção manual do arquivo baixado
      }
    }
    window.open('https://outage.claro.com.br/inc/list', '_blank', 'noopener,noreferrer');
    setAutCycleRunning(true);
    setAutCycleStep(1);
    setAutCountdownSec(0);
  }

  // Loop de monitoramento da pasta Downloads + contagem regressiva de 10 minutos (5 ciclos)
  useEffect(() => {
    if (!autCycleRunning) return;

    const timer = window.setInterval(async () => {
      if (autCountdownSec > 0) {
        const next = autCountdownSec - 1;
        setAutCountdownSec(next);
        if (next === 0) {
          if (autCycleStep >= 5) {
            setAutCycleRunning(false);
            setAutToast('SGO atualizado! Todos os 5 ciclos automáticos foram concluídos.');
          } else {
            setAutCycleStep((s) => s + 1);
            window.open('https://outage.claro.com.br/inc/list', '_blank', 'noopener,noreferrer');
          }
        }
        return;
      }

      // Se a pasta Downloads foi vinculada, procura o arquivo mais recente (.xlsx/.xls/.csv/.html)
      const dirHandle = autDirHandleRef.current;
      if (dirHandle && !autLoading) {
        try {
          let newestFile: File | null = null;
          let newestTime = 0;
          for await (const entry of dirHandle.values()) {
            if (entry.kind !== 'file') continue;
            const lname = (entry.name || '').toLowerCase();
            if (!lname.endsWith('.xlsx') && !lname.endsWith('.xlsm') && !lname.endsWith('.xls') && !lname.endsWith('.csv') && !lname.endsWith('.html') && !lname.endsWith('.htm')) {
              continue;
            }
            const f: File = await entry.getFile();
            if (f.lastModified > newestTime) {
              newestTime = f.lastModified;
              newestFile = f;
            }
          }
          if (newestFile) {
            const key = `${newestFile.name}:${newestFile.lastModified}:${newestFile.size}`;
            if (key !== autLastFileKeyRef.current && Date.now() - newestFile.lastModified < 15 * 60 * 1000) {
              autLastFileKeyRef.current = key;
              const ok = await uploadSgoFileDirect(newestFile);
              if (ok) {
                if (autCycleStep >= 5) {
                  setAutCycleRunning(false);
                } else {
                  setAutCountdownSec(600); // 10 minutos
                }
              }
            }
          }
        } catch {
          // ignore read errors
        }
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [autCycleRunning, autCountdownSec, autCycleStep, autLoading]);

  async function handleAutSubmit(rawContent?: string) {
    const content = (rawContent ?? autText).trim();
    if (!content) {
      setAutError('Cole os dados copiados de outage.claro.com.br/inc/list ou clique em "Ler da Área de Transferência".');
      return;
    }
    setAutLoading(true);
    setAutError(null);
    setAutSuccess(null);
    try {
      const isHtml = content.toLowerCase().includes('<table') || content.toLowerCase().includes('<tr');
      const fname = isHtml ? 'sgo_aut.html' : 'sgo_aut.csv';
      const blob = new Blob([content], { type: isHtml ? 'text/html' : 'text/csv' });
      const file = new File([blob], fname, { type: isHtml ? 'text/html' : 'text/csv' });
      const fd = new FormData();
      fd.append('sgo_file', file);
      const res = await api.postFormData<{
        success: boolean;
        total_loaded: number;
        updated_hm: string;
      }>('/api/sgo/manual-upload', fd, { timeoutMs: 300000 });
      setAutSuccess(`Carga AUT concluída! ${res.total_loaded} incidentes carregados às ${res.updated_hm}.`);
      await fetchDashboard(true);
      if (selectedCf) await fetchTickets(selectedCf, selectedQueue);
    } catch (err: any) {
      setAutError(err?.message || 'Falha ao processar carga automática.');
    } finally {
      setAutLoading(false);
    }
  }

  async function handleAutFromClipboard() {
    setAutError(null);
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip || !clip.trim()) {
        setAutError('A área de transferência está vazia. Copie os dados em outage.claro.com.br/inc/list primeiro.');
        return;
      }
      setAutText(clip);
      await handleAutSubmit(clip);
    } catch {
      setAutError('Permita o acesso à área de transferência no navegador ou cole o conteúdo abaixo com Ctrl+V.');
    }
  }

  function getAutBookmarkletCode(): string {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://gestaoredeexterna.com.br';
    const tok = (autToken || '').trim();
    return `javascript:(async()=>{try{if(!location.href.includes('outage.claro.com.br/inc/list')){alert('Abra a página https://outage.claro.com.br/inc/list antes de executar.');return;}const allEls=[...document.querySelectorAll('*')];const idxAbertos=allEls.findIndex(e=>e.children.length===0&&/^abertos$/i.test((e.textContent||'').trim()));const idxMinhas=allEls.findIndex((e,i)=>i>idxAbertos&&e.children.length===0&&/^minhas$/i.test((e.textContent||'').trim()));const scopeEls=idxAbertos>=0?(idxMinhas>idxAbertos?allEls.slice(idxAbertos,idxMinhas):allEls.slice(idxAbertos)):allEls;const tables=scopeEls.filter(e=>e.tagName==='TABLE');let targetTable=null;for(const t of tables){const ths=[...t.querySelectorAll('th')].map(h=>(h.innerText||'').trim().toLowerCase());if(ths.some(h=>h==='incidente')||((t.innerText||'').toLowerCase().includes('incidente')&&(t.innerText||'').toLowerCase().includes('cidade'))){targetTable=t;break;}}if(!targetTable){alert('Tabela de "Abertos" (antes de "Minhas") não encontrada.');return;}const dataRows=[...targetTable.querySelectorAll('tbody tr')].filter(tr=>/INM\\d+/i.test(tr.innerText||''));const scopeText=scopeEls.map(e=>e.textContent||'').join(' ');const mPag=scopeText.match(/(\\d+)\\s*-\\s*(\\d+)\\s+de\\s+(\\d+)/i);if(mPag){const totalExpected=parseInt(mPag[3],10);if(dataRows.length<totalExpected){alert('Extração cancelada: apenas '+dataRows.length+' de '+totalExpected+' linhas estão visíveis em "Abertos". Exiba todas as '+totalExpected+' linhas antes de extrair.');return;}}if(dataRows.length===0){alert('Nenhuma linha de incidente encontrada em "Abertos".');return;}const r=await fetch('${origin}/api/sgo/auto-ingest',{method:'POST',headers:{'Content-Type':'text/html; charset=utf-8','X-SGO-Sync-Token':'${tok}'},body:targetTable.outerHTML});const j=await r.json();alert(r.ok?'SGO atualizado! '+j.total_loaded+' incidentes ('+j.updated_hm+')':'Erro: '+(j.error||r.status));}catch(e){alert('Erro ao enviar SGO: '+e);}})();`;
  }

  function handleSelectQueue(cf: string, queue: SgoQueueType) {
    setSelectedCf(cf);
    setSelectedQueue(queue);
    setVisibleLimit(120);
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

  async function handleBulkAssociate(person: PersonOption | null) {
    const targetIds =
      selectedTicketIds.length > 0 ? selectedTicketIds : filteredTickets.map((t) => t.id);
    if (targetIds.length === 0) return;
    setAssociating(true);
    try {
      await Promise.all(
        targetIds.map((tid) =>
          api.put(`/api/sgo/tickets/${tid}/responsible`, {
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
      console.error('Erro ao associar responsável em lote no SGO:', err);
    } finally {
      setAssociating(false);
    }
  }

  function formatCompactSlaTime(t: SgoTicket): string {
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
    try {
      await api.put(`/api/sgo/tickets/${ticketId}/status`, { status_andamento: statusVal });
      setTickets((prev) =>
        prev.map((t) => (t.id === ticketId ? { ...t, status_andamento: statusVal } : t))
      );
    } catch (err) {
      console.error('Erro ao atualizar status SGO:', err);
    }
  }

  function getTicketResponsibles(t: SgoTicket): { tech_id: number | null; user_id: number | null; name: string }[] {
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
      const data = await api.put<any>(`/api/sgo/tickets/${ticketId}/responsible`, {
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
      console.error('Erro ao definir responsáveis SGO:', err);
    }
  }

  async function handleAddNote(ticketId: number, customText?: string) {
    const content = (customText !== undefined ? customText : newNoteText).trim();
    if (!content) return;
    try {
      const data = await api.post<any>(`/api/sgo/tickets/${ticketId}/notes`, { content });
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
      console.error('Erro ao adicionar nota SGO:', err);
    }
  }

  async function handleSaveEditNote(ticketId: number, noteId: number) {
    const content = editNoteText.trim();
    if (!content) return;
    try {
      const data = await api.put<any>(`/api/sgo/notes/${noteId}`, { content });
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
      console.error('Erro ao editar nota SGO:', err);
    }
  }

  async function handleDeleteNote(ticketId: number, noteId: number) {
    try {
      await api.delete(`/api/sgo/notes/${noteId}`);
      setTickets((prev) =>
        prev.map((t) =>
          t.id === ticketId ? { ...t, notes: t.notes.filter((n) => n.id !== noteId) } : t
        )
      );
    } catch (err) {
      console.error('Erro ao remover nota SGO:', err);
    }
  }

  async function handleSaveDistRef(ticket: SgoTicket) {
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
      const res = await api.put<{
        success: boolean;
        distancia: string;
        referencia: string;
        endereco: string;
      }>(`/api/sgo/tickets/${ticket.id}/dist-ref`, { distancia, referencia, endereco });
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
      console.error('Erro ao salvar DIST/REF/Endereço no SGO:', err);
    }
  }

  async function handleSaveClearedDistRef(item: SgoClearedTicket) {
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
      const res = await api.put<{
        success: boolean;
        distancia: string;
        referencia: string;
        endereco: string;
      }>(`/api/sgo/cleared/${item.id}/dist-ref`, { distancia, referencia, endereco });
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
      console.error('Erro ao salvar DIST/REF no histórico SGO:', err);
    }
  }

  function copyQuickText(key: string, value: string) {
    const clean = (value || '').trim();
    if (!clean || clean === '-') return;
    writeTextToSystemClipboard(clean);
    setCopiedId(key);
    setCopiedToast(`Copiado (Ctrl+V): ${clean}`);
    setTimeout(() => setCopiedId((curr) => (curr === key ? null : curr)), 1800);
    setTimeout(
      () => setCopiedToast((curr) => (curr === `Copiado (Ctrl+V): ${clean}` ? null : curr)),
      2400
    );
  }

  function buildGoogleMapsUrl(endereco?: string, explicitUrl?: string): string {
    if (explicitUrl && explicitUrl.trim()) return explicitUrl.trim();
    const q = (endereco || '').trim();
    if (!q || q === '-') return '';
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
  }

  function formatSingleWhatsapp(t: SgoTicket): string {
    const lines = [
      `🚨 *${t.incident_number}* — 📍 CF ${t.cf} (${t.city})`,
      `📦 Caixa: *${t.queue_type}* · 🔗 Topologia: ${t.topologia || '-'}`,
      `⚡ Tipo de Outage: ${t.outage_type || '-'} · 🛰️ Node: ${t.node_name || '-'}`,
      `📅 Início: ${t.inicio_raw || '-'}${t.sla_deadline ? ` · ⏰ Limite SLA: ${t.sla_deadline}` : ''}`,
      `⏳ SLA (6h): ${t.sla_whatsapp}`,
    ];
    if (t.status_andamento && t.status_andamento !== 'Sem classificação') {
      lines.push(`📌 Status: ${t.status_andamento}`);
    }
    if (t.responsible_name) {
      lines.push(`👷 Acionado / Responsável: ${t.responsible_name}`);
    }
    if (t.endereco || t.referencia) {
      const endTxt = t.endereco || '-';
      const refTxt = t.referencia ? ` · 📍 Nº / Ref: ${t.referencia}` : '';
      lines.push(`🗺 Endereço: ${endTxt}${refTxt}`);
      const mapsUrl = buildGoogleMapsUrl(t.endereco);
      if (mapsUrl) {
        lines.push(`📍 Google Maps: ${mapsUrl}`);
      }
    }
    if (t.distancia) {
      lines.push(`📏 DIST (Distância): ${t.distancia}`);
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

  function formatClearedHistory(item: SgoClearedTicket): string {
    const lines = [
      `🏷 *${item.incident_number}* — 📍 CF ${item.cf} · ${item.queue_type} (SANADA)`,
      `🏙 Cidade: ${item.city || '-'}`,
      `📋 Topologia: ${item.topologia || '-'}`,
      `📅 Início: ${item.inicio_raw || '-'}`,
      `✅ Sanado em: ${item.cleared_at || '-'}`,
      `📌 Status: ${item.status_andamento || 'Sem classificação'}`,
    ];
    if (item.node_name) lines.push(`🔌 Node: ${item.node_name}`);
    if (item.responsible_name) lines.push(`👷 Responsável: ${item.responsible_name}`);
    if (item.distancia) lines.push(`📏 DIST: ${item.distancia}`);
    if (item.referencia) lines.push(`📍 REF: ${item.referencia}`);
    if (item.endereco) {
      lines.push(`🗺 Endereço: ${item.endereco}`);
      const mapsUrl = buildGoogleMapsUrl(item.endereco);
      if (mapsUrl) {
        lines.push(`📍 Google Maps: ${mapsUrl}`);
      }
    }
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
    setCopiedToast('Resumo SGO copiado para a área de transferência (Ctrl+V)!');
    setTimeout(() => setCopiedId((curr) => (curr === key ? null : curr)), 2000);
    setTimeout(
      () =>
        setCopiedToast((curr) =>
          curr === 'Resumo SGO copiado para a área de transferência (Ctrl+V)!' ? null : curr
        ),
      2600
    );
  }

  const myAreaSet = useMemo(() => new Set(myAreas), [myAreas]);
  const isMyAreasFiltered = myAreasActive && myAreas.length > 0;

  const visibleCfs = useMemo(() => {
    if (!isMyAreasFiltered) return cfs;
    return cfs.filter((c) => myAreaSet.has(c.cf));
  }, [cfs, isMyAreasFiltered, myAreaSet]);

  const visibleTotals = useMemo<Record<string, SgoTotals>>(() => {
    if (!isMyAreasFiltered) return totals;
    const base: Record<string, SgoTotals> = {
      ALL: { fo: 0, mdu: 0, gpon: 0, hfc: 0 },
      INTERIOR: { fo: 0, mdu: 0, gpon: 0, hfc: 0 },
      CAPITAL: { fo: 0, mdu: 0, gpon: 0, hfc: 0 },
    };
    for (const c of visibleCfs) {
      base.ALL.fo += c.fo;
      base.ALL.mdu += c.mdu;
      base.ALL.gpon += c.gpon;
      base.ALL.hfc += c.hfc;
      if (base[c.regional]) {
        base[c.regional].fo += c.fo;
        base[c.regional].mdu += c.mdu;
        base[c.regional].gpon += c.gpon;
        base[c.regional].hfc += c.hfc;
      }
    }
    return base;
  }, [isMyAreasFiltered, totals, visibleCfs]);

  const visibleNewFeed = useMemo(() => {
    if (!isMyAreasFiltered) return newFeed;
    return {
      fo: newFeed.fo.filter((item) => myAreaSet.has(item.cf)),
      mdu: newFeed.mdu.filter((item) => myAreaSet.has(item.cf)),
      gpon: newFeed.gpon.filter((item) => myAreaSet.has(item.cf)),
      hfc: newFeed.hfc.filter((item) => myAreaSet.has(item.cf)),
    };
  }, [isMyAreasFiltered, newFeed, myAreaSet]);

  const filteredTickets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const isAggregateScope =
      selectedCf === 'ALL' || Boolean(selectedCf && selectedCf.startsWith('REG:'));
    const list = tickets.filter((t) => {
      if (isAggregateScope && isMyAreasFiltered && !myAreaSet.has(t.cf)) return false;
      if (statusFilter && t.status_andamento !== statusFilter) return false;
      if (!q) return true;
      return (
        t.incident_number.toLowerCase().includes(q) ||
        t.city.toLowerCase().includes(q) ||
        t.cf.toLowerCase().includes(q) ||
        (t.topologia || '').toLowerCase().includes(q) ||
        (t.outage_type || '').toLowerCase().includes(q) ||
        (t.node_name || '').toLowerCase().includes(q) ||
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
      let cmp = 0;
      if (sortField === 'classification') {
        cmp = (a.status_andamento || '').localeCompare(b.status_andamento || '', 'pt-BR');
      } else if (sortField === 'city') {
        cmp = (a.city || '').localeCompare(b.city || '', 'pt-BR');
      } else {
        cmp = (a.inicio_iso || '').localeCompare(b.inicio_iso || '');
      }
      return sortAsc ? cmp : -cmp;
    });

    return list;
  }, [tickets, searchTerm, statusFilter, sortField, sortAsc, selectedCf, isMyAreasFiltered, myAreaSet]);

  function handleCopyAllArea() {
    if (!selectedCf || filteredTickets.length === 0) return;
    const cfInfo = cfs.find((c) => c.cf === selectedCf);
    const cfLabel = cfInfo
      ? `CF ${selectedCf} - ${cfInfo.label}`
      : selectedCf === 'ALL'
      ? isMyAreasFiltered
        ? 'MINHAS ÁREAS'
        : 'TOTAL SGO'
      : selectedCf.startsWith('REG:')
      ? `Regional ${selectedCf.slice(4)}`
      : `CF ${selectedCf}`;
    const stamp =
      serverTime ||
      new Date().toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    const header = `🚨 *SGO · COP REDE — ${selectedQueue} em tela (${cfLabel})*\n📊 ${filteredTickets.length} incidente(s) · 📅 ${stamp}`;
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
    window.open(`/api/sgo/export?${params.toString()}`, '_blank', 'noopener,noreferrer');
  }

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
    return visibleCfs.map((item) => ({
      cf: item.cf,
      label: item.label,
      count:
        chartMode === 'FO'
          ? item.fo
          : chartMode === 'MDU'
          ? item.mdu
          : chartMode === 'GPON'
          ? item.gpon
          : item.hfc,
    }));
  }, [visibleCfs, chartMode]);

  const maxChartValue = useMemo(() => {
    return Math.max(1, ...activeChartSeries.map((item) => item.count));
  }, [activeChartSeries]);

  const statusSummaryCfs = useMemo(() => {
    if (statusSummaryScope === 'visible') return visibleCfs;
    if (statusSummaryScope === 'all') return cfs;
    return cfs.filter((c) => c.regional === statusSummaryScope);
  }, [cfs, visibleCfs, statusSummaryScope]);

  const allAreasStatusSummaryText = useMemo(() => {
    return statusSummaryCfs
      .map((c) => {
        const entries = Object.entries(c.status_counts || {}).filter(([, n]) => n > 0);
        if (entries.length === 0) return '';
        entries.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'));
        return `CF ${c.cf} - ${entries.map(([st, n]) => `${n} ${st}`).join(' ; ')}`;
      })
      .filter(Boolean)
      .join('\n');
  }, [statusSummaryCfs]);

  const timelineStats = useMemo(() => {
    const areaFiltered = timeline.filter((item) => {
      if (item.queue_type !== timelineQueueFilter) return false;
      if (isMyAreasFiltered && !myAreaSet.has(item.cf)) return false;
      if (timelineAreaFilter === 'ALL') return true;
      if (timelineAreaFilter.startsWith('REG:')) {
        return item.regional === timelineAreaFilter.slice(4);
      }
      return item.cf === timelineAreaFilter;
    });

    const buckets = [
      { id: '0-2h', label: '0–2h', zone: 'within_24h' as const, min: 0, max: 120, items: [] as SgoTimelineItem[] },
      { id: '2-4h', label: '2–4h', zone: 'within_24h' as const, min: 120, max: 240, items: [] as SgoTimelineItem[] },
      { id: '4-6h', label: '4–6h (SLA)', zone: 'within_24h' as const, min: 240, max: 360, items: [] as SgoTimelineItem[] },
      { id: '6-12h', label: '6–12h', zone: 'within_24h' as const, min: 360, max: 720, items: [] as SgoTimelineItem[] },
      { id: '12-24h', label: '12–24h', zone: 'within_24h' as const, min: 720, max: 1440, items: [] as SgoTimelineItem[] },
      { id: '24-48h', label: '24–48h', zone: 'over_24h' as const, min: 1440, max: 2880, items: [] as SgoTimelineItem[] },
      { id: '48-72h', label: '48–72h', zone: 'over_24h' as const, min: 2880, max: 4320, items: [] as SgoTimelineItem[] },
      { id: '72h+', label: '+72h', zone: 'over_24h' as const, min: 4320, max: Infinity, items: [] as SgoTimelineItem[] },
    ];

    let within24 = 0;
    let over24 = 0;

    for (const item of areaFiltered) {
      const m = item.elapsed_minutes;
      if (m === null || m === undefined) continue;
      if (m <= 1440) within24 += 1;
      else over24 += 1;

      const target = buckets.find((b) =>
        b.max === Infinity ? m > b.min : m >= b.min && m <= b.max && (b.min === 0 || m > b.min)
      );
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
  }, [timeline, timelineQueueFilter, timelineAreaFilter, timelineWindowFilter, isMyAreasFiltered, myAreaSet]);

  const regionGroups: Array<{ key: 'INTERIOR' | 'CAPITAL'; title: string }> = [
    { key: 'INTERIOR', title: 'INTERIOR' },
    { key: 'CAPITAL', title: 'CAPITAL / RJ' },
  ];

  const selectedCfMeta = cfs.find((c) => c.cf === selectedCf);
  const selectedScopeHeader = useMemo(() => {
    if (!selectedCf) {
      return { title: '', subtitle: '', fo: 0, mdu: 0, gpon: 0, hfc: 0 };
    }
    if (selectedCf === 'ALL') {
      const tot = visibleTotals.ALL || { fo: 0, mdu: 0, gpon: 0, hfc: 0 };
      return {
        title: isMyAreasFiltered ? 'MINHAS ÁREAS — SGO' : 'TOTAL SGO — Detalhamento por Área',
        subtitle: isMyAreasFiltered
          ? `Áreas selecionadas: ${myAreas.join(', ')}`
          : 'Todas as áreas RJ & Interior (FO · MDU · GPON · HFC)',
        fo: tot.fo,
        mdu: tot.mdu,
        gpon: tot.gpon,
        hfc: tot.hfc,
      };
    }
    if (selectedCf.startsWith('REG:')) {
      const regKey = selectedCf.slice(4);
      const tot = visibleTotals[regKey] || { fo: 0, mdu: 0, gpon: 0, hfc: 0 };
      return {
        title: `Regional ${regKey} — SGO`,
        subtitle: `Incidentes ativos das áreas ${regKey}`,
        fo: tot.fo,
        mdu: tot.mdu,
        gpon: tot.gpon,
        hfc: tot.hfc,
      };
    }
    return {
      title: `CF ${selectedCf}`,
      subtitle: selectedCfMeta?.label || selectedCf,
      fo: selectedCfMeta?.fo ?? 0,
      mdu: selectedCfMeta?.mdu ?? 0,
      gpon: selectedCfMeta?.gpon ?? 0,
      hfc: selectedCfMeta?.hfc ?? 0,
    };
  }, [selectedCf, selectedCfMeta, visibleTotals, isMyAreasFiltered, myAreas]);

  const totalNewFeedCount =
    visibleNewFeed.fo.length +
    visibleNewFeed.mdu.length +
    visibleNewFeed.gpon.length +
    visibleNewFeed.hfc.length;

  return (
    <div className="space-y-6 pb-10">
      {copiedToast && (
        <div className="fixed bottom-5 right-5 z-[100] flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#090C13] border border-emerald-500/40 text-emerald-300 text-xs font-bold shadow-2xl animate-in">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{copiedToast}</span>
        </div>
      )}

      {/* Header Bar com "Atualizado em 00:00" na parte superior */}
      <div
        className={`flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-[#090C13]/90 border border-white/10 rounded-2xl backdrop-blur-xl transition-all ${
          headerCollapsed ? 'px-4 py-3' : 'p-5'
        }`}
      >
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
              SGO · COP REDE
            </h1>
            {!headerCollapsed && (
              <>
                <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-slate-300">
                  FO · MDU · GPON · HFC · SLA 6h
                </span>
                <span
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-extrabold font-mono shadow-sm"
                  title={
                    syncMeta.last_sync_at
                      ? `Última carga: ${syncMeta.last_sync_at} por ${syncMeta.updated_by || 'Operador'}`
                      : 'Aguardando primeira carga manual da planilha SGO'
                  }
                >
                  <Clock className="w-3.5 h-3.5 text-emerald-400" />
                  Atualizado em {syncMeta.updated_hm || '00:00'}
                </span>
              </>
            )}
          </div>
          {!headerCollapsed && (
            <p className="text-xs text-slate-400 mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                Monitoramento de Outages SGO por Cidade/CF · Cálculo automático de SLA de 6 horas
              </span>
              {syncMeta.last_sync_at && (
                <>
                  <span className="text-slate-500">•</span>
                  <span>
                    Base enviada em <strong className="text-slate-200">{syncMeta.last_sync_at}</strong>
                    {syncMeta.updated_by ? ` (${syncMeta.updated_by})` : ''}
                  </span>
                </>
              )}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!headerCollapsed && (
            <>
              <button
            onClick={openMyAreasSelector}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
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
                  isMyAreasFiltered ? 'bg-blue-500/30 text-blue-100' : 'bg-white/10 text-slate-300'
                }`}
              >
                {myAreas.length}
              </span>
            )}
          </button>

          <button
            onClick={openManualUploadModal}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#e20613] hover:bg-[#c80510] text-white transition shadow-lg shadow-[#e20613]/25 cursor-pointer"
            title="Carregar planilha manual da base SGO (.xlsx, .xlsm, .xls, .csv, .html)"
          >
            <Upload className="w-3.5 h-3.5" />
            Carregar Base SGO
          </button>

          <button
            type="button"
            onClick={() => {
              setAutError(null);
              setAutSuccess(null);
              setShowAutModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition cursor-pointer"
            title="Carga automática (AUT) a partir de outage.claro.com.br/inc/list (Aberto até Segurança Pública)"
          >
            <Sparkles className="w-3.5 h-3.5" />
            AUT
          </button>

          <button
            type="button"
            onClick={handleSgoManualSync}
            disabled={syncingExt}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-200 transition disabled:opacity-50 cursor-pointer"
            title="Acionar extensão Coletor SGO para ler a aba Listar de outage.claro.com.br e atualizar agora"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingExt ? 'animate-spin' : ''}`} />
            {syncingExt ? 'Coletando SGO...' : 'Atualizar Agora'}
          </button>

          <a
            href="/api/sgo/sgo-extension.zip"
            download="sgo-collector-extension.zip"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 transition"
            title="Baixar extensão Chrome/Edge do Coletor SGO para instalar em qualquer computador"
          >
            <Download className="w-3.5 h-3.5" />
            Extensão Coletor (.zip)
          </a>

          {canManageBase && (
            <>
              <button
                onClick={() => {
                  setShowCleared(true);
                  fetchCleared();
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 transition cursor-pointer"
              >
                <Archive className="w-3.5 h-3.5" />
                Sanadas ({clearedTotal})
              </button>

              <div className="relative" ref={exportMenuRef}>
                <button
                  onClick={() => setShowExportMenu((v) => !v)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 transition cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Exportar CSV
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>

                {showExportMenu && (
                  <div className="absolute right-0 mt-2 w-60 rounded-xl bg-[#10141d] border border-white/15 shadow-2xl p-1.5 z-50">
                    <button
                      onClick={() => handleExportCsv('active')}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs text-slate-200 hover:bg-white/10 transition cursor-pointer"
                    >
                      Base SGO Ativa Completa
                    </button>
                    {selectedCf && (
                      <button
                        onClick={() => handleExportCsv('filtered')}
                        className="w-full text-left px-3 py-2 rounded-lg text-xs text-emerald-300 hover:bg-white/10 transition cursor-pointer"
                      >
                        Exportar Parcial ({selectedCf} · {selectedQueue})
                      </button>
                    )}
                    <button
                      onClick={() => handleExportCsv('cleared')}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs text-amber-300 hover:bg-white/10 transition cursor-pointer"
                    >
                      Base Apartada (Falhas Sanadas)
                    </button>
                    <button
                      onClick={() => handleExportCsv('all')}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs text-slate-300 hover:bg-white/10 transition border-t border-white/10 mt-1 pt-2 cursor-pointer"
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
          <GrafanaSgoSlideButton />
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

      {syncExtFeedback && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs flex items-center justify-between gap-3 border ${
            syncExtFeedback.ok
              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200'
              : 'bg-amber-500/15 border-amber-500/35 text-amber-200'
          }`}
        >
          <span>{syncExtFeedback.msg}</span>
          <button
            type="button"
            onClick={() => setSyncExtFeedback(null)}
            className="p-1 rounded-lg hover:bg-white/10 transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Buscador estilo Google: Node -> Endereço/Número | Número -> Ticket nas Sanadas */}
      <div className="max-w-3xl mx-auto w-full space-y-2.5">
        <div className="relative flex items-center">
          <Search className="w-4 h-4 text-slate-400 absolute left-4 pointer-events-none" />
          <input
            type="text"
            value={globalQuery}
            onChange={(e) => setGlobalQuery(e.target.value)}
            placeholder="Pesquisar Node, incidente, cidade ou endereço (Abertas, Sanadas e Endereços)..."
            className="w-full h-11 pl-11 pr-10 rounded-full bg-[#090C13]/95 border border-white/15 focus:border-sky-500/60 focus:outline-none text-sm text-white placeholder:text-slate-400 shadow-lg transition"
          />
          {globalQuery && (
            <button
              type="button"
              onClick={() => {
                setGlobalQuery('');
                setGlobalResult(null);
                setGlobalActiveTickets([]);
              }}
              className="absolute right-3 p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              title="Limpar pesquisa"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {globalQuery.trim() && (
          <div className="rounded-2xl bg-[#090C13]/95 border border-white/15 shadow-2xl p-4 space-y-4">
            {globalSearching ? (
              <div className="text-xs text-slate-400 py-2 text-center">Pesquisando nas Abertas, Sanadas e Endereços...</div>
            ) : (
              <>
                {globalActiveTickets.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                      Tickets encontrados nas Abertas ({globalActiveTickets.length})
                    </div>
                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                      {globalActiveTickets.map((item) => (
                        <button
                          key={`sgo-open-${item.id}`}
                          type="button"
                          onClick={() => {
                            setSearchTerm('');
                            setStatusFilter('');
                            setGlobalQuery('');
                            setGlobalResult(null);
                            setGlobalActiveTickets([]);
                            setPendingFocusTicketId(item.id);
                            handleSelectQueue(item.cf, item.queue_type);
                          }}
                          className="w-full text-left rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-emerald-500/30 p-3 space-y-1.5 transition cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold uppercase">
                                ABERTA
                              </span>
                              <span className="text-xs font-mono font-extrabold text-white">
                                {item.incident_number}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 text-[10px] font-bold">
                                {item.cf} · {item.queue_type}
                              </span>
                              <span className="text-[11px] text-slate-300 font-semibold">
                                {item.city || '-'} {item.node_name ? `· ${item.node_name}` : ''}
                              </span>
                            </div>
                            <span className="text-[10px] font-mono text-emerald-300">
                              {item.sla_label || item.inicio_raw || '-'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-300 flex flex-wrap gap-x-4 gap-y-1">
                            <span>Início: <strong>{item.inicio_raw || '-'}</strong></span>
                            <span>Status: <strong>{item.status_andamento || 'Sem classificação'}</strong></span>
                            {item.responsible_name && <span>Responsável: <strong>{item.responsible_name}</strong></span>}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {globalResult?.mode === 'node' ? (
              globalResult.addresses.length === 0 ? (
                <div className="text-xs text-slate-400 py-2 text-center">
                  Nenhum endereço encontrado para o node <strong className="text-white">{globalResult.query}</strong>.
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                    Endereços encontrados ({globalResult.addresses.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1">
                    {globalResult.addresses.map((addr) => (
                      <div
                        key={addr.node}
                        className="rounded-xl bg-white/[0.03] border border-white/10 p-3 flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="text-xs font-mono font-extrabold text-sky-300">{addr.node}</div>
                          {(addr.col_aa || addr.col_ab || addr.col_d) ? (
                            <div className="space-y-0.5 text-[11px]">
                              <div className="text-white font-medium break-words">
                                <span className="text-slate-400">AA:</span> {addr.col_aa || '-'}{' '}
                                <span className="text-slate-400 ml-1.5">AB:</span> {addr.col_ab || '-'}
                              </div>
                              <div className="text-emerald-300 font-semibold break-words">
                                <span className="text-slate-400 font-normal">D:</span> {addr.col_d || '-'}
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="text-xs text-white font-medium break-words">
                                {addr.endereco || 'Endereço não informado'}
                              </div>
                              <div className="text-[11px] text-emerald-300 font-semibold">
                                Nº / Ref: {addr.numero_ref || '-'}
                              </div>
                            </>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {addr.maps_url && (
                            <a
                              href={addr.maps_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-sky-300 text-[11px] font-bold transition"
                              title="Abrir no Google Maps"
                            >
                              <MapPin className="w-3.5 h-3.5" />
                              Maps
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const addrLabel =
                                addr.endereco ||
                                [addr.col_aa, addr.col_ab, addr.col_d].filter(Boolean).join(', ');
                              const mapsUrl = buildGoogleMapsUrl(addrLabel, addr.maps_url);
                              const msg = mapsUrl
                                ? `${addr.node} — ${addrLabel}\n📍 Google Maps: ${mapsUrl}`
                                : `${addr.node} — ${addrLabel}`;
                              copyText(`addr-${addr.node}`, msg);
                            }}
                            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white shrink-0 cursor-pointer"
                            title="Copiar endereço"
                          >
                            {copiedId === `addr-${addr.node}` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )
            ) : globalResult?.mode === 'cleared' ? (
              globalResult.cleared.length === 0 ? (
                <div className="text-xs text-slate-400 py-2 text-center">
                  Nenhum ticket encontrado nas sanadas para <strong className="text-white">{globalResult.query}</strong>.
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    Tickets encontrados nas Sanadas ({globalResult.cleared.length})
                  </div>
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                    {globalResult.cleared.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl bg-white/[0.03] border border-amber-500/25 p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-mono font-extrabold text-white">
                              {item.incident_number}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 text-[10px] font-bold">
                              {item.cf}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-white/10 text-slate-200 text-[10px] font-bold">
                              {item.queue_type}
                            </span>
                            <span className="text-[11px] text-slate-300 font-semibold">{item.city}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-mono text-amber-300">
                              Sanado em: {item.cleared_at || '-'}
                            </span>
                            <button
                              type="button"
                              onClick={() => copyText(`sgo-cleared-hist-${item.id}`, formatClearedHistory(item))}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-300 text-[10px] font-bold transition cursor-pointer"
                              title="Copiar histórico completo do ticket sanado"
                            >
                              {copiedId === `sgo-cleared-hist-${item.id}` ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              {copiedId === `sgo-cleared-hist-${item.id}` ? 'Copiado!' : 'Copiar Histórico'}
                            </button>
                          </div>
                        </div>
                        <div className="text-[11px] text-slate-300 flex flex-wrap gap-x-4 gap-y-1">
                          <span>Início: <strong>{item.inicio_raw || '-'}</strong></span>
                          <span>Topologia: <strong>{item.topologia || '-'}</strong></span>
                          {item.outage_type && <span>Outage: <strong>{item.outage_type}</strong></span>}
                          {item.node_name && <span>Node: <strong className="text-sky-300">{item.node_name}</strong></span>}
                          {item.responsible_name && <span>Responsável: <strong>{item.responsible_name}</strong></span>}
                        </div>
                        {(item.endereco || item.referencia) && (
                          <div className="text-[11px] text-emerald-300">
                            🗺 {item.endereco || '-'} {item.referencia ? `· Nº / Ref: ${item.referencia}` : ''}
                          </div>
                        )}
                        <TicketPhotosSection
                          source="sgo"
                          isCleared
                          ticketId={item.id}
                          photos={item.photos || []}
                          onPhotosChange={(nextPhotos) =>
                            setGlobalResult((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    cleared: prev.cleared.map((c) =>
                                      c.id === item.id ? { ...c, photos: nextPhotos } : c
                                    ),
                                  }
                                : prev
                            )
                          }
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )
            ) : null}
              </>
            )}
          </div>
        )}
      </div>

      {/* Top KPI Cards com as 4 Caixas: FO, MDU, GPON e HFC */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {(isMyAreasFiltered
          ? [
              { key: 'ALL', title: 'MINHAS ÁREAS', isCustom: true },
              ...regionGroups
                .filter((g) => visibleCfs.some((c) => c.regional === g.key))
                .map((g) => ({ key: g.key, title: g.title, isCustom: false })),
            ]
          : [
              { key: 'ALL', title: 'TOTAL SGO (GERAL)', isCustom: false },
              { key: 'INTERIOR', title: 'INTERIOR (SUF · SEF · NOF · LGS · BXD · MTP)', isCustom: false },
              { key: 'CAPITAL', title: 'CAPITAL / RJ (RIO DE JANEIRO · ITAGUAÍ)', isCustom: false },
            ]
        ).map((card) => {
          const t = visibleTotals[card.key] || { fo: 0, mdu: 0, gpon: 0, hfc: 0 };
          const scopeKey = card.key === 'ALL' ? 'ALL' : `REG:${card.key}`;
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
                    className="inline-flex items-center gap-1 text-[11px] font-bold tracking-wider uppercase text-blue-300 hover:text-blue-200 transition cursor-pointer"
                    title="Alterar áreas selecionadas"
                  >
                    {card.title}
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <span className="text-[11px] font-bold tracking-wider uppercase text-slate-400 truncate">
                    {card.title}
                  </span>
                )}
                {card.isCustom && (
                  <button
                    onClick={toggleMyAreasOff}
                    className="text-[10px] font-semibold text-slate-400 hover:text-white underline underline-offset-2 transition cursor-pointer"
                  >
                    Ver Todas
                  </button>
                )}
              </div>

              <div className="grid grid-cols-5 gap-1.5 mt-3">
                <button
                  type="button"
                  onClick={() => handleSelectQueue(scopeKey, 'FO')}
                  title={`Ver incidentes FO (${card.title})`}
                  className="text-left bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 hover:border-emerald-400/45 rounded-xl px-2 py-2 transition cursor-pointer"
                >
                  <div className="text-[10px] font-bold text-emerald-300 truncate">FO</div>
                  <div className="text-xl font-extrabold text-white tabular-nums">{t.fo}</div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectQueue(scopeKey, 'MDU')}
                  title={`Ver incidentes FO MDU (${card.title})`}
                  className="text-left bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/25 hover:border-sky-400/45 rounded-xl px-2 py-2 transition cursor-pointer"
                >
                  <div className="text-[10px] font-bold text-sky-300 truncate">FO MDU</div>
                  <div className="text-xl font-extrabold text-sky-200 tabular-nums">{t.mdu}</div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectQueue(scopeKey, 'GPON')}
                  title={`Ver incidentes FO GPON (${card.title})`}
                  className="text-left bg-violet-500/10 hover:bg-violet-500/20 border border-violet-500/25 hover:border-violet-400/45 rounded-xl px-2 py-2 transition cursor-pointer"
                >
                  <div className="text-[10px] font-bold text-violet-300 truncate">FO GPON</div>
                  <div className="text-xl font-extrabold text-violet-200 tabular-nums">{t.gpon}</div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectQueue(scopeKey, 'HFC')}
                  title={`Ver incidentes HFC (${card.title})`}
                  className="text-left bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 hover:border-amber-400/45 rounded-xl px-2 py-2 transition cursor-pointer"
                >
                  <div className="text-[10px] font-bold text-amber-300 truncate">HFC</div>
                  <div className="text-xl font-extrabold text-amber-200 tabular-nums">{t.hfc}</div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectQueue(scopeKey, 'HFC_MDU')}
                  title={`Ver incidentes HFC MDU (${card.title})`}
                  className="text-left bg-orange-500/10 hover:bg-orange-500/20 border border-orange-500/25 hover:border-orange-400/45 rounded-xl px-2 py-2 transition cursor-pointer"
                >
                  <div className="text-[10px] font-bold text-orange-300 truncate">HFC MDU</div>
                  <div className="text-xl font-extrabold text-orange-200 tabular-nums">{(t as any).hfc_mdu ?? 0}</div>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Main Board: CFs Grid (Interior + Capital/RJ) + Right New Incidents Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-9 space-y-3">
          {loading ? (
            <div className="bg-[#090C13]/90 border border-white/10 rounded-2xl p-10 text-center text-sm text-slate-400">
              Carregando painel SGO...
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
                  <div className="lg:w-28 shrink-0 border-l-2 border-[#e20613] pl-3 flex flex-row lg:flex-col justify-between lg:justify-center">
                    <span className="text-xs font-bold tracking-wider text-white uppercase">
                      {group.title}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {groupCfs.length} {groupCfs.length === 1 ? 'CF' : 'CFs'}
                    </span>
                  </div>

                  <div
                    className={`grid grid-cols-1 sm:grid-cols-2 ${
                      group.key === 'INTERIOR' ? 'xl:grid-cols-3' : 'xl:grid-cols-2'
                    } gap-3 flex-1`}
                  >
                    {groupCfs.map((cfItem) => {
                      const hasNew =
                        cfItem.new_fo > 0 ||
                        cfItem.new_mdu > 0 ||
                        cfItem.new_gpon > 0 ||
                        cfItem.new_hfc > 0;
                      const isCfActive = selectedCf === cfItem.cf;
                      return (
                        <div
                          key={cfItem.cf}
                          className={`relative rounded-xl p-3 border transition ${
                            isCfActive
                              ? 'bg-[#121826] border-[#e20613]/70 shadow-lg shadow-[#e20613]/10'
                              : 'bg-[#0d111a] border-white/10 hover:border-white/20'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-2.5">
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white leading-tight flex items-center gap-1.5">
                                <span>{cfItem.cf}</span>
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
                            <span className="text-[10px] font-mono font-bold text-slate-400 shrink-0">
                              Total: {cfItem.fo + cfItem.mdu + cfItem.gpon + cfItem.hfc + ((cfItem as any).hfc_mdu ?? 0)}
                            </span>
                          </div>

                          {/* 5 Caixas: FO | FO MDU | FO GPON | HFC | HFC MDU */}
                          <div className="grid grid-cols-5 gap-1">
                            {SGO_QUEUES.map((qName) => {
                              const countVal =
                                qName === 'FO'
                                  ? cfItem.fo
                                  : qName === 'MDU'
                                  ? cfItem.mdu
                                  : qName === 'GPON'
                                  ? cfItem.gpon
                                  : qName === 'HFC'
                                  ? cfItem.hfc
                                  : ((cfItem as any).hfc_mdu ?? 0);
                              const qLabel =
                                qName === 'MDU'
                                  ? 'FO MDU'
                                  : qName === 'GPON'
                                  ? 'FO GPON'
                                  : qName === 'HFC_MDU'
                                  ? 'HFC MDU'
                                  : qName;
                              return (
                                <button
                                  key={qName}
                                  type="button"
                                  onClick={() => handleSelectQueue(cfItem.cf, qName)}
                                  className={`rounded-lg py-1.5 px-0.5 border text-center transition hover:brightness-125 cursor-pointer ${getQueueBoxTone(
                                    countVal,
                                    qName
                                  )} ${
                                    isCfActive && selectedQueue === qName
                                      ? 'ring-1 ring-white/80'
                                      : ''
                                  }`}
                                  title={`Abrir ${qLabel} de ${cfItem.cf}`}
                                >
                                  <div className="text-[8px] font-extrabold uppercase opacity-85 truncate">
                                    {qLabel}
                                  </div>
                                  <div className="text-sm font-bold tabular-nums">{countVal}</div>
                                </button>
                              );
                            })}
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

        {/* Right Panel: Novas Falhas SGO */}
        <div className="xl:col-span-3 bg-[#090C13]/95 border border-white/10 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#e20613]" />
              Novos Incidentes SGO
            </span>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white/10 text-slate-200">
              {totalNewFeedCount}
            </span>
          </div>

          <div className="divide-y divide-white/10">
            {(
              [
                { key: 'fo' as const, label: 'FO', queue: 'FO' as SgoQueueType },
                { key: 'mdu' as const, label: 'FO MDU', queue: 'MDU' as SgoQueueType },
                { key: 'gpon' as const, label: 'FO GPON', queue: 'GPON' as SgoQueueType },
                { key: 'hfc' as const, label: 'HFC', queue: 'HFC' as SgoQueueType },
                { key: 'hfc_mdu' as const, label: 'HFC MDU', queue: 'HFC_MDU' as SgoQueueType },
              ]
            ).map((sec) => {
              const items: SgoNewFeedItem[] = (visibleNewFeed as Record<string, SgoNewFeedItem[]>)[sec.key] || [];
              return (
                <div key={sec.key} className="p-3">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-300 mb-1.5">
                    <span>{sec.label}</span>
                    <span className="px-1.5 py-0.5 rounded bg-white/5 text-slate-400">
                      {items.length}
                    </span>
                  </div>
                  {items.length === 0 ? (
                    <p className="text-[11px] italic text-slate-500 py-1.5 text-center">
                      Nenhum novo incidente {sec.label}.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                      {items.map((item) => (
                        <div
                          key={item.id}
                          onClick={() => handleSelectQueue(item.cf, sec.queue)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              handleSelectQueue(item.cf, sec.queue);
                            }
                          }}
                          className="w-full text-left p-2 rounded-xl bg-white/[0.03] hover:bg-white/10 border border-white/10 transition cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                copyQuickText(`feed-sgo-${item.id}`, item.incident_number);
                              }}
                              data-allow-copy="true"
                              title={`Copiar incidente ${item.incident_number}`}
                              className="inline-flex items-center gap-1 text-xs font-bold text-white hover:text-sky-300 transition select-text cursor-pointer"
                            >
                              <span>{item.incident_number}</span>
                              {copiedId === `feed-sgo-${item.id}` ? (
                                <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                              ) : (
                                <Copy className="w-3 h-3 text-slate-400 shrink-0" />
                              )}
                            </button>
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 shrink-0">
                              {item.cf}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 truncate mt-0.5">
                            {item.city} {item.topologia ? `· ${item.topologia}` : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Pop-up da Caixa (FO / MDU / GPON / HFC) com Notas Visíveis e Estrutura Oficial */}
      {selectedCf && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
          onClick={() => setSelectedCf(null)}
        >
          <div
            className="relative w-full max-w-6xl max-h-[92vh] rounded-3xl bg-[#090C13] border border-white/15 shadow-2xl flex flex-col overflow-hidden animate-in"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Header */}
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
                <button
                  type="button"
                  onClick={handleCopyAllArea}
                  disabled={filteredTickets.length === 0}
                  title="Copiar todos os incidentes desta caixa"
                  className="w-9 h-9 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 flex items-center justify-center transition disabled:opacity-40 cursor-pointer"
                >
                  {copiedId === 'batch' ? (
                    <Check className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <ClipboardList className="w-4 h-4" />
                  )}
                </button>

                {/* Associar Responsável em lote */}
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
                            ? `Associar ${selectedTicketIds.length} incidente(s)`
                            : `Associar todos (${filteredTickets.length})`}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowAssociarModal(false)}
                          className="p-1 rounded-lg hover:bg-white/10 text-slate-400 cursor-pointer"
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
                          className="w-full text-left px-3 py-2 text-xs text-red-300 hover:bg-white/10 transition cursor-pointer"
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
                              className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-white/10 flex items-center justify-between gap-2 transition cursor-pointer"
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

                <button
                  type="button"
                  onClick={() => handleExportCsv('filtered')}
                  className="h-9 px-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/15 text-white text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer"
                >
                  <span>CSV</span>
                  <Download className="w-3.5 h-3.5" />
                </button>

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

            {/* Resumo do status dentro da área (SGO) */}
            {filteredTickets.length > 0 && (() => {
              const counts: Record<string, number> = {};
              for (const tk of filteredTickets) {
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
                    onClick={() => copyText('sgo-area-status-summary', copyAreaLine)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 transition cursor-pointer shrink-0"
                  >
                    {copiedId === 'sgo-area-status-summary' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedId === 'sgo-area-status-summary' ? 'Copiado!' : 'Copiar Resumo'}
                  </button>
                </div>
              );
            })()}

            {/* Abas das 4 Caixas: FO | MDU | GPON | HFC */}
            <div className="px-5 border-b border-white/10 flex items-center gap-6 overflow-x-auto">
              {(
                [
                  { id: 'FO' as SgoQueueType, label: 'FO', count: selectedScopeHeader.fo },
                  { id: 'MDU' as SgoQueueType, label: 'FO MDU', count: selectedScopeHeader.mdu },
                  { id: 'GPON' as SgoQueueType, label: 'FO GPON', count: selectedScopeHeader.gpon },
                  { id: 'HFC' as SgoQueueType, label: 'HFC', count: selectedScopeHeader.hfc },
                  { id: 'HFC_MDU' as SgoQueueType, label: 'HFC MDU', count: (selectedScopeHeader as any).hfc_mdu ?? 0 },
                ]
              ).map((tab) => {
                const active = selectedQueue === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSelectQueue(selectedCf, tab.id)}
                    className={`py-2.5 text-xs font-bold border-b-2 transition whitespace-nowrap cursor-pointer ${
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

            {/* Busca & Ordenação */}
            <div className="px-5 py-3 border-b border-white/10 space-y-2.5">
              <div className="flex items-center gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Filtrar por incidente (INM...), cidade, topologia, responsável ou nota..."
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
                        { id: 'inicio', label: 'Início' },
                        { id: 'classification', label: 'Status' },
                        { id: 'city', label: 'Cidade' },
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

            {/* Grid de Incidentes SGO */}
            <div className="flex-1 overflow-y-auto p-5">
              {loadingTickets ? (
                <div className="py-16 text-center text-sm text-slate-400">
                  Carregando incidentes SGO...
                </div>
              ) : filteredTickets.length === 0 ? (
                <div className="py-16 text-center text-sm text-slate-400">
                  Nenhum incidente encontrado nesta caixa.
                </div>
              ) : (
                <div
                  className={`grid grid-cols-1 ${
                    compactGrid ? 'md:grid-cols-2' : 'md:grid-cols-2 xl:grid-cols-3'
                  } gap-3.5`}
                >
                  {filteredTickets.slice(0, visibleLimit).map((t) => {
                    const isSelected = selectedTicketIds.includes(t.id);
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
                        id={`sgo-card-${t.id}`}
                        onClick={() => setDetailTicketId(t.id)}
                        style={
                          t.status_andamento && t.status_andamento !== 'Sem classificação'
                            ? { borderLeftWidth: '4px', borderLeftColor: stStyle.bgHex }
                            : undefined
                        }
                        className={`group rounded-2xl p-4 bg-[#0d111a] border transition-all flex flex-col justify-between gap-3 cursor-pointer ${
                          isSelected
                            ? 'border-indigo-500 ring-1 ring-indigo-500/40'
                            : 'border-white/15 hover:border-white/30 shadow-sm'
                        }`}
                      >
                        <div className="space-y-2.5">
                          {/* Linha 1: Seletor + CF + Caixa + Incidente (Coluna A) + SLA 6h */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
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
                                title="Selecionar incidente para associação"
                              >
                                {isSelected && <Check className="w-3 h-3" />}
                              </button>

                              <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-indigo-500/15 text-indigo-300 border border-indigo-500/25 shrink-0">
                                {t.cf}
                              </span>

                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase border shrink-0 ${
                                  QUEUE_BADGE_CLS[t.queue_type]
                                }`}
                              >
                                {t.queue_type}
                              </span>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  copyQuickText(`inc-${t.id}`, t.incident_number);
                                }}
                                data-allow-copy="true"
                                title={`Clique para copiar o incidente: ${t.incident_number}`}
                                className="inline-flex items-center gap-1 text-[14px] font-extrabold font-mono text-white hover:text-sky-300 tracking-tight truncate select-text transition cursor-pointer"
                              >
                                <span className="truncate">{t.incident_number}</span>
                                {copiedId === `inc-${t.id}` ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                )}
                              </button>
                            </div>

                            {/* SLA Badge (6 horas do Início) */}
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

                          {/* Linha 2: CIDADE (Coluna B) + Início (Coluna D) + SLA (+6h) */}
                          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-300 flex-wrap">
                            <span className="inline-flex items-center gap-1 font-bold text-white uppercase">
                              <MapPin className="w-3.5 h-3.5 text-red-400 shrink-0" />
                              {t.city}
                            </span>
                            <div className="flex items-center gap-2.5 flex-wrap">
                              <span className="inline-flex items-center gap-1 font-mono text-slate-400" title="Início (Coluna D)">
                                <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                Início: {t.inicio_raw || '-'}
                              </span>
                              {t.sla_deadline && (
                                <span
                                  className={`inline-flex items-center gap-1 font-mono font-bold ${
                                    t.sla_status === 'overdue' ? 'text-red-400' : 'text-amber-300'
                                  }`}
                                  title="SLA calculado (+6h a partir do Início)"
                                >
                                  <Clock className="w-3 h-3 shrink-0" />
                                  SLA: {t.sla_deadline}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Linha 3: Topologia (Col. N), Tipo de Outage (Col. I) e Nome do Node (Col. P) em linhas separadas */}
                          <div className="grid grid-cols-1 gap-1.5">
                            <div className="flex items-center gap-1.5 min-w-0 bg-white/[0.03] border border-white/10 rounded-xl px-2.5 py-1.5">
                              <Network className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
                                Topologia:
                              </span>
                              <span
                                className="text-xs font-mono font-bold text-white truncate select-text"
                                data-allow-copy="true"
                                title={t.topologia || '-'}
                              >
                                {t.topologia || '-'}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 min-w-0 bg-white/[0.03] border border-white/10 rounded-xl px-2.5 py-1.5">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
                                Outage:
                              </span>
                              <span
                                className="text-xs font-semibold text-amber-200 truncate select-text"
                                data-allow-copy="true"
                                title={t.outage_type || '-'}
                              >
                                {t.outage_type || '-'}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 min-w-0 bg-white/[0.03] border border-white/10 rounded-xl px-2.5 py-1.5">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
                                Node:
                              </span>
                              <span
                                className="text-xs font-mono font-bold text-sky-300 truncate select-text"
                                data-allow-copy="true"
                                title={t.topologia || t.node_name || '-'}
                              >
                                {t.topologia || t.node_name || '-'}
                              </span>
                            </div>
                          </div>

                          {/* Detalhamento & Notas Visíveis Diretamente (sem precisar clicar 2x) */}
                          {hasExtraInfo && (
                            <div className="space-y-2 pt-1.5 border-t border-white/[0.07]">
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
                                    <span
                                      className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30 truncate max-w-[200px]"
                                      title={t.referencia}
                                    >
                                      REF: {t.referencia}
                                    </span>
                                  )}
                                </div>
                              )}

                              {(t.endereco || t.referencia) && (
                                <div
                                  className="text-[11px] text-emerald-300/95 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-2.5 py-1.5 flex items-start gap-1.5 select-text"
                                  data-allow-copy="true"
                                >
                                  <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                                  <span className="break-words leading-snug">
                                    {t.endereco || 'Endereço não localizado'}
                                    {t.referencia ? ` · Nº / Ref: ${t.referencia}` : ''}
                                  </span>
                                </div>
                              )}

                              {t.notes && t.notes.length > 0 && (
                                <div
                                  className="space-y-1.5"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                    📝 Notas ({t.notes.length})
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
                                placeholder="Digite uma nota rápida para este incidente..."
                                className="w-full px-2.5 py-1.5 rounded-xl bg-[#090C13] border border-[#3b82f6]/50 text-xs text-white focus:outline-none focus:border-[#3b82f6]"
                              />
                              <div className="flex items-center justify-end gap-1.5">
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
                          )}
                        </div>

                        {/* Rodapé do Incidente: [+] abre as mesmas informações completas do Grafana (responsável, localização, notas) */}
                        <div
                          className="flex items-center justify-between pt-2 border-t border-white/10"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setOpenStatusFor(null);
                                setDetailTicketId(t.id);
                                setAddingNoteFor(t.id);
                              }}
                              className="w-8 h-8 rounded-full bg-white/[0.04] hover:bg-white/[0.12] border border-white/15 flex items-center justify-center text-slate-300 hover:text-white transition cursor-pointer"
                              title="Abrir detalhamento completo (Responsável, Localização DIST/REF/Endereço, Status e Notas)"
                            >
                              <Plus className="w-4 h-4" />
                            </button>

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
                              className="h-8 px-2.5 rounded-full bg-white/[0.04] hover:bg-white/[0.12] border border-white/15 flex items-center justify-center gap-1 text-[11px] font-semibold text-slate-300 hover:text-white transition cursor-pointer"
                              title="Adicionar nota rápida no card"
                            >
                              <span>+ Nota</span>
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
                              title="Copiar resumo formatado do incidente"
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
              {filteredTickets.length > visibleLimit && (
                <div className="pt-4 flex items-center justify-center gap-3 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((prev) => prev + 120)}
                    className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-bold text-white transition cursor-pointer"
                  >
                    Carregar mais (+{Math.min(120, filteredTickets.length - visibleLimit)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibleLimit(filteredTickets.length)}
                    className="px-4 py-2 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-xs font-bold text-indigo-300 transition cursor-pointer"
                  >
                    Mostrar todos ({filteredTickets.length})
                  </button>
                </div>
              )}
            </div>

            <div className="py-2.5 px-5 border-t border-white/10 bg-white/[0.02] flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-400">
              <ChevronUp className="w-3.5 h-3.5" />
              <span>
                {filteredTickets.length}{' '}
                {filteredTickets.length === 1 ? 'incidente encontrado' : 'incidentes encontrados'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Janela Pop-up de Detalhamento Completo do Incidente SGO (ao clicar em + ou no card — modelo idêntico ao Grafana) */}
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
              {/* Header */}
              <div className="px-6 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="px-2.5 py-1 rounded-lg text-xs font-extrabold uppercase bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                    {detailTicket.cf}
                  </span>
                  <span
                    className={`px-2.5 py-1 rounded-lg text-xs font-extrabold uppercase border ${
                      QUEUE_BADGE_CLS[detailTicket.queue_type]
                    }`}
                  >
                    {detailTicket.queue_type}
                  </span>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() =>
                          copyQuickText(`detail-inc-${detailTicket.id}`, detailTicket.incident_number)
                        }
                        data-allow-copy="true"
                        title={`Clique para copiar: ${detailTicket.incident_number}`}
                        className="inline-flex items-center gap-1.5 text-lg font-extrabold font-mono text-white hover:text-sky-300 tracking-tight select-text transition cursor-pointer"
                      >
                        <span>{detailTicket.incident_number}</span>
                        {copiedId === `detail-inc-${detailTicket.id}` ? (
                          <Check className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <Copy className="w-4 h-4 text-slate-400" />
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
                      Detalhamento operacional do Incidente SGO · {detailTicket.city} ({detailTicket.cf_label})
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
                {/* 1. Dados Técnicos do Incidente SGO (Colunas A, B, D, N e SLA 6h) */}
                <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-3">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                    Dados Técnicos do Incidente (SGO)
                  </span>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-xl bg-[#0d111a] border border-white/10">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">
                        Incidente (Col. A)
                      </span>
                      <span className="font-mono font-bold text-white mt-0.5 block select-text" data-allow-copy="true">
                        {detailTicket.incident_number}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-[#0d111a] border border-white/10">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">
                        Cidade (Col. B)
                      </span>
                      <span className="font-bold text-white mt-0.5 block truncate">
                        {detailTicket.city}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-[#0d111a] border border-white/10">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">
                        Início (Col. D)
                      </span>
                      <span className="font-mono font-semibold text-white mt-0.5 block">
                        {detailTicket.inicio_raw || '-'}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-[#0d111a] border border-white/10">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">
                        SLA (+6h Início)
                      </span>
                      <span
                        className={`font-mono font-bold mt-0.5 block ${
                          detailTicket.sla_status === 'overdue' ? 'text-red-400' : 'text-amber-300'
                        }`}
                      >
                        {detailTicket.sla_deadline || detailTicket.sla_label || '-'}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-[#0d111a] border border-white/10">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">
                        Topologia (Col. N)
                      </span>
                      <span className="font-mono font-bold text-emerald-300 mt-0.5 block truncate select-text" data-allow-copy="true">
                        {detailTicket.topologia || '-'}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-[#0d111a] border border-white/10">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">
                        Tipo de Outage (Col. I)
                      </span>
                      <span className="font-semibold text-amber-200 mt-0.5 block truncate select-text" data-allow-copy="true" title={detailTicket.outage_type || '-'}>
                        {detailTicket.outage_type || '-'}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-[#0d111a] border border-white/10">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">
                        Nome do Node (Col. P)
                      </span>
                      <span className="font-mono font-bold text-sky-300 mt-0.5 block truncate select-text" data-allow-copy="true" title={detailTicket.node_name || '-'}>
                        {detailTicket.node_name || '-'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 2. Classificar Ticket & Responsável (Modelo Grafana) */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
                        const isActive =
                          (detailTicket.status_andamento || 'Sem classificação') === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            data-status-badge="true"
                            style={getStatusBadgeInlineStyle(itemStyle)}
                            onClick={() => handleUpdateStatus(detailTicket.id, st)}
                            className={`w-full py-2 px-2.5 rounded-lg text-[11px] font-extrabold tracking-wide flex items-center justify-center relative border transition hover:brightness-105 cursor-pointer ${
                              itemStyle.isUnclassified ? 'sm:col-span-2' : 'uppercase'
                            } ${
                              isActive
                                ? 'ring-2 ring-white/80 shadow-md'
                                : 'opacity-90 hover:opacity-100'
                            }`}
                          >
                            <span className="text-center leading-tight truncate pr-4">
                              {itemStyle.label}
                            </span>
                            {isActive && (
                              <Check className="w-3.5 h-3.5 absolute right-2.5 shrink-0" />
                            )}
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

                {/* 3. Localização & Detalhamento da Falha (DIST / REF / Endereço — Modelo Grafana) */}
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
                        placeholder="Ex: Próx. CEO-12 / Hub Niterói"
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
                  source="sgo"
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
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                    Notas & Atualizações ({detailTicket.notes.length})
                  </span>

                  <div className="space-y-2">
                    <textarea
                      rows={2}
                      value={addingNoteFor === detailTicket.id ? newNoteText : newNoteText}
                      onFocus={() => setAddingNoteFor(detailTicket.id)}
                      onChange={(e) => {
                        setAddingNoteFor(detailTicket.id);
                        setNewNoteText(e.target.value);
                      }}
                      placeholder="Adicione informações sobre o incidente SGO (causa, equipe no local, previsão, medições OTDR)..."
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
                                  className="px-2.5 py-1 rounded text-xs text-slate-400 hover:text-white cursor-pointer"
                                >
                                  Cancelar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSaveEditNote(detailTicket.id, n.id)}
                                  className="px-3 py-1 rounded bg-[#3b82f6] text-white text-xs font-semibold cursor-pointer"
                                >
                                  Salvar
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-xs text-slate-200 whitespace-pre-wrap break-words select-text" data-allow-copy="true">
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
                                  className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white transition cursor-pointer"
                                  title="Editar nota"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteNote(detailTicket.id, n.id)}
                                  className="p-1.5 rounded-lg hover:bg-red-500/20 text-slate-400 hover:text-red-300 transition cursor-pointer"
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

      {/* Gráfico Inferior: Distribuição por Área (FO / MDU / GPON / HFC) */}
      <div className="bg-[#090C13]/95 border border-white/10 rounded-2xl p-6 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  chartMode === 'FO'
                    ? 'bg-emerald-400'
                    : chartMode === 'MDU'
                    ? 'bg-sky-400'
                    : chartMode === 'GPON'
                    ? 'bg-violet-400'
                    : 'bg-amber-400'
                }`}
              />
              <div>
                <h3 className="text-sm font-semibold tracking-tight text-white">
                  Incidentes SGO ({chartMode}) por Área
                </h3>
                <p className="text-[11px] text-slate-500">
                  Clique em uma coluna para abrir o detalhamento do CF
                </p>
              </div>
            </div>

            <div className="inline-flex rounded-xl bg-[#06080d] p-0.5 border border-white/10">
              {(
                [
                  {
                    id: 'FO' as SgoQueueType,
                    label: 'FO',
                    activeCls: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40',
                  },
                  {
                    id: 'MDU' as SgoQueueType,
                    label: 'MDU',
                    activeCls: 'bg-sky-500/20 text-sky-300 border border-sky-500/40',
                  },
                  {
                    id: 'GPON' as SgoQueueType,
                    label: 'GPON',
                    activeCls: 'bg-violet-500/20 text-violet-300 border border-violet-500/40',
                  },
                  {
                    id: 'HFC' as SgoQueueType,
                    label: 'HFC',
                    activeCls: 'bg-amber-500/20 text-amber-300 border border-amber-500/40',
                  },
                ]
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setChartMode(tab.id)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                    chartMode === tab.id
                      ? tab.activeCls
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-[#06080d] border border-white/10 text-xs text-slate-400">
            <strong className="text-white tabular-nums">
              {chartMode === 'FO'
                ? visibleTotals.ALL?.fo ?? 0
                : chartMode === 'MDU'
                ? visibleTotals.ALL?.mdu ?? 0
                : chartMode === 'GPON'
                ? visibleTotals.ALL?.gpon ?? 0
                : visibleTotals.ALL?.hfc ?? 0}
            </strong>
            <span>total · {visibleCfs.length} CFs</span>
          </div>
        </div>

        <div className="relative flex gap-3">
          <div className="h-52 flex flex-col justify-between text-[10px] font-mono text-slate-500 pt-5 pb-6 select-none shrink-0 text-right w-6">
            <span>{maxChartValue}</span>
            <span>{Math.ceil(maxChartValue / 2)}</span>
            <span>0</span>
          </div>

          <div className="relative flex-1 h-52 flex items-end justify-between gap-2 sm:gap-4 pt-5 pb-6 border-b border-white/10">
            <div className="pointer-events-none absolute inset-x-0 top-5 border-t border-dashed border-white/[0.06]" />
            <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-white/[0.06]" />

            {activeChartSeries.map((bar) => {
              const pct =
                bar.count > 0 ? Math.max(8, Math.round((bar.count / maxChartValue) * 100)) : 0;
              const isSelected = selectedCf === bar.cf && selectedQueue === chartMode;
              const barStyle =
                chartMode === 'FO'
                  ? 'from-emerald-500/30 via-emerald-500/75 to-emerald-400 border-t border-emerald-300/70'
                  : chartMode === 'MDU'
                  ? 'from-sky-500/30 via-sky-500/75 to-sky-400 border-t border-sky-300/70'
                  : chartMode === 'GPON'
                  ? 'from-violet-500/30 via-violet-500/75 to-violet-400 border-t border-violet-300/70'
                  : 'from-amber-500/30 via-amber-500/75 to-amber-400 border-t border-amber-200/70';
              return (
                <button
                  key={bar.cf}
                  onClick={() => handleSelectQueue(bar.cf, chartMode)}
                  className="relative flex-1 h-full flex flex-col items-center justify-end group rounded-lg hover:bg-white/[0.025] transition px-1 cursor-pointer"
                  title={`${bar.cf} (${bar.label}): ${bar.count} ${chartMode}`}
                >
                  <span className="text-[11px] font-semibold text-slate-300 mb-1 tabular-nums h-4 leading-4">
                    {bar.count > 0 ? bar.count : ''}
                  </span>
                  <div className="w-full max-w-[42px] flex-1 flex items-end justify-center">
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
                  <span className="absolute -bottom-5 text-[10px] font-bold tracking-tight text-slate-300 group-hover:text-white">
                    {bar.cf}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Linha do Tempo SGO (≤ 24h vs > 24h) */}
      <div className="bg-[#090C13]/95 border border-white/10 rounded-2xl p-6 space-y-5 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <h3 className="text-sm font-semibold tracking-tight text-white">
                Linha do Tempo · {timelineQueueFilter} (SLA 6h)
              </h3>
              <p className="text-[11px] text-slate-500">
                Distribuição por tempo decorrido desde o início (≤ 24h vs &gt; 24h)
              </p>
            </div>

            <div className="inline-flex rounded-xl bg-[#06080d] p-0.5 border border-white/10">
              {SGO_QUEUES.map((qId) => (
                <button
                  key={qId}
                  onClick={() => {
                    setTimelineQueueFilter(qId);
                    setSelectedTimelineBucket(null);
                  }}
                  className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                    timelineQueueFilter === qId
                      ? 'bg-white/15 text-white border border-white/25'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  {qId}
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
                  className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                    timelineWindowFilter === tab.id
                      ? tab.activeCls
                      : 'text-slate-400 hover:text-white border border-transparent'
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
              className="px-3 py-1.5 rounded-xl bg-[#06080d] border border-white/10 text-xs text-slate-200 focus:outline-none"
            >
              <option value="ALL">Todas as áreas ({cfs.length} CFs)</option>
              <option value="REG:INTERIOR">Regional INTERIOR (6 CFs)</option>
              <option value="REG:CAPITAL">Regional CAPITAL / RJ</option>
              {cfs.map((c) => (
                <option key={c.cf} value={c.cf}>
                  {c.cf} — {c.label}
                </option>
              ))}
            </select>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#06080d] border border-white/10 text-xs text-slate-400">
              <strong className="text-white tabular-nums">{timelineStats.total}</strong>
              <span>incidentes {timelineQueueFilter}</span>
            </div>
          </div>
        </div>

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
              const pct =
                count > 0 ? Math.max(8, Math.round((count / timelineStats.maxBucket) * 100)) : 0;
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
                    onClick={() =>
                      setSelectedTimelineBucket((curr) => (curr === b.id ? null : b.id))
                    }
                    className="relative flex-1 h-full flex flex-col items-center justify-end group rounded-lg hover:bg-white/[0.025] transition px-0.5 cursor-pointer"
                    title={`${b.label}: ${count} incidente(s)`}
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
                    <span className="absolute -bottom-5 text-[10px] font-medium whitespace-nowrap tracking-tight text-slate-400 group-hover:text-white">
                      {b.label}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {selectedTimelineBucket &&
          (() => {
            const activeBucket = timelineStats.buckets.find(
              (b) => b.id === selectedTimelineBucket
            );
            if (!activeBucket) return null;
            return (
              <div className="rounded-xl bg-[#0d111a] border border-white/10 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white">
                    Faixa {activeBucket.label} · {activeBucket.items.length} incidente(s)
                  </span>
                  <button
                    onClick={() => setSelectedTimelineBucket(null)}
                    className="text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {activeBucket.items.length === 0 ? (
                  <p className="text-xs text-slate-500">Nenhum incidente nesta faixa.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                    {activeBucket.items.map((item) => (
                      <div
                        key={item.incident_number}
                        onClick={() => handleSelectQueue(item.cf, item.queue_type)}
                        className="p-2 rounded-lg bg-white/[0.03] hover:bg-white/10 border border-white/10 transition cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-mono font-bold text-white">
                            {item.incident_number}
                          </span>
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300">
                            {item.cf}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-300 truncate mt-0.5">
                          {item.city} {item.topologia ? `· ${item.topologia}` : ''}
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                          {item.inicio_raw}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
      </div>

      {/* Modal: Carregar Base Manual SGO */}
      {showAutModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => !autLoading && setShowAutModal(false)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl bg-[#10141d] border border-white/15 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-5 h-5 text-emerald-400" />
                <div>
                  <h3 className="text-base font-bold text-white">Carga Automática SGO (AUT)</h3>
                  <p className="text-[11px] text-slate-400">
                    Captura de <code className="text-sky-300">outage.claro.com.br/inc/list</code> (do menu Aberto até Segurança Pública)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !autLoading && setShowAutModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-3 text-[11px] text-amber-200 leading-relaxed">
                Por segurança dos navegadores, uma aba não pode ler outra aba diretamente sem permissão. Use o <strong>Botão 1-Clique</strong> na aba do SGO ou leia direto da <strong>Área de Transferência</strong>:
              </div>

              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <div className="text-xs font-bold text-emerald-300">
                      Ciclo Automático Guiado (5x de 10 em 10 min)
                    </div>
                    <p className="text-[11px] text-slate-300 mt-0.5">
                      Abre <code className="text-sky-300">outage.claro.com.br/inc/list</code>, carrega o arquivo após ser baixado, exibe <strong>"SGO atualizado"</strong> e repete 5 vezes a cada 10 minutos.
                    </p>
                  </div>
                  {!autCycleRunning ? (
                    <button
                      type="button"
                      onClick={startAutGuidedCycle}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold cursor-pointer shrink-0"
                    >
                      Iniciar Ciclo (5x / 10 min)
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setAutCycleRunning(false);
                        setAutCountdownSec(0);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold cursor-pointer shrink-0"
                    >
                      Parar Ciclo ({autCycleStep}/5)
                    </button>
                  )}
                </div>

                {autCycleRunning && (
                  <div className="rounded-lg bg-[#090C13] border border-white/10 p-2.5 flex items-center justify-between gap-2 flex-wrap text-xs">
                    <span className="text-emerald-300 font-semibold">
                      {autCountdownSec > 0
                        ? `Ciclo ${autCycleStep}/5 concluído · Próxima carga em ${Math.floor(autCountdownSec / 60)}m ${String(autCountdownSec % 60).padStart(2, '0')}s`
                        : `Ciclo ${autCycleStep}/5 · Aguardando arquivo baixado de outage.claro.com.br/inc/list...`}
                    </span>
                    <label className="px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer">
                      Selecionar Arquivo Baixado
                      <input
                        type="file"
                        accept=".xlsx,.xlsm,.xls,.csv,.html,.htm"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const ok = await uploadSgoFileDirect(f);
                          if (ok) {
                            if (autCycleStep >= 5) setAutCycleRunning(false);
                            else setAutCountdownSec(600);
                          }
                        }}
                      />
                    </label>
                  </div>
                )}
              </div>

              {/* Opção 1: Bookmarklet 1-Clique na aba outage.claro.com.br/inc/list */}
              <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3.5 space-y-2">
                <div className="text-xs font-bold text-emerald-300">
                  1. Botão 1-Clique na aba outage.claro.com.br/inc/list
                </div>
                <p className="text-[11px] text-slate-400">
                  Copie o código abaixo e salve como um favorito no Edge. Sempre que clicar nele com o SGO aberto, ele envia automaticamente para o site:
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={autToken}
                    onChange={(e) => setAutToken(e.target.value)}
                    placeholder="SGO_SYNC_TOKEN"
                    className="flex-1 h-8 px-2.5 rounded-lg bg-[#090C13] border border-white/10 text-xs font-mono text-slate-200"
                  />
                  <button
                    type="button"
                    onClick={() => copyText('aut-bookmarklet', getAutBookmarkletCode())}
                    className="px-3 h-8 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copiedId === 'aut-bookmarklet' ? 'Copiado!' : 'Copiar Botão'}
                  </button>
                </div>
              </div>

              <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-bold text-sky-300">
                    2. Ler da Área de Transferência ou Colar (Ctrl+V)
                  </span>
                  <button
                    type="button"
                    disabled={autLoading}
                    onClick={handleAutFromClipboard}
                    className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                  >
                    {autLoading ? 'Carregando...' : 'Ler Área de Transferência e Carregar'}
                  </button>
                </div>
                <textarea
                  rows={4}
                  value={autText}
                  onChange={(e) => setAutText(e.target.value)}
                  placeholder="Ou cole aqui a tabela/HTML copiada de outage.claro.com.br/inc/list..."
                  className="w-full p-2.5 rounded-xl bg-[#090C13] border border-white/10 text-xs font-mono text-slate-200 focus:outline-none focus:border-sky-500"
                />
                {autText.trim() && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={autLoading}
                      onClick={() => handleAutSubmit()}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                    >
                      {autLoading ? 'Processando...' : 'Processar e Atualizar SGO'}
                    </button>
                  </div>
                )}
              </div>

              {autError && (
                <div className="rounded-xl bg-red-500/15 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-300">
                  {autError}
                </div>
              )}
              {autSuccess && (
                <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3.5 py-2.5 text-xs text-emerald-300 font-semibold">
                  {autSuccess}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showManualUpload && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0d111a] border border-white/15 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden animate-in">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#e20613]/15 border border-[#e20613]/30 flex items-center justify-center text-red-400">
                  <FileSpreadsheet className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Carregar Base Manual — SGO</h3>
                  <p className="text-[11px] text-slate-400">
                    Colunas oficiais: A (Incidente) · B (Cidade) · D (Início) · L (Rede) · N (Topologia)
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowManualUpload(false)}
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3.5 text-xs text-slate-300 space-y-1.5">
                <div className="font-bold text-white">Regras automáticas aplicadas no carregamento:</div>
                <ul className="list-disc list-inside text-[11px] text-slate-400 space-y-1">
                  <li>
                    <strong className="text-slate-200">Coluna L = Coaxial</strong> → contabilizado em{' '}
                    <strong className="text-amber-300">HFC</strong> no CF equivalente da Cidade (Coluna B).
                  </li>
                  <li>
                    <strong className="text-slate-200">Coluna L = Rede Óptica</strong> → se Coluna N for{' '}
                    <strong className="text-violet-300">GPON</strong> vai para GPON; se Coluna N for{' '}
                    <strong className="text-emerald-300">HFC</strong> vai para FO.
                  </li>
                  <li>
                    <strong className="text-slate-200">MDU</strong> → contabilizado na caixa{' '}
                    <strong className="text-sky-300">MDU</strong>.
                  </li>
                  <li>
                    Preserva notas, status, responsável e DIST/REF dos incidentes que continuarem ativos.
                  </li>
                </ul>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Planilha SGO (.xlsx, .xlsm, .xls ou .csv)
                </label>
                <input
                  type="file"
                  accept=".xlsx,.xlsm,.xls,.csv,.html,.htm"
                  onChange={(e) => setManualSgoFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-300 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-[#e20613] file:text-white hover:file:bg-[#c80510] cursor-pointer"
                />
              </div>

              {manualUploadError && (
                <div className="rounded-xl bg-red-500/15 border border-red-500/35 px-3.5 py-2.5 text-xs text-red-200">
                  {manualUploadError}
                </div>
              )}

              {manualUploadResult && (
                <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/35 p-3.5 text-xs text-emerald-200 space-y-1">
                  <div className="font-bold text-emerald-300">
                    ✓ Base SGO processada com sucesso! (Atualizado em {manualUploadResult.updated_hm})
                  </div>
                  <div>
                    Total carregado: <strong>{manualUploadResult.total_loaded}</strong> incidentes (FO:{' '}
                    <strong>{manualUploadResult.fo_loaded}</strong> · MDU:{' '}
                    <strong>{manualUploadResult.mdu_loaded}</strong> · GPON:{' '}
                    <strong>{manualUploadResult.gpon_loaded}</strong> · HFC:{' '}
                    <strong>{manualUploadResult.hfc_loaded}</strong>)
                  </div>
                  {manualUploadResult.cleared_now > 0 && (
                    <div>
                      Movidos para Sanadas: <strong>{manualUploadResult.cleared_now}</strong>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowManualUpload(false)}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-300 cursor-pointer"
                >
                  Fechar
                </button>
                <button
                  type="button"
                  disabled={manualUploading || !manualSgoFile}
                  onClick={handleManualUploadSubmit}
                  className="px-4 py-2 rounded-xl bg-[#e20613] hover:bg-[#c80510] disabled:opacity-40 text-xs font-bold text-white inline-flex items-center gap-2 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {manualUploading ? 'Processando planilha...' : 'Processar e Atualizar SGO'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Minhas Áreas SGO */}
      {showMyAreasModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0d111a] border border-white/15 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden animate-in">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Selecionar Minhas Áreas (SGO)</h3>
              <button
                onClick={() => setShowMyAreasModal(false)}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-2 max-h-80 overflow-y-auto">
              {cfs.map((c) => {
                const checked = draftMyAreas.includes(c.cf);
                return (
                  <label
                    key={c.cf}
                    className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer transition ${
                      checked
                        ? 'bg-[#3b82f6]/15 border-[#3b82f6]/50 text-white'
                        : 'bg-white/[0.02] border-white/10 text-slate-300 hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setDraftMyAreas((prev) =>
                            prev.includes(c.cf) ? prev.filter((x) => x !== c.cf) : [...prev, c.cf]
                          )
                        }
                        className="accent-[#3b82f6]"
                      />
                      <span className="font-bold text-xs">{c.cf}</span>
                      <span className="text-xs text-slate-400">{c.label}</span>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400">{c.regional}</span>
                  </label>
                );
              })}
            </div>
            <div className="px-5 py-3.5 border-t border-white/10 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => applyMyAreas([], false)}
                className="text-xs text-slate-400 hover:text-white underline cursor-pointer"
              >
                Mostrar todas
              </button>
              <button
                type="button"
                onClick={() => applyMyAreas(draftMyAreas, true)}
                className="px-4 py-2 rounded-xl bg-[#3b82f6] hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
              >
                Aplicar Filtro ({draftMyAreas.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Base Apartada — Falhas Sanadas SGO */}
      {showCleared && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0d111a] border border-white/15 rounded-2xl w-full max-w-4xl max-h-[85vh] flex flex-col shadow-2xl">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Archive className="w-4 h-4 text-amber-400" />
                  Base Apartada SGO — Falhas Sanadas ({clearedTotal})
                </h3>
                <p className="text-xs text-slate-400">
                  Incidentes removidos automaticamente em novas atualizações da planilha SGO.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleExportCsv('cleared')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Exportar Sanadas
                </button>
                <button
                  onClick={() => setShowCleared(false)}
                  className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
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
                placeholder="Buscar por incidente, cidade, topologia ou referência..."
                className="flex-1 px-3.5 py-2 rounded-xl bg-[#090C13] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
              />
              <button
                onClick={() => fetchCleared(clearedSearch)}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer"
              >
                Buscar
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {loadingCleared ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Carregando histórico SGO...
                </div>
              ) : clearedList.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Nenhum incidente sanado registrado até o momento.
                </div>
              ) : (
                clearedList.map((item) => {
                  const stStyle =
                    STATUS_STYLES[item.status_andamento] || STATUS_STYLES['Sem classificação'];
                  return (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-xl bg-[#090C13] border border-white/10 space-y-2.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                QUEUE_BADGE_CLS[item.queue_type]
                              }`}
                            >
                              {item.queue_type}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-[10px] font-bold text-indigo-300">
                              {item.cf}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                copyQuickText(`clr-sgo-${item.id}`, item.incident_number)
                              }
                              data-allow-copy="true"
                              className="inline-flex items-center gap-1 text-xs font-mono font-bold text-white hover:text-sky-300 select-text cursor-pointer"
                            >
                              <span>{item.incident_number}</span>
                              {copiedId === `clr-sgo-${item.id}` ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Copy className="w-3 h-3 text-slate-400" />
                              )}
                            </button>
                            <span className="text-[11px] font-semibold text-slate-300">
                              {item.city}
                            </span>
                            {item.topologia && (
                              <span className="text-[11px] font-mono text-emerald-300">
                                · Topologia: {item.topologia}
                              </span>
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
                          <div className="mt-1 flex justify-end">
                            <span
                              data-status-badge="true"
                              style={getStatusBadgeInlineStyle(stStyle)}
                              className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase border"
                            >
                              {stStyle.label}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Edição rápida de DIST / REF / Endereço no histórico */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-white/5">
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
                          placeholder="DIST..."
                          className="px-2.5 py-1.5 rounded-lg bg-[#0d111a] border border-white/10 text-xs text-white font-mono"
                        />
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
                          placeholder="REF..."
                          className="px-2.5 py-1.5 rounded-lg bg-[#0d111a] border border-white/10 text-xs text-white"
                        />
                        <div className="flex items-center gap-2">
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
                            placeholder="Endereço..."
                            className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#0d111a] border border-white/10 text-xs text-white"
                          />
                          {savedClearedDistRefId === item.id && (
                            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                          )}
                        </div>
                      </div>

                      <TicketPhotosSection
                        source="sgo"
                        isCleared
                        ticketId={item.id}
                        photos={item.photos || []}
                        onPhotosChange={(nextPhotos) => {
                          setClearedList((prev) =>
                            prev.map((c) => (c.id === item.id ? { ...c, photos: nextPhotos } : c)),
                          );
                        }}
                      />

                      {item.notes && item.notes.length > 0 && (
                        <div className="space-y-1 pt-1">
                          {item.notes.map((n, idx) => (
                            <div
                              key={n.id || idx}
                              className="text-xs text-slate-300 bg-white/[0.03] rounded-lg px-2.5 py-1.5"
                            >
                              <span className="font-semibold text-blue-300">{n.author_name}:</span>{' '}
                              {n.content}{' '}
                              <span className="text-[10px] text-slate-500 font-mono">
                                ({n.created_at})
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
      {/* Modal Resumo do Status do Acionamento (Todas as Áreas SGO) */}
      {showStatusSummaryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl border border-white/15 bg-[#0F1422] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between bg-white/[0.02]">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-emerald-400" />
                  Resumo do Status do Acionamento — SGO
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Copie o resumo de todas as áreas para enviar como mensagem.
                </p>
              </div>
              <button
                onClick={() => setShowStatusSummaryModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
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
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setStatusSummaryScope(opt.id)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                        statusSummaryScope === opt.id
                          ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                          : 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => copyText('sgo-all-areas-status', allAreasStatusSummaryText)}
                  disabled={!allAreasStatusSummaryText}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition disabled:opacity-40 cursor-pointer"
                >
                  {copiedId === 'sgo-all-areas-status' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedId === 'sgo-all-areas-status' ? 'Copiado!' : 'Copiar Todas as Áreas'}
                </button>
              </div>

              <pre className="p-4 rounded-xl bg-[#090D16] border border-white/10 text-xs text-slate-200 font-mono whitespace-pre-wrap max-h-96 overflow-y-auto leading-relaxed">
                {allAreasStatusSummaryText || 'Nenhum incidente ativo nas áreas selecionadas.'}
              </pre>
            </div>
          </div>
        </div>
      )}

      {autToast && (
        <div className="fixed bottom-5 right-5 z-[60] px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold shadow-2xl border border-emerald-400/40">
          {autToast}
        </div>
      )}
    </div>
  );
}
