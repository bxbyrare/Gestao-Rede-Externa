import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  CheckCircle2,
  Copy,
  Brain,
  Download,
  FileText,
  Flame,
  Loader2,
  MessageSquareText,
  RefreshCw,
  Repeat,
  Search,
  Sparkles,
  StickyNote,
  Trash2,
  TrendingDown,
  TrendingUp,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { Button, Card, Input, Select } from './ui';
import { hasPermission, useAuth } from '../state/AuthContext';

export interface AnopRecord {
  id: number;
  titulo_evento: string;
  cor_status: string;
  impacto: string;
  impacto_rec: number;
  impacto_ral: number;
  grupo: string;
  cidade: string;
  referencia: string;
  designacao: string;
  horario_abertura: string;
  horario_recebimento_cop: string;
  horario_acionamento: string;
  motivo_prejuizo: string;
  status: string;
  previsao: string;
  causa: string;
  esert4h: string;
  esert6h: string;
  horario_fechamento: string;
  responsabilidade: string;
  nota_rede_externa: string;
  acao: string;
  analise_at_bkb: string;
  nota_at_bkb: string;
  created_by_name: string;
  updated_by_name: string;
  created_at: string;
  updated_at: string;
}

const MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

function parseAnopDateInfo(raw: string): { monthKey: string; monthLabel: string; ts: number } {
  const m = String(raw || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:\s*[-–]?\s*(\d{1,2}):(\d{2}))?/);
  if (!m) return { monthKey: '', monthLabel: '', ts: 0 };
  const day = parseInt(m[1], 10);
  const month = parseInt(m[2], 10);
  let year = parseInt(m[3], 10);
  if (year < 100) year += 2000;
  const hour = m[4] ? parseInt(m[4], 10) : 0;
  const minute = m[5] ? parseInt(m[5], 10) : 0;
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return { monthKey: '', monthLabel: '', ts: 0 };
  }
  const monthKey = `${year}-${String(month).padStart(2, '0')}`;
  const monthLabel = `${MONTH_NAMES[month - 1]}/${year}`;
  const ts = new Date(year, month - 1, day, hour, minute).getTime();
  return { monthKey, monthLabel, ts };
}

type AnopSortBy =
  | 'date_desc'
  | 'date_asc'
  | 'ral_desc'
  | 'ral_asc'
  | 'rec_desc'
  | 'rec_asc'
  | 'total_desc';

export default function AnopSection() {
  const { user } = useAuth();
  const canImport = hasPermission(user, 'relatorio.create');
  const canEdit = hasPermission(user, 'relatorio.edit');
  const canDelete = hasPermission(user, 'relatorio.delete');

  const [anopSubTab, setAnopSubTab] = useState<'base' | 'reincidencias' | 'ia' | 'bfm_x_rec'>('base');
  const [rows, setRows] = useState<AnopRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [savedId, setSavedId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [rawText, setRawText] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filtros e Ordenação
  const [search, setSearch] = useState('');
  const [filterMonth, setFilterMonth] = useState('');
  const [filterCidade, setFilterCidade] = useState('');
  const [filterGrupo, setFilterGrupo] = useState('');
  const [filterMotivo, setFilterMotivo] = useState('');
  const [filterPendencia, setFilterPendencia] = useState<'all' | 'sem_resp' | 'sem_acao'>('all');
  const [sortBy, setSortBy] = useState<AnopSortBy>('date_desc');

  // Rascunhos locais das colunas editáveis
  const [drafts, setDrafts] = useState<
    Record<number, { responsabilidade: string; nota_rede_externa: string; acao: string; analise_at_bkb: string; nota_at_bkb: string }>
  >({});
  const [noteModal, setNoteModal] = useState<{
    row: AnopRecord;
    field: 'nota_rede_externa' | 'nota_at_bkb';
    title: string;
    value: string;
  } | null>(null);
  const [statusModal, setStatusModal] = useState<{ ticket: string; status: string } | null>(null);
  const [copiedTicketId, setCopiedTicketId] = useState<number | null>(null);
  const txtFileRef = useRef<HTMLInputElement | null>(null);

  function extractSirTicketNumber(ref: string): string {
    const beforeSlash = String(ref || '').split('/')[0];
    const match = beforeSlash.match(/\d{4,}/);
    return match ? match[0] : beforeSlash.replace(/\D+/g, '');
  }

  async function handleCopySirTicket(rowId: number, ref: string) {
    const digits = extractSirTicketNumber(ref);
    if (!digits) return;
    try {
      await navigator.clipboard.writeText(digits);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = digits;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedTicketId(rowId);
    window.setTimeout(() => {
      setCopiedTicketId((prev) => (prev === rowId ? null : prev));
    }, 1800);
  }

  function syncDrafts(list: AnopRecord[]) {
    const next: Record<number, { responsabilidade: string; nota_rede_externa: string; acao: string; analise_at_bkb: string; nota_at_bkb: string }> = {};
    for (const r of list) {
      next[r.id] = {
        responsabilidade: r.responsabilidade || '',
        nota_rede_externa: r.nota_rede_externa || '',
        acao: r.acao || '',
        analise_at_bkb: r.analise_at_bkb || '',
        nota_at_bkb: r.nota_at_bkb || '',
      };
    }
    setDrafts(next);
  }

  async function loadRows() {
    setLoading(true);
    try {
      const res = await api.get<{ rows: AnopRecord[] }>('/api/relatorio/anop');
      const list = res.rows || [];
      setRows(list);
      syncDrafts(list);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Erro ao carregar planilha ANOP.',
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadRows();
  }, []);

  async function handleImport(textToImport?: string) {
    const payloadText = (textToImport ?? rawText).trim();
    if (!payloadText || !canImport) return;
    setImporting(true);
    setFeedback(null);
    try {
      const res = await api.post<{
        success: boolean;
        inserted: number;
        updated: number;
        rows: AnopRecord[];
      }>('/api/relatorio/anop/import', { text: payloadText });
      const list = res.rows || [];
      setRows(list);
      syncDrafts(list);
      setRawText('');
      setFeedback({
        type: 'success',
        text: `Conversa processada: ${res.inserted} novo(s) registro(s) e ${res.updated} atualizado(s).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Erro ao processar mensagens do WhatsApp.',
      });
    } finally {
      setImporting(false);
    }
  }

  async function handleTxtFile(file: File | null) {
    if (!file || !canImport) return;
    setImporting(true);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.postFormData<{
        success: boolean;
        inserted: number;
        updated: number;
        rows: AnopRecord[];
      }>('/api/relatorio/anop/import-file', fd, { timeoutMs: 180000 });
      const list = res.rows || [];
      setRows(list);
      syncDrafts(list);
      setFeedback({
        type: 'success',
        text: `Arquivo "${file.name}" processado: ${res.inserted} novo(s) registro(s) e ${res.updated} atualizado(s).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Não foi possível processar o arquivo selecionado.',
      });
    } finally {
      setImporting(false);
    }
  }

  async function saveRowFields(
    row: AnopRecord,
    overrideDraft?: { responsabilidade: string; nota_rede_externa: string; acao: string; analise_at_bkb: string; nota_at_bkb: string },
  ) {
    if (!canEdit) return;
    const d = overrideDraft || drafts[row.id];
    if (!d) return;
    if (
      d.responsabilidade === (row.responsabilidade || '') &&
      d.nota_rede_externa === (row.nota_rede_externa || '') &&
      d.acao === (row.acao || '') &&
      d.analise_at_bkb === (row.analise_at_bkb || '') &&
      d.nota_at_bkb === (row.nota_at_bkb || '')
    ) {
      return;
    }
    setSavingId(row.id);
    try {
      const res = await api.put<{ success: boolean; row: AnopRecord }>(`/api/relatorio/anop/${row.id}`, {
        responsabilidade: d.responsabilidade,
        nota_rede_externa: d.nota_rede_externa,
        acao: d.acao,
        analise_at_bkb: d.analise_at_bkb,
        nota_at_bkb: d.nota_at_bkb,
      });
      if (res?.row) {
        setRows((prev) => prev.map((x) => (x.id === row.id ? res.row : x)));
        setSavedId(row.id);
        setTimeout(() => {
          setSavedId((curr) => (curr === row.id ? null : curr));
        }, 1800);
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Erro ao salvar análises e notas.',
      });
    } finally {
      setSavingId(null);
    }
  }

  async function handleDelete(row: AnopRecord) {
    if (!canDelete) return;
    if (!window.confirm(`Remover o registro ${row.referencia || row.designacao || `#${row.id}`} da planilha ANOP?`)) {
      return;
    }
    setDeletingId(row.id);
    try {
      await api.delete(`/api/relatorio/anop/${row.id}`);
      setRows((prev) => prev.filter((x) => x.id !== row.id));
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Erro ao remover registro.',
      });
    } finally {
      setDeletingId(null);
    }
  }

  const monthsList = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rows) {
      const info = parseAnopDateInfo(r.horario_abertura);
      if (info.monthKey && !map.has(info.monthKey)) {
        map.set(info.monthKey, info.monthLabel);
      }
    }
    // Ordena cronologicamente a partir de Dezembro/2026 em diante
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([key, label]) => ({ key, label }));
  }, [rows]);

  const cidadesList = useMemo(
    () => Array.from(new Set(rows.map((r) => r.cidade.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [rows],
  );
  const gruposList = useMemo(
    () => Array.from(new Set(rows.map((r) => r.grupo.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [rows],
  );
  const motivosList = useMemo(
    () => Array.from(new Set(rows.map((r) => r.motivo_prejuizo.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [rows],
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (filterMonth) {
        const info = parseAnopDateInfo(r.horario_abertura);
        if (info.monthKey !== filterMonth) return false;
      }
      if (filterCidade && r.cidade.trim() !== filterCidade) return false;
      if (filterGrupo && r.grupo.trim() !== filterGrupo) return false;
      if (filterMotivo && r.motivo_prejuizo.trim() !== filterMotivo) return false;
      const d = drafts[r.id] || {
        responsabilidade: r.responsabilidade || '',
        nota_rede_externa: r.nota_rede_externa || '',
        acao: r.acao || '',
        analise_at_bkb: r.analise_at_bkb || '',
        nota_at_bkb: r.nota_at_bkb || '',
      };
      if (filterPendencia === 'sem_resp' && d.responsabilidade.trim() !== '') return false;
      if (filterPendencia === 'sem_acao' && d.acao.trim() !== '') return false;
      if (q) {
        const hay = [
          r.titulo_evento,
          r.referencia,
          r.designacao,
          r.cidade,
          r.grupo,
          r.motivo_prejuizo,
          r.status,
          r.causa,
          d.responsabilidade,
          d.nota_rede_externa,
          d.acao,
          d.analise_at_bkb,
          d.nota_at_bkb,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'ral_desc') return (b.impacto_ral - a.impacto_ral) || (b.impacto_rec - a.impacto_rec);
      if (sortBy === 'ral_asc') return (a.impacto_ral - b.impacto_ral) || (a.impacto_rec - b.impacto_rec);
      if (sortBy === 'rec_desc') return (b.impacto_rec - a.impacto_rec) || (b.impacto_ral - a.impacto_ral);
      if (sortBy === 'rec_asc') return (a.impacto_rec - b.impacto_rec) || (a.impacto_ral - b.impacto_ral);
      if (sortBy === 'total_desc') {
        return (b.impacto_ral + b.impacto_rec) - (a.impacto_ral + a.impacto_rec);
      }
      const ta = parseAnopDateInfo(a.horario_abertura).ts;
      const tb = parseAnopDateInfo(b.horario_abertura).ts;
      if (sortBy === 'date_asc') return (ta - tb) || (a.id - b.id);
      return (tb - ta) || (b.id - a.id);
    });

    return list;
  }, [rows, drafts, search, filterMonth, filterCidade, filterGrupo, filterMotivo, filterPendencia, sortBy]);

  const summary = useMemo(() => {
    let totalRec = 0;
    let totalRal = 0;
    let semResp = 0;
    let semAcao = 0;
    for (const r of filteredRows) {
      totalRec += r.impacto_rec || 0;
      totalRal += r.impacto_ral || 0;
      const d = drafts[r.id] || { responsabilidade: r.responsabilidade, acao: r.acao };
      if (!d.responsabilidade.trim()) semResp += 1;
      if (!d.acao.trim()) semAcao += 1;
    }
    return {
      total: filteredRows.length,
      totalRec,
      totalRal,
      semResp,
      semAcao,
    };
  }, [filteredRows, drafts]);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 border-b border-white/10 pb-3 flex-wrap">
        <button
          type="button"
          onClick={() => setAnopSubTab('base')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            anopSubTab === 'base'
              ? 'bg-red-500/15 text-red-400 border border-red-500/30'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04] border border-transparent'
          }`}
        >
          <MessageSquareText className="w-4 h-4" />
          Base ANOP
        </button>
        <button
          type="button"
          onClick={() => setAnopSubTab('reincidencias')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            anopSubTab === 'reincidencias'
              ? 'bg-red-500/15 text-red-400 border border-red-500/30'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04] border border-transparent'
          }`}
        >
          <Repeat className="w-4 h-4" />
          Reincidências (REC)
        </button>
        <button
          type="button"
          onClick={() => setAnopSubTab('ia')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            anopSubTab === 'ia'
              ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04] border border-transparent'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          IA
        </button>
        <button
          type="button"
          onClick={() => setAnopSubTab('bfm_x_rec')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            anopSubTab === 'bfm_x_rec'
              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04] border border-transparent'
          }`}
        >
          <Wrench className="w-4 h-4" />
          BFM x REC
        </button>
      </div>

      {anopSubTab === 'reincidencias' ? (
        <AnopReincidenciasTab />
      ) : anopSubTab === 'ia' ? (
        <AnopIaTab />
      ) : anopSubTab === 'bfm_x_rec' ? (
        <AnopBfmRecTab />
      ) : (
        <>
      <input
        ref={txtFileRef}
        type="file"
        accept=".zip,.txt,.md,application/zip,text/plain"
        className="hidden"
        onChange={(e) => {
          handleTxtFile(e.target.files?.[0] || null);
          e.target.value = '';
        }}
      />

      {feedback && (
        <div
          className={`flex items-center gap-3 px-4 py-3 rounded-xl border text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-red-500/10 border-red-500/30 text-red-300'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span className="flex-1">{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs opacity-70 hover:opacity-100 cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {/* KPIs de Análise ANOP */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Card className="p-4 border-l-4 border-l-red-500">
          <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
            Eventos ANOP
          </div>
          <div className="text-2xl font-extrabold text-white mt-1 tabular-nums">{summary.total}</div>
          <div className="text-[11px] text-neutral-400 mt-0.5">{rows.length} registros no total</div>
        </Card>
        <Card className="p-4 border-l-4 border-l-sky-500">
          <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
            Impacto Acumulado
          </div>
          <div className="text-2xl font-extrabold text-sky-400 mt-1 tabular-nums">
            REC {summary.totalRec} · RAL {summary.totalRal}
          </div>
          <div className="text-[11px] text-neutral-400 mt-0.5">Soma dos eventos filtrados</div>
        </Card>
        <Card className="p-4 border-l-4 border-l-amber-500">
          <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
            Sem Análise Rede Externa
          </div>
          <div className="text-2xl font-extrabold text-amber-400 mt-1 tabular-nums">{summary.semResp}</div>
          <div className="text-[11px] text-neutral-400 mt-0.5">Aguardando preenchimento</div>
        </Card>
        <Card className="p-4 border-l-4 border-l-emerald-500">
          <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
            Sem Ação
          </div>
          <div className="text-2xl font-extrabold text-emerald-400 mt-1 tabular-nums">{summary.semAcao}</div>
          <div className="text-[11px] text-neutral-400 mt-0.5">Aguardando definição</div>
        </Card>
      </div>

      {/* Coletor de Conversa WhatsApp */}
      {canImport && (
        <Card className="p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
                <MessageSquareText className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">
                  Importar Conversa do WhatsApp (COP REDE INFORMA)
                </h3>
                <p className="text-xs text-neutral-400">
                  Cole mensagens abaixo ou envie o arquivo .zip / .txt exportado do WhatsApp. Mensagens com a mesma Referência atualizam o registro preservando Análises, Notas e Ação.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                disabled={importing}
                onClick={() => txtFileRef.current?.click()}
                className="text-xs border-white/10"
              >
                <FileText className="w-3.5 h-3.5 mr-1.5" />
                Enviar .zip / .txt
              </Button>
              <Button
                onClick={() => handleImport()}
                disabled={importing || !rawText.trim()}
                className="text-xs bg-emerald-600 hover:bg-emerald-500 text-white"
              >
                {importing ? (
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5 mr-1.5" />
                )}
                {importing ? 'Processando...' : 'Processar Conversa'}
              </Button>
            </div>
          </div>

          <textarea
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            rows={5}
            placeholder="Cole aqui as mensagens do WhatsApp no padrão COP REDE INFORMA:..."
            className="w-full rounded-xl bg-[#0B0F19] border border-white/10 px-3.5 py-2.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50 font-mono"
          />
        </Card>
      )}

      {/* Filtros e Exportação */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar referência, designação, status, análise ou ação..."
            className="pl-10"
          />
        </div>
        <Select value={filterMonth} onChange={(e) => setFilterMonth(e.target.value)} className="max-w-[170px]">
          <option value="">Todos os meses</option>
          {monthsList.map((m) => (
            <option key={m.key} value={m.key}>{m.label}</option>
          ))}
        </Select>
        <Select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as AnopSortBy)}
          className="max-w-[230px]"
        >
          <option value="date_desc">Data: Mais recente → Antiga</option>
          <option value="date_asc">Data: Mais antiga → Recente</option>
          <option value="ral_desc">RAL: Maior → Menor</option>
          <option value="ral_asc">RAL: Menor → Maior</option>
          <option value="rec_desc">REC: Maior → Menor</option>
          <option value="rec_asc">REC: Menor → Maior</option>
          <option value="total_desc">Total (RAL+REC): Maior → Menor</option>
        </Select>
        <Select value={filterCidade} onChange={(e) => setFilterCidade(e.target.value)} className="max-w-[150px]">
          <option value="">Todas Cidades</option>
          {cidadesList.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </Select>
        <Select value={filterGrupo} onChange={(e) => setFilterGrupo(e.target.value)} className="max-w-[170px]">
          <option value="">Todos Grupos</option>
          {gruposList.map((g) => (
            <option key={g} value={g}>{g}</option>
          ))}
        </Select>
        <Select value={filterMotivo} onChange={(e) => setFilterMotivo(e.target.value)} className="max-w-[170px]">
          <option value="">Todos Motivos</option>
          {motivosList.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </Select>
        <Select
          value={filterPendencia}
          onChange={(e) => setFilterPendencia(e.target.value as 'all' | 'sem_resp' | 'sem_acao')}
          className="max-w-[180px]"
        >
          <option value="all">Todas análises</option>
          <option value="sem_resp">Sem Análise Rede Externa</option>
          <option value="sem_acao">Sem Ação</option>
        </Select>
        <Button variant="outline" onClick={loadRows} disabled={loading} className="text-xs border-white/10">
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
          Atualizar
        </Button>
        <Button
          variant="outline"
          onClick={() => { window.location.href = '/api/relatorio/anop/export'; }}
          className="text-xs border-white/10 hover:border-emerald-500/40"
        >
          <Download className="w-3.5 h-3.5 mr-1.5 text-emerald-400" />
          Exportar CSV
        </Button>
      </div>

      {/* Planilha ANOP para consulta e análise */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-white/[0.04] border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-300">
                <th className="py-3 px-3 whitespace-nowrap">Ticket</th>
                <th
                  className="py-3 px-3 text-center whitespace-nowrap cursor-pointer select-none hover:text-white"
                  onClick={() => setSortBy((prev) => (prev === 'ral_desc' ? 'ral_asc' : 'ral_desc'))}
                  title="Ordenar por RAL (Maior ↔ Menor)"
                >
                  <span className="inline-flex items-center gap-1">
                    RAL
                    {sortBy === 'ral_desc' ? <ArrowDown className="w-3 h-3 text-red-400" /> : sortBy === 'ral_asc' ? <ArrowUp className="w-3 h-3 text-red-400" /> : <ArrowUpDown className="w-3 h-3 opacity-50" />}
                  </span>
                </th>
                <th
                  className="py-3 px-3 text-center whitespace-nowrap cursor-pointer select-none hover:text-white"
                  onClick={() => setSortBy((prev) => (prev === 'rec_desc' ? 'rec_asc' : 'rec_desc'))}
                  title="Ordenar por REC (Maior ↔ Menor)"
                >
                  <span className="inline-flex items-center gap-1">
                    REC
                    {sortBy === 'rec_desc' ? <ArrowDown className="w-3 h-3 text-sky-400" /> : sortBy === 'rec_asc' ? <ArrowUp className="w-3 h-3 text-sky-400" /> : <ArrowUpDown className="w-3 h-3 opacity-50" />}
                  </span>
                </th>
                <th
                  className="py-3 px-3 whitespace-nowrap cursor-pointer select-none hover:text-white"
                  onClick={() => setSortBy((prev) => (prev === 'date_desc' ? 'date_asc' : 'date_desc'))}
                  title="Ordenar por Data (Mais recente ↔ Mais antiga)"
                >
                  <span className="inline-flex items-center gap-1">
                    Horário e data
                    {sortBy === 'date_desc' ? <ArrowDown className="w-3 h-3 text-emerald-400" /> : sortBy === 'date_asc' ? <ArrowUp className="w-3 h-3 text-emerald-400" /> : <ArrowUpDown className="w-3 h-3 opacity-50" />}
                  </span>
                </th>
                <th className="py-3 px-3 whitespace-nowrap">Cidade</th>
                <th className="py-3 px-3 w-[230px] max-w-[230px]">STATUS</th>
                <th className="py-3 px-3 min-w-[220px] bg-amber-500/10 text-amber-300 whitespace-nowrap">Análise da Rede Externa</th>
                <th className="py-3 px-3 min-w-[185px] bg-sky-500/10 text-sky-300 whitespace-nowrap">Ação</th>
                <th className="py-3 px-3 min-w-[215px] bg-purple-500/10 text-purple-300 whitespace-nowrap">Análise AT/BKB</th>
                {canDelete && <th className="py-3 px-2 text-center">Rem.</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {loading ? (
                <tr>
                  <td colSpan={canDelete ? 10 : 9} className="py-10 text-center text-slate-400">
                    <Loader2 className="w-5 h-5 animate-spin inline mr-2" />
                    Carregando planilha ANOP...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={canDelete ? 10 : 9} className="py-10 text-center text-slate-400">
                    Nenhum registro ANOP encontrado. Cole uma conversa do WhatsApp ou envie o .zip/.txt acima para iniciar a planilha.
                  </td>
                </tr>
              ) : (
                filteredRows.map((r) => {
                  const d = drafts[r.id] || {
                    responsabilidade: r.responsabilidade || '',
                    nota_rede_externa: r.nota_rede_externa || '',
                    acao: r.acao || '',
                    analise_at_bkb: r.analise_at_bkb || '',
                    nota_at_bkb: r.nota_at_bkb || '',
                  };
                  const isSaving = savingId === r.id;
                  const isSaved = savedId === r.id;
                  const hasNotaExt = Boolean(d.nota_rede_externa.trim());
                  const hasNotaAt = Boolean(d.nota_at_bkb.trim());

                  return (
                    <tr key={r.id} className="hover:bg-white/[0.02] align-middle h-11">
                      <td className="py-2 px-3 whitespace-nowrap font-mono font-semibold text-amber-300" title={r.designacao || ''}>
                        {(() => {
                          const sirDigits = extractSirTicketNumber(r.referencia || '');
                          return (
                            <div className="inline-flex items-center gap-1.5">
                              <span>{r.referencia || '-'}</span>
                              {sirDigits && (
                                <button
                                  type="button"
                                  onClick={() => handleCopySirTicket(r.id, r.referencia || '')}
                                  title={`Copiar apenas o número para consulta no SIR: ${sirDigits}`}
                                  className="p-1 rounded-md hover:bg-white/10 text-slate-400 hover:text-emerald-300 transition cursor-pointer shrink-0"
                                >
                                  {copiedTicketId === r.id ? (
                                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-400">
                                      <Check className="w-3.5 h-3.5" />
                                      {sirDigits}
                                    </span>
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="py-2 px-3 text-center font-mono font-bold text-red-300 tabular-nums">
                        {r.impacto_ral}
                      </td>
                      <td className="py-2 px-3 text-center font-mono font-bold text-sky-300 tabular-nums">
                        {r.impacto_rec}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap text-slate-300">
                        {r.horario_abertura || '-'}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap font-bold text-white">
                        {r.cidade || '-'}
                      </td>
                      <td className="py-2 px-3 max-w-[230px]">
                        <button
                          type="button"
                          onClick={() => r.status && setStatusModal({ ticket: r.referencia || `#${r.id}`, status: r.status })}
                          title={r.status || '-'}
                          className="block w-full truncate text-left text-slate-200 hover:text-white cursor-pointer"
                        >
                          {r.status || '-'}
                        </button>
                      </td>
                      <td className="py-1.5 px-2.5 bg-amber-500/[0.04]">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            disabled={!canEdit}
                            value={d.responsabilidade}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [r.id]: { ...d, responsabilidade: e.target.value },
                              }))
                            }
                            onBlur={() => saveRowFields(r)}
                            placeholder="Análise rede externa..."
                            className="w-full rounded-lg bg-[#0B0F19] border border-white/15 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400/60 disabled:opacity-60"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setNoteModal({
                                row: r,
                                field: 'nota_rede_externa',
                                title: `Nota — Análise da Rede Externa (${r.referencia || `#${r.id}`})`,
                                value: d.nota_rede_externa,
                              })
                            }
                            title={hasNotaExt ? `Nota: ${d.nota_rede_externa}` : 'Incluir nota'}
                            className={`p-1.5 rounded-lg border shrink-0 transition cursor-pointer ${
                              hasNotaExt
                                ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                                : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-amber-300 hover:border-amber-400/30'
                            }`}
                          >
                            <StickyNote className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                      <td className="py-1.5 px-2.5 bg-sky-500/[0.04]">
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={d.acao}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [r.id]: { ...d, acao: e.target.value },
                            }))
                          }
                          onBlur={() => saveRowFields(r)}
                          placeholder="Definir ação..."
                          className="w-full rounded-lg bg-[#0B0F19] border border-white/15 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60 disabled:opacity-60"
                        />
                      </td>
                      <td className="py-1.5 px-2.5 bg-purple-500/[0.04]">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            disabled={!canEdit}
                            value={d.analise_at_bkb}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [r.id]: { ...d, analise_at_bkb: e.target.value },
                              }))
                            }
                            onBlur={() => saveRowFields(r)}
                            placeholder="Análise AT/BKB..."
                            className="w-full rounded-lg bg-[#0B0F19] border border-white/15 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-400/60 disabled:opacity-60"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setNoteModal({
                                row: r,
                                field: 'nota_at_bkb',
                                title: `Nota — Análise AT/BKB (${r.referencia || `#${r.id}`})`,
                                value: d.nota_at_bkb,
                              })
                            }
                            title={hasNotaAt ? `Nota: ${d.nota_at_bkb}` : 'Incluir nota'}
                            className={`p-1.5 rounded-lg border shrink-0 transition cursor-pointer ${
                              hasNotaAt
                                ? 'bg-purple-500/20 border-purple-400/50 text-purple-300'
                                : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-purple-300 hover:border-purple-400/30'
                            }`}
                          >
                            <StickyNote className="w-3.5 h-3.5" />
                          </button>
                          {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400 shrink-0" />}
                          {!isSaving && isSaved && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                        </div>
                      </td>
                      {canDelete && (
                        <td className="py-2.5 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleDelete(r)}
                            disabled={deletingId === r.id}
                            className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15 transition cursor-pointer disabled:opacity-50"
                            title="Remover linha"
                          >
                            {deletingId === r.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {noteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0F1422] border border-white/15 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <StickyNote className="w-4 h-4 text-amber-400" />
                {noteModal.title}
              </h4>
              <button
                type="button"
                onClick={() => setNoteModal(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={5}
              disabled={!canEdit}
              value={noteModal.value}
              onChange={(e) => setNoteModal((prev) => (prev ? { ...prev, value: e.target.value } : null))}
              placeholder="Escreva a nota detalhada aqui..."
              className="w-full rounded-xl bg-[#0B0F19] border border-white/15 px-3 py-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400/60"
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setNoteModal(null)} className="text-xs border-white/10">
                Fechar
              </Button>
              {canEdit && (
                <Button
                  onClick={async () => {
                    const target = noteModal;
                    const curr = drafts[target.row.id] || {
                      responsabilidade: target.row.responsabilidade || '',
                      nota_rede_externa: target.row.nota_rede_externa || '',
                      acao: target.row.acao || '',
                      analise_at_bkb: target.row.analise_at_bkb || '',
                      nota_at_bkb: target.row.nota_at_bkb || '',
                    };
                    const updated = { ...curr, [target.field]: target.value };
                    setDrafts((prev) => ({ ...prev, [target.row.id]: updated }));
                    setNoteModal(null);
                    await saveRowFields(target.row, updated);
                  }}
                  className="text-xs bg-emerald-600 hover:bg-emerald-500 text-white"
                >
                  Salvar Nota
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {statusModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#0F1422] border border-white/15 p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <h4 className="text-sm font-bold text-white">STATUS Completo — {statusModal.ticket}</h4>
              <button
                type="button"
                onClick={() => setStatusModal(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap bg-[#0B0F19] border border-white/10 rounded-xl p-3">
              {statusModal.status}
            </p>
            <div className="flex justify-end">
              <Button variant="outline" onClick={() => setStatusModal(null)} className="text-xs border-white/10">
                Fechar
              </Button>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}

interface ReincidenciaItem {
  trecho: string;
  reincidencias: number;
  causas: { causa: string; qtd: number }[];
  causas_text: string;
  subclusters: string;
  logradouro: string;
  chamados: string[];
  primeira_data: string;
  ultima_data: string;
}

interface ReincidenciasResponse {
  items: ReincidenciaItem[];
  causas_options: string[];
  total_recs_period: number;
  total_trechos: number;
}

function AnopReincidenciasTab() {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [data, setData] = useState<ReincidenciasResponse | null>(null);

  const [period, setPeriod] = useState<'12m' | '6m' | '3m' | 'current' | 'all' | 'custom'>('12m');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [causaFilter, setCausaFilter] = useState('');
  const [minReps, setMinReps] = useState('2');
  const [expandedTrecho, setExpandedTrecho] = useState<string | null>(null);

  function loadReincidencias() {
    setLoading(true);
    setErrorMsg(null);
    api
      .get<ReincidenciasResponse>('/api/relatorio/anop/reincidencias', {
        period,
        date_from: period === 'custom' && dateFrom ? dateFrom : undefined,
        date_to: period === 'custom' && dateTo ? dateTo : undefined,
        search: search.trim() || undefined,
        causa: causaFilter || undefined,
        min_reps: minReps,
      })
      .then(setData)
      .catch((err) => {
        setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao carregar reincidências de REC.');
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    const t = setTimeout(loadReincidencias, search ? 280 : 0);
    return () => clearTimeout(t);
  }, [period, dateFrom, dateTo, search, causaFilter, minReps]);

  function handleExportCsv() {
    const q = new URLSearchParams();
    q.set('period', period);
    if (period === 'custom' && dateFrom) q.set('date_from', dateFrom);
    if (period === 'custom' && dateTo) q.set('date_to', dateTo);
    if (search.trim()) q.set('search', search.trim());
    if (causaFilter) q.set('causa', causaFilter);
    q.set('min_reps', minReps);
    window.location.href = `/api/relatorio/anop/reincidencias/export?${q.toString()}`;
  }

  const items = data?.items || [];
  const topTrecho = items[0] || null;

  return (
    <div className="space-y-4">
      {/* Filtros do Modo Reincidência */}
      <Card className="p-4 bg-[#0F1422] border-white/10 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Flame className="w-4 h-4 text-red-400" />
              Modo Reincidência — Base REC do Buscador (por Trecho)
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Identifica os trechos (ex.: RJO/IP/39568) que mais repetiram no período selecionado e suas respectivas causas.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={loadReincidencias}
              className="border-white/10 text-slate-200 text-xs"
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Atualizar
            </Button>
            <Button
              onClick={handleExportCsv}
              className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5 mr-1.5" /> Exportar (.csv)
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label className="text-[11px] font-semibold text-slate-400 block mb-1">Período</label>
            <Select
              value={period}
              onChange={(e) => setPeriod(e.target.value as any)}
              className="bg-[#090D16] border-white/10 text-slate-100 text-xs"
            >
              <option value="12m">Último 1 Ano (12 meses)</option>
              <option value="6m">Últimos 6 Meses</option>
              <option value="3m">Últimos 3 Meses</option>
              <option value="current">Mês Corrente</option>
              <option value="all">Todo o Histórico</option>
              <option value="custom">Período Personalizado</option>
            </Select>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-400 block mb-1">Causa</label>
            <Select
              value={causaFilter}
              onChange={(e) => setCausaFilter(e.target.value)}
              className="bg-[#090D16] border-white/10 text-slate-100 text-xs"
            >
              <option value="">Todas as Causas</option>
              {(data?.causas_options || []).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-400 block mb-1">Mín. Repetições</label>
            <Select
              value={minReps}
              onChange={(e) => setMinReps(e.target.value)}
              className="bg-[#090D16] border-white/10 text-slate-100 text-xs"
            >
              <option value="2">2 ou mais vezes</option>
              <option value="3">3 ou mais vezes</option>
              <option value="5">5 ou mais vezes</option>
              <option value="10">10 ou mais vezes</option>
              <option value="1">Todas (1+)</option>
            </Select>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-400 block mb-1">Buscar Trecho / Causa</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Ex: RJO/IP/39568, curto circuito..."
                className="pl-8 bg-[#090D16] border-white/10 text-slate-100 text-xs"
              />
            </div>
          </div>
        </div>

        {period === 'custom' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="text-[11px] font-semibold text-slate-400 block mb-1">Data Inicial</label>
              <Input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="bg-[#090D16] border-white/10 text-slate-100 text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-400 block mb-1">Data Final</label>
              <Input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="bg-[#090D16] border-white/10 text-slate-100 text-xs"
              />
            </div>
          </div>
        )}
      </Card>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card className="p-4 bg-[#0F1422] border-white/10">
          <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Trechos Reincidentes</div>
          <div className="text-2xl font-extrabold text-white font-mono mt-1">{data?.total_trechos ?? 0}</div>
        </Card>
        <Card className="p-4 bg-[#0F1422] border-white/10">
          <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">RECs no Período</div>
          <div className="text-2xl font-extrabold text-sky-300 font-mono mt-1">{data?.total_recs_period ?? 0}</div>
        </Card>
        <Card className="p-4 bg-[#0F1422] border-red-500/30">
          <div className="text-[10px] uppercase tracking-wider text-red-300 font-bold">Maior Reincidência</div>
          <div className="text-lg font-extrabold text-red-400 font-mono mt-1 truncate" title={topTrecho?.trecho || ''}>
            {topTrecho ? `${topTrecho.trecho} · ${topTrecho.reincidencias}x` : '-'}
          </div>
        </Card>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {errorMsg}
        </div>
      )}

      {/* Tabela de Reincidências */}
      <Card className="overflow-hidden bg-[#0F1422] border-white/10">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-white/[0.04] text-slate-300 border-b border-white/10">
                <th className="py-2.5 px-3 font-bold text-center w-[48px]">#</th>
                <th className="py-2.5 px-3 font-bold w-[170px]">Trecho</th>
                <th className="py-2.5 px-3 font-bold text-center w-[105px]">Repetições</th>
                <th className="py-2.5 px-3 font-bold w-[260px]">Causas Identificadas</th>
                <th className="py-2.5 px-3 font-bold w-[140px]">SubCluster</th>
                <th className="py-2.5 px-3 font-bold w-[220px]">Logradouro</th>
                <th className="py-2.5 px-3 font-bold text-center w-[175px]">1ª → Última</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Analisando base de RECs do Buscador...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Nenhuma reincidência encontrada para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                items.map((it, idx) => {
                  const isExpanded = expandedTrecho === it.trecho;
                  const topCausa = it.causas[0];
                  const extraCausas = Math.max(0, it.causas.length - 1);
                  return (
                    <>
                      <tr
                        key={it.trecho}
                        onClick={() => setExpandedTrecho(isExpanded ? null : it.trecho)}
                        className="hover:bg-white/[0.03] cursor-pointer transition-colors align-middle h-11"
                        title="Clique para ver todas as causas e RECs"
                      >
                        <td className="py-2 px-3 text-center font-mono text-slate-400 whitespace-nowrap">{idx + 1}</td>
                        <td className="py-2 px-3 font-mono font-bold text-white whitespace-nowrap max-w-[170px] truncate">
                          {it.trecho}
                        </td>
                        <td className="py-2 px-3 text-center whitespace-nowrap">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold font-mono bg-red-500/20 text-red-300 border border-red-500/40">
                            {it.reincidencias}x
                          </span>
                        </td>
                        <td className="py-2 px-3 max-w-[260px] whitespace-nowrap">
                          {topCausa ? (
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-200 border border-amber-500/30 text-[11px] truncate max-w-[195px]"
                                title={it.causas.map((c) => `${c.causa} (${c.qtd})`).join(', ')}
                              >
                                <span className="truncate">{topCausa.causa}</span>
                                <strong className="text-amber-100 shrink-0">({topCausa.qtd})</strong>
                              </span>
                              {extraCausas > 0 && (
                                <span className="text-[10px] font-bold text-slate-300 bg-white/[0.06] border border-white/10 px-1.5 py-0.5 rounded shrink-0">
                                  +{extraCausas}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-500">-</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-slate-300 whitespace-nowrap max-w-[140px] truncate" title={it.subclusters}>
                          {it.subclusters}
                        </td>
                        <td className="py-2 px-3 text-slate-400 whitespace-nowrap max-w-[220px] truncate" title={it.logradouro}>
                          {it.logradouro}
                        </td>
                        <td className="py-2 px-3 text-center font-mono text-slate-300 whitespace-nowrap">
                          {it.primeira_data} → {it.ultima_data}
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr key={`${it.trecho}-details`} className="bg-white/[0.02]">
                          <td colSpan={7} className="px-4 py-3 space-y-2">
                            <div className="flex flex-wrap gap-1.5 items-center">
                              <span className="text-[11px] font-bold text-slate-400 mr-1">Todas as causas:</span>
                              {it.causas.map((c) => (
                                <span
                                  key={c.causa}
                                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-amber-500/15 text-amber-200 border border-amber-500/30 text-[11px]"
                                >
                                  <span>{c.causa}</span>
                                  <strong className="text-amber-100">({c.qtd})</strong>
                                </span>
                              ))}
                            </div>
                            {it.chamados.length > 0 && (
                              <div className="text-[11px] text-sky-300">
                                <strong className="text-slate-400 mr-1">RECs:</strong>
                                {it.chamados.join(', ')}
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

interface IaProposal {
  id: string;
  priority: 'Crítica' | 'Alta' | 'Média' | 'Baixa' | string;
  category: string;
  title: string;
  insight: string;
  recommendation: string;
}

interface IaCauseTrend {
  causa: string;
  total: number;
  recent: number;
  previous: number;
  delta: number;
  pct_change: number;
  trend: 'alta' | 'queda' | 'estavel' | string;
  top_areas: { area: string; count: number }[];
  top_trechos: { trecho: string; count: number }[];
}

interface IaAreaComparison {
  area: string;
  total: number;
  recent: number;
  previous: number;
  delta: number;
  pct_change: number;
  preventivas_count: number;
  preventivas_km: number;
  top_causes: { causa: string; count: number }[];
}

interface IaSavedPlan {
  id: number;
  title: string;
  period: string;
  area_filter: string;
  rec_source_name: string;
  notes: string;
  summary: {
    total_recs?: number;
    total_areas?: number;
    total_causes?: number;
    total_trechos_reincidentes?: number;
    total_preventivas?: number;
    window_days?: number;
  };
  proposals: IaProposal[];
  reincidencias: { trecho: string; area: string; total: number; top_causa: string; causas?: { causa: string; qtd: number }[] }[];
  causes: IaCauseTrend[];
  created_by_name: string;
  created_at: string;
}

interface AnopIaResponse {
  ok: boolean;
  period: string;
  plans?: IaSavedPlan[];
  summary: {
    total_recs: number;
    total_areas: number;
    total_causes: number;
    total_trechos_reincidentes?: number;
    total_preventivas: number;
    anop_total: number;
    anop_pending: number;
    window_days: number;
    reference_date: string | null;
    rec_source_name?: string;
    rec_source_at?: string;
  };
  proposals: IaProposal[];
  cause_trends: IaCauseTrend[];
  area_comparison: IaAreaComparison[];
  top_trechos: { trecho: string; area: string; total: number; top_causa: string; causas?: { causa: string; qtd: number }[] }[];
  top_ofensores: { ofensor: string; count: number }[];
  available_areas: string[];
}

function escapePdfHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function exportIaPlanPdf(opts: {
  title: string;
  subtitle: string;
  proposals: IaProposal[];
  trechos: { trecho: string; area: string; total: number; top_causa: string }[];
  causes: IaCauseTrend[];
}) {
  const win = window.open('', '_blank', 'width=1024,height=780');
  if (!win) {
    alert('Permita pop-ups no navegador para gerar o PDF do plano.');
    return;
  }
  const propRows = opts.proposals
    .map(
      (p, idx) => `
      <div class="card">
        <div class="badge-row">
          <span class="badge">${escapePdfHtml(p.priority)}</span>
          <span class="cat">${escapePdfHtml(p.category)}</span>
        </div>
        <h4>${idx + 1}. ${escapePdfHtml(p.title)}</h4>
        <p>${escapePdfHtml(p.insight)}</p>
        <div class="rec"><strong>Ação sugerida:</strong> ${escapePdfHtml(p.recommendation)}</div>
      </div>`,
    )
    .join('');

  const trechoRows = opts.trechos
    .slice(0, 12)
    .map(
      (t) => `
      <tr>
        <td>${escapePdfHtml(t.trecho)}</td>
        <td>${escapePdfHtml(t.area)}</td>
        <td style="text-align:center;font-weight:700">${t.total}x</td>
        <td>${escapePdfHtml(t.top_causa)}</td>
      </tr>`,
    )
    .join('');

  const causeRows = opts.causes
    .slice(0, 12)
    .map(
      (c) => `
      <tr>
        <td>${escapePdfHtml(c.causa)}</td>
        <td style="text-align:right">${c.total}</td>
        <td style="text-align:right">${c.previous}</td>
        <td style="text-align:right">${c.recent}</td>
        <td style="text-align:right">${c.pct_change > 0 ? '+' : ''}${c.pct_change}%</td>
      </tr>`,
    )
    .join('');

  win.document.write(`<!doctype html>
  <html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <title>${escapePdfHtml(opts.title)}</title>
    <style>
      body { font-family: Arial, sans-serif; color: #111827; margin: 24px; font-size: 12px; }
      h1 { font-size: 18px; margin: 0 0 4px; }
      .sub { color: #4b5563; margin-bottom: 18px; font-size: 11px; }
      h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .04em; color: #1f2937; border-bottom: 2px solid #dc2626; padding-bottom: 4px; margin: 18px 0 10px; }
      .card { border: 1px solid #d1d5db; border-radius: 8px; padding: 10px 12px; margin-bottom: 10px; page-break-inside: avoid; }
      .badge-row { display: flex; gap: 8px; margin-bottom: 4px; }
      .badge { background: #fee2e2; color: #991b1b; padding: 2px 6px; border-radius: 4px; font-weight: 700; font-size: 10px; }
      .cat { background: #f3f4f6; color: #374151; padding: 2px 6px; border-radius: 4px; font-size: 10px; }
      h4 { margin: 4px 0; font-size: 13px; }
      p { margin: 4px 0 6px; line-height: 1.45; }
      .rec { background: #ecfdf5; border-left: 3px solid #10b981; padding: 6px 8px; font-size: 11px; }
      table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 11px; }
      th, td { border: 1px solid #e5e7eb; padding: 6px 8px; text-align: left; }
      th { background: #f9fafb; font-weight: 700; }
      @media print { body { margin: 12px; } }
    </style>
  </head>
  <body>
    <h1>${escapePdfHtml(opts.title)}</h1>
    <div class="sub">${escapePdfHtml(opts.subtitle)}</div>
    <h2>Propostas de Melhoria & Plano de Ação</h2>
    ${propRows || '<p>Nenhuma proposta registrada.</p>'}
    <h2>Principais Trechos Reincidentes (Base REC)</h2>
    <table>
      <thead><tr><th>Trecho</th><th>Área</th><th>Repetições</th><th>Causa Principal</th></tr></thead>
      <tbody>${trechoRows || '<tr><td colspan="4">Sem dados</td></tr>'}</tbody>
    </table>
    <h2>Tendência por Causa</h2>
    <table>
      <thead><tr><th>Causa</th><th style="text-align:right">Total</th><th style="text-align:right">Ant.</th><th style="text-align:right">Rec.</th><th style="text-align:right">Var.</th></tr></thead>
      <tbody>${causeRows || '<tr><td colspan="5">Sem dados</td></tr>'}</tbody>
    </table>
    <script>window.onload = function() { window.print(); };</script>
  </body>
  </html>`);
  win.document.close();
}

function AnopIaTab() {
  const { user } = useAuth();
  const canCreatePlan = hasPermission(user, 'relatorio.edit') || hasPermission(user, 'relatorio.create');
  const canDeletePlan = hasPermission(user, 'relatorio.delete');

  const [period, setPeriod] = useState<'3m' | '6m' | '12m' | 'all'>('12m');
  const [areaFilter, setAreaFilter] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);
  const [data, setData] = useState<AnopIaResponse | null>(null);
  const [plans, setPlans] = useState<IaSavedPlan[]>([]);
  const [selectedPlan, setSelectedPlan] = useState<IaSavedPlan | null>(null);
  const [planTitleInput, setPlanTitleInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const fetchAnalysis = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await api.get<AnopIaResponse>('/api/relatorio/anop/ia', {
        period,
        area: areaFilter || undefined,
      });
      setData(res);
      setPlans(res.plans || []);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao executar análise de IA na base REC.');
    } finally {
      setLoading(false);
    }
  }, [period, areaFilter]);

  useEffect(() => {
    fetchAnalysis();
  }, [fetchAnalysis]);

  async function handleSavePlan() {
    if (!canCreatePlan || savingPlan) return;
    setSavingPlan(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await api.post<{ ok: boolean; plan: IaSavedPlan; plans: IaSavedPlan[] }>(
        '/api/relatorio/anop/ia/plans',
        {
          period,
          area: areaFilter,
          title: planTitleInput.trim() || undefined,
        },
      );
      if (res?.plans) setPlans(res.plans);
      if (res?.plan) setSelectedPlan(res.plan);
      setPlanTitleInput('');
      setSuccessMsg(`Plano "${res.plan?.title}" gerado e guardado com sucesso!`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao gerar e guardar o plano.');
    } finally {
      setSavingPlan(false);
    }
  }

  async function handleDeletePlan(planId: number) {
    if (!canDeletePlan) return;
    if (!window.confirm('Remover este plano salvo?')) return;
    try {
      const res = await api.delete<{ ok: boolean; plans: IaSavedPlan[] }>(`/api/relatorio/anop/ia/plans/${planId}`);
      setPlans(res.plans || []);
      if (selectedPlan?.id === planId) setSelectedPlan(null);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao remover plano.');
    }
  }

  const activeProposals = selectedPlan ? selectedPlan.proposals : data?.proposals || [];
  const activeTrechos = selectedPlan ? selectedPlan.reincidencias : data?.top_trechos || [];
  const activeCauses = selectedPlan ? selectedPlan.causes : data?.cause_trends || [];

  const prioBadge = (priority: string) => {
    switch (priority) {
      case 'Crítica':
        return 'bg-red-500/20 text-red-300 border-red-500/40';
      case 'Alta':
        return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
      default:
        return 'bg-blue-500/20 text-blue-300 border-blue-500/40';
    }
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho e Filtros */}
      <Card className="p-4 bg-white/[0.02] border-white/10 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-purple-500/15 border border-purple-500/30 text-purple-300">
              <Brain className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                IA — Plano de Ação por Reincidências e Causas (Base REC)
              </h3>
              <p className="text-xs text-slate-400">
                Base utilizada:{' '}
                <strong className="text-slate-200">
                  {data?.summary?.rec_source_name || 'Relatório REC (Base de Dados)'}
                </strong>
                {data?.summary?.rec_source_at ? ` · Atualizada em ${data.summary.rec_source_at}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={period}
              onChange={(e) => {
                setSelectedPlan(null);
                setPeriod(e.target.value as '3m' | '6m' | '12m' | 'all');
              }}
              className="px-3 py-2 rounded-xl bg-slate-900/80 border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-purple-500/50"
            >
              <option value="3m">Últimos 3 meses</option>
              <option value="6m">Últimos 6 meses</option>
              <option value="12m">Último 1 ano (12 meses)</option>
              <option value="all">Todo o histórico</option>
            </select>

            <select
              value={areaFilter}
              onChange={(e) => {
                setSelectedPlan(null);
                setAreaFilter(e.target.value);
              }}
              className="px-3 py-2 rounded-xl bg-slate-900/80 border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-purple-500/50"
            >
              <option value="">Todas as Áreas</option>
              {(data?.available_areas || []).map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                setSelectedPlan(null);
                fetchAnalysis();
              }}
              disabled={loading}
              className="px-3.5 py-2 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 text-purple-200 border border-purple-500/30 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              Reanalisar
            </button>

            <button
              type="button"
              onClick={() =>
                exportIaPlanPdf({
                  title: selectedPlan ? selectedPlan.title : `Plano de Ação IA — Base REC (${areaFilter || 'Todas as Áreas'})`,
                  subtitle: selectedPlan
                    ? `Gerado em ${selectedPlan.created_at} por ${selectedPlan.created_by_name} · Base: ${selectedPlan.rec_source_name || 'REC'}`
                    : `Período: ${period} · Base: ${data?.summary?.rec_source_name || 'REC'}`,
                  proposals: activeProposals,
                  trechos: activeTrechos,
                  causes: activeCauses,
                })
              }
              disabled={!activeProposals.length}
              className="px-3.5 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-200 border border-red-500/30 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
            >
              <FileText className="w-3.5 h-3.5" />
              Gerar PDF
            </button>
          </div>
        </div>

        {canCreatePlan && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
            <Input
              value={planTitleInput}
              onChange={(e) => setPlanTitleInput(e.target.value)}
              placeholder="Nome opcional do plano (ex: Plano Fibra Quebrada Dez/26)..."
              className="flex-1 min-w-[240px] bg-[#0B0F19] border-white/10 text-xs"
            />
            <button
              type="button"
              onClick={handleSavePlan}
              disabled={savingPlan || loading}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
            >
              {savingPlan ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              {savingPlan ? 'Gerando e Guardando...' : 'Gerar e Guardar Plano'}
            </button>
          </div>
        )}
      </Card>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center justify-between">
          <span>{successMsg}</span>
          <button type="button" onClick={() => setSuccessMsg('')} className="text-[11px] opacity-75 hover:opacity-100 cursor-pointer">
            Fechar
          </button>
        </div>
      )}

      {/* Planos Guardados (logo após os filtros, mais atual no topo) */}
      <Card className="p-4 bg-white/[0.02] border-white/10 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
            <FileText className="w-3.5 h-3.5 text-emerald-400" />
            Planos Guardados ({plans.length}) — Mais Atual no Topo
          </h4>
          {selectedPlan && (
            <button
              type="button"
              onClick={() => setSelectedPlan(null)}
              className="text-xs font-semibold text-purple-300 hover:text-purple-200 underline cursor-pointer"
            >
              Voltar para Análise Atual ao Vivo
            </button>
          )}
        </div>

        {plans.length === 0 ? (
          <p className="text-xs text-slate-400">
            Nenhum plano guardado ainda. Clique em <strong>Gerar e Guardar Plano</strong> acima para salvar o histórico.
          </p>
        ) : (
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {plans.map((pl, idx) => {
              const isSelected = selectedPlan?.id === pl.id;
              return (
                <div
                  key={pl.id}
                  className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 transition-all ${
                    isSelected
                      ? 'bg-purple-500/15 border-purple-400/50'
                      : 'bg-[#0B0F19]/80 border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {idx === 0 && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                          Mais Atual
                        </span>
                      )}
                      <span className="text-xs font-bold text-white truncate">{pl.title}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {pl.created_at} · Por {pl.created_by_name || 'Operador'} · RECs: {pl.summary?.total_recs ?? 0} · Propostas: {pl.proposals?.length ?? 0}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedPlan(isSelected ? null : pl)}
                      className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-slate-200 border border-white/10 cursor-pointer"
                    >
                      {isSelected ? 'Visualizando' : 'Abrir'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportIaPlanPdf({
                          title: pl.title,
                          subtitle: `Gerado em ${pl.created_at} por ${pl.created_by_name} · Base: ${pl.rec_source_name || 'REC'}`,
                          proposals: pl.proposals || [],
                          trechos: pl.reincidencias || [],
                          causes: pl.causes || [],
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-xs font-semibold text-red-300 border border-red-500/30 flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      PDF
                    </button>
                    {canDeletePlan && (
                      <button
                        type="button"
                        onClick={() => handleDeletePlan(pl.id)}
                        title="Remover plano"
                        className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* KPIs */}
      {data && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <Card className="p-3.5 bg-white/[0.02] border-white/10">
            <div className="text-[11px] text-slate-400">RECs Analisadas</div>
            <div className="text-xl font-bold text-white mt-0.5">{data.summary.total_recs.toLocaleString('pt-BR')}</div>
          </Card>
          <Card className="p-3.5 bg-white/[0.02] border-white/10">
            <div className="text-[11px] text-slate-400">Trechos Reincidentes</div>
            <div className="text-xl font-bold text-red-300 mt-0.5">
              {(data.summary.total_trechos_reincidentes ?? 0).toLocaleString('pt-BR')}
            </div>
          </Card>
          <Card className="p-3.5 bg-white/[0.02] border-white/10">
            <div className="text-[11px] text-slate-400">Áreas / Causas</div>
            <div className="text-xl font-bold text-white mt-0.5">
              {data.summary.total_areas} / {data.summary.total_causes}
            </div>
          </Card>
          <Card className="p-3.5 bg-white/[0.02] border-white/10">
            <div className="text-[11px] text-slate-400">Preventivas Cruzadas</div>
            <div className="text-xl font-bold text-emerald-400 mt-0.5">{data.summary.total_preventivas}</div>
          </Card>
          <Card className="p-3.5 bg-white/[0.02] border-white/10">
            <div className="text-[11px] text-slate-400">Propostas do Plano</div>
            <div className="text-xl font-bold text-purple-300 mt-0.5">{activeProposals.length}</div>
          </Card>
        </div>
      )}

      {/* Propostas de Melhoria */}
      <div className="space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-purple-400" />
          {selectedPlan
            ? `Plano Selecionado: ${selectedPlan.title}`
            : 'Propostas de Melhoria & Ações Recomendadas (Reincidências + Causas)'}
        </h4>

        {loading && !data ? (
          <Card className="p-8 text-center text-slate-400 text-xs flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-purple-400" />
            Analisando base de RECs (Relatórios HFC, RAL e REC)...
          </Card>
        ) : activeProposals.length === 0 ? (
          <Card className="p-6 text-center text-slate-400 text-xs">
            Nenhuma proposta gerada para os filtros atuais. Carregue a base REC em Base de Dados ou amplie o período.
          </Card>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {activeProposals.map((p) => (
              <Card key={p.id} className="p-4 bg-white/[0.02] border-white/10 flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${prioBadge(p.priority)}`}>
                      Prioridade {p.priority}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white/[0.05] text-slate-300 border border-white/10">
                      {p.category}
                    </span>
                  </div>
                  <h5 className="text-sm font-bold text-white">{p.title}</h5>
                  <p className="text-xs text-slate-300 leading-relaxed">{p.insight}</p>
                </div>

                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-200 flex items-start gap-2">
                  <Wrench className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-400" />
                  <span>
                    <strong className="text-emerald-300">Ação sugerida:</strong> {p.recommendation}
                  </span>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Top Trechos Reincidentes + Tendências por Causa & Comparativo por Área */}
      {(activeTrechos.length > 0 || activeCauses.length > 0) && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <Card className="p-4 bg-white/[0.02] border-white/10">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-3">
              Trechos Mais Reincidentes na Base REC
            </h4>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-slate-400 text-left">
                    <th className="py-2 pr-2">Trecho</th>
                    <th className="py-2 px-2">Área</th>
                    <th className="py-2 px-2 text-center">Rep.</th>
                    <th className="py-2 pl-2">Principal Causa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {activeTrechos.map((t) => (
                    <tr key={t.trecho} className="hover:bg-white/[0.02]">
                      <td className="py-2 pr-2 font-mono font-bold text-white whitespace-nowrap">{t.trecho}</td>
                      <td className="py-2 px-2 text-slate-300 whitespace-nowrap">{t.area}</td>
                      <td className="py-2 px-2 text-center font-mono font-bold text-red-300">{t.total}x</td>
                      <td className="py-2 pl-2 text-amber-200 truncate max-w-[180px]" title={t.top_causa}>
                        {t.top_causa}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="p-4 bg-white/[0.02] border-white/10">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-3">
              Tendência por Causa (Base REC)
            </h4>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-slate-400 text-left">
                    <th className="py-2 pr-2">Causa</th>
                    <th className="py-2 px-2 text-right">Total</th>
                    <th className="py-2 px-2 text-right">Ant.</th>
                    <th className="py-2 px-2 text-right">Rec.</th>
                    <th className="py-2 pl-2 text-right">Variação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {activeCauses.map((ct) => (
                    <tr key={ct.causa} className="hover:bg-white/[0.02]">
                      <td className="py-2 pr-2 font-medium text-slate-200">{ct.causa}</td>
                      <td className="py-2 px-2 text-right font-mono text-white">{ct.total}</td>
                      <td className="py-2 px-2 text-right font-mono text-slate-400">{ct.previous}</td>
                      <td className="py-2 px-2 text-right font-mono text-slate-200">{ct.recent}</td>
                      <td className="py-2 pl-2 text-right font-mono">
                        <span
                          className={`inline-flex items-center gap-1 ${
                            ct.delta > 0 ? 'text-red-400' : ct.delta < 0 ? 'text-emerald-400' : 'text-slate-400'
                          }`}
                        >
                          {ct.delta > 0 ? (
                            <TrendingUp className="w-3 h-3" />
                          ) : ct.delta < 0 ? (
                            <TrendingDown className="w-3 h-3" />
                          ) : null}
                          {ct.pct_change > 0 ? '+' : ''}
                          {ct.pct_change}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

interface BfmRecMatchItem {
  rec_chamado: string;
  rec_trecho: string;
  rec_subcluster: string;
  rec_data: string;
  rec_dt_iso: string;
  rec_endereco: string;
  rec_causa: string;
  bfm_slot: string;
  bfm_data: string;
  bfm_endereco: string;
  bfm_cidade: string;
  bfm_area: string;
  bfm_gestor: string;
  bfm_tecnico: string;
  bfm_atividade: string;
  bfm_obs: string;
  diff_label: string;
  diff_hours: number;
  match_score: number;
}

interface BfmRecResponse {
  items: BfmRecMatchItem[];
  summary: {
    total_matches: number;
    unique_recs: number;
    unique_bfm_actions: number;
    bfm_rows_analyzed: number;
    rec_rows_analyzed: number;
    bfm_files_count: number;
    missing_cols_slots: string[];
    date_from: string;
  };
  available_areas: string[];
  available_causas: string[];
}

function AnopBfmRecTab() {
  const [data, setData] = useState<BfmRecResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dateFrom, setDateFrom] = useState('2026-09-01');
  const [dateTo, setDateTo] = useState('');
  const [area, setArea] = useState('');
  const [causa, setCausa] = useState('');
  const [search, setSearch] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.get<BfmRecResponse>('/api/relatorio/anop/bfm-x-rec', {
        date_from: dateFrom || '2026-09-01',
        date_to: dateTo,
        area,
        causa,
        search,
      });
      setData(res);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao cruzar bases BFM x REC.');
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, area, causa, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function handleExportCsv() {
    const params = new URLSearchParams();
    params.set('date_from', dateFrom || '2026-09-01');
    if (dateTo) params.set('date_to', dateTo);
    if (area) params.set('area', area);
    if (causa) params.set('causa', causa);
    if (search.trim()) params.set('search', search.trim());
    window.location.href = `/api/relatorio/anop/bfm-x-rec/export?${params.toString()}`;
  }

  const summary = data?.summary;
  const items = data?.items || [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Wrench className="w-4 h-4 text-amber-400" />
            Cruzamento BFM x REC (Ações em até 24h na mesma via)
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Lista RECs abertas a partir de Setembro/2026 quando houve ação no BFM no mesmo logradouro (inclusive abreviações/numeração distinta) até 24h antes.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" onClick={loadData} disabled={loading} className="text-xs border-white/10">
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>
          <Button type="button" variant="primary" onClick={handleExportCsv} disabled={loading || items.length === 0}>
            <Download className="w-3.5 h-3.5 mr-1.5" />
            Exportar .CSV
          </Button>
        </div>
      </div>

      {/* Filtros */}
      <Card className="p-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1">Buscar (endereço, REC, trecho, técnico)</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Ex: Presidente Vargas, RJO/..."
                className="pl-8"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1">Data inicial</label>
            <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1">Data final</label>
            <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1">Área (BFM)</label>
            <Select value={area} onChange={(e) => setArea(e.target.value)}>
              <option value="">Todas as áreas</option>
              {(data?.available_areas || []).map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </Select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1">Causa (REC)</label>
            <Select value={causa} onChange={(e) => setCausa(e.target.value)}>
              <option value="">Todas as causas</option>
              {(data?.available_causas || []).map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
          </div>
        </div>
      </Card>

      {/* KPIs */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Card className="p-3">
            <div className="text-[11px] text-slate-400 font-semibold">Correlações BFM x REC</div>
            <div className="text-xl font-extrabold text-amber-300 mt-1">{summary.total_matches}</div>
          </Card>
          <Card className="p-3">
            <div className="text-[11px] text-slate-400 font-semibold">RECs Únicas Impactadas</div>
            <div className="text-xl font-extrabold text-red-300 mt-1">{summary.unique_recs}</div>
          </Card>
          <Card className="p-3">
            <div className="text-[11px] text-slate-400 font-semibold">Ações BFM Correlacionadas</div>
            <div className="text-xl font-extrabold text-sky-300 mt-1">{summary.unique_bfm_actions}</div>
          </Card>
          <Card className="p-3">
            <div className="text-[11px] text-slate-400 font-semibold">Registros Analisados</div>
            <div className="text-xs font-bold text-slate-200 mt-1.5">
              BFM: {summary.bfm_rows_analyzed} · REC: {summary.rec_rows_analyzed}
            </div>
          </Card>
        </div>
      )}

      {summary && summary.missing_cols_slots.length > 0 && (
        <div className="px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs">
          Atenção: os arquivos BFM ({summary.missing_cols_slots.join(', ')}) não possuem colunas identificáveis de Endereço e Data de Início para cruzamento.
        </div>
      )}

      {errorMsg && (
        <div className="px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {errorMsg}
        </div>
      )}

      {loading ? (
        <Card className="p-10 flex items-center justify-center gap-3 text-slate-300 text-sm">
          <Loader2 className="w-5 h-5 animate-spin text-amber-400" />
          Cruzando endereços entre BFM e REC...
        </Card>
      ) : items.length === 0 ? (
        <Card className="p-8 text-center text-slate-400 text-sm">
          Nenhuma correlação BFM x REC encontrada em até 24h para os filtros selecionados.
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-white/[0.04] text-[11px] uppercase tracking-wider text-slate-400 border-b border-white/10">
                <tr>
                  <th className="py-2.5 px-3">REC</th>
                  <th className="py-2.5 px-3">Data REC</th>
                  <th className="py-2.5 px-3">Trecho / Subcluster</th>
                  <th className="py-2.5 px-3">Endereço REC</th>
                  <th className="py-2.5 px-3">Causa</th>
                  <th className="py-2.5 px-3">Data Início BFM</th>
                  <th className="py-2.5 px-3">Endereço BFM</th>
                  <th className="py-2.5 px-3">Área / Equipe BFM</th>
                  <th className="py-2.5 px-3 text-right">Janela / Match</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {items.map((m, idx) => (
                  <tr key={`${m.rec_chamado}-${m.bfm_data}-${idx}`} className="hover:bg-white/[0.025] align-top">
                    <td className="py-2.5 px-3 font-mono font-bold text-red-300 whitespace-nowrap">{m.rec_chamado}</td>
                    <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">{m.rec_data}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-white">{m.rec_trecho}</div>
                      <div className="text-[11px] text-slate-400">{m.rec_subcluster}</div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-200 max-w-[220px] break-words">{m.rec_endereco}</td>
                    <td className="py-2.5 px-3 text-amber-200">{m.rec_causa}</td>
                    <td className="py-2.5 px-3 text-sky-300 whitespace-nowrap">
                      <div>{m.bfm_data}</div>
                      <div className="text-[10px] text-slate-400">Base {m.bfm_slot}</div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-200 max-w-[220px] break-words">{m.bfm_endereco}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-emerald-300">{m.bfm_area !== '0' ? m.bfm_area : '-'}</div>
                      <div className="text-[11px] text-slate-300">{m.bfm_tecnico !== '-' ? m.bfm_tecnico : m.bfm_gestor}</div>
                      {m.bfm_atividade !== '-' && <div className="text-[10px] text-slate-400">{m.bfm_atividade}</div>}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <span className="inline-block px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 font-bold text-[11px]">
                        {m.diff_label}
                      </span>
                      <div className="text-[10px] text-emerald-400 font-semibold mt-1">{m.match_score}% endereço</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
