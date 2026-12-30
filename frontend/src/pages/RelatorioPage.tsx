import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Flame,
  Layers,
  Loader2,
  MessageSquareText,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  TrendingUp,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { Button, Card, Input, PageHeader, Select } from '../components/ui';
import AnopSection from '../components/AnopSection';
import FotonSection from '../components/FotonSection';
import { hasPermission, useAuth } from '../state/AuthContext';

interface WfcUploadMeta {
  id: number;
  filename: string;
  headers: string[];
  column_map: Record<string, unknown>;
  row_count: number;
  uploaded_by_name: string;
  uploaded_at: string;
}

interface WfcDailySnapshot {
  id: number;
  snapshot_date: string;
  label: string;
  total_rj: number;
  capital_rj: number;
  interior_rj: number;
  total_es: number;
  total_geral: number;
  note: string;
  recorded_by: string;
  updated_at: string;
}

interface WfcRow {
  id: number;
  row_index: number;
  status: string;
  area: string;
  construtora: string;
  classe: string;
  cidade: string;
  uf: string;
  ref_date: string;
  prioridade: 'sim' | 'não';
  raw: Record<string, string>;
}

function normText(val: unknown): string {
  return String(val ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isStatusPendenteTecnico(status: string): boolean {
  const n = normText(status);
  return n.includes('pendente') && n.includes('tecnico');
}

function isStatusPendente(status: string): boolean {
  const n = normText(status);
  return n.includes('pendente');
}

function normalizeClasseFoCoaxial(classe: string): 'FO' | 'Coaxial' | null {
  const n = normText(classe);
  if (!n) return null;
  if (n.includes('coaxial') || n === 'hfc') return 'Coaxial';
  if (n === 'fo' || n.startsWith('fo ') || n.includes('fibra') || n.includes('optica')) return 'FO';
  return null;
}

const INTERIOR_AREAS = [
  'BAIXADA FLUMINENSE',
  'SERRA FLUMINENSE',
  'METROPOLITANA',
  'NORTE FLUMINENSE',
  'LAGOS',
  'SUL FLUMINENSE',
];

const CAPITAL_AREAS = [
  'OESTE RJ',
  'NORTE 1 RJ',
  'SUL 2 RJ',
  'NORTE 2 RJ',
  'SUL 1 RJ',
  'NORTE 3 RJ',
];

const ES_AREAS = [
  'MTP SUL ES',
  'MTP NORTE ES',
  'NORTE ES',
  'SUL ES',
];

function inferRowUf(r: WfcRow): 'RJ' | 'ES' | '' {
  const rawUf = r.uf.trim().toUpperCase();
  if (rawUf === 'RJ' || rawUf === 'ES') return rawUf;
  const nArea = normText(r.area);
  if (ES_AREAS.some((a) => normText(a) === nArea) || /\bes\b/.test(nArea)) return 'ES';
  if (
    INTERIOR_AREAS.some((a) => normText(a) === nArea) ||
    CAPITAL_AREAS.some((a) => normText(a) === nArea) ||
    /\brj\b/.test(nArea) ||
    nArea.includes('fluminense')
  ) {
    return 'RJ';
  }
  return '';
}

function classifyRegion(area: string, uf: 'RJ' | 'ES' | ''): 'interior' | 'capital' | 'es' {
  const n = normText(area);
  if (ES_AREAS.some((a) => normText(a) === n) || uf === 'ES' || /\bes\b/.test(n)) return 'es';
  if (CAPITAL_AREAS.some((a) => normText(a) === n) || /\brj\b/.test(n)) return 'capital';
  if (INTERIOR_AREAS.some((a) => normText(a) === n) || n.includes('fluminense') || n === 'lagos' || n === 'metropolitana') {
    return 'interior';
  }
  return 'interior';
}

interface RegionTableRow {
  area: string;
  qtd: number;
  fibra: number;
  coaxial: number;
}

function buildRegionTable(
  canonicalAreas: string[],
  countsMap: Map<string, { fibra: number; coaxial: number }>
): { rows: RegionTableRow[]; total: RegionTableRow } {
  const used = new Set<string>();
  const rows: RegionTableRow[] = [];

  for (const area of canonicalAreas) {
    const key = normText(area);
    used.add(key);
    const c = countsMap.get(key) || { fibra: 0, coaxial: 0 };
    rows.push({
      area,
      qtd: c.fibra + c.coaxial,
      fibra: c.fibra,
      coaxial: c.coaxial,
    });
  }

  for (const [key, c] of countsMap.entries()) {
    if (used.has(key)) continue;
    rows.push({
      area: key.toUpperCase(),
      qtd: c.fibra + c.coaxial,
      fibra: c.fibra,
      coaxial: c.coaxial,
    });
  }

  const total = rows.reduce(
    (acc, r) => ({
      area: 'Total',
      qtd: acc.qtd + r.qtd,
      fibra: acc.fibra + r.fibra,
      coaxial: acc.coaxial + r.coaxial,
    }),
    { area: 'Total', qtd: 0, fibra: 0, coaxial: 0 }
  );

  return { rows, total };
}

interface DayPoint {
  iso: string;
  label: string;
  count: number;
}

function buildLast15DaysSeries(rows: WfcRow[], ufTarget: 'RJ' | 'ES'): DayPoint[] {
  const countsByDate = new Map<string, number>();
  let maxDateStr = '';

  for (const r of rows) {
    if (inferRowUf(r) !== ufTarget) continue;
    if (!isStatusPendente(r.status)) continue;
    if (!r.ref_date) continue;
    countsByDate.set(r.ref_date, (countsByDate.get(r.ref_date) || 0) + 1);
    if (!maxDateStr || r.ref_date > maxDateStr) {
      maxDateStr = r.ref_date;
    }
  }

  const endDate = maxDateStr ? new Date(`${maxDateStr}T12:00:00`) : new Date();
  const series: DayPoint[] = [];
  for (let offset = 14; offset >= 0; offset--) {
    const d = new Date(endDate);
    d.setDate(endDate.getDate() - offset);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const iso = `${yyyy}-${mm}-${dd}`;
    series.push({
      iso,
      label: `${dd}/${mm}`,
      count: countsByDate.get(iso) || 0,
    });
  }
  return series;
}

function LineChart15Days({
  title,
  uf,
  accentColor,
  points,
}: {
  title: string;
  uf: 'RJ' | 'ES';
  accentColor: string;
  points: DayPoint[];
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const total = points.reduce((acc, p) => acc + p.count, 0);
  const peak = points.reduce((acc, p) => Math.max(acc, p.count), 0);
  const maxVal = Math.max(peak, 4);

  const width = 620;
  const height = 220;
  const padL = 36;
  const padR = 16;
  const padT = 22;
  const padB = 32;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const coords = points.map((p, idx) => {
    const x = padL + (points.length > 1 ? (idx / (points.length - 1)) * plotW : plotW / 2);
    const y = padT + plotH - (p.count / maxVal) * plotH;
    return { ...p, x, y };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  const gradId = `wfc-grad-${uf}`;

  return (
    <Card className="p-5 bg-[#0F1422] border-white/10 space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2">
            <span
              className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border"
              style={{
                color: accentColor,
                borderColor: `${accentColor}55`,
                backgroundColor: `${accentColor}1A`,
              }}
            >
              {uf}
            </span>
            <h3 className="text-sm font-bold text-white">{title}</h3>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            Quantidade diária de WFCs pendentes nos últimos 15 dias
          </p>
        </div>
        <div className="flex items-center gap-3 text-right">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Acumulado</div>
            <div className="text-base font-extrabold text-white font-mono">{total}</div>
          </div>
          <div className="h-7 w-px bg-white/10" />
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Pico diário</div>
            <div className="text-base font-extrabold font-mono" style={{ color: accentColor }}>
              {peak}
            </div>
          </div>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-52 min-w-[440px] select-none">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={accentColor} stopOpacity="0.35" />
              <stop offset="100%" stopColor={accentColor} stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {[0, 0.25, 0.5, 0.75, 1].map((frac, idx) => {
            const y = padT + plotH * (1 - frac);
            const labelVal = Math.round(maxVal * frac);
            return (
              <g key={idx}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="rgba(255,255,255,0.08)"
                  strokeDasharray="3 3"
                />
                <text
                  x={padL - 8}
                  y={y + 3}
                  textAnchor="end"
                  fill="#94a3b8"
                  fontSize="10"
                  fontFamily="monospace"
                >
                  {labelVal}
                </text>
              </g>
            );
          })}

          {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke={accentColor}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {coords.map((c, idx) => {
            const isHot = hoveredIdx === idx;
            return (
              <g
                key={c.iso}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <circle
                  cx={c.x}
                  cy={c.y}
                  r={isHot ? 5.5 : 3.5}
                  fill={isHot ? '#ffffff' : accentColor}
                  stroke={accentColor}
                  strokeWidth="2"
                />
                {(c.count > 0 || isHot) && (
                  <text
                    x={c.x}
                    y={c.y - 9}
                    textAnchor="middle"
                    fill={isHot ? '#ffffff' : '#cbd5e1'}
                    fontSize="10"
                    fontWeight="bold"
                    fontFamily="monospace"
                  >
                    {c.count}
                  </text>
                )}
                {(idx % 2 === 0 || idx === coords.length - 1 || isHot) && (
                  <text
                    x={c.x}
                    y={height - 10}
                    textAnchor="middle"
                    fill={isHot ? '#ffffff' : '#94a3b8'}
                    fontSize="9.5"
                    fontFamily="monospace"
                  >
                    {c.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </Card>
  );
}

function WfcDailyHistoryChart({
  snapshots,
  showRj,
  showEs,
  showGeral,
}: {
  snapshots: WfcDailySnapshot[];
  showRj: boolean;
  showEs: boolean;
  showGeral: boolean;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const seriesDefs = [
    ...(showRj ? [{ key: 'total_rj' as const, label: 'WFC RJ (FFA)', color: '#0369a1' }] : []),
    ...(showEs ? [{ key: 'total_es' as const, label: 'WFC ES (FFA)', color: '#dc2626' }] : []),
    ...(showGeral ? [{ key: 'total_geral' as const, label: 'Total Geral (RJ + ES)', color: '#059669' }] : []),
  ];

  const allValues = snapshots.flatMap((s) => seriesDefs.map((sd) => s[sd.key]));
  const peak = allValues.reduce((m, v) => Math.max(m, v), 0);
  const minRaw = allValues.length > 0 ? Math.min(...allValues) : 0;
  const minVal = allValues.length > 0 ? Math.max(0, Math.floor((minRaw * 0.75) / 100) * 100) : 0;
  const maxVal = Math.max(peak > 0 ? Math.ceil((peak * 1.15) / 100) * 100 : 100, minVal + 100);
  const span = Math.max(1, maxVal - minVal);

  const width = 760;
  const height = 270;
  const padL = 48;
  const padR = 28;
  const padT = 30;
  const padB = 36;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const xAt = (idx: number) =>
    padL + (snapshots.length > 1 ? (idx / (snapshots.length - 1)) * plotW : plotW / 2);
  const yAt = (val: number) => padT + plotH - ((val - minVal) / span) * plotH;

  const titleParts = seriesDefs.map((s) => s.label).join(' · ') || 'WFC Pendências - FFA';

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">{titleParts}</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Evolução diária de pendências anotadas com referência da tabela WFC
          </p>
        </div>
        <div className="flex items-center gap-4 flex-wrap text-right">
          {seriesDefs.map((sd) => {
            const latestVal = snapshots.length > 0 ? snapshots[snapshots.length - 1][sd.key] : 0;
            const peakVal = snapshots.reduce((m, s) => Math.max(m, s[sd.key]), 0);
            return (
              <div key={sd.key} className="flex items-center gap-2.5 px-2.5 py-1 rounded-lg bg-slate-100/80 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: sd.color }} />
                <div className="text-left">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {sd.label}
                  </div>
                  <div className="text-xs font-extrabold font-mono text-slate-900 dark:text-white">
                    Atual: {latestVal} <span className="text-slate-400 font-normal">| Pico: {peakVal}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {snapshots.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-300 dark:border-white/10 rounded-xl">
          Nenhum valor diário anotado ainda. Clique em <strong className="text-slate-800 dark:text-slate-200">Registrar Hoje da Tabela</strong> ou adicione os dias abaixo para gerar o gráfico.
        </div>
      ) : (
        <div className="w-full overflow-x-auto">
          <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-64 min-w-[540px] select-none">
            {[0, 0.25, 0.5, 0.75, 1].map((frac, idx) => {
              const y = padT + plotH * (1 - frac);
              const labelVal = Math.round(minVal + span * frac);
              return (
                <g key={idx}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={width - padR}
                    y2={y}
                    stroke="rgba(100,116,139,0.22)"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={padL - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    fill="#475569"
                    fontSize="10"
                    fontWeight="bold"
                    fontFamily="monospace"
                  >
                    {labelVal}
                  </text>
                </g>
              );
            })}

            {seriesDefs.map((sd) => {
              const pts = snapshots.map((s, idx) => ({
                ...s,
                val: s[sd.key],
                x: xAt(idx),
                y: yAt(s[sd.key]),
              }));
              const linePath = pts
                .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
                .join(' ');
              return (
                <g key={sd.key}>
                  {linePath && (
                    <path
                      d={linePath}
                      fill="none"
                      stroke={sd.color}
                      strokeWidth="2.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  {pts.map((c, idx) => {
                    const isHot = hoveredIdx === idx;
                    return (
                      <g
                        key={`${sd.key}-${c.id || c.snapshot_date}`}
                        onMouseEnter={() => setHoveredIdx(idx)}
                        onMouseLeave={() => setHoveredIdx(null)}
                        className="cursor-pointer"
                      >
                        <circle
                          cx={c.x}
                          cy={c.y}
                          r={isHot ? 5.5 : 4}
                          fill="#000000"
                          stroke={sd.color}
                          strokeWidth="2"
                        />
                        <text
                          x={c.x}
                          y={c.y - 9}
                          textAnchor="middle"
                          fill="#000000"
                          stroke="#ffffff"
                          strokeWidth="3"
                          paintOrder="stroke"
                          fontSize="10.5"
                          fontWeight="bold"
                          fontFamily="monospace"
                        >
                          {c.val}
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            })}

            {snapshots.map((s, idx) => {
              const isHot = hoveredIdx === idx;
              const step = Math.max(1, Math.ceil(snapshots.length / 10));
              const showXLabel = idx % step === 0 || idx === snapshots.length - 1 || isHot;
              if (!showXLabel) return null;
              return (
                <text
                  key={`xlabel-${s.id || s.snapshot_date}`}
                  x={xAt(idx)}
                  y={height - 10}
                  textAnchor="middle"
                  fill={isHot ? '#000000' : '#475569'}
                  fontSize="10"
                  fontWeight={isHot ? 'bold' : 'normal'}
                  fontFamily="monospace"
                >
                  {s.label}
                </text>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}

export default function RelatorioPage() {
  const { user } = useAuth();
  const canUpload = hasPermission(user, 'relatorio.create') || hasPermission(user, 'relatorio.edit');
  const canEdit = hasPermission(user, 'relatorio.edit') || hasPermission(user, 'relatorio.create');

  const [reportTab, setReportTab] = useState<'wfc' | 'dimensionamento' | 'anop' | 'bfm' | 'foton'>('wfc');
  const [wfcView, setWfcView] = useState<'graficos' | 'base'>('graficos');
  const [loading, setLoading] = useState(true);
  const [savingRowId, setSavingRowId] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [uploadMeta, setUploadMeta] = useState<WfcUploadMeta | null>(null);
  const [rows, setRows] = useState<WfcRow[]>([]);

  const [construtoraFilter, setConstrutoraFilter] = useState('');
  const [cidadeFilter, setCidadeFilter] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [prioridadeFilter, setPrioridadeFilter] = useState<'todos' | 'sim' | 'não'>('todos');
  const [baseSearch, setBaseSearch] = useState('');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 50;

  // Histórico Diário de WFC Aberto (Gráfico Diário)
  const [snapshots, setSnapshots] = useState<WfcDailySnapshot[]>([]);
  const [showSnapRj, setShowSnapRj] = useState(true);
  const [showSnapEs, setShowSnapEs] = useState(false);
  const [showSnapGeral, setShowSnapGeral] = useState(false);
  const [snapDate, setSnapDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [snapTotalRj, setSnapTotalRj] = useState('');
  const [snapCapital, setSnapCapital] = useState('');
  const [snapInterior, setSnapInterior] = useState('');
  const [snapEs, setSnapEs] = useState('');
  const [snapNote, setSnapNote] = useState('');
  const [savingSnap, setSavingSnap] = useState(false);

  function loadWfcSnapshots() {
    api
      .get<{ snapshots: WfcDailySnapshot[] }>('/api/relatorio/wfc/snapshots')
      .then((res) => setSnapshots(Array.isArray(res?.snapshots) ? res.snapshots : []))
      .catch(() => {});
  }

  function loadWfcData(preserveFilters = false) {
    setLoading(true);
    setErrorMsg(null);
    api
      .get<{ upload: WfcUploadMeta | null; rows: WfcRow[] }>('/api/relatorio/wfc')
      .then((res) => {
        const fetchedRows = Array.isArray(res?.rows) ? res.rows : [];
        setUploadMeta(res?.upload || null);
        setRows(fetchedRows);

        if (!preserveFilters) {
          const hasFfa = fetchedRows.some(
            (r) => normText(r.construtora) === 'ffa infra estrutura'
          );
          if (hasFfa) {
            const exactFfa = fetchedRows.find(
              (r) => normText(r.construtora) === 'ffa infra estrutura'
            )?.construtora;
            setConstrutoraFilter(exactFfa || 'FFA INFRA ESTRUTURA');
          } else {
            setConstrutoraFilter('');
          }
        }
      })
      .catch((err) => {
        setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao carregar dados de WFC.');
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadWfcData(false);
    loadWfcSnapshots();
  }, []);

  async function handleSaveSnapshot(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!snapDate) return;
    const cap = parseInt(snapCapital || '0', 10) || 0;
    const intg = parseInt(snapInterior || '0', 10) || 0;
    const rj = snapTotalRj.trim() !== '' ? (parseInt(snapTotalRj, 10) || 0) : cap + intg;
    const es = parseInt(snapEs || '0', 10) || 0;
    setSavingSnap(true);
    try {
      await api.post('/api/relatorio/wfc/snapshots', {
        snapshot_date: snapDate,
        total_rj: rj,
        capital_rj: cap,
        interior_rj: intg,
        total_es: es,
        total_geral: rj + es,
        note: snapNote.trim(),
      });
      setSnapNote('');
      loadWfcSnapshots();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Erro ao salvar anotação diária.');
    } finally {
      setSavingSnap(false);
    }
  }

  async function handleRecordTodayFromTable() {
    const todayIso = new Date().toISOString().slice(0, 10);
    setSavingSnap(true);
    try {
      await api.post('/api/relatorio/wfc/snapshots', {
        snapshot_date: todayIso,
        total_rj: regionalReport.resumoRj.total,
        capital_rj: regionalReport.resumoRj.capital,
        interior_rj: regionalReport.resumoRj.interior,
        total_es: regionalReport.resumoEs.es,
        total_geral: regionalReport.resumoRj.total + regionalReport.resumoEs.es,
        note: 'Referência da tabela WFC',
      });
      loadWfcSnapshots();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Erro ao registrar total da tabela.');
    } finally {
      setSavingSnap(false);
    }
  }

  async function handleDeleteSnapshot(snapId: number) {
    if (!confirm('Excluir este registro diário?')) return;
    try {
      await api.delete(`/api/relatorio/wfc/snapshots/${snapId}`);
      loadWfcSnapshots();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Erro ao excluir registro.');
    }
  }

  async function handlePrioridadeChange(rowId: number, nextValue: 'sim' | 'não') {
    setSavingRowId(rowId);
    const previous = rows;
    setRows((prev) => prev.map((r) => (r.id === rowId ? { ...r, prioridade: nextValue } : r)));
    try {
      await api.put(`/api/relatorio/wfc/rows/${rowId}/prioridade`, { prioridade: nextValue });
    } catch (err) {
      setRows(previous);
      alert(err instanceof ApiError ? err.message : 'Erro ao atualizar prioridade.');
    } finally {
      setSavingRowId(null);
    }
  }

  const construtorasList = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) {
      if (r.construtora.trim()) set.add(r.construtora.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [rows]);

  const cidadesList = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) {
      if (r.cidade.trim()) set.add(r.cidade.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [rows]);

  const areasList = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) {
      if (r.area.trim()) set.add(r.area.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [rows]);

  const filteredRows = useMemo(() => {
    const cNorm = normText(construtoraFilter);
    const cidNorm = normText(cidadeFilter);
    const aNorm = normText(areaFilter);
    return rows.filter((r) => {
      if (cNorm && normText(r.construtora) !== cNorm) return false;
      if (cidNorm && normText(r.cidade) !== cidNorm) return false;
      if (aNorm && normText(r.area) !== aNorm) return false;
      return true;
    });
  }, [rows, construtoraFilter, cidadeFilter, areaFilter]);

  // Gráfico 1: Total de WFC (Status: Pendente / Técnico, Construtora selecionada ou FFA INFRA ESTRUTURA, Classe: FO ou Coaxial, agrupado por Área)
  const chart1Data = useMemo(() => {
    const matching: { row: WfcRow; classeNorm: 'FO' | 'Coaxial' }[] = [];
    let foCount = 0;
    let coaxialCount = 0;
    const byAreaMap = new Map<string, { area: string; fo: number; coaxial: number; total: number }>();

    for (const r of filteredRows) {
      if (!isStatusPendenteTecnico(r.status)) continue;
      const cls = normalizeClasseFoCoaxial(r.classe);
      if (!cls) continue;
      matching.push({ row: r, classeNorm: cls });
      if (cls === 'FO') foCount += 1;
      else coaxialCount += 1;

      const areaName = r.area.trim() || 'Sem Área';
      const entry = byAreaMap.get(areaName) || { area: areaName, fo: 0, coaxial: 0, total: 0 };
      if (cls === 'FO') entry.fo += 1;
      else entry.coaxial += 1;
      entry.total += 1;
      byAreaMap.set(areaName, entry);
    }

    const byArea = Array.from(byAreaMap.values()).sort((a, b) => b.total - a.total);
    const maxAreaTotal = byArea.reduce((m, x) => Math.max(m, x.total), 1);

    return {
      total: matching.length,
      foCount,
      coaxialCount,
      byArea,
      maxAreaTotal,
    };
  }, [filteredRows]);

  // Tabelas Regionais (Interior, Capital, ES + Resumo RJ / ES)
  const regionalReport = useMemo(() => {
    const interiorMap = new Map<string, { fibra: number; coaxial: number }>();
    const capitalMap = new Map<string, { fibra: number; coaxial: number }>();
    const esMap = new Map<string, { fibra: number; coaxial: number }>();

    for (const r of filteredRows) {
      if (!isStatusPendenteTecnico(r.status)) continue;
      const cls = normalizeClasseFoCoaxial(r.classe);
      if (!cls) continue;

      const uf = inferRowUf(r);
      const region = classifyRegion(r.area, uf);
      const targetMap = region === 'es' ? esMap : region === 'capital' ? capitalMap : interiorMap;
      const areaKey = normText(r.area) || 'sem area';
      const cur = targetMap.get(areaKey) || { fibra: 0, coaxial: 0 };
      if (cls === 'FO') cur.fibra += 1;
      else cur.coaxial += 1;
      targetMap.set(areaKey, cur);
    }

    const interior = buildRegionTable(INTERIOR_AREAS, interiorMap);
    const capital = buildRegionTable(CAPITAL_AREAS, capitalMap);
    const es = buildRegionTable(ES_AREAS, esMap);

    return {
      interior,
      capital,
      es,
      resumoRj: {
        capital: capital.total.qtd,
        interior: interior.total.qtd,
        total: capital.total.qtd + interior.total.qtd,
      },
      resumoEs: {
        es: es.total.qtd,
      },
    };
  }, [filteredRows]);

  // Gráfico 2: Visão dos últimos 15 dias (RJ e ES) - WFCs pendentes
  const seriesRJ = useMemo(() => buildLast15DaysSeries(filteredRows, 'RJ'), [filteredRows]);
  const seriesES = useMemo(() => buildLast15DaysSeries(filteredRows, 'ES'), [filteredRows]);

  // Resumo de Prioridade (visível na aba Gráfico)
  const prioritySummary = useMemo(() => {
    let sim = 0;
    let nao = 0;
    let simFo = 0;
    let simCoaxial = 0;
    let simRj = 0;
    let simEs = 0;

    for (const r of filteredRows) {
      if (r.prioridade === 'sim') {
        sim += 1;
        const cls = normalizeClasseFoCoaxial(r.classe);
        if (cls === 'FO') simFo += 1;
        if (cls === 'Coaxial') simCoaxial += 1;
        if (r.uf.toUpperCase() === 'RJ' || inferRowUf(r) === 'RJ') simRj += 1;
        if (r.uf.toUpperCase() === 'ES' || inferRowUf(r) === 'ES') simEs += 1;
      } else {
        nao += 1;
      }
    }
    const total = sim + nao;
    const pct = total > 0 ? Math.round((sim / total) * 100) : 0;
    return { sim, nao, total, pct, simFo, simCoaxial, simRj, simEs };
  }, [filteredRows]);

  const baseDisplayRows = useMemo(() => {
    const q = normText(baseSearch);
    return filteredRows.filter((r) => {
      if (prioridadeFilter !== 'todos' && r.prioridade !== prioridadeFilter) return false;
      if (!q) return true;
      const joined = normText(
        `${r.status} ${r.area} ${r.construtora} ${r.classe} ${r.cidade} ${r.uf} ${Object.values(r.raw).join(' ')}`
      );
      return joined.includes(q);
    });
  }, [filteredRows, prioridadeFilter, baseSearch]);

  const totalPages = Math.max(1, Math.ceil(baseDisplayRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRows = baseDisplayRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  function handleExportCsv() {
    const params = new URLSearchParams();
    if (construtoraFilter) params.set('construtora', construtoraFilter);
    if (cidadeFilter) params.set('cidade', cidadeFilter);
    if (areaFilter) params.set('area', areaFilter);
    const qs = params.toString();
    window.location.href = `/api/relatorio/wfc/export${qs ? `?${qs}` : ''}`;
  }

  function buildLineSvgForPrint(points: DayPoint[], color: string): string {
    const width = 520;
    const height = 170;
    const padL = 32;
    const padR = 14;
    const padT = 18;
    const padB = 28;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const maxVal = Math.max(
      points.reduce((m, p) => Math.max(m, p.count), 0),
      4
    );
    const coords = points.map((p, idx) => ({
      ...p,
      x: padL + (points.length > 1 ? (idx / (points.length - 1)) * plotW : plotW / 2),
      y: padT + plotH - (p.count / maxVal) * plotH,
    }));
    const dLine = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
    const gridLines = [0, 0.5, 1]
      .map((f) => {
        const y = padT + plotH * (1 - f);
        const v = Math.round(maxVal * f);
        return `<line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="#e2e8f0" stroke-dasharray="3 3"/><text x="${padL - 6}" y="${y + 3}" text-anchor="end" font-size="9" fill="#64748b">${v}</text>`;
      })
      .join('');
    const dots = coords
      .map(
        (c, idx) =>
          `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3" fill="${color}" />${
            c.count > 0
              ? `<text x="${c.x.toFixed(1)}" y="${(c.y - 6).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#0f172a">${c.count}</text>`
              : ''
          }${
            idx % 2 === 0 || idx === coords.length - 1
              ? `<text x="${c.x.toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="8.5" fill="#475569">${escapeHtml(c.label)}</text>`
              : ''
          }`
      )
      .join('');
    return `<svg viewBox="0 0 ${width} ${height}" width="100%" height="170" xmlns="http://www.w3.org/2000/svg">${gridLines}<path d="${dLine}" fill="none" stroke="${color}" stroke-width="2.2"/>${dots}</svg>`;
  }

  function handleExportPdf() {
    const win = window.open('', '_blank', 'width=1050,height=800');
    if (!win) {
      alert('Permita pop-ups para gerar o relatório em PDF.');
      return;
    }

    const areaBarsHtml = chart1Data.byArea
      .slice(0, 15)
      .map((a) => {
        const pct = Math.max(4, Math.round((a.total / chart1Data.maxAreaTotal) * 100));
        return `
          <div style="margin-bottom:8px;">
            <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:3px;">
              <strong>${escapeHtml(a.area)}</strong>
              <span>Total: <strong>${a.total}</strong> (FO: ${a.fo} | Coaxial: ${a.coaxial})</span>
            </div>
            <div style="height:10px;background:#e2e8f0;border-radius:999px;overflow:hidden;">
              <div style="height:100%;width:${pct}%;background:linear-gradient(90deg,#e20613,#f97316);"></div>
            </div>
          </div>`;
      })
      .join('');

    const priorityRowsHtml = filteredRows
      .filter((r) => r.prioridade === 'sim')
      .slice(0, 40)
      .map(
        (r) => `
        <tr>
          <td>${escapeHtml(r.construtora || '-')}</td>
          <td>${escapeHtml(r.area || '-')}</td>
          <td>${escapeHtml(r.cidade || '-')}</td>
          <td>${escapeHtml(r.uf || '-')}</td>
          <td>${escapeHtml(r.classe || '-')}</td>
          <td>${escapeHtml(r.status || '-')}</td>
          <td><strong style="color:#b91c1c;">Sim</strong></td>
        </tr>`
      )
      .join('');

    const svgRj = buildLineSvgForPrint(seriesRJ, '#e20613');
    const svgEs = buildLineSvgForPrint(seriesES, '#0284c7');

    function buildRegionHtmlTable(title: string, table: { rows: RegionTableRow[]; total: RegionTableRow }) {
      const body = table.rows
        .map(
          (row) => `
          <tr>
            <td style="font-weight:600;">${escapeHtml(row.area)}</td>
            <td style="text-align:center;font-weight:700;">${row.qtd}</td>
            <td style="text-align:center;">${row.fibra}</td>
            <td style="text-align:center;">${row.coaxial}</td>
          </tr>`
        )
        .join('');
      return `
        <div style="border:1px solid #cbd5e1;border-radius:8px;overflow:hidden;">
          <div style="background:#e20613;color:#ffffff;font-weight:800;font-size:12px;text-align:center;padding:7px 8px;">${escapeHtml(title)}</div>
          <table style="width:100%;border-collapse:collapse;font-size:10.5px;">
            <thead>
              <tr style="background:#b91c1c;color:#ffffff;">
                <th>Área</th><th style="text-align:center;">Qtd</th><th style="text-align:center;">Fibra</th><th style="text-align:center;">Coaxial</th>
              </tr>
            </thead>
            <tbody>
              ${body}
              <tr style="background:#f1f5f9;font-weight:800;">
                <td>Total</td>
                <td style="text-align:center;">${table.total.qtd}</td>
                <td style="text-align:center;">${table.total.fibra}</td>
                <td style="text-align:center;">${table.total.coaxial}</td>
              </tr>
            </tbody>
          </table>
        </div>`;
    }

    const regionalHtml = `
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:14px;">
        ${buildRegionHtmlTable("Relatório de WFC's Pendentes - Interior", regionalReport.interior)}
        ${buildRegionHtmlTable("Relatório de WFC's Pendentes - Capital", regionalReport.capital)}
        ${buildRegionHtmlTable("Relatório de WFC's Pendentes - ES", regionalReport.es)}
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:16px;">
        <div style="border:1px solid #cbd5e1;border-radius:8px;overflow:hidden;">
          <div style="background:#e20613;color:#ffffff;font-weight:800;font-size:11.5px;padding:6px 10px;display:flex;justify-content:space-between;"><span>Resumo - RJ</span><span>Qtd</span></div>
          <table style="width:100%;border-collapse:collapse;font-size:11px;">
            <tr><td>Capital</td><td style="text-align:right;font-weight:700;">${regionalReport.resumoRj.capital}</td></tr>
            <tr><td>Interior</td><td style="text-align:right;font-weight:700;">${regionalReport.resumoRj.interior}</td></tr>
            <tr style="background:#f1f5f9;font-weight:800;"><td>Total</td><td style="text-align:right;">${regionalReport.resumoRj.total}</td></tr>
          </table>
        </div>
        <div style="border:1px solid #cbd5e1;border-radius:8px;overflow:hidden;">
          <div style="background:#e20613;color:#ffffff;font-weight:800;font-size:11.5px;padding:6px 10px;display:flex;justify-content:space-between;"><span>Resumo - ES</span><span>Qtd</span></div>
          <table style="width:100%;border-collapse:collapse;font-size:11px;">
            <tr style="background:#f1f5f9;font-weight:800;"><td>ES</td><td style="text-align:right;">${regionalReport.resumoEs.es}</td></tr>
          </table>
        </div>
      </div>
    `;

    win.document.write(`<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Relatório WFC — Claro Gestão Rede Externa</title>
  <style>
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; padding: 24px; max-width: 1020px; margin: 0 auto; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #e20613; padding-bottom: 12px; margin-bottom: 18px; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px; }
    .kpi { border: 1px solid #cbd5e1; background: #f8fafc; border-radius: 10px; padding: 10px 12px; }
    .kpi-label { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: bold; }
    .kpi-val { font-size: 20px; font-weight: 800; margin-top: 4px; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 18px; }
    .box { border: 1px solid #cbd5e1; border-radius: 10px; padding: 14px; margin-bottom: 16px; background: #ffffff; }
    h2 { font-size: 14px; margin: 0 0 10px 0; color: #0f172a; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
    th { background: #f1f5f9; font-weight: bold; }
    @media print { body { padding: 10px; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1 style="margin:0;font-size:20px;">Relatório Operacional WFC</h1>
      <div style="font-size:11px;color:#475569;margin-top:4px;">
        Base: ${escapeHtml(uploadMeta?.filename || 'Sem arquivo')} · Filtros: Construtora=${escapeHtml(construtoraFilter || 'Todas')} | Cidade=${escapeHtml(cidadeFilter || 'Todas')} | Área=${escapeHtml(areaFilter || 'Todas')}
      </div>
    </div>
    <div style="text-align:right;font-size:11px;color:#475569;">
      Gerado em ${new Date().toLocaleString('pt-BR')}
    </div>
  </div>

  <div class="kpis">
    <div class="kpi"><div class="kpi-label">Total de WFC (Gráfico 1)</div><div class="kpi-val" style="color:#e20613;">${chart1Data.total}</div></div>
    <div class="kpi"><div class="kpi-label">Classe FO / Coaxial</div><div class="kpi-val">${chart1Data.foCount} / ${chart1Data.coaxialCount}</div></div>
    <div class="kpi"><div class="kpi-label">Prioridade: Sim</div><div class="kpi-val" style="color:#b91c1c;">${prioritySummary.sim} (${prioritySummary.pct}%)</div></div>
    <div class="kpi"><div class="kpi-label">Prioridade: Não</div><div class="kpi-val">${prioritySummary.nao}</div></div>
  </div>

  <div class="box">
    <h2>Gráfico 1 — Total de WFC por Área (Pendente / Técnico · FO ou Coaxial)</h2>
    ${areaBarsHtml || '<div style="font-size:12px;color:#64748b;">Nenhum registro encontrado para os critérios do Gráfico 1.</div>'}
  </div>

  ${regionalHtml}

  <div class="grid-2">
    <div class="box">
      <h2>Gráfico 2 — Últimos 15 Dias (RJ) · WFCs Pendentes</h2>
      ${svgRj}
    </div>
    <div class="box">
      <h2>Gráfico 2 — Últimos 15 Dias (ES) · WFCs Pendentes</h2>
      ${svgEs}
    </div>
  </div>

  <div class="box">
    <h2>Itens Marcados como Prioridade = Sim (${prioritySummary.sim})</h2>
    ${
      priorityRowsHtml
        ? `<table><thead><tr><th>Construtora</th><th>Área</th><th>Cidade</th><th>UF</th><th>Classe</th><th>Status</th><th>Prioridade</th></tr></thead><tbody>${priorityRowsHtml}</tbody></table>`
        : '<div style="font-size:12px;color:#64748b;">Nenhum item marcado com prioridade "Sim" nos filtros atuais.</div>'
    }
  </div>
  <script>window.onload = function () { setTimeout(function () { window.print(); }, 250); };</script>
</body>
</html>`);
    win.document.close();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Relatório"
        subtitle="Painel analítico e gerencial de acompanhamento operacional"
        actions={
          reportTab === 'wfc' && uploadMeta ? (
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                variant="outline"
                onClick={handleExportCsv}
                className="border-white/10 hover:border-emerald-500/40 text-slate-200"
              >
                <Download className="w-4 h-4 mr-1.5 text-emerald-400" />
                Baixar Base (.csv)
              </Button>
              <Button
                variant="outline"
                onClick={handleExportPdf}
                className="border-white/10 hover:border-red-500/40 text-slate-200"
              >
                <FileText className="w-4 h-4 mr-1.5 text-red-400" />
                Baixar PDF (Gráficos)
              </Button>
            </div>
          ) : null
        }
      />

      {/* Sub-abas do Relatório (WFC e Dimensionamento) */}
      <div className="flex items-center justify-between gap-3 flex-wrap border-b border-white/10 pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setReportTab('wfc')}
            className={`px-5 py-2 rounded-xl text-sm font-bold transition-all flex items-center gap-2 cursor-pointer ${
              reportTab === 'wfc'
                ? 'bg-red-500/15 text-red-400 border border-red-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            WFC
          </button>
          <button
            type="button"
            onClick={() => setReportTab('dimensionamento')}
            className={`px-5 py-2 rounded-xl text-sm font-bold transition-all flex items-center gap-2 cursor-pointer ${
              reportTab === 'dimensionamento'
                ? 'bg-red-500/15 text-red-400 border border-red-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
            }`}
          >
            <Users className="w-4 h-4" />
            Dimensionamento
          </button>
          <button
            type="button"
            onClick={() => setReportTab('anop')}
            className={`px-5 py-2 rounded-xl text-sm font-bold transition-all flex items-center gap-2 cursor-pointer ${
              reportTab === 'anop'
                ? 'bg-red-500/15 text-red-400 border border-red-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
            }`}
          >
            <MessageSquareText className="w-4 h-4" />
            ANOP
          </button>
          <button
            type="button"
            onClick={() => setReportTab('bfm')}
            className={`px-5 py-2 rounded-xl text-sm font-bold transition-all flex items-center gap-2 cursor-pointer ${
              reportTab === 'bfm'
                ? 'bg-red-500/15 text-red-400 border border-red-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
            }`}
          >
            <TrendingUp className="w-4 h-4" />
            BFM
          </button>
          <button
            type="button"
            onClick={() => setReportTab('foton')}
            className={`px-5 py-2 rounded-xl text-sm font-bold transition-all flex items-center gap-2 cursor-pointer ${
              reportTab === 'foton'
                ? 'bg-red-500/15 text-red-400 border border-red-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
            }`}
          >
            <Zap className="w-4 h-4" />
            FOTON
          </button>
        </div>

        {reportTab === 'wfc' && uploadMeta && (
          <div className="flex items-center gap-2 p-1 bg-[#0F1422] border border-white/10 rounded-xl">
            <button
              type="button"
              onClick={() => setWfcView('graficos')}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                wfcView === 'graficos'
                  ? 'bg-red-500/20 text-red-300 border border-red-500/30 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Gráficos
            </button>
            <button
              type="button"
              onClick={() => setWfcView('base')}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                wfcView === 'base'
                  ? 'bg-red-500/20 text-red-300 border border-red-500/30 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              Base ({filteredRows.length})
            </button>
          </div>
        )}
      </div>

      {reportTab === 'dimensionamento' ? (
        <DimensionamentoTab canEdit={canUpload} />
      ) : reportTab === 'anop' ? (
        <AnopSection />
      ) : reportTab === 'bfm' ? (
        <BfmReportTab />
      ) : reportTab === 'foton' ? (
        <FotonSection />
      ) : (
        <>
          {errorMsg && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="p-12 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
          <div className="w-4 h-4 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
          Carregando relatório WFC...
        </div>
      ) : !uploadMeta ? (
        <Card className="p-12 text-center bg-[#0F1422]/70 border-white/10 space-y-4">
          <FileSpreadsheet className="w-12 h-12 mx-auto text-red-400/80" />
          <div>
            <h3 className="text-base font-bold text-white">Nenhuma base WFC importada</h3>
            <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
              Carregue a base WFC na aba <strong className="text-slate-200">Base de Dados</strong> para gerar os gráficos de Total de WFC, visão dos últimos 15 dias (RJ e ES), resumo de prioridade e tabela editável.
            </p>
          </div>
        </Card>
      ) : (
        <>
          {/* Barra de Filtros: Construtora, Cidade e Área */}
          <Card className="p-4 bg-[#0F1422] border-white/10">
            <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
                <Filter className="w-3.5 h-3.5 text-red-400" />
                Filtros do Relatório WFC
              </div>
              <div className="text-[11px] text-slate-400">
                Base ativa: <span className="text-slate-200 font-semibold">{uploadMeta.filename}</span> ·{' '}
                {uploadMeta.row_count} linha(s) · Atualizado em {uploadMeta.uploaded_at}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Construtora (Col. G)
                </label>
                <Select
                  value={construtoraFilter}
                  onChange={(e) => {
                    setConstrutoraFilter(e.target.value);
                    setPage(1);
                  }}
                  className="bg-[#090D16] border-white/10 text-slate-100 text-xs"
                >
                  <option value="">Todas as Construtoras</option>
                  {construtorasList.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Cidade
                </label>
                <Select
                  value={cidadeFilter}
                  onChange={(e) => {
                    setCidadeFilter(e.target.value);
                    setPage(1);
                  }}
                  className="bg-[#090D16] border-white/10 text-slate-100 text-xs"
                >
                  <option value="">Todas as Cidades</option>
                  {cidadesList.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Área (Col. K)
                </label>
                <Select
                  value={areaFilter}
                  onChange={(e) => {
                    setAreaFilter(e.target.value);
                    setPage(1);
                  }}
                  className="bg-[#090D16] border-white/10 text-slate-100 text-xs"
                >
                  <option value="">Todas as Áreas</option>
                  {areasList.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="flex items-center gap-2">
                {(construtoraFilter || cidadeFilter || areaFilter) && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setConstrutoraFilter('');
                      setCidadeFilter('');
                      setAreaFilter('');
                      setPage(1);
                    }}
                    className="border-white/10 text-slate-300 hover:text-white text-xs w-full"
                  >
                    <X className="w-3.5 h-3.5 mr-1" /> Limpar Filtros
                  </Button>
                )}
              </div>
            </div>
          </Card>

          {wfcView === 'graficos' ? (
            <div className="space-y-6">
              {/* Resumo de Prioridade (visível na aba Gráfico) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Card className="p-4 bg-[#0F1422] border-red-500/30">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-red-300">
                      Prioridade: Sim
                    </span>
                    <Flame className="w-4 h-4 text-red-400" />
                  </div>
                  <div className="text-2xl font-extrabold text-white mt-2 font-mono">
                    {prioritySummary.sim}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1">
                    {prioritySummary.pct}% dos {prioritySummary.total} registros filtrados
                  </div>
                </Card>

                <Card className="p-4 bg-[#0F1422] border-white/10">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Prioridade: Não
                    </span>
                    <CheckCircle2 className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="text-2xl font-extrabold text-white mt-2 font-mono">
                    {prioritySummary.nao}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1">
                    Editável na aba Base
                  </div>
                </Card>

                <Card className="p-4 bg-[#0F1422] border-white/10">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                      Prioridade por Classe
                    </span>
                    <Layers className="w-4 h-4 text-sky-400" />
                  </div>
                  <div className="flex items-baseline gap-3 mt-2 font-mono">
                    <span className="text-lg font-extrabold text-white">FO: {prioritySummary.simFo}</span>
                    <span className="text-sm text-slate-400">|</span>
                    <span className="text-lg font-extrabold text-amber-300">Coaxial: {prioritySummary.simCoaxial}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1">
                    Itens marcados com prioridade "Sim"
                  </div>
                </Card>

                <Card className="p-4 bg-[#0F1422] border-white/10">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                      Prioridade por Estado
                    </span>
                    <Activity className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="flex items-baseline gap-3 mt-2 font-mono">
                    <span className="text-lg font-extrabold text-white">RJ: {prioritySummary.simRj}</span>
                    <span className="text-sm text-slate-400">|</span>
                    <span className="text-lg font-extrabold text-sky-300">ES: {prioritySummary.simEs}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1">
                    Distribuição RJ e ES prioritários
                  </div>
                </Card>
              </div>

              {/* Gráfico 1: Total de WFC */}
              <Card className="p-5 bg-[#0F1422] border-white/10 space-y-5">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div>
                    <div className="flex items-center gap-2">
                      <BarChart3 className="w-5 h-5 text-red-400" />
                      <h3 className="text-base font-bold text-white">Gráfico 1 — Total de WFC</h3>
                    </div>
                    <div className="flex flex-wrap gap-2 mt-2 text-[11px]">
                      <span className="px-2.5 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-slate-300">
                        Status (Col. Y): <strong className="text-white">Pendente / Técnico</strong>
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-slate-300">
                        Construtora (Col. G): <strong className="text-white">{construtoraFilter || 'Todas'}</strong>
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-slate-300">
                        Classe (Col. N): <strong className="text-white">FO ou Coaxial</strong>
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-slate-300">
                        Área (Col. K): <strong className="text-white">{areaFilter || 'Todas'}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 bg-[#090D16] border border-white/10 rounded-xl px-4 py-2.5">
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">Total de WFC</div>
                      <div className="text-2xl font-extrabold text-red-400 font-mono">{chart1Data.total}</div>
                    </div>
                    <div className="h-8 w-px bg-white/10" />
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">FO</div>
                      <div className="text-lg font-bold text-sky-300 font-mono">{chart1Data.foCount}</div>
                    </div>
                    <div className="h-8 w-px bg-white/10" />
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">Coaxial</div>
                      <div className="text-lg font-bold text-amber-300 font-mono">{chart1Data.coaxialCount}</div>
                    </div>
                  </div>
                </div>

                {chart1Data.byArea.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-white/10 rounded-xl">
                    Nenhum registro encontrado para os critérios do Gráfico 1 nos filtros atuais.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {chart1Data.byArea.map((item) => {
                      const foPct = (item.fo / chart1Data.maxAreaTotal) * 100;
                      const coxPct = (item.coaxial / chart1Data.maxAreaTotal) * 100;
                      return (
                        <div key={item.area} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-200">{item.area}</span>
                            <div className="flex items-center gap-3 font-mono text-[11px]">
                              <span className="text-sky-300">FO: {item.fo}</span>
                              <span className="text-amber-300">Coaxial: {item.coaxial}</span>
                              <span className="font-bold text-white">Total: {item.total}</span>
                            </div>
                          </div>
                          <div className="h-3.5 w-full rounded-full bg-white/[0.05] overflow-hidden flex">
                            {item.fo > 0 && (
                              <div
                                style={{ width: `${foPct}%` }}
                                className="h-full bg-gradient-to-r from-sky-500 to-cyan-400 transition-all"
                                title={`FO: ${item.fo}`}
                              />
                            )}
                            {item.coaxial > 0 && (
                              <div
                                style={{ width: `${coxPct}%` }}
                                className="h-full bg-gradient-to-r from-amber-500 to-orange-400 transition-all"
                                title={`Coaxial: ${item.coaxial}`}
                              />
                            )}
                          </div>
                        </div>
                      );
                    })}
                    <div className="flex items-center gap-4 pt-2 text-[11px] text-slate-400">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-sky-400" /> FO
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-400" /> Coaxial
                      </span>
                    </div>
                  </div>
                )}
              </Card>

              {/* Tabelas Regionais: Interior, Capital, ES + Resumo RJ e ES */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {[
                  { title: "Relatório de WFC's Pendentes - Interior", data: regionalReport.interior },
                  { title: "Relatório de WFC's Pendentes - Capital", data: regionalReport.capital },
                  { title: "Relatório de WFC's Pendentes - ES", data: regionalReport.es },
                ].map((tbl) => (
                  <Card key={tbl.title} className="overflow-hidden bg-[#0F1422] border-white/10">
                    <div className="bg-gradient-to-r from-red-600 to-red-700 px-4 py-2.5 text-center text-xs font-extrabold uppercase tracking-wide text-white">
                      {tbl.title}
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border-collapse">
                        <thead>
                          <tr className="bg-red-950/60 text-red-100 border-b border-white/10">
                            <th className="py-2 px-3 text-left font-bold">Área</th>
                            <th className="py-2 px-2.5 text-center font-bold">Qtd</th>
                            <th className="py-2 px-2.5 text-center font-bold">Fibra</th>
                            <th className="py-2 px-2.5 text-center font-bold">Coaxial</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {tbl.data.rows.map((row) => (
                            <tr key={row.area} className="hover:bg-white/[0.03]">
                              <td className="py-1.5 px-3 font-medium text-slate-200 whitespace-nowrap">{row.area}</td>
                              <td className="py-1.5 px-2.5 text-center font-mono font-bold text-white">{row.qtd}</td>
                              <td className="py-1.5 px-2.5 text-center font-mono text-sky-300">{row.fibra}</td>
                              <td className="py-1.5 px-2.5 text-center font-mono text-amber-300">{row.coaxial}</td>
                            </tr>
                          ))}
                          <tr className="bg-white/[0.05] border-t border-white/15 font-extrabold">
                            <td className="py-2 px-3 text-slate-200">Total</td>
                            <td className="py-2 px-2.5 text-center font-mono text-red-400">{tbl.data.total.qtd}</td>
                            <td className="py-2 px-2.5 text-center font-mono text-sky-300">{tbl.data.total.fibra}</td>
                            <td className="py-2 px-2.5 text-center font-mono text-amber-300">{tbl.data.total.coaxial}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </Card>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Card className="overflow-hidden bg-[#0F1422] border-white/10">
                  <div className="bg-gradient-to-r from-red-600 to-red-700 px-4 py-2 flex items-center justify-between text-xs font-extrabold uppercase tracking-wide text-white">
                    <span>Resumo - RJ</span>
                    <span>Qtd</span>
                  </div>
                  <div className="divide-y divide-white/5 text-xs">
                    <div className="flex items-center justify-between px-4 py-2 text-slate-200">
                      <span>Capital</span>
                      <span className="font-mono font-bold text-white">{regionalReport.resumoRj.capital}</span>
                    </div>
                    <div className="flex items-center justify-between px-4 py-2 text-slate-200">
                      <span>Interior</span>
                      <span className="font-mono font-bold text-white">{regionalReport.resumoRj.interior}</span>
                    </div>
                    <div className="flex items-center justify-between px-4 py-2.5 bg-white/[0.05] font-extrabold text-white">
                      <span>Total</span>
                      <span className="font-mono text-red-400 text-sm">{regionalReport.resumoRj.total}</span>
                    </div>
                  </div>
                </Card>

                <Card className="overflow-hidden bg-[#0F1422] border-white/10">
                  <div className="bg-gradient-to-r from-red-600 to-red-700 px-4 py-2 flex items-center justify-between text-xs font-extrabold uppercase tracking-wide text-white">
                    <span>Resumo - ES</span>
                    <span>Qtd</span>
                  </div>
                  <div className="divide-y divide-white/5 text-xs">
                    <div className="flex items-center justify-between px-4 py-2.5 bg-white/[0.05] font-extrabold text-white">
                      <span>ES</span>
                      <span className="font-mono text-sky-300 text-sm">{regionalReport.resumoEs.es}</span>
                    </div>
                  </div>
                </Card>
              </div>

              {/* Gráfico 2: Visão dos últimos 15 dias (RJ e ES) */}
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300 px-1">
                  <TrendingUp className="w-4 h-4 text-red-400" />
                  Gráfico 2 — Visão dos Últimos 15 Dias (WFCs Pendentes — RJ e ES)
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <LineChart15Days
                    title="WFCs Pendentes — Últimos 15 Dias"
                    uf="RJ"
                    accentColor="#ef4444"
                    points={seriesRJ}
                  />
                  <LineChart15Days
                    title="WFCs Pendentes — Últimos 15 Dias"
                    uf="ES"
                    accentColor="#38bdf8"
                    points={seriesES}
                  />
                </div>
              </div>

              {/* Gráfico Diário — Total de WFC Aberto (WFC RJ - Pendências - FFA) */}
              <Card className="p-5 bg-[#0F1422] border-white/10 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-200">
                    <Calendar className="w-4 h-4 text-sky-400" />
                    Gráfico Diário — Total de WFC Aberto (Referência da Tabela)
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex gap-1.5 p-1 bg-[#090D16] border border-white/10 rounded-xl text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          if (showSnapRj && !showSnapEs && !showSnapGeral) return;
                          setShowSnapRj((v) => !v);
                        }}
                        className={`px-3 py-1 rounded-lg font-bold transition-colors flex items-center gap-1.5 ${
                          showSnapRj
                            ? 'bg-sky-500/20 text-sky-300 border border-sky-500/35'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <span className="w-2 h-2 rounded-full bg-sky-500" /> RJ (FFA)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (showSnapEs && !showSnapRj && !showSnapGeral) return;
                          setShowSnapEs((v) => !v);
                        }}
                        className={`px-3 py-1 rounded-lg font-bold transition-colors flex items-center gap-1.5 ${
                          showSnapEs
                            ? 'bg-red-500/20 text-red-300 border border-red-500/35'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <span className="w-2 h-2 rounded-full bg-red-500" /> ES
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (showSnapGeral && !showSnapRj && !showSnapEs) return;
                          setShowSnapGeral((v) => !v);
                        }}
                        className={`px-3 py-1 rounded-lg font-bold transition-colors flex items-center gap-1.5 ${
                          showSnapGeral
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <span className="w-2 h-2 rounded-full bg-emerald-500" /> Total Geral
                      </button>
                    </div>
                    {canEdit && (
                      <Button
                        type="button"
                        onClick={handleRecordTodayFromTable}
                        disabled={savingSnap}
                        className="h-8 px-3 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white gap-1.5"
                        title="Anotar automaticamente o valor de hoje usando os totais da tabela atual"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Registrar Hoje da Tabela (RJ: {regionalReport.resumoRj.total})
                      </Button>
                    )}
                  </div>
                </div>

                <WfcDailyHistoryChart
                  snapshots={snapshots}
                  showRj={showSnapRj}
                  showEs={showSnapEs}
                  showGeral={showSnapGeral}
                />

                {canEdit && (
                  <form
                    onSubmit={handleSaveSnapshot}
                    className="grid grid-cols-2 sm:grid-cols-7 gap-2.5 items-end p-3.5 rounded-xl bg-[#090D16] border border-white/10"
                  >
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Data</label>
                      <Input
                        type="date"
                        value={snapDate}
                        onChange={(e) => setSnapDate(e.target.value)}
                        className="h-9 text-xs bg-[#0F1422] border-white/10 text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Total RJ</label>
                      <Input
                        type="number"
                        value={snapTotalRj}
                        onChange={(e) => setSnapTotalRj(e.target.value)}
                        placeholder={String(regionalReport.resumoRj.total)}
                        className="h-9 text-xs bg-[#0F1422] border-white/10 text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Capital</label>
                      <Input
                        type="number"
                        value={snapCapital}
                        onChange={(e) => setSnapCapital(e.target.value)}
                        placeholder={String(regionalReport.resumoRj.capital)}
                        className="h-9 text-xs bg-[#0F1422] border-white/10 text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Interior</label>
                      <Input
                        type="number"
                        value={snapInterior}
                        onChange={(e) => setSnapInterior(e.target.value)}
                        placeholder={String(regionalReport.resumoRj.interior)}
                        className="h-9 text-xs bg-[#0F1422] border-white/10 text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">ES</label>
                      <Input
                        type="number"
                        value={snapEs}
                        onChange={(e) => setSnapEs(e.target.value)}
                        placeholder={String(regionalReport.resumoEs.es)}
                        className="h-9 text-xs bg-[#0F1422] border-white/10 text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Observação</label>
                      <Input
                        value={snapNote}
                        onChange={(e) => setSnapNote(e.target.value)}
                        placeholder="Opcional"
                        className="h-9 text-xs bg-[#0F1422] border-white/10 text-slate-100"
                      />
                    </div>
                    <Button
                      type="submit"
                      disabled={savingSnap}
                      className="h-9 text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white gap-1.5"
                    >
                      <Save className="w-3.5 h-3.5" /> Anotar
                    </Button>
                  </form>
                )}

                {snapshots.length > 0 && (
                  <div className="overflow-x-auto border border-white/10 rounded-xl max-h-64">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="sticky top-0 bg-[#141A2C] text-slate-300 border-b border-white/10">
                        <tr>
                          <th className="py-2 px-3 font-bold">Data</th>
                          <th className="py-2 px-3 font-bold text-right">Total RJ</th>
                          <th className="py-2 px-3 font-bold text-right">Capital</th>
                          <th className="py-2 px-3 font-bold text-right">Interior</th>
                          <th className="py-2 px-3 font-bold text-right">ES</th>
                          <th className="py-2 px-3 font-bold text-right">Total Geral</th>
                          <th className="py-2 px-3 font-bold">Obs. / Responsável</th>
                          {canEdit && <th className="py-2 px-3 font-bold text-right">Ações</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {[...snapshots].reverse().map((s) => (
                          <tr key={s.id} className="hover:bg-white/[0.03]">
                            <td className="py-2 px-3 font-mono font-semibold text-slate-200">
                              {s.label} <span className="text-slate-500 text-[10px]">({s.snapshot_date})</span>
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-bold text-sky-300">{s.total_rj}</td>
                            <td className="py-2 px-3 text-right font-mono text-slate-300">{s.capital_rj}</td>
                            <td className="py-2 px-3 text-right font-mono text-slate-300">{s.interior_rj}</td>
                            <td className="py-2 px-3 text-right font-mono text-slate-300">{s.total_es}</td>
                            <td className="py-2 px-3 text-right font-mono font-bold text-emerald-300">{s.total_geral}</td>
                            <td className="py-2 px-3 text-slate-400 truncate max-w-[200px]">
                              {s.note ? `${s.note} · ` : ''}{s.recorded_by}
                            </td>
                            {canEdit && (
                              <td className="py-2 px-3 text-right">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSnapDate(s.snapshot_date);
                                      setSnapTotalRj(String(s.total_rj));
                                      setSnapCapital(String(s.capital_rj));
                                      setSnapInterior(String(s.interior_rj));
                                      setSnapEs(String(s.total_es));
                                      setSnapNote(s.note || '');
                                    }}
                                    title="Carregar para edição"
                                    className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteSnapshot(s.id)}
                                    title="Excluir registro"
                                    className="p-1 rounded text-slate-400 hover:text-red-400 hover:bg-red-500/10"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>
          ) : (
            /* Aba Base: tabela com coluna editável Prioridade ("sim" / "não") */
            <Card className="p-4 bg-[#0F1422] border-white/10 space-y-4">
              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                <div className="relative flex-1 max-w-md">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <Input
                    value={baseSearch}
                    onChange={(e) => {
                      setBaseSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Buscar na base WFC..."
                    className="pl-10 bg-[#090D16] border-white/10 text-slate-100 text-xs"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400">Prioridade:</span>
                  <div className="flex gap-1 p-1 bg-[#090D16] border border-white/10 rounded-xl">
                    {(['todos', 'sim', 'não'] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => {
                          setPrioridadeFilter(opt);
                          setPage(1);
                        }}
                        className={`px-3 py-1 rounded-lg text-xs font-bold capitalize transition-all ${
                          prioridadeFilter === opt
                            ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto border border-white/10 rounded-xl">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="bg-white/[0.04] text-slate-300 border-b border-white/10">
                      <th className="py-2.5 px-3 font-bold whitespace-nowrap sticky left-0 bg-[#141A2C] z-10">
                        Prioridade
                      </th>
                      <th className="py-2.5 px-3 font-bold whitespace-nowrap">UF</th>
                      <th className="py-2.5 px-3 font-bold whitespace-nowrap">Cidade</th>
                      <th className="py-2.5 px-3 font-bold whitespace-nowrap">Área (K)</th>
                      <th className="py-2.5 px-3 font-bold whitespace-nowrap">Construtora (G)</th>
                      <th className="py-2.5 px-3 font-bold whitespace-nowrap">Classe (N)</th>
                      <th className="py-2.5 px-3 font-bold whitespace-nowrap">Status (Y)</th>
                      {(uploadMeta.headers || []).map((h) => (
                        <th key={h} className="py-2.5 px-3 font-bold whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {pagedRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7 + (uploadMeta.headers?.length || 0)}
                          className="py-8 text-center text-slate-400"
                        >
                          Nenhum registro encontrado para os filtros aplicados.
                        </td>
                      </tr>
                    ) : (
                      pagedRows.map((r) => (
                        <tr key={r.id} className="hover:bg-white/[0.03] transition-colors">
                          <td className="py-2 px-3 whitespace-nowrap sticky left-0 bg-[#0F1422] z-10">
                            <select
                              value={r.prioridade}
                              disabled={!canEdit || savingRowId === r.id}
                              onChange={(e) =>
                                handlePrioridadeChange(
                                  r.id,
                                  e.target.value === 'sim' ? 'sim' : 'não'
                                )
                              }
                              className={`px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer focus:outline-none ${
                                r.prioridade === 'sim'
                                  ? 'bg-red-500/20 text-red-300 border-red-500/40'
                                  : 'bg-slate-800 text-slate-300 border-white/10'
                              }`}
                            >
                              <option value="não">não</option>
                              <option value="sim">sim</option>
                            </select>
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-300 whitespace-nowrap">
                            {r.uf || '-'}
                          </td>
                          <td className="py-2 px-3 text-slate-300 whitespace-nowrap">
                            {r.cidade || '-'}
                          </td>
                          <td className="py-2 px-3 text-slate-200 whitespace-nowrap">
                            {r.area || '-'}
                          </td>
                          <td className="py-2 px-3 text-slate-200 whitespace-nowrap">
                            {r.construtora || '-'}
                          </td>
                          <td className="py-2 px-3 text-slate-300 whitespace-nowrap">
                            {r.classe || '-'}
                          </td>
                          <td className="py-2 px-3 text-slate-300 whitespace-nowrap">
                            {r.status || '-'}
                          </td>
                          {(uploadMeta.headers || []).map((h) => (
                            <td
                              key={h}
                              className="py-2 px-3 text-slate-400 whitespace-nowrap max-w-[220px] truncate"
                              title={r.raw?.[h] || ''}
                            >
                              {r.raw?.[h] || '-'}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
                  <span>
                    Página <strong className="text-slate-200">{safePage}</strong> de{' '}
                    <strong className="text-slate-200">{totalPages}</strong> ({baseDisplayRows.length}{' '}
                    registros)
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="border-white/10 text-xs py-1 px-3"
                    >
                      Anterior
                    </Button>
                    <Button
                      variant="outline"
                      disabled={safePage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="border-white/10 text-xs py-1 px-3"
                    >
                      Próxima
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          )}
        </>
      )}
        </>
      )}
    </div>
  );
}

interface DimBaseMeta {
  loaded: boolean;
  filename: string;
  uploaded_at: string;
}

interface DimAreaInfo {
  area: string;
  regional: 'Capital' | 'Interior' | 'ES' | 'GPON_RJ';
  uf: 'RJ' | 'ES';
  supervisor: number;
  ponto_focal: number;
  tec_proprio_uni: number;
  tec_proprio_madrugada: number;
  equipe_parceira_dupla: number;
  equipe_parceira_madrugada: number;
  qtd_colaboradores: number;
}

interface DimColabDraft {
  supervisor: number;
  ponto_focal: number;
  tec_proprio_uni: number;
  tec_proprio_madrugada: number;
  equipe_parceira_dupla: number;
  equipe_parceira_madrugada: number;
}

const FIGURA1_CANONICAL_AREAS: { cluster: string; code: string; areaCompleta: string; areaKey: string }[] = [
  { cluster: 'Interior', code: 'MTP', areaCompleta: 'METROPOLITANA', areaKey: 'MTP' },
  { cluster: 'Interior', code: 'LGS', areaCompleta: 'LAGOS', areaKey: 'LGS' },
  { cluster: 'Interior', code: 'NOF', areaCompleta: 'NORTE FLUMINENSE', areaKey: 'NOF' },
  { cluster: 'Interior', code: 'BXD', areaCompleta: 'BAIXADA FLUMINENSE', areaKey: 'BXD' },
  { cluster: 'Interior', code: 'SEF', areaCompleta: 'SERRA FLUMINENSE', areaKey: 'SEF' },
  { cluster: 'Interior', code: 'SUF', areaCompleta: 'SUL FLUMINENSE', areaKey: 'SUF' },
  { cluster: 'Capital', code: 'NO1', areaCompleta: 'NORTE 1', areaKey: 'NO1' },
  { cluster: 'Capital', code: 'NO2', areaCompleta: 'NORTE 2', areaKey: 'NO2' },
  { cluster: 'Capital', code: 'NO3', areaCompleta: 'NORTE 3', areaKey: 'NO3' },
  { cluster: 'Capital', code: 'CZS', areaCompleta: 'SUL 1', areaKey: 'CZS' },
  { cluster: 'Capital', code: 'SUL2', areaCompleta: 'SUL 2', areaKey: 'SUL2' },
  { cluster: 'Capital', code: 'OE1', areaCompleta: 'OESTE', areaKey: 'OE1' },
  { cluster: 'ES', code: 'NO_ES', areaCompleta: 'NORTE_ES', areaKey: 'NO_ES' },
  { cluster: 'ES', code: 'MTP_ES', areaCompleta: 'METROPOLITANA_ES', areaKey: 'MTP_ES' },
  { cluster: 'ES', code: 'SUL_ES', areaCompleta: 'SUL_ES', areaKey: 'SUL_ES' },
  { cluster: 'GPON_RJ', code: 'RJ', areaCompleta: 'GPON', areaKey: 'GPON_RJ' },
];

function computeColabTotal(d?: DimColabDraft): number {
  if (!d) return 0;
  return Number(
    (
      0.5 * (d.supervisor + d.ponto_focal + d.tec_proprio_uni + d.tec_proprio_madrugada) +
      (d.equipe_parceira_dupla + d.equipe_parceira_madrugada)
    ).toFixed(2)
  );
}

interface DimRecord {
  area: string;
  regional: 'Capital' | 'Interior' | 'ES' | 'GPON_RJ';
  uf: 'RJ' | 'ES';
  mes: string;
  ral: number;
  rec: number;
  hfc: number;
  gpon?: number;
}

interface DimResponse {
  bases: { ral?: DimBaseMeta; rec?: DimBaseMeta; hfc?: DimBaseMeta };
  months: string[];
  areas: DimAreaInfo[];
  records: DimRecord[];
}

function DimensionamentoTab({ canEdit }: { canEdit: boolean }) {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [data, setData] = useState<DimResponse | null>(null);

  // Figura 1 (Retrátil): Quantidade de Colaboradores
  const [colabOpen, setColabOpen] = useState(false);
  const [colabDraft, setColabDraft] = useState<Record<string, DimColabDraft>>({});
  const [savingColab, setSavingColab] = useState(false);

  // Filtros
  const [scopeFilter, setScopeFilter] = useState<'ALL' | 'RJ' | 'ES' | 'CAPITAL' | 'INTERIOR'>('ALL');
  const [areaFilter, setAreaFilter] = useState('');
  const [periodMode, setPeriodMode] = useState<'current' | 'three_months' | 'all' | 'custom'>('current');
  const [selectedMonths, setSelectedMonths] = useState<string[]>([]);
  const [showRal, setShowRal] = useState(true);
  const [showRec, setShowRec] = useState(true);
  const [showHfc, setShowHfc] = useState(true);

  type DimSortKey = 'regional' | 'displayArea' | 'ral' | 'rec' | 'hfc' | 'gpon' | 'total' | 'colab' | 'media';
  const [sortKey, setSortKey] = useState<DimSortKey>('media');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  function handleToggleSort(key: DimSortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'regional' || key === 'displayArea' ? 'asc' : 'desc');
    }
  }

  const PT_MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'] as const;

  function toMonthKey(d: Date): string {
    const abbr = PT_MONTHS[d.getMonth()];
    const yy = String(d.getFullYear()).slice(-2);
    return `${abbr}/${yy}`;
  }

  const currentMonthKey = useMemo(() => toMonthKey(new Date()), []);
  const threeMonthsKeys = useMemo(() => {
    const now = new Date();
    const list: string[] = [];
    for (let i = 3; i >= 1; i--) {
      const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
      list.push(toMonthKey(dt));
    }
    return list;
  }, []);

  const sortedAvailableMonths = useMemo(() => {
    const monthOrder: Record<string, number> = {
      jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6,
      jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12,
    };
    const parseKey = (m: string) => {
      const match = m.trim().toLowerCase().match(/^([a-z]{3})\/(\d{2})$/);
      if (!match) return -1;
      const mo = monthOrder[match[1]] || 0;
      const yr = 2000 + parseInt(match[2], 10);
      return yr * 100 + mo;
    };
    return [...(data?.months || [])].sort((a, b) => parseKey(b) - parseKey(a));
  }, [data?.months]);

  const activeMonthsSet = useMemo(() => {
    if (periodMode === 'all') return null;
    if (periodMode === 'current') return new Set([currentMonthKey]);
    if (periodMode === 'three_months') return new Set(threeMonthsKeys);
    return new Set(selectedMonths);
  }, [periodMode, currentMonthKey, threeMonthsKeys, selectedMonths]);

  function toggleCustomMonth(m: string) {
    setPeriodMode('custom');
    setSelectedMonths((prev) => {
      const base = periodMode === 'custom' ? prev : [];
      return base.includes(m) ? base.filter((x) => x !== m) : [...base, m];
    });
  }

  function loadDim() {
    setLoading(true);
    setErrorMsg(null);
    api
      .get<DimResponse>('/api/relatorio/dimensionamento')
      .then((res) => {
        setData(res);
        const draft: Record<string, DimColabDraft> = {};
        for (const a of res.areas || []) {
          draft[a.area] = {
            supervisor: a.supervisor || 0,
            ponto_focal: a.ponto_focal || 0,
            tec_proprio_uni: a.tec_proprio_uni || 0,
            tec_proprio_madrugada: a.tec_proprio_madrugada || 0,
            equipe_parceira_dupla: a.equipe_parceira_dupla || 0,
            equipe_parceira_madrugada: a.equipe_parceira_madrugada || 0,
          };
        }
        setColabDraft(draft);
      })
      .catch((err) => {
        setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao carregar Dimensionamento.');
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadDim();
  }, []);

  async function handleSaveColaboradores() {
    if (!data) return;
    setSavingColab(true);
    try {
      const areaKeys = new Set<string>([
        ...(data.areas || []).map((a) => a.area),
        ...FIGURA1_CANONICAL_AREAS.map((c) => c.areaKey),
      ]);
      const items = Array.from(areaKeys).map((area) => {
        const d = colabDraft[area] || {
          supervisor: 0,
          ponto_focal: 0,
          tec_proprio_uni: 0,
          tec_proprio_madrugada: 0,
          equipe_parceira_dupla: 0,
          equipe_parceira_madrugada: 0,
        };
        const info = (data.areas || []).find((x) => x.area === area);
        return {
          area,
          regional: info?.regional || 'Interior',
          ...d,
        };
      });
      await api.put('/api/relatorio/dimensionamento/colaboradores', { items });
      loadDim();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Erro ao salvar quantidade de colaboradores.');
    } finally {
      setSavingColab(false);
    }
  }

  const totalColab = useMemo(() => {
    return Object.values(colabDraft).reduce((acc, d) => acc + computeColabTotal(d), 0);
  }, [colabDraft]);

  const filteredSummary = useMemo(() => {
    if (!data) return [];
    const byArea = new Map<
      string,
      { area: string; displayArea: string; regional: string; uf: string; colab: number; ral: number; rec: number; hfc: number; gpon: number }
    >();

    for (const a of data.areas || []) {
      if (scopeFilter === 'RJ' && a.uf !== 'RJ') continue;
      if (scopeFilter === 'ES' && a.uf !== 'ES') continue;
      if (scopeFilter === 'CAPITAL' && a.regional !== 'Capital' && a.regional !== 'GPON_RJ') continue;
      if (scopeFilter === 'INTERIOR' && a.regional !== 'Interior') continue;
      if (areaFilter && a.area !== areaFilter) continue;
      byArea.set(a.area, {
        area: a.area,
        displayArea: a.area === 'GPON_RJ' ? 'RJ' : a.area,
        regional: a.regional,
        uf: a.uf,
        colab: colabDraft[a.area] ? computeColabTotal(colabDraft[a.area]) : Number(a.qtd_colaboradores ?? 0),
        ral: 0,
        rec: 0,
        hfc: 0,
        gpon: 0,
      });
    }

    for (const rec of data.records || []) {
      if (activeMonthsSet && !activeMonthsSet.has(rec.mes.trim().toLowerCase())) continue;
      const entry = byArea.get(rec.area);
      if (!entry) continue;
      if (showRal) entry.ral += rec.ral;
      if (showRec) entry.rec += rec.rec;
      if (showHfc) {
        entry.hfc += rec.hfc;
        entry.gpon += rec.gpon || 0;
      }
    }

    return Array.from(byArea.values())
      .map((item) => {
        const total = item.ral + item.rec + item.hfc + item.gpon;
        const media = item.colab > 0 && total > 0 ? total / item.colab : -1;
        return { ...item, total, media };
      })
      .sort((a, b) => {
        const mul = sortDir === 'asc' ? 1 : -1;
        if (sortKey === 'regional' || sortKey === 'displayArea') {
          return a[sortKey].localeCompare(b[sortKey], 'pt-BR') * mul;
        }
        const av = a[sortKey];
        const bv = b[sortKey];
        if (av === bv) return a.displayArea.localeCompare(b.displayArea, 'pt-BR');
        if (av < 0 && bv >= 0) return 1;
        if (bv < 0 && av >= 0) return -1;
        return (av - bv) * mul;
      });
  }, [data, scopeFilter, areaFilter, activeMonthsSet, showRal, showRec, showHfc, colabDraft, sortKey, sortDir]);

  const grandTotals = useMemo(() => {
    return filteredSummary.reduce(
      (acc, r) => ({
        colab: Number((acc.colab + r.colab).toFixed(2)),
        ral: acc.ral + r.ral,
        rec: acc.rec + r.rec,
        hfc: acc.hfc + r.hfc,
        gpon: acc.gpon + r.gpon,
        total: acc.total + r.ral + r.rec + r.hfc + r.gpon,
      }),
      { colab: 0, ral: 0, rec: 0, hfc: 0, gpon: 0, total: 0 }
    );
  }, [filteredSummary]);

  function handleExportDimCsv() {
    const params = new URLSearchParams();
    params.set('scope', scopeFilter);
    if (areaFilter) params.set('area', areaFilter);
    if (activeMonthsSet) {
      params.set('meses', Array.from(activeMonthsSet).join(','));
    }
    params.set('ral', showRal ? '1' : '0');
    params.set('rec', showRec ? '1' : '0');
    params.set('hfc', showHfc ? '1' : '0');
    window.location.href = `/api/relatorio/dimensionamento/export?${params.toString()}`;
  }

  if (loading) {
    return (
      <div className="p-12 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
        <div className="w-4 h-4 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
        Processando bases RAL, REC e HFC...
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
        {errorMsg}
      </div>
    );
  }

  const bases = data?.bases || {};

  return (
    <div className="space-y-5">
      {/* Status das Bases Únicas (aba Base de Dados) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {(
          [
            { key: 'ral', title: 'Base RAL (SubCluster · Mês Fecom)', meta: bases.ral },
            { key: 'rec', title: 'Base REC (SubCluster · Mês Fecom)', meta: bases.rec },
            { key: 'hfc', title: 'Base HFC (SubCluster · MÊS INCIDENTE · PARTE_REDE)', meta: bases.hfc },
          ] as const
        ).map((b) => (
          <Card key={b.key} className="p-3.5 bg-[#0F1422] border-white/10 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-slate-300 uppercase">{b.title}</div>
              <div className="text-xs text-slate-400 truncate mt-0.5">
                {b.meta?.loaded ? `${b.meta.filename} (${b.meta.uploaded_at})` : 'Não carregada na aba Base de Dados'}
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                b.meta?.loaded
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
              }`}
            >
              {b.meta?.loaded ? 'Ativa' : 'Pendente'}
            </span>
          </Card>
        ))}
      </div>

      {/* Figura 1 (Retrátil): Quantidade de Colaboradores */}
      <Card className="bg-[#0F1422] border-white/10 overflow-hidden">
        <button
          type="button"
          onClick={() => setColabOpen((v) => !v)}
          className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.02] transition cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <Users className="w-4 h-4 text-red-400" />
            <div>
              <span className="text-sm font-bold text-white">
                Figura 1 — Quantidade de Colaboradores por Área
              </span>
              <span className="ml-3 text-xs font-mono text-sky-300">
                Total cadastrado: {totalColab}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span>{colabOpen ? 'Recolher' : 'Expandir'}</span>
            {colabOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </div>
        </button>

        {colabOpen && (
          <div className="px-5 pb-5 pt-2 border-t border-white/10 space-y-4">
            <div className="overflow-x-auto border border-white/10 rounded-xl">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-amber-400 text-slate-950 font-extrabold border-b border-black/15">
                    <th className="py-2 px-3 whitespace-nowrap">Cluster</th>
                    <th className="py-2 px-3 whitespace-nowrap">Areas</th>
                    <th className="py-2 px-3 whitespace-nowrap">Áreas completa</th>
                    <th className="py-2 px-2.5 text-center whitespace-nowrap">Supervisor</th>
                    <th className="py-2 px-2.5 text-center whitespace-nowrap">Ponto Focal</th>
                    <th className="py-2 px-2.5 text-center whitespace-nowrap">Tec_Proprio (Uni)</th>
                    <th className="py-2 px-2.5 text-center whitespace-nowrap">Tec_Proprio (Uni) - Madrugada</th>
                    <th className="py-2 px-2.5 text-center whitespace-nowrap">Equipe Parceira (Dupla)</th>
                    <th className="py-2 px-2.5 text-center whitespace-nowrap">Equipe Parceira (Dupla) - Madrugada</th>
                    <th className="py-2 px-3 text-right whitespace-nowrap">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {FIGURA1_CANONICAL_AREAS.map((row) => {
                    const d = colabDraft[row.areaKey] || {
                      supervisor: 0,
                      ponto_focal: 0,
                      tec_proprio_uni: 0,
                      tec_proprio_madrugada: 0,
                      equipe_parceira_dupla: 0,
                      equipe_parceira_madrugada: 0,
                    };
                    const rowTotal = computeColabTotal(d);
                    const fields: (keyof DimColabDraft)[] = [
                      'supervisor',
                      'ponto_focal',
                      'tec_proprio_uni',
                      'tec_proprio_madrugada',
                      'equipe_parceira_dupla',
                      'equipe_parceira_madrugada',
                    ];
                    return (
                      <tr key={row.areaKey} className="hover:bg-white/[0.03]">
                        <td className="py-1.5 px-3 font-semibold text-slate-300 whitespace-nowrap">{row.cluster}</td>
                        <td className="py-1.5 px-3 font-mono text-slate-200 whitespace-nowrap">{row.code}</td>
                        <td className="py-1.5 px-3 text-slate-200 whitespace-nowrap">{row.areaCompleta}</td>
                        {fields.map((fk) => (
                          <td key={fk} className="py-1.5 px-2 text-center">
                            <input
                              type="number"
                              min={0}
                              disabled={!canEdit}
                              value={d[fk] || ''}
                              placeholder="0"
                              onChange={(e) => {
                                const val = Math.max(0, parseInt(e.target.value || '0', 10) || 0);
                                setColabDraft((prev) => ({
                                  ...prev,
                                  [row.areaKey]: {
                                    ...(prev[row.areaKey] || {
                                      supervisor: 0,
                                      ponto_focal: 0,
                                      tec_proprio_uni: 0,
                                      tec_proprio_madrugada: 0,
                                      equipe_parceira_dupla: 0,
                                      equipe_parceira_madrugada: 0,
                                    }),
                                    [fk]: val,
                                  },
                                }));
                              }}
                              className="w-16 h-7 px-1.5 rounded-md bg-[#090D16] border border-white/15 text-center text-xs font-mono text-white focus:outline-none focus:border-red-500/60"
                            />
                          </td>
                        ))}
                        <td className="py-1.5 px-3 text-right font-mono font-extrabold text-amber-300">
                          {rowTotal.toLocaleString('pt-BR')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {canEdit && (
              <div className="flex justify-end">
                <Button
                  onClick={handleSaveColaboradores}
                  disabled={savingColab}
                  className="bg-red-600 hover:bg-red-500 text-white text-xs font-semibold"
                >
                  {savingColab ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Save className="w-3.5 h-3.5 mr-1.5" />}
                  Salvar Colaboradores
                </Button>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Filtros + Exportação CSV */}
      <Card className="p-4 bg-[#0F1422] border-white/10 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                { id: 'ALL', label: 'RJ + ES' },
                { id: 'RJ', label: 'RJ' },
                { id: 'ES', label: 'ES' },
                { id: 'CAPITAL', label: 'Capital' },
                { id: 'INTERIOR', label: 'Interior' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setScopeFilter(s.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  scopeFilter === s.id
                    ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                    : 'bg-[#090D16] text-slate-400 border border-white/10 hover:text-white'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {(
              [
                { label: 'RAL', active: showRal, toggle: () => setShowRal((v) => !v) },
                { label: 'REC', active: showRec, toggle: () => setShowRec((v) => !v) },
                { label: 'HFC', active: showHfc, toggle: () => setShowHfc((v) => !v) },
              ] as const
            ).map((t) => (
              <button
                key={t.label}
                type="button"
                onClick={t.toggle}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                  t.active
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                    : 'bg-[#090D16] text-slate-500 border-white/10'
                }`}
              >
                {t.label}
              </button>
            ))}

            <Button
              variant="outline"
              onClick={handleExportDimCsv}
              className="border-white/10 hover:border-emerald-500/40 text-slate-200 text-xs"
            >
              <Download className="w-3.5 h-3.5 mr-1.5 text-emerald-400" />
              Baixar Cálculo (.csv)
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 items-start">
          <div>
            <label className="text-[11px] font-semibold text-slate-400 block mb-1">
              Área (SubCluster)
            </label>
            <Select
              value={areaFilter}
              onChange={(e) => setAreaFilter(e.target.value)}
              className="bg-[#090D16] border-white/10 text-slate-100 text-xs"
            >
              <option value="">Todas as Áreas</option>
              {(data?.areas || []).map((a) => (
                <option key={a.area} value={a.area}>
                  {a.area} ({a.uf} · {a.regional})
                </option>
              ))}
            </Select>
          </div>

          <div className="lg:col-span-2 space-y-2">
            <label className="text-[11px] font-semibold text-slate-400 block">
              Período
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPeriodMode('current')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                  periodMode === 'current'
                    ? 'bg-red-500/20 text-red-300 border-red-500/40'
                    : 'bg-[#090D16] text-slate-400 border-white/10 hover:text-white'
                }`}
              >
                Mês Corrente ({currentMonthKey})
              </button>
              <button
                type="button"
                onClick={() => setPeriodMode('three_months')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                  periodMode === 'three_months'
                    ? 'bg-red-500/20 text-red-300 border-red-500/40'
                    : 'bg-[#090D16] text-slate-400 border-white/10 hover:text-white'
                }`}
                title={threeMonthsKeys.join(' / ').toUpperCase()}
              >
                Três Meses ({threeMonthsKeys.map((m) => m.split('/')[0].toUpperCase()).join('/')})
              </button>
              <button
                type="button"
                onClick={() => setPeriodMode('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                  periodMode === 'all'
                    ? 'bg-red-500/20 text-red-300 border-red-500/40'
                    : 'bg-[#090D16] text-slate-400 border-white/10 hover:text-white'
                }`}
              >
                Todos os Meses
              </button>
            </div>

            {sortedAvailableMonths.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[10px] uppercase tracking-wider text-slate-500 mr-1">
                  Meses:
                </span>
                {sortedAvailableMonths.map((m) => {
                  const mLow = m.trim().toLowerCase();
                  const checked =
                    periodMode === 'custom'
                      ? selectedMonths.includes(m)
                      : activeMonthsSet
                      ? activeMonthsSet.has(mLow)
                      : false;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => toggleCustomMonth(m)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold border transition cursor-pointer ${
                        checked
                          ? 'bg-sky-500/20 text-sky-200 border-sky-400/50'
                          : 'bg-[#090D16] text-slate-400 border-white/10 hover:text-white'
                      }`}
                    >
                      <span
                        className={`w-3 h-3 rounded-sm border flex items-center justify-center text-[9px] ${
                          checked ? 'bg-sky-500 border-sky-400 text-white' : 'border-slate-500'
                        }`}
                      >
                        {checked ? '✓' : ''}
                      </span>
                      {m}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* Figura 2: Resumo RAL, REC e HFC */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Card className="p-4 bg-[#0F1422] border-white/10">
          <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Colaboradores</div>
          <div className="text-2xl font-extrabold text-white font-mono mt-1">{grandTotals.colab}</div>
        </Card>
        <Card className="p-4 bg-[#0F1422] border-white/10">
          <div className="text-[10px] uppercase tracking-wider text-red-300 font-bold">RAL</div>
          <div className="text-2xl font-extrabold text-red-400 font-mono mt-1">{showRal ? grandTotals.ral : '-'}</div>
        </Card>
        <Card className="p-4 bg-[#0F1422] border-white/10">
          <div className="text-[10px] uppercase tracking-wider text-sky-300 font-bold">REC</div>
          <div className="text-2xl font-extrabold text-sky-300 font-mono mt-1">{showRec ? grandTotals.rec : '-'}</div>
        </Card>
        <Card className="p-4 bg-[#0F1422] border-white/10">
          <div className="text-[10px] uppercase tracking-wider text-amber-300 font-bold">HFC</div>
          <div className="text-2xl font-extrabold text-amber-300 font-mono mt-1">{showHfc ? grandTotals.hfc : '-'}</div>
        </Card>
        <Card className="p-4 bg-[#0F1422] border-emerald-500/30 col-span-2 sm:col-span-1">
          <div className="text-[10px] uppercase tracking-wider text-emerald-300 font-bold">Total Acionamentos</div>
          <div className="text-2xl font-extrabold text-emerald-400 font-mono mt-1">{grandTotals.total}</div>
        </Card>
      </div>

      <Card className="overflow-hidden bg-[#0F1422] border-white/10">
        <div className="px-5 py-3 border-b border-white/10 flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-bold text-white">
            Figura 2 — Resumo de Acionamentos (RAL, REC e HFC)
          </h3>
          <span className="text-[11px] text-slate-400">
            Capital: PARTE_REDE = HFC | GPON Capital consolidado em GPON_RJ
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-white/[0.04] text-slate-300 border-b border-white/10">
                {(
                  [
                    { key: 'regional', label: 'Cluster', align: 'left', color: '' },
                    { key: 'displayArea', label: 'Areas', align: 'left', color: '' },
                    ...(showRal ? [{ key: 'ral' as DimSortKey, label: 'RAL', align: 'center', color: 'text-red-300' }] : []),
                    ...(showRec ? [{ key: 'rec' as DimSortKey, label: 'REC', align: 'center', color: 'text-sky-300' }] : []),
                    ...(showHfc ? [{ key: 'hfc' as DimSortKey, label: 'HFC', align: 'center', color: 'text-amber-300' }] : []),
                    ...(showHfc ? [{ key: 'gpon' as DimSortKey, label: 'GPON', align: 'center', color: 'text-purple-300' }] : []),
                    { key: 'total', label: 'Total', align: 'center', color: '' },
                    { key: 'colab', label: 'Equipes', align: 'center', color: '' },
                    { key: 'media', label: 'Média/Técnico', align: 'center', color: 'text-emerald-300' },
                  ] as { key: DimSortKey; label: string; align: 'left' | 'center'; color: string }[]
                ).map((col) => {
                  const active = sortKey === col.key;
                  const Icon = active ? (sortDir === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;
                  return (
                    <th key={col.key} className={`py-2.5 px-3 font-bold whitespace-nowrap ${col.color}`}>
                      <button
                        type="button"
                        onClick={() => handleToggleSort(col.key)}
                        className={`inline-flex items-center gap-1 hover:text-white transition cursor-pointer ${
                          col.align === 'center' ? 'justify-center w-full' : ''
                        }`}
                        title="Ordenar por maior, menor ou ordem alfabética"
                      >
                        <span>{col.label}</span>
                        <Icon className={`w-3 h-3 ${active ? 'text-red-400' : 'opacity-45'}`} />
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filteredSummary.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    Nenhum acionamento encontrado para os filtros selecionados. Verifique se as bases RAL, REC e HFC foram carregadas na aba Base de Dados.
                  </td>
                </tr>
              ) : (
                filteredSummary.map((r) => {
                  const isGponRj = r.area === 'GPON_RJ';
                  const rowTot = r.total;
                  const ratio = r.media >= 0 ? r.media.toFixed(2).replace('.', ',') : '-';
                  return (
                    <tr key={r.area} className="hover:bg-white/[0.03]">
                      <td className="py-2 px-3 font-semibold text-slate-300 whitespace-nowrap">{r.regional}</td>
                      <td className="py-2 px-3 font-bold text-slate-100 whitespace-nowrap">{r.displayArea}</td>
                      {showRal && (
                        <td className="py-2 px-3 text-center font-mono text-red-300">
                          {isGponRj ? '-' : r.ral > 0 ? r.ral : '-'}
                        </td>
                      )}
                      {showRec && (
                        <td className="py-2 px-3 text-center font-mono text-sky-300">
                          {isGponRj ? '-' : r.rec > 0 ? r.rec : '-'}
                        </td>
                      )}
                      {showHfc && (
                        <td className="py-2 px-3 text-center font-mono text-amber-300">
                          {isGponRj ? '-' : r.hfc > 0 ? r.hfc : '-'}
                        </td>
                      )}
                      {showHfc && (
                        <td className="py-2 px-3 text-center font-mono text-purple-300">
                          {r.gpon > 0 ? r.gpon : '-'}
                        </td>
                      )}
                      <td className="py-2 px-3 text-center font-mono font-bold text-white">
                        {rowTot > 0 ? rowTot : '-'}
                      </td>
                      <td className="py-2 px-3 text-center font-mono text-slate-200">
                        {r.colab > 0 ? r.colab.toLocaleString('pt-BR') : '-'}
                      </td>
                      <td className="py-2 px-3 text-center font-mono text-emerald-300">{ratio}</td>
                    </tr>
                  );
                })
              )}
              {filteredSummary.length > 0 && (
                <tr className="bg-white/[0.05] border-t border-white/15 font-extrabold">
                  <td className="py-2.5 px-3 text-white" colSpan={2}>
                    Total Geral
                  </td>
                  {showRal && <td className="py-2.5 px-3 text-center font-mono text-red-300">{grandTotals.ral > 0 ? grandTotals.ral : '-'}</td>}
                  {showRec && <td className="py-2.5 px-3 text-center font-mono text-sky-300">{grandTotals.rec > 0 ? grandTotals.rec : '-'}</td>}
                  {showHfc && <td className="py-2.5 px-3 text-center font-mono text-amber-300">{grandTotals.hfc > 0 ? grandTotals.hfc : '-'}</td>}
                  {showHfc && <td className="py-2.5 px-3 text-center font-mono text-purple-300">{grandTotals.gpon > 0 ? grandTotals.gpon : '-'}</td>}
                  <td className="py-2.5 px-3 text-center font-mono text-emerald-400">{grandTotals.total > 0 ? grandTotals.total : '-'}</td>
                  <td className="py-2.5 px-3 text-center font-mono text-white">
                    {grandTotals.colab > 0 ? grandTotals.colab.toLocaleString('pt-BR') : '-'}
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono text-emerald-300">
                    {grandTotals.colab > 0 && grandTotals.total > 0 ? (grandTotals.total / grandTotals.colab).toFixed(2).replace('.', ',') : '-'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

interface BfmMonthMeta {
  slot_key: string;
  label: string;
  year: number;
  month: number;
  filename: string;
  uploaded_at: string;
}

interface BfmReportResponse {
  ok: boolean;
  available_months: BfmMonthMeta[];
  selected_months: string[];
  data_gerado: string;
  total_qtd: number;
  top_area: { area: string; qtd: number } | null;
  top_gestor: { gestor: string; qtd: number; area: string } | null;
  top_tecnico: { tecnico: string; gestor: string; qtd: number; area: string } | null;
  area_summary: { area: string; qtd: number }[];
  gestor_ranking: { gestor: string; qtd: number; area: string }[];
  tecnico_ranking: { tecnico: string; gestor: string; qtd: number; area: string }[];
}

function BfmReportTab() {
  const [selectedMonths, setSelectedMonths] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<'gestor' | 'tecnico'>('gestor');
  const [areaFilter, setAreaFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<BfmReportResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const loadBfm = async (monthsArr: string[], areaVal: string, searchVal: string) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await api.get<BfmReportResponse>('/api/relatorio/bfm', {
        months: monthsArr.length > 0 ? monthsArr.join(',') : undefined,
        area: areaVal || undefined,
        search: searchVal.trim() || undefined,
      });
      setData(res);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao carregar relatório BFM.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      loadBfm(selectedMonths, areaFilter, search);
    }, 150);
    return () => clearTimeout(t);
  }, [selectedMonths, areaFilter, search]);

  const toggleMonth = (slotKey: string) => {
    setSelectedMonths((prev) =>
      prev.includes(slotKey) ? prev.filter((x) => x !== slotKey) : [...prev, slotKey],
    );
  };

  const handleExportCsv = () => {
    const params = new URLSearchParams();
    if (selectedMonths.length > 0) params.set('months', selectedMonths.join(','));
    if (areaFilter) params.set('area', areaFilter);
    if (search.trim()) params.set('search', search.trim());
    params.set('view', viewMode);
    window.location.href = `/api/relatorio/bfm/export?${params.toString()}`;
  };

  return (
    <div className="space-y-5">
      {/* Filtros: Mês, Visão (Gestor / Técnico), Área, Busca */}
      <Card className="p-4 bg-[#0F1422] border-white/10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-white">Relatório do BFM (Base de Dados → BFM)</h3>
            <p className="text-xs text-slate-400">
              Ranking de quem mais sobe informações no BFM por Área, Gestor, Técnico e Mês.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center p-1 rounded-xl bg-[#090D16] border border-white/10">
              <button
                type="button"
                onClick={() => setViewMode('gestor')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  viewMode === 'gestor'
                    ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Por Gestor
              </button>
              <button
                type="button"
                onClick={() => setViewMode('tecnico')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  viewMode === 'tecnico'
                    ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Por Técnico
              </button>
            </div>
            <Button
              variant="outline"
              onClick={handleExportCsv}
              className="text-xs border-white/10 hover:border-emerald-500/40"
            >
              <Download className="w-3.5 h-3.5 mr-1.5 text-emerald-400" />
              Exportar CSV
            </Button>
          </div>
        </div>

        {/* Seleção de Meses carregados na aba Base de Dados -> BFM */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-slate-400">
            Meses carregados no BFM (selecione 1 ou mais, ou deixe em Todos):
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedMonths([])}
              className={`px-3 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                selectedMonths.length === 0
                  ? 'bg-red-500/20 text-red-300 border-red-500/40'
                  : 'bg-white/[0.03] text-slate-400 border-white/10 hover:text-white'
              }`}
            >
              Todos ({data?.available_months.length ?? 0})
            </button>
            {(data?.available_months || []).map((m) => {
              const active = selectedMonths.includes(m.slot_key);
              return (
                <button
                  key={m.slot_key}
                  type="button"
                  onClick={() => toggleMonth(m.slot_key)}
                  title={`${m.filename} (${m.uploaded_at})`}
                  className={`px-3 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                    active
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-white/[0.03] text-slate-300 border-white/10 hover:border-white/25'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-[11px] font-semibold text-slate-400 block mb-1">Filtrar por Área</label>
            <Select
              value={areaFilter}
              onChange={(e) => setAreaFilter(e.target.value)}
              className="bg-[#090D16] border-white/10 text-slate-100 text-xs"
            >
              <option value="">Todas as Áreas</option>
              <option value="Capital">Capital</option>
              <option value="Interior">Interior</option>
              <option value="FTTH">FTTH</option>
              <option value="Madrugada">Madrugada</option>
            </Select>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-400 block mb-1">
              Buscar Gestor, Técnico ou Área
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Digite o nome do gestor ou técnico..."
                className="pl-8 bg-[#090D16] border-white/10 text-slate-100 text-xs"
              />
            </div>
          </div>
        </div>
      </Card>

      {errorMsg && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {errorMsg}
        </div>
      )}

      {/* KPIs de destaque */}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Card className="p-4 bg-[#0F1422] border-white/10 border-l-4 border-l-red-500">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
              Área que Mais Sobe
            </div>
            <div className="text-lg font-extrabold text-white mt-1 truncate">
              {data.top_area ? `${data.top_area.area} (${data.top_area.qtd})` : '-'}
            </div>
          </Card>
          <Card className="p-4 bg-[#0F1422] border-white/10 border-l-4 border-l-amber-500">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
              1º Lugar — Gestor
            </div>
            <div className="text-sm font-extrabold text-amber-300 mt-1 truncate" title={data.top_gestor?.gestor || ''}>
              {data.top_gestor ? `${data.top_gestor.gestor} (${data.top_gestor.qtd})` : '-'}
            </div>
          </Card>
          <Card className="p-4 bg-[#0F1422] border-white/10 border-l-4 border-l-sky-500">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
              1º Lugar — Técnico
            </div>
            <div className="text-sm font-extrabold text-sky-300 mt-1 truncate" title={data.top_tecnico?.tecnico || ''}>
              {data.top_tecnico ? `${data.top_tecnico.tecnico} (${data.top_tecnico.qtd})` : '-'}
            </div>
          </Card>
          <Card className="p-4 bg-[#0F1422] border-white/10 border-l-4 border-l-emerald-500">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
              Total Subido (Qtd)
            </div>
            <div className="text-lg font-extrabold text-emerald-400 font-mono mt-1">
              {data.total_qtd.toLocaleString('pt-BR')}
            </div>
          </Card>
        </div>
      )}

      {loading ? (
        <div className="p-10 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-red-400" />
          Processando bases BFM...
        </div>
      ) : !data || data.available_months.length === 0 ? (
        <Card className="p-10 text-center bg-[#0F1422] border-white/10 space-y-2">
          <FileSpreadsheet className="w-10 h-10 mx-auto text-red-400/70" />
          <div className="text-sm font-bold text-white">Nenhuma base BFM carregada</div>
          <p className="text-xs text-slate-400">
            Carregue os arquivos mensais na aba <strong className="text-slate-200">Base de Dados → BFM</strong> para gerar o ranking e o relatório do BFM.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          {/* Ranking Principal (GESTOR ou TÉCNICO) */}
          <Card className="lg:col-span-2 overflow-hidden bg-[#0F1422] border-white/10">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-red-600 text-white font-bold uppercase tracking-wider">
                    <th className="py-2.5 px-3 text-center w-12">#</th>
                    <th className="py-2.5 px-3">{viewMode === 'tecnico' ? 'TÉCNICO' : 'GESTOR'}</th>
                    {viewMode === 'tecnico' && <th className="py-2.5 px-3">GESTOR</th>}
                    <th className="py-2.5 px-3 text-right w-20">Qtd</th>
                    <th className="py-2.5 px-3 w-36">Area</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {viewMode === 'tecnico' ? (
                    data.tecnico_ranking.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-400">
                          Nenhum técnico encontrado com os filtros aplicados.
                        </td>
                      </tr>
                    ) : (
                      data.tecnico_ranking.map((r, idx) => (
                        <tr key={`${r.tecnico}-${r.gestor}-${idx}`} className="hover:bg-white/[0.03]">
                          <td className="py-2 px-3 text-center font-mono text-slate-400">{idx + 1}</td>
                          <td className="py-2 px-3 font-semibold text-white">{r.tecnico}</td>
                          <td className="py-2 px-3 text-slate-300">{r.gestor}</td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-slate-100">{r.qtd}</td>
                          <td className="py-2 px-3 text-slate-300">{r.area}</td>
                        </tr>
                      ))
                    )
                  ) : data.gestor_ranking.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-400">
                        Nenhum gestor encontrado com os filtros aplicados.
                      </td>
                    </tr>
                  ) : (
                    data.gestor_ranking.map((r, idx) => (
                      <tr key={`${r.gestor}-${idx}`} className="hover:bg-white/[0.03]">
                        <td className="py-2 px-3 text-center font-mono text-slate-400">{idx + 1}</td>
                        <td className="py-2 px-3 font-semibold text-white">{r.gestor}</td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-slate-100">{r.qtd}</td>
                        <td className="py-2 px-3 text-slate-300">{r.area}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Resumo Lateral: Relatório do BFM + Data - Gerado */}
          <div className="space-y-4">
            <Card className="overflow-hidden bg-[#0F1422] border-white/10">
              <div className="bg-red-600 text-white text-center font-bold text-sm py-2 px-3 border-b border-red-700">
                Relatório do BFM
              </div>
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-red-600/90 text-white font-bold">
                    <th className="py-2 px-3 text-left">Area</th>
                    <th className="py-2 px-3 text-right">Qtd</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {data.area_summary.map((a) => (
                    <tr key={a.area} className="hover:bg-white/[0.03]">
                      <td className="py-2 px-3 font-semibold text-slate-200">{a.area}</td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-white">{a.qtd}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>

            <Card className="p-3 bg-[#0F1422] border-white/10 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-300">Data - Gerado</span>
              <span className="font-mono font-bold text-white">{data.data_gerado}</span>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
