import { useRef, useState } from 'react';
import { Camera, Loader2, Trash2, Upload, X, ZoomIn } from 'lucide-react';
import { api, ApiError } from '../api/client';

export interface TicketPhoto {
  id: number;
  url: string;
  filename: string;
  uploaded_by_name?: string;
  created_at?: string;
}

interface TicketPhotosSectionProps {
  source: 'grafana' | 'sgo';
  ticketId: number;
  photos: TicketPhoto[];
  onPhotosChange: (nextPhotos: TicketPhoto[]) => void;
}

const MAX_PHOTOS = 5;

export default function TicketPhotosSection({
  source,
  ticketId,
  photos,
  onPhotosChange,
}: TicketPhotosSectionProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [zoomPhoto, setZoomPhoto] = useState<TicketPhoto | null>(null);

  const safePhotos = Array.isArray(photos) ? photos : [];
  const remaining = Math.max(0, MAX_PHOTOS - safePhotos.length);

  async function handleSelectFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const selected = Array.from(fileList);
    if (remaining <= 0) {
      setErrorMsg(`Limite máximo de ${MAX_PHOTOS} fotos por card atingido.`);
      return;
    }
    const toUpload = selected.slice(0, remaining);
    setErrorMsg(
      selected.length > remaining
        ? `Apenas ${remaining} foto(s) foram selecionadas para respeitar o limite de ${MAX_PHOTOS} fotos por card.`
        : null,
    );

    setUploading(true);
    try {
      const fd = new FormData();
      for (const f of toUpload) {
        fd.append('photos', f);
      }
      const endpoint =
        source === 'grafana'
          ? `/api/grafana/tickets/${ticketId}/photos`
          : `/api/sgo/tickets/${ticketId}/photos`;
      const res = await api.postFormData<{ ok: boolean; photos: TicketPhoto[] }>(endpoint, fd, {
        timeoutMs: 120000,
      });
      if (Array.isArray(res?.photos)) {
        onPhotosChange(res.photos);
      }
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Falha ao anexar foto(s) ao card.');
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(photoId: number) {
    setDeletingId(photoId);
    setErrorMsg(null);
    try {
      const res = await api.delete<{ ok: boolean; photos: TicketPhoto[] }>(
        `/api/ticket-photos/${photoId}`,
      );
      if (Array.isArray(res?.photos)) {
        onPhotosChange(res.photos);
      } else {
        onPhotosChange(safePhotos.filter((p) => p.id !== photoId));
      }
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao remover foto.');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-3">
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          handleSelectFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          <Camera className="w-3.5 h-3.5 text-sky-400" />
          Fotos do Card ({safePhotos.length}/{MAX_PHOTOS})
        </span>

        <button
          type="button"
          disabled={uploading || remaining <= 0}
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          title={
            remaining > 0
              ? `Anexar até ${remaining} foto(s)`
              : `Limite de ${MAX_PHOTOS} fotos atingido`
          }
        >
          {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
          {uploading ? 'Enviando...' : remaining > 0 ? 'Anexar Fotos' : 'Limite 5/5'}
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          {errorMsg}
        </div>
      )}

      {safePhotos.length === 0 ? (
        <p className="text-xs text-slate-500 italic">
          Nenhuma foto anexada neste card (limite de até {MAX_PHOTOS} fotos).
        </p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
          {safePhotos.map((p) => (
            <div
              key={p.id}
              className="group relative rounded-xl overflow-hidden border border-white/10 bg-[#0d111a] aspect-square"
            >
              <img
                src={p.url}
                alt={p.filename}
                onClick={() => setZoomPhoto(p)}
                className="w-full h-full object-cover cursor-pointer group-hover:scale-105 transition-transform duration-200"
              />
              <button
                type="button"
                onClick={() => setZoomPhoto(p)}
                className="absolute bottom-1.5 left-1.5 p-1 rounded-md bg-black/65 text-white opacity-0 group-hover:opacity-100 transition cursor-pointer"
                title="Ampliar foto"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleDelete(p.id)}
                disabled={deletingId === p.id}
                className="absolute top-1.5 right-1.5 p-1 rounded-md bg-red-600/85 hover:bg-red-500 text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition cursor-pointer disabled:opacity-50"
                title="Remover foto"
              >
                {deletingId === p.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          ))}
        </div>
      )}

      {zoomPhoto && (
        <div
          className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setZoomPhoto(null)}
        >
          <div
            className="relative max-w-4xl max-h-[90vh] w-full flex flex-col items-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full flex items-center justify-between text-xs text-slate-300 px-1">
              <span className="truncate font-semibold">
                {zoomPhoto.filename}
                {zoomPhoto.uploaded_by_name ? ` · por ${zoomPhoto.uploaded_by_name}` : ''}
                {zoomPhoto.created_at ? ` (${zoomPhoto.created_at})` : ''}
              </span>
              <button
                type="button"
                onClick={() => setZoomPhoto(null)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={zoomPhoto.url}
              alt={zoomPhoto.filename}
              className="max-h-[82vh] max-w-full rounded-xl border border-white/15 object-contain bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
}
