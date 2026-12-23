import { useEffect, useMemo, useState } from 'react';
import { Save, Search, Clock, ShieldCheck, Download, Copy, Check, Calendar, Users } from 'lucide-react';
import { api } from '../api/client';
import { Button, Card, Input, PageHeader, Select, StatusNotice } from '../components/ui';
import Modal from '../components/Modal';
import { hasPermission, useAuth } from '../state/AuthContext';

const STATUSES = ['Trabalho', 'Folga', 'Férias', 'BH', 'Feriado', 'Atestado', 'Treinamento', 'Plantão'];

const STATUS_STYLE: Record<string, string> = {
  Trabalho: 'bg-white/[0.05] text-[var(--color-text-muted)] hover:bg-white/[0.1]',
  Folga: 'bg-[var(--color-danger)]/20 text-red-300 border border-red-500/30',
  Férias: 'bg-yellow-500/20 text-yellow-200 border border-yellow-500/30',
  BH: 'bg-blue-500/20 text-blue-300 border border-blue-500/30',
  Feriado: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30',
  Atestado: 'bg-purple-500/20 text-purple-300 border border-purple-500/30',
  Treinamento: 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30',
  Plantão: 'bg-orange-500/20 text-orange-300 border border-orange-500/30',
};

const STATUS_SHORT: Record<string, string> = {
  Trabalho: 'TRAB',
  Folga: 'FOLG',
  'Férias': 'FÉR',
  BH: 'BH',
  Feriado: 'FER',
  Atestado: 'ATES',
  Treinamento: 'TREI',
  'Plantão': 'PLAN',
};

const WORK_HOURS_OPTIONS = [
  { value: '08 às 17:48hs', label: '08:00 às 17:48 (Comercial Padrão)' },
  { value: '07 às 16:48hs', label: '07:00 às 16:48 (Turno Manhã)' },
  { value: '08 às 17:00hs', label: '08:00 às 17:00 (Turno Normal)' },
  { value: '09 às 18:48hs', label: '09:00 às 18:48 (Turno Intermediário)' },
  { value: '13 às 22:00hs', label: '13:00 às 22:00 (Turno Tarde)' },
  { value: '22 às 06:00hs', label: '22:00 às 06:00 (Turno Noturno)' },
  { value: 'Plantão 12x36', label: 'Plantão 12x36' },
  { value: 'Plantão 24h', label: 'Plantão 24 Horas' },
  { value: 'custom', label: 'Outro horário (personalizado)...' },
];

const DEFAULT_TEAM_TYPES = [
  'Fusão',
  'Lançamento',
  'Construção',
  'MDU',
  'Coaxial',
  'Vistoriador Estático',
  'Gestão',
];

const PLANTAO_INTERIOR_SLOTS = [
  { key: 'Lagos', label: 'Lagos', scope: 'Fibra e GPON', match: ['LAGOS', 'LGS'] },
  { key: 'Norte Fluminense', label: 'Norte Fluminense', scope: 'Fibra , HFC e GPON', match: ['NORTE', 'NOF'] },
  { key: 'SEF', label: 'SEF', scope: 'HFC , GPON e Fibra', match: ['SEF'] },
  { key: 'SUF', label: 'SUF', scope: 'HFC , GPON e Fibra', match: ['SUF'] },
  { key: 'MTP', label: 'MTP', scope: 'GPON e Fibra', match: ['MTP'] },
  { key: 'Baixada', label: 'Baixada', scope: 'GPON e Fibra', match: ['BAIXADA', 'BXD'] },
];

interface DaySchedule { status: string; work_hours: string; on_call: string }
interface ScheduleDay { date: string; day_num: number; day_label: string; day_name: string; is_weekend: boolean }
interface ScheduleTech { id: number; name: string; role: string; company: string; area: string; team_type?: string; phone?: string; schedules: Record<string, DaySchedule> }
interface ScheduleResponse {
  area_required: boolean;
  month: string;
  area?: string;
  areas_list: string[];
  team_types_list?: string[];
  days_in_month: ScheduleDay[];
  technicians: ScheduleTech[];
}

function currentMonthSlug() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export default function EscalaPage() {
  const { user } = useAuth();
  const canEdit = hasPermission(user, 'escala.edit');
  const [viewMode, setViewMode] = useState<'area' | 'gestao'>('area');
  const [month, setMonth] = useState(currentMonthSlug());
  const [area, setArea] = useState('');
  const [company, setCompany] = useState('');
  const [teamType, setTeamType] = useState('');
  const [search, setSearch] = useState('');
  const [gestaoOnlyWeekendHoliday, setGestaoOnlyWeekendHoliday] = useState(true);
  const [customHolidays, setCustomHolidays] = useState<string[]>([]);
  const [showCopyWeekendModal, setShowCopyWeekendModal] = useState(false);
  const [copySourceWeekend, setCopySourceWeekend] = useState(0);
  const [copyTargetWeekends, setCopyTargetWeekends] = useState<number[]>([]);
  const [copyOnlyOnCall, setCopyOnlyOnCall] = useState(true);
  const [showWhatsappModal, setShowWhatsappModal] = useState(false);
  const [selectedWhatsappDays, setSelectedWhatsappDays] = useState<string[]>([]);
  const [whatsappCopied, setWhatsappCopied] = useState(false);
  const [whatsappTitle, setWhatsappTitle] = useState('Plantões Interior');
  const [whatsappEscalation, setWhatsappEscalation] = useState(() => {
    try {
      return localStorage.getItem('escala_whatsapp_escalation') || 'Alexandre Candido - 21994403616';
    } catch {
      return 'Alexandre Candido - 21994403616';
    }
  });
  const [slotManagers, setSlotManagers] = useState<Record<string, string>>({});
  const [data, setData] = useState<ScheduleResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeStatus, setActiveStatus] = useState('Trabalho');
  const [selectedHoursPreset, setSelectedHoursPreset] = useState('08 às 17:48hs');
  const [customHoursInput, setCustomHoursInput] = useState('');
  const [onCallActive, setOnCallActive] = useState(false);
  const [pending, setPending] = useState<Record<string, { tech_id: number; date: string; status: string; work_hours: string; on_call: string }>>({});
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Single cell edit modal
  const [editingCell, setEditingCell] = useState<{ tech: ScheduleTech; date: string; dayLabel: string } | null>(null);
  const [modalStatus, setModalStatus] = useState('Trabalho');
  const [modalHours, setModalHours] = useState('08 às 17:48hs');
  const [modalOnCall, setModalOnCall] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(`escala_holidays_${month}`);
      const parsed = raw ? JSON.parse(raw) : [];
      setCustomHolidays(Array.isArray(parsed) ? parsed : []);
    } catch {
      setCustomHolidays([]);
    }
  }, [month]);

  function updateCustomHolidays(next: string[]) {
    setCustomHolidays(next);
    try {
      localStorage.setItem(`escala_holidays_${month}`, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }

  function load() {
    setLoading(true);
    api.get<ScheduleResponse>('/api/schedules', {
      month,
      mode: viewMode === 'gestao' ? 'gestao' : undefined,
      area: area || undefined,
      company: company || undefined,
      team_type: teamType || undefined,
      search: search || undefined,
    })
      .then((res) => {
        setData(res);
        if (res.areas_list?.length > 0 && !area) {
          // Keep user selection or let them pick
        }
      })
      .catch(() => {
        setData(null);
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    const t = setTimeout(load, search ? 300 : 0);
    return () => clearTimeout(t);
  }, [viewMode, month, area, company, teamType, search]);

  const pendingCount = Object.keys(pending).length;

  const effectiveWorkHours = useMemo(() => {
    if (activeStatus !== 'Trabalho' && activeStatus !== 'Plantão') {
      return activeStatus;
    }
    if (selectedHoursPreset === 'custom') {
      return customHoursInput.trim() || '08 às 17:48hs';
    }
    return selectedHoursPreset;
  }, [activeStatus, selectedHoursPreset, customHoursInput]);

  function cellValue(tech: ScheduleTech, date: string): DaySchedule {
    const key = `${tech.id}:${date}`;
    if (pending[key]) {
      return {
        status: pending[key].status,
        work_hours: pending[key].work_hours,
        on_call: pending[key].on_call
      };
    }
    return tech.schedules[date] || { status: 'Trabalho', work_hours: '08 às 17:48hs', on_call: '0' };
  }

  function paintCell(tech: ScheduleTech, date: string) {
    if (!canEdit) return;
    const key = `${tech.id}:${date}`;
    const work_hours = effectiveWorkHours;
    const on_call = onCallActive ? '1' : '0';
    setPending((p) => ({
      ...p,
      [key]: { tech_id: tech.id, date, status: activeStatus, work_hours, on_call }
    }));
  }

  function openCellDetail(tech: ScheduleTech, date: string, dayLabel: string) {
    if (!canEdit) return;
    const cell = cellValue(tech, date);
    setEditingCell({ tech, date, dayLabel });
    setModalStatus(cell.status);
    setModalHours(cell.work_hours);
    setModalOnCall(cell.on_call === '1');
  }

  function saveCellDetail() {
    if (!editingCell) return;
    const key = `${editingCell.tech.id}:${editingCell.date}`;
    setPending((p) => ({
      ...p,
      [key]: {
        tech_id: editingCell.tech.id,
        date: editingCell.date,
        status: modalStatus,
        work_hours: modalHours.trim() || modalStatus,
        on_call: modalOnCall ? '1' : '0'
      }
    }));
    setEditingCell(null);
  }

  async function saveAll() {
    const updates = Object.values(pending);
    if (!updates.length) return;
    setStatusMsg({ type: 'info', text: 'Salvando modificações na escala...' });
    try {
      const res = await api.post<{ updated: number }>('/api/schedules/batch', { updates });
      setStatusMsg({ type: 'success', text: `${res.updated || updates.length} dia(s) salvo(s) com sucesso na escala.` });
      setPending({});
      load();
      setTimeout(() => setStatusMsg(null), 5000);
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: `Erro ao salvar escala: ${err.message || 'Falha no servidor'}` });
    }
  }

  const technicians = useMemo(() => data?.technicians || [], [data]);
  const allDays = useMemo(() => data?.days_in_month || [], [data]);

  const holidaySet = useMemo(() => {
    const set = new Set<string>(customHolidays);
    for (const t of technicians) {
      for (const [dt, rec] of Object.entries(t.schedules || {})) {
        if (rec?.status === 'Feriado') set.add(dt);
      }
    }
    return set;
  }, [customHolidays, technicians]);

  const displayedDays = useMemo(() => {
    if (viewMode !== 'gestao' || !gestaoOnlyWeekendHoliday) return allDays;
    return allDays.filter((d) => d.is_weekend || holidaySet.has(d.date));
  }, [viewMode, gestaoOnlyWeekendHoliday, allDays, holidaySet]);

  const weekendGroups = useMemo(() => {
    const groups: { idx: number; label: string; days: ScheduleDay[] }[] = [];
    let current: ScheduleDay[] = [];
    for (const d of allDays) {
      if (d.is_weekend) {
        current.push(d);
        if (d.day_name.toLowerCase().startsWith('dom') || current.length === 2) {
          groups.push({
            idx: groups.length,
            label:
              current.length === 2
                ? `FDS ${groups.length + 1} (${current[0].day_label} e ${current[1].day_label})`
                : `FDS ${groups.length + 1} (${current[0].day_label} · ${current[0].day_name})`,
            days: current,
          });
          current = [];
        }
      } else if (current.length > 0) {
        groups.push({
          idx: groups.length,
          label: `FDS ${groups.length + 1} (${current[0].day_label} · ${current[0].day_name})`,
          days: current,
        });
        current = [];
      }
    }
    if (current.length > 0) {
      groups.push({
        idx: groups.length,
        label: `FDS ${groups.length + 1} (${current[0].day_label} · ${current[0].day_name})`,
        days: current,
      });
    }
    return groups;
  }, [allDays]);

  const weekdayOptions = useMemo(
    () => allDays.filter((d) => !d.is_weekend && !holidaySet.has(d.date)),
    [allDays, holidaySet]
  );

  function openCopyWeekendModal() {
    setCopySourceWeekend(0);
    setCopyTargetWeekends(weekendGroups.length > 1 ? [1] : []);
    setShowCopyWeekendModal(true);
  }

  function applyCopyWeekend() {
    const src = weekendGroups[copySourceWeekend];
    if (!src || copyTargetWeekends.length === 0) return;
    let count = 0;
    const nextUpdates: Record<string, { tech_id: number; date: string; status: string; work_hours: string; on_call: string }> = {};

    for (const targetIdx of copyTargetWeekends) {
      if (targetIdx === copySourceWeekend) continue;
      const tgt = weekendGroups[targetIdx];
      if (!tgt) continue;
      for (const t of technicians) {
        for (let i = 0; i < tgt.days.length; i++) {
          const srcDay = src.days[Math.min(i, src.days.length - 1)];
          const tgtDay = tgt.days[i];
          const srcCell = cellValue(t, srcDay.date);
          const isOnCallOrPlantao = srcCell.status === 'Plantão' || srcCell.on_call === '1';
          if (copyOnlyOnCall && !isOnCallOrPlantao) continue;
          nextUpdates[`${t.id}:${tgtDay.date}`] = {
            tech_id: t.id,
            date: tgtDay.date,
            status: srcCell.status,
            work_hours: srcCell.work_hours,
            on_call: srcCell.on_call,
          };
          count++;
        }
      }
    }

    if (count === 0) {
      setStatusMsg({ type: 'info', text: 'Nenhum registro de plantão/sobreaviso encontrado no fim de semana de origem para copiar.' });
      setShowCopyWeekendModal(false);
      return;
    }

    setPending((prev) => ({ ...prev, ...nextUpdates }));
    setShowCopyWeekendModal(false);
    setStatusMsg({
      type: 'info',
      text: `${count} marcação(ões) copiada(s) para os finais de semana selecionados. Clique em "Salvar alterações" para gravar.`,
    });
  }

  function openWhatsappModal() {
    const defaultDates = allDays
      .filter((d) => d.is_weekend || holidaySet.has(d.date))
      .slice(0, 2)
      .map((d) => d.date);
    setSelectedWhatsappDays(defaultDates);
    setWhatsappCopied(false);

    // Auto-fill slotManagers from technicians marked on duty in defaultDates
    const initialSlots: Record<string, string> = {};
    for (const slot of PLANTAO_INTERIOR_SLOTS) {
      const found = technicians.find((t) => {
        const areaUp = (t.area || '').toUpperCase();
        const matchesArea = slot.match.some((m) => areaUp.includes(m));
        if (!matchesArea) return false;
        return defaultDates.some((dt) => {
          const c = cellValue(t, dt);
          return c.status === 'Plantão' || c.status === 'Feriado' || c.on_call === '1';
        });
      });
      if (found) initialSlots[slot.key] = String(found.id);
    }
    setSlotManagers((prev) => ({ ...initialSlots, ...prev }));
    setShowWhatsappModal(true);
  }

  const whatsappPlantaoText = useMemo(() => {
    const chosen = allDays.filter((d) => selectedWhatsappDays.includes(d.date));
    if (chosen.length === 0) return 'Selecione ao menos um dia/fim de semana.';

    const dateParts = chosen.map((d) => d.day_label);
    let dateHeader = dateParts[0];
    if (dateParts.length === 2) {
      const [d1, m1] = dateParts[0].split('/');
      const [d2, m2] = dateParts[1].split('/');
      dateHeader = m1 === m2 ? `${d1} e ${d2}/${m2}` : `${dateParts[0]} e ${dateParts[1]}`;
    } else if (dateParts.length > 2) {
      dateHeader = dateParts.join(', ');
    }

    const header = `${(whatsappTitle || 'Plantões Interior').trim()} - ${dateHeader}`;
    const entries: string[] = [];

    for (const slot of PLANTAO_INTERIOR_SLOTS) {
      const chosenId = slotManagers[slot.key];
      let mgr = chosenId ? technicians.find((t) => String(t.id) === chosenId) : undefined;
      if (!mgr) {
        mgr = technicians.find((t) => {
          const areaUp = (t.area || '').toUpperCase();
          const matchesArea = slot.match.some((m) => areaUp.includes(m));
          if (!matchesArea) return false;
          return chosen.some((d) => {
            const c = cellValue(t, d.date);
            return c.status === 'Plantão' || c.status === 'Feriado' || c.on_call === '1' || (d.is_weekend && c.status === 'Trabalho');
          });
        });
      }
      if (mgr) {
        const phonePart = mgr.phone ? ` - ${mgr.phone}` : '';
        entries.push(`📌${slot.label} - ${mgr.name}${phonePart} - ( ${slot.scope} )`);
      } else {
        entries.push(`📌${slot.label} - A definir - ( ${slot.scope} )`);
      }
    }

    const lines: string[] = [header, '', entries.join('\n\n')];
    if (whatsappEscalation.trim()) {
      lines.push('', '', `Escalonamento - ${whatsappEscalation.trim()}`);
    }
    return lines.join('\n');
  }, [allDays, selectedWhatsappDays, technicians, pending, whatsappTitle, whatsappEscalation, slotManagers]);

  const teamTypesList = useMemo(() => {
    const set = new Set<string>(DEFAULT_TEAM_TYPES);
    (data?.team_types_list || []).forEach((tt) => {
      if (tt && tt.trim()) set.add(tt.trim());
    });
    return Array.from(set);
  }, [data?.team_types_list]);

  function handleExportCsv() {
    const params = new URLSearchParams();
    if (month) params.set('month', month);
    if (area) params.set('area', area);
    if (company) params.set('company', company);
    if (teamType) params.set('team_type', teamType);
    if (search.trim()) params.set('search', search.trim());
    window.open(`/api/schedules/export?${params.toString()}`, '_blank', 'noopener,noreferrer');
  }

  return (
    <div>
      <PageHeader
        title="Escala"
        subtitle="Escala de trabalho mensal por área e horários de turno"
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex rounded-xl p-1 bg-white/[0.04] border border-white/10">
              <button
                type="button"
                onClick={() => setViewMode('area')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  viewMode === 'area'
                    ? 'bg-[var(--color-primary)] text-white shadow'
                    : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                }`}
              >
                Escala por Área
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewMode('gestao');
                  setActiveStatus('Plantão');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  viewMode === 'gestao'
                    ? 'bg-[var(--color-primary)] text-white shadow'
                    : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                Gestão (FDS e Feriados)
              </button>
            </div>
            {viewMode === 'gestao' && (
              <>
                <Button variant="outline" onClick={openCopyWeekendModal} disabled={weekendGroups.length < 2}>
                  <Calendar className="w-4 h-4" /> Replicar Plantão (FDS)
                </Button>
                <Button variant="outline" onClick={openWhatsappModal}>
                  <Copy className="w-4 h-4" /> Copiar Plantão (WhatsApp)
                </Button>
              </>
            )}
            <Button variant="outline" onClick={handleExportCsv}>
              <Download className="w-4 h-4" /> Exportar Escala (.CSV)
            </Button>
            {pendingCount > 0 && (
              <Button onClick={saveAll} className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold">
                <Save className="w-4 h-4" /> Salvar {pendingCount} alteraç{pendingCount === 1 ? 'ão' : 'ões'}
              </Button>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="h-10 px-3.5 rounded-xl bg-white/[0.03] border border-white/10 text-sm font-medium focus:border-white/35 focus:outline-none"
        />
        <Select value={area} onChange={(e) => setArea(e.target.value)} className="!w-auto max-w-[220px]">
          <option value="">{viewMode === 'gestao' ? 'Todas as áreas' : 'Selecione uma área...'}</option>
          {(data?.areas_list || []).map((a) => <option key={a} value={a}>{a}</option>)}
        </Select>
        <Select value={company} onChange={(e) => setCompany(e.target.value)} className="!w-auto max-w-[180px]">
          <option value="">Todas as empresas</option>
          <option value="Claro">Claro</option>
          <option value="FFA">FFA</option>
          <option value="Procisa">Procisa</option>
          <option value="Servilog">Servilog</option>
        </Select>
        <Select value={teamType} onChange={(e) => setTeamType(e.target.value)} className="!w-auto max-w-[210px]">
          <option value="">Todos os tipos de equipe</option>
          {teamTypesList.map((tt) => (
            <option key={tt} value={tt}>{tt}</option>
          ))}
        </Select>
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-text-faint)] pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={viewMode === 'gestao' ? 'Buscar pessoa por nome, cargo, área, telefone...' : 'Buscar por nome, cargo, telefone...'}
            className="pl-10"
          />
        </div>
      </div>

      {viewMode === 'gestao' && (
        <Card className="p-3.5 mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[var(--color-text-faint)] uppercase tracking-wider">
              Feriados do Mês:
            </span>
            {Array.from(holidaySet).sort().map((dt) => {
              const dayInfo = allDays.find((d) => d.date === dt);
              const isCustom = customHolidays.includes(dt);
              return (
                <span
                  key={dt}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 border border-emerald-500/35 text-emerald-500"
                >
                  {dayInfo ? `${dayInfo.day_label} (${dayInfo.day_name})` : dt}
                  {isCustom && (
                    <button
                      type="button"
                      onClick={() => updateCustomHolidays(customHolidays.filter((h) => h !== dt))}
                      className="hover:opacity-70 font-bold cursor-pointer"
                      title="Remover feriado"
                    >
                      ×
                    </button>
                  )}
                </span>
              );
            })}
            <select
              value=""
              onChange={(e) => {
                if (e.target.value && !customHolidays.includes(e.target.value)) {
                  updateCustomHolidays([...customHolidays, e.target.value]);
                }
              }}
              className="h-8 px-2.5 rounded-lg bg-[var(--surface-raised)] border border-[var(--color-border)] text-xs text-[var(--ink)] focus:outline-none"
            >
              <option value="">+ Marcar dia como feriado...</option>
              {weekdayOptions.map((d) => (
                <option key={d.date} value={d.date}>
                  {d.day_label} ({d.day_name})
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-[var(--color-text-muted)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={gestaoOnlyWeekendHoliday}
              onChange={(e) => setGestaoOnlyWeekendHoliday(e.target.checked)}
              className="rounded"
            />
            Mostrar somente finais de semana e feriados
          </label>
        </Card>
      )}

      {statusMsg && (
        <div className="mb-4">
          <StatusNotice
            type={statusMsg.type}
            message={statusMsg.text}
            onDismiss={() => setStatusMsg(null)}
          />
        </div>
      )}

      {viewMode === 'area' && !area ? (
        <Card className="p-10 text-center text-sm text-[var(--color-text-muted)]">
          Selecione uma área no filtro acima para visualizar e gerenciar a escala.
        </Card>
      ) : (
        <>
          {canEdit ? (
            <Card className="p-4 mb-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-[var(--color-text-faint)] uppercase tracking-wider mr-1">
                  Status do Dia:
                </span>
                {STATUSES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setActiveStatus(s)}
                    className={`h-8 px-3.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      STATUS_STYLE[s] || 'bg-white/10'
                    } ${activeStatus === s ? 'ring-2 ring-[var(--color-primary)] shadow-sm' : 'opacity-75 hover:opacity-100'}`}
                  >
                    {s}
                  </button>
                ))}
              </div>

              {/* Horários de Turno (Work Hours) to include */}
              <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-white/5">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
                  <span className="text-xs font-semibold text-slate-300">Horário a Incluir:</span>
                </div>

                <Select
                  value={selectedHoursPreset}
                  onChange={(e) => setSelectedHoursPreset(e.target.value)}
                  disabled={activeStatus !== 'Trabalho' && activeStatus !== 'Plantão'}
                  className="!h-9 !w-auto text-xs disabled:opacity-40"
                >
                  {WORK_HOURS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>

                {selectedHoursPreset === 'custom' && (activeStatus === 'Trabalho' || activeStatus === 'Plantão') && (
                  <Input
                    type="text"
                    value={customHoursInput}
                    onChange={(e) => setCustomHoursInput(e.target.value)}
                    placeholder="Ex: 06:00 às 15:00 / 12x36"
                    className="!h-9 !w-48 text-xs font-mono"
                  />
                )}

                <label className="flex items-center gap-2 ml-auto text-xs text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={onCallActive}
                    onChange={(e) => setOnCallActive(e.target.checked)}
                    className="rounded border-white/20 text-orange-500 focus:ring-0"
                  />
                  <ShieldCheck className="w-3.5 h-3.5 text-orange-400" />
                  <span>Sobreaviso / Plantão Ativo</span>
                </label>
              </div>
            </Card>
          ) : (
            <div className="mb-4">
              <StatusNotice
                type="info"
                message="Modo visualização: você possui acesso somente para consulta desta escala."
              />
            </div>
          )}

          {loading ? (
            <p className="text-sm text-[var(--color-text-muted)] py-8 text-center">Carregando dados da escala...</p>
          ) : technicians.length === 0 ? (
            <Card className="p-10 text-center text-sm text-[var(--color-text-muted)]">
              Nenhum colaborador encontrado para esta área.
            </Card>
          ) : (
            <Card className="!p-0 overflow-x-auto">
              <table className="text-sm border-collapse w-full">
                <thead>
                  <tr>
                    <th className="sticky left-0 z-20 bg-[var(--surface-raised)] px-4 py-3 text-left text-[10px] uppercase tracking-wider text-[var(--color-text-faint)] min-w-[210px] border-b border-white/10">
                      Colaborador
                    </th>
                    {displayedDays.map((d) => {
                      const isHoliday = holidaySet.has(d.date);
                      return (
                        <th
                          key={d.date}
                          className={`px-1.5 py-3 text-center text-[10px] font-bold min-w-[46px] border-b border-white/10 ${
                            isHoliday
                              ? 'text-emerald-400 bg-emerald-500/10'
                              : d.is_weekend
                              ? 'text-rose-400 bg-rose-500/5'
                              : 'text-slate-300'
                          }`}
                        >
                          <div className="text-xs">{d.day_num}</div>
                          <div className="font-normal text-[9px] opacity-70 uppercase">
                            {isHoliday ? 'FER' : d.day_name}
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {technicians.map((t) => (
                    <tr key={t.id} className="border-t border-white/5 hover:bg-white/[0.01]">
                      <td className="sticky left-0 z-10 bg-[var(--surface)] px-4 py-2 whitespace-nowrap border-r border-white/5">
                        <div className="font-bold text-xs text-white truncate max-w-[190px]">{t.name}</div>
                        <div className="text-[10px] text-slate-400 truncate max-w-[220px]">
                          {t.role} · <strong className="text-slate-300">{t.company}</strong>
                          {t.team_type ? ` · ${t.team_type}` : ''}
                          {viewMode === 'gestao' && t.area ? ` · ${t.area}` : ''}
                        </div>
                      </td>
                      {displayedDays.map((d) => {
                        const cell = cellValue(t, d.date);
                        const isDirty = Boolean(pending[`${t.id}:${d.date}`]);
                        const isOnCall = cell.on_call === '1';

                        return (
                          <td key={d.date} className="p-0.5 relative">
                            <button
                              type="button"
                              disabled={!canEdit}
                              onClick={() => paintCell(t, d.date)}
                              onContextMenu={(e) => {
                                if (!canEdit) return;
                                e.preventDefault();
                                openCellDetail(t, d.date, d.day_label);
                              }}
                              title={`${t.name} (${d.day_label})\nStatus: ${cell.status}\nHorário: ${cell.work_hours}${
                                isOnCall ? '\n[Sobreaviso / Plantão]' : ''
                              }${canEdit ? '\n(Clique com botão direito para detalhes)' : ''}`}
                              className={`w-full h-9 rounded-lg text-[9px] font-bold flex flex-col items-center justify-center transition-all select-none ${
                                canEdit ? 'cursor-pointer' : 'cursor-default'
                              } ${
                                STATUS_STYLE[cell.status] || STATUS_STYLE.Trabalho
                              } ${isDirty ? 'ring-2 ring-[var(--color-primary)] scale-95' : ''}`}
                            >
                              <span>{STATUS_SHORT[cell.status] || cell.status.slice(0, 4).toUpperCase()}</span>
                              {isOnCall && (
                                <span className="w-1.5 h-1.5 rounded-full bg-orange-400 absolute top-1 right-1" />
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </>
      )}

      {pendingCount > 0 && canEdit && (
        <div className="fixed bottom-5 right-5 z-40 flex items-center gap-3 px-4 py-3 rounded-2xl bg-[var(--surface-raised)] border border-white/15 shadow-2xl">
          <span className="text-xs font-semibold text-white">
            {pendingCount} alteraç{pendingCount === 1 ? 'ão' : 'ões'} pendente{pendingCount === 1 ? '' : 's'}
          </span>
          <Button variant="ghost" onClick={() => setPending({})} className="h-8 px-3 text-xs">
            Descartar
          </Button>
          <Button onClick={saveAll} className="h-8 px-4 text-xs bg-emerald-600 hover:bg-emerald-500 text-white">
            <Save className="w-3.5 h-3.5" /> Salvar {pendingCount} alteraç{pendingCount === 1 ? 'ão' : 'ões'}
          </Button>
        </div>
      )}

      {/* Modal: Edit single day detail */}
      {editingCell && (
        <Modal
          open={Boolean(editingCell)}
          onClose={() => setEditingCell(null)}
          title={`Ajustar Escala — ${editingCell.tech.name}`}
          footer={
            <>
              <Button variant="ghost" onClick={() => setEditingCell(null)}>
                Cancelar
              </Button>
              <Button onClick={saveCellDetail}>Aplicar Alteração</Button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="p-3 bg-white/5 rounded-xl text-xs space-y-1">
              <div>
                <strong>Colaborador:</strong> {editingCell.tech.name} ({editingCell.tech.role})
              </div>
              <div>
                <strong>Empresa:</strong> {editingCell.tech.company} | <strong>Área:</strong> {editingCell.tech.area}
              </div>
              <div>
                <strong>Data:</strong> {editingCell.dayLabel} ({editingCell.date})
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Status:</label>
              <Select value={modalStatus} onChange={(e) => setModalStatus(e.target.value)}>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Horário de Trabalho:</label>
              <Input
                value={modalHours}
                onChange={(e) => setModalHours(e.target.value)}
                placeholder="Ex: 08 às 17:48hs / 07:00 às 16:48"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-2">
              <input
                type="checkbox"
                checked={modalOnCall}
                onChange={(e) => setModalOnCall(e.target.checked)}
                className="rounded bg-slate-900 border-white/20 text-orange-500"
              />
              <ShieldCheck className="w-4 h-4 text-orange-400" />
              <span>Marcar Sobreaviso / Plantão para este dia</span>
            </label>
          </div>
        </Modal>
      )}

      {/* Modal: Replicar Plantão entre Finais de Semana */}
      <Modal
        open={showCopyWeekendModal}
        onClose={() => setShowCopyWeekendModal(false)}
        title="Replicar Plantão entre Finais de Semana"
        footer={
          <>
            <Button variant="ghost" onClick={() => setShowCopyWeekendModal(false)}>
              Cancelar
            </Button>
            <Button onClick={applyCopyWeekend} disabled={copyTargetWeekends.length === 0}>
              Aplicar nos Finais de Semana
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <div>
            <label className="block font-semibold mb-1.5">Fim de semana de origem (copiar de):</label>
            <Select
              value={String(copySourceWeekend)}
              onChange={(e) => setCopySourceWeekend(Number(e.target.value))}
            >
              {weekendGroups.map((g) => (
                <option key={g.idx} value={g.idx}>
                  {g.label}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label className="block font-semibold mb-1.5">Finais de semana de destino (copiar para):</label>
            <div className="space-y-1.5">
              {weekendGroups.map((g) => {
                if (g.idx === copySourceWeekend) return null;
                const checked = copyTargetWeekends.includes(g.idx);
                return (
                  <label
                    key={g.idx}
                    className="flex items-center gap-2 p-2 rounded-lg border border-[var(--color-border)] bg-[var(--surface-raised)] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        setCopyTargetWeekends((prev) =>
                          e.target.checked ? [...prev, g.idx] : prev.filter((x) => x !== g.idx)
                        );
                      }}
                    />
                    <span className="font-medium">{g.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={copyOnlyOnCall}
              onChange={(e) => setCopyOnlyOnCall(e.target.checked)}
            />
            <span>Copiar somente quem está marcado em Plantão / Sobreaviso</span>
          </label>
        </div>
      </Modal>

      {/* Modal: Copiar Plantão (WhatsApp) para Finais de Semana / Feriados Específicos */}
      <Modal
        open={showWhatsappModal}
        onClose={() => setShowWhatsappModal(false)}
        title="Copiar Plantão — Finais de Semana e Feriados"
        footer={
          <>
            <Button variant="ghost" onClick={() => setShowWhatsappModal(false)}>
              Fechar
            </Button>
            <Button
              onClick={() => {
                navigator.clipboard?.writeText(whatsappPlantaoText);
                setWhatsappCopied(true);
                setTimeout(() => setWhatsappCopied(false), 2500);
              }}
              disabled={selectedWhatsappDays.length === 0}
              className="bg-emerald-600 hover:bg-emerald-500 text-white"
            >
              {whatsappCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {whatsappCopied ? 'Copiado!' : 'Copiar Texto'}
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <div>
            <div className="font-semibold mb-1.5">Selecione os finais de semana ou feriados específicos:</div>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {weekendGroups.map((g) => {
                const gDates = g.days.map((d) => d.date);
                const allSelected = gDates.every((dt) => selectedWhatsappDays.includes(dt));
                return (
                  <button
                    key={g.idx}
                    type="button"
                    onClick={() => {
                      setSelectedWhatsappDays((prev) =>
                        allSelected
                          ? prev.filter((dt) => !gDates.includes(dt))
                          : Array.from(new Set([...prev, ...gDates]))
                      );
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                      allSelected
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-[var(--surface-raised)] border-[var(--color-border)] text-[var(--ink)]'
                    }`}
                  >
                    {g.label}
                  </button>
                );
              })}
              {Array.from(holidaySet).sort().map((dt) => {
                const d = allDays.find((x) => x.date === dt);
                const checked = selectedWhatsappDays.includes(dt);
                return (
                  <button
                    key={dt}
                    type="button"
                    onClick={() =>
                      setSelectedWhatsappDays((prev) =>
                        checked ? prev.filter((x) => x !== dt) : [...prev, dt]
                      )
                    }
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                      checked
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-[var(--surface-raised)] border-[var(--color-border)] text-[var(--ink)]'
                    }`}
                  >
                    Feriado {d ? d.day_label : dt}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold mb-1">Título do Plantão:</label>
              <Input
                value={whatsappTitle}
                onChange={(e) => setWhatsappTitle(e.target.value)}
                placeholder="Ex: Plantões Interior"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Escalonamento (opcional):</label>
              <Input
                value={whatsappEscalation}
                onChange={(e) => {
                  setWhatsappEscalation(e.target.value);
                  try {
                    localStorage.setItem('escala_whatsapp_escalation', e.target.value);
                  } catch {
                    // ignore
                  }
                }}
                placeholder="Ex: Alexandre Candido - 21994403616"
              />
            </div>
          </div>

          <div>
            <div className="font-semibold mb-1.5">Escolher gestor de plantão por área:</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {PLANTAO_INTERIOR_SLOTS.map((slot) => (
                <div key={slot.key} className="space-y-1">
                  <label className="block text-[11px] font-semibold">
                    {slot.label} <span className="font-normal opacity-75">({slot.scope})</span>
                  </label>
                  <Select
                    value={slotManagers[slot.key] || ''}
                    onChange={(e) => setSlotManagers((prev) => ({ ...prev, [slot.key]: e.target.value }))}
                  >
                    <option value="">Automático (marcado na escala) / A definir</option>
                    {technicians.map((t) => (
                      <option key={t.id} value={String(t.id)}>
                        {t.name}{t.phone ? ` (${t.phone})` : ''}
                      </option>
                    ))}
                  </Select>
                </div>
              ))}
            </div>
          </div>

          <pre className="p-3 rounded-xl bg-[var(--surface-raised)] border border-[var(--color-border)] text-[11px] font-mono whitespace-pre-wrap max-h-64 overflow-y-auto text-[var(--ink)]">
            {whatsappPlantaoText}
          </pre>
        </div>
      </Modal>
    </div>
  );
}
