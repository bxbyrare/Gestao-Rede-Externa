import { useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
  Download,
  ExternalLink,
  FolderOpen,
  FolderPlus,
  Home,
  MessageCircle,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
  Upload,
  MapPin,
  FileText,
  RefreshCw,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { Project, ProjectFolder } from '../api/types';
import { Button, Card, Field, Input, PageHeader, SegmentedControl, StatusNotice, Textarea } from '../components/ui';
import Modal from '../components/Modal';
import { hasPermission, useAuth } from '../state/AuthContext';

function formatBytes(bytes: number): string {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

interface Crumb {
  id: number | null;
  name: string;
}

function sortFoldersByLeadingNumber(folders: ProjectFolder[]): ProjectFolder[] {
  return [...folders].sort((a, b) => {
    const na = parseInt(a.name.match(/^\d+/)?.[0] ?? '', 10);
    const nb = parseInt(b.name.match(/^\d+/)?.[0] ?? '', 10);
    if (!isNaN(na) && !isNaN(nb)) return na - nb;
    if (!isNaN(na)) return -1;
    if (!isNaN(nb)) return 1;
    return a.name.localeCompare(b.name);
  });
}

function getProjectFiles(p: Project): { name: string; url: string; type: string }[] {
  const list: { name: string; url: string; type: string }[] = [];
  if (p.kmz_path) {
    p.kmz_path.split(';').forEach((path) => {
      const clean = path.trim();
      if (clean) {
        list.push({
          name: clean.split('/').pop() || clean,
          url: `/uploads/${clean}`,
          type: 'KMZ/KML',
        });
      }
    });
  }
  if (p.pdf_path) {
    p.pdf_path.split(';').forEach((path) => {
      const clean = path.trim();
      if (clean) {
        list.push({
          name: clean.split('/').pop() || clean,
          url: `/uploads/${clean}`,
          type: 'Documento / PDF',
        });
      }
    });
  }
  return list;
}

function shareProjectWhatsapp(p: Project) {
  const publicUrl = `${window.location.origin}/p/project/${p.id}`;
  const text = `*PROJETO DE REDE:* ${p.name}${p.area ? `\n*Área:* ${p.area}` : ''}${p.description ? `\n*Descrição:* ${p.description}` : ''}\n\n*Acesse o projeto e baixe os arquivos aqui:* ${publicUrl}`;
  const zapUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
  window.open(zapUrl, '_blank', 'noopener,noreferrer');
}

function FileDropzone({
  id,
  label,
  helper,
  accept,
  files,
  onAddFiles,
  onRemoveFile,
  accent = 'neutral',
}: {
  id: string;
  label: string;
  helper: string;
  accept?: string;
  files: File[];
  onAddFiles: (incoming: File[]) => void;
  onRemoveFile: (index: number) => void;
  accent?: 'red' | 'sky' | 'neutral';
}) {
  const iconColor = accent === 'red' ? 'text-red-400' : accent === 'sky' ? 'text-sky-400' : 'text-neutral-300';

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-white flex items-center gap-1.5">
          {accent === 'red' ? (
            <MapPin className={`w-3.5 h-3.5 ${iconColor}`} />
          ) : (
            <FileText className={`w-3.5 h-3.5 ${iconColor}`} />
          )}
          <span>{label}</span>
        </span>
        {files.length > 0 && (
          <span className="text-[11px] text-neutral-400 font-mono">{files.length} selecionado(s)</span>
        )}
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (e.dataTransfer.files) {
            const dropped = Array.from(e.dataTransfer.files);
            if (dropped.length > 0) onAddFiles(dropped);
          }
        }}
        className="border border-dashed border-white/15 hover:border-white/30 rounded-xl p-4 text-center transition-colors bg-white/[0.02]"
      >
        <input
          type="file"
          id={id}
          multiple
          accept={accept}
          onChange={(e) => {
            if (e.target.files) {
              onAddFiles(Array.from(e.target.files));
              e.target.value = '';
            }
          }}
          className="hidden"
        />
        <label htmlFor={id} className="cursor-pointer flex flex-col items-center gap-1.5">
          <Upload className={`w-5 h-5 ${iconColor}`} />
          <span className="text-xs font-semibold text-white">Clique para selecionar ou arraste aqui</span>
          <span className="text-[11px] text-neutral-500">{helper}</span>
        </label>
      </div>

      {files.length > 0 && (
        <div className="space-y-1.5 max-h-36 overflow-y-auto">
          {files.map((file, idx) => {
            const isMap = file.name.toLowerCase().endsWith('.kmz') || file.name.toLowerCase().endsWith('.kml');
            return (
              <div
                key={`${file.name}-${idx}`}
                className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-white/[0.04] border border-white/10 text-xs"
              >
                <div className="flex items-center gap-2 truncate min-w-0">
                  {isMap ? (
                    <MapPin className="w-3.5 h-3.5 text-red-400 shrink-0" />
                  ) : (
                    <FileText className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  )}
                  <span className="text-white truncate font-medium">{file.name}</span>
                  <span className="text-neutral-500 text-[10px] font-mono shrink-0">
                    ({formatBytes(file.size)})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveFile(idx)}
                  aria-label="Remover arquivo"
                  className="p-1 text-neutral-400 hover:text-red-400 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const emptyProjectForm = { name: '', description: '', area: '' };

export default function ProjectsPage() {
  const { user } = useAuth();
  const canCreate = hasPermission(user, 'projetos.create');
  const canEdit = hasPermission(user, 'projetos.edit');
  const canDelete = hasPermission(user, 'projetos.delete');
  const [crumbs, setCrumbs] = useState<Crumb[]>([{ id: null, name: 'Projetos' }]);
  const [folders, setFolders] = useState<ProjectFolder[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [search, setSearch] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [editingFolder, setEditingFolder] = useState<ProjectFolder | null>(null);

  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [downloadProjectModal, setDownloadProjectModal] = useState<Project | null>(null);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [projectForm, setProjectForm] = useState(emptyProjectForm);
  const [kmzFiles, setKmzFiles] = useState<File[]>([]);
  const [pdfFiles, setPdfFiles] = useState<File[]>([]);

  const [quickUploadProject, setQuickUploadProject] = useState<Project | null>(null);
  const [quickFiles, setQuickFiles] = useState<File[]>([]);
  const [isQuickUploading, setIsQuickUploading] = useState(false);
  const [quickUploadError, setQuickUploadError] = useState<string | null>(null);
  const [quickUploadSuccess, setQuickUploadSuccess] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const currentFolderId = crumbs[crumbs.length - 1].id;

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  function load(folderId: number | null, query: string = debouncedSearch) {
    setLoading(true);
    const params: Record<string, any> = {};
    if (query) {
      params.search = query;
    } else if (folderId !== null) {
      params.parent_id = folderId;
    }
    api
      .get<{ folders: ProjectFolder[]; projects: Project[] }>('/api/folders', params)
      .then((res) => {
        setFolders(sortFoldersByLeadingNumber(res.folders));
        setProjects(res.projects);
      })
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load(currentFolderId, debouncedSearch);
  }, [currentFolderId, debouncedSearch]);

  function enterFolder(folder: ProjectFolder) {
    if (debouncedSearch) {
      setSearch('');
      setDebouncedSearch('');
      setCrumbs([{ id: null, name: 'Projetos' }, { id: folder.id, name: folder.name }]);
    } else {
      setCrumbs((c) => [...c, { id: folder.id, name: folder.name }]);
    }
  }

  function goToCrumb(idx: number) {
    if (debouncedSearch) {
      setSearch('');
      setDebouncedSearch('');
    }
    setCrumbs((c) => c.slice(0, idx + 1));
  }

  function openCreateFolder() {
    setEditingFolder(null);
    setFolderName('');
    setError(null);
    setFolderModalOpen(true);
  }

  function openRenameFolder(f: ProjectFolder) {
    setEditingFolder(f);
    setFolderName(f.name);
    setError(null);
    setFolderModalOpen(true);
  }

  async function submitFolder() {
    if (!folderName.trim()) {
      setError('Nome da pasta é obrigatório.');
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      if (editingFolder) await api.put(`/api/folders/${editingFolder.id}`, { name: folderName });
      else await api.post('/api/folders', { name: folderName, parent_id: currentFolderId });
      setFolderModalOpen(false);
      load(currentFolderId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao salvar.');
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteFolder(f: ProjectFolder) {
    if (!confirm(`Excluir a pasta "${f.name}"? Isso não pode ser desfeito.`)) return;
    await api.delete(`/api/folders/${f.id}`);
    load(currentFolderId);
  }

  function openCreateProject() {
    setEditingProject(null);
    setProjectForm(emptyProjectForm);
    setKmzFiles([]);
    setPdfFiles([]);
    setError(null);
    setProjectModalOpen(true);
  }

  function openEditProject(p: Project) {
    setEditingProject(p);
    setProjectForm({ name: p.name, description: p.description || '', area: p.area || '' });
    setKmzFiles([]);
    setPdfFiles([]);
    setError(null);
    setProjectModalOpen(true);
  }

  async function submitProject() {
    if (!projectForm.name.trim()) {
      setError('Nome do projeto é obrigatório.');
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      const fd = new FormData();
      fd.append('name', projectForm.name);
      fd.append('description', projectForm.description);
      fd.append('area', projectForm.area);
      if (!editingProject) fd.append('folder_id', currentFolderId === null ? '' : String(currentFolderId));
      kmzFiles.forEach((f) => fd.append('kmz_file', f));
      pdfFiles.forEach((f) => fd.append('pdf_file', f));
      if (editingProject) await api.putFormData(`/api/projects/${editingProject.id}`, fd);
      else await api.postFormData('/api/projects', fd);
      setProjectModalOpen(false);
      load(currentFolderId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao salvar.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleQuickUpload() {
    if (!quickUploadProject || quickFiles.length === 0) return;
    setIsQuickUploading(true);
    setQuickUploadError(null);
    setQuickUploadSuccess(null);
    try {
      const fd = new FormData();
      quickFiles.forEach((f) => fd.append('files', f));
      const res = await api.postFormData<{ success: boolean; message: string }>(
        `/api/projects/${quickUploadProject.id}/upload`,
        fd,
      );
      setQuickUploadSuccess(res.message);
      load(currentFolderId);
      setTimeout(() => {
        setQuickUploadProject(null);
        setQuickFiles([]);
        setQuickUploadSuccess(null);
      }, 1600);
    } catch (err: any) {
      setQuickUploadError(err.message || 'Erro ao anexar arquivo(s).');
    } finally {
      setIsQuickUploading(false);
    }
  }

  async function deleteProject(p: Project) {
    if (!confirm(`Excluir o projeto "${p.name}"?`)) return;
    await api.delete(`/api/projects/${p.id}`);
    load(currentFolderId);
  }

  const attachmentCount = useMemo(
    () => (p: Project) => {
      const kmz = p.kmz_path ? p.kmz_path.split(';').length : 0;
      const pdf = p.pdf_path ? p.pdf_path.split(';').length : 0;
      return kmz + pdf;
    },
    [],
  );

  const filteredFolders = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return folders;
    return folders.filter((f) => f.name.toLowerCase().includes(q));
  }, [folders, search]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (areaFilter && !(p.area || '').toLowerCase().includes(areaFilter.toLowerCase())) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (p.area || '').toLowerCase().includes(q)
      );
    });
  }, [projects, search, areaFilter]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Projetos"
        subtitle="Projetos de rede externa organizados em pastas"
        actions={
          canCreate ? (
            <div className="flex gap-2">
              <Button variant="outline" onClick={openCreateFolder}>
                <FolderPlus className="w-4 h-4" /> Nova Pasta
              </Button>
              <Button onClick={openCreateProject}>
                <Plus className="w-4 h-4" /> Novo Projeto
              </Button>
            </div>
          ) : undefined
        }
      />

      {notice && (
        <StatusNotice
          type={notice.type}
          message={notice.message}
          onDismiss={() => setNotice(null)}
        />
      )}

      <Card className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400 pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar pastas ou projetos em todo o sistema..."
            className="pl-10 pr-9"
          />
          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setDebouncedSearch('');
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white transition-colors cursor-pointer"
              title="Limpar busca"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {debouncedSearch && (
            <span className="text-xs bg-sky-500/12 text-sky-300 border border-sky-500/25 px-3 py-1 rounded-xl font-medium">
              Buscando &ldquo;{debouncedSearch}&rdquo;
            </span>
          )}
          <SegmentedControl
            value={areaFilter}
            onChange={setAreaFilter}
            options={[
              { id: '', label: 'Todas as Áreas' },
              { id: 'Capital', label: 'Capital' },
              { id: 'Interior', label: 'Interior' },
            ]}
          />
        </div>
      </Card>

      {!debouncedSearch && (
        <div className="flex items-center gap-1.5 text-sm flex-wrap">
          {crumbs.map((c, idx) => (
            <span key={idx} className="flex items-center gap-1.5">
              {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-neutral-500" />}
              <button
                type="button"
                onClick={() => goToCrumb(idx)}
                className={`flex items-center gap-1 hover:text-white transition-colors cursor-pointer ${
                  idx === crumbs.length - 1 ? 'font-bold text-white' : 'text-neutral-400'
                }`}
              >
                {idx === 0 && <Home className="w-3.5 h-3.5" />} {c.name}
              </button>
            </span>
          ))}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-neutral-400">Carregando...</p>
      ) : filteredFolders.length === 0 && filteredProjects.length === 0 ? (
        <Card className="p-10 text-center text-sm text-neutral-400">
          {search ? 'Nenhum projeto ou pasta encontrado para essa busca.' : 'Pasta vazia.'}
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredFolders.map((f) => (
            <Card key={`f-${f.id}`} className="p-4 flex items-center gap-3.5 group hover:border-white/20 transition-colors">
              <button
                type="button"
                onClick={() => enterFolder(f)}
                className="flex items-center gap-3.5 flex-1 min-w-0 text-left cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-sky-500/12 border border-sky-500/25 flex items-center justify-center shrink-0">
                  <FolderOpen className="w-5 h-5 text-sky-400" />
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-white truncate">{f.name}</div>
                  <div className="text-[11px] text-neutral-400 mt-0.5">
                    {f.folder_count} pasta(s) · {f.file_count} projeto(s)
                  </div>
                </div>
              </button>
              {(canEdit || canDelete) && (
                <div className="flex items-center gap-1 opacity-65 sm:opacity-35 sm:group-hover:opacity-100 transition-opacity shrink-0">
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => openRenameFolder(f)}
                      aria-label="Renomear pasta"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => deleteFolder(f)}
                      aria-label="Excluir pasta"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-red-400 hover:bg-red-500/12 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </Card>
          ))}

          {filteredProjects.map((p) => {
            const totalFiles = attachmentCount(p);
            return (
              <Card key={`p-${p.id}`} className="p-4 flex flex-col gap-2.5">
                <div className="flex items-start justify-between gap-2">
                  <h4 className="font-semibold text-sm leading-snug text-white">{p.name}</h4>
                  {p.area && (
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-white/[0.05] border border-white/10 text-neutral-300 shrink-0">
                      {p.area}
                    </span>
                  )}
                </div>

                {p.description && <p className="text-xs text-neutral-400 line-clamp-2">{p.description}</p>}

                <div className="flex items-center gap-1.5 text-[11px] text-neutral-500">
                  <Paperclip className="w-3 h-3" /> {totalFiles} anexo(s)
                </div>

                <div className="flex items-center justify-between gap-1.5 mt-auto pt-2.5 border-t border-white/[0.06] flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        const files = getProjectFiles(p);
                        if (files.length === 0) {
                          setNotice({ type: 'info', message: 'Nenhum arquivo anexado a este projeto.' });
                          return;
                        }
                        if (files.length === 1) {
                          window.open(files[0].url, '_blank', 'noopener,noreferrer');
                          return;
                        }
                        setDownloadProjectModal(p);
                      }}
                      title={totalFiles > 0 ? 'Baixar arquivos' : 'Sem anexos'}
                      disabled={totalFiles === 0}
                      className={`h-8 px-2.5 rounded-lg border flex items-center gap-1.5 text-xs font-semibold transition-colors ${
                        totalFiles > 0
                          ? 'bg-sky-500/10 border-sky-500/25 text-sky-300 hover:bg-sky-500/20 cursor-pointer'
                          : 'bg-white/[0.02] border-white/[0.06] text-neutral-500 opacity-45 cursor-not-allowed'
                      }`}
                    >
                      <Download className="w-3.5 h-3.5" /> Baixar
                    </button>

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setQuickUploadProject(p);
                          setQuickFiles([]);
                          setQuickUploadError(null);
                          setQuickUploadSuccess(null);
                        }}
                        title="Anexar arquivos neste projeto"
                        className="h-8 px-2.5 rounded-lg bg-white/[0.04] border border-white/10 text-neutral-200 hover:bg-white/[0.08] transition-colors flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" /> Anexar
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => shareProjectWhatsapp(p)}
                      title="Compartilhar via WhatsApp"
                      className="h-8 px-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 hover:bg-emerald-500/20 transition-colors flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <a
                      href={`/p/project/${p.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Abrir página pública"
                      aria-label="Abrir página pública"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-white hover:bg-white/[0.08] transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openEditProject(p)}
                        aria-label="Editar projeto"
                        title="Editar projeto"
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => deleteProject(p)}
                        aria-label="Excluir projeto"
                        title="Excluir projeto"
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-red-400 hover:bg-red-500/12 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal Baixar Arquivos */}
      <Modal
        open={!!downloadProjectModal}
        onClose={() => setDownloadProjectModal(null)}
        title={downloadProjectModal ? `Arquivos: ${downloadProjectModal.name}` : 'Baixar Arquivos'}
        footer={
          <Button variant="ghost" onClick={() => setDownloadProjectModal(null)}>
            Fechar
          </Button>
        }
      >
        {downloadProjectModal && (
          <div className="space-y-2.5">
            <p className="text-xs text-neutral-400 mb-3">Selecione o arquivo que deseja baixar:</p>
            {getProjectFiles(downloadProjectModal).map((file, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/10 gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate text-white">{file.name}</div>
                  <div className="text-[11px] text-neutral-400">{file.type}</div>
                </div>
                <a
                  href={file.url}
                  download={file.name}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-8 px-3 rounded-lg bg-red-500/12 border border-red-500/25 text-red-300 text-xs font-semibold flex items-center gap-1.5 hover:bg-[#e20613] hover:text-white transition-colors shrink-0"
                >
                  <Download className="w-3.5 h-3.5" /> Baixar
                </a>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Modal Pasta */}
      <Modal
        open={folderModalOpen}
        onClose={() => setFolderModalOpen(false)}
        title={editingFolder ? 'Renomear Pasta' : 'Nova Pasta'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setFolderModalOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={submitFolder} disabled={isSaving}>
              {isSaving ? 'Salvando...' : 'Salvar'}
            </Button>
          </>
        }
      >
        {error && (
          <div className="mb-4">
            <StatusNotice type="error" message={error} onDismiss={() => setError(null)} />
          </div>
        )}
        <Field label="Nome da Pasta">
          <Input value={folderName} onChange={(e) => setFolderName(e.target.value)} />
        </Field>
      </Modal>

      {/* Modal Criar / Editar Projeto */}
      <Modal
        open={projectModalOpen}
        onClose={() => setProjectModalOpen(false)}
        title={editingProject ? 'Editar Projeto' : 'Novo Projeto'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setProjectModalOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={submitProject} disabled={isSaving}>
              {isSaving ? 'Salvando...' : 'Salvar Projeto'}
            </Button>
          </>
        }
      >
        {error && (
          <div className="mb-4">
            <StatusNotice type="error" message={error} onDismiss={() => setError(null)} />
          </div>
        )}
        <Field label="Nome">
          <Input value={projectForm.name} onChange={(e) => setProjectForm((f) => ({ ...f, name: e.target.value }))} />
        </Field>
        <Field label="Área">
          <Input value={projectForm.area} onChange={(e) => setProjectForm((f) => ({ ...f, area: e.target.value }))} />
        </Field>
        <Field label="Descrição">
          <Textarea
            rows={3}
            value={projectForm.description}
            onChange={(e) => setProjectForm((f) => ({ ...f, description: e.target.value }))}
          />
        </Field>

        <div className="space-y-4">
          <FileDropzone
            id="kmz-upload-input"
            label="Mapas de Rede (.kmz, .kml, .csv)"
            helper="Aceita arquivos KMZ, KML e CSV"
            accept=".kmz,.kml,.csv"
            files={kmzFiles}
            accent="red"
            onAddFiles={(incoming) => {
              const valid = incoming.filter((f) => {
                const ext = f.name.toLowerCase();
                return ext.endsWith('.kmz') || ext.endsWith('.kml') || ext.endsWith('.csv');
              });
              if (valid.length > 0) setKmzFiles((prev) => [...prev, ...valid]);
            }}
            onRemoveFile={(idx) => setKmzFiles((prev) => prev.filter((_, i) => i !== idx))}
          />

          <FileDropzone
            id="pdf-upload-input"
            label="Documentos e Anexos (PDF, Planilhas, Imagens)"
            helper="PDF, Excel (.xlsx), Word (.docx), Imagens e ZIP"
            accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.zip,.txt"
            files={pdfFiles}
            accent="sky"
            onAddFiles={(incoming) => setPdfFiles((prev) => [...prev, ...incoming])}
            onRemoveFile={(idx) => setPdfFiles((prev) => prev.filter((_, i) => i !== idx))}
          />

          {editingProject && (editingProject.kmz_path || editingProject.pdf_path) && (
            <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
              <div className="text-xs font-bold text-white flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Paperclip className="w-3.5 h-3.5 text-amber-400" />
                  <span>Anexos já salvos neste projeto:</span>
                </span>
                <span className="text-[11px] text-neutral-400">{attachmentCount(editingProject)} arquivo(s)</span>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {getProjectFiles(editingProject).map((f, i) => (
                  <a
                    key={i}
                    href={f.url}
                    download={f.name}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs text-neutral-200 flex items-center gap-1.5 transition-colors"
                  >
                    <Download className="w-3 h-3 text-sky-400" />
                    <span className="truncate max-w-[160px]">{f.name}</span>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* Modal Upload Rápido */}
      <Modal
        open={Boolean(quickUploadProject)}
        onClose={() => {
          if (!isQuickUploading) {
            setQuickUploadProject(null);
            setQuickFiles([]);
            setQuickUploadError(null);
            setQuickUploadSuccess(null);
          }
        }}
        title={`Carregar Arquivo: ${quickUploadProject?.name || ''}`}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setQuickUploadProject(null);
                setQuickFiles([]);
                setQuickUploadError(null);
                setQuickUploadSuccess(null);
              }}
              disabled={isQuickUploading}
            >
              Cancelar
            </Button>
            <Button onClick={handleQuickUpload} disabled={isQuickUploading || quickFiles.length === 0}>
              {isQuickUploading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Enviando...</span>
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  <span>Enviar Arquivos ({quickFiles.length})</span>
                </>
              )}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-xs text-neutral-400">
            Adicione novos mapas ou documentos a este projeto. Eles ficarão disponíveis imediatamente para download e consulta técnica.
          </p>

          <FileDropzone
            id="quick-project-upload-input"
            label="Anexos do Projeto"
            helper="Suporta Mapas (.kmz, .kml), Documentos (.pdf, .xlsx, .docx) e Imagens"
            files={quickFiles}
            accent="red"
            onAddFiles={(incoming) => setQuickFiles((prev) => [...prev, ...incoming])}
            onRemoveFile={(idx) => setQuickFiles((prev) => prev.filter((_, i) => i !== idx))}
          />

          {quickUploadError && (
            <StatusNotice type="error" message={quickUploadError} onDismiss={() => setQuickUploadError(null)} />
          )}

          {quickUploadSuccess && (
            <StatusNotice type="success" message={quickUploadSuccess} />
          )}
        </div>
      </Modal>
    </div>
  );
}
