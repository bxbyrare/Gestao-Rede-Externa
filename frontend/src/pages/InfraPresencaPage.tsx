import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  Pencil,
  Plus,
  Search,
  Smartphone,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';
import { Button, Card, Field, Input, PageHeader, Select, StatusNotice, Textarea } from '../components/ui';
import Modal from '../components/Modal';

interface InfraPresencaRow {
  id: number;
  sort_order: number;
  nome: string;
  atividade: string;
  regiao: string;
  equipe: string;
  horario: string;
  situacao: string;
  toa: string;
  observacao: string;
  updated_by?: string;
  updated_at?: string;
}

const SITUACAO_OPTIONS = [
  '',
  'PRESENTE',
  'PRESENTE - PARCIAL',
  'A CONFIRMAR',
  'FOLGA',
  'FÉRIAS',
  'FALTA',
  'ATESTADO',
  'TREINAMENTO',
];

const SITUACAO_BADGE: Record<string, string> = {
  PRESENTE: 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300',
  'PRESENTE - PARCIAL': 'bg-sky-500/15 border-sky-500/35 text-sky-300',
  'A CONFIRMAR': 'bg-orange-500/15 border-orange-500/35 text-orange-300',
  FOLGA: 'bg-amber-500/15 border-amber-500/35 text-amber-300',
  'FÉRIAS': 'bg-yellow-500/15 border-yellow-500/35 text-yellow-300',
  FALTA: 'bg-red-500/15 border-red-500/35 text-red-300',
  ATESTADO: 'bg-amber-500/12 border-amber-500/30 text-amber-300',
  TREINAMENTO: 'bg-sky-500/15 border-sky-500/35 text-sky-300',
};

const emptyDraft: Omit<InfraPresencaRow, 'id' | 'sort_order'> = {
  nome: '',
  atividade: '',
  regiao: '',
  equipe: '',
  horario: '',
  situacao: '',
  toa: '',
  observacao: '',
};

export default function InfraPresencaPage() {
  const [rows, setRows] = useState<InfraPresencaRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterRegiao, setFilterRegiao] = useState('');
  const [filterSituacao, setFilterSituacao] = useState('');
  const [filterToa, setFilterToa] = useState('');
  const [savingId, setSavingId] = useState<number | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  // Modal Criar / Editar linha
  const [editingRow, setEditingRow] = useState<InfraPresencaRow | null>(null);
  const [creatingNew, setCreatingNew] = useState(false);
  const [draft, setDraft] = useState<Omit<InfraPresencaRow, 'id' | 'sort_order'>>(emptyDraft);
  const [modalSaving, setModalSaving] = useState(false);

  const loadRows = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<{ rows: InfraPresencaRow[] }>('/api/infra-presenca');
      setRows(data.rows || []);
    } catch (err) {
      console.error('Erro ao carregar Infra - Presença:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRows();
  }, [loadRows]);

  const regioesList = useMemo(() => {
    const s = new Set<string>();
    rows.forEach((r) => {
      if (r.regiao.trim()) s.add(r.regiao.trim());
    });
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [rows]);

  const summary = useMemo(() => {
    let presentesTotal = 0;
    let presentesIntegral = 0;
    let presentesParcial = 0;
    let toaSim = 0;
    let toaNao = 0;
    let folga = 0;
    let ferias = 0;
    let falta = 0;
    let aConfirmar = 0;
    let emAberto = 0;

    const presentesByRegiao: Record<string, number> = {};
    const toaByRegiao: Record<string, number> = {};

    for (const r of rows) {
      const sitUp = (r.situacao || '').trim().toUpperCase();
      const toaLow = (r.toa || '').trim().toLowerCase();
      const reg = (r.regiao || 'Sem Região').trim();

      if (sitUp.includes('PRESENTE')) {
        presentesTotal += 1;
        if (sitUp.includes('PARCIAL')) presentesParcial += 1;
        else presentesIntegral += 1;
        presentesByRegiao[reg] = (presentesByRegiao[reg] || 0) + 1;
      } else if (sitUp === 'FOLGA') {
        folga += 1;
      } else if (sitUp === 'FÉRIAS' || sitUp === 'FERIAS') {
        ferias += 1;
      } else if (sitUp === 'FALTA') {
        falta += 1;
      } else if (sitUp === 'A CONFIRMAR') {
        aConfirmar += 1;
      } else if (!sitUp) {
        emAberto += 1;
      }

      if (toaLow === 'sim') {
        toaSim += 1;
        toaByRegiao[reg] = (toaByRegiao[reg] || 0) + 1;
      } else if (toaLow === 'não' || toaLow === 'nao') {
        toaNao += 1;
      }
    }

    return {
      total: rows.length,
      presentesTotal,
      presentesIntegral,
      presentesParcial,
      toaSim,
      toaNao,
      folga,
      ferias,
      falta,
      aConfirmar,
      emAberto,
      presentesByRegiao: Object.entries(presentesByRegiao),
      toaByRegiao: Object.entries(toaByRegiao),
    };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filterRegiao && r.regiao.trim().toLowerCase() !== filterRegiao.toLowerCase()) return false;
      if (filterSituacao) {
        if (filterSituacao === '__EMPTY__' && r.situacao.trim() !== '') return false;
        if (filterSituacao !== '__EMPTY__' && r.situacao.trim().toUpperCase() !== filterSituacao) return false;
      }
      if (filterToa) {
        const tl = r.toa.trim().toLowerCase();
        if (filterToa === '__EMPTY__' && tl !== '') return false;
        if (filterToa === 'sim' && tl !== 'sim') return false;
        if (filterToa === 'não' && tl !== 'não' && tl !== 'nao') return false;
      }
      if (q) {
        const hay = `${r.nome} ${r.atividade} ${r.regiao} ${r.equipe} ${r.horario} ${r.situacao} ${r.toa} ${r.observacao}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, search, filterRegiao, filterSituacao, filterToa]);

  async function quickUpdate(row: InfraPresencaRow, patch: Partial<InfraPresencaRow>) {
    setSavingId(row.id);
    const nextRow = { ...row, ...patch };
    try {
      const res = await api.put<{ success: boolean; row: InfraPresencaRow }>(`/api/infra-presenca/${row.id}`, nextRow);
      if (res.row) {
        setRows((prev) => prev.map((item) => (item.id === row.id ? res.row : item)));
      }
    } catch (err) {
      console.error('Erro ao atualizar linha Infra - Presença:', err);
      setNotice({ type: 'error', message: 'Erro ao atualizar situação/TOA da equipe.' });
    } finally {
      setSavingId(null);
    }
  }

  function openCreateModal() {
    setEditingRow(null);
    setCreatingNew(true);
    setDraft(emptyDraft);
    setModalError(null);
  }

  function openEditModal(row: InfraPresencaRow) {
    setCreatingNew(false);
    setEditingRow(row);
    setModalError(null);
    setDraft({
      nome: row.nome,
      atividade: row.atividade,
      regiao: row.regiao,
      equipe: row.equipe,
      horario: row.horario,
      situacao: row.situacao,
      toa: row.toa,
      observacao: row.observacao,
    });
  }

  async function handleSaveModal() {
    if (!draft.nome.trim()) return;
    setModalSaving(true);
    setModalError(null);
    try {
      if (creatingNew) {
        const res = await api.post<{ success: boolean; row: InfraPresencaRow }>('/api/infra-presenca', draft);
        if (res.row) setRows((prev) => [...prev, res.row]);
      } else if (editingRow) {
        const res = await api.put<{ success: boolean; row: InfraPresencaRow }>(`/api/infra-presenca/${editingRow.id}`, draft);
        if (res.row) setRows((prev) => prev.map((item) => (item.id === editingRow.id ? res.row : item)));
      }
      setCreatingNew(false);
      setEditingRow(null);
    } catch (err) {
      console.error('Erro ao salvar equipe Infra - Presença:', err);
      setModalError('Erro ao salvar equipe. Tente novamente.');
    } finally {
      setModalSaving(false);
    }
  }

  async function handleDeleteRow(row: InfraPresencaRow) {
    if (!window.confirm(`Remover "${row.nome.split('\n')[0]}" da planilha?`)) return;
    try {
      await api.delete(`/api/infra-presenca/${row.id}`);
      setRows((prev) => prev.filter((item) => item.id !== row.id));
    } catch (err) {
      console.error('Erro ao remover equipe:', err);
      setNotice({ type: 'error', message: 'Erro ao remover equipe da planilha.' });
    }
  }

  function handleCopySummary() {
    const lines = [
      '📋 *Resumo Infra - Presença*',
      `✅ *Equipes Presentes:* ${summary.presentesTotal} (${summary.presentesIntegral} integral · ${summary.presentesParcial} parcial)`,
      ...summary.presentesByRegiao.map(([reg, cnt]) => `   • ${reg}: ${cnt}`),
      `📱 *Equipes com TOA (sim):* ${summary.toaSim}`,
      ...summary.toaByRegiao.map(([reg, cnt]) => `   • ${reg}: ${cnt}`),
      `📊 *Outros:* A confirmar=${summary.aConfirmar} · Folga=${summary.folga} · Férias=${summary.ferias} · Falta=${summary.falta} · Em aberto=${summary.emAberto} · Total=${summary.total}`,
    ];
    navigator.clipboard?.writeText(lines.join('\n'));
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2500);
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Infra - Presença"
        subtitle="Controle de presença diária, atividade, horário e TOA das equipes de Infra Estrutura"
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <Button variant="outline" onClick={handleCopySummary}>
              {copiedSummary ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
              {copiedSummary ? 'Resumo Copiado!' : 'Copiar Resumo'}
            </Button>
            <Button
              variant="outline"
              onClick={() => window.open('/api/infra-presenca/export', '_blank', 'noopener,noreferrer')}
            >
              <Download className="w-4 h-4" /> Exportar CSV
            </Button>
            <Button onClick={openCreateModal}>
              <Plus className="w-4 h-4" /> Nova Equipe
            </Button>
          </div>
        }
      />

      {notice && (
        <StatusNotice
          type={notice.type}
          message={notice.message}
          onDismiss={() => setNotice(null)}
        />
      )}

      {/* Resumo Superior: Equipes Presentes & Equipes com TOA */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <Card className="p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Equipes Presentes
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white tabular-nums">
              {summary.presentesTotal}
            </span>
            <span className="text-xs text-[var(--ink-muted)]">
              {summary.presentesIntegral} integral · {summary.presentesParcial} parcial
            </span>
          </div>
          <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed">
            {summary.presentesByRegiao.length === 0
              ? 'Nenhuma equipe marcada como presente'
              : summary.presentesByRegiao.map(([reg, cnt]) => `${reg}: ${cnt}`).join(' · ')}
          </p>
        </Card>

        <Card className="p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Equipes com TOA
            </span>
            <Smartphone className="w-4 h-4 text-sky-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white tabular-nums">
              {summary.toaSim}
            </span>
            <span className="text-xs text-[var(--ink-muted)]">
              sim · {summary.toaNao} não
            </span>
          </div>
          <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed">
            {summary.toaByRegiao.length === 0
              ? 'Nenhuma equipe com TOA = sim'
              : summary.toaByRegiao.map(([reg, cnt]) => `${reg}: ${cnt}`).join(' · ')}
          </p>
        </Card>

        <Card className="p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Folga / Férias / Falta
            </span>
            <XCircle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs font-semibold text-neutral-200 tabular-nums">
            <span>A confirmar: {summary.aConfirmar}</span>
            <span>Folga: {summary.folga}</span>
            <span>Férias: {summary.ferias}</span>
            <span className={summary.falta > 0 ? 'text-red-300' : ''}>Falta: {summary.falta}</span>
          </div>
          <div className="text-[11px] text-[var(--ink-muted)]">
            Em aberto (sem situação): <strong className="text-neutral-200">{summary.emAberto}</strong>
          </div>
        </Card>

        <Card className="p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Total de Equipes
            </span>
            <Users className="w-4 h-4 text-neutral-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white tabular-nums">
              {summary.total}
            </span>
            <span className="text-xs text-[var(--ink-muted)]">
              {filteredRows.length} exibidas
            </span>
          </div>
          <div className="text-[11px] text-[var(--ink-muted)]">
            {regioesList.length} regiões cadastradas
          </div>
        </Card>
      </div>

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-text-faint)]" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, atividade, região ou observação..."
            className="pl-10"
          />
        </div>
        <Select value={filterRegiao} onChange={(e) => setFilterRegiao(e.target.value)} className="max-w-[200px]">
          <option value="">Todas as regiões</option>
          {regioesList.map((reg) => (
            <option key={reg} value={reg}>{reg}</option>
          ))}
        </Select>
        <Select value={filterSituacao} onChange={(e) => setFilterSituacao(e.target.value)} className="max-w-[200px]">
          <option value="">Todas as situações</option>
          <option value="PRESENTE">PRESENTE</option>
          <option value="PRESENTE - PARCIAL">PRESENTE - PARCIAL</option>
          <option value="A CONFIRMAR">A CONFIRMAR</option>
          <option value="FOLGA">FOLGA</option>
          <option value="FÉRIAS">FÉRIAS</option>
          <option value="FALTA">FALTA</option>
          <option value="__EMPTY__">Em aberto</option>
        </Select>
        <Select value={filterToa} onChange={(e) => setFilterToa(e.target.value)} className="max-w-[160px]">
          <option value="">TOA (Todos)</option>
          <option value="sim">TOA: sim</option>
          <option value="não">TOA: não</option>
          <option value="__EMPTY__">TOA: vazio</option>
        </Select>
      </div>

      {/* Tabela Planilha Infra Estrutura */}
      {loading ? (
        <Card className="p-10 text-center text-sm text-[var(--color-text-muted)]">
          Carregando planilha Infra - Presença...
        </Card>
      ) : (
        <Card className="p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[var(--surface-raised)] text-[var(--ink)] border-b border-[var(--color-border-strong)] text-[11px] uppercase tracking-wider">
                  <th className="py-3 px-3 font-bold">NOME</th>
                  <th className="py-3 px-2.5 font-bold">Atividade</th>
                  <th className="py-3 px-2.5 font-bold">Região</th>
                  <th className="py-3 px-2.5 font-bold text-center">EQUIPE</th>
                  <th className="py-3 px-2.5 font-bold">Horário</th>
                  <th className="py-3 px-2.5 font-bold">Situação</th>
                  <th className="py-3 px-2.5 font-bold text-center">TOA</th>
                  <th className="py-3 px-2.5 font-bold">Observação</th>
                  <th className="py-3 px-2.5 font-bold text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-[var(--ink-muted)]">
                      Nenhuma equipe encontrada para os filtros selecionados.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((r) => {
                    const sitKey = (r.situacao || '').trim().toUpperCase();
                    const sitCls = SITUACAO_BADGE[sitKey] || 'bg-[var(--surface-raised)] border-[var(--color-border)] text-[var(--ink)]';
                    const isBusy = savingId === r.id;
                    return (
                      <tr
                        key={r.id}
                        className="border-b border-[var(--color-border)] last:border-0 hover:bg-[var(--surface-raised)]/50 align-top"
                      >
                        <td className="py-2.5 px-3 font-semibold text-[var(--ink)] whitespace-pre-line min-w-[260px]">
                          {r.nome}
                        </td>
                        <td className="py-2.5 px-2.5 text-[var(--ink)] whitespace-nowrap">{r.atividade || '-'}</td>
                        <td className="py-2.5 px-2.5 font-medium text-[var(--ink)] whitespace-nowrap">{r.regiao || '-'}</td>
                        <td className="py-2.5 px-2.5 text-center font-mono text-[var(--ink)]">{r.equipe || '-'}</td>
                        <td className="py-2.5 px-2.5 text-[var(--ink)] whitespace-nowrap">{r.horario || '-'}</td>
                        <td className="py-2.5 px-2.5">
                          <select
                            disabled={isBusy}
                            value={r.situacao || ''}
                            onChange={(e) => quickUpdate(r, { situacao: e.target.value })}
                            className={`h-7 px-2 rounded-lg border text-[11px] font-bold focus:outline-none cursor-pointer ${sitCls}`}
                          >
                            {SITUACAO_OPTIONS.map((opt) => (
                              <option key={opt || 'empty'} value={opt}>
                                {opt || '— Em aberto —'}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 px-2.5 text-center">
                          <select
                            disabled={isBusy}
                            value={r.toa || ''}
                            onChange={(e) => quickUpdate(r, { toa: e.target.value })}
                            className={`h-7 px-2 rounded-lg border text-[11px] font-bold focus:outline-none cursor-pointer ${
                              r.toa.toLowerCase() === 'sim'
                                ? 'bg-sky-500/15 border-sky-500/35 text-sky-300'
                                : r.toa.toLowerCase() === 'não'
                                ? 'bg-slate-500/15 border-slate-500/30 text-[var(--ink-muted)]'
                                : 'bg-[var(--surface-raised)] border-[var(--color-border)] text-[var(--ink)]'
                            }`}
                          >
                            <option value="">—</option>
                            <option value="sim">sim</option>
                            <option value="não">não</option>
                          </select>
                        </td>
                        <td className="py-2.5 px-2.5 text-[var(--ink-muted)] min-w-[160px]">{r.observacao || ''}</td>
                        <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(r)}
                              className="p-1.5 rounded-lg hover:bg-white/10 text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                              title="Editar linha"
                              aria-label="Editar linha"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteRow(r)}
                              className="p-1.5 rounded-lg hover:bg-red-500/15 text-[var(--ink-muted)] hover:text-red-400 cursor-pointer"
                              title="Remover linha"
                              aria-label="Remover linha"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Modal Criar / Editar Linha */}
      <Modal
        open={creatingNew || Boolean(editingRow)}
        onClose={() => {
          setCreatingNew(false);
          setEditingRow(null);
        }}
        title={creatingNew ? 'Nova Equipe — Infra - Presença' : 'Editar Equipe — Infra - Presença'}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setCreatingNew(false);
                setEditingRow(null);
              }}
            >
              Cancelar
            </Button>
            <Button onClick={handleSaveModal} disabled={modalSaving || !draft.nome.trim()}>
              <ClipboardList className="w-4 h-4" />
              {modalSaving ? 'Salvando...' : 'Salvar'}
            </Button>
          </>
        }
      >
        {modalError && (
          <div className="mb-4">
            <StatusNotice type="error" message={modalError} onDismiss={() => setModalError(null)} />
          </div>
        )}
        <div>
          <Field label="Nome (use Enter para múltiplos colaboradores)">
            <Textarea
              rows={3}
              value={draft.nome}
              onChange={(e) => setDraft((p) => ({ ...p, nome: e.target.value }))}
              placeholder="Ex: PAULO VITOR SANTANA DA ROCHA&#10;MARCELO SALDANHA DA SILVA MENEZES"
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3">
            <Field label="Atividade">
              <Input
                value={draft.atividade}
                onChange={(e) => setDraft((p) => ({ ...p, atividade: e.target.value }))}
                placeholder="Ex: Preventiva, Emergencial, Hibrido"
              />
            </Field>
            <Field label="Região">
              <Input
                value={draft.regiao}
                onChange={(e) => setDraft((p) => ({ ...p, regiao: e.target.value }))}
                placeholder="Ex: Metropolitana, BAIXADA, Lagos"
              />
            </Field>
            <Field label="Equipe">
              <Input
                value={draft.equipe}
                onChange={(e) => setDraft((p) => ({ ...p, equipe: e.target.value }))}
                placeholder="Ex: 1, 2, 0,5"
              />
            </Field>
            <Field label="Horário">
              <Input
                value={draft.horario}
                onChange={(e) => setDraft((p) => ({ ...p, horario: e.target.value }))}
                placeholder="Ex: Manha, Tarde - 14hs, Noite - 22hs"
              />
            </Field>
            <Field label="Situação">
              <Select
                value={draft.situacao}
                onChange={(e) => setDraft((p) => ({ ...p, situacao: e.target.value }))}
              >
                {SITUACAO_OPTIONS.map((opt) => (
                  <option key={opt || 'empty'} value={opt}>
                    {opt || '— Em aberto —'}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="TOA">
              <Select
                value={draft.toa}
                onChange={(e) => setDraft((p) => ({ ...p, toa: e.target.value }))}
              >
                <option value="">— Vazio —</option>
                <option value="sim">sim</option>
                <option value="não">não</option>
              </Select>
            </Field>
          </div>
          <Field label="Observação">
            <Input
              value={draft.observacao}
              onChange={(e) => setDraft((p) => ({ ...p, observacao: e.target.value }))}
              placeholder="Ex: Vistoriador - Dutra - Baixada"
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
