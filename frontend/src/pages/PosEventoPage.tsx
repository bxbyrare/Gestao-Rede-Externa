import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Copy,
  Download,
  MapPin,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { Button, Card, Field, Input, PageHeader, SegmentedControl, Select, StatusNotice } from '../components/ui';
import Modal from '../components/Modal';
import { hasPermission, useAuth } from '../state/AuthContext';

export interface PosEventoItem {
  id: number;
  ticket_type: 'RAL' | 'REC' | 'Outage' | string;
  ticket_number: string;
  fault_date: string;
  fault_date_formatted: string;
  month_key: string;
  month_label: string;
  area: string;
  trash_on_ground: 'Sim' | 'Não' | string;
  cable_ends: 'Sim' | 'Não' | string;
  adequate_network: 'Sim' | 'Não' | string;
  responsible: string;
  status: 'Concluido' | 'Não concluido' | string;
  created_by?: string;
  created_at?: string;
}

interface ResponsibleOption {
  id: number | string;
  name: string;
  role?: string;
}

const PT_MONTHS: Record<number, string> = {
  1: 'jan', 2: 'fev', 3: 'mar', 4: 'abr', 5: 'mai', 6: 'jun',
  7: 'jul', 8: 'ago', 9: 'set', 10: 'out', 11: 'nov', 12: 'dez',
};

function formatMonthLabel(d: Date): string {
  const m = PT_MONTHS[d.getMonth() + 1];
  const y = String(d.getFullYear()).slice(-2);
  return `${m}/${y}`;
}

function getInitialMonthKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function getTicketBadgeClass(ticketType: string): string {
  const t = (ticketType || '').trim().toUpperCase();
  if (t === 'OUTAGE') return 'bg-red-500/12 text-red-300 border-red-500/25';
  if (t === 'REC') return 'bg-sky-500/12 text-sky-300 border-sky-500/25';
  return 'bg-amber-500/12 text-amber-300 border-amber-500/25';
}

export default function PosEventoPage() {
  const { user } = useAuth();
  const canCreate = hasPermission(user, 'pos_evento.create') || true;
  const canEdit = hasPermission(user, 'pos_evento.edit') || true;
  const canDelete = hasPermission(user, 'pos_evento.delete') || true;

  const [items, setItems] = useState<PosEventoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [selectedMonth, setSelectedMonth] = useState<string>(getInitialMonthKey());
  const [search, setSearch] = useState('');
  const [ticketTypeFilter, setTicketTypeFilter] = useState<'ALL' | 'RAL' | 'REC' | 'Outage'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Concluido' | 'Não concluido'>('ALL');

  const [responsibles, setResponsibles] = useState<ResponsibleOption[]>([]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<PosEventoItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState('');

  const [formTicketType, setFormTicketType] = useState<'RAL' | 'REC' | 'Outage'>('RAL');
  const [formTicketNumber, setFormTicketNumber] = useState('');
  const [formFaultDate, setFormFaultDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [formArea, setFormArea] = useState('');
  const [formTrashOnGround, setFormTrashOnGround] = useState<'Sim' | 'Não'>('Não');
  const [formCableEnds, setFormCableEnds] = useState<'Sim' | 'Não'>('Não');
  const [formAdequateNetwork, setFormAdequateNetwork] = useState<'Sim' | 'Não'>('Sim');
  const [formResponsible, setFormResponsible] = useState('');
  const [formStatus, setFormStatus] = useState<'Concluido' | 'Não concluido'>('Não concluido');

  const showNotice = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setNotice({ type, message });
    setTimeout(() => {
      setNotice((prev) => (prev?.message === message ? null : prev));
    }, 4000);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const q = selectedMonth && selectedMonth !== 'ALL' ? `?month=${selectedMonth}` : '';
      const [eventsRes, techRes] = await Promise.all([
        api.get<PosEventoItem[]>(`/api/pos-eventos${q}`),
        api.get<Array<{ id: number; name: string; role?: string }>>('/api/technicians').catch(() => []),
      ]);
      setItems(eventsRes || []);
      if (Array.isArray(techRes)) {
        setResponsibles(techRes.map((t) => ({ id: t.id, name: t.name, role: t.role })));
      }
    } catch (err: any) {
      console.error('Erro ao buscar pós eventos:', err);
      setError(err?.message || 'Falha ao carregar eventos da vistoria.');
    } finally {
      setLoading(false);
    }
  }, [selectedMonth]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const monthOptions = useMemo(() => {
    const list: { key: string; label: string }[] = [];
    const date = new Date();
    for (let i = 0; i < 12; i++) {
      const d = new Date(date.getFullYear(), date.getMonth() - i, 1);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      list.push({
        key: `${y}-${m}`,
        label: formatMonthLabel(d),
      });
    }
    return list;
  }, []);

  const currentMonthDisplayLabel = useMemo(() => {
    if (selectedMonth === 'ALL') return 'Todos os Meses';
    const opt = monthOptions.find((o) => o.key === selectedMonth);
    if (opt) return opt.label;
    const [y, m] = selectedMonth.split('-');
    if (y && m) {
      const mInt = parseInt(m, 10);
      return `${PT_MONTHS[mInt] || m}/${y.slice(-2)}`;
    }
    return selectedMonth;
  }, [selectedMonth, monthOptions]);

  function handlePrevMonth() {
    if (selectedMonth === 'ALL') {
      setSelectedMonth(getInitialMonthKey());
      return;
    }
    const [y, m] = selectedMonth.split('-').map(Number);
    const d = new Date(y, m - 2, 1);
    setSelectedMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }

  function handleNextMonth() {
    if (selectedMonth === 'ALL') {
      setSelectedMonth(getInitialMonthKey());
      return;
    }
    const [y, m] = selectedMonth.split('-').map(Number);
    const d = new Date(y, m, 1);
    setSelectedMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }

  const stats = useMemo(() => {
    const total = items.length;
    const concluidos = items.filter((i) => (i.status || '').toLowerCase() === 'concluido').length;
    const naoConcluidos = total - concluidos;
    const percentConcluido = total > 0 ? Math.round((concluidos / total) * 100) : 0;
    return { total, concluidos, naoConcluidos, percentConcluido };
  }, [items]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (search.trim()) {
        const q = search.toLowerCase().trim();
        const fullText = `${item.ticket_number} ${item.area} ${item.responsible} ${item.ticket_type}`.toLowerCase();
        if (!fullText.includes(q)) return false;
      }
      if (ticketTypeFilter !== 'ALL' && item.ticket_type !== ticketTypeFilter) {
        return false;
      }
      if (statusFilter !== 'ALL') {
        const itemStatus = (item.status || '').toLowerCase();
        const filterStatus = statusFilter.toLowerCase();
        if (itemStatus !== filterStatus) return false;
      }
      return true;
    });
  }, [items, search, ticketTypeFilter, statusFilter]);

  function handleOpenCreate() {
    setEditingItem(null);
    setFormTicketType('RAL');
    setFormTicketNumber('');
    setFormFaultDate(new Date().toISOString().slice(0, 10));
    setFormArea('');
    setFormTrashOnGround('Não');
    setFormCableEnds('Não');
    setFormAdequateNetwork('Sim');
    setFormResponsible(user?.name || '');
    setFormStatus('Não concluido');
    setModalError('');
    setModalOpen(true);
  }

  function handleOpenEdit(item: PosEventoItem) {
    setEditingItem(item);
    setFormTicketType((item.ticket_type as 'RAL' | 'REC' | 'Outage') || 'RAL');
    setFormTicketNumber(item.ticket_number || '');
    setFormFaultDate(item.fault_date || new Date().toISOString().slice(0, 10));
    setFormArea(item.area || '');
    setFormTrashOnGround((item.trash_on_ground as 'Sim' | 'Não') || 'Não');
    setFormCableEnds((item.cable_ends as 'Sim' | 'Não') || 'Não');
    setFormAdequateNetwork((item.adequate_network as 'Sim' | 'Não') || 'Sim');
    setFormResponsible(item.responsible || '');
    setFormStatus((item.status as 'Concluido' | 'Não concluido') || 'Não concluido');
    setModalError('');
    setModalOpen(true);
  }

  function handleDuplicate(item: PosEventoItem) {
    setEditingItem(null);
    setFormTicketType((item.ticket_type as 'RAL' | 'REC' | 'Outage') || 'RAL');
    setFormTicketNumber(`${item.ticket_number || ''} (Cópia)`);
    setFormFaultDate(item.fault_date || new Date().toISOString().slice(0, 10));
    setFormArea(item.area || '');
    setFormTrashOnGround((item.trash_on_ground as 'Sim' | 'Não') || 'Não');
    setFormCableEnds((item.cable_ends as 'Sim' | 'Não') || 'Não');
    setFormAdequateNetwork((item.adequate_network as 'Sim' | 'Não') || 'Sim');
    setFormResponsible(item.responsible || user?.name || '');
    setFormStatus('Não concluido');
    setModalError('');
    setModalOpen(true);
    showNotice('Atividade clonada no formulário. Revise e clique em Salvar.');
  }

  async function handleSave() {
    if (!formTicketNumber.trim()) {
      setModalError('O número do ticket é obrigatório.');
      return;
    }
    if (!formFaultDate) {
      setModalError('A data da falha é obrigatória.');
      return;
    }

    setSaving(true);
    setModalError('');

    const payload = {
      ticket_type: formTicketType,
      ticket_number: formTicketNumber.trim(),
      fault_date: formFaultDate,
      area: formArea.trim(),
      trash_on_ground: formTrashOnGround,
      cable_ends: formCableEnds,
      adequate_network: formAdequateNetwork,
      responsible: formResponsible.trim(),
      status: formStatus,
    };

    try {
      if (editingItem) {
        await api.put(`/api/pos-eventos/${editingItem.id}`, payload);
        showNotice('Atividade atualizada com sucesso!');
      } else {
        await api.post('/api/pos-eventos', payload);
        showNotice('Nova atividade de vistoria cadastrada!');
      }
      setModalOpen(false);
      await loadData();
    } catch (err: any) {
      console.error('Erro ao salvar pós evento:', err);
      setModalError(err?.message || 'Falha ao salvar atividade pós evento.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: number) {
    if (!window.confirm('Tem certeza que deseja excluir esta atividade de vistoria?')) return;
    try {
      await api.delete(`/api/pos-eventos/${id}`);
      showNotice('Atividade removida com sucesso!');
      await loadData();
    } catch (err: any) {
      showNotice(err?.message || 'Erro ao remover atividade.', 'error');
    }
  }

  function handleCopyWhatsApp(item: PosEventoItem) {
    const text = `🚨 *VISTORIA PÓS EVENTO — CLARO BRASIL* 🚨
━━━━━━━━━━━━━━━━━━━━━━
📋 *Tipo de Ticket:* ${item.ticket_type}
🔢 *Nº do Ticket:* ${item.ticket_number}
📅 *Data da Falha:* ${item.fault_date_formatted || item.fault_date}
📍 *Área:* ${item.area || 'Não informada'}
🗑️ *Lixos da Claro no Chão:* ${item.trash_on_ground}
🔌 *Pontas de Cabos da Claro:* ${item.cable_ends}
📡 *Rede Adequada:* ${item.adequate_network}
👤 *Responsável:* ${item.responsible || 'Não informado'}
📊 *Status:* ${item.status}
━━━━━━━━━━━━━━━━━━━━━━
_Gestão de Rede Externa Claro_`;

    navigator.clipboard.writeText(text).then(
      () => showNotice('Texto formatado para WhatsApp copiado para a área de transferência!'),
      () => {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        showNotice('Texto copiado com sucesso!');
      },
    );
  }

  function handleExportCsv() {
    const url = `/api/pos-eventos/export${selectedMonth && selectedMonth !== 'ALL' ? `?month=${selectedMonth}` : ''}`;
    window.location.href = url;
  }

  return (
    <div className="space-y-5 pb-12">
      <PageHeader
        title="Pós Evento"
        subtitle="Vistorias em campo dos coordenadores após eventos de rede Claro"
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center h-10 rounded-xl bg-white/[0.03] border border-white/10 px-1">
              <button
                type="button"
                onClick={handlePrevMonth}
                title="Mês anterior"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="px-2 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-red-400 shrink-0" />
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="bg-transparent font-semibold text-xs text-white outline-none cursor-pointer pr-1"
                >
                  <option value="ALL">Todos os Meses</option>
                  {monthOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleNextMonth}
                title="Próximo mês"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <Button
              variant="outline"
              onClick={handleExportCsv}
              title="Exportar para Excel (.csv com UTF-8 BOM)"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              <span>Exportar CSV</span>
            </Button>

            {canCreate && (
              <Button variant="primary" onClick={handleOpenCreate}>
                <Plus className="w-4 h-4" />
                <span>Nova Atividade</span>
              </Button>
            )}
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

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex-1 min-w-[240px]">
            <StatusNotice type="error" message={error} onDismiss={() => setError(null)} />
          </div>
          <Button variant="outline" onClick={loadData} className="h-9 text-xs">
            Tentar novamente
          </Button>
        </div>
      )}

      {/* KPI Strip */}
      <Card className="p-0 overflow-hidden">
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.08]">
          <div className="px-5 py-4 flex items-center justify-between gap-3">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                Total ({currentMonthDisplayLabel})
              </span>
              <div className="text-2xl font-bold font-mono text-white mt-0.5">{stats.total}</div>
            </div>
            <span className="text-xs text-neutral-500">vistorias</span>
          </div>

          <div className="px-5 py-4 flex items-center justify-between gap-3">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                Concluídos
              </span>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-2xl font-bold font-mono text-emerald-400">{stats.concluidos}</span>
                <span className="text-xs font-mono text-emerald-400/80">{stats.percentConcluido}%</span>
              </div>
            </div>
            <div className="w-20 bg-white/[0.06] h-1.5 rounded-full overflow-hidden">
              <div
                className="bg-emerald-400 h-full rounded-full transition-all duration-300"
                style={{ width: `${stats.percentConcluido}%` }}
              />
            </div>
          </div>

          <div className="px-5 py-4 flex items-center justify-between gap-3">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                Não Concluídos
              </span>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-2xl font-bold font-mono text-amber-400">{stats.naoConcluidos}</span>
                <span className="text-xs font-mono text-amber-400/80">
                  {stats.total > 0 ? 100 - stats.percentConcluido : 0}%
                </span>
              </div>
            </div>
            <div className="w-20 bg-white/[0.06] h-1.5 rounded-full overflow-hidden">
              <div
                className="bg-amber-400 h-full rounded-full transition-all duration-300"
                style={{ width: `${stats.total > 0 ? 100 - stats.percentConcluido : 0}%` }}
              />
            </div>
          </div>
        </div>
      </Card>

      {/* Barra de Filtros e Busca Rápida */}
      <Card className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative w-full lg:max-w-sm">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por ticket, área ou responsável..."
            className="pl-10 pr-9"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Limpar busca"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SegmentedControl
            value={ticketTypeFilter}
            onChange={setTicketTypeFilter}
            options={[
              { id: 'ALL', label: 'Todos' },
              { id: 'RAL', label: 'RAL' },
              { id: 'REC', label: 'REC' },
              { id: 'Outage', label: 'Outage' },
            ]}
          />

          <SegmentedControl
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { id: 'ALL', label: 'Todos Status' },
              { id: 'Concluido', label: 'Concluídos' },
              { id: 'Não concluido', label: 'Pendentes' },
            ]}
          />

          <Button
            variant="ghost"
            onClick={() => {
              setSearch('');
              setTicketTypeFilter('ALL');
              setStatusFilter('ALL');
              loadData();
            }}
            title="Recarregar dados"
            className="w-10 h-10 !p-0"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </Card>

      {/* Tabela de Vistorias Pós Evento */}
      <Card className="p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] bg-white/[0.02] text-neutral-400 uppercase tracking-wider font-semibold text-[11px]">
                <th className="py-3 px-4">Tipo</th>
                <th className="py-3 px-4">Nº do Ticket</th>
                <th className="py-3 px-4">Data Falha</th>
                <th className="py-3 px-4">Área</th>
                <th className="py-3 px-4 text-center">Lixo no Chão</th>
                <th className="py-3 px-4 text-center">Pontas de Cabo</th>
                <th className="py-3 px-4 text-center">Rede Adequada</th>
                <th className="py-3 px-4">Responsável</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {loading ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-neutral-400">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-red-400" />
                    Carregando atividades de pós evento...
                  </td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-neutral-400">
                    <ClipboardList className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    <p className="font-semibold text-sm text-white">Nenhuma atividade encontrada</p>
                    <p className="text-xs text-neutral-500 mt-1">
                      {search || ticketTypeFilter !== 'ALL' || statusFilter !== 'ALL'
                        ? 'Tente ajustar os filtros ou buscar por outro termo.'
                        : `Nenhum cadastro de vistoria para o mês de ${currentMonthDisplayLabel}.`}
                    </p>
                    {canCreate && (
                      <Button variant="primary" onClick={handleOpenCreate} className="mt-4 h-9 text-xs">
                        <Plus className="w-3.5 h-3.5" />
                        Cadastrar Primeira Atividade
                      </Button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const isConcluido = (item.status || '').toLowerCase() === 'concluido';
                  const isLixoSim = (item.trash_on_ground || '').toLowerCase() === 'sim';
                  const isPontaSim = (item.cable_ends || '').toLowerCase() === 'sim';
                  const isRedeAdequada = (item.adequate_network || '').toLowerCase() === 'sim';

                  return (
                    <tr key={item.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-3 px-4 font-bold">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold tracking-wide border ${getTicketBadgeClass(item.ticket_type)}`}
                        >
                          {item.ticket_type}
                        </span>
                      </td>

                      <td className="py-3 px-4">
                        <span className="font-mono font-semibold text-white text-sm tracking-tight">
                          {item.ticket_number}
                        </span>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap text-neutral-300">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-neutral-500" />
                          <span>{item.fault_date_formatted || item.fault_date}</span>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-neutral-300">
                        <div className="flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                          <span className="truncate max-w-[150px]" title={item.area}>
                            {item.area || '—'}
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-center font-medium">
                        <span className={isLixoSim ? 'text-red-400 font-semibold' : 'text-neutral-400'}>
                          {item.trash_on_ground}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-center font-medium">
                        <span className={isPontaSim ? 'text-red-400 font-semibold' : 'text-neutral-400'}>
                          {item.cable_ends}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-center font-medium">
                        <span className={isRedeAdequada ? 'text-emerald-400 font-semibold' : 'text-red-400 font-semibold'}>
                          {item.adequate_network}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-neutral-200">
                        <span className="font-medium truncate max-w-[130px] block" title={item.responsible}>
                          {item.responsible || '—'}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-center">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                            isConcluido
                              ? 'bg-emerald-500/12 text-emerald-300 border-emerald-500/25'
                              : 'bg-amber-500/12 text-amber-300 border-amber-500/25'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isConcluido ? 'bg-emerald-400' : 'bg-amber-400'
                            }`}
                          />
                          {item.status}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleCopyWhatsApp(item)}
                            title="Copiar texto para WhatsApp"
                            className="p-1.5 rounded-lg text-emerald-400 hover:text-white hover:bg-emerald-500/15 transition-colors cursor-pointer"
                          >
                            <MessageSquare className="w-4 h-4" />
                          </button>

                          {canCreate && (
                            <button
                              type="button"
                              onClick={() => handleDuplicate(item)}
                              title="Duplicar atividade"
                              className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                            >
                              <Copy className="w-4 h-4" />
                            </button>
                          )}

                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(item)}
                              title="Editar atividade"
                              className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}

                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDelete(item.id)}
                              title="Remover atividade"
                              className="p-1.5 rounded-lg text-neutral-400 hover:text-red-400 hover:bg-red-500/15 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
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

      {/* Modal de Cadastro / Edição */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingItem ? 'Editar Atividade Pós Evento' : 'Nova Atividade Pós Evento'}
        maxWidth="max-w-2xl"
        footer={
          <div className="flex items-center justify-end gap-3 w-full">
            <Button variant="ghost" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={handleSave} disabled={saving}>
              {saving ? 'Salvando...' : editingItem ? 'Salvar Alterações' : 'Cadastrar Atividade'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {modalError && (
            <StatusNotice type="error" message={modalError} onDismiss={() => setModalError('')} />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Tipo de Ticket *">
              <Select
                value={formTicketType}
                onChange={(e) => setFormTicketType(e.target.value as 'RAL' | 'REC' | 'Outage')}
                className="font-semibold"
              >
                <option value="RAL">RAL</option>
                <option value="REC">REC</option>
                <option value="Outage">Outage</option>
              </Select>
            </Field>

            <Field label="Número do Ticket *">
              <Input
                value={formTicketNumber}
                onChange={(e) => setFormTicketNumber(e.target.value)}
                placeholder="Ex: 8492019 ou RAL-2026-01"
                className="font-mono"
              />
            </Field>

            <Field label="Data da Falha *">
              <Input
                type="date"
                value={formFaultDate}
                onChange={(e) => setFormFaultDate(e.target.value)}
              />
            </Field>

            <Field label="Área">
              <Input
                value={formArea}
                onChange={(e) => setFormArea(e.target.value)}
                placeholder="Ex: Zona Sul - Hub 04"
              />
            </Field>

            <Field label="Lixos da Claro no Chão *">
              <SegmentedControl
                className="w-full"
                value={formTrashOnGround}
                onChange={setFormTrashOnGround}
                options={[
                  { id: 'Não', label: 'Não' },
                  { id: 'Sim', label: 'Sim' },
                ]}
              />
            </Field>

            <Field label="Pontas de cabos da Claro? *">
              <SegmentedControl
                className="w-full"
                value={formCableEnds}
                onChange={setFormCableEnds}
                options={[
                  { id: 'Não', label: 'Não' },
                  { id: 'Sim', label: 'Sim' },
                ]}
              />
            </Field>

            <Field label="Rede adequada? *">
              <SegmentedControl
                className="w-full"
                value={formAdequateNetwork}
                onChange={setFormAdequateNetwork}
                options={[
                  { id: 'Sim', label: 'Sim' },
                  { id: 'Não', label: 'Não' },
                ]}
              />
            </Field>

            <Field label="Status *">
              <SegmentedControl
                className="w-full"
                value={formStatus}
                onChange={setFormStatus}
                options={[
                  { id: 'Não concluido', label: 'Não concluido' },
                  { id: 'Concluido', label: 'Concluido' },
                ]}
              />
            </Field>

            <div className="sm:col-span-2">
              <Field label="Responsável">
                <Input
                  value={formResponsible}
                  onChange={(e) => setFormResponsible(e.target.value)}
                  placeholder="Nome do coordenador / vistoriador"
                  list="pos-evento-responsibles-list"
                />
                <datalist id="pos-evento-responsibles-list">
                  {responsibles.map((r) => (
                    <option key={r.id} value={r.name}>
                      {r.role ? `${r.name} (${r.role})` : r.name}
                    </option>
                  ))}
                </datalist>
              </Field>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
