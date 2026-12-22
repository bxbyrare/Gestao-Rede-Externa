import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  MessageSquareText,
  RefreshCw,
  Search,
  Trash2,
  Upload,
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
  acao: string;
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

  // Rascunhos locais das duas colunas editáveis (responsabilidade / acao)
  const [drafts, setDrafts] = useState<Record<number, { responsabilidade: string; acao: string }>>({});
  const txtFileRef = useRef<HTMLInputElement | null>(null);

  function syncDrafts(list: AnopRecord[]) {
    const next: Record<number, { responsabilidade: string; acao: string }> = {};
    for (const r of list) {
      next[r.id] = {
        responsabilidade: r.responsabilidade || '',
        acao: r.acao || '',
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

  async function saveRowFields(row: AnopRecord) {
    if (!canEdit) return;
    const d = drafts[row.id];
    if (!d) return;
    if (d.responsabilidade === (row.responsabilidade || '') && d.acao === (row.acao || '')) {
      return;
    }
    setSavingId(row.id);
    try {
      const res = await api.put<{ success: boolean; row: AnopRecord }>(`/api/relatorio/anop/${row.id}`, {
        responsabilidade: d.responsabilidade,
        acao: d.acao,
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
        text: err instanceof ApiError ? err.message : 'Erro ao salvar Responsabilidade/Ação.',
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
      const d = drafts[r.id] || { responsabilidade: r.responsabilidade, acao: r.acao };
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
          d.acao,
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
            Sem Responsabilidade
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
                  Cole mensagens abaixo ou envie o arquivo .zip / .txt exportado do WhatsApp. Mensagens com a mesma Referência atualizam o registro preservando Responsabilidade e Ação.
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
            placeholder="Buscar referência, designação, status, responsabilidade ou ação..."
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
          <option value="sem_resp">Sem Responsabilidade</option>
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
                <th className="py-3 px-3 min-w-[280px]">STATUS</th>
                <th className="py-3 px-3 min-w-[190px] bg-amber-500/10 text-amber-300">Responsabilidade</th>
                <th className="py-3 px-3 min-w-[220px] bg-sky-500/10 text-sky-300">Ação</th>
                {canDelete && <th className="py-3 px-2 text-center">Rem.</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {loading ? (
                <tr>
                  <td colSpan={canDelete ? 9 : 8} className="py-10 text-center text-slate-400">
                    <Loader2 className="w-5 h-5 animate-spin inline mr-2" />
                    Carregando planilha ANOP...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={canDelete ? 9 : 8} className="py-10 text-center text-slate-400">
                    Nenhum registro ANOP encontrado. Cole uma conversa do WhatsApp ou envie o .zip/.txt acima para iniciar a planilha.
                  </td>
                </tr>
              ) : (
                filteredRows.map((r) => {
                  const d = drafts[r.id] || { responsabilidade: r.responsabilidade || '', acao: r.acao || '' };
                  const isSaving = savingId === r.id;
                  const isSaved = savedId === r.id;

                  return (
                    <tr key={r.id} className="hover:bg-white/[0.02] align-top">
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono font-semibold text-amber-300" title={r.designacao || ''}>
                        {r.referencia || '-'}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono font-bold text-red-300 tabular-nums">
                        {r.impacto_ral}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono font-bold text-sky-300 tabular-nums">
                        {r.impacto_rec}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-slate-300">
                        {r.horario_abertura || '-'}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap font-bold text-white">
                        {r.cidade || '-'}
                      </td>
                      <td className="py-2.5 px-3 text-slate-200 leading-relaxed">
                        {r.status || '-'}
                      </td>
                      <td className="py-2 px-2.5 bg-amber-500/[0.04]">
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
                          placeholder="Definir responsabilidade..."
                          className="w-full rounded-lg bg-[#0B0F19] border border-white/15 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400/60 disabled:opacity-60"
                        />
                      </td>
                      <td className="py-2 px-2.5 bg-sky-500/[0.04]">
                        <div className="flex items-center gap-1.5">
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
    </div>
  );
}
