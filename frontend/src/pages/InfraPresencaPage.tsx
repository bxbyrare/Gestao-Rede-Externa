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
import { Button, Card, Input, PageHeader, Select } from '../components/ui';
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
  PRESENTE: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-500',
  'PRESENTE - PARCIAL': 'bg-sky-500/15 border-sky-500/40 text-sky-500',
  'A CONFIRMAR': 'bg-orange-500/15 border-orange-500/40 text-orange-500',
  FOLGA: 'bg-amber-500/15 border-amber-500/40 text-amber-500',
  'FÉRIAS': 'bg-yellow-500/15 border-yellow-500/40 text-yellow-500',
  FALTA: 'bg-red-500/15 border-red-500/40 text-red-500',
  ATESTADO: 'bg-purple-500/15 border-purple-500/40 text-purple-500',
  TREINAMENTO: 'bg-cyan-500/15 border-cyan-500/40 text-cyan-500',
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
    } finally {
      setSavingId(null);
    }
  }

  function openCreateModal() {
    setEditingRow(null);
    setCreatingNew(true);
    setDraft(emptyDraft);
  }

  function openEditModal(row: InfraPresencaRow) {
    setCreatingNew(false);
    setEditingRow(row);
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

      {/* Resumo Superior: Equipes Presentes & Equipes com TOA */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <Card className="p-4 border-l-4 border-l-emerald-500 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              Equipes Presentes
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-emerald-500 tabular-nums">
              {summary.presentesTotal}
            </span>
            <span className="text-xs text-[var(--ink-muted)]">
              ({summary.presentesIntegral} integral · {summary.presentesParcial} parcial)
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {summary.presentesByRegiao.length === 0 ? (
              <span className="text-[11px] text-[var(--ink-muted)]">Nenhuma equipe marcada como presente</span>
            ) : (
              summary.presentesByRegiao.map(([reg, cnt]) => (
                <span
                  key={reg}
                  className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/15 border border-emerald-500/30 text-emerald-500"
                >
                  {reg}: {cnt}
                </span>
              ))
            )}
          </div>
        </Card>

        <Card className="p-4 border-l-4 border-l-sky-500 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              Equipes com TOA
            </span>
            <Smartphone className="w-4 h-4 text-sky-500" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-sky-500 tabular-nums">
              {summary.toaSim}
            </span>
            <span className="text-xs text-[var(--ink-muted)]">
              sim · {summary.toaNao} não
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {summary.toaByRegiao.length === 0 ? (
              <span className="text-[11px] text-[var(--ink-muted)]">Nenhuma equipe com TOA = sim</span>
            ) : (
              summary.toaByRegiao.map(([reg, cnt]) => (
                <span
                  key={reg}
                  className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-500/15 border border-sky-500/30 text-sky-500"
                >
                  {reg}: {cnt}
                </span>
              ))
            )}
          </div>
        </Card>

        <Card className="p-4 border-l-4 border-l-amber-500 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              Folga / Férias / Falta
            </span>
            <XCircle className="w-4 h-4 text-amber-500" />
          </div>
          <div className="flex flex-wrap items-baseline gap-3 text-sm font-bold">
            <span className="text-orange-500">A confirmar: {summary.aConfirmar}</span>
            <span className="text-amber-500">Folga: {summary.folga}</span>
            <span className="text-yellow-500">Férias: {summary.ferias}</span>
            <span className="text-red-500">Falta: {summary.falta}</span>
          </div>
          <div className="text-[11px] text-[var(--ink-muted)]">
            Em aberto (sem situação): <strong>{summary.emAberto}</strong>
          </div>
        </Card>

        <Card className="p-4 border-l-4 border-l-indigo-500 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              Total de Equipes
            </span>
            <Users className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-[var(--ink)] tabular-nums">
              {summary.total}
            </span>
            <span className="text-xs text-[var(--ink-muted)]">
              ({filteredRows.length} exibidas)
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
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-text-faint)]" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, atividade, região ou observação..."
            className="pl-11 rounded-full"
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
        <Card className="overflow-x-auto shadow-2xl">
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
                      className="border-b border-[var(--color-border)] hover:bg-[var(--surface-raised)]/50 align-top"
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
                              ? 'bg-sky-500/15 border-sky-500/40 text-sky-500'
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
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteRow(r)}
                            className="p-1.5 rounded-lg hover:bg-red-500/15 text-[var(--ink-muted)] hover:text-red-500 cursor-pointer"
                            title="Remover linha"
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
        <div className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">NOME (use Enter para múltiplos colaboradores):</label>
            <textarea
              rows={3}
              value={draft.nome}
              onChange={(e) => setDraft((p) => ({ ...p, nome: e.target.value }))}
              placeholder="Ex: PAULO VITOR SANTANA DA ROCHA&#10;MARCELO SALDANHA DA SILVA MENEZES"
              className="w-full p-2.5 rounded-xl bg-[var(--surface-raised)] border border-[var(--color-border)] text-[var(--ink)] focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold mb-1">Atividade:</label>
              <Input
                value={draft.atividade}
                onChange={(e) => setDraft((p) => ({ ...p, atividade: e.target.value }))}
                placeholder="Ex: Preventiva, Emergencial, Hibrido"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Região:</label>
              <Input
                value={draft.regiao}
                onChange={(e) => setDraft((p) => ({ ...p, regiao: e.target.value }))}
                placeholder="Ex: Metropolitana, BAIXADA, Lagos"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">EQUIPE:</label>
              <Input
                value={draft.equipe}
                onChange={(e) => setDraft((p) => ({ ...p, equipe: e.target.value }))}
                placeholder="Ex: 1, 2, 0,5"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Horário:</label>
              <Input
                value={draft.horario}
                onChange={(e) => setDraft((p) => ({ ...p, horario: e.target.value }))}
                placeholder="Ex: Manha, Tarde - 14hs, Noite - 22hs"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Situação:</label>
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
            </div>
            <div>
              <label className="block font-semibold mb-1">TOA:</label>
              <Select
                value={draft.toa}
                onChange={(e) => setDraft((p) => ({ ...p, toa: e.target.value }))}
              >
                <option value="">— Vazio —</option>
                <option value="sim">sim</option>
                <option value="não">não</option>
              </Select>
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Observação:</label>
            <Input
              value={draft.observacao}
              onChange={(e) => setDraft((p) => ({ ...p, observacao: e.target.value }))}
              placeholder="Ex: Vistoriador - Dutra - Baixada"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
