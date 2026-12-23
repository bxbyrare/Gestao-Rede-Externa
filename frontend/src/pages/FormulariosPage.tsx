import { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Download,
  FileText,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  User,
  Calendar,
  MapPin,
  Camera,
  CheckCircle2,
  Layers,
  ArrowUpDown,
  ShieldCheck,
  ExternalLink,
  X,
  Link as LinkIcon,
  Loader2,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import {
  Button,
  Card,
  Field,
  Input,
  PageHeader,
  SegmentedControl,
  Select,
  StatusNotice,
  Textarea,
} from '../components/ui';
import Modal from '../components/Modal';
import AccordionGallery from '../components/AccordionGallery';
import { hasPermission, useAuth } from '../state/AuthContext';

interface FormItem {
  id: number;
  title: string;
  slug: string;
  category: string;
  description: string | null;
  link: string | null;
  questions?: any[] | null;
  questions_count?: number;
  created_at: string;
}

interface FormResponse {
  id: number;
  technician_name: string;
  technician_email: string;
  answers: Record<string, string | string[]>;
  submitted_at: string;
}

interface FormFormData {
  title: string;
  category: string;
  link: string;
  description: string;
  questions?: any[];
}

const CATEGORIES = ['Inspeção', 'Vistoria', 'Rede Externa', 'Técnico', 'Relatório', 'Outros'];
const emptyForm: FormFormData = { title: '', category: 'Inspeção', link: '', description: '', questions: [] };

const WFC_KEYS = [
  'Número do WFC',
  'Numero do WFC',
  'Controle de WFC ( Preenchimento interno )',
  'Controle de WFC',
  'WFC',
];
const HFC_KEYS = ['Rede HFC ou Fibra', 'HFC ou Fibra'];
const NODE_KEYS = ['Nome do Node ou rota de fibra', 'Node', 'Rota de fibra'];
const TOA_KEYS = ['Número task TOA', 'numero task TOA', 'Task TOA'];
const HIGHLIGHTED_KEYS_LOWER = new Set(
  [...WFC_KEYS, ...HFC_KEYS, ...NODE_KEYS, ...TOA_KEYS].map((k) => k.toLowerCase()),
);

function hasMatchingField(
  answers: Record<string, string | string[]>,
  questions: any[] | null | undefined,
  candidateKeys: string[],
): boolean {
  const candidates = new Set(candidateKeys.map((k) => k.toLowerCase()));
  if (Object.keys(answers).some((k) => candidates.has(k.toLowerCase()))) {
    return true;
  }
  if (Array.isArray(questions)) {
    return questions.some((q) => candidates.has(String(q?.title || '').trim().toLowerCase()));
  }
  return false;
}

function formatSubmissionDate(dateStr: string): string {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return dateStr;
  }
}

function cleanLabel(rawKey: string): string {
  let k = rawKey.trim().replace(/[:?]+$/g, '').trim();
  if (k === k.toUpperCase() && k.length > 3) {
    k = k
      .toLowerCase()
      .split(' ')
      .map((w) => (w.length > 2 ? w.charAt(0).toUpperCase() + w.slice(1) : w))
      .join(' ');
  }
  return k;
}

function isPhotoField(value: unknown): boolean {
  if (typeof value === 'string') {
    return (
      value.startsWith('/uploads/') ||
      (value.startsWith('http') && value.match(/\.(png|jpg|jpeg|webp|gif)$/i) !== null) ||
      value.includes('/uploads/')
    );
  }
  if (Array.isArray(value)) {
    return value.some((x) => typeof x === 'string' && (x.startsWith('/uploads/') || x.includes('/uploads/')));
  }
  return false;
}

function extractPhotoUrls(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
  }
  if (typeof value === 'string') {
    if (value.includes('/uploads/') && (value.includes('|') || value.includes(','))) {
      return value
        .split(/\s*\|\s*|\s*,\s*/)
        .map((s) => s.trim())
        .filter(Boolean);
    }
    return [value.trim()];
  }
  return [];
}

export default function FormulariosPage() {
  const { user } = useAuth();
  const canCreate = hasPermission(user, 'formularios.create');
  const canEdit = hasPermission(user, 'formularios.edit');
  const canDelete = hasPermission(user, 'formularios.delete');
  const [forms, setForms] = useState<FormItem[] | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const [quickLink, setQuickLink] = useState('');
  const [isQuickConverting, setIsQuickConverting] = useState(false);
  const [quickAlert, setQuickAlert] = useState<{
    type: 'success' | 'error';
    message: string;
    link?: string;
  } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FormItem | null>(null);
  const [form, setForm] = useState<FormFormData>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isConverting, setIsConverting] = useState(false);
  const [conversionStatus, setConversionStatus] = useState<{
    success: boolean;
    message: string;
    count?: number;
  } | null>(null);

  const [responsesModal, setResponsesModal] = useState<FormItem | null>(null);
  const [responses, setResponses] = useState<FormResponse[] | null>(null);
  const [responsesNotice, setResponsesNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [responseSearch, setResponseSearch] = useState('');
  const [responseSortNewest, setResponseSortNewest] = useState(true);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [responseViewMode, setResponseViewMode] = useState<'table' | 'cards'>('table');

  const [editingResponse, setEditingResponse] = useState<FormResponse | null>(null);
  const [editTechName, setEditTechName] = useState('');
  const [editTechEmail, setEditTechEmail] = useState('');
  const [editAnswers, setEditAnswers] = useState<Record<string, string | string[]>>({});
  const [isSavingResponse, setIsSavingResponse] = useState(false);
  const [editResponseError, setEditResponseError] = useState<string | null>(null);

  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [isImporting, setIsImporting] = useState(false);

  function showNotice(message: string, type: 'success' | 'error' | 'info' = 'success') {
    setNotice({ type, message });
    setTimeout(() => {
      setNotice((prev) => (prev?.message === message ? null : prev));
    }, 5000);
  }

  function load() {
    api
      .get<FormItem[]>('/api/forms', categoryFilter ? { category: categoryFilter } : undefined)
      .then(setForms)
      .catch(() => setForms([]));
  }

  useEffect(load, [categoryFilter]);

  const filtered = useMemo(() => {
    if (!forms) return [];
    const q = search.trim().toLowerCase();
    if (!q) return forms;
    return forms.filter(
      (f) => f.title.toLowerCase().includes(q) || (f.description || '').toLowerCase().includes(q),
    );
  }, [forms, search]);

  async function handleConvertGoogleForm() {
    if (!form.link.trim()) {
      setConversionStatus({
        success: false,
        message: 'Por favor, insira o link do formulário Google antes de converter.',
      });
      return;
    }
    setIsConverting(true);
    setConversionStatus(null);
    try {
      const res = await api.post<{
        success: boolean;
        title: string;
        description: string;
        questions: any[];
        count: number;
      }>('/api/forms/convert-google-form', { url: form.link });

      if (res && res.success) {
        setForm((prev) => ({
          ...prev,
          title: prev.title.trim() ? prev.title : res.title || prev.title,
          description: prev.description.trim() ? prev.description : res.description || prev.description,
          questions: res.questions || [],
        }));
        setConversionStatus({
          success: true,
          message: `Convertido com sucesso! ${res.count || 0} pergunta(s) importada(s) para execução nativa no Gestão.`,
          count: res.count,
        });
      }
    } catch (err) {
      setConversionStatus({
        success: false,
        message:
          err instanceof ApiError
            ? err.message
            : 'Falha ao converter formulário Google. Verifique se o formulário está acessível publicamente.',
      });
    } finally {
      setIsConverting(false);
    }
  }

  async function handleQuickConvert(e: React.FormEvent) {
    e.preventDefault();
    const rawLink = quickLink.trim();
    if (!rawLink) {
      setQuickAlert({
        type: 'error',
        message: 'Por favor, insira o link do formulário Google para converter.',
      });
      return;
    }
    setIsQuickConverting(true);
    setQuickAlert(null);
    try {
      const res = await api.post<{
        success: boolean;
        title: string;
        description: string;
        questions: any[];
        count: number;
      }>('/api/forms/convert-google-form', { url: rawLink });

      if (!res || !res.success) {
        throw new Error('Não foi possível extrair os dados do formulário.');
      }

      const saveRes = await api.post<{
        success: boolean;
        id: number;
        slug: string;
      }>('/api/forms', {
        title: res.title || 'Formulário de Campo',
        category: 'Inspeção',
        description: res.description || '',
        link: rawLink,
        questions: res.questions || [],
      });

      const internalUrl = `${window.location.origin}/f/${saveRes.slug}`;
      try {
        await navigator.clipboard.writeText(internalUrl);
      } catch {
        // Fallback silently; link button is shown in quickAlert
      }

      setQuickAlert({
        type: 'success',
        message: `Formulário "${res.title}" importado (${res.count || 0} perguntas) e link copiado.`,
        link: internalUrl,
      });
      setQuickLink('');
      load();
    } catch (err) {
      setQuickAlert({
        type: 'error',
        message:
          err instanceof ApiError
            ? err.message
            : 'Falha ao converter formulário Google. Verifique se o link está público.',
      });
    } finally {
      setIsQuickConverting(false);
    }
  }

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setConversionStatus(null);
    setError(null);
    setModalOpen(true);
  }

  function openEdit(f: FormItem) {
    setEditing(f);
    setForm({
      title: f.title,
      category: f.category,
      link: f.link || '',
      description: f.description || '',
      questions: f.questions || [],
    });
    setConversionStatus(
      f.questions && f.questions.length > 0
        ? {
            success: true,
            message: `Este formulário possui ${f.questions.length} pergunta(s) nativas cadastradas.`,
            count: f.questions.length,
          }
        : null,
    );
    setError(null);
    setModalOpen(true);
  }

  async function submitForm() {
    if (!form.title.trim()) {
      setError('Nome do formulário é obrigatório.');
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      if (editing) {
        await api.put(`/api/forms/${editing.id}`, form);
        setModalOpen(false);
        load();
        showNotice(`Formulário "${form.title}" atualizado com sucesso.`);
      } else {
        const res = await api.post<{ success: boolean; id: number; slug: string }>('/api/forms', form);
        setModalOpen(false);
        load();
        if (res && res.slug) {
          const newUrl = `${window.location.origin}/f/${res.slug}`;
          try {
            await navigator.clipboard.writeText(newUrl);
            showNotice(`Formulário "${form.title}" criado! Link copiado: ${newUrl}`);
          } catch {
            showNotice(`Formulário "${form.title}" criado! Link oficial: ${newUrl}`, 'info');
          }
        }
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao salvar.');
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteForm(f: FormItem) {
    if (!confirm(`Excluir o formulário "${f.title}"?`)) return;
    await api.delete(`/api/forms/${f.id}`);
    load();
    showNotice(`Formulário "${f.title}" excluído.`);
  }

  function copyLink(f: FormItem) {
    const targetSlug = (f.slug || String(f.id)).trim();
    const url = `${window.location.origin}/f/${targetSlug}`;
    navigator.clipboard.writeText(url).then(
      () => showNotice(`Link público copiado: ${url}`),
      () => showNotice(`Link público: ${url}`, 'info'),
    );
  }

  function openResponses(f: FormItem) {
    setResponsesModal(f);
    setResponses(null);
    setResponsesNotice(null);
    setResponseSearch('');
    api
      .get<FormResponse[]>(`/api/forms/${f.id}/responses`)
      .then(setResponses)
      .catch(() => setResponses([]));
  }

  const filteredResponses = useMemo(() => {
    if (!responses) return [];
    let list = [...responses];

    if (responseSearch.trim()) {
      const q = responseSearch.toLowerCase().trim();
      list = list.filter((r) => {
        if (r.technician_name?.toLowerCase().includes(q)) return true;
        if (r.technician_email?.toLowerCase().includes(q)) return true;
        return Object.values(r.answers).some((val) =>
          typeof val === 'string'
            ? val.toLowerCase().includes(q)
            : Array.isArray(val) && val.some((x) => String(x).toLowerCase().includes(q)),
        );
      });
    }

    list.sort((a, b) => {
      const tA = new Date(a.submitted_at).getTime() || 0;
      const tB = new Date(b.submitted_at).getTime() || 0;
      return responseSortNewest ? tB - tA : tA - tB;
    });

    return list;
  }, [responses, responseSearch, responseSortNewest]);

  const stats = useMemo(() => {
    if (!responses) return { total: 0, techs: 0, photos: 0 };
    const techs = new Set(responses.map((r) => r.technician_name?.trim()).filter(Boolean)).size;
    let photos = 0;
    responses.forEach((r) => {
      Object.values(r.answers).forEach((v) => {
        if (isPhotoField(v)) photos += extractPhotoUrls(v).length;
      });
    });
    return { total: responses.length, techs, photos };
  }, [responses]);

  function copyResponseSummary(r: FormResponse) {
    const lines = [
      `📋 RESPOSTA DE FORMULÁRIO`,
      `Técnico: ${r.technician_name || 'Anônimo'}`,
      `Data: ${formatSubmissionDate(r.submitted_at)}`,
      `---------------------------------`,
    ];
    Object.entries(r.answers).forEach(([k, v]) => {
      if (k.endsWith('_other') || k === 'form_slug') return;
      if (isPhotoField(v)) {
        const urls = extractPhotoUrls(v);
        lines.push(`${cleanLabel(k)}: ${urls.length} foto(s) anexada(s)`);
      } else {
        lines.push(`${cleanLabel(k)}: ${Array.isArray(v) ? v.join(', ') : String(v)}`);
      }
    });
    navigator.clipboard.writeText(lines.join('\n')).then(() => {
      setCopiedId(r.id);
      setTimeout(() => setCopiedId(null), 2000);
    });
  }

  const dynamicColumns = useMemo(() => {
    if (!responses || responses.length === 0) return [];
    const keysSet = new Set<string>();

    responses.forEach((r) => {
      Object.keys(r.answers || {}).forEach((k) => {
        if (!k.endsWith('_other') && k !== 'form_slug') {
          keysSet.add(k);
        }
      });
    });

    const priorityOrder = [
      'número do wfc',
      'numero do wfc',
      'número task toa',
      'numero task toa',
      'task toa',
      'rede hfc ou fibra',
      'hfc ou fibra',
      'nome do node ou rota de fibra',
      'node',
      'controle de wfc ( preenchimento interno )',
      'controle de wfc',
      'wfc',
      'fotos para evidência',
      'fotos para evidencia',
      'foto importante quando solicitado',
      'evidência',
      'evidencia',
      'tipo de ocorrência',
      'região / área',
      'região',
      'cidade / subcluster',
      'endereço / logradouro',
      'observações',
      'observação :',
    ];

    const allKeys = Array.from(keysSet);
    allKeys.sort((a, b) => {
      const aLower = a.toLowerCase();
      const bLower = b.toLowerCase();
      const idxA = priorityOrder.findIndex((p) => aLower.includes(p) || p.includes(aLower));
      const idxB = priorityOrder.findIndex((p) => bLower.includes(p) || p.includes(bLower));
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b);
    });

    return allKeys;
  }, [responses]);

  function openEditResponse(r: FormResponse) {
    setEditingResponse(r);
    setEditTechName(r.technician_name || '');
    setEditTechEmail(r.technician_email || '');
    setEditAnswers({ ...(r.answers || {}) });
    setEditResponseError(null);
  }

  async function handleSaveResponse() {
    if (!editingResponse || !responsesModal) return;
    setIsSavingResponse(true);
    setEditResponseError(null);
    try {
      await api.put(`/api/forms/${responsesModal.id}/responses/${editingResponse.id}`, {
        technician_name: editTechName,
        technician_email: editTechEmail,
        answers: editAnswers,
      });

      setResponses((prev) =>
        prev
          ? prev.map((item) =>
              item.id === editingResponse.id
                ? {
                    ...item,
                    technician_name: editTechName,
                    technician_email: editTechEmail,
                    answers: editAnswers,
                  }
                : item,
            )
          : null,
      );
      setEditingResponse(null);
      setResponsesNotice({ type: 'success', message: `Resposta #${editingResponse.id} atualizada.` });
    } catch (err) {
      setEditResponseError(err instanceof ApiError ? err.message : 'Erro ao salvar alterações da resposta.');
    } finally {
      setIsSavingResponse(false);
    }
  }

  async function handleDeleteResponse(r: FormResponse) {
    if (!responsesModal) return;
    if (!confirm(`Excluir a resposta #${r.id} de "${r.technician_name || 'Técnico'}"?`)) return;
    try {
      await api.delete(`/api/forms/${responsesModal.id}/responses/${r.id}`);
      setResponses((prev) => (prev ? prev.filter((item) => item.id !== r.id) : null));
      setResponsesNotice({ type: 'success', message: `Resposta #${r.id} removida.` });
    } catch (err) {
      setResponsesNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Erro ao excluir resposta.',
      });
    }
  }

  async function submitImport() {
    if (!responsesModal) return;
    if (!csvText.trim()) {
      setError('Cole os dados CSV para importar.');
      return;
    }
    setError(null);
    setIsImporting(true);
    try {
      const res = await api.post<{ imported: number }>(`/api/forms/${responsesModal.id}/responses/import`, {
        csv_data: csvText,
      });
      setImportModalOpen(false);
      setCsvText('');
      openResponses(responsesModal);
      setResponsesNotice({
        type: 'success',
        message: `${res.imported} resposta(s) importada(s) com sucesso!`,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao importar respostas.');
    } finally {
      setIsImporting(false);
    }
  }

  const showWfcHighlight = hasMatchingField(editAnswers, responsesModal?.questions, WFC_KEYS);
  const showHfcHighlight = hasMatchingField(editAnswers, responsesModal?.questions, HFC_KEYS);
  const showNodeHighlight = hasMatchingField(editAnswers, responsesModal?.questions, NODE_KEYS);
  const showToaHighlight = hasMatchingField(editAnswers, responsesModal?.questions, TOA_KEYS);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Formulários"
        subtitle="Formulários nativos de campo e respostas com evidências fotográficas"
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant="outline"
              onClick={() => setExportModalOpen(true)}
              title="Exportar respostas para Excel (.csv com UTF-8 BOM)"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              <span>Exportar Respostas (CSV)</span>
            </Button>
            {canCreate && (
              <Button onClick={openCreate}>
                <Plus className="w-4 h-4" /> Novo Formulário
              </Button>
            )}
          </div>
        }
      />

      {notice && (
        <StatusNotice type={notice.type} message={notice.message} onDismiss={() => setNotice(null)} />
      )}

      {/* Barra Compacta de Importação (Google / Microsoft Forms) */}
      {canCreate && (
        <Card className="p-3.5">
          <form onSubmit={handleQuickConvert} className="flex flex-col md:flex-row md:items-center gap-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-neutral-300 shrink-0">
              <LinkIcon className="w-4 h-4 text-red-400" />
              <span>Importar Forms externo:</span>
            </div>
            <div className="flex-1">
              <Input
                value={quickLink}
                onChange={(e) => setQuickLink(e.target.value)}
                placeholder="Cole o link público (forms.gle/... ou forms.office.com/...)"
                className="font-mono text-xs h-9"
                disabled={isQuickConverting}
              />
            </div>
            <Button
              type="submit"
              disabled={isQuickConverting || !quickLink.trim()}
              className="h-9 text-xs whitespace-nowrap"
            >
              {isQuickConverting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Convertendo...</span>
                </>
              ) : (
                <span>Converter & Copiar Link</span>
              )}
            </Button>
          </form>

          {quickAlert && (
            <div className="mt-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex-1">
                <StatusNotice
                  type={quickAlert.type}
                  message={quickAlert.message}
                  onDismiss={() => setQuickAlert(null)}
                />
              </div>
              {quickAlert.link && (
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="outline"
                    onClick={() => {
                      navigator.clipboard.writeText(quickAlert.link!);
                      showNotice('Link oficial copiado para a área de transferência!');
                    }}
                    className="h-8 px-2.5 text-xs"
                  >
                    <Copy className="w-3 h-3" /> Copiar
                  </Button>
                  <a
                    href={quickAlert.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-8 px-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-white text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <ExternalLink className="w-3 h-3" /> Abrir
                  </a>
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      {/* Barra de Filtro */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400 pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar formulário por nome ou descrição..."
            className="pl-10"
          />
        </div>
        <Select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="sm:max-w-[220px]"
        >
          <option value="">Todas as categorias</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
      </div>

      {forms === null ? (
        <p className="text-sm text-neutral-400">Carregando...</p>
      ) : filtered.length === 0 ? (
        <Card className="p-10 text-center text-sm text-neutral-400">
          Nenhum formulário cadastrado.
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((f) => {
            const qCount = f.questions_count ?? (f.questions ? f.questions.length : 0);
            return (
              <Card key={f.id} className="p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-red-500/12 border border-red-500/25 text-red-300">
                      {f.category}
                    </span>
                    {qCount > 0 && (
                      <span className="text-[11px] font-mono text-neutral-400">
                        {qCount} pergunta{qCount > 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openEdit(f)}
                        aria-label="Editar formulário"
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-white hover:bg-white/[0.07] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => deleteForm(f)}
                        aria-label="Excluir formulário"
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-red-400 hover:bg-red-500/12 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <h4 className="font-bold text-base leading-snug text-white">{f.title}</h4>
                <p className="text-xs text-neutral-400 line-clamp-2">
                  {f.description || 'Sem instruções adicionais.'}
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-auto pt-3 border-t border-white/[0.06]">
                  <a
                    href={`/f/${(f.slug || String(f.id)).trim()}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-center gap-1 text-xs font-semibold text-neutral-300 hover:text-white hover:bg-white/[0.08] transition-colors"
                    title="Abrir link público de resposta do formulário"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-sky-400" /> Abrir
                  </a>
                  <button
                    type="button"
                    onClick={() => copyLink(f)}
                    className="h-9 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-center gap-1 text-xs font-semibold text-neutral-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                    title="Copiar link oficial do formulário"
                  >
                    <Copy className="w-3.5 h-3.5" /> Copiar
                  </button>
                  <button
                    type="button"
                    onClick={() => openResponses(f)}
                    className="h-9 rounded-xl bg-red-500/12 border border-red-500/25 flex items-center justify-center gap-1 text-xs font-semibold text-red-300 hover:bg-red-500/20 transition-colors cursor-pointer"
                    title="Visualizar respostas e evidências"
                  >
                    <FileText className="w-3.5 h-3.5" /> Respostas
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      window.location.href = `/api/forms/${f.id}/responses/export`;
                    }}
                    className="h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center gap-1 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 transition-colors cursor-pointer"
                    title="Exportar respostas para CSV (Excel)"
                  >
                    <Download className="w-3.5 h-3.5" /> Exportar
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* MODAL DE CADASTRO / EDIÇÃO */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar Formulário' : 'Novo Formulário'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={submitForm} disabled={isSaving || isConverting}>
              {isSaving ? 'Salvando...' : 'Salvar Formulário'}
            </Button>
          </>
        }
      >
        {error && (
          <div className="mb-4">
            <StatusNotice type="error" message={error} onDismiss={() => setError(null)} />
          </div>
        )}

        <div className="mb-4 p-3.5 rounded-xl bg-white/[0.02] border border-white/10">
          <label className="text-xs font-bold text-white flex items-center gap-1.5 mb-1">
            <LinkIcon className="w-3.5 h-3.5 text-red-400" />
            Importar Google ou Microsoft Forms
          </label>
          <p className="text-[11px] text-neutral-400 mb-2.5">
            Cole a URL pública para extrair as perguntas e gerar um formulário nativo do Gestão.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <Input
              value={form.link}
              onChange={(e) => setForm((f) => ({ ...f, link: e.target.value }))}
              placeholder="https://forms.gle/... ou https://forms.office.com/..."
              className="flex-1 font-mono text-xs"
            />
            <Button
              type="button"
              variant="outline"
              disabled={isConverting || !form.link.trim()}
              onClick={handleConvertGoogleForm}
              className="whitespace-nowrap px-4 shrink-0 text-xs"
            >
              {isConverting ? 'Convertendo...' : 'Importar Perguntas'}
            </Button>
          </div>
        </div>

        <Field label="Nome do Formulário">
          <Input
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            placeholder="Ex: Formulário de Vistoria de Campo / POP"
          />
        </Field>
        <Field label="Categoria">
          <Select
            value={form.category}
            onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </Field>

        {conversionStatus && (
          <div
            className={`rounded-xl p-3 text-xs border mb-3 ${
              conversionStatus.success
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                : 'bg-red-500/10 border-red-500/25 text-red-300'
            }`}
          >
            <div className="font-semibold flex items-center gap-1.5">
              {conversionStatus.success ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <X className="w-4 h-4 text-red-400 shrink-0" />
              )}
              {conversionStatus.message}
            </div>
            {conversionStatus.success && form.questions && form.questions.length > 0 && (
              <div className="mt-2.5 pt-2 border-t border-emerald-500/20 text-[11px] text-emerald-200/90 space-y-1.5 max-h-36 overflow-y-auto pr-1">
                <span className="font-semibold text-emerald-300 block mb-1">
                  Estrutura importada ({form.questions.length} perguntas):
                </span>
                {form.questions.slice(0, 10).map((q, idx) => (
                  <div key={idx} className="flex items-center justify-between text-[11px] bg-black/20 px-2 py-1 rounded">
                    <span className="truncate max-w-[280px]">
                      {idx + 1}. {q.title}
                    </span>
                    <span className="uppercase text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                      {q.type}
                    </span>
                  </div>
                ))}
                {form.questions.length > 10 && (
                  <div className="text-[10px] text-emerald-300/70 italic text-center pt-1">
                    + {form.questions.length - 10} outras perguntas incluídas...
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <Field label="Descrição / Instruções de Preenchimento">
          <Textarea
            rows={3}
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
          />
        </Field>
      </Modal>

      {/* MODAL DE RESPOSTAS */}
      <Modal
        open={!!responsesModal}
        onClose={() => setResponsesModal(null)}
        title={`Respostas — ${responsesModal?.title || ''}`}
        maxWidth="max-w-[96vw] sm:max-w-7xl"
        footer={
          <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="text-xs text-neutral-400">
              Mostrando <strong className="text-white">{filteredResponses.length}</strong> de{' '}
              <strong className="text-white">{responses?.length || 0}</strong> resposta(s)
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
              <Button
                variant="ghost"
                onClick={() => {
                  setCsvText('');
                  setError(null);
                  setImportModalOpen(true);
                }}
              >
                <Upload className="w-4 h-4" /> Importar CSV
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  if (responsesModal) window.location.href = `/api/forms/${responsesModal.id}/responses/export`;
                }}
              >
                <Download className="w-4 h-4 text-emerald-400" /> Exportar CSV
              </Button>
            </div>
          </div>
        }
      >
        {responsesNotice && (
          <div className="mb-3">
            <StatusNotice
              type={responsesNotice.type}
              message={responsesNotice.message}
              onDismiss={() => setResponsesNotice(null)}
            />
          </div>
        )}

        {responses === null ? (
          <div className="py-12 text-center text-sm text-neutral-400 flex flex-col items-center gap-2">
            <div className="w-6 h-6 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
            <span>Carregando respostas enviadas...</span>
          </div>
        ) : responses.length === 0 ? (
          <div className="py-16 text-center">
            <div className="w-12 h-12 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-center mx-auto mb-3 text-neutral-500">
              <FileText className="w-6 h-6" />
            </div>
            <h4 className="font-bold text-sm text-white">Nenhuma resposta registrada</h4>
            <p className="text-xs text-neutral-400 max-w-sm mx-auto mt-1">
              Compartilhe o link do formulário com a equipe para receber vistorias e evidências.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Resumo compacto */}
            <div className="grid grid-cols-3 rounded-xl bg-white/[0.02] border border-white/[0.08] divide-x divide-white/[0.08]">
              <div className="px-4 py-3 flex items-center gap-3">
                <Layers className="w-4 h-4 text-red-400 shrink-0" />
                <div>
                  <p className="text-[10px] uppercase font-bold tracking-wider text-neutral-400">
                    Total Envios
                  </p>
                  <p className="text-base font-bold font-mono text-white">{stats.total}</p>
                </div>
              </div>

              <div className="px-4 py-3 flex items-center gap-3">
                <User className="w-4 h-4 text-emerald-400 shrink-0" />
                <div>
                  <p className="text-[10px] uppercase font-bold tracking-wider text-neutral-400">
                    Técnicos
                  </p>
                  <p className="text-base font-bold font-mono text-white">{stats.techs}</p>
                </div>
              </div>

              <div className="px-4 py-3 flex items-center gap-3">
                <Camera className="w-4 h-4 text-sky-400 shrink-0" />
                <div>
                  <p className="text-[10px] uppercase font-bold tracking-wider text-neutral-400">
                    Fotos Anexadas
                  </p>
                  <p className="text-base font-bold font-mono text-white">{stats.photos}</p>
                </div>
              </div>
            </div>

            {/* Barra de pesquisa e alternância */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="relative flex-1 min-w-[240px]">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-neutral-400 pointer-events-none" />
                <Input
                  value={responseSearch}
                  onChange={(e) => setResponseSearch(e.target.value)}
                  placeholder="Pesquisar por técnico, WFC, node, task TOA, cidade ou termo..."
                  className="pl-9 h-9 text-xs"
                />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <SegmentedControl
                  value={responseViewMode}
                  onChange={setResponseViewMode}
                  options={[
                    { id: 'table', label: 'Planilha' },
                    { id: 'cards', label: 'Cartões' },
                  ]}
                />

                <Button
                  variant="outline"
                  onClick={() => setResponseSortNewest(!responseSortNewest)}
                  className="h-9 px-3 text-xs"
                  title="Alternar ordenação por data"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                  <span>{responseSortNewest ? 'Mais recentes' : 'Mais antigos'}</span>
                </Button>
              </div>
            </div>

            {filteredResponses.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-400 rounded-xl bg-white/[0.02] border border-white/[0.08]">
                Nenhum registro encontrado para a busca &ldquo;{responseSearch}&rdquo;.
              </div>
            ) : responseViewMode === 'table' ? (
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] overflow-hidden">
                <div className="overflow-x-auto max-h-[58vh]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 z-20 bg-[#090C13] border-b border-white/10 text-neutral-400 uppercase text-[10px] font-bold tracking-wider">
                      <tr>
                        <th className="py-3 px-3 w-28 text-center sticky left-0 z-30 bg-[#090C13] border-r border-white/10">
                          Ações
                        </th>
                        <th className="py-3 px-3 whitespace-nowrap">ID</th>
                        <th className="py-3 px-3 whitespace-nowrap">Data / Hora</th>
                        <th className="py-3 px-3 whitespace-nowrap">Técnico</th>
                        <th className="py-3 px-3 whitespace-nowrap">E-mail</th>
                        {dynamicColumns.map((colKey) => {
                          const isWfc = colKey.toLowerCase().includes('wfc');
                          return (
                            <th
                              key={colKey}
                              className={`py-3 px-3 whitespace-nowrap ${
                                isWfc
                                  ? 'bg-amber-500/10 text-amber-300 font-bold border-x border-amber-500/20'
                                  : ''
                              }`}
                            >
                              <div className="flex items-center gap-1">
                                {isWfc && <ShieldCheck className="w-3 h-3 text-amber-400" />}
                                <span>{cleanLabel(colKey)}</span>
                              </div>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {filteredResponses.map((r) => (
                        <tr key={r.id} className="hover:bg-white/[0.03] transition-colors group">
                          <td className="py-2.5 px-3 sticky left-0 z-10 bg-[#090C13] border-r border-white/10 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditResponse(r)}
                                className="h-7 px-2.5 rounded-lg bg-red-500/12 hover:bg-[#e20613] text-red-300 hover:text-white text-xs font-semibold flex items-center gap-1 border border-red-500/25 transition-colors cursor-pointer"
                                title="Editar informações / Controle de WFC"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Editar</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteResponse(r)}
                                className="w-7 h-7 rounded-lg text-neutral-500 hover:text-red-400 hover:bg-red-500/12 flex items-center justify-center transition-colors cursor-pointer"
                                title="Excluir resposta"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </td>

                          <td className="py-2.5 px-3 font-mono text-[11px] text-neutral-400">
                            #{r.id}
                          </td>

                          <td className="py-2.5 px-3 whitespace-nowrap text-neutral-300">
                            {formatSubmissionDate(r.submitted_at)}
                          </td>

                          <td className="py-2.5 px-3 whitespace-nowrap font-semibold text-white">
                            {r.technician_name || 'Anônimo'}
                          </td>

                          <td className="py-2.5 px-3 whitespace-nowrap text-neutral-400 text-[11px]">
                            {r.technician_email || '-'}
                          </td>

                          {dynamicColumns.map((colKey) => {
                            const rawVal = r.answers[colKey];
                            const isWfc = colKey.toLowerCase().includes('wfc');
                            const isHfc = colKey.toLowerCase().includes('hfc');
                            const isPhoto = isPhotoField(rawVal);

                            if (isWfc) {
                              const strVal = String(rawVal || '').trim();
                              return (
                                <td
                                  key={colKey}
                                  className="py-2.5 px-3 whitespace-nowrap bg-amber-500/[0.03] border-x border-amber-500/15"
                                >
                                  {strVal ? (
                                    <div className="flex items-center gap-1.5">
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/12 text-amber-300 font-semibold border border-amber-500/25 text-xs">
                                        <ShieldCheck className="w-3 h-3 text-amber-400 shrink-0" />
                                        <span>{strVal}</span>
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => openEditResponse(r)}
                                        className="text-neutral-400 hover:text-amber-300 p-1 rounded cursor-pointer"
                                        title="Editar WFC"
                                      >
                                        <Pencil className="w-2.5 h-2.5" />
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => openEditResponse(r)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] text-amber-400/80 hover:text-amber-200 bg-amber-500/5 hover:bg-amber-500/15 border border-dashed border-amber-500/30 transition-colors cursor-pointer"
                                      title="Clique para preencher WFC interno"
                                    >
                                      <Plus className="w-3 h-3" />
                                      <span>Preencher WFC</span>
                                    </button>
                                  )}
                                </td>
                              );
                            }

                            if (isHfc) {
                              const strVal = String(rawVal || '').trim();
                              return (
                                <td key={colKey} className="py-2.5 px-3 whitespace-nowrap">
                                  {strVal.toUpperCase() === 'HFC' ? (
                                    <span className="px-2 py-0.5 rounded-md bg-sky-500/12 text-sky-300 font-semibold border border-sky-500/25 text-[11px]">
                                      HFC
                                    </span>
                                  ) : strVal.toUpperCase() === 'FIBRA' ? (
                                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/12 text-emerald-300 font-semibold border border-emerald-500/25 text-[11px]">
                                      Fibra
                                    </span>
                                  ) : (
                                    <span className="text-neutral-200">{strVal || '-'}</span>
                                  )}
                                </td>
                              );
                            }

                            if (isPhoto) {
                              const urls = extractPhotoUrls(rawVal);
                              return (
                                <td key={colKey} className="py-2.5 px-3 whitespace-nowrap">
                                  {urls.length === 0 ? (
                                    <span className="text-neutral-500">-</span>
                                  ) : (
                                    <div className="flex items-center gap-1.5">
                                      {urls.slice(0, 3).map((u, i) => (
                                        <img
                                          key={i}
                                          src={u}
                                          alt="Evidência"
                                          onClick={() => setPreviewPhotoUrl(u)}
                                          className="w-7 h-7 rounded object-cover border border-white/20 hover:scale-110 transition-transform cursor-pointer"
                                          title="Clique para ampliar foto"
                                        />
                                      ))}
                                      {urls.length > 3 && (
                                        <span className="text-[10px] font-bold text-neutral-400">
                                          +{urls.length - 3}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </td>
                              );
                            }

                            const strVal = Array.isArray(rawVal) ? rawVal.join(', ') : String(rawVal || '');
                            return (
                              <td
                                key={colKey}
                                className="py-2.5 px-3 whitespace-nowrap max-w-[240px] truncate text-neutral-200"
                                title={strVal}
                              >
                                {strVal.trim() || '-'}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="space-y-3 max-h-[58vh] overflow-y-auto pr-1">
                {filteredResponses.map((r) => {
                  const photoSections: { key: string; label: string; urls: string[] }[] = [];
                  const textSections: { key: string; label: string; value: string }[] = [];

                  Object.entries(r.answers).forEach(([k, v]) => {
                    if (k.endsWith('_other') || k === 'form_slug') return;
                    if (isPhotoField(v)) {
                      const urls = extractPhotoUrls(v);
                      if (urls.length > 0) {
                        photoSections.push({
                          key: k,
                          label: cleanLabel(k),
                          urls,
                        });
                      }
                    } else {
                      const valStr = Array.isArray(v) ? v.join(', ') : String(v || '');
                      if (valStr.trim()) {
                        textSections.push({
                          key: k,
                          label: cleanLabel(k),
                          value: valStr.trim(),
                        });
                      }
                    }
                  });

                  return (
                    <Card key={r.id} className="p-4 flex flex-col gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.06]">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-white/[0.06] border border-white/10 flex items-center justify-center text-xs font-bold text-white">
                            {(r.technician_name || 'T')[0].toUpperCase()}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h4 className="font-bold text-sm text-white">{r.technician_name || 'Técnico Anônimo'}</h4>
                              <span className="text-[10px] font-mono text-neutral-400">#{r.id}</span>
                            </div>
                            {r.technician_email && (
                              <p className="text-[11px] text-neutral-400">{r.technician_email}</p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <div className="flex items-center gap-1 text-[11px] text-neutral-400 px-2 py-1 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                            <Calendar className="w-3 h-3 text-red-400" />
                            <span>{formatSubmissionDate(r.submitted_at)}</span>
                          </div>

                          <button
                            type="button"
                            onClick={() => openEditResponse(r)}
                            className="h-7 px-2.5 rounded-lg bg-red-500/12 hover:bg-[#e20613] text-red-300 hover:text-white border border-red-500/25 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                            title="Editar resposta"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Editar</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => copyResponseSummary(r)}
                            className="h-7 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-[11px] font-medium text-neutral-300 hover:text-white flex items-center gap-1 transition-colors cursor-pointer"
                            title="Copiar dados desta resposta"
                          >
                            {copiedId === r.id ? (
                              <>
                                <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                                <span className="text-emerald-400">Copiado!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copiar</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {textSections.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {textSections.map(({ key, label, value }) => {
                            const isAddress = label.toLowerCase().includes('endereço') || label.toLowerCase().includes('rua');
                            const isWfc = label.toLowerCase().includes('wfc');
                            const isHfc = label.toLowerCase().includes('hfc');

                            return (
                              <div
                                key={key}
                                className={`p-2.5 rounded-xl border flex flex-col justify-between ${
                                  isWfc
                                    ? 'bg-amber-500/10 border-amber-500/25'
                                    : 'bg-white/[0.02] border-white/[0.06]'
                                } ${isAddress ? 'sm:col-span-2 lg:col-span-2' : ''}`}
                              >
                                <span
                                  className={`text-[10px] font-bold uppercase tracking-wider mb-1 flex items-center gap-1 ${
                                    isWfc ? 'text-amber-300' : 'text-neutral-400'
                                  }`}
                                >
                                  {isWfc ? <ShieldCheck className="w-3 h-3 text-amber-400" /> : null}
                                  {isAddress ? <MapPin className="w-3 h-3 text-sky-400" /> : null}
                                  {label}
                                </span>
                                <span className="text-xs font-semibold text-white break-words">
                                  {isHfc && value.toUpperCase() === 'HFC' ? (
                                    <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-300 border border-sky-500/25 text-[11px]">
                                      HFC
                                    </span>
                                  ) : isHfc && value.toUpperCase() === 'FIBRA' ? (
                                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 text-[11px]">
                                      Fibra
                                    </span>
                                  ) : (
                                    value
                                  )}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {photoSections.map((sec) => (
                        <div key={sec.key} className="pt-1">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-bold text-white flex items-center gap-1.5">
                              <Camera className="w-3.5 h-3.5 text-red-400" />
                              <span>{sec.label}</span>
                            </span>
                            <span className="text-[11px] text-neutral-400 font-medium">
                              {sec.urls.length} foto{sec.urls.length > 1 ? 's' : ''}
                            </span>
                          </div>

                          <AccordionGallery
                            images={sec.urls.map((url, uIdx) => ({
                              url,
                              title: `${sec.label} · Foto ${uIdx + 1}`,
                              subtitle: `${r.technician_name || 'Técnico'} — ${formatSubmissionDate(r.submitted_at)}`,
                              description: `Evidência registrada no formulário ${responsesModal?.title || 'Inspeção'}`,
                            }))}
                            height="h-56 sm:h-64"
                          />
                        </div>
                      ))}
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* MODAL DE EDIÇÃO DE RESPOSTA */}
      <Modal
        open={!!editingResponse}
        onClose={() => setEditingResponse(null)}
        title={`Editar Resposta #${editingResponse?.id || ''}`}
        maxWidth="max-w-2xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditingResponse(null)}>
              Cancelar
            </Button>
            <Button onClick={handleSaveResponse} disabled={isSavingResponse}>
              {isSavingResponse ? 'Salvando...' : 'Salvar Alterações'}
            </Button>
          </>
        }
      >
        {editResponseError && (
          <div className="mb-4">
            <StatusNotice type="error" message={editResponseError} onDismiss={() => setEditResponseError(null)} />
          </div>
        )}

        <div className="space-y-4 max-h-[65vh] overflow-y-auto pr-1">
          {showWfcHighlight && (
            <div className="p-4 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5 uppercase tracking-wide">
                  <ShieldCheck className="w-4 h-4 text-amber-400" />
                  Controle de WFC (Preenchimento interno)
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/25">
                  Uso Interno
                </span>
              </div>
              <Input
                value={String(
                  editAnswers['Número do WFC'] ||
                    editAnswers['Numero do WFC'] ||
                    editAnswers['Controle de WFC ( Preenchimento interno )'] ||
                    editAnswers['Controle de WFC'] ||
                    editAnswers['WFC'] ||
                    '',
                )}
                onChange={(e) =>
                  setEditAnswers((prev) => ({
                    ...prev,
                    'Número do WFC': e.target.value,
                    'Controle de WFC ( Preenchimento interno )': e.target.value,
                  }))
                }
                placeholder="Ex: WFC-2026-9842 / Aprovado / Em Análise"
                className="border-amber-500/35 focus:border-amber-400"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Nome do Técnico">
              <Input
                value={editTechName}
                onChange={(e) => setEditTechName(e.target.value)}
                placeholder="Nome completo do técnico"
              />
            </Field>

            <Field label="E-mail">
              <Input
                value={editTechEmail}
                onChange={(e) => setEditTechEmail(e.target.value)}
                placeholder="email@claro.com.br"
              />
            </Field>
          </div>

          {showHfcHighlight && (
            <Field label="Rede HFC ou Fibra">
              <SegmentedControl
                value={
                  String(editAnswers['Rede HFC ou Fibra'] || editAnswers['HFC ou Fibra'] || '').toUpperCase() === 'HFC'
                    ? 'HFC'
                    : String(editAnswers['Rede HFC ou Fibra'] || editAnswers['HFC ou Fibra'] || '').toUpperCase() === 'FIBRA'
                      ? 'Fibra'
                      : ''
                }
                onChange={(val) =>
                  setEditAnswers((prev) => ({
                    ...prev,
                    'Rede HFC ou Fibra': val,
                  }))
                }
                options={[
                  { id: 'HFC', label: 'HFC' },
                  { id: 'Fibra', label: 'Fibra' },
                ]}
              />
            </Field>
          )}

          {showNodeHighlight && (
            <Field label="Nome do Node ou rota de fibra">
              <Input
                value={String(
                  editAnswers['Nome do Node ou rota de fibra'] ||
                    editAnswers['Node'] ||
                    editAnswers['Rota de fibra'] ||
                    '',
                )}
                onChange={(e) =>
                  setEditAnswers((prev) => ({
                    ...prev,
                    'Nome do Node ou rota de fibra': e.target.value,
                  }))
                }
                placeholder="Ex: NODE-CG04 / ROTA-FIBRA-NORTE"
              />
            </Field>
          )}

          {showToaHighlight && (
            <Field label="Número task TOA">
              <Input
                value={String(
                  editAnswers['Número task TOA'] ||
                    editAnswers['numero task TOA'] ||
                    editAnswers['Task TOA'] ||
                    '',
                )}
                onChange={(e) =>
                  setEditAnswers((prev) => ({
                    ...prev,
                    'Número task TOA': e.target.value,
                  }))
                }
                placeholder="Ex: 84920412"
              />
            </Field>
          )}

          {Object.entries(editAnswers).map(([k, v]) => {
            if (
              k.endsWith('_other') ||
              k === 'form_slug' ||
              HIGHLIGHTED_KEYS_LOWER.has(k.toLowerCase())
            ) {
              return null;
            }

            if (isPhotoField(v)) {
              const urls = extractPhotoUrls(v);
              return (
                <div key={k} className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block mb-2">
                    {cleanLabel(k)} ({urls.length} fotos anexadas)
                  </span>
                  <div className="flex items-center gap-2 flex-wrap">
                    {urls.map((u, i) => (
                      <img
                        key={i}
                        src={u}
                        alt="Foto"
                        onClick={() => setPreviewPhotoUrl(u)}
                        className="w-12 h-12 rounded-lg object-cover border border-white/20 hover:scale-105 transition-transform cursor-pointer"
                        title="Ampliar foto"
                      />
                    ))}
                  </div>
                </div>
              );
            }

            return (
              <Field key={k} label={cleanLabel(k)}>
                <Input
                  value={Array.isArray(v) ? v.join(', ') : String(v || '')}
                  onChange={(e) =>
                    setEditAnswers((prev) => ({
                      ...prev,
                      [k]: e.target.value,
                    }))
                  }
                />
              </Field>
            );
          })}
        </div>
      </Modal>

      {/* MODAL LIGHTBOX DE FOTO EM TELA CHEIA */}
      {previewPhotoUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewPhotoUrl(null)}
        >
          <div
            className="relative max-w-4xl max-h-[90vh] bg-black/90 border border-white/20 rounded-2xl overflow-hidden p-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewPhotoUrl(null)}
              className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center border border-white/20 transition-colors z-10 cursor-pointer"
              title="Fechar"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={previewPhotoUrl}
              alt="Visualização de evidência"
              className="max-h-[82vh] w-auto mx-auto object-contain rounded-xl"
            />
            <div className="p-2 text-center">
              <a
                href={previewPhotoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-red-400 hover:underline inline-flex items-center gap-1 font-semibold"
              >
                Abrir imagem em alta resolução <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE IMPORTAÇÃO CSV */}
      <Modal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        title="Importar Respostas (CSV)"
        footer={
          <>
            <Button variant="ghost" onClick={() => setImportModalOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={submitImport} disabled={isImporting}>
              {isImporting ? 'Importando...' : 'Processar e Salvar'}
            </Button>
          </>
        }
      >
        {error && (
          <div className="mb-4">
            <StatusNotice type="error" message={error} onDismiss={() => setError(null)} />
          </div>
        )}
        <p className="text-xs text-neutral-400 mb-3">
          Cole abaixo os dados em formato CSV (com cabeçalho na primeira linha) exportados do Google Forms ou planilha de campo.
        </p>
        <Field label="Conteúdo CSV">
          <Textarea
            rows={8}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="Carimbo de data/hora,Endereço de e-mail,Nome do Técnico,Cidade..."
            className="font-mono text-xs"
          />
        </Field>
      </Modal>

      {/* MODAL DE EXPORTAÇÃO DE RESPOSTAS */}
      <Modal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        title="Exportar Respostas (CSV / Excel)"
        maxWidth="max-w-2xl"
        footer={
          <Button variant="ghost" onClick={() => setExportModalOpen(false)}>
            Fechar
          </Button>
        }
      >
        <div className="space-y-4">
          <p className="text-xs text-neutral-400">
            Selecione o formulário que deseja exportar. O arquivo será baixado em formato CSV estruturado com codificação UTF-8 BOM, pronto para abertura no Microsoft Excel.
          </p>
          <div className="divide-y divide-white/[0.08] rounded-xl border border-white/[0.08] bg-white/[0.02] overflow-hidden">
            {forms && forms.length > 0 ? (
              forms.map((f) => (
                <div
                  key={f.id}
                  className="p-4 flex items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <h4 className="text-sm font-bold text-white truncate">{f.title}</h4>
                    <p className="text-xs text-neutral-400 truncate">
                      {f.category} • /f/{f.slug}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    onClick={() => {
                      window.location.href = `/api/forms/${f.id}/responses/export`;
                    }}
                    className="shrink-0 text-xs"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Baixar CSV</span>
                  </Button>
                </div>
              ))
            ) : (
              <div className="p-8 text-center text-xs text-neutral-400">
                Nenhum formulário cadastrado no momento.
              </div>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
