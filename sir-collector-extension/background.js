import {
  REC_PATH,
  RAL_PATH,
  F_FILTRO,
  F_LISTA,
  HEAD_RAL,
  HEAD_REC,
  decodificarBytes,
  juntarUrl,
  quadros,
  formularios,
  ehLogin,
  linhasTabela,
  linkDaCelula,
  ehCfAlvo,
  extrairRecsDaPagina,
  formatarAssociadas,
  filtrarLinhasDados,
  contarRalQual,
  ordenarRedes,
} from './parser.js';

const ALARM_NAME = 'gestao_externa_auto_collect';
const CACHE_ASSOC_KEY = 'sir_ext_cache_ass';
const SESSION_PASS_KEY = 'sirPassSession';
const FETCH_TIMEOUT_MS = 40000;

let activeRunPromise = null;
let runGeneration = 0;

function formatNowBr() {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${dd}/${mm}, ${hh}:${mi}:${ss}`;
}

function shortPath(urlStr) {
  try {
    const u = new URL(urlStr);
    return u.pathname + (u.search || '');
  } catch {
    return String(urlStr || '');
  }
}

function pushLog(logs, msg) {
  logs.push(String(msg || '').slice(0, 220));
  if (logs.length > 45) logs.shift();
}

async function loadBundledConfig() {
  try {
    const res = await fetch(chrome.runtime.getURL('config.json'));
    const json = await res.json();
    return {
      portalUrl: String(json.portalUrl || 'https://gestaoredeexterna.shardweb.app').replace(/\/+$/, ''),
      syncToken: String(json.syncToken || ''),
    };
  } catch {
    return {
      portalUrl: 'https://gestaoredeexterna.shardweb.app',
      syncToken: 'sgo_8f4c19a7e2b64d0391f5c8a2d7e4b609',
    };
  }
}

async function getConfig() {
  const defaults = await loadBundledConfig();
  const data = await chrome.storage.local.get([
    'portalUrl',
    'syncToken',
    'collectorId',
    'collectorName',
    'authMode',
    'sirUser',
    'sirPass',
    'rememberLogin',
    'sirNetwork',
    'rede2Url',
    'collectorEnabled',
  ]);

  let collectorId = data.collectorId;
  if (!collectorId) {
    collectorId = 'ext_' + Math.random().toString(36).slice(2, 10) + '_' + Date.now().toString(36);
    await chrome.storage.local.set({ collectorId });
  }

  let sessionPass = '';
  if (chrome.storage.session) {
    try {
      const s = await chrome.storage.session.get([SESSION_PASS_KEY]);
      sessionPass = String(s[SESSION_PASS_KEY] || '');
    } catch { /* ignore */ }
  }

  const rememberLogin = data.rememberLogin !== false;
  const sirPass = (rememberLogin && data.sirPass) ? String(data.sirPass) : sessionPass;

  return {
    portalUrl: String(data.portalUrl || defaults.portalUrl).trim().replace(/\/+$/, ''),
    syncToken: String(data.syncToken || defaults.syncToken).trim(),
    collectorId,
    collectorName: String(data.collectorName || '').trim(),
    authMode: data.authMode === 'session' ? 'session' : 'login',
    sirUser: String(data.sirUser || '').trim(),
    sirPass,
    rememberLogin,
    sirNetwork: data.sirNetwork || 'auto',
    rede2Url: String(data.rede2Url || '').trim().replace(/\/+$/, ''),
    collectorEnabled: data.collectorEnabled !== false,
  };
}

async function setSessionPass(pass) {
  if (!chrome.storage.session) return;
  try {
    if (pass) await chrome.storage.session.set({ [SESSION_PASS_KEY]: pass });
    else await chrome.storage.session.remove([SESSION_PASS_KEY]);
  } catch { /* ignore */ }
}

async function setBadge(text, color, title) {
  try {
    await chrome.action.setBadgeText({ text });
    await chrome.action.setBadgeBackgroundColor({ color });
    if (title && chrome.action.setTitle) {
      await chrome.action.setTitle({ title });
    }
  } catch { /* ignore */ }
}

async function sirFetch(url, { method = 'GET', campos = null, referer = null, timeoutMs = FETCH_TIMEOUT_MS } = {}, logs = []) {
  let targetUrl = url;
  const opts = {
    method,
    credentials: 'include',
    redirect: 'follow',
    cache: 'no-store',
  };

  if (campos && Object.keys(campos).length > 0) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(campos)) {
      params.append(k, String(v ?? ''));
    }
    if (method.toUpperCase() === 'GET') {
      const sep = targetUrl.includes('?') ? '&' : '?';
      targetUrl = `${targetUrl}${sep}${params.toString()}`;
    } else {
      opts.headers = {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        ...(referer ? { Referer: referer } : {}),
      };
      opts.body = params.toString();
    }
  } else if (referer) {
    opts.headers = { Referer: referer };
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  opts.signal = ctrl.signal;

  let res;
  try {
    res = await fetch(targetUrl, opts);
  } finally {
    clearTimeout(timer);
  }

  const buf = await res.arrayBuffer();
  const html = decodificarBytes(buf);
  const resUrl = res.url || targetUrl;
  const frameNames = quadros(html).map((q) => q.nome).filter(Boolean).join(',');
  const tables = (html.match(/<table\b/gi) || []).length;
  const forms = (html.match(/<form\b/gi) || []).length;
  const loginFlag = ehLogin(html);
  pushLog(logs, `${method} ${shortPath(url)} -> ${res.status} ${shortPath(resUrl)} | q:[${frameNames}] f:${forms} t:${tables} login:${loginFlag}`);
  return { html, url: resUrl, status: res.status, loginFlag };
}

async function resolveActiveNetwork(pref, customRede2Url, logs) {
  const candidates = ordenarRedes(pref, customRede2Url);
  let lastErr = '';
  for (const cand of candidates) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      const res = await fetch(cand.base + cand.entry, {
        method: 'GET',
        credentials: 'include',
        redirect: 'follow',
        cache: 'no-store',
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (res.status > 0) {
        pushLog(logs, `Base ativa: ${cand.label} (${cand.base}) [${res.status}]`);
        return cand;
      }
    } catch (err) {
      clearTimeout(timer);
      lastErr = err?.name === 'AbortError' ? 'timeout' : (err?.message || String(err));
      pushLog(logs, `Base falhou: ${cand.label} (${lastErr})`);
    }
  }
  throw new Error(`rede:${lastErr || 'nenhum servidor SIR respondeu'}`);
}

async function findLoginForm(url, depth, logs) {
  const page = await sirFetch(url, {}, logs);
  for (const form of formularios(page.html)) {
    const keys = Object.keys(form.campos);
    if (keys.includes('usuario') || keys.some((k) => /^(usuario|login|user)/i.test(k))) {
      return { form, url: page.url };
    }
  }
  if (depth < 3) {
    for (const q of quadros(page.html)) {
      try {
        const found = await findLoginForm(juntarUrl(page.url, q.src), depth + 1, logs);
        if (found) return found;
      } catch { /* ignore */ }
    }
  }
  return null;
}

async function autenticarSir(usuario, senha, pref, customRede2Url, logs) {
  if (!usuario || !senha) {
    throw new Error('credenciais:Informe usuário e senha do SIR, ou troque para "Sessão aberta".');
  }
  const rede = await resolveActiveNetwork(pref, customRede2Url, logs);
  let found = await findLoginForm(rede.base + rede.entry, 0, logs);
  if (!found) {
    found = await findLoginForm(rede.base + '/', 0, logs);
  }
  if (!found) {
    const testRec = await sirFetch(rede.base + REC_PATH, {}, logs);
    if (!testRec.loginFlag && /<table\b/i.test(testRec.html)) {
      pushLog(logs, 'Sessão SIR já estava autenticada neste navegador.');
      return rede;
    }
    throw new Error('estrutura:não achei a tela de login do SIR');
  }

  const f = found.form;
  const campos = { ...f.campos };
  const keys = Object.keys(campos);
  const uKey = keys.find((k) => /^(usuario|login|user)/i.test(k));
  const pKey = keys.find((k) => /^(senha|pass)/i.test(k));
  if (!uKey || !pKey) {
    throw new Error('estrutura:campos de usuário/senha não encontrados');
  }
  campos[uKey] = usuario;
  campos[pKey] = senha;
  const btns = Object.entries(f.botoes);
  if (btns.length > 0) {
    campos[btns[0][0]] = btns[0][1];
  }

  await sirFetch(juntarUrl(found.url, f.action), { method: f.method, campos, referer: found.url }, logs);
  const checkRec = await sirFetch(rede.base + REC_PATH, {}, logs);
  if (checkRec.loginFlag) {
    throw new Error('login:Usuário ou senha do SIR recusados.');
  }
  return rede;
}

async function validarSessaoSir(pref, customRede2Url, logs) {
  const rede = await resolveActiveNetwork(pref, customRede2Url, logs);
  const testRec = await sirFetch(rede.base + REC_PATH, {}, logs);
  if (testRec.loginFlag || !/<table\b/i.test(testRec.html)) {
    throw new Error('login:Sessão do SIR não está aberta ou expirou no navegador.');
  }
  return rede;
}

async function coletarRec(baseUrl, isRetry, logs) {
  const res = await sirFetch(baseUrl + REC_PATH, {}, logs);
  if (res.loginFlag) throw new Error('sessao');
  if (!/<table\b/i.test(res.html)) {
    throw isRetry ? new Error('vazio:REC (página sem tabela mesmo após reconectar)') : new Error('sessao');
  }
  const tab = linhasTabela(res.html);
  const linhas = filtrarLinhasDados(tab, HEAD_REC);
  return { linhas, n: linhas.length };
}

async function acharTabelaRal(html, url, depth, logs) {
  const tab = linhasTabela(html);
  if (tab.cols === HEAD_RAL.length && tab.linhas.length > 0) {
    tab.url = url;
    return tab;
  }
  if (depth >= 4) return null;
  const frames = quadros(html);
  const ordered = [
    ...frames.filter((q) => F_LISTA.includes(q.nome)),
    ...frames.filter((q) => !F_LISTA.includes(q.nome) && q.nome !== F_FILTRO),
  ];
  for (const q of ordered) {
    const sub = await sirFetch(juntarUrl(url, q.src), { referer: url }, logs);
    if (sub.loginFlag) throw new Error('sessao');
    const found = await acharTabelaRal(sub.html, sub.url, depth + 1, logs);
    if (found) return found;
  }
  return null;
}

async function explorarAssociadas(html, url, numRal, depth, foundMap, logs) {
  const res = extrairRecsDaPagina(html, numRal, foundMap);
  if (depth < 3) {
    for (const q of res.quadros) {
      try {
        const sub = await sirFetch(juntarUrl(url, q.src), { referer: url }, logs);
        if (sub.loginFlag) throw new Error('sessao');
        await explorarAssociadas(sub.html, sub.url, numRal, depth + 1, foundMap, logs);
      } catch (err) {
        if (err?.message === 'sessao') throw err;
      }
    }
  }
}

async function coletarAssociadas(tabelaRal, logs) {
  const cached = (await chrome.storage.local.get([CACHE_ASSOC_KEY]))[CACHE_ASSOC_KEY] || { ciclo: 0, itens: {} };
  const ciclo = (cached.ciclo || 0) + 1;
  const itens = cached.itens || {};
  const linhasOut = [];
  let nRalAss = 0;
  let nRecAss = 0;

  for (let i = 0; i < tabelaRal.linhas.length; i++) {
    const row = tabelaRal.linhas[i];
    if (row[0] === HEAD_RAL[0] && row[1] === HEAD_RAL[1]) continue;

    let assocStr = '';
    const numRal = row[3] || '';
    const qtdAss = parseInt(String(row[8] || '').replace(/\D/g, ''), 10) || 0;
    const cfAlvo = ehCfAlvo(row[7] || '');

    if (qtdAss > 0 && cfAlvo && /^RAL/i.test(numRal)) {
      nRalAss++;
      const prev = itens[numRal];
      if (prev && prev.n === qtdAss && (ciclo - prev.ciclo) < 7) {
        assocStr = prev.val;
      } else {
        const href = linkDaCelula(tabelaRal.brutas[i]?.[8] || '');
        if (!href) {
          if (prev) assocStr = prev.val;
        } else {
          try {
            const det = await sirFetch(juntarUrl(tabelaRal.url, href), { referer: tabelaRal.url }, logs);
            if (det.loginFlag) throw new Error('sessao');
            const foundMap = {};
            await explorarAssociadas(det.html, det.url, numRal, 0, foundMap, logs);
            assocStr = formatarAssociadas(foundMap);
            itens[numRal] = { n: qtdAss, val: assocStr, ciclo };
          } catch (err) {
            if (err?.message === 'sessao') throw err;
            if (prev) assocStr = prev.val;
          }
        }
      }
      if (assocStr) {
        nRecAss += assocStr.split(' | ').length;
      }
    }
    linhasOut.push([...row, assocStr]);
  }

  const activeRals = new Set(tabelaRal.linhas.map((r) => r[3]));
  for (const key of Object.keys(itens)) {
    if (!activeRals.has(key)) delete itens[key];
  }
  await chrome.storage.local.set({ [CACHE_ASSOC_KEY]: { ciclo, itens } });
  pushLog(logs, `Associadas: ${nRecAss} RECs em ${nRalAss} RALs`);
  return { linhas: linhasOut, nRalAss, nRecAss };
}

async function coletarRal(baseUrl, logs) {
  const framePage = await sirFetch(baseUrl + RAL_PATH, {}, logs);
  if (framePage.loginFlag) throw new Error('sessao');

  const filtroFrame = quadros(framePage.html).find((q) => q.nome === F_FILTRO || q.src.toLowerCase().includes('filtro'));
  if (!filtroFrame) {
    throw new Error(`estrutura:quadro ${F_FILTRO} não encontrado`);
  }

  const filtroPage = await sirFetch(juntarUrl(framePage.url, filtroFrame.src), { referer: framePage.url }, logs);
  if (filtroPage.loginFlag) throw new Error('sessao');

  const form = formularios(filtroPage.html).find((f) => Object.prototype.hasOwnProperty.call(f.selects, 'indic_tipo_recup'));
  if (!form) {
    throw new Error('estrutura:filtro de tipo (indic_tipo_recup) não encontrado');
  }

  const opts = form.selects.indic_tipo_recup || [];
  if (!opts.includes('RAL')) {
    throw new Error(`estrutura:opção RAL não existe no filtro (${opts.join(',')})`);
  }

  const campos = { ...form.campos, indic_tipo_recup: 'RAL' };
  if (Object.prototype.hasOwnProperty.call(form.botoes, 'confirma')) {
    campos.confirma = form.botoes.confirma;
  } else if (Object.keys(form.botoes).length > 0) {
    const [bk, bv] = Object.entries(form.botoes)[0];
    campos[bk] = bv;
  }

  const postRes = await sirFetch(juntarUrl(filtroPage.url, form.action), {
    method: form.method,
    campos,
    referer: filtroPage.url,
  }, logs);
  if (postRes.loginFlag) throw new Error('sessao');

  let tabela = await acharTabelaRal(postRes.html, postRes.url, 0, logs);
  if (!tabela) {
    const retry = await sirFetch(baseUrl + RAL_PATH, {}, logs);
    if (retry.loginFlag) throw new Error('sessao');
    tabela = await acharTabelaRal(retry.html, retry.url, 0, logs);
  }
  if (!tabela) {
    throw new Error('estrutura:lista de RAL (13 colunas) não encontrada após o filtro');
  }

  // Valida que há linhas válidas além do cabeçalho
  const ralDados = filtrarLinhasDados(tabela, HEAD_RAL);
  const { ral, qual } = contarRalQual(ralDados);
  const assoc = await coletarAssociadas(tabela, logs);

  return {
    linhas: assoc.linhas,
    ral,
    qual,
    nRalAss: assoc.nRalAss,
    nRecAss: assoc.nRecAss,
  };
}

async function postIngestViaOpenPortalTab(payload, syncToken, logs) {
  try {
    if (!chrome.tabs || !chrome.scripting) return null;
    const tabs = await chrome.tabs.query({
      url: [
        'https://gestaoredeexterna.shardweb.app/*',
        'https://gestaoredeexterna.com.br/*',
        'https://www.gestaoredeexterna.com.br/*',
      ],
    });
    for (const tab of tabs) {
      if (!tab?.id) continue;
      try {
        const resArr = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: async (url, token, bodyStr) => {
            const r = await fetch(url, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-SIR-Sync-Token': token,
              },
              body: bodyStr,
            });
            const text = await r.text();
            return { ok: r.ok, status: r.status, text };
          },
          args: [`${new URL(tab.url).origin}/api/grafana/sir-ingest`, syncToken, JSON.stringify(payload)],
        });
        const r = resArr?.[0]?.result;
        if (r) {
          pushLog(logs, `Relay via aba do portal (tab ${tab.id}) -> HTTP ${r.status}`);
          let parsed = {};
          try { parsed = JSON.parse(r.text || '{}'); } catch { /* ignore */ }
          return { ok: r.ok, status: r.status, data: parsed };
        }
      } catch (e) {
        pushLog(logs, `Relay na aba ${tab.id} falhou: ${e?.message || 'erro'}`);
      }
    }
  } catch (e) {
    pushLog(logs, `Busca de aba do portal falhou: ${e?.message || 'erro'}`);
  }
  return null;
}

async function enviarAoPortal(cfg, payload, logs) {
  const candidates = [];
  if (cfg.portalUrl) candidates.push(cfg.portalUrl);
  for (const u of [
    'https://gestaoredeexterna.shardweb.app',
    'https://gestaoredeexterna.com.br',
    'https://www.gestaoredeexterna.com.br',
  ]) {
    if (!candidates.includes(u)) candidates.push(u);
  }

  let resp = null;
  let data = {};
  let lastErr = null;
  const bodyStr = JSON.stringify(payload);

  for (const basePortal of candidates) {
    const ingestUrl = `${basePortal}/api/grafana/sir-ingest`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 45000);
    try {
      resp = await fetch(ingestUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-SIR-Sync-Token': cfg.syncToken,
        },
        body: bodyStr,
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      const text = await resp.text().catch(() => '');
      try { data = JSON.parse(text || '{}'); } catch { data = {}; }
      pushLog(logs, `POST ${ingestUrl} -> ${resp.status} | CFs:[${(data.cfs_collected || []).join(',')}] ativos:${data.active_collectors || 1}`);
      if (resp.ok || resp.status === 401 || resp.status === 409 || resp.status === 503) break;
    } catch (e) {
      clearTimeout(timer);
      lastErr = e;
      pushLog(logs, `Falha em ${ingestUrl}: ${e?.name === 'AbortError' ? 'timeout' : (e?.message || 'erro')}`);
    }
  }

  if (!resp || resp.status === 403) {
    const relay = await postIngestViaOpenPortalTab(payload, cfg.syncToken, logs);
    if (relay && relay.ok) {
      return { ok: true, status: relay.status, data: relay.data || {} };
    }
  }

  if (!resp) {
    throw new Error(`portal:rede ${lastErr?.message || 'Portal inacessível'}`);
  }
  if (!resp.ok) {
    if (resp.status === 403) {
      throw new Error('portal:HTTP 403 (Cloudflare/VPN). Abra o portal em uma aba e clique em Atualizar agora.');
    }
    if (resp.status === 401) {
      throw new Error('portal:Token de sincronização inválido (HTTP 401).');
    }
    throw new Error(`portal:${data?.error || `Portal retornou HTTP ${resp.status}`}`);
  }
  return { ok: true, status: resp.status, data };
}

function formatFriendlyError(rawErr, authMode) {
  const s = String(rawErr || '');
  const [kind, ...rest] = s.split(':');
  const detail = rest.join(':').trim();
  switch (kind) {
    case 'credenciais':
      return detail || 'Informe usuário e senha do SIR, ou troque para "Sessão aberta".';
    case 'login':
      return authMode === 'session'
        ? 'Sessão do SIR não está aberta ou expirou no navegador. Entre no SIR em uma aba ou use "Login do SIR".'
        : (detail || 'O SIR recusou seu usuário ou senha.');
    case 'rede':
      return 'Não foi possível alcançar o SIR na intranet. Verifique se está na rede Claro ou VPN.';
    case 'estrutura':
      return `A tela do SIR veio diferente do esperado (${detail}).`;
    case 'formato':
      return `A tabela do SIR veio com formato inesperado (${detail}).`;
    case 'vazio':
      return `A lista (${detail}) veio vazia. Tentaremos novamente em 60s.`;
    case 'portal':
      return detail || 'Erro ao enviar dados para o portal Gestão Rede Externa.';
    default:
      return s || 'Erro inesperado durante a coleta.';
  }
}

async function runCollection(manual = false, transientCreds = null, gen = runGeneration) {
  const cfg = await getConfig();
  if (transientCreds) {
    if (transientCreds.sirUser) cfg.sirUser = String(transientCreds.sirUser).trim();
    if (transientCreds.sirPass) {
      cfg.sirPass = String(transientCreds.sirPass);
      await setSessionPass(cfg.sirPass);
    }
  }

  if (!cfg.collectorEnabled && !manual) {
    return { ok: false, skipped: true };
  }

  if (cfg.collectorEnabled) {
    const existingAlarm = await chrome.alarms.get(ALARM_NAME);
    if (!existingAlarm || existingAlarm.periodInMinutes !== 1) {
      await chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 });
    }
  }

  const logs = [];
  const pipeline = [
    { key: 'conn', label: '1. Conexão SIR', state: 'run', detail: 'Testando rede...' },
    { key: 'auth', label: '2. Login / Sessão', state: 'wait', detail: 'Aguardando' },
    { key: 'extract', label: '3. Retirada da Base', state: 'wait', detail: 'Aguardando' },
    { key: 'send', label: '4. Envio ao Portal', state: 'wait', detail: 'Aguardando' },
    { key: 'db', label: '5. Chegada no Banco', state: 'wait', detail: 'Aguardando' },
  ];
  const setPipe = async (key, state, detail) => {
    const step = pipeline.find((s) => s.key === key);
    if (step) {
      step.state = state;
      step.detail = detail;
    }
    await chrome.storage.local.set({ pipelineSteps: pipeline.map((s) => ({ ...s })) });
  };

  await chrome.storage.local.set({
    statusKey: 'collecting',
    statusLabel: 'COLETANDO...',
    statusTitle: 'Coletando e enviando dados...',
    statusDesc: 'Lendo REC, RAL, Qualidade e Associadas no SIR.',
    warningMsg: '',
    lastError: '',
    pipelineSteps: pipeline.map((s) => ({ ...s })),
  });
  await setBadge('...', '#f59e0b', 'Gestão Rede Externa: Coletando SIR...');

  try {
    let rede;
    const conectar = async () => {
      if (cfg.authMode === 'session') {
        return validarSessaoSir(cfg.sirNetwork, cfg.rede2Url, logs);
      }
      return autenticarSir(cfg.sirUser, cfg.sirPass, cfg.sirNetwork, cfg.rede2Url, logs);
    };

    rede = await conectar();
    if (gen !== runGeneration) return { ok: false, cancelled: true };

    await setPipe('conn', 'ok', `${rede.label} ativa`);
    await setPipe('auth', 'ok', 'Sessão SIR ativa');
    await setPipe('extract', 'run', 'Extraindo REC e RAL...');

    let recData;
    let ralData;
    try {
      recData = await coletarRec(rede.base, false, logs);
      ralData = await coletarRal(rede.base, logs);
    } catch (err) {
      if (err?.message === 'sessao') {
        pushLog(logs, 'Sessão SIR expirou durante a coleta; reconectando...');
        rede = await conectar();
        recData = await coletarRec(rede.base, true, logs);
        ralData = await coletarRal(rede.base, logs);
      } else {
        throw err;
      }
    }

    if (gen !== runGeneration) return { ok: false, cancelled: true };

    const counts = {
      ral: ralData.ral,
      rec: recData.n,
      qual: ralData.qual,
      assoc: ralData.nRecAss || 0,
    };

    await setPipe('extract', 'ok', `${counts.rec} REC · ${counts.ral} RAL · ${counts.qual} QUAL`);
    await setPipe('send', 'run', 'Enviando para o portal...');

    // Monta rows limpas exatamente no formato que _sir_table_rows_to_dicts do app.py espera
    const cleanRows = [];
    if (recData.linhas.length > 0) {
      cleanRows.push(HEAD_REC, ...recData.linhas);
    }
    if (ralData.linhas.length > 0) {
      cleanRows.push([...HEAD_RAL, 'RECs Assoc.'], ...ralData.linhas);
    }

    const ingestPayload = {
      collector_id: cfg.collectorId,
      collector_name: cfg.collectorName || cfg.sirUser || undefined,
      collector_kind: 'extension',
      sir_network: rede.label,
      rows: cleanRows,
      counts,
      manual,
    };

    const portalRes = await enviarAoPortal(cfg, ingestPayload, logs);
    if (gen !== runGeneration) return { ok: false, cancelled: true };

    await setPipe('send', 'ok', `HTTP ${portalRes.status} enviado`);
    await setPipe('db', 'run', 'Validando gravação...');

    const data = portalRes.data || {};
    const finalCounts = data.counts ? { ...counts, ...data.counts } : counts;
    const total = (finalCounts.ral || 0) + (finalCounts.rec || 0) + (finalCounts.qual || 0);
    const cfsList = data.cfs_collected || [];
    const nowStr = formatNowBr();

    if ((total === 0 && cfsList.length === 0) || data.db_saved === false) {
      const warn = data.warning || 'Tabela recebida sem linhas válidas de RAL/REC (CFs vazias).';
      pushLog(logs, `AVISO: ${warn}`);
      await setPipe('db', 'err', '0 gravado (CFs vazias)');
      await chrome.storage.local.set({
        statusKey: 'warning',
        statusLabel: 'SEM DADOS SIR',
        statusTitle: 'Nenhuma tarefa RAL/REC extraída',
        statusDesc: warn,
        warningMsg: warn,
        counts: finalCounts,
        cfsCollected: [],
        activeCollectors: data.active_collectors || 1,
        activeNetwork: rede.label,
        diagnosticLog: logs.join('\n'),
      });
      await setBadge('0', '#f59e0b', 'Gestão Rede Externa: Nenhuma tarefa extraída');
      return { ok: false, error: warn };
    }

    await setPipe('db', 'ok', `Gravado (${cfsList.length} CFs · ${data.saved_at || nowStr})`);
    await chrome.storage.local.set({
      statusKey: 'ok',
      statusLabel: 'SINCRONIZADO',
      statusTitle: 'Coletor ativo e sincronizado',
      statusDesc: `Atualização automática a cada 60 segundos (${rede.label}).`,
      warningMsg: '',
      lastSyncAt: nowStr,
      lastError: '',
      counts: finalCounts,
      cfsCollected: cfsList,
      activeCollectors: data.active_collectors || 1,
      activeNetwork: rede.label,
      diagnosticLog: logs.join('\n'),
    });

    await setBadge(
      String(total),
      '#10b981',
      `Gestão Rede Externa (${nowStr})\nRAL: ${finalCounts.ral || 0} | REC: ${finalCounts.rec || 0} | QUAL: ${finalCounts.qual || 0} | ASSOC: ${finalCounts.assoc || 0}`
    );

    return { ok: true, data };
  } catch (err) {
    if (gen !== runGeneration) return { ok: false, cancelled: true };
    const rawMsg = err?.name === 'AbortError' ? 'rede:Tempo esgotado na conexão' : (err?.message || String(err));
    const friendly = formatFriendlyError(rawMsg, cfg.authMode);
    pushLog(logs, `ERRO: ${rawMsg}`);

    const kind = String(rawMsg).split(':')[0];
    if (kind === 'rede') await setPipe('conn', 'err', 'Sem resposta SIR');
    else if (kind === 'credenciais' || kind === 'login') await setPipe('auth', 'err', 'Falha de login/sessão');
    else if (kind === 'portal') await setPipe('send', 'err', 'Erro no envio');
    else await setPipe('extract', 'err', 'Erro na extração');

    const isExpired = kind === 'login' || kind === 'credenciais';
    await chrome.storage.local.set({
      statusKey: isExpired ? 'expired' : 'error',
      statusLabel: isExpired ? 'LOGIN / SESSÃO' : 'ERRO',
      statusTitle: isExpired ? 'Falha de autenticação no SIR' : 'Erro na sincronização',
      statusDesc: friendly,
      warningMsg: friendly,
      lastError: friendly,
      diagnosticLog: logs.join('\n'),
    });
    await setBadge('ERR', '#ef4444', `Gestão Rede Externa: ${friendly}`);
    return { ok: false, error: friendly };
  }
}

function triggerCollection(manual = false, transientCreds = null, forceRestart = false) {
  if (forceRestart) {
    runGeneration++;
  } else if (activeRunPromise) {
    return activeRunPromise;
  }
  const gen = runGeneration;
  activeRunPromise = runCollection(manual, transientCreds, gen).finally(() => {
    if (runGeneration === gen) {
      activeRunPromise = null;
    }
  });
  return activeRunPromise;
}

async function syncAlarmState() {
  const { collectorEnabled } = await chrome.storage.local.get(['collectorEnabled']);
  if (collectorEnabled === false) {
    await chrome.alarms.clear(ALARM_NAME);
    await setBadge('OFF', '#64748b', 'Gestão Rede Externa: Coletor desligado');
    return false;
  }
  await chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 });
  return true;
}

chrome.runtime.onInstalled.addListener(async () => {
  if (await syncAlarmState()) {
    await triggerCollection(false);
  }
});

chrome.runtime.onStartup.addListener(async () => {
  if (await syncAlarmState()) {
    await triggerCollection(false);
  }
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === ALARM_NAME) {
    await triggerCollection(false);
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    if (msg?.action === 'collectNow') {
      const res = await triggerCollection(true, msg.transientCreds || null, Boolean(msg.forceRestart));
      sendResponse(res);
      return;
    }

    if (msg?.action === 'toggleCollector') {
      const enabled = Boolean(msg.enabled);
      runGeneration++;
      await chrome.storage.local.set({
        collectorEnabled: enabled,
        ...(enabled
          ? {
              statusKey: 'idle',
              statusLabel: 'LIGANDO...',
              statusTitle: 'Coletor ativado',
              statusDesc: 'Iniciando sincronização automática...',
            }
          : {
              statusKey: 'off',
              statusLabel: 'DESLIGADO',
              statusTitle: 'Coletor pausado',
              statusDesc: 'Clique em "Ligar Coletor" para retomar a coleta automática.',
            }),
      });
      await syncAlarmState();
      if (enabled) {
        const res = await triggerCollection(true, msg.transientCreds || null, true);
        sendResponse({ ok: true, enabled, res });
      } else {
        sendResponse({ ok: true, enabled });
      }
      return;
    }

    if (msg?.action === 'forgetLogin') {
      runGeneration++;
      await chrome.storage.local.remove(['sirUser', 'sirPass', 'collectorName', CACHE_ASSOC_KEY]);
      await setSessionPass('');
      await chrome.storage.local.set({ rememberLogin: false });
      sendResponse({ ok: true });
      return;
    }

    sendResponse({ ok: false, error: 'Ação desconhecida' });
  })().catch((err) => {
    sendResponse({ ok: false, error: err?.message || String(err) });
  });
  return true;
});
