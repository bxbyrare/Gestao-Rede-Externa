import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, CheckCircle2, Save, RefreshCw, LayoutGrid, Table2 } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { Button, Card, PageHeader, Select, Textarea } from '../components/ui';
import { hasPermission, isCoordenador, useAuth } from '../state/AuthContext';

export type IndicatorRegion = 'Interior' | 'Capital';

const AREAS_BY_REGION: Record<IndicatorRegion, string[]> = {
  Interior: ['Baixada', 'Metropolitana', 'Norte Fluminense', 'Serra Fluminense', 'Sul Fluminense', 'Lagos'],
  Capital: ['Norte 1', 'Norte 2', 'Norte 3', 'Centro Zona Sul', 'Zona Oeste', 'Sul 2'],
};

const CAPITAL_AREA_ALIASES: Record<string, string> = {
  'centro zs': 'Centro Zona Sul',
  'centro zona sul': 'Centro Zona Sul',
  czs: 'Centro Zona Sul',
  'norte 1': 'Norte 1',
  no1: 'Norte 1',
  'norte 2': 'Norte 2',
  no2: 'Norte 2',
  'norte 3': 'Norte 3',
  no3: 'Norte 3',
  'zona oeste': 'Zona Oeste',
  oe1: 'Zona Oeste',
  'sul 2': 'Sul 2',
  sul2: 'Sul 2',
  su2: 'Sul 2',
};

const MONTH_NAMES_PT = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

function generateMonthsList(): string[] {
  const list: string[] = [];
  const years = [2025, 2026, 2027, 2028];
  for (const y of years) {
    const yr = String(y).slice(-2);
    for (const m of MONTH_NAMES_PT) {
      list.push(`${m}-${yr}`);
    }
  }
  return list;
}

const MONTHS_LIST = generateMonthsList();

function getCurrentMonthKey(): string {
  const now = new Date();
  const m = MONTH_NAMES_PT[now.getMonth()];
  const yr = String(now.getFullYear()).slice(-2);
  const key = `${m}-${yr}`;
  return MONTHS_LIST.includes(key) ? key : `${MONTH_NAMES_PT[now.getMonth()]}-26`;
}

const THRESHOLDS: Record<string, number> = { ral: 80, rec: 75, hfc: 80, gpon: 70, me11: 90, me3_hfc: 25, me3_gpon: 25 };

type Override = '' | 'red' | 'green' | 'black';
interface PctRow { area: string; total: number; fp: number; override_color: Override }
interface TimeRow { area: string; time: string; override_color: Override }

function defaultPctRows(areas: string[], values: Record<string, [number, number]> = {}): PctRow[] {
  return areas.map((area) => ({ area, total: values[area]?.[0] ?? 0, fp: values[area]?.[1] ?? 0, override_color: '' }));
}
function defaultTimeRows(areas: string[], values: Record<string, string> = {}): TimeRow[] {
  return areas.map((area) => ({ area, time: values[area] ?? '-', override_color: '' }));
}

function defaultData(region: IndicatorRegion = 'Interior') {
  const areas = AREAS_BY_REGION[region];
  if (region === 'Capital') {
    return {
      ral: defaultPctRows(areas),
      rec: defaultPctRows(areas),
      hfc: defaultPctRows(areas),
      gpon: defaultPctRows(areas),
      me11: defaultPctRows(areas),
      me3_hfc: defaultTimeRows(areas),
      me3_gpon: defaultTimeRows(areas),
      justificativas: '',
    };
  }
  return {
    ral: defaultPctRows(areas, { Baixada: [82, 7], Metropolitana: [53, 5], 'Norte Fluminense': [20, 1], 'Serra Fluminense': [32, 3], 'Sul Fluminense': [48, 0], Lagos: [13, 0] }),
    rec: defaultPctRows(areas, { Baixada: [75, 12], Metropolitana: [52, 13], 'Norte Fluminense': [8, 2], 'Serra Fluminense': [6, 0], 'Sul Fluminense': [25, 1], Lagos: [7, 1] }),
    hfc: defaultPctRows(areas, { Baixada: [4, 0], Metropolitana: [7, 1], 'Norte Fluminense': [0, 0], 'Serra Fluminense': [0, 0], 'Sul Fluminense': [2, 0], Lagos: [0, 0] }),
    gpon: defaultPctRows(areas, { Baixada: [5, 2], Metropolitana: [10, 6], 'Norte Fluminense': [1, 0], 'Serra Fluminense': [3, 0], 'Sul Fluminense': [6, 2], Lagos: [5, 1] }),
    me11: defaultPctRows(areas, { Baixada: [0, 0], Metropolitana: [0, 0], 'Norte Fluminense': [0, 0], 'Serra Fluminense': [0, 0], 'Sul Fluminense': [0, 0], Lagos: [0, 0] }),
    me3_hfc: defaultTimeRows(areas, { Baixada: '20.07', Metropolitana: '34.06', 'Norte Fluminense': '1.99', 'Serra Fluminense': '1.92', 'Sul Fluminense': '8.54', Lagos: '-' }),
    me3_gpon: defaultTimeRows(areas, { Baixada: '48.53', Metropolitana: '5.97', 'Norte Fluminense': '17.15', 'Serra Fluminense': '0', 'Sul Fluminense': '1.58', Lagos: '0' }),
    justificativas: '',
  };
}

type IndicatorData = ReturnType<typeof defaultData>;

function canonicalAreaName(raw: string, region: IndicatorRegion): string {
  if (region !== 'Capital') return raw;
  return CAPITAL_AREA_ALIASES[raw.trim().toLowerCase()] || raw;
}

function normalizeRegionData(raw: IndicatorData | null | undefined, region: IndicatorRegion): IndicatorData {
  const fallback = defaultData(region);
  if (!raw) return fallback;
  const expectedAreas = AREAS_BY_REGION[region];

  const normPct = (rows: PctRow[] | undefined, defRows: PctRow[]): PctRow[] => {
    if (!Array.isArray(rows) || rows.length === 0) return defRows;
    const byArea = new Map<string, PctRow>();
    rows.forEach((r) => {
      const canon = canonicalAreaName(r.area, region);
      byArea.set(canon, { ...r, area: canon });
    });
    return expectedAreas.map((area, idx) => ({
      area,
      total: byArea.get(area)?.total ?? rows[idx]?.total ?? 0,
      fp: byArea.get(area)?.fp ?? rows[idx]?.fp ?? 0,
      override_color: byArea.get(area)?.override_color ?? rows[idx]?.override_color ?? '',
    }));
  };

  const normTime = (rows: TimeRow[] | undefined, defRows: TimeRow[]): TimeRow[] => {
    if (!Array.isArray(rows) || rows.length === 0) return defRows;
    const byArea = new Map<string, TimeRow>();
    rows.forEach((r) => {
      const canon = canonicalAreaName(r.area, region);
      byArea.set(canon, { ...r, area: canon });
    });
    return expectedAreas.map((area, idx) => ({
      area,
      time: byArea.get(area)?.time ?? rows[idx]?.time ?? '-',
      override_color: byArea.get(area)?.override_color ?? rows[idx]?.override_color ?? '',
    }));
  };

  return {
    ral: normPct(raw.ral, fallback.ral),
    rec: normPct(raw.rec, fallback.rec),
    hfc: normPct(raw.hfc, fallback.hfc),
    gpon: normPct(raw.gpon, fallback.gpon),
    me11: normPct(raw.me11, fallback.me11),
    me3_hfc: normTime(raw.me3_hfc, fallback.me3_hfc),
    me3_gpon: normTime(raw.me3_gpon, fallback.me3_gpon),
    justificativas: raw.justificativas ?? '',
  };
}

function cycleOverride(o: Override): Override {
  if (o === 'red') return 'green';
  if (o === 'green') return 'black';
  if (o === 'black') return '';
  return 'red';
}

function pctOf(row: PctRow): number | null {
  return row.total > 0 ? Math.max(0, ((row.total - row.fp) / row.total) * 100) : null;
}

function cellClass(override: Override, belowTarget: boolean) {
  if (override === 'green') return 'bg-[var(--color-success)] text-black';
  if (override === 'red') return 'bg-[var(--color-danger)] text-white';
  if (override === 'black') return '';
  return belowTarget ? 'bg-[var(--color-danger)] text-white' : '';
}

function PctTable({
  title,
  keyName,
  regionLabel,
  rows,
  onChange,
}: {
  title: string;
  keyName: string;
  regionLabel: IndicatorRegion;
  rows: PctRow[];
  onChange: (rows: PctRow[]) => void;
}) {
  const threshold = THRESHOLDS[keyName];
  const sumTotal = rows.reduce((s, r) => s + r.total, 0);
  const sumFp = rows.reduce((s, r) => s + r.fp, 0);
  const totalPct = sumTotal > 0 ? Math.max(0, ((sumTotal - sumFp) / sumTotal) * 100) : null;

  function update(idx: number, patch: Partial<PctRow>) {
    const next = rows.map((r, i) => (i === idx ? { ...r, ...patch } : r));
    onChange(next);
  }

  return (
    <Card className="p-4 overflow-x-auto">
      <h3 className="font-bold text-sm mb-3">
        {title} <span className="text-[var(--color-text-faint)] font-normal">(meta ≥ {threshold}%)</span>
      </h3>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[10px] uppercase tracking-wider text-[var(--color-text-faint)] border-b border-white/10">
            <th className="py-2 pr-2">Área</th>
            <th className="py-2 px-2">%</th>
            <th className="py-2 px-2">Total</th>
            <th className="py-2 px-2">FP</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => {
            const pct = pctOf(row);
            return (
              <tr key={row.area} className="border-b border-white/5 last:border-0">
                <td className="py-1.5 pr-2 font-medium">{row.area}</td>
                <td className="py-1.5 px-2">
                  <button
                    onClick={() => update(idx, { override_color: cycleOverride(row.override_color) })}
                    className={`w-full rounded px-2 py-1 font-bold text-center ${cellClass(row.override_color, pct !== null && pct < threshold)}`}
                    title="Clique para alternar cor"
                  >
                    {pct === null ? '-' : `${pct.toFixed(2)}%`}
                  </button>
                </td>
                <td className="py-1.5 px-2">
                  <input
                    type="number"
                    value={row.total}
                    onChange={(e) => update(idx, { total: Number(e.target.value) })}
                    className="w-20 h-8 px-2 rounded bg-white/[0.03] border border-white/10 text-sm"
                  />
                </td>
                <td className="py-1.5 px-2">
                  <input
                    type="number"
                    value={row.fp}
                    onChange={(e) => update(idx, { fp: Number(e.target.value) })}
                    className="w-20 h-8 px-2 rounded bg-white/[0.03] border border-white/10 text-sm"
                  />
                </td>
              </tr>
            );
          })}
          <tr className="font-extrabold">
            <td className="py-2 pr-2">{regionLabel}</td>
            <td className="py-2 px-2">{totalPct === null ? '-' : `${totalPct.toFixed(2)}%`}</td>
            <td className="py-2 px-2">{sumTotal}</td>
            <td className="py-2 px-2">{sumFp}</td>
          </tr>
        </tbody>
      </table>
    </Card>
  );
}

function TimeTable({
  title,
  keyName,
  rows,
  onChange,
}: {
  title: string;
  keyName: string;
  rows: TimeRow[];
  onChange: (rows: TimeRow[]) => void;
}) {
  const threshold = THRESHOLDS[keyName];
  function update(idx: number, patch: Partial<TimeRow>) {
    onChange(rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }
  return (
    <Card className="p-4 overflow-x-auto">
      <h3 className="font-bold text-sm mb-3">
        {title} <span className="text-[var(--color-text-faint)] font-normal">(meta ≤ {threshold})</span>
      </h3>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[10px] uppercase tracking-wider text-[var(--color-text-faint)] border-b border-white/10">
            <th className="py-2 pr-2">Área</th>
            <th className="py-2 px-2">Tempo</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => {
            const num = parseFloat(row.time.replace(',', '.'));
            const above = !isNaN(num) && num > threshold;
            return (
              <tr key={row.area} className="border-b border-white/5 last:border-0">
                <td className="py-1.5 pr-2 font-medium">{row.area}</td>
                <td className="py-1.5 px-2">
                  <input
                    value={row.time}
                    onClick={() => update(idx, { override_color: cycleOverride(row.override_color) })}
                    onChange={(e) => update(idx, { time: e.target.value })}
                    className={`w-24 h-8 px-2 rounded border border-white/10 text-sm text-center cursor-pointer ${cellClass(row.override_color, above)}`}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

interface TapeteCell {
  month_idx: number;
  value: number | null;
  display: string;
  total?: number;
  fp?: number;
  status: 'red' | 'green' | 'empty';
}

interface TapeteTable {
  key: string;
  label: string;
  kind: 'pct' | 'time';
  target: number;
  rows: { area: string; months: TapeteCell[] }[];
}

interface TapetePayload {
  region: IndicatorRegion;
  year: number;
  areas: string[];
  months: string[];
  tables: TapeteTable[];
}

export default function IndicatorsPage() {
  const { user } = useAuth();
  const canEdit = !user || isCoordenador(user) || hasPermission(user, 'indicadores.edit');
  const [viewMode, setViewMode] = useState<'mensal' | 'tapete'>('mensal');
  const [region, setRegion] = useState<IndicatorRegion>('Interior');
  const [month, setMonth] = useState<string>(getCurrentMonthKey);
  const [data, setData] = useState<IndicatorData>(() => defaultData('Interior'));
  const [status, setStatus] = useState('');
  const [isSavingJustificativa, setIsSavingJustificativa] = useState(false);
  const [justificativaFeedback, setJustificativaFeedback] = useState<string | null>(null);
  const [isSyncingRal, setIsSyncingRal] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Tapete Colorido state
  const [tapeteYear, setTapeteYear] = useState<number>(2026);
  const [tapeteArea, setTapeteArea] = useState<string>('');
  const [tapeteData, setTapeteData] = useState<TapetePayload | null>(null);
  const [tapeteLoading, setTapeteLoading] = useState(false);

  const dbMonthKey = region === 'Capital' ? `cap-${month}` : month;

  useEffect(() => {
    setStatus('');
    api.get<{ month: string; data: IndicatorData | null }>('/api/indicators', { month: dbMonthKey, region }).then((res) => {
      setData(normalizeRegionData(res.data, region));
    });
  }, [dbMonthKey, region]);

  const loadTapete = useCallback(async () => {
    setTapeteLoading(true);
    try {
      const res = await api.get<TapetePayload>('/api/indicators/tapete', { region, year: tapeteYear });
      setTapeteData(res);
    } catch {
      setTapeteData(null);
    } finally {
      setTapeteLoading(false);
    }
  }, [region, tapeteYear]);

  useEffect(() => {
    if (viewMode === 'tapete') {
      void loadTapete();
    }
  }, [viewMode, loadTapete]);

  useEffect(() => {
    setTapeteArea('');
  }, [region]);

  useEffect(() => {
    return () => {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
    };
  }, []);

  const scheduleSave = useCallback((next: IndicatorData) => {
    setStatus('Salvando...');
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      try {
        await api.post('/api/indicators', { month: dbMonthKey, region, data: next });
        setStatus('Salvo automaticamente.');
      } catch {
        setStatus('Erro ao salvar.');
      }
    }, 500);
  }, [dbMonthKey, region]);

  function updateField<K extends keyof IndicatorData>(key: K, value: IndicatorData[K]) {
    if (!canEdit) return;
    setData((d) => {
      const next = { ...d, [key]: value };
      scheduleSave(next);
      return next;
    });
  }

  async function handleSaveJustificativa() {
    setIsSavingJustificativa(true);
    setJustificativaFeedback(null);
    try {
      await Promise.all([
        api.post('/api/indicators', { month: dbMonthKey, region, data }),
        api.post('/api/indicators/justificativa', {
          month: dbMonthKey,
          region,
          justificativa: data.justificativas || '',
        }),
      ]);
      const nowTime = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      setJustificativaFeedback(`Justificativa salva com sucesso para ${region} (${month.toUpperCase()})!`);
      setStatus(`Justificativa salva às ${nowTime}`);
      setTimeout(() => setJustificativaFeedback(null), 4000);
    } catch (err: any) {
      alert(err?.message || 'Erro ao salvar justificativa.');
    } finally {
      setIsSavingJustificativa(false);
    }
  }

  function handleExportCsv() {
    window.location.href = `/api/indicators/export?month=${encodeURIComponent(dbMonthKey)}&region=${encodeURIComponent(region)}`;
  }

  function handleExportTapeteXlsx() {
    window.location.href = `/api/indicators/tapete/export?region=${encodeURIComponent(region)}&year=${tapeteYear}&area=${encodeURIComponent(tapeteArea)}`;
  }

  return (
    <div>
      <PageHeader
        title="Indicadores"
        subtitle={`Acompanhamento mensal de metas por área — ${region}`}
        actions={
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {status && <span className="text-xs text-[var(--color-text-faint)]">{status}</span>}
            <div className="inline-flex rounded-xl bg-white/5 border border-white/10 p-1">
              <button
                type="button"
                onClick={() => setViewMode('mensal')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                  viewMode === 'mensal' ? 'bg-[var(--color-primary)] text-white' : 'text-[var(--color-text-muted)] hover:text-white'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                Visão Mensal
              </button>
              <button
                type="button"
                onClick={() => setViewMode('tapete')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                  viewMode === 'tapete' ? 'bg-[var(--color-primary)] text-white' : 'text-[var(--color-text-muted)] hover:text-white'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Tapete Colorido
              </button>
            </div>

            <Select
              value={region}
              onChange={(e) => setRegion(e.target.value as IndicatorRegion)}
              className="!w-auto font-semibold"
              aria-label="Selecionar Regional (Interior ou Capital)"
            >
              <option value="Interior">INTERIOR</option>
              <option value="Capital">CAPITAL</option>
            </Select>

            {viewMode === 'mensal' ? (
              <>
                <Select value={month} onChange={(e) => setMonth(e.target.value)} className="!w-auto">
                  {MONTHS_LIST.map((m) => <option key={m} value={m}>{m.toUpperCase()}</option>)}
                </Select>
                <Button
                  variant="outline"
                  onClick={handleExportCsv}
                  title={`Exportar indicadores de ${region} (${month.toUpperCase()}) em formato CSV`}
                >
                  <Download className="w-4 h-4 text-[var(--color-primary)]" />
                  <span>Exportar CSV</span>
                </Button>
                {canEdit && (
                  <Button
                    variant="outline"
                    onClick={async () => {
                      setIsSyncingRal(true);
                      setStatus('Calculando RAL...');
                      try {
                        const syncRes = await api.post<{ success: boolean; updated_months: number }>('/api/indicators/sync-ral', { all_months: false });
                        const fresh = await api.get<{ month: string; data: IndicatorData | null }>('/api/indicators', { month: dbMonthKey, region });
                        setData(normalizeRegionData(fresh.data, region));
                        setStatus(`RAL atualizado (${syncRes.updated_months} tabela(s))`);
                      } catch (err) {
                        setStatus(err instanceof ApiError ? err.message : 'Erro ao atualizar RAL');
                      } finally {
                        setIsSyncingRal(false);
                      }
                    }}
                    disabled={isSyncingRal}
                    title="Calcular e atualizar RAL do mês corrente a partir da aba Analítico da base RAL"
                  >
                    <RefreshCw className={`w-4 h-4 text-emerald-400 ${isSyncingRal ? 'animate-spin' : ''}`} />
                    <span>{isSyncingRal ? 'Atualizando...' : 'Atualizar RAL'}</span>
                  </Button>
                )}
              </>
            ) : (
              <>
                <Select value={String(tapeteYear)} onChange={(e) => setTapeteYear(Number(e.target.value))} className="!w-auto font-semibold">
                  <option value="2025">2025</option>
                  <option value="2026">2026</option>
                  <option value="2027">2027</option>
                </Select>
                <Select value={tapeteArea} onChange={(e) => setTapeteArea(e.target.value)} className="!w-auto">
                  <option value="">Todas as Áreas ({region})</option>
                  {AREAS_BY_REGION[region].map((a) => (
                    <option key={a} value={a}>{a}</option>
                  ))}
                </Select>
                <Button variant="outline" onClick={handleExportTapeteXlsx} title="Exportar Tapete Colorido em Excel (.xlsx) com cores das metas">
                  <Download className="w-4 h-4 text-[var(--color-primary)]" />
                  <span>Exportar Planilha (.xlsx)</span>
                </Button>
              </>
            )}
          </div>
        }
      />

      {viewMode === 'tapete' ? (
        <div className="space-y-4">
          {tapeteLoading ? (
            <Card className="p-10 text-center text-sm text-[var(--color-text-muted)]">Carregando Tapete Colorido...</Card>
          ) : !tapeteData ? (
            <Card className="p-10 text-center text-sm text-[var(--color-text-muted)]">Não foi possível carregar os dados do Tapete Colorido.</Card>
          ) : (
            tapeteData.tables.map((tbl) => {
              const visibleRows = tapeteArea
                ? tbl.rows.filter((r) => r.area.toLowerCase() === tapeteArea.toLowerCase())
                : tbl.rows;
              return (
                <Card key={tbl.key} className="p-4 overflow-x-auto">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h3 className="font-bold text-sm">
                      {tbl.label}{' '}
                      <span className="text-[var(--color-text-faint)] font-normal">
                        ({tbl.kind === 'pct' ? `Meta ≥ ${tbl.target}%` : `Meta ≤ ${tbl.target}`}) · {tapeteData.region} {tapeteData.year}
                      </span>
                    </h3>
                    <div className="flex items-center gap-3 text-[11px]">
                      <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-emerald-600 inline-block" /> Na meta</span>
                      <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-red-600 inline-block" /> Fora da meta</span>
                    </div>
                  </div>
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="text-[10px] uppercase tracking-wider text-[var(--color-text-faint)] border-b border-white/10">
                        <th className="py-2 pr-3 text-left min-w-[140px]">Área</th>
                        {tapeteData.months.map((mLbl) => (
                          <th key={mLbl} className="py-2 px-1.5 text-center min-w-[58px]">{mLbl}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {visibleRows.map((aRow) => (
                        <tr key={aRow.area} className="border-b border-white/5 last:border-0">
                          <td className="py-1.5 pr-3 font-semibold whitespace-nowrap">{aRow.area}</td>
                          {aRow.months.map((cell) => (
                            <td key={cell.month_idx} className="p-1 text-center">
                              <div
                                title={cell.total ? `Total: ${cell.total} | FP: ${cell.fp}` : undefined}
                                className={`rounded px-1.5 py-1.5 font-bold ${
                                  cell.status === 'red'
                                    ? 'bg-red-600 text-white'
                                    : cell.status === 'green'
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-white/[0.03] text-[var(--color-text-faint)]'
                                }`}
                              >
                                {cell.display}
                              </div>
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Card>
              );
            })
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <PctTable title="RAL" keyName="ral" regionLabel={region} rows={data.ral} onChange={(rows) => updateField('ral', rows)} />
            <PctTable title="REC" keyName="rec" regionLabel={region} rows={data.rec} onChange={(rows) => updateField('rec', rows)} />
            <PctTable title="HFC" keyName="hfc" regionLabel={region} rows={data.hfc} onChange={(rows) => updateField('hfc', rows)} />
            <PctTable title="GPON" keyName="gpon" regionLabel={region} rows={data.gpon} onChange={(rows) => updateField('gpon', rows)} />
            <PctTable title="ME1" keyName="me11" regionLabel={region} rows={data.me11} onChange={(rows) => updateField('me11', rows)} />
            <TimeTable title="ME3 - HFC" keyName="me3_hfc" rows={data.me3_hfc} onChange={(rows) => updateField('me3_hfc', rows)} />
            <TimeTable title="ME3 - GPON" keyName="me3_gpon" rows={data.me3_gpon} onChange={(rows) => updateField('me3_gpon', rows)} />
          </div>

          <Card className="p-5 border border-white/10 shadow-xl relative">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
              <div>
                <h3 className="font-bold text-base text-white flex items-center gap-2">
                  <span>Justificativas ({region})</span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-white/10 text-[var(--color-primary)]">
                    {month.toUpperCase()}
                  </span>
                </h3>
                <p className="text-xs text-[var(--color-text-faint)] mt-0.5">
                  Análise operacional e justificativas de metas para {region} referente a {month.toUpperCase()}.
                </p>
              </div>
              {justificativaFeedback && (
                <div className="text-xs font-semibold px-3.5 py-1.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-2 animate-in fade-in">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>{justificativaFeedback}</span>
                </div>
              )}
            </div>

            <Textarea
              rows={5}
              value={data.justificativas}
              onChange={(e) => updateField('justificativas', e.target.value)}
              placeholder={`Descreva aqui as justificativas dos indicadores de ${region} para o mês de ${month.toUpperCase()} (ex: impactos climáticos, rompimentos de terceiros, planos de mitigação operacional)...`}
              className="w-full text-sm leading-relaxed p-4 bg-white/[0.02] border-white/10 rounded-xl focus:border-[var(--color-primary)]/50 focus:bg-white/[0.04]"
            />

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 mt-4 pt-3 border-t border-white/5">
              <div className="text-xs text-[var(--color-text-muted)] flex items-center gap-2">
                <span>Período ativo:</span>
                <span className="font-bold text-white uppercase">{month}</span>
                <span>•</span>
                <span>Regional:</span>
                <span className="font-bold text-white uppercase">{region}</span>
              </div>

              <Button
                variant="primary"
                onClick={handleSaveJustificativa}
                disabled={isSavingJustificativa}
                className="!bg-[#e20613] !border-[#e20613] !text-white hover:!bg-[#c20511] font-bold px-6 h-10 shadow-lg shadow-[#e20613]/25 gap-2"
              >
                {isSavingJustificativa ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Salvando Justificativa...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Salvar Justificativa ({month.toUpperCase()})</span>
                  </>
                )}
              </Button>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
