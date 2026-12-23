import { useState, useEffect, type FormEvent } from 'react';
import {
  CheckCircle2,
  Save,
  Loader2,
  Smartphone,
  RefreshCw,
  Moon,
  Sun,
  Eye,
  EyeOff,
  Lock,
} from 'lucide-react';
import { useAuth } from '../state/AuthContext';
import { api, ApiError } from '../api/client';
import type { User } from '../api/types';
import { Button, Card, Field, Input, PageHeader, StatusNotice } from '../components/ui';
import Modal from '../components/Modal';
import { applyDocumentFontSize, applyDocumentTheme, type FontSizePref } from '../components/DashboardLayout';
import { formatPersonName } from '../utils/formatName';

type ThemePref = 'dark' | 'light' | 'claro';

interface ThemeOption {
  id: ThemePref;
  title: string;
  badge: string;
  badgeClass: string;
  subtitle: string;
  recommendation: string;
  icon: typeof Moon;
}

const THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'dark',
    title: 'Escuro',
    badge: 'Padrão',
    badgeClass: 'bg-red-500/15 text-red-400 border-red-500/30',
    subtitle: 'Fundo escuro com alto contraste para uso contínuo.',
    recommendation: 'Indicado para ambientes com pouca iluminação.',
    icon: Moon,
  },
  {
    id: 'light',
    title: 'Claro Branco',
    badge: 'Alto Contraste',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    subtitle: 'Fundo branco com texto preto e bordas definidas.',
    recommendation: 'Indicado para leitura de tabelas sob luz forte.',
    icon: Sun,
  },
];

export default function ProfilePage() {
  const { user, updateUserState, refreshUser } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [themePref, setThemePref] = useState<ThemePref>('dark');
  const [fontSizePref, setFontSizePref] = useState<FontSizePref>('M');
  const [isSavingTheme, setIsSavingTheme] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [totpModalOpen, setTotpModalOpen] = useState(false);
  const [totpPassword, setTotpPassword] = useState('');
  const [totpError, setTotpError] = useState<string | null>(null);
  const [totpLoading, setTotpLoading] = useState(false);

  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setEmail(user.email || '');
      setPhone(user.phone || '');
      const storedTheme = localStorage.getItem(`claro_theme_user_${user.id}`);
      const candidate = user.theme_preference || storedTheme || 'dark';
      const resolved: ThemePref = candidate === 'light' || candidate === 'claro' ? candidate : 'dark';
      setThemePref(resolved);
      try {
        const savedSize = localStorage.getItem(`claro_font_size_user_${user.id}`) as FontSizePref | null;
        if (savedSize === 'P' || savedSize === 'M' || savedSize === 'G' || savedSize === 'GG') {
          setFontSizePref(savedSize);
        }
      } catch {
        // ignore storage errors
      }
    }
  }, [user]);

  const missing = user?.missing_fields || [];

  function handleSelectFontSize(nextSize: FontSizePref) {
    setFontSizePref(nextSize);
    applyDocumentFontSize(nextSize);
    if (user?.id) {
      try {
        localStorage.setItem(`claro_font_size_user_${user.id}`, nextSize);
      } catch {
        // ignore
      }
    }
  }

  async function handleSelectTheme(nextTheme: ThemePref) {
    setThemePref(nextTheme);
    applyDocumentTheme(nextTheme);

    if (user?.id) {
      try {
        localStorage.setItem(`claro_theme_user_${user.id}`, nextTheme);
      } catch {
        // ignore storage errors
      }
    }
    updateUserState({ theme_preference: nextTheme });
    setIsSavingTheme(true);
    try {
      await api.put('/api/users/me/profile', { theme_preference: nextTheme });
    } catch {
      // localStorage fallback already set
    } finally {
      setIsSavingTheme(false);
    }
  }

  async function handleConfirmReconfigureTotp() {
    setTotpError(null);
    if (!totpPassword.trim()) {
      setTotpError('Informe sua senha atual para confirmar.');
      return;
    }
    setTotpLoading(true);
    try {
      await api.post('/api/auth/totp/reconfigure', { password: totpPassword.trim() });
      setTotpModalOpen(false);
      setTotpPassword('');
      updateUserState({ totp_enabled: false, totp_verified: false, requires_totp_setup: true });
    } catch (err) {
      setTotpError(
        err instanceof ApiError
          ? err.message
          : 'Erro ao redefinir autenticador. Verifique se a senha está correta.',
      );
    } finally {
      setTotpLoading(false);
    }
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);

    const cleanEmail = email.trim().toLowerCase();
    if (cleanEmail && (!cleanEmail.includes('@') || !cleanEmail.includes('.'))) {
      setFeedback({ type: 'error', message: 'Informe um endereço de e-mail válido.' });
      return;
    }

    if (newPassword) {
      if (newPassword.length < 6) {
        setFeedback({ type: 'error', message: 'A nova senha deve possuir no mínimo 6 caracteres.' });
        return;
      }
      if (newPassword !== confirmPassword) {
        setFeedback({ type: 'error', message: 'A confirmação de senha não confere.' });
        return;
      }
      if (!currentPassword) {
        setFeedback({ type: 'error', message: 'Informe sua senha atual para alterar a senha.' });
        return;
      }
    }

    setIsLoading(true);
    try {
      const res = await api.put<{ success: boolean; user: User }>('/api/users/me/profile', {
        name: name.trim(),
        email: cleanEmail,
        phone: phone.trim(),
        theme_preference: themePref,
        current_password: currentPassword || undefined,
        new_password: newPassword || undefined,
      });

      if (res.user) {
        updateUserState(res.user);
      } else {
        await refreshUser();
      }

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');

      setFeedback({
        type: 'success',
        message: 'Dados cadastrais e preferências atualizados com sucesso.',
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setFeedback({ type: 'error', message: err.message });
      } else {
        setFeedback({ type: 'error', message: 'Erro ao salvar alterações.' });
      }
    } finally {
      setIsLoading(false);
    }
  }

  const passwordLengthOk = newPassword.length >= 6;
  const passwordMatchOk = newPassword.length > 0 && newPassword === confirmPassword;

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-14">
      <PageHeader
        title="Meu Perfil & Aparência"
        subtitle="Dados da conta, aparência do sistema e segurança de acesso"
      />

      {/* 1. Resumo da Conta */}
      <Card className="p-6">
        <div className="flex items-center gap-4">
          <div className="relative">
            <div className="w-14 h-14 rounded-2xl bg-white/[0.06] border border-white/15 flex items-center justify-center text-white text-xl font-extrabold shrink-0">
              {(formatPersonName(user?.name || user?.username) || 'U').charAt(0).toUpperCase()}
            </div>
            <span
              className={`absolute -bottom-1 -right-1 w-4 h-4 rounded-full border-2 border-[#090C13] ${
                missing.length === 0 ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
              title={missing.length === 0 ? 'Cadastro completo' : 'Campos pendentes'}
            />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-lg font-extrabold tracking-[-0.02em] text-white">
                {formatPersonName(user?.name || user?.username) || 'Usuário'}
              </h2>
              <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-neutral-300">
                {user?.role || 'Colaborador'}
              </span>
            </div>
            <p className="text-xs text-[#a1a1a6] mt-1 flex items-center gap-2 flex-wrap">
              <span className="mono font-semibold text-white">@{user?.username}</span>
              <span>•</span>
              <span>{user?.company || 'Claro Brasil'}</span>
              {user?.email && (
                <>
                  <span>•</span>
                  <span className="truncate">{user.email}</span>
                </>
              )}
            </p>
          </div>
        </div>

        {missing.length > 0 && (
          <div className="mt-4 pt-4 border-t border-white/[0.06] text-xs text-amber-300">
            Preencha os campos pendentes do seu cadastro:{' '}
            <strong className="text-white">{missing.join(', ')}</strong>.
          </div>
        )}
      </Card>

      {/* 2. Aparência e Tamanho da Fonte */}
      <Card className="p-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 mb-5 border-b border-white/[0.06]">
          <div>
            <h3 className="text-base font-extrabold tracking-[-0.02em] text-white">
              Aparência
            </h3>
            <p className="text-xs text-[#a1a1a6] mt-1 max-w-2xl leading-relaxed">
              Escolha o tema visual de sua preferência. As alterações são salvas automaticamente na sua conta.
            </p>
          </div>

          {isSavingTheme && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/10 text-neutral-300 shrink-0">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-red-400" />
              Salvando tema...
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {THEME_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const isSelected = themePref === opt.id;

            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectTheme(opt.id)}
                aria-pressed={isSelected}
                className={`group relative p-4 rounded-xl border text-left transition-colors flex flex-col justify-between gap-3 cursor-pointer ${
                  isSelected
                    ? 'bg-white/[0.07] border-[var(--color-primary)] ring-1 ring-[var(--color-primary)]/40'
                    : 'bg-white/[0.02] border-white/10 hover:border-white/25 hover:bg-white/[0.04]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Icon className="w-4 h-4 text-white shrink-0" />
                    <span className="text-sm font-extrabold text-white">{opt.title}</span>
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${opt.badgeClass}`}
                    >
                      {opt.badge}
                    </span>
                  </div>

                  <div
                    className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                      isSelected
                        ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-white'
                        : 'border-white/25'
                    }`}
                  >
                    {isSelected && <CheckCircle2 className="w-3.5 h-3.5" />}
                  </div>
                </div>

                <p className="text-xs text-[#a1a1a6] leading-relaxed">{opt.subtitle}</p>
                <p className="text-[11px] text-neutral-400 pt-2 border-t border-white/[0.06]">
                  {opt.recommendation}
                </p>
              </button>
            );
          })}
        </div>

        <div className="mt-5 pt-4 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-medium text-neutral-400">
            Tamanho da Fonte (Todas as Abas):
          </span>
          <div className="inline-flex flex-wrap items-center gap-1 bg-white/[0.04] border border-white/10 rounded-xl p-1">
            {([
              { id: 'P' as FontSizePref, label: 'P · Pequena' },
              { id: 'M' as FontSizePref, label: 'M · Padrão' },
              { id: 'G' as FontSizePref, label: 'G · Grande' },
              { id: 'GG' as FontSizePref, label: 'GG · Extra Grande' },
            ]).map((fs) => (
              <button
                key={fs.id}
                type="button"
                onClick={() => handleSelectFontSize(fs.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  fontSizePref === fs.id
                    ? 'bg-[#e20613] text-white shadow-sm'
                    : 'text-neutral-300 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                {fs.label}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {feedback && (
        <StatusNotice
          type={feedback.type}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {/* 3. Dados Pessoais & Alteração de Senha */}
      <form onSubmit={handleSaveProfile} className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2 p-6">
            <div className="pb-4 mb-5 border-b border-white/[0.06]">
              <span className="ds-eyebrow">Cadastro</span>
              <h3 className="text-sm font-extrabold text-white mt-0.5">
                Dados Pessoais e Contato
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
              <Field label="Nome Completo" hint="Exibido em vistorias e relatórios.">
                <Input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Seu nome completo"
                />
              </Field>

              <Field label="Identificador de Login" hint="Definido pela coordenação.">
                <Input
                  type="text"
                  disabled
                  value={user?.username || ''}
                  className="opacity-60 cursor-not-allowed mono"
                />
              </Field>

              <Field label="E-mail Corporativo" hint="Usado para alertas e comunicados.">
                <Input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="usuario@claro.com.br"
                />
              </Field>

              <Field label="Telefone / WhatsApp" hint="Contato rápido para acionamento em campo.">
                <Input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="(21) 99999-9999"
                />
              </Field>

              <Field label="Empresa Vinculada">
                <Input
                  type="text"
                  disabled
                  value={user?.company || 'Claro'}
                  className="opacity-60 cursor-not-allowed"
                />
              </Field>

              <Field label="Cargo / Função">
                <Input
                  type="text"
                  disabled
                  value={user?.role || 'Técnico'}
                  className="opacity-60 cursor-not-allowed"
                />
              </Field>
            </div>
          </Card>

          <Card className="p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-4 mb-5 border-b border-white/[0.06]">
                <div>
                  <span className="ds-eyebrow">Segurança da Conta</span>
                  <h3 className="text-sm font-extrabold text-white mt-0.5">
                    Alterar Senha
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPasswords((v) => !v)}
                  className="p-2 rounded-lg bg-white/[0.03] border border-white/10 text-neutral-400 hover:text-white transition-colors cursor-pointer"
                  title={showPasswords ? 'Ocultar senhas' : 'Mostrar senhas'}
                  aria-label={showPasswords ? 'Ocultar senhas' : 'Mostrar senhas'}
                >
                  {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              <div>
                <Field label="Senha Atual">
                  <Input
                    type={showPasswords ? 'text' : 'password'}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="••••••••"
                  />
                </Field>

                <Field label="Nova Senha">
                  <Input
                    type={showPasswords ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                  />
                </Field>

                <Field label="Confirmar Nova Senha">
                  <Input
                    type={showPasswords ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repita a nova senha"
                  />
                </Field>
              </div>
            </div>

            {newPassword.length > 0 && (
              <div className="mt-2 p-3 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1.5 text-[11px]">
                <div className="font-semibold text-neutral-300 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-neutral-400" />
                  <span>Requisitos da Senha:</span>
                </div>
                <div className={`flex items-center gap-1.5 ${passwordLengthOk ? 'text-emerald-400' : 'text-neutral-500'}`}>
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                  <span>Mínimo de 6 caracteres</span>
                </div>
                <div className={`flex items-center gap-1.5 ${passwordMatchOk ? 'text-emerald-400' : 'text-neutral-500'}`}>
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                  <span>Confirmação idêntica à nova senha</span>
                </div>
              </div>
            )}
          </Card>
        </div>

        <div className="flex items-center justify-end">
          <Button
            type="submit"
            disabled={isLoading}
            className="px-7"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Salvando...</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>Salvar Alterações do Perfil</span>
              </>
            )}
          </Button>
        </div>
      </form>

      {/* 4. Card 2FA - Aplicativo Autenticador */}
      <Card className="p-6">
        <div className="flex items-start justify-between gap-4 mb-4 pb-4 border-b border-white/[0.06]">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-red-600/15 border border-red-500/30 text-red-400 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <span className="ds-eyebrow">Verificação em Duas Etapas</span>
              <h2 className="text-base font-extrabold text-white flex items-center gap-2 flex-wrap mt-0.5">
                Aplicativo Autenticador (2FA)
                {user?.totp_enabled ? (
                  <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                    Ativo
                  </span>
                ) : (
                  <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30">
                    Pendente
                  </span>
                )}
              </h2>
              <p className="text-xs text-[#a1a1a6] mt-0.5">
                Proteção por código temporário de 6 dígitos (Google Authenticator ou Microsoft Authenticator) com validade de sessão de 12 horas.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white/[0.02] p-4 rounded-xl border border-white/[0.06]">
          <div className="text-xs text-[#a1a1a6] space-y-1">
            <p>
              <strong className="text-white">Status da Sessão Atual:</strong>{' '}
              {user?.totp_verified ? 'Validada e autorizada por 12 horas' : 'Aguardando validação'}
            </p>
            <p className="text-[11px] text-neutral-500">
              Trocou de aparelho celular? Reconfigure seu QR Code informando sua senha de acesso.
            </p>
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setTotpPassword('');
              setTotpError(null);
              setTotpModalOpen(true);
            }}
            className="text-xs py-2 px-4 shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Recadastrar Autenticador</span>
          </Button>
        </div>
      </Card>

      <Modal
        open={totpModalOpen}
        onClose={() => !totpLoading && setTotpModalOpen(false)}
        title="Recadastrar Autenticador (2FA)"
        footer={
          <>
            <Button variant="ghost" onClick={() => setTotpModalOpen(false)} disabled={totpLoading}>
              Cancelar
            </Button>
            <Button onClick={handleConfirmReconfigureTotp} disabled={totpLoading}>
              {totpLoading ? 'Confirmando...' : 'Confirmar Reconfiguração'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {totpError && (
            <StatusNotice type="error" message={totpError} onDismiss={() => setTotpError(null)} />
          )}
          <p className="text-xs text-neutral-300 leading-relaxed">
            Para sua segurança, digite sua senha de acesso atual para confirmar a reconfiguração do aplicativo autenticador.
          </p>
          <Field label="Senha Atual">
            <Input
              type="password"
              value={totpPassword}
              onChange={(e) => setTotpPassword(e.target.value)}
              placeholder="Digite sua senha de acesso"
              autoFocus
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
