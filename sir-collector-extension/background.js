const DEFAULT_REDE1 = 'http://10.13.54.150:20020';
const DEFAULT_REDE2 = 'http://10.13.54.150:20020';
const DEFAULT_PORTAL_URL = 'https://gestaoredeexterna.com.br';
const DEFAULT_TOKEN = 'sgo_8f4c19a7e2b64d0391f5c8a2d7e4b609';
const ALARM_NAME = 'gestao_externa_auto_collect';
const FETCH_TIMEOUT_MS = 25000;

let isCollecting = false;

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
    return urlStr;
  }
}

async function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function getConfig() {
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

  return {
    portalUrl: (data.portalUrl || DEFAULT_PORTAL_URL).replace(/\/+$/, ''),
    syncToken: data.syncToken || DEFAULT_TOKEN,
    collectorId,
    collectorName: (data.collectorName || '').trim(),
    authMode: data.authMode === 'session' ? 'session' : 'login',
    sirUser: (data.sirUser || '').trim(),
    sirPass: data.sirPass || '',
    rememberLogin: data.rememberLogin !== false,
    sirNetwork: data.sirNetwork || 'auto',
    rede2Url: (data.rede2Url || '').trim().replace(/\/+$/, ''),
    collectorEnabled: data.collectorEnabled !== false,
  };
}

function isLoginPage(html) {
  const low = (html || '').toLowerCase();
  return (
    low.includes('loginexecutar.cfm') ||
    low.includes('name="senha"') ||
    low.includes('name="usuario"') ||
    (low.includes('type="password"') && low.includes('login'))
  );
}

function extractFormStats(html) {
  const formCount = (html.match(/<form\b/gi) || []).length;
  const tableCount = (html.match(/<table\b/gi) || []).length;
  return { formCount, tableCount };
}

function hasSirTaskTable(html) {
  if (!html || !/<table\b/i.test(html)) return false;
  return (
    /num\.?\s*recup/i.test(html) ||
    /itens recebidos pelo centro funcional/i.test(html) ||
    /\b(?:RAL|REC)-\d{4,10}\/\d{4}\b/i.test(html)
  );
}

async function postIngestViaOpenPortalTab(basePortal, payload, syncToken, logs) {
  try {
    if (!chrome.tabs || !chrome.scripting) return null;
    const tabs = await chrome.tabs.query({
      url: ['https://gestaoredeexterna.com.br/*', 'https://www.gestaoredeexterna.com.br/*'],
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
          logs.push(`Relay via aba do portal (tab ${tab.id}) -> HTTP ${r.status}`);
          let parsed = {};
          try { parsed = JSON.parse(r.text || '{}'); } catch { /* ignore */ }
          return { ok: r.ok, status: r.status, data: parsed, rawText: r.text || '' };
        }
      } catch (e) {
        logs.push(`Relay na aba ${tab.id} falhou: ${e?.message || 'erro'}`);
      }
    }
  } catch (e) {
    logs.push(`Busca de aba do portal falhou: ${e?.message || 'erro'}`);
  }
  return null;
}

function encodeHtmlForIngest(rawHtml) {
  // Extrai apenas as tabelas e remove scripts/eventos para evitar bloqueio WAF/Cloudflare (403)
  const tables = rawHtml.match(/<table[\s\S]*?<\/table>/gi);
  const cleanHtml = (tables && tables.length ? tables.join('\n') : rawHtml)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');
  const bytes = new TextEncoder().encode(cleanHtml);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}
function countTasksFromHtml(html) {
  const rowMatches = html.match(/<tr[\s\S]*?<\/tr>/gi) || [];
  let ral = 0;
  let rec = 0;
  let qual = 0;
  let assoc = 0;
  for (const tr of rowMatches) {
    const txt = tr.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').toUpperCase();
    // Garante que é uma linha de tarefa real (ex.: RAL-811468/2026 ou REC-812147/2026), ignorando cabeçalhos
    const hasTicketId = /\b(?:RAL|REC)-\d{4,10}\/\d{4}\b/.test(txt) || /\b\d{5,8}\/\d{4}\b/.test(txt);
    if (!hasTicketId) continue;
    const isQual = txt.includes('QUALIDADE') || txt.includes('QUAL.');
    const isRec = /\bREC-\d{4,10}\/\d{4}\b/.test(txt) || txt.includes(' REC ') || txt.includes('REC/') || /\bREC\b/.test(txt);
    const isRal = /\bRAL-\d{4,10}\/\d{4}\b/.test(txt) || txt.includes(' RAL ') || txt.includes('RAL/') || /\bRAL\b/.test(txt);
    if (txt.includes('ASSOC')) assoc++;
    if (isQual) {
      qual++;
    } else if (isRec) {
      rec++;
    } else if (isRal) {
      ral++;
    }
  }
  return { ral, rec, qual, assoc };
}

function buildNetworkCandidates(cfg) {
  const list = [];
  const r1 = { label: 'REDE 1', base: DEFAULT_REDE1 };
  const r2Base = cfg.rede2Url || DEFAULT_REDE2;
  const r2 = { label: 'REDE 2', base: r2Base };

  if (cfg.sirNetwork === 'rede1') {
    list.push(r1);
  } else if (cfg.sirNetwork === 'rede2') {
    list.push(r2);
  } else {
    list.push(r1);
    if (r2.base && r2.base !== r1.base) {
      list.push(r2);
    }
  }
  return list;
}

async function resolveActiveBase(candidates, logs) {
  for (const cand of candidates) {
    const indexUrl = `${cand.base}/index.cfm`;
    try {
      const res = await fetchWithTimeout(indexUrl, { credentials: 'include', cache: 'no-store' }, 7000);
      const html = await res.text();
      const loginFlag = isLoginPage(html);
      const { formCount, tableCount } = extractFormStats(html);
      logs.push(`Base ativa: ${cand.label} (${cand.base}) [${res.status}]`);
      logs.push(`GET ${shortPath(indexUrl)} -> ${res.status} ${shortPath(res.url || indexUrl)} | q:[] f:${formCount} t:${tableCount} login:${loginFlag}`);
      return { ok: true, label: cand.label, base: cand.base, indexHtml: html, needsLogin: loginFlag };
    } catch (err) {
      const reason = err?.name === 'AbortError' ? 'timeout' : (err?.message || 'falha de rede');
      logs.push(`${cand.label} (${cand.base}) indisponível: ${reason}`);
    }
  }
  return { ok: false };
}

async function performSirLogin(baseUrl, indexHtml, cfg, logs) {
  if (!cfg.sirUser || !cfg.sirPass) {
    return { ok: false, error: 'Informe Usuário e Senha do SIR para login automático.' };
  }

  const formActionMatch = indexHtml.match(/<form[^>]+action=["']([^"']+)["']/i);
  const loginAction = formActionMatch
    ? new URL(formActionMatch[1], `${baseUrl}/index.cfm`).toString()
    : `${baseUrl}/generico/loginExecutar.cfm`;

  const params = new URLSearchParams();
  let userField = 'usuario';
  let passField = 'senha';

  const inputRe = /<input[^>]+>/gi;
  let m;
  while ((m = inputRe.exec(indexHtml)) !== null) {
    const tag = m[0];
    const nameM = tag.match(/name=["']([^"']+)["']/i);
    if (!nameM) continue;
    const name = nameM[1];
    const typeM = tag.match(/type=["']([^"']+)["']/i);
    const type = (typeM ? typeM[1] : 'text').toLowerCase();
    const valM = tag.match(/value=["']([^"']*)["']/i);
    const low = name.toLowerCase();

    if (type === 'password' || low.includes('senha') || low.includes('pass')) {
      passField = name;
    } else if (type === 'text' && (low.includes('usu') || low.includes('user') || low.includes('login') || low.includes('matr'))) {
      userField = name;
    } else if (type === 'hidden' && valM) {
      params.set(name, valM[1]);
    }
  }

  params.set(userField, cfg.sirUser);
  params.set(passField, cfg.sirPass);

  const postRes = await fetchWithTimeout(loginAction, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });
  const postHtml = await postRes.text();
  const stillLogin = isLoginPage(postHtml);
  const { formCount, tableCount } = extractFormStats(postHtml);
  logs.push(`POST ${shortPath(loginAction)} -> ${postRes.status} ${shortPath(postRes.url || loginAction)} | q:[] f:${formCount} t:${tableCount} login:${stillLogin}`);

  if (stillLogin) {
    return { ok: false, error: 'Usuário ou senha do SIR inválidos ou bloqueados.' };
  }
  return { ok: true };
}

async function tryReadFromOpenSirTabs(baseUrl, logs) {
  try {
    if (!chrome.tabs || !chrome.scripting) return null;
    const originPattern = `${new URL(baseUrl).origin}/*`;
    const tabs = await chrome.tabs.query({ url: [originPattern, 'http://10.13.54.150:20020/*'] });
    for (const tab of tabs) {
      if (!tab?.id) continue;
      try {
        // 1) Tenta usar o próprio frame de filtro da aba aberta para buscar RAL e REC via fetch same-origin
        const frameResults = await chrome.scripting.executeScript({
          target: { tabId: tab.id, allFrames: true },
          func: async () => {
            const hasTaskTbl = (h) =>
              Boolean(
                h &&
                  /<table\b/i.test(h) &&
                  (/num\.?\s*recup/i.test(h) ||
                    /itens recebidos pelo centro funcional/i.test(h) ||
                    /\b(?:RAL|REC)-\d{4,10}\/\d{4}\b/i.test(h))
              );
            const form = document.querySelector('form');
            const tipoSel = Array.from(document.querySelectorAll('select')).find((s) =>
              Array.from(s.options).some((o) => /^(RAL|REC)$/i.test((o.value || o.text || '').trim()))
            );
            if (form && tipoSel) {
              const rawAction = form.getAttribute('action') || '';
              const fallbackListUrl = new URL('/generico/NOVAlistaDeTarefasItensRecebidos.cfm', window.location.origin).toString();
              const actionUrl = rawAction && /listaDeTarefas/i.test(rawAction)
                ? new URL(rawAction, window.location.href).toString()
                : fallbackListUrl;
              const chunks = [];
              for (const tipoVal of ['RAL', 'REC']) {
                const params = new URLSearchParams();
                for (const el of form.elements) {
                  if (!el.name) continue;
                  const low = el.name.toLowerCase();
                  if (el === tipoSel || low.includes('tipo')) {
                    const opt = Array.from(tipoSel.options).find((o) => (o.value || o.text || '').toUpperCase().includes(tipoVal));
                    params.set(el.name, opt ? opt.value : tipoVal);
                  } else if (
                    low.includes('cf') ||
                    low.includes('centro') ||
                    low.includes('regional') ||
                    low.includes('area') ||
                    low.includes('cliente') ||
                    low.includes('login') ||
                    low.includes('segmento') ||
                    low.includes('abertura') ||
                    low.includes('data') ||
                    low.startsWith('dt')
                  ) {
                    params.set(el.name, '');
                  } else if (el.type === 'checkbox') {
                    if (low.includes('receb')) {
                      params.set(el.name, el.value || 'on');
                    }
                  } else if (el.type !== 'reset' && el.type !== 'button') {
                    params.set(el.name, el.value || '');
                  }
                }
                const candidateUrls = actionUrl === fallbackListUrl ? [actionUrl] : [actionUrl, fallbackListUrl];
                for (const u of candidateUrls) {
                  const resp = await fetch(u, {
                    method: (form.method || 'POST').toUpperCase(),
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: params.toString(),
                  });
                  const html = await resp.text();
                  if (hasTaskTbl(html)) {
                    chunks.push(html);
                    break;
                  }
                }
              }
              if (chunks.length > 0) {
                return { kind: 'dual_fetch', html: chunks.join('\n'), tables: chunks.length };
              }
            }

            // 2) Fallback: lê a tabela já renderizada neste frame
            const tables = document.querySelectorAll('table').length;
            const rows = document.querySelectorAll('tr').length;
            const txt = (document.body?.innerText || '').toUpperCase();
            const hasSir = /\b(RAL|REC|QUALIDADE|NUM\.RECUP|CF EXEC)\b/.test(txt) || /\b\d{5,8}\/\d{4}\b/.test(txt);
            if (tables > 0 && rows > 1 && hasSir) {
              return { kind: 'dom', tables, rows, html: document.documentElement?.outerHTML || '' };
            }
            return null;
          },
        });

        const dual = (frameResults || []).find((r) => r?.result?.kind === 'dual_fetch');
        if (dual?.result?.html) {
          logs.push(`Coleta RAL+REC via aba aberta (tab ${tab.id}): ${dual.result.tables} listas`);
          return { html: dual.result.html, tableCount: dual.result.tables };
        }
        const doms = (frameResults || []).filter((r) => r?.result?.kind === 'dom');
        if (doms.length > 0) {
          const combined = doms.map((d) => d.result.html).join('\n');
          logs.push(`Fallback DOM aba aberta (tab ${tab.id}): ${doms.length} frame(s)`);
          return { html: combined, tableCount: doms.reduce((acc, d) => acc + d.result.tables, 0) };
        }
      } catch (e) {
        logs.push(`Leitura da aba ${tab.id} indisponível: ${e?.message || 'erro'}`);
      }
    }
  } catch (e) {
    logs.push(`Fallback de aba falhou: ${e?.message || 'erro'}`);
  }
  return null;
}

function buildFiltroParams(fHtml, tipoTarget) {
  const params = new URLSearchParams();
  // Captura inputs e selects do formulário de filtro
  const inputRe = /<input\b[^>]*>/gi;
  let m;
  while ((m = inputRe.exec(fHtml)) !== null) {
    const tag = m[0];
    const nameM = tag.match(/name=["']([^"']+)["']/i);
    if (!nameM) continue;
    const name = nameM[1];
    const lowName = name.toLowerCase();
    const typeM = tag.match(/type=["']([^"']+)["']/i);
    const type = (typeM ? typeM[1] : 'text').toLowerCase();
    const valM = tag.match(/value=["']([^"']*)["']/i);

    if (type === 'checkbox') {
      if (lowName.includes('receb')) {
        params.set(name, valM ? valM[1] : 'on');
      }
      continue;
    }
    if (type === 'reset' || type === 'button') continue;
    if (
      lowName.includes('cf') ||
      lowName.includes('centro') ||
      lowName.includes('regional') ||
      lowName.includes('area') ||
      lowName.includes('cliente') ||
      lowName.includes('login') ||
      lowName.includes('segmento') ||
      lowName.includes('abertura') ||
      lowName.includes('data') ||
      lowName.startsWith('dt')
    ) {
      params.set(name, '');
    } else if (valM) {
      params.set(name, valM[1]);
    } else {
      params.set(name, '');
    }
  }

  const selectRe = /<select\b[^>]*name=["']([^"']+)["'][^>]*>([\s\S]*?)<\/select>/gi;
  while ((m = selectRe.exec(fHtml)) !== null) {
    const name = m[1];
    const body = m[2];
    const lowName = name.toLowerCase();
    if (lowName.includes('tipo') || /\b(RAL|REC)\b/i.test(body)) {
      const optRe = /<option\b[^>]*value=["']([^"']*)["'][^>]*>([\s\S]*?)<\/option>/gi;
      let om;
      let chosen = tipoTarget;
      while ((om = optRe.exec(body)) !== null) {
        const ov = om[1];
        const ot = om[2].replace(/<[^>]+>/g, '').trim().toUpperCase();
        if (ov.toUpperCase() === tipoTarget || ot.includes(tipoTarget)) {
          chosen = ov;
          break;
        }
      }
      params.set(name, chosen);
    } else if (lowName.includes('cf') || lowName.includes('centro') || lowName.includes('regional') || lowName.includes('area')) {
      params.set(name, '');
    }
  }

  return params;
}

async function fetchSubFramesIfEmpty(baseHtml, basePageUrl, logs) {
  const frameRe = /<(?:i?frame)\b[^>]+src=["']([^"']+)["']/gi;
  let m;
  const urls = [];
  while ((m = frameRe.exec(baseHtml)) !== null) {
    try {
      urls.push(new URL(m[1], basePageUrl).toString());
    } catch { /* ignore */ }
  }
  for (const fUrl of urls) {
    try {
      const fRes = await fetchWithTimeout(fUrl, { credentials: 'include', cache: 'no-store' });
      const fHtml = await fRes.text();
      const fStats = extractFormStats(fHtml);
      logs.push(`FRAME ${shortPath(fUrl)} -> ${fRes.status} | f:${fStats.formCount} t:${fStats.tableCount}`);
      if (fStats.tableCount > 0 && !isLoginPage(fHtml)) {
        return { html: fHtml, tableCount: fStats.tableCount };
      }
    } catch { /* ignore */ }
  }
  return null;
}

async function fetchSirTasksHtml(baseUrl, logs) {
  const tasksUrl = `${baseUrl}/generico/NOVAlistaDeTarefasItensRecebidos.cfm`;
  const framesetUrl = `${baseUrl}/navegacao/framesetNivel1Aplicacao.cfm`;
  let filtroUrl = `${baseUrl}/generico/frameFiltro.cfm`;

  // 1) Inicializa o frameset principal do SIR (abre após o login no navegador)
  try {
    const fsRes = await fetchWithTimeout(framesetUrl, { credentials: 'include', cache: 'no-store' }, 10000);
    const fsHtml = await fsRes.text();
    const fsLogin = isLoginPage(fsHtml);
    logs.push(`GET ${shortPath(framesetUrl)} -> ${fsRes.status} | login:${fsLogin}`);
    if (fsLogin) {
      return { loginRequired: true, html: '' };
    }
    const frameRe = /<(?:i?frame)\b[^>]+src=["']([^"']+)["']/gi;
    let fm;
    while ((fm = frameRe.exec(fsHtml)) !== null) {
      if (fm[1].toLowerCase().includes('filtro')) {
        filtroUrl = new URL(fm[1], framesetUrl).toString();
      }
    }
  } catch {
    // Segue para tentativa direta
  }

  // 2) Busca o frameFiltro e executa coleta dupla (RAL + QUALIDADE e REC) com todas as CFs
  const collectedParts = [];
  let totalTables = 0;
  try {
    const fRes = await fetchWithTimeout(filtroUrl, { credentials: 'include', cache: 'no-store' }, 10000);
    if (fRes.ok) {
      const fHtml = await fRes.text();
      if (!isLoginPage(fHtml)) {
        const formActionMatch = fHtml.match(/<form[^>]+action=["']([^"']+)["']/i);
        const rawAction = formActionMatch ? formActionMatch[1].trim() : '';
        const targetAction = rawAction && /listaDeTarefas/i.test(rawAction)
          ? new URL(rawAction, filtroUrl).toString()
          : tasksUrl;
        const postTargets = targetAction === tasksUrl ? [tasksUrl] : [targetAction, tasksUrl];

        for (const tipoTarget of ['RAL', 'REC']) {
          const params = buildFiltroParams(fHtml, tipoTarget);
          let collectedThisType = false;
          for (const postUrl of postTargets) {
            const postRes = await fetchWithTimeout(postUrl, {
              method: 'POST',
              credentials: 'include',
              headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                Referer: filtroUrl,
              },
              body: params.toString(),
            });
            if (postRes.ok) {
              const postHtml = await postRes.text();
              const postLogin = isLoginPage(postHtml);
              const postStats = extractFormStats(postHtml);
              const hasTasks = hasSirTaskTable(postHtml);
              logs.push(`POST ${shortPath(postUrl)} [${tipoTarget}] -> ${postRes.status} | f:${postStats.formCount} t:${postStats.tableCount} tasks:${hasTasks} login:${postLogin}`);
              if (!postLogin && hasTasks) {
                collectedParts.push(postHtml);
                totalTables += postStats.tableCount;
                collectedThisType = true;
                break;
              }
            }
          }
          if (!collectedThisType) {
            logs.push(`AVISO: ${tipoTarget} sem tabela de tarefas via POST no filtro.`);
          }
        }
      }
    }
  } catch (e) {
    logs.push(`Filtro ${shortPath(filtroUrl)} falhou: ${e?.message || 'erro'}`);
  }

  if (collectedParts.length > 0) {
    return { loginRequired: false, html: collectedParts.join('\n'), tableCount: totalTables };
  }

  // 3) Fallback direto em NOVAlistaDeTarefasItensRecebidos.cfm
  const res = await fetchWithTimeout(tasksUrl, { credentials: 'include', cache: 'no-store' });
  let html = await res.text();
  let loginFlag = isLoginPage(html);
  let stats = extractFormStats(html);
  logs.push(`GET ${shortPath(tasksUrl)} -> ${res.status} ${shortPath(res.url || tasksUrl)} | q:[] f:${stats.formCount} t:${stats.tableCount} login:${loginFlag}`);

  if (!res.ok || loginFlag) {
    return { loginRequired: true, html: '' };
  }

  if (stats.tableCount === 0) {
    const sub = await fetchSubFramesIfEmpty(html, res.url || tasksUrl, logs);
    if (sub) {
      html = sub.html;
      stats.tableCount = sub.tableCount;
    }
  }
  if (stats.tableCount === 0) {
    const tabRes = await tryReadFromOpenSirTabs(baseUrl, logs);
    if (tabRes) {
      html = tabRes.html;
      stats.tableCount = tabRes.tableCount;
    }
  }

  return { loginRequired: false, html, tableCount: stats.tableCount };
}

async function setBadge(text, color, title) {
  await chrome.action.setBadgeText({ text });
  await chrome.action.setBadgeBackgroundColor({ color });
  if (title) {
    await chrome.action.setTitle({ title });
  }
}

async function runCollection(manual = false, transientCreds = null) {
  const cfg = await getConfig();
  if (transientCreds) {
    if (transientCreds.sirUser) cfg.sirUser = transientCreds.sirUser;
    if (transientCreds.sirPass) cfg.sirPass = transientCreds.sirPass;
  }
  if (!cfg.collectorEnabled && !manual) {
    return { ok: false, skipped: true };
  }
  if (isCollecting) {
    return { ok: false, error: 'Coleta já em andamento.' };
  }
  if (cfg.collectorEnabled) {
    const existingAlarm = await chrome.alarms.get(ALARM_NAME);
    if (!existingAlarm) {
      await chrome.alarms.create(ALARM_NAME, { periodInMinutes: 2 });
    }
  }

  isCollecting = true;
  const logs = [];

  await chrome.storage.local.set({
    statusKey: 'collecting',
    statusLabel: 'COLETANDO...',
    statusTitle: 'Coletando e enviando dados...',
    statusDesc: 'Lendo RAL, REC e QUALIDADE da intranet neste momento.',
    warningMsg: '',
    lastError: '',
  });
  await setBadge('...', '#f59e0b', 'Gestão Rede Externa: Coletando SIR...');

  try {
    const candidates = buildNetworkCandidates(cfg);
    const active = await resolveActiveBase(candidates, logs);

    if (!active.ok) {
      const msg = 'Não foi possível alcançar o SIR na intranet (REDE 1/REDE 2). Verifique VPN ou rede Claro.';
      await chrome.storage.local.set({
        statusKey: 'error',
        statusLabel: 'SEM REDE SIR',
        statusTitle: 'SIR inacessível no momento',
        statusDesc: 'Verifique se o computador está conectado na rede/VPN da Claro.',
        warningMsg: msg,
        lastError: msg,
        diagnosticLog: logs.join('\n'),
      });
      await setBadge('ERR', '#ef4444', 'Gestão Rede Externa: SIR inacessível');
      return { ok: false, error: msg };
    }

    if (active.needsLogin) {
      if (cfg.authMode === 'login') {
        logs.push('Sessão SIR ausente; autenticando com credenciais salvas...');
        const loginRes = await performSirLogin(active.base, active.indexHtml, cfg, logs);
        if (!loginRes.ok) {
          await chrome.storage.local.set({
            statusKey: 'expired',
            statusLabel: 'LOGIN FALHOU',
            statusTitle: 'Falha ao autenticar no SIR',
            statusDesc: loginRes.error,
            warningMsg: loginRes.error,
            lastError: loginRes.error,
            activeNetwork: active.label,
            diagnosticLog: logs.join('\n'),
          });
          await setBadge('OFF', '#ef4444', `Gestão Rede Externa: ${loginRes.error}`);
          return { ok: false, error: loginRes.error };
        }
      } else {
        const msg = `Sessão SIR expirada. Faça login em ${active.base}/index.cfm ou use a aba "Login do SIR".`;
        await chrome.storage.local.set({
          statusKey: 'expired',
          statusLabel: 'SESSÃO EXPIRADA',
          statusTitle: 'Sessão SIR expirada',
          statusDesc: 'Entre no SIR pelo navegador ou salve seu usuário na aba Login do SIR.',
          warningMsg: msg,
          lastError: msg,
          activeNetwork: active.label,
          diagnosticLog: logs.join('\n'),
        });
        await setBadge('OFF', '#ef4444', 'Gestão Rede Externa: Sessão SIR expirada');
        return { ok: false, error: msg };
      }
    }

    let tasksRes = await fetchSirTasksHtml(active.base, logs);

    // Se expirou entre o index e a lista, tenta relogar 1 vez no modo login
    if (tasksRes.loginRequired && cfg.authMode === 'login') {
      logs.push('Sessão SIR expirou; reconectando...');
      const reLogin = await performSirLogin(active.base, active.indexHtml, cfg, logs);
      if (reLogin.ok) {
        tasksRes = await fetchSirTasksHtml(active.base, logs);
      }
    }

    if (tasksRes.loginRequired) {
      const msg = 'Sessão SIR expirada — faça login novamente.';
      await chrome.storage.local.set({
        statusKey: 'expired',
        statusLabel: 'SESSÃO EXPIRADA',
        statusTitle: 'Sessão SIR expirada',
        statusDesc: msg,
        warningMsg: msg,
        lastError: msg,
        activeNetwork: active.label,
        diagnosticLog: logs.join('\n'),
      });
      await setBadge('OFF', '#ef4444', 'Gestão Rede Externa: Sessão SIR expirada');
      return { ok: false, error: msg };
    }

    const counts = countTasksFromHtml(tasksRes.html);
    if ((tasksRes.tableCount || 0) === 0) {
      const warn = 'A lista veio sem tabela após consultar o SIR. Tentaremos novamente na próxima coleta.';
      logs.push(`AVISO: ${warn}`);
      await chrome.storage.local.set({
        statusKey: 'warning',
        statusLabel: 'LISTA VAZIA',
        statusTitle: 'Aguardando retorno da tabela SIR',
        statusDesc: 'O SIR respondeu sem linhas nesta tentativa.',
        warningMsg: warn,
        activeNetwork: active.label,
        diagnosticLog: logs.join('\n'),
      });
      await setBadge('0', '#f59e0b', 'Gestão Rede Externa: Lista vazia do SIR');
      return { ok: false, error: warn };
    }

    const portalCandidates = [cfg.portalUrl];
    if (cfg.portalUrl === 'https://gestaoredeexterna.com.br') {
      portalCandidates.push('https://www.gestaoredeexterna.com.br');
    } else if (cfg.portalUrl === 'https://www.gestaoredeexterna.com.br') {
      portalCandidates.push('https://gestaoredeexterna.com.br');
    }

    let resp = null;
    let data = {};
    let lastPortalErr = null;
    let usedIngestUrl = '';
    const htmlB64 = encodeHtmlForIngest(tasksRes.html);
    const ingestPayload = {
      collector_id: cfg.collectorId,
      collector_name: cfg.collectorName || undefined,
      sir_network: active.label,
      html_b64: htmlB64,
      counts,
      manual,
    };

    for (const basePortal of portalCandidates) {
      const ingestUrl = `${basePortal}/api/grafana/sir-ingest`;
      try {
        resp = await fetchWithTimeout(ingestUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-SIR-Sync-Token': cfg.syncToken,
          },
          body: JSON.stringify(ingestPayload),
        });
        usedIngestUrl = ingestUrl;
        const rawText = await resp.text().catch(() => '');
        try { data = JSON.parse(rawText || '{}'); } catch { data = {}; }
        logs.push(`POST ${usedIngestUrl} -> ${resp.status} | CFs:[${(data.cfs_collected || []).join(',')}] ativos:${data.active_collectors || 1}`);
        if (resp.status === 403) {
          logs.push(`Detalhe 403: ${rawText.slice(0, 140).replace(/\s+/g, ' ')}`);
        }
        break;
      } catch (e) {
        lastPortalErr = e;
        logs.push(`Falha ao conectar em ${ingestUrl}: ${e?.name === 'AbortError' ? 'timeout' : (e?.message || 'erro')}`);
      }
    }

    // Se o edge/Cloudflare retornou 403 (ex.: Bot Fight Mode em IP de VPN), envia via aba aberta do portal
    if (!resp || resp.status === 403) {
      const relay = await postIngestViaOpenPortalTab(cfg.portalUrl, ingestPayload, cfg.syncToken, logs);
      if (relay && relay.ok) {
        resp = { ok: true, status: relay.status };
        data = relay.data || {};
      }
    }

    if (!resp) {
      throw lastPortalErr || new Error('Portal inacessível');
    }

    if (!resp.ok) {
      if (resp.status === 403) {
        throw new Error('HTTP 403 (Cloudflare/VPN). Abra gestaoredeexterna.com.br em uma aba e clique em Atualizar agora.');
      }
      throw new Error(data?.error || `Portal retornou HTTP ${resp.status}`);
    }

    const finalCounts = data.counts || counts;
    const total = (finalCounts.ral || 0) + (finalCounts.rec || 0) + (finalCounts.qual || 0);
    const nowStr = formatNowBr();

    await chrome.storage.local.set({
      statusKey: 'ok',
      statusLabel: 'SINCRONIZADO',
      statusTitle: 'Coletor ativo e sincronizado',
      statusDesc: `Atualização automática a cada 2 minutos (${active.label}).`,
      warningMsg: '',
      lastSyncAt: nowStr,
      lastError: '',
      counts: finalCounts,
      cfsCollected: data.cfs_collected || [],
      activeCollectors: data.active_collectors || 1,
      activeNetwork: active.label,
      diagnosticLog: logs.join('\n'),
    });

    await setBadge(
      String(total),
      '#10b981',
      `Gestão Rede Externa (${nowStr})\nRAL: ${finalCounts.ral || 0} | REC: ${finalCounts.rec || 0} | QUAL: ${finalCounts.qual || 0} | ASSOC: ${finalCounts.assoc || 0}`
    );

    return { ok: true, data };
  } catch (err) {
    const rawMsg = err?.name === 'AbortError'
      ? 'Tempo esgotado ao conectar com o portal Gestão Rede Externa.'
      : (err?.message || 'Erro ao conectar com o portal.');
    const friendly = rawMsg === 'Failed to fetch'
      ? `Falha de rede ao enviar para ${cfg.portalUrl}. Verifique sua internet ou URL do portal.`
      : rawMsg;

    logs.push(`ERRO: ${friendly}`);
    await chrome.storage.local.set({
      statusKey: 'error',
      statusLabel: 'ERRO',
      statusTitle: 'Erro na sincronização',
      statusDesc: friendly,
      warningMsg: friendly,
      lastError: friendly,
      diagnosticLog: logs.join('\n'),
    });
    await setBadge('ERR', '#f59e0b', `Gestão Rede Externa: ${friendly}`);
    return { ok: false, error: friendly };
  } finally {
    isCollecting = false;
  }
}

async function syncAlarmState() {
  const { collectorEnabled } = await chrome.storage.local.get(['collectorEnabled']);
  if (collectorEnabled === false) {
    await chrome.alarms.clear(ALARM_NAME);
    await setBadge('OFF', '#64748b', 'Gestão Rede Externa: Coletor desligado');
    return false;
  }
  await chrome.alarms.create(ALARM_NAME, { periodInMinutes: 2 });
  return true;
}

chrome.runtime.onInstalled.addListener(async () => {
  if (await syncAlarmState()) {
    await runCollection(false);
  }
});

chrome.runtime.onStartup.addListener(async () => {
  if (await syncAlarmState()) {
    await runCollection(false);
  }
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === ALARM_NAME) {
    await runCollection(false);
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.action === 'collectNow') {
    runCollection(true, msg.transientCreds || null).then(sendResponse);
    return true;
  }
  if (msg?.action === 'toggleCollector') {
    (async () => {
      const enabled = Boolean(msg.enabled);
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
        const res = await runCollection(true);
        sendResponse({ ok: true, enabled, res });
      } else {
        sendResponse({ ok: true, enabled });
      }
    })();
    return true;
  }
  if (msg?.action === 'forgetLogin') {
    (async () => {
      await chrome.storage.local.remove(['sirUser', 'sirPass', 'collectorName']);
      await chrome.storage.local.set({ rememberLogin: false });
      sendResponse({ ok: true });
    })();
    return true;
  }
  return false;
});
