import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownCircle,
  Cable,
  Download,
  History,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { Button, Card, Field, Input, PageHeader, Select, Textarea } from '../components/ui';
import Modal from '../components/Modal';

interface CableItem {
  id: number;
  cable_type: string;
  regional: string;
  cf: string;
  label: string;
  initial_meters: number;
  remaining_meters: number;
  used_meters: number;
  notes: string;
  created_by_name: string;
  created_at: string;
  updated_at: string;
}

interface CableMovement {
  id: number;
  cable_id: number;
  movement_type: 'entrada' | 'baixa';
  meters: number;
  reference: string;
  location: string;
  justification: string;
  notes: string;
  created_by_name: string;
  created_at: string;
  cable_type: string;
  regional: string;
  cf: string;
  cable_label: string;
}

const CABLE_TYPES = ['12FO', '24FO', '36FO', '72FO', '144FO'] as const;
const REGIONALS = ['Capital', 'Interior', 'ES'] as const;

const DEFAULT_CFS_BY_REGIONAL: Record<string, string[]> = {
  Capital: ['NO1', 'NO2', 'NO3', 'OE1', 'SU2', 'CZS'],
  Interior: ['SUF', 'SEF', 'NOF', 'LGS', 'BX1', 'MTP'],
  ES: ['MTN', 'MTS', 'NOR', 'SUL'],
};

function fmtMeters(m: number): string {
  return `${Number(m || 0).toLocaleString('pt-BR')} m`;
}

export default function ControleCabosPage() {
  const [cables, setCables] = useState<CableItem[] | null>(null);
  const [movements, setMovements] = useState<CableMovement[]>([]);

  // Filtros
  const [selectedCableType, setSelectedCableType] = useState<string>('');
  const [selectedRegional, setSelectedRegional] = useState<string>('');
  const [selectedCf, setSelectedCf] = useState<string>('');

  // Modal incluir / editar cabo
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingCable, setEditingCable] = useState<CableItem | null>(null);
  const [addForm, setAddForm] = useState({
    cable_type: '12FO',
    regional: 'Capital',
    cf: 'NO1',
    meters: '',
    label: '',
    notes: '',
  });
  const [addError, setAddError] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  // Modal fluxo de saída / baixa
  const [exitModalOpen, setExitModalOpen] = useState(false);
  const [selectedExitCableId, setSelectedExitCableId] = useState<string>('');
  const [useForm, setUseForm] = useState({
    meters: '',
    location: '',
    justification: '',
    reference: '',
    notes: '',
  });
  const [useError, setUseError] = useState<string | null>(null);
  const [isUsing, setIsUsing] = useState(false);

  function loadData() {
    api
      .get<{ cables: CableItem[]; movements: CableMovement[] }>('/api/controle-cabos')
      .then((res) => {
        setCables(Array.isArray(res?.cables) ? res.cables : []);
        setMovements(Array.isArray(res?.movements) ? res.movements : []);
      })
      .catch(() => {
        setCables([]);
        setMovements([]);
      });
  }

  useEffect(() => {
    loadData();
  }, []);

  const regionalFilteredCables = useMemo(() => {
    return (cables || []).filter((c) => {
      if (selectedRegional && c.regional !== selectedRegional) return false;
      if (selectedCf && c.cf !== selectedCf) return false;
      return true;
    });
  }, [cables, selectedRegional, selectedCf]);

  const filteredCables = useMemo(() => {
    return regionalFilteredCables.filter((c) => {
      if (selectedCableType && c.cable_type !== selectedCableType) return false;
      return true;
    });
  }, [regionalFilteredCables, selectedCableType]);

  // Resumo por tipo de cabo (respeitando regional/CF selecionados)
  const summaryByType = useMemo(() => {
    return CABLE_TYPES.map((ct) => {
      const items = regionalFilteredCables.filter((c) => c.cable_type === ct);
      const initial = items.reduce((acc, i) => acc + i.initial_meters, 0);
      const remaining = items.reduce((acc, i) => acc + i.remaining_meters, 0);
      const used = items.reduce((acc, i) => acc + i.used_meters, 0);
      return { cable_type: ct, count: items.length, initial, remaining, used };
    });
  }, [regionalFilteredCables]);

  // Resumo por regional (Capital, Interior, ES)
  const summaryByRegional = useMemo(() => {
    const base = cables || [];
    const totalAll = base.reduce((acc, c) => acc + c.remaining_meters, 0);
    const byReg = REGIONALS.map((reg) => {
      const items = base.filter((c) => c.regional === reg);
      return {
        regional: reg,
        remaining: items.reduce((acc, c) => acc + c.remaining_meters, 0),
        used: items.reduce((acc, c) => acc + c.used_meters, 0),
      };
    });
    return { totalAll, byReg };
  }, [cables]);

  // Lista de CFs disponíveis com metragem (personalizada por regional)
  const cfSummaryList = useMemo(() => {
    const list = cables || [];
    const scoped = selectedRegional ? list.filter((c) => c.regional === selectedRegional) : list;
    const cfMap = new Map<string, { cf: string; remaining: number; used: number }>();

    const presetCfs = selectedRegional
      ? DEFAULT_CFS_BY_REGIONAL[selectedRegional] || []
      : [...DEFAULT_CFS_BY_REGIONAL.Capital, ...DEFAULT_CFS_BY_REGIONAL.Interior, ...DEFAULT_CFS_BY_REGIONAL.ES];

    presetCfs.forEach((cf) => cfMap.set(cf, { cf, remaining: 0, used: 0 }));
    scoped.forEach((c) => {
      const cur = cfMap.get(c.cf) || { cf: c.cf, remaining: 0, used: 0 };
      cur.remaining += c.remaining_meters;
      cur.used += c.used_meters;
      cfMap.set(c.cf, cur);
    });
    return Array.from(cfMap.values());
  }, [cables, selectedRegional]);

  const totalDisplayedRemaining = useMemo(
    () => filteredCables.reduce((acc, c) => acc + c.remaining_meters, 0),
    [filteredCables]
  );
  const totalDisplayedUsed = useMemo(
    () => filteredCables.reduce((acc, c) => acc + c.used_meters, 0),
    [filteredCables]
  );

  function openAddModal(presetType?: string) {
    setEditingCable(null);
    const reg = selectedRegional || 'Capital';
    const defaultCf = selectedCf || (DEFAULT_CFS_BY_REGIONAL[reg]?.[0] ?? '');
    setAddForm({
      cable_type: presetType || selectedCableType || '12FO',
      regional: reg,
      cf: defaultCf,
      meters: '',
      label: '',
      notes: '',
    });
    setAddError(null);
    setAddModalOpen(true);
  }

  function openEditModal(c: CableItem) {
    setEditingCable(c);
    setAddForm({
      cable_type: c.cable_type,
      regional: c.regional,
      cf: c.cf,
      meters: String(c.initial_meters),
      label: c.label || '',
      notes: c.notes || '',
    });
    setAddError(null);
    setAddModalOpen(true);
  }

  async function handleAddSubmit() {
    const meters = parseInt(addForm.meters || '0', 10);
    if (!addForm.cf.trim()) {
      setAddError('Informe o CF / Área.');
      return;
    }
    if (!meters || meters <= 0) {
      setAddError('Informe uma metragem válida (maior que zero).');
      return;
    }
    if (editingCable && meters < editingCable.used_meters) {
      setAddError(`A metragem inicial não pode ser menor que o total já baixado (${editingCable.used_meters} m).`);
      return;
    }
    setAddError(null);
    setIsAdding(true);
    try {
      const payload = {
        ...addForm,
        cf: addForm.cf.trim().toUpperCase(),
        meters,
      };
      if (editingCable) {
        await api.put(`/api/controle-cabos/${editingCable.id}`, payload);
      } else {
        await api.post('/api/controle-cabos', payload);
      }
      setAddModalOpen(false);
      setEditingCable(null);
      loadData();
    } catch (err) {
      setAddError(err instanceof ApiError ? err.message : 'Erro ao salvar cabo.');
    } finally {
      setIsAdding(false);
    }
  }

  const availableCablesForExit = useMemo(
    () => (cables || []).filter((c) => c.remaining_meters > 0),
    [cables]
  );

  const activeExitCable = useMemo(
    () => availableCablesForExit.find((c) => String(c.id) === selectedExitCableId) || null,
    [availableCablesForExit, selectedExitCableId]
  );

  function openUseModal(c?: CableItem) {
    const target = c || availableCablesForExit[0] || null;
    setSelectedExitCableId(target ? String(target.id) : '');
    setUseForm({ meters: '', location: '', justification: '', reference: '', notes: '' });
    setUseError(null);
    setExitModalOpen(true);
  }

  async function handleUseSubmit() {
    if (!activeExitCable) {
      setUseError('Selecione um cabo com saldo disponível.');
      return;
    }
    const meters = parseInt(useForm.meters || '0', 10);
    if (!meters || meters <= 0) {
      setUseError('Informe a metragem de saída (maior que zero).');
      return;
    }
    if (meters > activeExitCable.remaining_meters) {
      setUseError(`Metragem excede o disponível (${activeExitCable.remaining_meters} m).`);
      return;
    }
    if (!useForm.location.trim()) {
      setUseError('Informe o Local da saída.');
      return;
    }
    if (!useForm.justification.trim()) {
      setUseError('Informe a Justificativa da saída.');
      return;
    }
    setUseError(null);
    setIsUsing(true);
    try {
      await api.post(`/api/controle-cabos/${activeExitCable.id}/use`, {
        meters,
        location: useForm.location.trim(),
        justification: useForm.justification.trim(),
        reference: useForm.reference.trim(),
        notes: useForm.notes.trim(),
      });
      setExitModalOpen(false);
      loadData();
    } catch (err) {
      setUseError(err instanceof ApiError ? err.message : 'Erro ao registrar saída.');
    } finally {
      setIsUsing(false);
    }
  }

  async function handleDeleteCable(c: CableItem) {
    if (!confirm(`Excluir o cabo ${c.cable_type} (${c.cf} · ${fmtMeters(c.remaining_meters)})?`)) return;
    await api.delete(`/api/controle-cabos/${c.id}`);
    loadData();
  }

  async function handleReverseMovement(m: CableMovement) {
    if (!confirm(`Estornar baixa de ${fmtMeters(m.meters)} do cabo ${m.cable_type} (${m.cf})?`)) return;
    await api.delete(`/api/controle-cabos/movements/${m.id}`);
    loadData();
  }

  const cfSuggestions = DEFAULT_CFS_BY_REGIONAL[addForm.regional] || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Controle de Cabos"
        subtitle="Estoque e baixas de metragem por tipo de cabo (12FO a 144FO), regional e CF"
        actions={
          <div className="flex gap-2 flex-wrap">
            <Button
              variant="outline"
              onClick={() => { window.location.href = '/api/controle-cabos/export'; }}
              className="border-white/10 hover:border-red-500/40 text-slate-200"
            >
              <Download className="w-4 h-4 text-red-500 mr-1.5" /> Exportar CSV
            </Button>
            <Button
              variant="outline"
              onClick={() => openUseModal()}
              disabled={availableCablesForExit.length === 0}
              className="border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 font-bold disabled:opacity-40"
            >
              <ArrowDownCircle className="w-4 h-4 mr-1.5" /> Fluxo de Saída
            </Button>
            <Button
              onClick={() => openAddModal()}
              className="gap-2 h-11 !bg-[#e20613] !border-[#e20613] !text-white hover:!bg-[#c20511] font-bold shadow-lg shadow-[#e20613]/25"
            >
              <Plus className="w-4 h-4 mr-1.5" /> Incluir Cabo
            </Button>
          </div>
        }
      />

      {/* Resumo por Área (Total Geral + Capital / Interior / ES) + Filtro por CF */}
      <Card className="p-4 bg-[#0F1422] border-white/10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
            <Layers className="w-4 h-4 text-red-400" />
            Resumo por Área (Regional e CF)
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="text-slate-400">
              Disponível no filtro:{' '}
              <strong className="text-emerald-400 font-mono text-sm">{fmtMeters(totalDisplayedRemaining)}</strong>
            </span>
            <span className="text-slate-400">
              Baixado:{' '}
              <strong className="text-amber-300 font-mono text-sm">{fmtMeters(totalDisplayedUsed)}</strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => {
              setSelectedRegional('');
              setSelectedCf('');
            }}
            className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
              selectedRegional === ''
                ? 'bg-red-500/15 border-red-500/45 text-white'
                : 'bg-[#090D16] border-white/10 text-slate-300 hover:border-white/20'
            }`}
          >
            <div className="text-[11px] font-bold uppercase text-slate-400">Total Geral</div>
            <div className="text-lg font-extrabold font-mono mt-0.5">{fmtMeters(summaryByRegional.totalAll)}</div>
          </button>

          {summaryByRegional.byReg.map((reg) => (
            <button
              key={reg.regional}
              type="button"
              onClick={() => {
                setSelectedRegional((prev) => (prev === reg.regional ? '' : reg.regional));
                setSelectedCf('');
              }}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                selectedRegional === reg.regional
                  ? 'bg-red-500/15 border-red-500/45 text-white'
                  : 'bg-[#090D16] border-white/10 text-slate-300 hover:border-white/20'
              }`}
            >
              <div className="text-[11px] font-bold uppercase text-slate-400">{reg.regional}</div>
              <div className="text-lg font-extrabold font-mono text-emerald-400 mt-0.5">
                {fmtMeters(reg.remaining)}
              </div>
              <div className="text-[10px] text-slate-500 font-mono">Baixado: {fmtMeters(reg.used)}</div>
            </button>
          ))}
        </div>

        {/* CFs personalizados */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => setSelectedCf('')}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
              selectedCf === ''
                ? 'bg-white/15 border-white/30 text-white'
                : 'bg-[#090D16] border-white/10 text-slate-400 hover:text-slate-200'
            }`}
          >
            Todos os CFs
          </button>
          {cfSummaryList.map((item) => (
            <button
              key={item.cf}
              type="button"
              onClick={() => setSelectedCf((prev) => (prev === item.cf ? '' : item.cf))}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 cursor-pointer ${
                selectedCf === item.cf
                  ? 'bg-sky-500/20 border-sky-500/45 text-sky-200'
                  : 'bg-[#090D16] border-white/10 text-slate-300 hover:border-white/25'
              }`}
            >
              <span>{item.cf}</span>
              <span className="font-mono text-[11px] text-emerald-400">{fmtMeters(item.remaining)}</span>
            </button>
          ))}
        </div>
      </Card>

      {/* Resumo por Cabo (12FO, 24FO, 36FO, 72FO, 144FO) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {summaryByType.map((st) => {
          const active = selectedCableType === st.cable_type;
          const pct = st.initial > 0 ? Math.round((st.remaining / st.initial) * 100) : 0;
          return (
            <Card
              key={st.cable_type}
              onClick={() => setSelectedCableType((prev) => (prev === st.cable_type ? '' : st.cable_type))}
              className={`p-4 cursor-pointer transition-all border ${
                active
                  ? 'bg-red-500/15 border-red-500/50 shadow-lg shadow-red-500/10'
                  : 'bg-[#0F1422] border-white/10 hover:border-red-500/35'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-white">
                  <Cable className="w-4 h-4 text-red-400" />
                  {st.cable_type}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openAddModal(st.cable_type);
                  }}
                  title={`Incluir cabo ${st.cable_type}`}
                  className="p-1 rounded-md bg-white/5 hover:bg-red-500/20 text-slate-300 hover:text-red-300 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="mt-3">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Disponível</div>
                <div className="text-xl font-extrabold font-mono text-emerald-400">
                  {fmtMeters(st.remaining)}
                </div>
              </div>

              <div className="mt-2 h-1.5 rounded-full bg-white/5 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>

              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400 font-mono">
                <span>Ini: {st.initial}m</span>
                <span>Uso: {st.used}m</span>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Lista de Cabos Cadastrados */}
      <Card className="p-4 bg-[#0F1422] border-white/10 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-sm font-bold text-white">
            Bobinas e Lances de Cabo ({filteredCables.length})
          </h3>
          {(selectedCableType || selectedRegional || selectedCf) && (
            <button
              type="button"
              onClick={() => {
                setSelectedCableType('');
                setSelectedRegional('');
                setSelectedCf('');
              }}
              className="text-xs px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10"
            >
              Limpar filtros
            </button>
          )}
        </div>

        {cables === null ? (
          <div className="p-8 text-center text-xs text-slate-400">Carregando cabos...</div>
        ) : filteredCables.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400 border border-dashed border-white/10 rounded-xl space-y-2">
            <div>Nenhum cabo encontrado para os filtros selecionados.</div>
            <Button
              onClick={() => openAddModal()}
              className="gap-1.5 !bg-[#e20613] !border-[#e20613] !text-white font-bold"
            >
              <Plus className="w-3.5 h-3.5" /> Incluir Primeiro Cabo
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto border border-white/10 rounded-xl">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-white/[0.04] text-slate-300 border-b border-white/10">
                  <th className="py-2.5 px-3 font-bold">Cabo</th>
                  <th className="py-2.5 px-3 font-bold">Regional</th>
                  <th className="py-2.5 px-3 font-bold">CF</th>
                  <th className="py-2.5 px-3 font-bold">Identificação / Obs.</th>
                  <th className="py-2.5 px-3 font-bold text-right">Inicial</th>
                  <th className="py-2.5 px-3 font-bold text-right">Baixado</th>
                  <th className="py-2.5 px-3 font-bold text-right">Disponível</th>
                  <th className="py-2.5 px-3 font-bold text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredCables.map((c) => (
                  <tr key={c.id} className="hover:bg-white/[0.03] transition-colors">
                    <td className="py-2.5 px-3 font-extrabold text-red-400">{c.cable_type}</td>
                    <td className="py-2.5 px-3 text-slate-200">{c.regional}</td>
                    <td className="py-2.5 px-3">
                      <span className="px-2 py-0.5 rounded bg-slate-800 border border-white/10 font-bold text-slate-200">
                        {c.cf}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-300">
                      <div className="font-medium">{c.label || '—'}</div>
                      {c.notes && <div className="text-[11px] text-slate-500">{c.notes}</div>}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-300">
                      {fmtMeters(c.initial_meters)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-amber-300">
                      {fmtMeters(c.used_meters)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-extrabold text-emerald-400">
                      {fmtMeters(c.remaining_meters)}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openUseModal(c)}
                          disabled={c.remaining_meters <= 0}
                          className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 font-bold inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                          title="Registrar saída de metragem deste cabo"
                        >
                          <ArrowDownCircle className="w-3.5 h-3.5" /> Saída
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(c)}
                          title="Editar entrada do cabo"
                          className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" /> Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCable(c)}
                          title="Excluir cabo"
                          className="px-2.5 py-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-400 font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Excluir
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Histórico de Movimentações */}
      {movements.length > 0 && (
        <Card className="p-4 bg-[#0F1422] border-white/10 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
            <History className="w-4 h-4 text-sky-400" />
            Histórico de Entradas e Baixas ({movements.length})
          </div>
          <div className="overflow-x-auto border border-white/10 rounded-xl max-h-72">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="sticky top-0 bg-[#141A2C] text-slate-300 border-b border-white/10">
                <tr>
                  <th className="py-2 px-3 font-bold">Data</th>
                  <th className="py-2 px-3 font-bold">Tipo</th>
                  <th className="py-2 px-3 font-bold">Cabo / Área</th>
                  <th className="py-2 px-3 font-bold text-right">Metragem</th>
                  <th className="py-2 px-3 font-bold">Local</th>
                  <th className="py-2 px-3 font-bold">Justificativa / Ref.</th>
                  <th className="py-2 px-3 font-bold">Responsável</th>
                  <th className="py-2 px-3 font-bold text-right">Estorno</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {movements.map((m) => (
                  <tr key={m.id} className="hover:bg-white/[0.03]">
                    <td className="py-2 px-3 font-mono text-slate-400">{m.created_at}</td>
                    <td className="py-2 px-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          m.movement_type === 'baixa'
                            ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                            : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        }`}
                      >
                        {m.movement_type === 'baixa' ? 'Baixa' : 'Entrada'}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-slate-200">
                      <strong className="text-red-400">{m.cable_type}</strong> · {m.regional} / {m.cf}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-mono font-bold ${
                        m.movement_type === 'baixa' ? 'text-amber-300' : 'text-emerald-400'
                      }`}
                    >
                      {m.movement_type === 'baixa' ? '-' : '+'}
                      {fmtMeters(m.meters)}
                    </td>
                    <td className="py-2 px-3 text-slate-300">
                      {m.location || '—'}
                    </td>
                    <td className="py-2 px-3 text-slate-300">
                      <div>{m.justification || m.reference || '—'}</div>
                      {m.justification && m.reference && (
                        <div className="text-[10px] text-slate-500">Ref: {m.reference}</div>
                      )}
                    </td>
                    <td className="py-2 px-3 text-slate-400">{m.created_by_name}</td>
                    <td className="py-2 px-3 text-right">
                      {m.movement_type === 'baixa' && (
                        <button
                          type="button"
                          onClick={() => handleReverseMovement(m)}
                          title="Estornar baixa e devolver metragem ao estoque"
                          className="p-1 rounded text-slate-400 hover:text-emerald-300 hover:bg-emerald-500/10"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Modal Incluir / Editar Cabo */}
      <Modal
        open={addModalOpen}
        onClose={() => {
          setAddModalOpen(false);
          setEditingCable(null);
        }}
        title={editingCable ? `Editar Cabo ${editingCable.cable_type} (${editingCable.cf})` : 'Incluir Cabo no Controle'}
        maxWidth="max-w-lg"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setAddModalOpen(false);
                setEditingCable(null);
              }}
              className="text-slate-400"
            >
              Cancelar
            </Button>
            <Button
              onClick={handleAddSubmit}
              disabled={isAdding}
              className="bg-red-600 hover:bg-red-500 text-white font-semibold"
            >
              {isAdding ? 'Salvando...' : editingCable ? 'Salvar Alterações' : 'Incluir Cabo'}
            </Button>
          </>
        }
      >
        {addError && (
          <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
            {addError}
          </div>
        )}
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Tipo de Cabo">
              <Select
                value={addForm.cable_type}
                onChange={(e) => setAddForm((f) => ({ ...f, cable_type: e.target.value }))}
                className="bg-[#090D16] border-white/10 text-slate-100"
              >
                {CABLE_TYPES.map((ct) => (
                  <option key={ct} value={ct}>{ct}</option>
                ))}
              </Select>
            </Field>
            <Field label="Metragem (m)">
              <Input
                type="number"
                min={1}
                value={addForm.meters}
                onChange={(e) => setAddForm((f) => ({ ...f, meters: e.target.value }))}
                placeholder="Ex: 300 ou 1500"
                className="bg-[#090D16] border-white/10 text-slate-100"
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Regional">
              <Select
                value={addForm.regional}
                onChange={(e) => {
                  const reg = e.target.value;
                  const firstCf = DEFAULT_CFS_BY_REGIONAL[reg]?.[0] || '';
                  setAddForm((f) => ({ ...f, regional: reg, cf: firstCf }));
                }}
                className="bg-[#090D16] border-white/10 text-slate-100"
              >
                {REGIONALS.map((reg) => (
                  <option key={reg} value={reg}>{reg}</option>
                ))}
              </Select>
            </Field>
            <Field label="CF / Área">
              <Input
                list="cable-cf-list"
                value={addForm.cf}
                onChange={(e) => setAddForm((f) => ({ ...f, cf: e.target.value.toUpperCase() }))}
                placeholder="Ex: NO1, BX1, MTP, MTN..."
                className="bg-[#090D16] border-white/10 text-slate-100"
              />
              <datalist id="cable-cf-list">
                {cfSuggestions.map((cf) => (
                  <option key={cf} value={cf} />
                ))}
              </datalist>
            </Field>
          </div>

          <Field label="Identificação / Bobina (opcional)">
            <Input
              value={addForm.label}
              onChange={(e) => setAddForm((f) => ({ ...f, label: e.target.value }))}
              placeholder="Ex: Bobina 01 - Almoxarifado Barra"
              className="bg-[#090D16] border-white/10 text-slate-100"
            />
          </Field>

          <Field label="Observações (opcional)">
            <Textarea
              rows={2}
              value={addForm.notes}
              onChange={(e) => setAddForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="Detalhes adicionais..."
              className="bg-[#090D16] border-white/10 text-slate-100"
            />
          </Field>
        </div>
      </Modal>

      {/* Modal Fluxo de Saída de Cabo */}
      <Modal
        open={exitModalOpen}
        onClose={() => setExitModalOpen(false)}
        title={
          activeExitCable
            ? `Fluxo de Saída — ${activeExitCable.cable_type} (${activeExitCable.cf})`
            : 'Fluxo de Saída de Cabo'
        }
        maxWidth="max-w-lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setExitModalOpen(false)} className="text-slate-400">
              Cancelar
            </Button>
            <Button
              onClick={handleUseSubmit}
              disabled={isUsing || !activeExitCable}
              className="bg-amber-600 hover:bg-amber-500 text-white font-semibold"
            >
              {isUsing ? 'Registrando...' : 'Confirmar Saída'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Selecionar Cabo / Bobina">
            <Select
              value={selectedExitCableId}
              onChange={(e) => setSelectedExitCableId(e.target.value)}
              className="bg-[#090D16] border-white/10 text-slate-100"
            >
              {availableCablesForExit.length === 0 ? (
                <option value="">Nenhum cabo com saldo disponível</option>
              ) : (
                availableCablesForExit.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.cable_type} · {c.regional} / {c.cf}
                    {c.label ? ` · ${c.label}` : ''} ({fmtMeters(c.remaining_meters)} disp.)
                  </option>
                ))
              )}
            </Select>
          </Field>

          {activeExitCable && (
            <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-[#090D16] border border-white/10 text-xs text-center">
              <div>
                <div className="text-[10px] uppercase text-slate-400">Saldo Atual</div>
                <div className="font-mono font-bold text-slate-200 mt-0.5">
                  {fmtMeters(activeExitCable.remaining_meters)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-amber-400">Saída</div>
                <div className="font-mono font-bold text-amber-300 mt-0.5">
                  -{fmtMeters(parseInt(useForm.meters || '0', 10) || 0)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-emerald-400">Novo Saldo</div>
                <div className="font-mono font-bold text-emerald-400 mt-0.5">
                  {fmtMeters(
                    Math.max(
                      0,
                      activeExitCable.remaining_meters - (parseInt(useForm.meters || '0', 10) || 0)
                    )
                  )}
                </div>
              </div>
            </div>
          )}

          {useError && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
              {useError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Metragem de Saída (m)">
              <Input
                type="number"
                min={1}
                max={activeExitCable?.remaining_meters || undefined}
                value={useForm.meters}
                onChange={(e) => setUseForm((f) => ({ ...f, meters: e.target.value }))}
                placeholder="Ex: 300"
                className="bg-[#090D16] border-white/10 text-slate-100"
              />
            </Field>
            <Field label="Ticket / Obra (opcional)">
              <Input
                value={useForm.reference}
                onChange={(e) => setUseForm((f) => ({ ...f, reference: e.target.value }))}
                placeholder="Ex: RAL-830835"
                className="bg-[#090D16] border-white/10 text-slate-100"
              />
            </Field>
          </div>

          <Field label="Local (obrigatório)">
            <Input
              value={useForm.location}
              onChange={(e) => setUseForm((f) => ({ ...f, location: e.target.value }))}
              placeholder="Ex: Av. das Américas, km 12 - Barra da Tijuca"
              className="bg-[#090D16] border-white/10 text-slate-100"
            />
          </Field>

          <Field label="Justificativa (obrigatório)">
            <Textarea
              rows={2}
              value={useForm.justification}
              onChange={(e) => setUseForm((f) => ({ ...f, justification: e.target.value }))}
              placeholder="Ex: Rompimento de cabo / Substituição de lance"
              className="bg-[#090D16] border-white/10 text-slate-100"
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
