import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Copy,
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
      return 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35';
    case 'Em Análise':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/35';
    case 'Concluído':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
    default:
      return 'bg-sky-500/15 text-sky-300 border-sky-500/35';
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
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState('Encaminhado');
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [existingPhotos, setExistingPhotos] = useState<C4Photo[]>([]);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Lightbox
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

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

  function openNewModal() {
    setEditingCase(null);
    setTicket('');
    setC4Id('');
    setCause('');
    setAddress('');
    setMaterial('');
    setTeamsCount('');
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
    notes: string;
    photosCount?: number;
  }) {
    const lines = [
      'C4 - CONTROLE (ACIONAMENTO JUDICIAL)',
      `Ticket: ${fields.ticket || '-'}`,
      `ID C4: ${fields.c4_id || '-'}`,
      `Status: ${fields.status || '-'}`,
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
    <div className="space-y-5 pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-2xl border border-white/10 bg-[#0d111a]/80 p-5">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-500/15 border border-indigo-400/35 flex items-center justify-center text-indigo-300 shrink-0">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-white tracking-tight">C4 - Controle</h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Registro e acompanhamento de casos encaminhados para abertura de acionamento judicial
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredCases.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 transition disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={openNewModal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-500/25 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Novo
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-white/10 bg-[#0d111a]/80 p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total de Casos
          </div>
          <div className="text-2xl font-extrabold text-white mt-1">{summary.total}</div>
        </div>
        <div className="rounded-2xl border border-sky-500/25 bg-sky-500/10 p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
            Encaminhados
          </div>
          <div className="text-2xl font-extrabold text-white mt-1">{summary.encaminhado}</div>
        </div>
        <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
            Em Análise / Abertos
          </div>
          <div className="text-2xl font-extrabold text-white mt-1">{summary.analiseAberto}</div>
        </div>
        <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
            Concluídos
          </div>
          <div className="text-2xl font-extrabold text-white mt-1">{summary.concluido}</div>
        </div>
      </div>

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por Ticket, ID C4, Causa, Endereço, Material ou Observações..."
            className="w-full h-10 pl-10 pr-4 rounded-xl bg-[#0d111a] border border-white/15 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-indigo-400"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-10 px-3.5 rounded-xl bg-[#0d111a] border border-white/15 text-xs text-white focus:outline-none focus:border-indigo-400"
        >
          <option value="Todos">Todos os status</option>
          {CASE_STATUSES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3.5 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-200">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Cases List */}
      {loading ? (
        <div className="py-16 flex items-center justify-center gap-2 text-sm text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
          Carregando casos...
        </div>
      ) : filteredCases.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#0d111a]/50 py-14 text-center space-y-3">
          <Scale className="w-8 h-8 text-slate-500 mx-auto" />
          <p className="text-sm text-slate-400">
            Nenhum caso registrado no C4 - Controle ainda.
          </p>
          <button
            type="button"
            onClick={openNewModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Criar Primeiro Caso
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredCases.map((c) => {
            const copyKey = `card-${c.id}`;
            return (
              <div
                key={c.id}
                className="rounded-2xl border border-white/15 bg-[#0d111a]/90 p-4 space-y-3 shadow-sm hover:border-white/25 transition"
              >
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    {c.ticket && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-500/15 border border-indigo-400/35 text-xs font-extrabold text-indigo-200">
                        <Ticket className="w-3.5 h-3.5" />
                        {c.ticket}
                      </span>
                    )}
                    {c.c4_id && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/35 text-xs font-bold text-amber-200">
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
                            notes: c.notes,
                            photosCount: c.photos?.length || 0,
                          }),
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[11px] font-semibold text-emerald-300 cursor-pointer transition"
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
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer transition"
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
                  {c.cause && (
                    <div className="flex items-start gap-2 text-slate-200">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-slate-400">Causa:</strong> {c.cause}
                      </span>
                    </div>
                  )}
                  {c.address && (
                    <div className="flex items-start gap-2 text-slate-200">
                      <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-slate-400">Endereço:</strong> {c.address}
                      </span>
                    </div>
                  )}
                  {c.material && (
                    <div className="flex items-start gap-2 text-slate-200">
                      <Package className="w-3.5 h-3.5 text-violet-400 shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-slate-400">Material:</strong> {c.material}
                      </span>
                    </div>
                  )}
                  {c.teams_count && (
                    <div className="flex items-start gap-2 text-slate-200">
                      <Users className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-slate-400">Qtd. de Equipes:</strong> {c.teams_count}
                      </span>
                    </div>
                  )}
                  {c.notes && (
                    <div className="flex items-start gap-2 text-slate-300 bg-white/[0.03] border border-white/10 rounded-xl p-2.5">
                      <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span className="whitespace-pre-wrap">{c.notes}</span>
                    </div>
                  )}
                </div>

                {c.photos && c.photos.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5" />
                      Fotos anexadas ({c.photos.length})
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {c.photos.map((ph) => (
                        <button
                          key={ph.id}
                          type="button"
                          onClick={() => setLightboxUrl(ph.url)}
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

                <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-slate-400">
                  <span>Por {c.created_by || 'Operador'}</span>
                  <span>{c.created_at}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Novo / Editar Caso */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 overflow-y-auto"
          onClick={() => !saving && setShowModal(false)}
        >
          <div
            className="w-full max-w-xl rounded-2xl bg-[#0b101b] border border-white/15 shadow-2xl p-5 space-y-4 text-white my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-400/35 flex items-center justify-center text-indigo-300">
                  <Scale className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold">
                    {editingCase ? 'Editar Caso — C4 Controle' : 'Novo Caso — C4 Controle'}
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Encaminhamento para abertura de acionamento judicial
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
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
                        notes: notes.trim(),
                        photosCount: existingPhotos.length + pendingFiles.length,
                      }),
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[11px] font-semibold text-emerald-300 cursor-pointer"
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
                <button
                  type="button"
                  onClick={() => !saving && setShowModal(false)}
                  className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {modalError && (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-200">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Ticket
                  </label>
                  <input
                    type="text"
                    value={ticket}
                    onChange={(e) => setTicket(e.target.value)}
                    placeholder="Ex: RAL-833080"
                    className="w-full h-10 px-3 rounded-xl bg-[#0d111a] border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    ID C4
                  </label>
                  <input
                    type="text"
                    value={c4Id}
                    onChange={(e) => setC4Id(e.target.value)}
                    placeholder="Ex: C4-2026-00123"
                    className="w-full h-10 px-3 rounded-xl bg-[#0d111a] border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Causa
                </label>
                <input
                  type="text"
                  value={cause}
                  onChange={(e) => setCause(e.target.value)}
                  placeholder="Informe a causa do acionamento"
                  className="w-full h-10 px-3 rounded-xl bg-[#0d111a] border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400"
                />
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {CAUSE_SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setCause(s)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition cursor-pointer ${
                        cause === s
                          ? 'bg-indigo-500/25 border-indigo-400 text-indigo-200'
                          : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Endereço
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Rua, número, bairro, cidade..."
                    className="w-full h-10 px-3 rounded-xl bg-[#0d111a] border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-[#0d111a] border border-white/15 text-xs text-white focus:outline-none focus:border-indigo-400"
                  >
                    {CASE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Material
                  </label>
                  <input
                    type="text"
                    value={material}
                    onChange={(e) => setMaterial(e.target.value)}
                    placeholder="Ex: 300m Cabo 72FO, 2 caixas de emenda..."
                    className="w-full h-10 px-3 rounded-xl bg-[#0d111a] border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Qtd. de Equipes
                  </label>
                  <input
                    type="text"
                    value={teamsCount}
                    onChange={(e) => setTeamsCount(e.target.value)}
                    placeholder="Ex: 2 equipes"
                    className="w-full h-10 px-3 rounded-xl bg-[#0d111a] border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Observações
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Detalhes do ocorrido, boletim, testemunhas, informações para o jurídico..."
                  className="w-full p-3 rounded-xl bg-[#0d111a] border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400"
                />
              </div>

              {/* Anexar Fotos */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold text-slate-300">
                    Anexar Fotos
                  </label>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-slate-200 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Selecionar Fotos
                  </button>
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

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  disabled={saving}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer disabled:opacity-50"
                >
                  {saving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Salvando...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {editingCase ? 'Salvar Alterações' : 'Cadastrar Caso'}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Foto do caso C4"
            className="max-w-full max-h-[88vh] rounded-2xl object-contain shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
