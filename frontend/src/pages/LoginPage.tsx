import { useState, useRef, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, Lock, User as UserIcon, ArrowRight, Loader2, ShieldAlert } from 'lucide-react';
import gsap from 'gsap';
import { useAuth } from '../state/AuthContext';
import { ApiError } from '../api/client';
import GsapSecurityBackground from '../components/GsapSecurityBackground';
import ForgotPasswordModal from '../components/ForgotPasswordModal';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isForgotOpen, setIsForgotOpen] = useState(false);

  const cardRef = useRef<HTMLDivElement>(null);

  function triggerErrorShake() {
    if (cardRef.current) {
      gsap
        .timeline()
        .to(cardRef.current, { x: -8, duration: 0.05 })
        .to(cardRef.current, { x: 8, duration: 0.05 })
        .to(cardRef.current, { x: -5, duration: 0.05 })
        .to(cardRef.current, { x: 5, duration: 0.05 })
        .to(cardRef.current, { x: 0, duration: 0.05 });
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      await login(username, password);
      navigate('/grafana', { replace: true });
    } catch (err) {
      triggerErrorShake();
      setError(err instanceof ApiError ? err.message : 'Usuário ou senha incorretos.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="min-h-dvh flex items-center justify-center px-4 py-20 sm:p-6 relative overflow-x-clip bg-[#030305] text-white">
      <GsapSecurityBackground />

      {/* Top-Left Back to Home Button */}
      <Link
        to="/"
        className="fixed sm:absolute top-4 left-4 sm:top-7 sm:left-8 z-20 inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl text-xs font-semibold bg-[#090C13] hover:bg-white/[0.08] border border-white/[0.12] hover:border-white/25 text-neutral-200 hover:text-white transition-colors"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Página principal</span>
      </Link>

      {/* Clean Corporate Login Card */}
      <div ref={cardRef} className="relative w-full max-w-[400px] z-10">
        <div className="rounded-2xl p-7 sm:p-8 bg-[#090C13] border border-white/[0.1] shadow-2xl">
          {/* Header */}
          <div className="flex flex-col items-center text-center mb-6">
            <img
              src="/claro-icon.png"
              alt="Claro"
              className="w-14 h-14 object-contain mb-3.5 select-none"
            />
            <h1 className="text-lg font-bold tracking-tight text-white">
              Gestão <span className="text-[#EE2C24]">REDE EXTERNA</span>
            </h1>
            <p className="text-xs text-neutral-400 mt-1">
              Acesso restrito às operações Claro Brasil
            </p>
          </div>

            {/* Error Alert matching Authenticator Modal */}
            {error && (
              <div className="mb-4 p-3.5 rounded-xl bg-red-950/40 border border-red-800/40 text-red-300 text-xs flex items-center gap-2.5 animate-in fade-in">
                <ShieldAlert className="w-4 h-4 shrink-0 text-red-400" />
                <span>{error}</span>
              </div>
            )}

            {/* Login Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="username"
                  className="block text-xs font-semibold text-neutral-300 uppercase tracking-wider mb-2"
                >
                  Usuário de Acesso
                </label>
                <div className="relative group">
                  <UserIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500 group-focus-within:text-white transition-colors" />
                  <input
                    id="username"
                    name="username"
                    type="text"
                    required
                    autoComplete="username"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="next"
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Seu usuário corporativo..."
                    className="w-full h-12 pl-11 pr-4 rounded-xl bg-white/[0.03] border border-white/10 text-base sm:text-sm text-white placeholder:text-neutral-500 focus:border-white/40 focus:bg-white/[0.06] focus:ring-1 focus:ring-white/20 transition-all outline-none font-medium"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label
                    htmlFor="password"
                    className="block text-xs font-semibold text-neutral-300 uppercase tracking-wider"
                  >
                    Senha de Acesso
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsForgotOpen(true)}
                    className="text-[11px] font-medium text-neutral-400 hover:text-white transition-colors cursor-pointer"
                  >
                    Esqueci minha senha
                  </button>
                </div>
                <div className="relative group">
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500 group-focus-within:text-white transition-colors" />
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    enterKeyHint="done"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="••••••••••••"
                    className="w-full h-12 pl-11 pr-11 rounded-xl bg-white/[0.03] border border-white/10 text-base sm:text-sm text-white placeholder:text-neutral-500 focus:border-white/40 focus:bg-white/[0.06] focus:ring-1 focus:ring-white/20 transition-all outline-none font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-pressed={showPassword}
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2 text-neutral-400 hover:text-white transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Action Button */}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full h-11 rounded-xl font-semibold text-xs tracking-wider uppercase transition-colors active:scale-[0.98] flex items-center justify-between px-4 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed bg-white hover:bg-neutral-200 text-black"
                >
                  <span>{isSubmitting ? 'Autenticando...' : 'Entrar no Sistema'}</span>
                  <div className="w-7 h-7 rounded-lg flex items-center justify-center bg-black/10 text-black">
                    {isSubmitting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ArrowRight className="w-3.5 h-3.5" />
                    )}
                  </div>
                </button>
              </div>
            </form>
        </div>
      </div>

      {/* Corporate Copyright Footer */}
      <div className="absolute bottom-5 text-center text-[10px] text-neutral-500 font-mono tracking-wider">
        &copy; 2026 Claro Brasil. Todos os direitos reservados.
      </div>

      {/* Forgot Password Modal */}
      <ForgotPasswordModal
        isOpen={isForgotOpen}
        onClose={() => setIsForgotOpen(false)}
        onSuccess={(id) => {
          setUsername(id);
          setIsForgotOpen(false);
        }}
      />
    </div>
  );
}
