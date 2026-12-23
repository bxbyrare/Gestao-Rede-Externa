import { useState, useEffect, type FormEvent } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Loader2,
  Camera,
  X,
  FileText,
  User,
  AlertCircle,
  ArrowRight,
  Sun,
  Moon,
  Image as ImageIcon,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useAuth } from '../state/AuthContext';
import { formatPersonName } from '../utils/formatName';

interface Question {
  title: string;
  type: 'text' | 'textarea' | 'radio' | 'select' | 'checkbox' | 'date' | 'time' | 'scale' | 'file';
  options?: string[];
  required?: boolean;
  hint?: string;
}

interface FormDetail {
  id: number;
  title: string;
  slug: string;
  category: string;
  description: string | null;
  link?: string | null;
  questions: Question[];
}

export default function FormResponderPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState<FormDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [technicianName, setTechnicianName] = useState('');
  const [technicianPhone, setTechnicianPhone] = useState('');
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [files, setFiles] = useState<Record<string, File>>({});
  const [filePreviews, setFilePreviews] = useState<Record<string, string>>({});

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [protocol, setProtocol] = useState('');

  const isInspectionSlug = Boolean(
    slug?.toLowerCase().includes('inspecao') ||
    slug?.toLowerCase().includes('vistoria'),
  );
  const [isLightMode, setIsLightMode] = useState<boolean>(() => isInspectionSlug);

  useEffect(() => {
    if (
      slug?.toLowerCase().includes('inspecao') ||
      slug?.toLowerCase().includes('vistoria') ||
      form?.title?.toLowerCase().includes('inspeção') ||
      form?.title?.toLowerCase().includes('inspecao') ||
      form?.title?.toLowerCase().includes('vistoria')
    ) {
      setIsLightMode(true);
    }
  }, [slug, form?.title]);

  useEffect(() => {
    if (user) {
      if (user.name) setTechnicianName(formatPersonName(user.name));
      else if (user.username) setTechnicianName(formatPersonName(user.username));
      if (user.phone) setTechnicianPhone(user.phone);
    }
  }, [user]);

  useEffect(() => {
    if (!slug) return;
    setIsLoading(true);
    setError(null);

    api
      .get<FormDetail>(`/api/public/forms/${encodeURIComponent(slug)}`)
      .then((data) => {
        setForm(data);
        const initialAnswers: Record<string, any> = {};
        (data.questions || []).forEach((q) => {
          if (q.type === 'checkbox') {
            initialAnswers[q.title] = [];
          } else {
            initialAnswers[q.title] = '';
          }
        });
        setAnswers(initialAnswers);
      })
      .catch((err) => {
        setError(err instanceof ApiError ? err.message : 'Formulário não encontrado ou inativo.');
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [slug]);

  function handleAnswerChange(title: string, value: any) {
    setAnswers((prev) => ({ ...prev, [title]: value }));
  }

  function handleCheckboxToggle(title: string, option: string) {
    setAnswers((prev) => {
      const currentList: string[] = Array.isArray(prev[title]) ? prev[title] : [];
      if (currentList.includes(option)) {
        return { ...prev, [title]: currentList.filter((item) => item !== option) };
      }
      return { ...prev, [title]: [...currentList, option] };
    });
  }

  function handleFileSelect(title: string, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setFiles((prev) => ({ ...prev, [title]: file }));

    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => {
        setFilePreviews((prev) => ({ ...prev, [title]: reader.result as string }));
      };
      reader.readAsDataURL(file);
    } else {
      setFilePreviews((prev) => ({ ...prev, [title]: '' }));
    }
  }

  function handleRemoveFile(title: string) {
    setFiles((prev) => {
      const next = { ...prev };
      delete next[title];
      return next;
    });
    setFilePreviews((prev) => {
      const next = { ...prev };
      delete next[title];
      return next;
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!technicianName.trim()) {
      setError('Por favor, informe seu nome ou identificação de técnico.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (form?.questions) {
      for (const q of form.questions) {
        if (q.required) {
          if (q.type === 'file') {
            if (!files[q.title]) {
              setError(`O campo "${q.title}" é obrigatório (anexe uma foto ou documento).`);
              window.scrollTo({ top: 0, behavior: 'smooth' });
              return;
            }
          } else if (q.type === 'checkbox') {
            const list = answers[q.title];
            if (!list || !Array.isArray(list) || list.length === 0) {
              setError(`Selecione ao menos uma opção em "${q.title}".`);
              window.scrollTo({ top: 0, behavior: 'smooth' });
              return;
            }
          } else {
            const val = answers[q.title];
            if (!val || String(val).trim() === '') {
              setError(`Por favor, responda o campo obrigatório "${q.title}".`);
              window.scrollTo({ top: 0, behavior: 'smooth' });
              return;
            }
          }
        }
      }
    }

    setIsSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('t\u00e9cnico', technicianName.trim());
      formData.append('telefone', technicianPhone.trim());

      Object.entries(answers).forEach(([key, val]) => {
        if (Array.isArray(val)) {
          val.forEach((item) => formData.append(key, item));
        } else {
          formData.append(key, String(val ?? ''));
        }
      });

      Object.entries(files).forEach(([key, file]) => {
        formData.append(key, file);
      });

      await api.postFormData(`/api/public/forms/${encodeURIComponent(slug || '')}/submit`, formData);

      const now = new Date();
      const code = Math.floor(1000 + Math.random() * 9000);
      const prot = `GRE-${now.getFullYear()}${(now.getMonth() + 1).toString().padStart(2, '0')}${now.getDate().toString().padStart(2, '0')}-${code}`;
      setProtocol(prot);
      setSubmitSuccess(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Erro ao enviar respostas. Verifique sua conexão e tente novamente.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  // Design tokens for Light (Modo Sol/Campo) vs Dark Mode
  const bgMain = isLightMode ? 'bg-[#F4F6F9] text-slate-900' : 'bg-[#06080D] text-white';
  const cardSurface = isLightMode
    ? 'rounded-2xl p-6 sm:p-7 bg-white border border-slate-200 shadow-sm'
    : 'rounded-2xl p-6 sm:p-7 bg-[#090C13] border border-white/[0.08]';
  const subCardSurface = isLightMode
    ? 'rounded-xl p-5 sm:p-6 bg-white border border-slate-200 shadow-sm'
    : 'rounded-xl p-5 sm:p-6 bg-[#090C13] border border-white/[0.08]';
  const textHeading = isLightMode ? 'text-slate-900' : 'text-white';
  const textMuted = isLightMode ? 'text-slate-500' : 'text-neutral-400';
  const inputStyle = isLightMode
    ? 'w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#e20613] outline-none transition-colors'
    : 'w-full h-11 px-3.5 rounded-xl bg-white/[0.03] border border-white/10 text-sm text-white placeholder:text-neutral-500 focus:border-white/35 focus:bg-white/[0.05] transition-colors outline-none';
  const textareaStyle = isLightMode
    ? 'w-full p-3.5 rounded-xl bg-slate-50 border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#e20613] outline-none resize-y transition-colors'
    : 'w-full p-3.5 rounded-xl bg-white/[0.03] border border-white/10 text-sm text-white placeholder:text-neutral-500 focus:border-white/35 focus:bg-white/[0.05] transition-colors outline-none resize-y';
  const selectStyle = isLightMode
    ? 'w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-300 text-sm text-slate-900 focus:bg-white focus:border-[#e20613] outline-none transition-colors cursor-pointer'
    : 'w-full h-11 px-3.5 rounded-xl bg-white/[0.03] border border-white/10 text-sm text-white focus:border-white/35 transition-colors outline-none cursor-pointer';
  const optionSelectClass = isLightMode ? 'bg-white text-slate-900' : 'bg-[#090C13] text-white';

  if (isLoading) {
    return (
      <div className={`min-h-screen flex items-center justify-center ${bgMain} transition-colors`}>
        <div className={`flex flex-col items-center gap-3 text-xs ${textMuted}`}>
          <Loader2 className="w-7 h-7 animate-spin text-[#e20613]" />
          <span>Carregando formulário Claro Gestão...</span>
        </div>
      </div>
    );
  }

  if (error && !form) {
    return (
      <div className={`min-h-screen flex items-center justify-center p-4 ${bgMain} transition-colors`}>
        <div className={`w-full max-w-md ${cardSurface} text-center space-y-4`}>
          <div className={`w-12 h-12 rounded-xl border flex items-center justify-center mx-auto ${
            isLightMode ? 'bg-red-50 border-red-200 text-red-600' : 'bg-red-500/12 border-red-500/25 text-red-400'
          }`}>
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className={`text-lg font-bold ${textHeading}`}>Formulário Indisponível</h2>
          <p className={`text-xs leading-relaxed ${textMuted}`}>{error}</p>
          <button
            type="button"
            onClick={() => navigate('/')}
            className={`px-5 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              isLightMode
                ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300'
                : 'bg-white/[0.08] hover:bg-white/[0.14] text-white border border-white/10'
            }`}
          >
            Voltar ao Início
          </button>
        </div>
      </div>
    );
  }

  if (form && (!form.questions || form.questions.length === 0)) {
    return (
      <div className={`min-h-screen flex items-center justify-center p-4 ${bgMain} transition-colors`}>
        <div className={`w-full max-w-lg ${cardSurface} text-center space-y-4`}>
          <div className={`w-12 h-12 rounded-xl border flex items-center justify-center mx-auto ${
            isLightMode ? 'bg-sky-50 border-sky-200 text-sky-600' : 'bg-sky-500/12 border-sky-500/25 text-sky-400'
          }`}>
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <span className={`text-[10px] font-mono uppercase tracking-[0.15em] px-2.5 py-1 rounded-full border ${
              isLightMode
                ? 'bg-slate-100 text-slate-700 border-slate-200'
                : 'bg-white/[0.05] text-neutral-300 border-white/10'
            }`}>
              {form.category || 'Formulário'}
            </span>
            <h1 className={`text-xl font-bold tracking-tight mt-3 ${textHeading}`}>
              {form.title}
            </h1>
            <p className={`text-xs mt-2 leading-relaxed ${textMuted}`}>
              {form.description || 'Formulário nativo em configuração. Adicione as perguntas no painel de gestão para habilitar o envio de respostas.'}
            </p>
          </div>
          <div className={`pt-3 border-t ${isLightMode ? 'border-slate-200' : 'border-white/[0.08]'}`}>
            <button
              type="button"
              onClick={() => navigate('/')}
              className={`text-xs transition-colors cursor-pointer ${
                isLightMode ? 'text-slate-500 hover:text-slate-900' : 'text-neutral-400 hover:text-white'
              }`}
            >
              Voltar ao Sistema Claro Gestão
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen ${bgMain} p-4 sm:p-8 selection:bg-red-500/30 transition-colors duration-200`}>
      <main className="max-w-3xl mx-auto space-y-5 pt-2 pb-16">
        <header className={`flex flex-wrap items-center justify-between gap-3 border-b pb-4 transition-colors ${isLightMode ? 'border-slate-200' : 'border-white/[0.08]'}`}>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full p-1 bg-[#e20613] flex items-center justify-center shrink-0">
              <img src="/claro-icon.png" alt="Claro" className="w-full h-full object-contain" />
            </div>
            <div>
              <div className={`font-extrabold text-sm tracking-tight ${textHeading}`}>
                Gestão <span className="text-[#e20613]">REDE EXTERNA</span>
              </div>
              <div className={`text-[10px] uppercase tracking-widest font-mono ${textMuted}`}>
                Formulário Oficial de Campo
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsLightMode(!isLightMode)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                isLightMode
                  ? 'bg-white hover:bg-slate-100 text-slate-800 border border-slate-300'
                  : 'bg-white/[0.06] hover:bg-white/[0.12] text-neutral-200 border border-white/10'
              }`}
              title="Alternar entre modo sol (fundo branco) e modo escuro"
            >
              {isLightMode ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                  <span>Modo Sol</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-sky-400" />
                  <span>Modo Escuro</span>
                </>
              )}
            </button>
            <span className={`text-[11px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-xl border ${
              isLightMode ? 'bg-white border-slate-300 text-slate-700' : 'bg-white/[0.04] border-white/10 text-neutral-300'
            }`}>
              {form?.category || 'Inspeção'}
            </span>
          </div>
        </header>

        {submitSuccess ? (
          <div className={`${cardSurface} text-center space-y-5`}>
            <div className="w-16 h-16 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div>
              <span className={`text-[10px] font-mono uppercase tracking-[0.15em] px-3 py-1 rounded-full border ${
                isLightMode
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
              }`}>
                Protocolo: {protocol}
              </span>
              <h1 className={`text-2xl font-bold tracking-tight mt-3 ${textHeading}`}>
                Resposta Registrada com Sucesso!
              </h1>
              <p className={`text-xs mt-2 max-w-md mx-auto leading-relaxed ${textMuted}`}>
                As informações e evidências fotográficas foram salvas diretamente na base de dados do{' '}
                <strong className={textHeading}>Gestão Rede Externa Claro</strong>.
              </p>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setSubmitSuccess(false);
                  setAnswers({});
                  setFiles({});
                  setFilePreviews({});
                }}
                className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#e20613] hover:bg-[#c80510] text-white font-semibold text-xs tracking-wide uppercase transition-colors cursor-pointer"
              >
                Enviar Outra Resposta
              </button>
              {user && (
                <button
                  type="button"
                  onClick={() => navigate('/formularios')}
                  className={`w-full sm:w-auto px-6 py-3 rounded-xl font-semibold text-xs tracking-wide uppercase transition-colors border cursor-pointer ${
                    isLightMode
                      ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300'
                      : 'bg-white/[0.05] hover:bg-white/[0.1] text-white border-white/10'
                  }`}
                >
                  Voltar aos Formulários
                </button>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className={`${cardSurface} space-y-3`}>
              <h1 className={`text-xl sm:text-2xl font-bold tracking-tight ${textHeading}`}>
                {form?.title}
              </h1>
              {form?.description && (
                <p className={`text-xs sm:text-sm leading-relaxed whitespace-pre-line border-t pt-3 ${
                  isLightMode ? 'text-slate-600 border-slate-200' : 'text-neutral-300 border-white/[0.08]'
                }`}>
                  {form.description}
                </p>
              )}
              <div className="text-[11px] text-[#e20613] font-semibold">
                * Indica campo de preenchimento obrigatório
              </div>
            </div>

            {error && (
              <div className={`p-4 rounded-xl border text-xs flex items-center gap-3 ${
                isLightMode
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-red-500/10 border-red-500/25 text-red-300'
              }`}>
                <AlertCircle className="w-5 h-5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className={`${subCardSurface} space-y-4`}>
              <div className={`flex items-center gap-2 text-xs font-bold uppercase tracking-wider border-b pb-3 ${
                isLightMode ? 'text-slate-700 border-slate-200' : 'text-neutral-300 border-white/[0.08]'
              }`}>
                <User className="w-4 h-4 text-[#e20613]" />
                <span>Identificação do Técnico / Colaborador</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${isLightMode ? 'text-slate-700' : 'text-neutral-300'}`}>
                    Nome Completo do Técnico <span className="text-[#e20613]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: João Silva da Silva"
                    value={technicianName}
                    onChange={(e) => setTechnicianName(e.target.value)}
                    className={inputStyle}
                  />
                </div>

                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${isLightMode ? 'text-slate-700' : 'text-neutral-300'}`}>
                    Telefone / WhatsApp / TOA (Opcional)
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: (21) 98888-7777 ou Login TOA"
                    value={technicianPhone}
                    onChange={(e) => setTechnicianPhone(e.target.value)}
                    className={inputStyle}
                  />
                </div>
              </div>
            </div>

            {form?.questions && form.questions.length > 0 ? (
              <div className="space-y-4">
                {form.questions.map((q, idx) => (
                  <div key={idx} className={`${subCardSurface} space-y-3`}>
                    <div className="flex items-start justify-between gap-3">
                      <label className={`text-sm font-bold leading-snug ${textHeading}`}>
                        <span className={`font-mono text-xs mr-2 ${textMuted}`}>
                          {idx + 1}.
                        </span>
                        {q.title}
                        {q.required && <span className="text-[#e20613] ml-1 font-bold">*</span>}
                      </label>
                    </div>

                    {q.hint && (
                      <p className={`text-xs ${textMuted} -mt-1 font-medium`}>
                        {q.hint}
                      </p>
                    )}

                    {q.type === 'text' && (
                      <input
                        type="text"
                        required={q.required}
                        placeholder={
                          q.title.toLowerCase().includes('wfc')
                            ? 'Ex: WFC-2026-9842 ou texto + números...'
                            : 'Sua resposta...'
                        }
                        value={answers[q.title] || ''}
                        onChange={(e) => handleAnswerChange(q.title, e.target.value)}
                        className={inputStyle}
                      />
                    )}

                    {q.type === 'textarea' && (
                      <textarea
                        rows={3}
                        required={q.required}
                        placeholder="Digite detalhadamente..."
                        value={answers[q.title] || ''}
                        onChange={(e) => handleAnswerChange(q.title, e.target.value)}
                        className={textareaStyle}
                      />
                    )}

                    {q.type === 'radio' && q.options && (
                      <div className="space-y-2 pt-1">
                        {q.options.map((opt, oIdx) => {
                          const isSelected = answers[q.title] === opt;
                          return (
                            <label
                              key={oIdx}
                              className={`flex items-center gap-3 p-3 rounded-xl border transition-colors cursor-pointer ${
                                isSelected
                                  ? isLightMode
                                    ? 'bg-red-50 border-[#e20613] text-red-950 font-semibold'
                                    : 'bg-red-500/10 border-red-500/40 text-white font-semibold'
                                  : isLightMode
                                    ? 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                                    : 'bg-white/[0.02] border-white/[0.08] text-neutral-300 hover:bg-white/[0.05]'
                              }`}
                            >
                              <input
                                type="radio"
                                name={`q_${idx}`}
                                required={q.required}
                                checked={isSelected}
                                onChange={() => handleAnswerChange(q.title, opt)}
                                className="w-4 h-4 accent-[#e20613]"
                              />
                              <span className="text-xs font-medium">{opt}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}

                    {q.type === 'checkbox' && q.options && (
                      <div className="space-y-2 pt-1">
                        {q.options.map((opt, oIdx) => {
                          const isChecked =
                            Array.isArray(answers[q.title]) && answers[q.title].includes(opt);
                          return (
                            <label
                              key={oIdx}
                              className={`flex items-center gap-3 p-3 rounded-xl border transition-colors cursor-pointer ${
                                isChecked
                                  ? isLightMode
                                    ? 'bg-red-50 border-[#e20613] text-red-950 font-semibold'
                                    : 'bg-red-500/10 border-red-500/40 text-white font-semibold'
                                  : isLightMode
                                    ? 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                                    : 'bg-white/[0.02] border-white/[0.08] text-neutral-300 hover:bg-white/[0.05]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => handleCheckboxToggle(q.title, opt)}
                                className="w-4 h-4 accent-[#e20613] rounded"
                              />
                              <span className="text-xs font-medium">{opt}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}

                    {q.type === 'select' && q.options && (
                      <select
                        required={q.required}
                        value={answers[q.title] || ''}
                        onChange={(e) => handleAnswerChange(q.title, e.target.value)}
                        className={selectStyle}
                      >
                        <option value="" className={optionSelectClass}>
                          Selecione uma opção...
                        </option>
                        {q.options.map((opt, oIdx) => (
                          <option key={oIdx} value={opt} className={optionSelectClass}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    )}

                    {q.type === 'date' && (
                      <input
                        type="date"
                        required={q.required}
                        value={answers[q.title] || ''}
                        onChange={(e) => handleAnswerChange(q.title, e.target.value)}
                        className={inputStyle}
                      />
                    )}

                    {q.type === 'time' && (
                      <input
                        type="time"
                        required={q.required}
                        value={answers[q.title] || ''}
                        onChange={(e) => handleAnswerChange(q.title, e.target.value)}
                        className={inputStyle}
                      />
                    )}

                    {q.type === 'scale' && (
                      <div className="flex items-center justify-between gap-1 sm:gap-2 pt-1 overflow-x-auto pb-1">
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => {
                          const isSelected = answers[q.title] === String(num);
                          return (
                            <button
                              key={num}
                              type="button"
                              onClick={() => handleAnswerChange(q.title, String(num))}
                              className={`flex-1 min-w-[36px] h-10 rounded-xl text-xs font-mono font-bold flex items-center justify-center transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-[#e20613] text-white border border-[#e20613]'
                                  : isLightMode
                                    ? 'bg-slate-100 border border-slate-300 text-slate-700 hover:bg-slate-200'
                                    : 'bg-white/[0.03] border border-white/10 text-neutral-400 hover:text-white hover:bg-white/[0.08]'
                              }`}
                            >
                              {num}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {q.type === 'file' && (
                      <div className="space-y-3 pt-1">
                        {files[q.title] && filePreviews[q.title] ? (
                          <div className={`relative rounded-xl overflow-hidden border max-w-sm ${
                            isLightMode ? 'border-slate-300 bg-slate-100' : 'border-white/15 bg-black/40'
                          }`}>
                            <img
                              src={filePreviews[q.title]}
                              alt="Evidência"
                              className="w-full h-48 object-cover"
                            />
                            <div className="absolute top-2 right-2 flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleRemoveFile(q.title)}
                                className="p-1.5 rounded-lg bg-black/70 hover:bg-black text-white text-xs transition-colors cursor-pointer"
                                title="Remover foto"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                            <div className={`p-2.5 text-xs truncate font-medium ${
                              isLightMode ? 'bg-white text-slate-800 border-t border-slate-200' : 'bg-black/70 text-neutral-300'
                            }`}>
                              {files[q.title]?.name}
                            </div>
                          </div>
                        ) : (
                          <div className={`p-5 rounded-xl border-2 border-dashed flex flex-col items-center justify-center text-center gap-3 transition-colors ${
                            isLightMode
                              ? 'border-slate-300 bg-slate-50/70 hover:bg-slate-100/60'
                              : 'border-white/15 bg-white/[0.02] hover:bg-white/[0.04]'
                          }`}>
                            <div className={`w-11 h-11 rounded-xl border flex items-center justify-center ${
                              isLightMode
                                ? 'bg-white border-slate-200 text-[#e20613]'
                                : 'bg-white/[0.04] border-white/10 text-red-400'
                            }`}>
                              <Camera className="w-5 h-5" />
                            </div>

                            <div>
                              <span className={`text-xs font-bold block ${textHeading}`}>
                                Anexar Foto de Evidência
                              </span>
                              <span className={`text-[11px] block mt-0.5 ${textMuted}`}>
                                Tire uma foto na hora ou escolha uma foto já salva na sua galeria
                              </span>
                            </div>

                            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1 w-full max-w-sm">
                              <label className={`w-full sm:flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border font-semibold text-xs transition-colors cursor-pointer ${
                                isLightMode
                                  ? 'bg-red-50 hover:bg-red-100 border-red-200 text-red-700'
                                  : 'bg-red-500/15 hover:bg-red-500/25 border-red-500/30 text-red-300'
                              }`}>
                                <Camera className="w-4 h-4 shrink-0" />
                                <span>Tirar Foto</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  capture="environment"
                                  onChange={(e) => handleFileSelect(q.title, e)}
                                  className="hidden"
                                />
                              </label>

                              <label className={`w-full sm:flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border font-semibold text-xs transition-colors cursor-pointer ${
                                isLightMode
                                  ? 'bg-white hover:bg-slate-100 border-slate-300 text-slate-800'
                                  : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/12 text-white'
                              }`}>
                                <ImageIcon className="w-4 h-4 shrink-0" />
                                <span>Galeria / Arquivo</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  onChange={(e) => handleFileSelect(q.title, e)}
                                  className="hidden"
                                />
                              </label>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className={`${subCardSurface} text-center space-y-3`}>
                <FileText className={`w-10 h-10 mx-auto ${textMuted}`} />
                <p className={`text-sm font-semibold ${textHeading}`}>
                  Formulário sem perguntas configuradas.
                </p>
                <p className={`text-xs ${textMuted}`}>
                  O coordenador ainda não adicionou ou converteu perguntas para este formulário.
                </p>
              </div>
            )}

            <div className="pt-2">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-12 rounded-xl bg-[#e20613] hover:bg-[#c80510] text-white font-semibold text-sm tracking-wide transition-colors flex items-center justify-center gap-2.5 disabled:opacity-50 cursor-pointer active:scale-[0.99]"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Enviando Respostas e Evidências...</span>
                  </>
                ) : (
                  <>
                    <span>Finalizar e Enviar Resposta</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
