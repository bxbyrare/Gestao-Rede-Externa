import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { Button, Card, PageHeader } from '../components/ui';
import { hasPermission, useAuth } from '../state/AuthContext';

interface BaseFileMeta {
  slot_key: string;
  category: 'relatorio' | 'wfc_wfep' | 'volume_empresarial' | 'indicador_sla' | 'bfm' | 'gded';
  label: string;
  year: number | null;
  month: number | null;
  filename: string;
  content_type: string;
  file_size: number;
  uploaded_by_name: string;
  uploaded_at: string;
}

interface BaseListResponse {
  files: Record<string, BaseFileMeta>;
  years: number[];
}

const RELATORIO_SLOTS = [
  {
    slotKey: 'relatorio_hfc',
    label: 'HFC',
    subtitle: 'Base única do relatório HFC (atualiza o Buscador HFC)',
  },
  {
    slotKey: 'relatorio_ral',
    label: 'RAL',
    subtitle: 'Base única do relatório RAL (atualiza o Buscador RAL)',
  },
  {
    slotKey: 'relatorio_rec',
    label: 'REC',
    subtitle: 'Base única do relatório REC (atualiza o Buscador REC)',
  },
] as const;

const WFC_WFEP_SLOTS = [
  {
    slotKey: 'wfc_wfep_1',
    label: 'Arquivo 1 (WFC)',
    subtitle: 'Primeiro arquivo da base WFC + WFEP',
  },
  {
    slotKey: 'wfc_wfep_2',
    label: 'Arquivo 2 (WFEP)',
    subtitle: 'Segundo arquivo da base WFC + WFEP',
  },
] as const;

const VOLUME_EMPRESARIAL_SLOTS = [
  {
    slotKey: 'volume_empresarial_rede_externa',
    label: 'Volume Empresarial Rede Externa',
    subtitle: 'Base única de Volume Empresarial Rede Externa',
  },
] as const;

const GDED_SLOTS = [
  {
    slotKey: 'gded_naps_ftth',
    label: 'GDED (NAPs FTTH)',
    subtitle: 'Planilha única com todos os endereços de NAPs do FTTH',
  },
  {
    slotKey: 'node_x_rota',
    label: 'Node x Rota',
    subtitle: 'Planilha única de relacionamento Node x Rota',
  },
] as const;

const SLA_YEARS = [2027, 2026, 2025] as const;
const BFM_YEARS = [2027, 2026] as const;
const BFM_MONTHS_BY_YEAR: Record<number, number[]> = {
  2027: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  2026: [9, 10, 11, 12],
};

const MONTHS = [
  { num: 1, abbr: 'jan', name: 'Janeiro' },
  { num: 2, abbr: 'fev', name: 'Fevereiro' },
  { num: 3, abbr: 'mar', name: 'Março' },
  { num: 4, abbr: 'abr', name: 'Abril' },
  { num: 5, abbr: 'mai', name: 'Maio' },
  { num: 6, abbr: 'jun', name: 'Junho' },
  { num: 7, abbr: 'jul', name: 'Julho' },
  { num: 8, abbr: 'ago', name: 'Agosto' },
  { num: 9, abbr: 'set', name: 'Setembro' },
  { num: 10, abbr: 'out', name: 'Outubro' },
  { num: 11, abbr: 'nov', name: 'Novembro' },
  { num: 12, abbr: 'dez', name: 'Dezembro' },
] as const;

const ACCEPTED_EXTENSIONS = '.xlsx,.xls,.xlsm,.xlsb,.csv,.txt,.ods,.zip,.pdf,.json,.tsv';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function BaseDeDadosPage() {
  const { user } = useAuth();
  const canUpload = hasPermission(user, 'base_de_dados.create');
  const canDelete = hasPermission(user, 'base_de_dados.delete');

  const [filesMap, setFilesMap] = useState<Record<string, BaseFileMeta>>({});
  const [loading, setLoading] = useState(true);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [deletingSlot, setDeletingSlot] = useState<string | null>(null);
  const [selectedYear, setSelectedYear] = useState<'all' | number>('all');
  const [selectedBfmYear, setSelectedBfmYear] = useState<'all' | number>('all');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingSlotRef = useRef<string | null>(null);

  async function loadBases() {
    setLoading(true);
    try {
      const res = await api.get<BaseListResponse>('/api/base-de-dados');
      setFilesMap(res.files || {});
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Erro ao carregar bases de dados.';
      setFeedback({ type: 'error', text: msg });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadBases();
  }, []);

  function triggerUpload(slotKey: string) {
    if (!canUpload || uploadingSlot) return;
    pendingSlotRef.current = slotKey;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const slotKey = pendingSlotRef.current;
    pendingSlotRef.current = null;
    if (!file || !slotKey) return;

    const maxBytes = 3 * 1024 * 1024 * 1024;
    if (file.size === 0) {
      setFeedback({ type: 'error', text: 'O arquivo selecionado está vazio.' });
      return;
    }
    if (file.size > maxBytes) {
      setFeedback({ type: 'error', text: 'O arquivo excede o limite máximo de 3 GB.' });
      return;
    }

    setUploadingSlot(slotKey);
    setUploadProgress(0);
    setFeedback(null);
    try {
      const CHUNK_SIZE = 4 * 1024 * 1024; // 4 MB por parte (suporta arquivos > 1 GB sem estourar memória/timeout)
      let res: {
        success: boolean;
        file: BaseFileMeta;
        buscador_synced?: boolean;
        buscador_topic?: string | null;
        buscador_count?: number;
      };

      if (file.size <= CHUNK_SIZE) {
        const fd = new FormData();
        fd.append('slot_key', slotKey);
        fd.append('file', file);
        res = await api.postFormData('/api/base-de-dados/upload', fd, { timeoutMs: 120000 });
        setUploadProgress(100);
      } else {
        const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
        const uploadId = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

        for (let idx = 0; idx < totalChunks; idx++) {
          const start = idx * CHUNK_SIZE;
          const end = Math.min(start + CHUNK_SIZE, file.size);
          const slice = file.slice(start, end);
          let sent = false;
          let lastErr: unknown = null;
          for (let attempt = 0; attempt < 3 && !sent; attempt++) {
            try {
              const fd = new FormData();
              fd.append('slot_key', slotKey);
              fd.append('upload_id', uploadId);
              fd.append('chunk_index', String(idx));
              fd.append('total_chunks', String(totalChunks));
              fd.append('chunk', slice, file.name);
              await api.postFormData('/api/base-de-dados/upload-chunk', fd, { timeoutMs: 90000 });
              sent = true;
            } catch (chunkErr) {
              lastErr = chunkErr;
              if (attempt < 2) {
                await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
              }
            }
          }
          if (!sent) throw lastErr;
          setUploadProgress(Math.round(((idx + 1) / totalChunks) * 95));
        }

        res = await api.post(
          '/api/base-de-dados/upload-finalize',
          {
            slot_key: slotKey,
            upload_id: uploadId,
            total_chunks: totalChunks,
            filename: file.name,
            content_type: file.type || 'application/octet-stream',
          },
          { timeoutMs: 300000 },
        );
        setUploadProgress(100);
      }

      if (res?.file) {
        setFilesMap((prev) => ({ ...prev, [slotKey]: res.file }));
        const syncSuffix = res.buscador_synced
          ? ` Buscador ${res.buscador_topic} atualizado (${res.buscador_count ?? 0} registros).`
          : '';
        setFeedback({
          type: 'success',
          text: `Base "${res.file.label}" carregada com sucesso (${res.file.filename}).${syncSuffix}`,
        });
      }
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof DOMException && err.name === 'AbortError'
            ? 'Tempo limite excedido ao enviar o arquivo. Tente novamente.'
            : 'Erro ao carregar arquivo.';
      setFeedback({ type: 'error', text: msg });
    } finally {
      setUploadingSlot(null);
      setUploadProgress(null);
    }
  }

  function handleDownload(slotKey: string) {
    const meta = filesMap[slotKey];
    if (!meta) return;
    const link = document.createElement('a');
    link.href = `/api/base-de-dados/${encodeURIComponent(slotKey)}/download`;
    link.download = meta.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function handleDelete(slotKey: string) {
    const meta = filesMap[slotKey];
    if (!meta || !canDelete) return;
    if (!window.confirm(`Deseja remover o arquivo "${meta.filename}" da base ${meta.label}?`)) {
      return;
    }
    setDeletingSlot(slotKey);
    setFeedback(null);
    try {
      await api.delete(`/api/base-de-dados/${encodeURIComponent(slotKey)}`);
      setFilesMap((prev) => {
        const next = { ...prev };
        delete next[slotKey];
        return next;
      });
      setFeedback({ type: 'success', text: `Arquivo da base "${meta.label}" removido.` });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Erro ao remover arquivo.';
      setFeedback({ type: 'error', text: msg });
    } finally {
      setDeletingSlot(null);
    }
  }

  const relatoriosCount = useMemo(
    () => RELATORIO_SLOTS.filter((s) => !!filesMap[s.slotKey]).length,
    [filesMap],
  );

  const wfcWfepCount = useMemo(
    () => WFC_WFEP_SLOTS.filter((s) => !!filesMap[s.slotKey]).length,
    [filesMap],
  );

  const volumeEmpresarialCount = useMemo(
    () => VOLUME_EMPRESARIAL_SLOTS.filter((s) => !!filesMap[s.slotKey]).length,
    [filesMap],
  );

  const yearCounts = useMemo(() => {
    const counts: Record<number, number> = { 2025: 0, 2026: 0, 2027: 0 };
    for (const yr of SLA_YEARS) {
      let c = 0;
      for (const m of MONTHS) {
        const key = `sla_${yr}_${String(m.num).padStart(2, '0')}`;
        if (filesMap[key]) c += 1;
      }
      counts[yr] = c;
    }
    return counts;
  }, [filesMap]);

  const visibleYears = selectedYear === 'all' ? SLA_YEARS : SLA_YEARS.filter((y) => y === selectedYear);

  function renderBaseSlotCard(slot: { slotKey: string; label: string; subtitle: string }) {
    const meta = filesMap[slot.slotKey];
    const isUploading = uploadingSlot === slot.slotKey;
    const isDeleting = deletingSlot === slot.slotKey;

    return (
      <div
        key={slot.slotKey}
        className={`rounded-2xl border p-4 flex flex-col justify-between gap-4 transition-colors ${
          meta
            ? 'bg-emerald-500/[0.04] border-emerald-500/25'
            : 'bg-white/[0.02] border-white/10'
        }`}
      >
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[var(--color-primary)]" />
              <span className="text-base font-bold text-white">{slot.label}</span>
            </div>
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                meta
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'bg-white/[0.04] text-neutral-400 border-white/10'
              }`}
            >
              {meta ? 'Carregada' : 'Vazia'}
            </span>
          </div>

          <p className="text-xs text-neutral-400">{slot.subtitle}</p>

          {meta ? (
            <div className="mt-2 pt-2 border-t border-white/10 space-y-1 text-xs">
              <div className="font-medium text-white truncate" title={meta.filename}>
                {meta.filename}
              </div>
              <div className="text-neutral-400 flex flex-wrap gap-x-2 gap-y-0.5">
                <span>{formatBytes(meta.file_size)}</span>
                {meta.uploaded_at && <span>• {formatDateTime(meta.uploaded_at)}</span>}
              </div>
              {meta.uploaded_by_name && (
                <div className="text-[11px] text-neutral-500">
                  Por: {meta.uploaded_by_name}
                </div>
              )}
            </div>
          ) : (
            <div className="mt-2 pt-2 border-t border-white/10 text-xs text-neutral-500 italic">
              Nenhum arquivo carregado
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {canUpload && (
            <Button
              variant="primary"
              className="flex-1 text-xs px-3 py-2"
              onClick={() => triggerUpload(slot.slotKey)}
              disabled={isUploading || isDeleting}
            >
              {isUploading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              {isUploading && uploadProgress !== null
                ? `${uploadProgress}%`
                : meta
                  ? 'Atualizar'
                  : 'Carregar'}
            </Button>
          )}

          <Button
            variant="ghost"
            className={`${canUpload ? 'flex-1' : 'w-full'} text-xs px-3 py-2 border border-white/15 bg-white/[0.04] hover:bg-white/[0.1]`}
            onClick={() => handleDownload(slot.slotKey)}
            disabled={!meta || isUploading || isDeleting}
            title={meta ? `Descarregar ${meta.filename}` : 'Nenhum arquivo disponível'}
          >
            <Download className="w-4 h-4" />
            Descarregar
          </Button>

          {meta && canDelete && (
            <button
              type="button"
              onClick={() => handleDelete(slot.slotKey)}
              disabled={isUploading || isDeleting}
              title={`Remover ${meta.filename}`}
              className="p-2 rounded-xl border border-red-500/25 bg-red-500/10 text-red-300 hover:bg-red-500/20 transition-colors cursor-pointer disabled:opacity-50"
            >
              {isDeleting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-10">
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_EXTENSIONS}
        className="hidden"
        onChange={handleFileSelected}
      />

      <PageHeader
        title="Base de Dados"
        subtitle="Carregue e descarregue as bases únicas de relatórios (HFC, RAL e REC) e os indicadores mensais de SLA (2025, 2026 e 2027)."
        actions={
          <Button
            variant="ghost"
            className="text-xs px-3 py-1.5"
            onClick={loadBases}
            disabled={loading}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>
        }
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

      {/* Seção 1: Relatórios HFC, RAL e REC */}
      <Card className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-300">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                Relatórios HFC, RAL e REC
              </h2>
              <p className="text-xs text-neutral-400">
                Bases únicas — cada relatório mantém um arquivo ativo que pode ser carregado ou descarregado.
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/10 text-neutral-300">
            {relatoriosCount}/{RELATORIO_SLOTS.length} carregadas
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {RELATORIO_SLOTS.map((slot) => renderBaseSlotCard(slot))}
        </div>
      </Card>

      {/* Seção: WFC + WFEP (2 arquivos) */}
      <Card className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-300">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                WFC + WFEP
              </h2>
              <p className="text-xs text-neutral-400">
                Base composta por 2 arquivos independentes (WFC e WFEP).
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/10 text-neutral-300">
            {wfcWfepCount}/{WFC_WFEP_SLOTS.length} carregadas
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {WFC_WFEP_SLOTS.map((slot) => renderBaseSlotCard(slot))}
        </div>
      </Card>

      {/* Seção: Volume Empresarial Rede Externa */}
      <Card className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                Volume Empresarial Rede Externa
              </h2>
              <p className="text-xs text-neutral-400">
                Base única para o arquivo de Volume Empresarial Rede Externa.
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/10 text-neutral-300">
            {volumeEmpresarialCount}/{VOLUME_EMPRESARIAL_SLOTS.length} carregada
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {VOLUME_EMPRESARIAL_SLOTS.map((slot) => renderBaseSlotCard(slot))}
        </div>
      </Card>

      {/* Seção 2: Indicadores SLA (Mensal 2025, 2026 e 2027) */}
      <Card className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white">
              Indicadores SLA
            </h2>
            <p className="text-xs text-neutral-400">
              Bases mensais individuais para os anos de 2025, 2026 e 2027.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedYear('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                selectedYear === 'all'
                  ? 'bg-[var(--color-primary)]/20 text-white border-[var(--color-primary)]/50'
                  : 'bg-white/[0.03] text-neutral-400 border-white/10 hover:text-white'
              }`}
            >
              Todos os anos
            </button>
            {SLA_YEARS.map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => setSelectedYear(yr)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  selectedYear === yr
                    ? 'bg-[var(--color-primary)]/20 text-white border-[var(--color-primary)]/50'
                    : 'bg-white/[0.03] text-neutral-400 border-white/10 hover:text-white'
                }`}
              >
                {yr} ({yearCounts[yr]}/12)
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-6">
          {visibleYears.map((yr) => {
            const yy = String(yr).slice(-2);
            return (
              <div key={yr} className="space-y-3">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <h3 className="text-sm font-bold text-white tracking-wide">
                    Ano {yr}
                  </h3>
                  <span className="text-xs text-neutral-400">
                    {yearCounts[yr]} de 12 meses carregados
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
                  {MONTHS.map((m) => {
                    const slotKey = `sla_${yr}_${String(m.num).padStart(2, '0')}`;
                    const label = `${m.abbr}/${yy}`;
                    const meta = filesMap[slotKey];
                    const isUploading = uploadingSlot === slotKey;
                    const isDeleting = deletingSlot === slotKey;

                    return (
                      <div
                        key={slotKey}
                        className={`rounded-xl border p-3 flex flex-col justify-between gap-3 transition-colors ${
                          meta
                            ? 'bg-emerald-500/[0.05] border-emerald-500/30'
                            : 'bg-white/[0.02] border-white/10'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-sm font-bold text-white">{label}</span>
                            <span
                              className={`w-2 h-2 rounded-full ${
                                meta ? 'bg-emerald-400' : 'bg-neutral-600'
                              }`}
                              title={meta ? 'Arquivo carregado' : 'Sem arquivo'}
                            />
                          </div>
                          <div className="text-[11px] text-neutral-400">{m.name}</div>

                          {meta ? (
                            <div className="pt-1.5 border-t border-white/10 space-y-0.5">
                              <div
                                className="text-[11px] font-medium text-neutral-200 truncate"
                                title={meta.filename}
                              >
                                {meta.filename}
                              </div>
                              <div className="text-[10px] text-neutral-500">
                                {formatBytes(meta.file_size)} • {formatDateTime(meta.uploaded_at)}
                              </div>
                            </div>
                          ) : (
                            <div className="pt-1.5 border-t border-white/10 text-[11px] text-neutral-500 italic">
                              Sem arquivo
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {canUpload && (
                            <button
                              type="button"
                              onClick={() => triggerUpload(slotKey)}
                              disabled={isUploading || isDeleting}
                              title={meta ? `Atualizar ${label}` : `Carregar ${label}`}
                              className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold bg-[var(--color-primary)]/15 text-white border border-[var(--color-primary)]/35 hover:bg-[var(--color-primary)]/25 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {isUploading ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Upload className="w-3.5 h-3.5" />
                              )}
                              <span>{isUploading && uploadProgress !== null ? `${uploadProgress}%` : 'Carregar'}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleDownload(slotKey)}
                            disabled={!meta || isUploading || isDeleting}
                            title={meta ? `Descarregar ${meta.filename}` : 'Nenhum arquivo disponível'}
                            className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                              canUpload ? '' : 'flex-1'
                            } ${
                              meta
                                ? 'bg-white/[0.06] text-white border-white/15 hover:bg-white/[0.12] cursor-pointer'
                                : 'bg-white/[0.02] text-neutral-600 border-white/5 cursor-not-allowed'
                            }`}
                          >
                            <Download className="w-3.5 h-3.5" />
                            {!canUpload && <span>Descarregar</span>}
                          </button>

                          {meta && canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDelete(slotKey)}
                              disabled={isUploading || isDeleting}
                              title={`Remover ${meta.filename}`}
                              className="p-1.5 rounded-lg border border-red-500/25 bg-red-500/10 text-red-300 hover:bg-red-500/20 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {isDeleting ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Seção 3: BFM (09/26 a 12/26 e Ano 2027) */}
      <Card className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white">
              BFM — Indicadores SLA
            </h2>
            <p className="text-xs text-neutral-400">
              Bases mensais de BFM para 09/26 a 12/26 e ano completo de 2027.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedBfmYear('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                selectedBfmYear === 'all'
                  ? 'bg-[var(--color-primary)]/20 text-white border-[var(--color-primary)]/50'
                  : 'bg-white/[0.03] text-neutral-400 border-white/10 hover:text-white'
              }`}
            >
              Todos os anos
            </button>
            {BFM_YEARS.map((yr) => {
              const monthsNums = BFM_MONTHS_BY_YEAR[yr] || [];
              const loaded = monthsNums.filter((mNum) => !!filesMap[`bfm_${yr}_${String(mNum).padStart(2, '0')}`]).length;
              return (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setSelectedBfmYear(yr)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    selectedBfmYear === yr
                      ? 'bg-[var(--color-primary)]/20 text-white border-[var(--color-primary)]/50'
                      : 'bg-white/[0.03] text-neutral-400 border-white/10 hover:text-white'
                  }`}
                >
                  {yr} ({loaded}/{monthsNums.length})
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-6">
          {(selectedBfmYear === 'all' ? BFM_YEARS : BFM_YEARS.filter((y) => y === selectedBfmYear)).map((yr) => {
            const yy = String(yr).slice(-2);
            const monthsNums = BFM_MONTHS_BY_YEAR[yr] || [];
            const loaded = monthsNums.filter((mNum) => !!filesMap[`bfm_${yr}_${String(mNum).padStart(2, '0')}`]).length;
            return (
              <div key={yr} className="space-y-3">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <h3 className="text-sm font-bold text-white tracking-wide">
                    Ano {yr}
                  </h3>
                  <span className="text-xs text-neutral-400">
                    {loaded} de {monthsNums.length} meses carregados
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
                  {MONTHS.filter((m) => monthsNums.includes(m.num)).map((m) => {
                    const slotKey = `bfm_${yr}_${String(m.num).padStart(2, '0')}`;
                    const label = `${m.abbr}/${yy}`;
                    const meta = filesMap[slotKey];
                    const isUploading = uploadingSlot === slotKey;
                    const isDeleting = deletingSlot === slotKey;

                    return (
                      <div
                        key={slotKey}
                        className={`rounded-xl border p-3 flex flex-col justify-between gap-3 transition-colors ${
                          meta
                            ? 'bg-emerald-500/[0.05] border-emerald-500/30'
                            : 'bg-white/[0.02] border-white/10'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-sm font-bold text-white">{label}</span>
                            <span
                              className={`w-2 h-2 rounded-full ${
                                meta ? 'bg-emerald-400' : 'bg-neutral-600'
                              }`}
                              title={meta ? 'Arquivo carregado' : 'Sem arquivo'}
                            />
                          </div>
                          <div className="text-[11px] text-neutral-400">{m.name}</div>

                          {meta ? (
                            <div className="pt-1.5 border-t border-white/10 space-y-0.5">
                              <div
                                className="text-[11px] font-medium text-neutral-200 truncate"
                                title={meta.filename}
                              >
                                {meta.filename}
                              </div>
                              <div className="text-[10px] text-neutral-500">
                                {formatBytes(meta.file_size)} • {formatDateTime(meta.uploaded_at)}
                              </div>
                            </div>
                          ) : (
                            <div className="pt-1.5 border-t border-white/10 text-[11px] text-neutral-500 italic">
                              Sem arquivo
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {canUpload && (
                            <button
                              type="button"
                              onClick={() => triggerUpload(slotKey)}
                              disabled={isUploading || isDeleting}
                              title={meta ? `Atualizar ${label}` : `Carregar ${label}`}
                              className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold bg-[var(--color-primary)]/15 text-white border border-[var(--color-primary)]/35 hover:bg-[var(--color-primary)]/25 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {isUploading ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Upload className="w-3.5 h-3.5" />
                              )}
                              <span>{isUploading && uploadProgress !== null ? `${uploadProgress}%` : 'Carregar'}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleDownload(slotKey)}
                            disabled={!meta || isUploading || isDeleting}
                            title={meta ? `Descarregar ${meta.filename}` : 'Nenhum arquivo disponível'}
                            className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                              canUpload ? '' : 'flex-1'
                            } ${
                              meta
                                ? 'bg-white/[0.06] text-white border-white/15 hover:bg-white/[0.12] cursor-pointer'
                                : 'bg-white/[0.02] text-neutral-600 border-white/5 cursor-not-allowed'
                            }`}
                          >
                            <Download className="w-3.5 h-3.5" />
                            {!canUpload && <span>Descarregar</span>}
                          </button>

                          {meta && canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDelete(slotKey)}
                              disabled={isUploading || isDeleting}
                              title={`Remover ${meta.filename}`}
                              className="p-1.5 rounded-lg border border-red-500/25 bg-red-500/10 text-red-300 hover:bg-red-500/20 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {isDeleting ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Seção 4: GDED (Planilha única de endereços de NAPs FTTH) */}
      <Card className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-300">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                GDED &amp; Node x Rota
              </h2>
              <p className="text-xs text-neutral-400">
                Planilhas únicas com todos os endereços de NAPs do FTTH (GDED) e Node x Rota.
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/10 text-neutral-300">
            {GDED_SLOTS.filter((s) => !!filesMap[s.slotKey]).length}/{GDED_SLOTS.length} carregadas
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {GDED_SLOTS.map((slot) => renderBaseSlotCard(slot))}
        </div>
      </Card>
    </div>
  );
}
