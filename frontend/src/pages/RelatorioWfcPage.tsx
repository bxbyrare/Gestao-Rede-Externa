import { useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Printer, Upload } from 'lucide-react';
import { Button, Card, PageHeader, SegmentedControl, Select, StatusNotice } from '../components/ui';

interface WfcRow {
  id: number;
  cols: string[];
  construtora: string; // Col G (6)
  area: string;        // Col K (10)
  classe: string;      // Col N (13)
  status: string;      // Col Y (24)
  cidade: string;
  uf: string;
  dataStr: string;
  prioridade: 'Sim' | 'Não';
}

function parseCsvLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delim && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function norm(v: string): string {
  return (v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
}

function SvgLineChart({ title, points, color }: { title: string; points: { label: string; value: number }[]; color: string }) {
  const maxVal = Math.max(1, ...points.map((p) => p.value));
  const w = 520;
  const h = 180;
  const padX = 28;
  const padY = 24;
  const stepX = points.length > 1 ? (w - padX * 2) / (points.length - 1) : 0;

  const coords = points.map((p, i) => {
    const x = padX + i * stepX;
    const y = h - padY - (p.value / maxVal) * (h - padY * 2);
    return { x, y, ...p };
  });

  const pathD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');

  return (
    <Card className="p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="text-sm font-bold text-[var(--ink)]">{title}</div>
        <span className="text-[11px] text-[var(--ink-muted)]">Últimos 15 dias</span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-44 overflow-visible">
        <line x1={padX} y1={h - padY} x2={w - padX} y2={h - padY} stroke="var(--hairline)" strokeWidth="1" />
        {pathD && <path d={pathD} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" />}
        {coords.map((c, idx) => (
          <g key={idx}>
            <circle cx={c.x} cy={c.y} r="3.5" fill={color} />
            <text x={c.x} y={c.y - 8} textAnchor="middle" fill="var(--ink)" fontSize="9" fontWeight="bold">
              {c.value}
            </text>
            <text x={c.x} y={h - 6} textAnchor="middle" fill="var(--ink-muted)" fontSize="8">
              {c.label}
            </text>
          </g>
        ))}
      </svg>
    </Card>
  );
}

export default function RelatorioWfcPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [subTab, setSubTab] = useState<'graficos' | 'base'>('graficos');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<WfcRow[]>([]);
  const [fileName, setFileName] = useState<string>('');

  const [filterConstrutora, setFilterConstrutora] = useState<string>('ALL');
  const [filterCidade, setFilterCidade] = useState<string>('ALL');
  const [filterArea, setFilterArea] = useState<string>('ALL');
  const [page, setPage] = useState(1);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const PAGE_SIZE = 200;

  function handleCsvUpload(file: File | undefined) {
    if (!file) return;
    setUploadError(null);
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
      if (lines.length < 2) {
        setUploadError('Arquivo CSV vazio ou inválido.');
        return;
      }
      const delim = lines[0].split(';').length >= lines[0].split(',').length ? ';' : ',';
      const hdrs = parseCsvLine(lines[0].replace(/^\uFEFF/, ''), delim);
      setHeaders(hdrs);

      const idxCidade = hdrs.findIndex((h) => norm(h).includes('CIDADE') || norm(h).includes('MUNICIPIO'));
      const idxUf = hdrs.findIndex((h) => norm(h) === 'UF' || norm(h).includes('ESTADO'));
      const idxData = hdrs.findIndex((h) => norm(h).includes('DATA') || norm(h).includes('INICIO') || norm(h).includes('CRIACAO'));
      const idxPrio = hdrs.findIndex((h) => norm(h) === 'PRIORIDADE');

      const parsed: WfcRow[] = [];
      for (let i = 1; i < lines.length; i++) {
        const cols = parseCsvLine(lines[i], delim);
        if (cols.length < 5) continue;
        const rawPrio = idxPrio >= 0 ? norm(cols[idxPrio] || '') : '';
        parsed.push({
          id: i,
          cols,
          construtora: cols[6] || '',
          area: cols[10] || '',
          classe: cols[13] || '',
          status: cols[24] || '',
          cidade: idxCidade >= 0 ? cols[idxCidade] || '' : cols[1] || '',
          uf: idxUf >= 0 ? cols[idxUf] || '' : '',
          dataStr: idxData >= 0 ? cols[idxData] || '' : '',
          prioridade: rawPrio === 'SIM' ? 'Sim' : 'Não',
        });
      }
      setRows(parsed);
      setPage(1);
    };
    reader.readAsText(file, 'utf-8');
  }

  const construtoras = useMemo(() => Array.from(new Set(rows.map((r) => r.construtora).filter(Boolean))).sort(), [rows]);
  const cidades = useMemo(() => Array.from(new Set(rows.map((r) => r.cidade).filter(Boolean))).sort(), [rows]);
  const areas = useMemo(() => Array.from(new Set(rows.map((r) => r.area).filter(Boolean))).sort(), [rows]);

  const filteredRows = useMemo(() => {
    return rows.filter((r) => {
      if (filterConstrutora !== 'ALL' && r.construtora !== filterConstrutora) return false;
      if (filterCidade !== 'ALL' && r.cidade !== filterCidade) return false;
      if (filterArea !== 'ALL' && r.area !== filterArea) return false;
      return true;
    });
  }, [rows, filterConstrutora, filterCidade, filterArea]);

  // Gráfico 1: Total de WFC (Status Pendente/Técnico, Construtora FFA INFRA ESTRUTURA ou filtrada, Classe FO/Coaxial, por Área)
  const chart1Data = useMemo(() => {
    const map = new Map<string, { area: string; fo: number; coaxial: number; total: number }>();
    for (const r of filteredRows) {
      const st = norm(r.status);
      if (!st.includes('PENDENTE') && !st.includes('TECNICO')) continue;
      if (filterConstrutora === 'ALL' && construtoras.some((c) => norm(c).includes('FFA INFRA'))) {
        if (!norm(r.construtora).includes('FFA INFRA')) continue;
      }
      const cl = norm(r.classe);
      const isFo = cl.includes('FO') || cl.includes('OPT');
      const isCoax = cl.includes('COAX') || cl.includes('HFC');
      if (!isFo && !isCoax) continue;
      const ar = r.area || 'Sem Área';
      const entry = map.get(ar) || { area: ar, fo: 0, coaxial: 0, total: 0 };
      if (isFo) entry.fo++;
      if (isCoax) entry.coaxial++;
      entry.total++;
      map.set(ar, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [filteredRows, filterConstrutora, construtoras]);

  const prioridadeSummary = useMemo(() => {
    let sim = 0;
    let nao = 0;
    for (const r of filteredRows) {
      if (r.prioridade === 'Sim') sim++;
      else nao++;
    }
    return { sim, nao };
  }, [filteredRows]);

  // Gráfico 2: Últimos 15 dias (RJ e ES)
  const { rj15, es15 } = useMemo(() => {
    const days: string[] = [];
    const now = new Date();
    for (let d = 14; d >= 0; d--) {
      const dt = new Date(now);
      dt.setDate(now.getDate() - d);
      const dd = String(dt.getDate()).padStart(2, '0');
      const mm = String(dt.getMonth() + 1).padStart(2, '0');
      days.push(`${dd}/${mm}`);
    }
    const rjMap = new Map(days.map((d) => [d, 0]));
    const esMap = new Map(days.map((d) => [d, 0]));

    for (const r of filteredRows) {
      const st = norm(r.status);
      if (!st.includes('PENDENTE') && !st.includes('TECNICO')) continue;
      const m = r.dataStr.match(/(\d{2})\/(\d{2})/);
      if (!m) continue;
      const key = `${m[1]}/${m[2]}`;
      const ufNorm = norm(r.uf || r.cidade);
      if (ufNorm.includes('ES') || ufNorm.includes('VITORIA') || ufNorm.includes('VILA VELHA') || ufNorm.includes('SERRA') || ufNorm.includes('CARIACICA')) {
        if (esMap.has(key)) esMap.set(key, (esMap.get(key) || 0) + 1);
      } else {
        if (rjMap.has(key)) rjMap.set(key, (rjMap.get(key) || 0) + 1);
      }
    }
    return {
      rj15: days.map((d) => ({ label: d, value: rjMap.get(d) || 0 })),
      es15: days.map((d) => ({ label: d, value: esMap.get(d) || 0 })),
    };
  }, [filteredRows]);

  function togglePrioridade(id: number, val: 'Sim' | 'Não') {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, prioridade: val } : r)));
  }

  function handleDownloadCsv() {
    if (rows.length === 0) return;
    const hasPrio = headers.some((h) => norm(h) === 'PRIORIDADE');
    const outHeaders = hasPrio ? headers : [...headers, 'Prioridade'];
    const lines = [
      outHeaders.map((h) => `"${h.replace(/"/g, '""')}"`).join(';'),
      ...rows.map((r) => {
        const cols = hasPrio ? r.cols : [...r.cols, r.prioridade];
        return cols.map((c) => `"${String(c || '').replace(/"/g, '""')}"`).join(';');
      }),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName ? `atualizado_${fileName}` : 'relatorio_wfc.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(
    () => filteredRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredRows, safePage]
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Relatório · WFC"
        subtitle="Análise gerencial de WFCs pendentes, visão 15 dias (RJ / ES) e base editável com Prioridade"
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => handleCsvUpload(e.target.files?.[0])}
            />
            <Button onClick={() => fileInputRef.current?.click()}>
              <Upload className="w-4 h-4" />
              {rows.length > 0 ? 'Atualizar Base (.csv)' : 'Subir Base (.csv)'}
            </Button>
            <Button variant="outline" onClick={handleDownloadCsv} disabled={rows.length === 0}>
              <Download className="w-4 h-4" /> Baixar Base (.csv)
            </Button>
            <Button variant="outline" onClick={() => window.print()} disabled={rows.length === 0}>
              <Printer className="w-4 h-4" /> Exportar PDF
            </Button>
          </div>
        }
      />

      {uploadError && (
        <StatusNotice type="error" message={uploadError} onDismiss={() => setUploadError(null)} />
      )}

      {/* Sub-abas Gráficos / Base + Filtros */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <SegmentedControl
          value={subTab}
          onChange={setSubTab}
          options={[
            { id: 'graficos', label: 'Gráficos' },
            { id: 'base', label: 'Base', count: filteredRows.length },
          ]}
        />

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={filterConstrutora}
            onChange={(e) => { setFilterConstrutora(e.target.value); setPage(1); }}
            className="!h-9 !w-auto text-xs"
            aria-label="Filtrar por construtora"
          >
            <option value="ALL">Construtora: Todas (padrão FFA)</option>
            {construtoras.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </Select>
          <Select
            value={filterCidade}
            onChange={(e) => { setFilterCidade(e.target.value); setPage(1); }}
            className="!h-9 !w-auto text-xs"
            aria-label="Filtrar por cidade"
          >
            <option value="ALL">Cidade: Todas</option>
            {cidades.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </Select>
          <Select
            value={filterArea}
            onChange={(e) => { setFilterArea(e.target.value); setPage(1); }}
            className="!h-9 !w-auto text-xs"
            aria-label="Filtrar por área"
          >
            <option value="ALL">Área: Todas</option>
            {areas.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </Select>
        </div>
      </div>

      {rows.length === 0 ? (
        <Card className="p-10 text-center">
          <FileSpreadsheet className="w-10 h-10 text-[var(--ink-muted)] mx-auto mb-3" />
          <div className="text-sm font-bold text-[var(--ink)]">Nenhuma base WFC carregada</div>
          <div className="text-xs text-[var(--ink-muted)] mt-1">Clique em &quot;Subir Base (.csv)&quot; acima para gerar os gráficos e a tabela editável.</div>
        </Card>
      ) : subTab === 'graficos' ? (
        <div className="space-y-5">
          {/* Resumo de Prioridade */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Card className="p-4">
              <div className="text-[11px] uppercase text-[var(--ink-muted)] font-bold">Total Filtrado</div>
              <div className="text-2xl font-extrabold text-[var(--ink)] mt-1 mono">{filteredRows.length}</div>
            </Card>
            <Card className="p-4 bg-emerald-500/10 border-emerald-500/30">
              <div className="text-[11px] uppercase text-emerald-300 font-bold">Prioridade: Sim</div>
              <div className="text-2xl font-extrabold text-emerald-200 mt-1 mono">{prioridadeSummary.sim}</div>
            </Card>
            <Card className="p-4">
              <div className="text-[11px] uppercase text-[var(--ink-muted)] font-bold">Prioridade: Não</div>
              <div className="text-2xl font-extrabold text-[var(--ink)] mt-1 mono">{prioridadeSummary.nao}</div>
            </Card>
          </div>

          {/* Gráfico 1: Total de WFC */}
          <Card className="p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <div className="text-sm font-bold text-[var(--ink)]">Total de WFC por Área</div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  Status: Pendente / Técnico · Classe: FO / Coaxial
                </div>
              </div>
              <div className="text-xs font-bold text-[var(--ink)]">
                Total: {chart1Data.reduce((acc, x) => acc + x.total, 0)}
              </div>
            </div>
            {chart1Data.length === 0 ? (
              <div className="text-xs text-[var(--ink-muted)] italic">Nenhum registro encontrado para os filtros aplicados.</div>
            ) : (
              <div className="space-y-2.5">
                {chart1Data.map((item) => {
                  const maxT = Math.max(1, chart1Data[0].total);
                  const pctFo = (item.fo / maxT) * 100;
                  const pctCoax = (item.coaxial / maxT) * 100;
                  return (
                    <div key={item.area} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-[var(--ink)]">{item.area}</span>
                        <span className="font-mono text-[var(--ink-muted)]">
                          FO: {item.fo} · Coaxial: {item.coaxial} · Total: {item.total}
                        </span>
                      </div>
                      <div className="h-3 bg-white/[0.05] rounded-full overflow-hidden flex">
                        <div style={{ width: `${pctFo}%` }} className="bg-emerald-500 h-full" title={`FO: ${item.fo}`} />
                        <div style={{ width: `${pctCoax}%` }} className="bg-amber-500 h-full" title={`Coaxial: ${item.coaxial}`} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Gráfico 2: Visão dos últimos 15 dias (RJ e ES) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SvgLineChart title="WFC Pendentes (RJ)" points={rj15} color="#ef4444" />
            <SvgLineChart title="WFC Pendentes (ES)" points={es15} color="#38bdf8" />
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredRows.length > PAGE_SIZE && (
            <StatusNotice
              type="info"
              message={`Base grande (${filteredRows.length} registros): exibindo ${(safePage - 1) * PAGE_SIZE + 1}–${Math.min(safePage * PAGE_SIZE, filteredRows.length)} por página.`}
            />
          )}
          <Card className="!p-0 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[var(--ink-muted)] bg-white/[0.03]">
                  <th className="py-2.5 px-3">Prioridade</th>
                  <th className="py-2.5 px-3">Construtora</th>
                  <th className="py-2.5 px-3">Área</th>
                  <th className="py-2.5 px-3">Classe</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Cidade</th>
                  <th className="py-2.5 px-3">Data</th>
                </tr>
              </thead>
              <tbody>
                {pagedRows.map((r) => (
                  <tr key={r.id} className="border-b border-white/5 last:border-0 hover:bg-white/[0.03]">
                    <td className="py-1.5 px-3">
                      <Select
                        value={r.prioridade}
                        onChange={(e) => togglePrioridade(r.id, e.target.value as 'Sim' | 'Não')}
                        className={`!h-7 !w-auto !px-2 !py-0.5 text-xs font-bold ${
                          r.prioridade === 'Sim' ? '!border-emerald-500/40 !text-emerald-300' : ''
                        }`}
                        aria-label={`Prioridade linha ${r.id}`}
                      >
                        <option value="Não">Não</option>
                        <option value="Sim">Sim</option>
                      </Select>
                    </td>
                    <td className="py-1.5 px-3 text-[var(--ink)]">{r.construtora}</td>
                    <td className="py-1.5 px-3 text-[var(--ink)]">{r.area}</td>
                    <td className="py-1.5 px-3 text-[var(--ink)]">{r.classe}</td>
                    <td className="py-1.5 px-3 text-[var(--ink)]">{r.status}</td>
                    <td className="py-1.5 px-3 text-[var(--ink)]">{r.cidade}</td>
                    <td className="py-1.5 px-3 text-[var(--ink-muted)] font-mono">{r.dataStr}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-[var(--ink-muted)] px-1">
              <span>
                Página <strong className="text-[var(--ink)]">{safePage}</strong> de{' '}
                <strong className="text-[var(--ink)]">{totalPages}</strong> ({filteredRows.length} registros)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-8 px-3 text-xs"
                >
                  Anterior
                </Button>
                <Button
                  variant="outline"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="h-8 px-3 text-xs"
                >
                  Próxima
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
