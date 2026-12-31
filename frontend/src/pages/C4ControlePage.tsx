import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Database,
  Download,
  FileText,
  Hash,
  Loader2,
  MapPin,
  Package,
  Pencil,
  Plus,
  Scale,
  Search,
  Ticket,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import Modal from '../components/Modal';
import { Button, Card, Field, Input, PageHeader, Select, Textarea } from '../components/ui';

interface C4Photo {
  id: number;
  filename: string;
  content_type: string;
  uploaded_by: string;
  created_at: string;
  url: string;
}

interface C4Case {
  id: number;
  ticket: string;
  c4_id: string;
  cause: string;
  address: string;
  material: string;
  teams_count: string;
  opening_date: string;
  closing_date: string;
  affected_base: string;
  notes: string;
  status: string;
  created_by: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
  photos: C4Photo[];
}

const CAUSE_SUGGESTIONS = [
  'Vandalismo',
  'Furto de Cabo',
  'Abalroamento / Poste',
  'Obra de Terceiros',
  'Incêndio / Queimada',
  'Dano por Terceiros',
];

const CASE_STATUSES = [
  'Encaminhado',
  'Em Análise',
  'Acionamento Aberto',
  'Concluído',
];

function getStatusBadgeStyle(status: string): string {
  switch (status) {
    case 'Acionamento Aberto':
      return 'bg-indigo-500/15 text-indigo-400 border-indigo-500/35';
    case 'Em Análise':
      return 'bg-amber-500/15 text-amber-400 border-amber-500/35';
    case 'Concluído':
      return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35';
    default:
      return 'bg-sky-500/15 text-sky-400 border-sky-500/35';
  }
}

export default function C4ControlePage() {
  const [cases, setCases] = useState<C4Case[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('Todos');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Modal create / edit
  const [showModal, setShowModal] = useState(false);
  const [editingCase, setEditingCase] = useState<C4Case | null>(null);
  const [ticket, setTicket] = useState('');
  const [c4Id, setC4Id] = useState('');
  const [cause, setCause] = useState('');
  const [address, setAddress] = useState('');
  const [material, setMaterial] = useState('');
  const [teamsCount, setTeamsCount] = useState('');
  const [openingDate, setOpeningDate] = useState('');
  const [closingDate, setClosingDate] = useState('');
  const [affectedBase, setAffectedBase] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState('Encaminhado');
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [existingPhotos, setExistingPhotos] = useState<C4Photo[]>([]);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Lightbox com navegação entre fotos
  const [lightboxState, setLightboxState] = useState<{ photos: C4Photo[]; index: number } | null>(null);

  useEffect(() => {
    if (!lightboxState) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setLightboxState(null);
      } else if (e.key === 'ArrowLeft') {
        setLightboxState((prev) =>
          prev && prev.photos.length > 1
            ? { ...prev, index: (prev.index - 1 + prev.photos.length) % prev.photos.length }
            : prev,
        );
      } else if (e.key === 'ArrowRight') {
        setLightboxState((prev) =>
          prev && prev.photos.length > 1
            ? { ...prev, index: (prev.index + 1) % prev.photos.length }
            : prev,
        );
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxState]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchCases = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ cases: C4Case[] }>('/api/c4-controle');
      setCases(Array.isArray(res?.cases) ? res.cases : []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao carregar casos do C4 - Controle.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCases();
  }, [fetchCases]);

  const pendingPreviews = useMemo(
    () => pendingFiles.map((f) => ({ file: f, url: URL.createObjectURL(f) })),
    [pendingFiles],
  );

  useEffect(() => {
    return () => {
      pendingPreviews.forEach((p) => URL.revokeObjectURL(p.url));
    };
  }, [pendingPreviews]);

  function formatDateTimeBrInput(value: string): string {
    const trimmed = value.trim();
    if (!trimmed) return '';
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length === 12) {
      return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4, 8)} ${digits.slice(8, 10)}:${digits.slice(10, 12)}`;
    }
    if (digits.length === 8 && !trimmed.includes('/')) {
      return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4, 8)}`;
    }
    return trimmed;
  }

  function openNewModal() {
    setEditingCase(null);
    setTicket('');
    setC4Id('');
    setCause('');
    setAddress('');
    setMaterial('');
    setTeamsCount('');
    setOpeningDate('');
    setClosingDate('');
    setAffectedBase('');
    setNotes('');
    setStatus('Encaminhado');
    setPendingFiles([]);
    setExistingPhotos([]);
    setModalError(null);
    setShowModal(true);
  }

  function openEditModal(c: C4Case) {
    setEditingCase(c);
    setTicket(c.ticket);
    setC4Id(c.c4_id);
    setCause(c.cause);
    setAddress(c.address);
    setMaterial(c.material || '');
    setTeamsCount(c.teams_count || '');
    setOpeningDate(c.opening_date || '');
    setClosingDate(c.closing_date || '');
    setAffectedBase(c.affected_base || '');
    setNotes(c.notes);
    setStatus(c.status || 'Encaminhado');
    setPendingFiles([]);
    setExistingPhotos(c.photos || []);
    setModalError(null);
    setShowModal(true);
  }

  function buildCaseCopyText(fields: {
    ticket: string;
    c4_id: string;
    status: string;
    cause: string;
    address: string;
    material: string;
    teams_count: string;
    opening_date: string;
    closing_date: string;
    affected_base: string;
    notes: string;
    photosCount?: number;
  }) {
    const lines = [
      'C4 - CONTROLE (ACIONAMENTO JUDICIAL)',
      `Ticket: ${fields.ticket || '-'}`,
      `ID C4: ${fields.c4_id || '-'}`,
      `Status: ${fields.status || '-'}`,
      `Data de Abertura: ${fields.opening_date || '-'}`,
      `Data de Fechamento: ${fields.closing_date || '-'}`,
      `Base Afetada: ${fields.affected_base || '-'}`,
      `Causa: ${fields.cause || '-'}`,
      `Endereço: ${fields.address || '-'}`,
      `Material: ${fields.material || '-'}`,
      `Quantidade de Equipes: ${fields.teams_count || '-'}`,
      `Observações: ${fields.notes || '-'}`,
    ];
    if (typeof fields.photosCount === 'number' && fields.photosCount > 0) {
      lines.push(`Fotos anexadas: ${fields.photosCount}`);
    }
    return lines.join('\n');
  }

  async function handleCopyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1800);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setModalError(null);
    if (!ticket.trim() && !c4Id.trim()) {
      setModalError('Informe ao menos o Ticket ou o ID C4.');
      return;
    }

    setSaving(true);
    try {
      let savedCase: C4Case;
      if (editingCase) {
        const res = await api.put<{ success: boolean; case: C4Case }>(
          `/api/c4-controle/${editingCase.id}`,
          {
            ticket: ticket.trim(),
            c4_id: c4Id.trim(),
            cause: cause.trim(),
            address: address.trim(),
            material: material.trim(),
            teams_count: teamsCount.trim(),
            opening_date: formatDateTimeBrInput(openingDate),
            closing_date: formatDateTimeBrInput(closingDate),
            affected_base: affectedBase.trim(),
            notes: notes.trim(),
            status,
          },
        );
        savedCase = res.case;
      } else {
        const res = await api.post<{ success: boolean; case: C4Case }>('/api/c4-controle', {
          ticket: ticket.trim(),
          c4_id: c4Id.trim(),
          cause: cause.trim(),
          address: address.trim(),
          material: material.trim(),
          teams_count: teamsCount.trim(),
          opening_date: formatDateTimeBrInput(openingDate),
          closing_date: formatDateTimeBrInput(closingDate),
          affected_base: affectedBase.trim(),
          notes: notes.trim(),
          status,
        });
        savedCase = res.case;
      }

      if (pendingFiles.length > 0 && savedCase?.id) {
        const fd = new FormData();
        pendingFiles.forEach((f) => fd.append('photos', f));
        await api.postFormData(`/api/c4-controle/${savedCase.id}/photos`, fd);
      }

      setShowModal(false);
      await fetchCases();
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : 'Erro ao salvar caso.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveExistingPhoto(photoId: number) {
    try {
      const res = await api.delete<{ success: boolean; photos: C4Photo[] }>(
        `/api/c4-controle/photos/${photoId}`,
      );
      setExistingPhotos(res.photos || []);
      await fetchCases();
    } catch {
      // ignore
    }
  }

  async function handleDeleteCase(caseId: number) {
    if (!confirm('Deseja excluir este caso do C4 - Controle?')) return;
    try {
      await api.delete(`/api/c4-controle/${caseId}`);
      await fetchCases();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao excluir caso.');
    }
  }

  const filteredCases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cases.filter((c) => {
      if (statusFilter !== 'Todos' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.ticket.toLowerCase().includes(q) ||
        c.c4_id.toLowerCase().includes(q) ||
        c.cause.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q) ||
        (c.material || '').toLowerCase().includes(q) ||
        (c.teams_count || '').toLowerCase().includes(q) ||
        (c.opening_date || '').toLowerCase().includes(q) ||
        (c.closing_date || '').toLowerCase().includes(q) ||
        (c.affected_base || '').toLowerCase().includes(q) ||
        c.notes.toLowerCase().includes(q) ||
        c.created_by.toLowerCase().includes(q)
      );
    });
  }, [cases, search, statusFilter]);

  const summary = useMemo(() => {
    return {
      total: cases.length,
      encaminhado: cases.filter((c) => c.status === 'Encaminhado').length,
      analiseAberto: cases.filter(
        (c) => c.status === 'Em Análise' || c.status === 'Acionamento Aberto',
      ).length,
      concluido: cases.filter((c) => c.status === 'Concluído').length,
    };
  }, [cases]);

  function handleExportCsv() {
    const headers = [
      'ID',
      'Ticket',
      'ID C4',
      'Data de Abertura',
      'Data de Fechamento',
      'Base Afetada',
      'Causa',
      'Endereço',
      'Material',
      'Qtd. Equipes',
      'Status',
      'Observações',
      'Fotos',
      'Criado Por',
      'Data',
    ];
    const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filteredCases.map((c) => [
      c.id,
      c.ticket,
      c.c4_id,
      c.opening_date || '',
      c.closing_date || '',
      c.affected_base || '',
      c.cause,
      c.address,
      c.material || '',
      c.teams_count || '',
      c.status,
      c.notes,
      c.photos?.length || 0,
      c.created_by,
      c.created_at,
    ]);
    const csv = '\uFEFF' + [headers.map(escape).join(';'), ...rows.map((r) => r.map(escape).join(';'))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `c4_controle_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="C4 - Controle"
        subtitle="Registro e acompanhamento de casos encaminhados para abertura de acionamento judicial"
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={handleExportCsv}
              disabled={filteredCases.length === 0}
              className="gap-2"
            >
              <Download className="w-4 h-4" />
              Exportar CSV
            </Button>
            <Button type="button" onClick={openNewModal} className="gap-2">
              <Plus className="w-4 h-4" />
              Novo
            </Button>
          </>
        }
      />

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Card className="p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
            Total de Casos
          </div>
          <div className="text-2xl font-extrabold text-white mt-1">{summary.total}</div>
        </Card>
        <Card className="p-4 border-sky-500/30">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-400">
            Encaminhados
          </div>
          <div className="text-2xl font-extrabold text-white mt-1">{summary.encaminhado}</div>
        </Card>
        <Card className="p-4 border-amber-500/30">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
            Em Análise / Abertos
          </div>
          <div className="text-2xl font-extrabold text-white mt-1">{summary.analiseAberto}</div>
        </Card>
        <Card className="p-4 border-emerald-500/30">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
            Concluídos
          </div>
          <div className="text-2xl font-extrabold text-white mt-1">{summary.concluido}</div>
        </Card>
      </div>

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por Ticket, ID C4, Causa, Endereço, Material ou Observações..."
            className="pl-10"
          />
        </div>
        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="sm:w-52"
        >
          <option value="Todos">Todos os status</option>
          {CASE_STATUSES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </Select>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3.5 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-400">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Cases List */}
      {loading ? (
        <div className="py-16 flex items-center justify-center gap-2 text-sm text-neutral-400">
          <Loader2 className="w-5 h-5 animate-spin" />
          Carregando casos...
        </div>
      ) : filteredCases.length === 0 ? (
        <Card className="py-14 text-center space-y-3 border-dashed">
          <Scale className="w-8 h-8 text-neutral-500 mx-auto" />
          <p className="text-sm text-neutral-400">
            Nenhum caso registrado no C4 - Controle ainda.
          </p>
          <Button type="button" onClick={openNewModal} className="gap-1.5 mx-auto">
            <Plus className="w-4 h-4" />
            Criar Primeiro Caso
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredCases.map((c) => {
            const copyKey = `card-${c.id}`;
            return (
              <Card key={c.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    {c.ticket && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-500/15 border border-indigo-500/35 text-xs font-extrabold text-indigo-400">
                        <Ticket className="w-3.5 h-3.5" />
                        {c.ticket}
                      </span>
                    )}
                    {c.c4_id && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/35 text-xs font-bold text-amber-400">
                        <Hash className="w-3.5 h-3.5" />
                        ID C4: {c.c4_id}
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getStatusBadgeStyle(
                        c.status,
                      )}`}
                    >
                      {c.status}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyText(
                          copyKey,
                          buildCaseCopyText({
                            ticket: c.ticket,
                            c4_id: c.c4_id,
                            status: c.status,
                            cause: c.cause,
                            address: c.address,
                            material: c.material || '',
                            teams_count: c.teams_count || '',
                            opening_date: c.opening_date || '',
                            closing_date: c.closing_date || '',
                            affected_base: c.affected_base || '',
                            notes: c.notes,
                            photosCount: c.photos?.length || 0,
                          }),
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[11px] font-semibold text-emerald-400 cursor-pointer transition"
                      title="Copiar todas as informações preenchidas"
                    >
                      {copiedKey === copyKey ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copiar
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(c)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-neutral-300 hover:text-white cursor-pointer transition"
                      title="Editar caso"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCase(c.id)}
                      className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 cursor-pointer transition"
                      title="Excluir caso"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pb-1.5 mb-1 border-b border-white/10">
                    <div className="flex items-start gap-1.5 text-neutral-200">
                      <Calendar className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-neutral-400">Data de abertura:</strong>{' '}
                        {c.opening_date || '-'}
                      </span>
                    </div>
                    <div className="flex items-start gap-1.5 text-neutral-200">
                      <Clock className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-neutral-400">Data de fechamento:</strong>{' '}
                        {c.closing_date || '-'}
                      </span>
                    </div>
                    <div className="flex items-start gap-1.5 text-neutral-200">
                      <Database className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-neutral-400">Base afetada:</strong>{' '}
                        {c.affected_base || '-'}
                      </span>
                    </div>
                  </div>
                  {c.cause && (
                    <div className="flex items-start gap-2 text-neutral-200">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-neutral-400">Causa:</strong> {c.cause}
                      </span>
                    </div>
                  )}
                  {c.address && (
                    <div className="flex items-start gap-2 text-neutral-200">
                      <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-neutral-400">Endereço:</strong> {c.address}
                      </span>
                    </div>
                  )}
                  {c.material && (
                    <div className="flex items-start gap-2 text-neutral-200">
                      <Package className="w-3.5 h-3.5 text-violet-400 shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-neutral-400">Material:</strong> {c.material}
                      </span>
                    </div>
                  )}
                  {c.teams_count && (
                    <div className="flex items-start gap-2 text-neutral-200">
                      <Users className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-neutral-400">Qtd. de Equipes:</strong> {c.teams_count}
                      </span>
                    </div>
                  )}
                  {c.notes && (
                    <div className="flex items-start gap-2 text-neutral-300 bg-white/[0.03] border border-white/10 rounded-xl p-2.5">
                      <FileText className="w-3.5 h-3.5 text-neutral-400 shrink-0 mt-0.5" />
                      <span className="whitespace-pre-wrap">{c.notes}</span>
                    </div>
                  )}
                </div>

                {c.photos && c.photos.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-neutral-400 flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5" />
                      Fotos anexadas ({c.photos.length})
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {c.photos.map((ph, phIdx) => (
                        <button
                          key={ph.id}
                          type="button"
                          onClick={() => setLightboxState({ photos: c.photos, index: phIdx })}
                          className="w-16 h-16 rounded-xl overflow-hidden border border-white/15 hover:border-indigo-400 transition cursor-pointer shrink-0"
                          title={ph.filename}
                        >
                          <img
                            src={ph.url}
                            alt={ph.filename}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-neutral-400">
                  <span>Por {c.created_by || 'Operador'}</span>
                  <span>{c.created_at}</span>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal Novo / Editar Caso */}
      <Modal
        open={showModal}
        onClose={() => !saving && setShowModal(false)}
        title={editingCase ? 'Editar Caso — C4 Controle' : 'Novo Caso — C4 Controle'}
        maxWidth="max-w-xl"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-neutral-400">
              Encaminhamento para abertura de acionamento judicial
            </p>
            <button
              type="button"
              onClick={() =>
                handleCopyText(
                  'modal',
                  buildCaseCopyText({
                    ticket: ticket.trim(),
                    c4_id: c4Id.trim(),
                    status,
                    cause: cause.trim(),
                    address: address.trim(),
                    material: material.trim(),
                    teams_count: teamsCount.trim(),
                    opening_date: formatDateTimeBrInput(openingDate),
                    closing_date: formatDateTimeBrInput(closingDate),
                    affected_base: affectedBase.trim(),
                    notes: notes.trim(),
                    photosCount: existingPhotos.length + pendingFiles.length,
                  }),
                )
              }
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[11px] font-semibold text-emerald-400 cursor-pointer shrink-0"
              title="Copiar tudo preenchido no formulário"
            >
              {copiedKey === 'modal' ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Copiado
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copiar Tudo
                </>
              )}
            </button>
          </div>

          {modalError && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-400">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{modalError}</span>
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Ticket">
                <Input
                  type="text"
                  value={ticket}
                  onChange={(e) => setTicket(e.target.value)}
                  placeholder="Ex: RAL-833080"
                />
              </Field>
              <Field label="ID C4">
                <Input
                  type="text"
                  value={c4Id}
                  onChange={(e) => setC4Id(e.target.value)}
                  placeholder="Ex: C4-2026-00123"
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="Data de Abertura">
                <Input
                  type="text"
                  value={openingDate}
                  onChange={(e) => setOpeningDate(e.target.value)}
                  onBlur={(e) => setOpeningDate(formatDateTimeBrInput(e.target.value))}
                  placeholder="23/12/2025 02:36"
                  maxLength={16}
                />
              </Field>
              <Field label="Data de Fechamento">
                <Input
                  type="text"
                  value={closingDate}
                  onChange={(e) => setClosingDate(e.target.value)}
                  onBlur={(e) => setClosingDate(formatDateTimeBrInput(e.target.value))}
                  placeholder="23/12/2025 02:36"
                  maxLength={16}
                />
              </Field>
              <Field label="Base Afetada">
                <Input
                  type="text"
                  value={affectedBase}
                  onChange={(e) => setAffectedBase(e.target.value)}
                  placeholder="Ex: 1500 clientes / Bangu"
                />
              </Field>
            </div>

            <Field label="Causa">
              <Input
                type="text"
                value={cause}
                onChange={(e) => setCause(e.target.value)}
                placeholder="Informe a causa do acionamento"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {CAUSE_SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setCause(s)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition cursor-pointer ${
                      cause === s
                        ? 'bg-indigo-500/20 border-indigo-400 text-indigo-400'
                        : 'bg-white/[0.04] border-white/10 text-neutral-400 hover:text-white'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </Field>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <Field label="Endereço">
                  <Input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Rua, número, bairro, cidade..."
                  />
                </Field>
              </div>
              <Field label="Status">
                <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                  {CASE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <Field label="Material">
                  <Input
                    type="text"
                    value={material}
                    onChange={(e) => setMaterial(e.target.value)}
                    placeholder="Ex: 300m Cabo 72FO, 2 caixas de emenda..."
                  />
                </Field>
              </div>
              <Field label="Qtd. de Equipes">
                <Input
                  type="text"
                  value={teamsCount}
                  onChange={(e) => setTeamsCount(e.target.value)}
                  placeholder="Ex: 2 equipes"
                />
              </Field>
            </div>

            <Field label="Observações">
              <Textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Detalhes do ocorrido, boletim, testemunhas, informações para o jurídico..."
              />
            </Field>

            {/* Anexar Fotos */}
            <div className="space-y-2 pb-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-[0.1em]">
                  Anexar Fotos
                </label>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-8 px-3 text-xs gap-1.5"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Selecionar Fotos
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const files = Array.from(e.target.files || []);
                    if (files.length > 0) {
                      setPendingFiles((prev) => [...prev, ...files]);
                    }
                    e.target.value = '';
                  }}
                />
              </div>

              {(existingPhotos.length > 0 || pendingPreviews.length > 0) && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {existingPhotos.map((ph) => (
                    <div key={`ex-${ph.id}`} className="relative w-16 h-16 rounded-xl overflow-hidden border border-white/15">
                      <img src={ph.url} alt={ph.filename} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => handleRemoveExistingPhoto(ph.id)}
                        className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/75 text-red-400 flex items-center justify-center cursor-pointer"
                        title="Remover foto"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                  {pendingPreviews.map((p, idx) => (
                    <div key={`new-${idx}`} className="relative w-16 h-16 rounded-xl overflow-hidden border border-indigo-400/50">
                      <img src={p.url} alt={p.file.name} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() =>
                          setPendingFiles((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/75 text-red-400 flex items-center justify-center cursor-pointer"
                        title="Remover foto"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-white/10">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowModal(false)}
                disabled={saving}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={saving} className="gap-1.5">
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    {editingCase ? 'Salvar Alterações' : 'Cadastrar Caso'}
                  </>
                )}
              </Button>
            </div>
          </form>
        </div>
      </Modal>

      {/* Lightbox com navegação entre fotos */}
      {lightboxState && lightboxState.photos[lightboxState.index] && (
        <div
          className="fixed inset-0 z-[60] bg-black/92 flex flex-col items-center justify-center p-4 gap-3"
          onClick={() => setLightboxState(null)}
        >
          <div
            className="w-full max-w-4xl flex items-center justify-between text-xs text-slate-300 px-1"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="font-semibold truncate">
              {lightboxState.photos[lightboxState.index].filename} ({lightboxState.index + 1} / {lightboxState.photos.length})
            </span>
            <button
              type="button"
              onClick={() => setLightboxState(null)}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              title="Fechar (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div
            className="relative flex items-center justify-center w-full max-w-4xl flex-1 min-h-0"
            onClick={(e) => e.stopPropagation()}
          >
            {lightboxState.photos.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLightboxState((prev) =>
                    prev
                      ? { ...prev, index: (prev.index - 1 + prev.photos.length) % prev.photos.length }
                      : null,
                  )
                }
                className="absolute left-2 sm:left-4 z-10 p-2.5 rounded-full bg-black/70 hover:bg-black/90 border border-white/20 text-white cursor-pointer transition"
                title="Foto anterior (←)"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}

            <img
              src={lightboxState.photos[lightboxState.index].url}
              alt={lightboxState.photos[lightboxState.index].filename}
              className="max-w-full max-h-[76vh] rounded-2xl object-contain shadow-2xl select-none"
            />

            {lightboxState.photos.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLightboxState((prev) =>
                    prev ? { ...prev, index: (prev.index + 1) % prev.photos.length } : null,
                  )
                }
                className="absolute right-2 sm:right-4 z-10 p-2.5 rounded-full bg-black/70 hover:bg-black/90 border border-white/20 text-white cursor-pointer transition"
                title="Próxima foto (→)"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            )}
          </div>

          {lightboxState.photos.length > 1 && (
            <div
              className="flex items-center gap-2 overflow-x-auto max-w-full py-1 px-2"
              onClick={(e) => e.stopPropagation()}
            >
              {lightboxState.photos.map((ph, idx) => (
                <button
                  key={ph.id}
                  type="button"
                  onClick={() => setLightboxState((prev) => (prev ? { ...prev, index: idx } : null))}
                  className={`w-12 h-12 rounded-lg overflow-hidden border-2 transition cursor-pointer shrink-0 ${
                    idx === lightboxState.index
                      ? 'border-indigo-400 scale-105'
                      : 'border-white/20 opacity-60 hover:opacity-100'
                  }`}
                >
                  <img src={ph.url} alt={ph.filename} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
