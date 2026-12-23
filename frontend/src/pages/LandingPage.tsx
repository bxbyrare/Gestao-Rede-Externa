import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowDown,
  ArrowRight,
  Cloud,
  Cookie,
  Lock,
  ShieldCheck,
  Truck,
  Users,
} from 'lucide-react';
import { useAuth } from '../state/AuthContext';
import { openPrivacyPreferencesModal } from '../components/PrivacyCookieBanner';

const UNIFIED_PILLARS = [
  {
    title: 'Atendimentos em tempo real',
    desc: 'Acompanhe chamados RAL, REC e Qualidade por área e prazo de atendimento em uma visão única.',
    tag: 'ES · Interior · Capital',
  },
  {
    title: 'Equipes, frota e documentos',
    desc: 'Escalas, rotas KMZ, veículos e vencimentos de treinamentos e exames (NRs e ASO) centralizados.',
    tag: 'Campo e Coordenação',
  },
  {
    title: 'Segurança e rastreabilidade',
    desc: 'Acesso controlado por perfil e autenticação em duas etapas, com histórico completo de tratativas.',
    tag: 'Auditoria e Controle',
  },
];

const METRICS = [
  { value: '16', label: 'Áreas atendidas (ES e RJ)' },
  { value: '6h / 4h', label: 'Prazos monitorados (RAL e REC)' },
  { value: '24/7', label: 'Coleta e acompanhamento contínuo' },
  { value: '2FA', label: 'Verificação em duas etapas no acesso' },
];

export default function LandingPage() {
  const { user } = useAuth();
  const isAuthenticated = Boolean(user);

  function scrollToSection(sectionId: string) {
    const target = document.getElementById(sectionId);
    if (!target) return;
    const top = target.getBoundingClientRect().top + window.scrollY - 76;
    window.scrollTo({ top, behavior: 'smooth' });
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }

  return (
    <div className="min-h-screen bg-[#030305] text-white selection:bg-[#EE2C24]/30 overflow-x-clip flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-white/[0.08] bg-[#030305]">
        <div className="max-w-6xl mx-auto w-full px-4 sm:px-8 h-16 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5 min-w-0">
            <img src="/claro-icon.png" alt="Claro" className="w-7 h-7 sm:w-8 sm:h-8 object-contain shrink-0" />
            <div className="leading-tight min-w-0">
              <span className="block text-sm font-bold tracking-tight text-white truncate">Claro</span>
              <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-[#EE2C24] truncate">
                Gestão Rede Externa
              </span>
            </div>
          </Link>

          <Link
            to={isAuthenticated ? '/grafana' : '/login'}
            className="inline-flex items-center gap-2 px-4 sm:px-5 py-2 rounded-xl text-xs font-bold bg-white text-black hover:bg-neutral-200 transition-colors shrink-0"
          >
            <span>{isAuthenticated ? 'Acessar painel' : 'Entrar no sistema'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </header>

      {/* Hero */}
      <section className="py-12 sm:py-20 px-4 sm:px-8">
        <div className="max-w-5xl mx-auto space-y-10">
          <div className="max-w-3xl space-y-5">
            <div className="inline-flex items-center gap-2.5 px-3 py-1 rounded-lg bg-white/[0.04] border border-white/[0.1] text-[11px] font-mono uppercase tracking-wider text-neutral-300">
              <span>COP Rede Externa · Claro Brasil</span>
            </div>
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight leading-[1.08] text-white">
              Gestão operacional de campo e rede externa em tempo real.
            </h1>
            <p className="text-sm sm:text-base text-[#a1a1a6] leading-relaxed max-w-2xl">
              Plataforma integrada para acompanhamento de falhas (RAL, REC, Qualidade e SGO), controle de frotas, rotas KMZ, auditorias e conformidade documental das equipes.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to={isAuthenticated ? '/grafana' : '/login'}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-[#e20613] hover:bg-[#c80510] text-white transition-colors"
              >
                <span>{isAuthenticated ? 'Abrir Grafana COP REDE' : 'Acessar Portal'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => scrollToSection('resultados')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-neutral-300 hover:text-white border border-white/[0.12] hover:bg-white/[0.05] transition-colors cursor-pointer"
              >
                <span>Módulos do sistema</span>
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {UNIFIED_PILLARS.map((item) => (
              <div
                key={item.title}
                className="rounded-xl bg-[#090C13] border border-white/[0.09] p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <h2 className="text-sm font-bold text-white">{item.title}</h2>
                  <p className="text-xs text-[#a1a1a6] leading-relaxed">{item.desc}</p>
                </div>
                <span className="block text-[11px] font-mono text-neutral-500 pt-3 border-t border-white/[0.07]">
                  {item.tag}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Metrics */}
      <section id="resultados" className="py-16 px-4 sm:px-8 border-t border-white/[0.07]">
        <div className="max-w-5xl mx-auto space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
            <div className="lg:col-span-7">
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                Padronização entre coordenação e equipes em campo.
              </h2>
            </div>
            <p className="lg:col-span-5 text-sm text-[#a1a1a6] leading-relaxed">
              Indicadores consolidados, registros de vistorias e documentação operacional disponíveis sem depender de planilhas isoladas.
            </p>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {METRICS.map((stat) => (
              <div key={stat.label} className="rounded-xl bg-[#090C13] border border-white/[0.08] p-5">
                <span className="block text-2xl sm:text-3xl font-bold font-mono text-white tracking-tight">
                  {stat.value}
                </span>
                <span className="block text-xs text-[#a1a1a6] mt-2 leading-snug">{stat.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Field & Management */}
      <section id="operacao" className="py-16 px-4 sm:px-8 border-t border-white/[0.07]">
        <div className="max-w-5xl mx-auto space-y-8">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Como o portal apoia o campo e a gestão
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl bg-[#090C13] border border-white/[0.09] p-6 space-y-3">
              <div className="flex items-center justify-between text-xs font-mono uppercase tracking-wider text-neutral-400">
                <span>01 · Equipes de Campo</span>
                <Truck className="w-4 h-4 text-neutral-400" />
              </div>
              <h3 className="text-base font-bold text-white">Agilidade operacional fora do escritório</h3>
              <p className="text-xs sm:text-sm text-[#a1a1a6] leading-relaxed">
                Acesso direto a escalas, rotas, buscador técnico, formulários de inspeção com câmera e alertas automáticos de vencimento de NRs (NR-06, NR-10, NR-35) e ASO.
              </p>
            </div>

            <div className="rounded-xl bg-[#090C13] border border-white/[0.09] p-6 space-y-3">
              <div className="flex items-center justify-between text-xs font-mono uppercase tracking-wider text-neutral-400">
                <span>02 · Gestão e Coordenação</span>
                <Users className="w-4 h-4 text-neutral-400" />
              </div>
              <h3 className="text-base font-bold text-white">Visibilidade de SLAs, frota e auditorias</h3>
              <p className="text-xs sm:text-sm text-[#a1a1a6] leading-relaxed">
                Monitoramento ao vivo no Grafana COP REDE (RAL, REC e Qualidade) e SGO, controle de veículos, avaliações, aceitação técnica e notificações com validação de e-mail.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Security & Footer */}
      <section className="bg-[#000000] border-t border-white/[0.08] py-16 px-4 sm:px-8 mt-auto">
        <div className="max-w-5xl mx-auto space-y-12">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
              Segurança e controle de acesso
            </h2>
            <Link
              to={isAuthenticated ? '/grafana' : '/login'}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-white text-black hover:bg-neutral-200 transition-colors shrink-0"
            >
              <span>{isAuthenticated ? 'Acessar painel' : 'Entrar no sistema'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                icon: ShieldCheck,
                title: 'Acesso em duas etapas',
                desc: 'Confirmação por código no aplicativo autenticador para proteger o acesso operacional.',
              },
              {
                icon: Cloud,
                title: 'Persistência segura',
                desc: 'Registros e evidências de campo armazenados com tráfego criptografado.',
              },
              {
                icon: Lock,
                title: 'Permissões por perfil',
                desc: 'Cada função acessa apenas os módulos e ações pertinentes ao seu nível.',
              },
              {
                icon: Activity,
                title: 'Histórico de ações',
                desc: 'Registro completo de alterações, notas e encerramentos de ocorrências.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="rounded-xl bg-[#090C13] border border-white/[0.08] p-5 space-y-2.5">
                  <Icon className="w-4 h-4 text-neutral-300" />
                  <h3 className="text-sm font-bold text-white">{item.title}</h3>
                  <p className="text-xs text-[#a1a1a6] leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>

          <footer className="pt-8 border-t border-white/[0.08] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#a1a1a6]">
            <div className="flex items-center gap-2.5">
              <img src="/claro-icon.png" alt="Claro" className="w-5 h-5 object-contain" />
              <span>© {new Date().getFullYear()} Claro Brasil · Gestão Rede Externa</span>
            </div>
            <div className="flex flex-wrap items-center gap-6">
              <Link to="/privacidade" className="hover:text-white transition-colors">
                Política de Privacidade
              </Link>
              <button
                type="button"
                onClick={openPrivacyPreferencesModal}
                className="inline-flex items-center gap-1.5 hover:text-white transition-colors cursor-pointer"
              >
                <Cookie className="w-3.5 h-3.5" />
                Preferências de cookies
              </button>
            </div>
          </footer>
        </div>
      </section>
    </div>
  );
}
