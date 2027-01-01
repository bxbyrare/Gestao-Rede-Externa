import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Download,
  Image as ImageIcon,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  Settings,
  Terminal,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import Modal from '../components/Modal';
import { Button, Card, Field, Input, PageHeader, Select } from '../components/ui';

interface TelegramGroup {
  id: number;
  name: string;
  chat_id: string;
  is_active: boolean;
  created_by: string;
  created_at: string;
}

interface DiscoveredGroup {
  chat_id: string;
  name: string;
  type: string;
}

interface CommandExecution {
  id: number;
  group_id: number | null;
  group_name: string;
  chat_id: string;
  command_text: string;
  telegram_message_id: number | null;
  status: 'pending' | 'answered' | 'error' | 'timeout' | string;
  response_text: string;
  has_image: boolean;
  image_url: string | null;
  error_message: string;
  executed_by: string;
  created_at: string;
  responded_at: string;
}

interface ComandosStateResponse {
  configured: boolean;
  bot_username: string;
  token_masked: string;
  groups: TelegramGroup[];
  executions: CommandExecution[];
  quick_commands: string[];
}

export default function ComandosPage() {
  const [configured, setConfigured] = useState(false);
  const [botUsername, setBotUsername] = useState('');
  const [tokenMasked, setTokenMasked] = useState('');
  const [groups, setGroups] = useState<TelegramGroup[]>([]);
  const [executions, setExecutions] = useState<CommandExecution[]>([]);
  const [quickCommands, setQuickCommands] = useState<string[]>(['/grb ipran_claro rjnit']);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [commandInput, setCommandInput] = useState('/grb ipran_claro rjnit');
  const [sending, setSending] = useState(false);
  const [pollingId, setPollingId] = useState<number | null>(null);
  const [lightboxExec, setLightboxExec] = useState<CommandExecution | null>(null);

  // Config Modal
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [botTokenInput, setBotTokenInput] = useState('');
  const [savingToken, setSavingToken] = useState(false);
  const [configMsg, setConfigMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [discoveredGroups, setDiscoveredGroups] = useState<DiscoveredGroup[]>([]);
  const [discovering, setDiscovering] = useState(false);
  const [diagInfo, setDiagInfo] = useState<{
    bot_username: string;
    can_read_all_group_messages: boolean;
    webhook_url: string;
    updates_count: number;
    chats_detected: DiscoveredGroup[];
  } | null>(null);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupChatId, setNewGroupChatId] = useState('');
  const [savingGroup, setSavingGroup] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState<number | null>(null);
  const [editGroupName, setEditGroupName] = useState('');
  const [editGroupChatId, setEditGroupChatId] = useState('');

  const pollTimersRef = useRef<Record<number, number>>({});

  const fetchState = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<ComandosStateResponse>('/api/comandos/state');
      setConfigured(Boolean(res.configured));
      setBotUsername(res.bot_username || '');
      setTokenMasked(res.token_masked || '');
      const grpList = Array.isArray(res.groups) ? res.groups : [];
      setGroups(grpList);
      setExecutions(Array.isArray(res.executions) ? res.executions : []);
      if (Array.isArray(res.quick_commands) && res.quick_commands.length > 0) {
        setQuickCommands(res.quick_commands);
      }
      setSelectedGroupId((prev) => {
        if (prev && grpList.some((g) => String(g.id) === prev)) return prev;
        return grpList[0] ? String(grpList[0].id) : '';
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao carregar aba Comandos.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchState();
    return () => {
      Object.values(pollTimersRef.current).forEach((t) => window.clearInterval(t));
    };
  }, [fetchState]);

  const pollExecutionOnce = useCallback(async (execId: number) => {
    setPollingId(execId);
    try {
      const res = await api.post<{ execution: CommandExecution }>(`/api/comandos/executions/${execId}/poll`, {});
      if (res?.execution) {
        setExecutions((prev) => prev.map((ex) => (ex.id === execId ? res.execution : ex)));
        if (res.execution.status !== 'pending' && pollTimersRef.current[execId]) {
          window.clearInterval(pollTimersRef.current[execId]);
          delete pollTimersRef.current[execId];
        }
      }
    } catch {
      // ignore transient poll failure
    } finally {
      setPollingId((prev) => (prev === execId ? null : prev));
    }
  }, []);

  const startAutoPoll = useCallback(
    (execId: number) => {
      if (pollTimersRef.current[execId]) {
        window.clearInterval(pollTimersRef.current[execId]);
      }
      let attempts = 0;
      const timer = window.setInterval(() => {
        attempts += 1;
        void pollExecutionOnce(execId);
        if (attempts >= 18) {
          window.clearInterval(timer);
          delete pollTimersRef.current[execId];
        }
      }, 2500);
      pollTimersRef.current[execId] = timer;
    },
    [pollExecutionOnce],
  );

  async function handleExecuteCommand(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!selectedGroupId) {
      setError('Selecione um grupo do Telegram.');
      return;
    }
    if (!commandInput.trim()) {
      setError('Digite o comando para enviar.');
      return;
    }
    setSending(true);
    try {
      const res = await api.post<{ success: boolean; execution: CommandExecution }>('/api/comandos/execute', {
        group_id: Number(selectedGroupId),
        command: commandInput.trim(),
      });
      if (res?.execution) {
        setExecutions((prev) => [res.execution, ...prev]);
        startAutoPoll(res.execution.id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao enviar comando para o Telegram.');
      await fetchState();
    } finally {
      setSending(false);
    }
  }

  async function handleSaveBotToken(e: FormEvent) {
    e.preventDefault();
    setConfigMsg(null);
    if (!botTokenInput.trim()) {
      setConfigMsg({ type: 'err', text: 'Informe o Bot Token.' });
      return;
    }
    setSavingToken(true);
    try {
      const res = await api.post<{ success: boolean; bot_username: string; token_masked: string }>('/api/comandos/config', {
        bot_token: botTokenInput.trim(),
      });
      setConfigured(true);
      setBotUsername(res.bot_username || '');
      setTokenMasked(res.token_masked || '');
      setBotTokenInput('');
      setConfigMsg({ type: 'ok', text: `Bot @${res.bot_username} conectado com sucesso!` });
    } catch (err) {
      setConfigMsg({ type: 'err', text: err instanceof ApiError ? err.message : 'Erro ao validar Bot Token.' });
    } finally {
      setSavingToken(false);
    }
  }

  async function handleDiscoverGroups() {
    setDiscovering(true);
    setConfigMsg(null);
    try {
      const [res, diag] = await Promise.all([
        api.get<{ groups: DiscoveredGroup[]; auto_bound?: { name: string; chat_id: string }[] }>('/api/comandos/discover-groups'),
        api.get<any>('/api/comandos/diagnostics').catch(() => null),
      ]);
      if (diag && !diag.error) {
        setDiagInfo(diag);
      }
      const list = Array.isArray(res.groups) ? res.groups : [];
      setDiscoveredGroups(list);
      if (Array.isArray(res.auto_bound) && res.auto_bound.length > 0) {
        await fetchState();
        setConfigMsg({
          type: 'ok',
          text: `Grupo(s) vinculado(s) automaticamente: ${res.auto_bound.map((b) => `${b.name} (${b.chat_id})`).join(', ')}`,
        });
      } else if (list.length === 0) {
        setConfigMsg({
          type: 'err',
          text: 'Nenhum grupo detectado pelo Telegram ainda. Veja o diagnóstico abaixo.',
        });
      }
    } catch (err) {
      setConfigMsg({ type: 'err', text: err instanceof ApiError ? err.message : 'Erro ao descobrir grupos.' });
    } finally {
      setDiscovering(false);
    }
  }

  async function handleAddGroup(name: string, chatId: string) {
    if (!name.trim()) return;
    setSavingGroup(true);
    setConfigMsg(null);
    try {
      await api.post('/api/comandos/groups', { name: name.trim(), chat_id: chatId.trim() });
      setNewGroupName('');
      setNewGroupChatId('');
      await fetchState();
      setConfigMsg({ type: 'ok', text: `Grupo "${name}" salvo!` });
    } catch (err) {
      setConfigMsg({ type: 'err', text: err instanceof ApiError ? err.message : 'Erro ao adicionar grupo.' });
    } finally {
      setSavingGroup(false);
    }
  }

  async function handleSaveGroupEdit(groupId: number) {
    if (!editGroupName.trim()) return;
    setSavingGroup(true);
    setConfigMsg(null);
    try {
      await api.put(`/api/comandos/groups/${groupId}`, {
        name: editGroupName.trim(),
        chat_id: editGroupChatId.trim(),
        is_active: true,
      });
      setEditingGroupId(null);
      await fetchState();
      setConfigMsg({ type: 'ok', text: 'Grupo atualizado!' });
    } catch (err) {
      setConfigMsg({ type: 'err', text: err instanceof ApiError ? err.message : 'Erro ao atualizar grupo.' });
    } finally {
      setSavingGroup(false);
    }
  }

  async function handleDeleteGroup(groupId: number) {
    if (!confirm('Remover este grupo da lista?')) return;
    try {
      await api.delete(`/api/comandos/groups/${groupId}`);
      await fetchState();
    } catch {
      // ignore
    }
  }

  async function handleDeleteExecution(execId: number) {
    try {
      await api.delete(`/api/comandos/executions/${execId}`);
      setExecutions((prev) => prev.filter((ex) => ex.id !== execId));
    } catch {
      // ignore
    }
  }

  const selectedGroup = groups.find((g) => String(g.id) === selectedGroupId);

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="Comandos"
        subtitle="Disparo de comandos operacionais em grupos do Telegram com exibição automática das imagens retornadas"
        actions={
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" onClick={() => void fetchState()} className="gap-2">
              <RefreshCw className="w-4 h-4" />
              Atualizar
            </Button>
            <Button type="button" onClick={() => setShowConfigModal(true)} className="gap-2">
              <Settings className="w-4 h-4" />
              Configurar Telegram
            </Button>
          </div>
        }
      />

      {/* Status Banner */}
      <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center border ${
              configured
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                : 'bg-amber-500/15 border-amber-500/30 text-amber-400'
            }`}
          >
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold flex items-center gap-2">
              <span>Integração Telegram</span>
              {configured ? (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                  Conectado {botUsername ? `(@${botUsername})` : ''}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                  Configuração Pendente
                </span>
              )}
            </div>
            <div className="text-xs text-neutral-400 mt-0.5">
              {configured
                ? `Token ativo: ${tokenMasked} · ${groups.length} grupo(s) cadastrado(s)`
                : 'Configure o Bot Token e o Chat ID do grupo (ex: NET - FO MTP - DDD22) em "Configurar Telegram".'}
            </div>
          </div>
        </div>
      </Card>

      {error && (
        <div className="flex items-center gap-2 p-3.5 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-400">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Command Runner */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold">
          <Terminal className="w-4 h-4 text-sky-400" />
          <span>Executar Comando no Grupo</span>
        </div>

        <form onSubmit={handleExecuteCommand} className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-4">
            <Field label="Grupo do Telegram">
              <Select value={selectedGroupId} onChange={(e) => setSelectedGroupId(e.target.value)}>
                {groups.length === 0 && <option value="">Nenhum grupo cadastrado</option>}
                {groups.map((g) => (
                  <option key={g.id} value={String(g.id)}>
                    {g.name} {g.chat_id ? '' : '(Sem Chat ID)'}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="lg:col-span-6">
            <Field label="Comando">
              <Input
                type="text"
                value={commandInput}
                onChange={(e) => setCommandInput(e.target.value)}
                placeholder="Ex: /grb ipran_claro rjnit"
                className="font-mono"
              />
            </Field>
          </div>

          <div className="lg:col-span-2 pb-4">
            <Button type="submit" disabled={sending || !selectedGroupId} className="w-full gap-2">
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {sending ? 'Enviando...' : 'Executar'}
            </Button>
          </div>
        </form>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-neutral-400">Atalhos:</span>
          {quickCommands.map((cmd) => (
            <button
              key={cmd}
              type="button"
              onClick={() => setCommandInput(cmd)}
              className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 font-mono text-[11px] text-sky-400 cursor-pointer transition"
            >
              {cmd}
            </button>
          ))}
          {selectedGroup && !selectedGroup.chat_id && (
            <span className="text-amber-400 ml-auto text-[11px]">
              Grupo "{selectedGroup.name}" sem Chat ID — clique em Configurar Telegram para vincular.
            </span>
          )}
        </div>
      </Card>

      {/* Results / Images Grid */}
      <div className="space-y-3">
        <div className="text-sm font-bold flex items-center gap-2">
          <ImageIcon className="w-4 h-4 text-emerald-400" />
          <span>Respostas e Imagens Recebidas ({executions.length})</span>
        </div>

        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-neutral-400">
            <Loader2 className="w-5 h-5 animate-spin" />
            Carregando histórico de comandos...
          </div>
        ) : executions.length === 0 ? (
          <Card className="py-12 text-center text-sm text-neutral-400 border-dashed">
            Nenhum comando executado ainda. Selecione um grupo e envie um comando como{' '}
            <code className="text-sky-400">/grb ipran_claro rjnit</code>.
          </Card>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {executions.map((ex) => (
              <Card key={ex.id} className="p-4 space-y-3 flex flex-col">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/30 font-mono text-xs font-bold text-sky-400">
                        {ex.command_text}
                      </span>
                      {ex.status === 'answered' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                          <CheckCircle2 className="w-3 h-3" />
                          Respondido
                        </span>
                      ) : ex.status === 'error' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-500/15 text-red-400 border border-red-500/30">
                          <AlertTriangle className="w-3 h-3" />
                          Erro
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                          <Clock className="w-3 h-3 animate-pulse" />
                          Aguardando Telegram...
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-neutral-400 flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3 h-3" /> {ex.group_name}
                      </span>
                      <span>· Por {ex.executed_by || 'Operador'}</span>
                      <span>· {ex.created_at}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {ex.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => void pollExecutionOnce(ex.id)}
                        disabled={pollingId === ex.id}
                        className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-sky-400 flex items-center gap-1 cursor-pointer"
                        title="Verificar resposta agora"
                      >
                        <RefreshCw className={`w-3 h-3 ${pollingId === ex.id ? 'animate-spin' : ''}`} />
                        Verificar
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDeleteExecution(ex.id)}
                      className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 cursor-pointer"
                      title="Remover"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {ex.error_message && (
                  <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-300">
                    {ex.error_message}
                  </div>
                )}

                {ex.response_text && (
                  <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-xs text-neutral-200 whitespace-pre-wrap">
                    {ex.response_text}
                  </div>
                )}

                {ex.has_image && ex.image_url && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setLightboxExec(ex)}
                      className="w-full rounded-xl overflow-hidden border border-white/15 hover:border-sky-400 transition cursor-pointer bg-black/30"
                    >
                      <img
                        src={ex.image_url}
                        alt={ex.command_text}
                        className="w-full max-h-96 object-contain mx-auto"
                      />
                    </button>
                    <div className="flex justify-end">
                      <a
                        href={ex.image_url}
                        download={`comando_${ex.id}.jpg`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-xs font-semibold text-sky-400"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Baixar Imagem
                      </a>
                    </div>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Modal Configuração Telegram & Grupos */}
      <Modal
        open={showConfigModal}
        onClose={() => setShowConfigModal(false)}
        title="Configurar Telegram & Grupos"
        maxWidth="max-w-2xl"
      >
        <div className="space-y-5">
          {configMsg && (
            <div
              className={`p-3 rounded-xl text-xs border flex items-center gap-2 ${
                configMsg.type === 'ok'
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                  : 'bg-red-500/15 border-red-500/30 text-red-300'
              }`}
            >
              {configMsg.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{configMsg.text}</span>
            </div>
          )}

          {/* Bot Token */}
          <form onSubmit={handleSaveBotToken} className="space-y-2 p-3.5 rounded-xl bg-white/[0.03] border border-white/10">
            <div className="text-xs font-bold">1. Bot Token do Telegram (@BotFather)</div>
            <p className="text-[11px] text-neutral-400">
              {configured
                ? `Bot conectado: @${botUsername || 'Telegram'} (${tokenMasked}). Cole um novo token abaixo apenas se quiser alterar.`
                : 'Informe o token do Bot criado no @BotFather e adicione esse bot nos grupos desejados (ex: NET - FO MTP - DDD22).'}
            </p>
            <div className="flex gap-2">
              <Input
                type="password"
                value={botTokenInput}
                onChange={(e) => setBotTokenInput(e.target.value)}
                placeholder="Ex: 123456789:ABCdefGHIjklMNOpqrsTUVwxyz"
              />
              <Button type="submit" disabled={savingToken} className="shrink-0">
                {savingToken ? 'Validando...' : 'Salvar Token'}
              </Button>
            </div>
          </form>

          {/* Descobrir Grupos */}
          <div className="space-y-2 p-3.5 rounded-xl bg-white/[0.03] border border-white/10">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold">2. Grupos Autorizados</div>
                <div className="text-[11px] text-neutral-400">
                  1) Adicione <strong>@{botUsername || 'seu_bot'}</strong> no grupo (ex: <strong>NET - FO MTP - DDD22</strong>). 2) Envie um comando ou mensagem no grupo (ou torne o bot administrador) e clique em <strong>Descobrir Grupos</strong>.
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => void handleDiscoverGroups()}
                disabled={discovering || !configured}
                className="shrink-0 gap-1.5 text-xs"
              >
                {discovering ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                Descobrir Grupos
              </Button>
            </div>

            {diagInfo && (
              <div className="p-2.5 rounded-xl bg-black/25 border border-white/10 text-[11px] space-y-1 text-neutral-300">
                <div>
                  <strong>Diagnóstico (@{diagInfo.bot_username}):</strong>{' '}
                  Leitura total de grupos (Privacy Mode):{' '}
                  <span className={diagInfo.can_read_all_group_messages ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                    {diagInfo.can_read_all_group_messages ? 'Liberada (OFF)' : 'Restrita (ON — torne o bot Admin ou desative via /setprivacy no @BotFather)'}
                  </span>
                </div>
                <div>
                  Updates recentes recebidos: <strong>{diagInfo.updates_count}</strong> · Grupos detectados:{' '}
                  <strong>{diagInfo.chats_detected?.length || 0}</strong>
                  {diagInfo.webhook_url ? ` · Webhook ativo: ${diagInfo.webhook_url}` : ''}
                </div>
              </div>
            )}

            {discoveredGroups.length > 0 && (
              <div className="space-y-1.5 pt-2">
                <div className="text-[11px] font-semibold text-sky-400">Grupos encontrados no Telegram:</div>
                {discoveredGroups.map((dg) => (
                  <div
                    key={dg.chat_id}
                    className="flex items-center justify-between p-2 rounded-lg bg-sky-500/10 border border-sky-500/25 text-xs"
                  >
                    <div>
                      <span className="font-bold">{dg.name}</span>{' '}
                      <span className="text-neutral-400 font-mono">({dg.chat_id})</span>
                    </div>
                    <Button
                      type="button"
                      onClick={() => void handleAddGroup(dg.name, dg.chat_id)}
                      disabled={savingGroup}
                      className="text-xs py-1 px-2.5"
                    >
                      Adicionar
                    </Button>
                  </div>
                ))}
              </div>
            )}

            {/* Lista atual */}
            <div className="space-y-2 pt-2">
              {groups.map((g) => (
                <div key={g.id} className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-xs">
                  {editingGroupId === g.id ? (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <Input
                        value={editGroupName}
                        onChange={(e) => setEditGroupName(e.target.value)}
                        placeholder="Nome do grupo"
                        className="sm:col-span-5"
                      />
                      <Input
                        value={editGroupChatId}
                        onChange={(e) => setEditGroupChatId(e.target.value)}
                        placeholder="Chat ID (ex: -100...)"
                        className="sm:col-span-4 font-mono"
                      />
                      <div className="sm:col-span-3 flex gap-1.5 justify-end">
                        <Button type="button" onClick={() => void handleSaveGroupEdit(g.id)} disabled={savingGroup}>
                          Salvar
                        </Button>
                        <Button type="button" variant="ghost" onClick={() => setEditingGroupId(null)}>
                          <X className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold">{g.name}</span>
                        <span className="ml-2 font-mono text-[11px] text-neutral-400">
                          {g.chat_id ? `Chat ID: ${g.chat_id}` : 'Chat ID pendente'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingGroupId(g.id);
                            setEditGroupName(g.name);
                            setEditGroupChatId(g.chat_id);
                          }}
                          className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] cursor-pointer"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteGroup(g.id)}
                          className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Adicionar grupo manual */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-white/10">
              <Input
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="Nome (ex: NET - FO MTP - DDD22)"
                className="sm:col-span-5"
              />
              <Input
                value={newGroupChatId}
                onChange={(e) => setNewGroupChatId(e.target.value)}
                placeholder="Chat ID (ex: -1001234567890)"
                className="sm:col-span-4 font-mono"
              />
              <Button
                type="button"
                onClick={() => void handleAddGroup(newGroupName, newGroupChatId)}
                disabled={savingGroup || !newGroupName.trim()}
                className="sm:col-span-3 gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      {/* Lightbox Imagem */}
      <Modal
        open={Boolean(lightboxExec)}
        onClose={() => setLightboxExec(null)}
        title={lightboxExec ? `${lightboxExec.command_text} — ${lightboxExec.group_name}` : ''}
        maxWidth="max-w-4xl"
      >
        {lightboxExec?.image_url && (
          <div className="space-y-3">
            <img
              src={lightboxExec.image_url}
              alt={lightboxExec.command_text}
              className="w-full max-h-[75vh] object-contain rounded-xl bg-black/40"
            />
            <div className="flex justify-end">
              <a
                href={lightboxExec.image_url}
                download={`comando_${lightboxExec.id}.jpg`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-xs font-semibold text-sky-400"
              >
                <Download className="w-4 h-4" />
                Baixar Imagem
              </a>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
