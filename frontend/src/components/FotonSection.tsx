import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  Download,
  Filter,
  Loader2,
  RefreshCw,
  Search,
  Zap,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { Button, Card, Input, Select } from './ui';

interface FotonRow {
  row_key: string;
  ral_ano: string;
  designacao: string;
  designacao_2: string;
  data_de_abertura: string;
  mes_fecom: string;
  data_abertura: string;
  subcluster: string;
  ano: string;
  foton: 'SIM' | 'NÃO' | '';
}

interface FotonMonthPoint {
  mes: string;
  sim: number;
  nao: number;
  pendente: number;
  total: number;
}

interface FotonResponse {
  has_file: boolean;
  filename: string;
  has_desig2: boolean;
  total_base: number;
  total_filtered: number;
  summary: {
    total: number;
    sim: number;
    nao: number;
    pendente: number;
  };
  anos: string[];
  meses_fecom: string[];
  subclusters: string[];
  monthly_chart: FotonMonthPoint[];
  rows: FotonRow[];
}

const MONTH_FULL_NAMES: Record<string, string> = {
  jan: 'Janeiro',
  fev: 'Fevereiro',
  mar: 'Março',
  abr: 'Abril',
  mai: 'Maio',
  jun: 'Junho',
  jul: 'Julho',
  ago: 'Agosto',
  set: 'Setembro',
  out: 'Outubro',
  nov: 'Novembro',
  dez: 'Dezembro',
};

function formatMesFecomFull(mes: string): string {
  const m = String(mes || '').trim().toLowerCase().match(/^([a-zç]{3})-(\d{2})$/);
  if (!m) return mes;
  return `${MONTH_FULL_NAMES[m[1]] || m[1]}/${m[2]}`;
}

export default function FotonSection() {
  const [data, setData] = useState<FotonResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  // Filtros
  const [ano, setAno] = useState('');
  const [selectedMeses, setSelectedMeses] = useState<string[]>([]);
  const [subcluster, setSubcluster] = useState('');
  const [fotonFilter, setFotonFilter] = useState('TODOS');
  const [search, setSearch] = useState('');
  const [initializedDefaults, setInitializedDefaults] = useState(false);

  const fetchFoton = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string> = { limit: '1000' };
      if (ano) params.ano = ano;
      if (selectedMeses.length > 0) params.mes_fecom = selectedMeses.join(';');
      if (subcluster) params.subcluster = subcluster;
      if (fotonFilter && fotonFilter !== 'TODOS') params.foton = fotonFilter;
      if (search.trim()) params.search = search.trim();

      const res = await api.get<FotonResponse>('/api/relatorio/foton', params);
      setData(res);
      if (!initializedDefaults && res?.anos?.length > 0 && !ano) {
        setInitializedDefaults(true);
        if (res.anos.includes('2026')) {
          setAno('2026');
        }
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao carregar relatório FOTON.');
    } finally {
      setLoading(false);
    }
  }, [ano, selectedMeses, subcluster, fotonFilter, search, initializedDefaults]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      fetchFoton();
    }, 180);
    return () => window.clearTimeout(t);
  }, [fetchFoton]);

  function toggleMes(mes: string) {
    setSelectedMeses((prev) =>
      prev.includes(mes) ? prev.filter((m) => m !== mes) : [...prev, mes],
    );
  }

  async function handleMark(row: FotonRow, answer: 'SIM' | 'NÃO') {
    const nextVal = row.foton === answer ? '' : answer;
    setSavingKey(row.row_key);
    try {
      await api.put('/api/relatorio/foton/mark', {
        row_key: row.row_key,
        foton: nextVal,
      });
      await fetchFoton();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao salvar marcação.');
    } finally {
      setSavingKey(null);
    }
  }

  function handleExportCsv() {
    const qs = new URLSearchParams();
    if (ano) qs.set('ano', ano);
    if (selectedMeses.length > 0) qs.set('mes_fecom', selectedMeses.join(';'));
    if (subcluster) qs.set('subcluster', subcluster);
    if (fotonFilter && fotonFilter !== 'TODOS') qs.set('foton', fotonFilter);
    if (search.trim()) qs.set('search', search.trim());
    window.open(`/api/relatorio/foton/export?${qs.toString()}`, '_blank');
  }

  const chartMax = useMemo(() => {
    const pts = data?.monthly_chart || [];
    return Math.max(1, ...pts.map((p) => Math.max(p.sim, p.nao, p.total)));
  }, [data]);

  const visibleMesesForYear = useMemo(() => {
    const allMeses = data?.meses_fecom || [];
    if (!ano || ano === 'TODOS') return allMeses;
    const suffix = `-${ano.slice(-2)}`;
    const filtered = allMeses.filter((m) => m.endsWith(suffix));
    return filtered.length > 0 ? filtered : allMeses;
  }, [data, ano]);

  const latestMesFull = useMemo(() => {
    const first = visibleMesesForYear[0] || data?.meses_fecom?.[0] || '';
    return first ? formatMesFecomFull(first) : '';
  }, [visibleMesesForYear, data]);

  return (
    <div className="space-y-5">
      {/* Header info + Export */}
      <Card className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400 shrink-0">
            <Zap className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-extrabold text-white">
                Relatório FOTON (Base RAL) — <span className="text-amber-400">Validação DWDM</span>
              </h2>
              {latestMesFull && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-indigo-500/15 border border-indigo-400/35 text-indigo-300">
                  <Calendar className="w-3 h-3" />
                  {latestMesFull}
                </span>
              )}
            </div>
            <p className="text-xs text-neutral-400 mt-0.5">
              {data?.has_file
                ? `Fonte: Base de Dados → RAL (${data.filename}) · ${data.total_base} registro(s) · "Recuperou? Mediu? Validou no Fóton."`
                : 'Nenhuma planilha RAL encontrada na aba Base de Dados.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={fetchFoton} className="gap-1.5 h-9 px-3 text-xs">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>
          <Button
            type="button"
            onClick={handleExportCsv}
            disabled={!data?.has_file || (data?.total_filtered || 0) === 0}
            className="gap-1.5 h-9 px-3.5 text-xs"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar .CSV
          </Button>
        </div>
      </Card>

      {error && (
        <div className="flex items-center gap-2 p-3.5 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-400">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary Cards */}
      {data && (() => {
        const pctValidado =
          data.summary.total > 0
            ? ((data.summary.sim / data.summary.total) * 100).toFixed(1)
            : '0.0';
        return (
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <Card className="p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                Registros Filtrados
              </div>
              <div className="text-2xl font-extrabold text-white mt-1">{data.summary.total}</div>
            </Card>
            <Card className="p-4 border-emerald-500/30">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                FOTON = SIM
              </div>
              <div className="text-2xl font-extrabold text-emerald-400 mt-1">{data.summary.sim}</div>
            </Card>
            <Card className="p-4 border-red-500/30">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-red-400">
                FOTON = NÃO
              </div>
              <div className="text-2xl font-extrabold text-red-400 mt-1">{data.summary.nao}</div>
            </Card>
            <Card className="p-4 border-amber-500/30">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
                Sem Marcação
              </div>
              <div className="text-2xl font-extrabold text-amber-400 mt-1">{data.summary.pendente}</div>
            </Card>
            <Card className="p-4 border-indigo-500/35 col-span-2 lg:col-span-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-400">
                % Validado Fóton
              </div>
              <div className="text-2xl font-extrabold text-indigo-300 mt-1">{pctValidado}%</div>
            </Card>
          </div>
        );
      })()}

      {/* Gráfico Mensal FOTON */}
      {data && data.monthly_chart.length > 0 && (
        <Card className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-amber-400" />
              <h3 className="text-sm font-bold text-white">
                Quantidade por Mês Fecom — FOTON {ano ? `(${ano})` : ''}
              </h3>
            </div>
            <div className="flex items-center gap-3 text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-emerald-400 font-semibold">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" /> SIM
              </span>
              <span className="inline-flex items-center gap-1.5 text-red-400 font-semibold">
                <span className="w-2.5 h-2.5 rounded-sm bg-red-500 inline-block" /> NÃO
              </span>
              <span className="inline-flex items-center gap-1.5 text-neutral-400 font-semibold">
                <span className="w-2.5 h-2.5 rounded-sm bg-slate-500/60 inline-block" /> Total RAL
              </span>
            </div>
          </div>

          <div className="overflow-x-auto pb-2">
            <div className="min-w-[520px] flex items-end gap-3 h-48 pt-6 px-2 border-b border-white/10">
              {data.monthly_chart.map((pt) => {
                const simH = Math.max(pt.sim > 0 ? 6 : 0, Math.round((pt.sim / chartMax) * 140));
                const naoH = Math.max(pt.nao > 0 ? 6 : 0, Math.round((pt.nao / chartMax) * 140));
                const totH = Math.max(pt.total > 0 ? 6 : 0, Math.round((pt.total / chartMax) * 140));
                return (
                  <div key={pt.mes} className="flex-1 min-w-[56px] flex flex-col items-center gap-1.5">
                    <div className="flex items-end gap-1 h-36">
                      <div className="flex flex-col items-center">
                        <span className="text-[10px] font-bold text-emerald-400 mb-0.5">{pt.sim}</span>
                        <div
                          style={{ height: `${simH}px` }}
                          className="w-3.5 rounded-t bg-emerald-500 transition-all"
                          title={`${pt.mes} — SIM: ${pt.sim}`}
                        />
                      </div>
                      <div className="flex flex-col items-center">
                        <span className="text-[10px] font-bold text-red-400 mb-0.5">{pt.nao}</span>
                        <div
                          style={{ height: `${naoH}px` }}
                          className="w-3.5 rounded-t bg-red-500 transition-all"
                          title={`${pt.mes} — NÃO: ${pt.nao}`}
                        />
                      </div>
                      <div className="flex flex-col items-center">
                        <span className="text-[10px] font-bold text-neutral-400 mb-0.5">{pt.total}</span>
                        <div
                          style={{ height: `${totH}px` }}
                          className="w-3.5 rounded-t bg-slate-500/50 transition-all"
                          title={`${pt.mes} — Total RAL: ${pt.total}`}
                        />
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-neutral-300 uppercase">{pt.mes}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </Card>
      )}

      {/* Filtros */}
      <Card className="p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold text-neutral-300 uppercase tracking-wider">
          <Filter className="w-3.5 h-3.5 text-amber-400" />
          Filtros
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-neutral-400 mb-1">Ano</label>
            <Select
              value={ano}
              onChange={(e) => {
                setAno(e.target.value);
                setSelectedMeses([]);
              }}
            >
              <option value="TODOS">Todos os anos</option>
              {(data?.anos || []).map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-neutral-400 mb-1">SubCluster</label>
            <Select value={subcluster} onChange={(e) => setSubcluster(e.target.value)}>
              <option value="">Todos os SubClusters</option>
              {(data?.subclusters || []).map((sc) => (
                <option key={sc} value={sc}>
                  {sc}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-neutral-400 mb-1">Resposta FOTON</label>
            <Select value={fotonFilter} onChange={(e) => setFotonFilter(e.target.value)}>
              <option value="TODOS">Todos</option>
              <option value="SIM">SIM</option>
              <option value="NÃO">NÃO</option>
              <option value="PENDENTE">Sem resposta</option>
            </Select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-neutral-400 mb-1">
              Pesquisar (RalAno, Designação, Data...)
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar..."
                className="pl-9"
              />
            </div>
          </div>
        </div>

        {/* Seleção Múltipla de Mês Fecom */}
        {visibleMesesForYear.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-neutral-400 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                Mês Fecom (selecione um ou mais, ex.: dez-26; nov-26):
              </span>
              {selectedMeses.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedMeses([])}
                  className="text-[11px] text-amber-400 hover:underline cursor-pointer"
                >
                  Limpar meses ({selectedMeses.length})
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {visibleMesesForYear.map((m) => {
                const active = selectedMeses.includes(m);
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => toggleMes(m)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                      active
                        ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                        : 'bg-white/[0.04] border-white/10 text-neutral-400 hover:text-white'
                    }`}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </Card>

      {/* Tabela */}
      <Card className="overflow-hidden p-0">
        {loading && !data ? (
          <div className="py-14 flex items-center justify-center gap-2 text-sm text-neutral-400">
            <Loader2 className="w-5 h-5 animate-spin" />
            Carregando base RAL...
          </div>
        ) : !data?.has_file ? (
          <div className="py-14 text-center text-sm text-neutral-400">
            Faça o upload da planilha RAL na aba <strong>Base de Dados</strong> para visualizar o relatório FOTON.
          </div>
        ) : (data?.rows || []).length === 0 ? (
          <div className="py-14 text-center text-sm text-neutral-400">
            Nenhum registro encontrado para os filtros selecionados.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-white/[0.04] border-b border-white/10 text-neutral-300 font-bold">
                  <th className="py-2.5 px-3">RalAno</th>
                  <th className="py-2.5 px-3">Designação</th>
                  <th className="py-2.5 px-3">Data de Abertura</th>
                  <th className="py-2.5 px-3">Mês Fecom</th>
                  <th className="py-2.5 px-3">Data Abertura</th>
                  <th className="py-2.5 px-3">SubCluster</th>
                  {data.has_desig2 && <th className="py-2.5 px-3">Designação 2</th>}
                  <th className="py-2.5 px-3">Ano</th>
                  <th className="py-2.5 px-3 text-center">FOTON</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {data.rows.map((r) => {
                  const isSaving = savingKey === r.row_key;
                  return (
                    <tr key={r.row_key} className="hover:bg-white/[0.03]">
                      <td className="py-2 px-3 font-mono font-bold text-white whitespace-nowrap">
                        {r.ral_ano || '-'}
                      </td>
                      <td className="py-2 px-3 text-neutral-200 max-w-[260px] truncate" title={r.designacao}>
                        {r.designacao || '-'}
                      </td>
                      <td className="py-2 px-3 text-neutral-300 whitespace-nowrap">
                        {r.data_de_abertura || '-'}
                      </td>
                      <td className="py-2 px-3 font-semibold text-amber-400 whitespace-nowrap">
                        {r.mes_fecom || '-'}
                      </td>
                      <td className="py-2 px-3 text-neutral-300 whitespace-nowrap">
                        {r.data_abertura || '-'}
                      </td>
                      <td className="py-2 px-3 font-semibold text-sky-400 whitespace-nowrap">
                        {r.subcluster || '-'}
                      </td>
                      {data.has_desig2 && (
                        <td className="py-2 px-3 text-neutral-300 max-w-[220px] truncate" title={r.designacao_2}>
                          {r.designacao_2 || '-'}
                        </td>
                      )}
                      <td className="py-2 px-3 font-mono text-neutral-300 whitespace-nowrap">
                        {r.ano || '-'}
                      </td>
                      <td className="py-2 px-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => handleMark(r, 'SIM')}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                              r.foton === 'SIM'
                                ? 'bg-emerald-600 border-emerald-500 text-white'
                                : 'bg-white/[0.04] border-white/15 text-neutral-300 hover:border-emerald-400'
                            }`}
                          >
                            SIM
                          </button>
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => handleMark(r, 'NÃO')}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                              r.foton === 'NÃO'
                                ? 'bg-red-600 border-red-500 text-white'
                                : 'bg-white/[0.04] border-white/15 text-neutral-300 hover:border-red-400'
                            }`}
                          >
                            NÃO
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {data && data.total_filtered > data.rows.length && (
          <div className="px-4 py-2.5 text-[11px] text-neutral-400 border-t border-white/10">
            Exibindo os primeiros {data.rows.length} de {data.total_filtered} registros filtrados. Use os filtros ou exporte o `.csv` para baixar todos.
          </div>
        )}
      </Card>
    </div>
  );
}
