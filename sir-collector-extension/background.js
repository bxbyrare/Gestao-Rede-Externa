const SIR_NETWORKS = [
  { id: 'rede1', label: 'REDE 1', base: 'http://10.13.54.150:20020', entry: '/index.cfm?nofoc=yes' },
  { id: 'rede2', label: 'REDE 2', base: 'http://10.53.224.155', entry: '/index.cfm?finalizada=sim' },
  { id: 'rede2_nofoc', label: 'REDE 2 (nofoc)', base: 'http://10.53.224.155', entry: '/index.cfm?nofoc=yes' },
  { id: 'reserva', label: 'Reserva', base: 'http://172.30.130.133', entry: '/index.cfm?nofoc=yes' },
];

const REC_PATH = '/generico/NOVAlistaDeTarefasItensRecebidos.cfm';
const RAL_PATH = '/navegacao/NOVAframesetNivel2ListaDeTarefas.cfm';
const F_FILTRO = 'frameFiltro';
const F_LISTA = ['framesetNivel2ListaDeTarefas', 'frameNivel3ItensRecebidos', 'frameNivel2ItensRecebidosPrincipal'];

const DEFAULT_PORTAL_URL = 'https://gestaoredeexterna.shardweb.app';
const DEFAULT_TOKEN = 'sgo_8f4c19a7e2b64d0391f5c8a2d7e4b609';
const ALARM_NAME = 'gestao_externa_auto_collect';
const FETCH_TIMEOUT_MS = 30000;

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
    return String(urlStr || '');
  }
}

function decodeSirBytes(buffer) {
  const bytes = new Uint8Array(buffer);
  try {
    const utf8 = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (!utf8.includes('\uFFFD')) return utf8;
  } catch {
    // cai para ISO-8859-1 / Windows-1252
  }
  return new TextDecoder('iso-8859-1').decode(bytes);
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

async function sirFetch(url, { method = 'GET', fields = null, referer = null, timeoutMs = FETCH_TIMEOUT_MS } = {}, logs = []) {
  let finalUrl = url;
  const opts = {
    method,
    credentials: 'include',
    redirect: 'follow',
    cache: 'no-store',
  };

  if (fields && Object.keys(fields).length > 0) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(fields)) {
      params.append(k, String(v ?? ''));
    }
    if (method.toUpperCase() === 'GET') {
      const sep = url.includes('?') ? '&' : '?';
      finalUrl = `${url}${sep}${params.toString()}`;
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

  const res = await fetchWithTimeout(finalUrl, opts, timeoutMs);
  const buf = await res.arrayBuffer();
  const html = decodeSirBytes(buf);
  const resUrl = res.url || finalUrl;
  const loginFlag = isLoginPage(html);
  const { formCount, tableCount } = extractFormStats(html);
  logs.push(`${method} ${shortPath(url)} -> ${res.status} ${shortPath(resUrl)} | f:${formCount} t:${tableCount} login:${loginFlag}`);
  return { html, url: resUrl, status: res.status, ok: res.ok, loginFlag };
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

  let sessionPass = '';
  if (chrome.storage.session) {
    try {
      const s = await chrome.storage.session.get(['sirPassSession']);
      sessionPass = s.sirPassSession || '';
    } catch { /* ignore */ }
  }

  return {
    portalUrl: (data.portalUrl || DEFAULT_PORTAL_URL).replace(/\/+$/, ''),
    syncToken: data.syncToken || DEFAULT_TOKEN,
    collectorId,
    collectorName: (data.collectorName || '').trim(),
    authMode: data.authMode === 'session' ? 'session' : 'login',
    sirUser: (data.sirUser || '').trim(),
    sirPass: data.sirPass || sessionPass || '',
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
    low.includes("name='senha'") ||
    low.includes('name="usuario"') ||
    low.includes("name='usuario'") ||
    (low.includes('type="password"') && low.includes('login'))
  );
}

function extractFormStats(html) {
  const formCount = (html.match(/<form\b/gi) || []).length;
  const tableCount = (html.match(/<table\b/gi) || []).length;
  return { formCount, tableCount };
}

function extractFrames(html) {
  const list = [];
  const re = /<(?:i?frame)\b([^>]*)>/gi;
  let m;
  while ((m = re.exec(html || '')) !== null) {
    const attrs = m[1];
    const srcM = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    if (!srcM) continue;
    const nameM = attrs.match(/\bname\s*=\s*["']([^"']+)["']/i) || attrs.match(/\bid\s*=\s*["']([^"']+)["']/i);
    list.push({
      name: nameM ? nameM[1].trim() : '',
      src: srcM[1].trim(),
    });
  }
  return list;
}

function extractForms(html) {
  const forms = [];
  const formRe = /<form\b([^>]*)>([\s\S]*?)<\/form>/gi;
  let fm;
  while ((fm = formRe.exec(html || '')) !== null) {
    const attrs = fm[1];
    const body = fm[2];
    const actionM = attrs.match(/\baction\s*=\s*["']([^"']*)["']/i);
    const methodM = attrs.match(/\bmethod\s*=\s*["']([^"']*)["']/i);
    const fields = {};
    const buttons = {};
    const selects = {};

    const inputRe = /<input\b([^>]*)>/gi;
    let im;
    while ((im = inputRe.exec(body)) !== null) {
      const ia = im[1];
      const nameM = ia.match(/\bname\s*=\s*["']([^"']+)["']/i);
      if (!nameM) continue;
      const name = nameM[1];
      const typeM = ia.match(/\btype\s*=\s*["']([^"']+)["']/i);
      const type = (typeM ? typeM[1] : 'text').toLowerCase();
      const valM = ia.match(/\bvalue\s*=\s*["']([^"']*)["']/i);
      const val = valM ? valM[1] : '';

      if (type === 'submit' || type === 'image') {
        buttons[name] = val || 'Exibir';
      } else if (type === 'checkbox' || type === 'radio') {
        if (/\bchecked\b/i.test(ia)) {
          fields[name] = val || 'on';
        }
      } else if (type !== 'reset' && type !== 'button') {
        fields[name] = val;
      }
    }

    const selectRe = /<select\b([^>]*)>([\s\S]*?)<\/select>/gi;
    let sm;
    while ((sm = selectRe.exec(body)) !== null) {
      const sa = sm[1];
      const sb = sm[2];
      const nameM = sa.match(/\bname\s*=\s*["']([^"']+)["']/i);
      if (!nameM) continue;
      const name = nameM[1];
      const opts = [];
      let selectedVal = '';
      const optRe = /<option\b([^>]*)>([\s\S]*?)<\/option>/gi;
      let om;
      while ((om = optRe.exec(sb)) !== null) {
        const oa = om[1];
        const ovM = oa.match(/\bvalue\s*=\s*["']([^"']*)["']/i);
        const ov = ovM ? ovM[1] : om[2].replace(/<[^>]+>/g, '').trim();
        opts.push(ov);
        if (/\bselected\b/i.test(oa)) selectedVal = ov;
      }
      selects[name] = opts;
      fields[name] = selectedVal;
    }

    forms.push({
      action: actionM ? actionM[1] : '',
      method: (methodM ? methodM[1] : 'POST').toUpperCase(),
      fields,
      buttons,
      selects,
    });
  }
  return forms;
}

function hasSirTaskTable(html) {
  if (!html || !/<table\b/i.test(html)) return false;
  return (
    /num\.?\s*recup/i.test(html) ||
    /itens recebidos pelo centro funcional/i.test(html) ||
    /\b(?:RAL|REC)-\d{4,10}\/\d{4}\b/i.test(html)
  );
}

function buildNetworkCandidates(cfg) {
  const list = [];
  if (cfg.sirNetwork === 'rede1') {
    list.push(SIR_NETWORKS[0]);
  } else if (cfg.sirNetwork === 'rede2') {
    if (cfg.rede2Url) {
      list.push({ id: 'rede2_custom', label: 'REDE 2', base: cfg.rede2Url, entry: '/index.cfm?nofoc=yes' });
    }
    list.push(SIR_NETWORKS[1], SIR_NETWORKS[2]);
  } else {
    list.push(...SIR_NETWORKS);
    if (cfg.rede2Url && !SIR_NETWORKS.some((n) => n.base === cfg.rede2Url)) {
      list.push({ id: 'rede2_custom', label: 'REDE 2', base: cfg.rede2Url, entry: '/index.cfm?nofoc=yes' });
    }
  }
  return list;
}

async function resolveActiveNetwork(candidates, logs) {
  for (const cand of candidates) {
    try {
      const res = await fetchWithTimeout(
        cand.base + cand.entry,
        { method: 'GET', credentials: 'include', redirect: 'follow', cache: 'no-store' },
        9000
      );
      if (res.status > 0) {
        const html = decodeSirBytes(await res.arrayBuffer());
        logs.push(`Base ativa: ${cand.label} (${cand.base}) [${res.status}]`);
        return { ok: true, network: cand, entryHtml: html, entryUrl: res.url || (cand.base + cand.entry) };
      }
    } catch (err) {
      const reason = err?.name === 'AbortError' ? 'timeout' : (err?.message || 'falha de rede');
      logs.push(`${cand.label} (${cand.base}) indisponível: ${reason}`);
    }
  }
  return { ok: false };
}

async function findLoginFormRecursive(url, html, depth, logs) {
  const forms = extractForms(html);
  for (const f of forms) {
    const keys = Object.keys(f.fields);
    if (keys.some((k) => /^(usuario|login|user)/i.test(k)) && keys.some((k) => /^(senha|pass)/i.test(k))) {
      return { form: f, url };
    }
  }
  if (depth < 3) {
    for (const fr of extractFrames(html)) {
      try {
        const nextUrl = new URL(fr.src, url).toString();
        const sub = await sirFetch(nextUrl, {}, logs);
        const found = await findLoginFormRecursive(sub.url, sub.html, depth + 1, logs);
        if (found) return found;
      } catch { /* ignore */ }
    }
  }
  return null;
}

async function performSirLogin(active, cfg, logs) {
  if (!cfg.sirUser || !cfg.sirPass) {
    return { ok: false, error: 'Informe Usuário e Senha do SIR para login automático.' };
  }
  const base = active.network.base;
  let found = await findLoginFormRecursive(active.entryUrl, active.entryHtml, 0, logs);
  if (!found) {
    const rootRes = await sirFetch(`${base}/`, {}, logs);
    found = await findLoginFormRecursive(rootRes.url, rootRes.html, 0, logs);
  }
  if (!found) {
    // Verifica se já está autenticado no navegador
    const testRec = await sirFetch(`${base}${REC_PATH}`, {}, logs);
    if (!testRec.loginFlag && hasSirTaskTable(testRec.html)) {
      logs.push('Sessão SIR já estava autenticada neste navegador.');
      return { ok: true };
    }
    return { ok: false, error: 'Tela de login do SIR não encontrada.' };
  }

  const f = found.form;
  const fields = { ...f.fields };
  const keys = Object.keys(fields);
  const uKey = keys.find((k) => /^(usuario|login|user)/i.test(k));
  const pKey = keys.find((k) => /^(senha|pass)/i.test(k));
  fields[uKey] = cfg.sirUser;
  fields[pKey] = cfg.sirPass;
  const btns = Object.entries(f.buttons);
  if (btns.length > 0) {
    fields[btns[0][0]] = btns[0][1];
  }

  const actionUrl = f.action ? new URL(f.action, found.url).toString() : `${base}/generico/loginExecutar.cfm`;
  await sirFetch(actionUrl, { method: f.method, fields, referer: found.url }, logs);

  const checkRec = await sirFetch(`${base}${REC_PATH}`, {}, logs);
  if (checkRec.loginFlag) {
    return { ok: false, error: 'Usuário ou senha do SIR inválidos ou bloqueados.' };
  }
  return { ok: true };
}

async function findRalListHtmlRecursive(html, url, depth, logs) {
  if (hasSirTaskTable(html)) {
    return html;
  }
  if (depth >= 4) return null;
  const frames = extractFrames(html);
  const ordered = [
    ...frames.filter((fr) => F_LISTA.includes(fr.name)),
    ...frames.filter((fr) => !F_LISTA.includes(fr.name) && fr.name !== F_FILTRO),
  ];
  for (const fr of ordered) {
    try {
      const nextUrl = new URL(fr.src, url).toString();
      const sub = await sirFetch(nextUrl, { referer: url }, logs);
      if (sub.loginFlag) throw new Error('sessao');
      const found = await findRalListHtmlRecursive(sub.html, sub.url, depth + 1, logs);
      if (found) return found;
    } catch (e) {
      if (e?.message === 'sessao') throw e;
    }
  }
  return null;
}

function cleanFilterFields(form, tipoTarget) {
  const fields = {};
  for (const [k, v] of Object.entries(form.fields || {})) {
    const low = k.toLowerCase();
    if (
      low.includes('cf') ||
      low.includes('centro') ||
      low.includes('regional') ||
      low.includes('area') ||
      low.includes('cliente') ||
      low.includes('login') ||
      low.includes('segmento') ||
      low.includes('abertura') ||
      low.includes('data') ||
      low.startsWith('dt') ||
      low.includes('responsavel') ||
      low.includes('prioridade') ||
      low.includes('tecnico')
    ) {
      fields[k] = '';
    } else if (low === 'durini' || low === 'durfim') {
      fields[k] = '0';
    } else if (low === 'n_assumidos') {
      fields[k] = 'N';
    } else if (low.includes('receb')) {
      fields[k] = v || 'on';
    } else if (low.includes('ocult') || low.includes('meus') || low.includes('enviad')) {
      // Mantém desmarcado
    } else {
      fields[k] = v;
    }
  }

  for (const [selName, opts] of Object.entries(form.selects || {})) {
    const selLow = selName.toLowerCase();
    if (selName === 'indic_tipo_recup' || selLow.includes('tipo') || opts.some((o) => /^(RAL|REC)$/i.test(o))) {
      const match = opts.find((o) => o.toUpperCase() === tipoTarget) || tipoTarget;
      fields[selName] = match;
    } else if (
      selLow.includes('cf') ||
      selLow.includes('centro') ||
      selLow.includes('regional') ||
      selLow.includes('area') ||
      selLow.includes('responsavel') ||
      selLow.includes('prioridade') ||
      selLow.includes('tecnico')
    ) {
      fields[selName] = '';
    }
  }

  if (form.buttons && Object.prototype.hasOwnProperty.call(form.buttons, 'confirma')) {
    fields.confirma = form.buttons.confirma;
  } else if (form.buttons && Object.keys(form.buttons).length > 0) {
    const [bk, bv] = Object.entries(form.buttons)[0];
    fields[bk] = bv;
  }
  return fields;
}

async function fetchTipoViaFiltro(baseUrl, tipoTarget, logs) {
  let tipoHtml = null;
  try {
    const frameRes = await sirFetch(`${baseUrl}${RAL_PATH}`, {}, logs);
    if (frameRes.loginFlag) return { loginRequired: true, html: null };
    const filtroFrame = extractFrames(frameRes.html).find((fr) => fr.name === F_FILTRO || fr.src.toLowerCase().includes('filtro'));
    if (filtroFrame) {
      const filtroUrl = new URL(filtroFrame.src, frameRes.url).toString();
      const filtroPage = await sirFetch(filtroUrl, { referer: frameRes.url }, logs);
      if (filtroPage.loginFlag) return { loginRequired: true, html: null };
      const forms = extractForms(filtroPage.html);
      const tipoForm = forms.find((f) => Object.prototype.hasOwnProperty.call(f.selects, 'indic_tipo_recup'))
        || forms.find((f) => Object.values(f.selects).some((opts) => opts.some((o) => /^(RAL|REC)$/i.test(o))));
      if (tipoForm) {
        const fields = cleanFilterFields(tipoForm, tipoTarget);
        const actionUrl = tipoForm.action ? new URL(tipoForm.action, filtroPage.url).toString() : `${baseUrl}${RAL_PATH}`;
        const postRes = await sirFetch(actionUrl, { method: tipoForm.method, fields, referer: filtroPage.url }, logs);
        if (postRes.loginFlag) return { loginRequired: true, html: null };
        tipoHtml = await findRalListHtmlRecursive(postRes.html, postRes.url, 0, logs);
        if (!tipoHtml) {
          const retryFrame = await sirFetch(`${baseUrl}${RAL_PATH}`, {}, logs);
          if (retryFrame.loginFlag) return { loginRequired: true, html: null };
          tipoHtml = await findRalListHtmlRecursive(retryFrame.html, retryFrame.url, 0, logs);
        }
      }
    }
  } catch (e) {
    if (e?.message === 'sessao') return { loginRequired: true, html: null };
    logs.push(`${tipoTarget} via filtro falhou: ${e?.message || 'erro'}`);
  }
  return { loginRequired: false, html: tipoHtml };
}

async function readSirTabDom(tabId) {
  const resArr = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: () => {
      const html = document.documentElement ? document.documentElement.outerHTML : '';
      const rows = [];
      const trs = document.querySelectorAll('tr');
      for (const tr of trs) {
        const cells = Array.from(tr.cells || []).map((c) => (c.innerText || c.textContent || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim());
        if (cells.length >= 3 && cells.some((c) => c !== '')) {
          rows.push(cells);
        }
      }
      return { html, rows };
    },
  }).catch(() => []);
  return (resArr || []).map((r) => r?.result).filter(Boolean);
}

async function collectTipoViaHiddenTab(baseUrl, tipoTarget, logs) {
  if (!chrome.tabs || !chrome.scripting) return null;
  let tempTab = null;
  try {
    tempTab = await chrome.tabs.create({
      url: `${baseUrl}/navegacao/framesetNivel1Aplicacao.cfm`,
      active: false,
    });
    if (!tempTab?.id) return null;

    // Aguarda carregar o filtro com select de Tipo (REC/RAL) até 8s
    let formSubmitted = false;
    for (let i = 0; i < 16; i++) {
      await new Promise((r) => setTimeout(r, 500));
      const execRes = await chrome.scripting.executeScript({
        target: { tabId: tempTab.id, allFrames: true },
        func: (target) => {
          const selects = Array.from(document.querySelectorAll('select'));
          const sel = selects.find((s) => (s.name || '').toLowerCase().includes('tipo') || Array.from(s.options).some((o) => /^(RAL|REC)$/i.test((o.value || o.text || '').trim())));
          if (!sel || !sel.form) return { found: false };
          const opt = Array.from(sel.options).find((o) => ((o.value || o.text || '').trim().toUpperCase() === target));
          if (opt) sel.value = opt.value;
          else sel.value = target;
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          const btn = sel.form.querySelector('input[type="submit"], button[type="submit"], input[value*="Exibir" i], a[onclick*="submit" i]');
          if (btn) btn.click();
          else sel.form.submit();
          return { found: true };
        },
        args: [tipoTarget],
      }).catch(() => []);
      if ((execRes || []).some((r) => r?.result?.found)) {
        formSubmitted = true;
        break;
      }
    }
    if (!formSubmitted) {
      logs.push(`Aba oculta ${tipoTarget}: filtro não encontrado.`);
      return null;
    }

    // Aguarda tabela renderizar no frame de lista até 8s
    for (let i = 0; i < 16; i++) {
      await new Promise((r) => setTimeout(r, 500));
      const framesDom = await readSirTabDom(tempTab.id);
      for (const fr of framesDom) {
        if (!fr.html || isLoginPage(fr.html) || !hasSirTaskTable(fr.html)) continue;
        const c = countTasksFromHtml(fr.html);
        const wanted = tipoTarget === 'REC' ? c.rec : (c.ral + c.qual);
        if (wanted > 0) {
          logs.push(`${tipoTarget} lida via aba do navegador: ${c.rec} REC / ${c.ral} RAL / ${c.qual} QUAL`);
          return fr;
        }
      }
    }
  } catch (e) {
    logs.push(`Aba oculta ${tipoTarget} falhou: ${e?.message || 'erro'}`);
  } finally {
    if (tempTab?.id) {
      try { await chrome.tabs.remove(tempTab.id); } catch { /* ignore */ }
    }
  }
  return null;
}

async function fetchSirTasksHtml(baseUrl, logs) {
  const collectedParts = [];
  const domRows = [];
  let totalTables = 0;

  // 1) Coleta REC explicitamente via filtro limpo (padrão da base manual: todas as CFs)
  let recHtml = null;
  const recFiltro = await fetchTipoViaFiltro(baseUrl, 'REC', logs);
  if (recFiltro.loginRequired) {
    return { loginRequired: true, html: '', domRows: [], recRows: [], ralRows: [], hasRecTable: false, hasRalTable: false };
  }
  recHtml = recFiltro.html;
  const recCheck1 = recHtml ? countTasksFromHtml(recHtml) : { rec: 0, qual: 0 };
  if (!recHtml || recCheck1.rec === 0) {
    for (const recUrl of [
      `${baseUrl}${REC_PATH}?indic_tipo_recup=REC&responsavel=&respCF=&dataIni=&dataFim=&prioridade=&durIni=0&durFim=0&tecnico=&n_assumidos=N&cliente=`,
      `${baseUrl}${REC_PATH}?indic_tipo_recup=REC`,
      `${baseUrl}${REC_PATH}`,
    ]) {
      try {
        const recRes = await sirFetch(recUrl, {}, logs);
        if (recRes.loginFlag) return { loginRequired: true, html: '', domRows: [], recRows: [], ralRows: [], hasRecTable: false, hasRalTable: false };
        if (hasSirTaskTable(recRes.html)) {
          const c = countTasksFromHtml(recRes.html);
          if (c.rec > 0) {
            recHtml = recRes.html;
            break;
          }
          if (!recHtml) recHtml = recRes.html;
        }
      } catch { /* ignore */ }
    }
  }
  if (!recHtml || countTasksFromHtml(recHtml).rec === 0) {
    const hiddenRec = await collectTipoViaHiddenTab(baseUrl, 'REC', logs);
    if (hiddenRec) {
      recHtml = hiddenRec.html;
      if (hiddenRec.rows?.length) domRows.push(...hiddenRec.rows);
    }
  }

  // 2) Coleta RAL (+ QUALIDADE) explicitamente via filtro limpo -> indic_tipo_recup=RAL
  let ralHtml = null;
  const ralFiltro = await fetchTipoViaFiltro(baseUrl, 'RAL', logs);
  if (ralFiltro.loginRequired) {
    return { loginRequired: true, html: '', domRows: [], recRows: [], ralRows: [], hasRecTable: false, hasRalTable: false };
  }
  ralHtml = ralFiltro.html;

  // Garante que ralHtml realmente contém linhas RAL/QUALIDADE; se não, consulta direto listaDeTarefasItensRecebidosRAL.cfm
  const ralCountsCheck = ralHtml ? countTasksFromHtml(ralHtml) : { ral: 0, qual: 0 };
  if (!ralHtml || (ralCountsCheck.ral + ralCountsCheck.qual === 0)) {
    const ralCandidates = [
      `${baseUrl}/generico/listaDeTarefasItensRecebidosRAL.cfm?responsavel=&respCF=&dataIni=&dataFim=&prioridade=&durIni=0&durFim=0&tecnico=&n_assumidos=N&cliente=`,
      `${baseUrl}/generico/listaDeTarefasItensRecebidosRAL.cfm?responsavel=&respCF=&dataIni=&dataFim=&prioridade=&durIni=0&durFim=0&tecnico=&n_assumidos=&cliente=&indic_tipo_recup=RAL`,
      `${baseUrl}/generico/NOVAlistaDeTarefasItensRecebidos.cfm?indic_tipo_recup=RAL&responsavel=&respCF=&dataIni=&dataFim=&prioridade=&durIni=0&durFim=0&tecnico=&n_assumidos=N&cliente=`,
    ];
    for (const ralDirectUrl of ralCandidates) {
      try {
        const dRes = await sirFetch(ralDirectUrl, {}, logs);
        if (!dRes.loginFlag && hasSirTaskTable(dRes.html)) {
          const dCheck = countTasksFromHtml(dRes.html);
          if (dCheck.ral + dCheck.qual > 0) {
            ralHtml = dRes.html;
            break;
          }
          if (!ralHtml) ralHtml = dRes.html;
        }
      } catch { /* ignore */ }
    }
  }

  // Fallback para RAL direto no frameFiltro / NOVAlistaDeTarefasItensRecebidos se frameset não respondeu
  if (!ralHtml) {
    try {
      const fDirect = await sirFetch(`${baseUrl}/generico/frameFiltro.cfm`, {}, logs);
      if (!fDirect.loginFlag) {
        const forms = extractForms(fDirect.html);
        const tipoForm = forms[0];
        if (tipoForm) {
          const fields = cleanFilterFields(tipoForm, 'RAL');
          const pRes = await sirFetch(`${baseUrl}${REC_PATH}`, { method: 'POST', fields, referer: fDirect.url }, logs);
          if (hasSirTaskTable(pRes.html)) {
            ralHtml = pRes.html;
          }
        }
      }
    } catch { /* ignore */ }
  }

  // Fallback: aba oculta no navegador
  const ralCheckFinal = ralHtml ? countTasksFromHtml(ralHtml) : { ral: 0, qual: 0 };
  if (!ralHtml || (ralCheckFinal.ral + ralCheckFinal.qual === 0)) {
    const hiddenRal = await collectTipoViaHiddenTab(baseUrl, 'RAL', logs);
    if (hiddenRal) {
      ralHtml = hiddenRal.html;
      if (hiddenRal.rows?.length) domRows.push(...hiddenRal.rows);
    }
  }

  // 3) Último fallback: lê aba SIR aberta no navegador somente para o tipo que ainda não retornou
  let openRecFrame = null;
  let openRalFrame = null;
  if (!recHtml || !ralHtml) {
    try {
      if (chrome.tabs && chrome.scripting) {
        const originPattern = `${new URL(baseUrl).origin}/*`;
        const tabs = await chrome.tabs.query({ url: [originPattern, 'http://10.13.54.150:20020/*'] });
        for (const tab of tabs) {
          if (!tab?.id) continue;
          const framesDom = await readSirTabDom(tab.id);
          for (const fr of framesDom) {
            if (!fr.html || isLoginPage(fr.html) || !hasSirTaskTable(fr.html)) continue;
            const c = countTasksFromHtml(fr.html);
            if (!recHtml && !openRecFrame && c.rec > 0) {
              openRecFrame = fr;
              recHtml = fr.html;
              if (fr.rows?.length) domRows.push(...fr.rows);
              logs.push(`REC lida via fallback da aba aberta (tab ${tab.id}): ${c.rec} REC`);
            }
            if (!ralHtml && !openRalFrame && (c.ral + c.qual) > 0) {
              openRalFrame = fr;
              ralHtml = fr.html;
              if (fr.rows?.length) domRows.push(...fr.rows);
              logs.push(`RAL lida via fallback da aba aberta (tab ${tab.id}): ${c.ral} RAL / ${c.qual} QUAL`);
            }
          }
        }
      }
    } catch { /* ignore */ }
  }

  const hasRecTable = Boolean(recHtml && hasSirTaskTable(recHtml));
  const hasRalTable = Boolean(ralHtml && hasSirTaskTable(ralHtml));

  if (hasRecTable) {
    collectedParts.push(recHtml);
    totalTables += extractFormStats(recHtml).tableCount;
  }
  if (ralHtml) {
    collectedParts.push(ralHtml);
    totalTables += extractFormStats(ralHtml).tableCount;
  }

  const recRows = openRecFrame?.rows?.length
    ? openRecFrame.rows
    : (recHtml ? extractSirRowsFromHtml(recHtml) : []);
  const ralRows = openRalFrame?.rows?.length
    ? openRalFrame.rows
    : (ralHtml ? extractSirRowsFromHtml(ralHtml) : []);

  return {
    loginRequired: false,
    html: collectedParts.join('\n'),
    domRows,
    recRows,
    ralRows,
    hasRecTable,
    hasRalTable,
    tableCount: totalTables,
  };
}

function splitSirTableRows(html) {
  const clean = String(html || '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
  const trChunks = clean.split(/<tr\b[^>]*>/i).slice(1);
  return trChunks.map((chunk) => chunk.split(/<\/tr>|<\/table>/i)[0]);
}

function decodeHtmlEntitiesBasic(str) {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractSirRowsFromHtml(html) {
  const rows = [];
  for (const rowChunk of splitSirTableRows(html)) {
    const cellChunks = rowChunk.split(/<t[dh]\b[^>]*>/i).slice(1);
    if (cellChunks.length < 3) continue;
    const cells = cellChunks.map((c) => {
      const inner = c.split(/<\/t[dh]>/i)[0];
      return decodeHtmlEntitiesBasic(inner.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' '));
    });
    if (cells.some((c) => c !== '')) {
      rows.push(cells);
    }
  }
  return rows;
}

const PANEL_CF_REGEX = /(?:RT|RC)\s*\/\s*(?:RJO|VTA)\s*\/\s*(?:SUF|SEF|NOF|LGS|BX1|BXD|MTP|NO1|NO2|NO3|OE1|CZS|SU2|SUL2|MTN|MTS|NOR|SUL|JM)\b/i;

function isPanelCfText(txt) {
  return PANEL_CF_REGEX.test(String(txt || ''));
}

function isBsRecText(txt) {
  return /(?:^|\/|\s)BS(?:\/|\s|$)/i.test(String(txt || ''));
}

async function getOpenSirTabs(baseUrl) {
  try {
    if (!chrome.tabs) return [];
    const patterns = [
      'http://10.13.54.150:20020/*',
      'http://10.53.224.155/*',
      'http://172.30.130.133/*',
    ];
    if (baseUrl) {
      try {
        const originPattern = `${new URL(baseUrl).origin}/*`;
        if (!patterns.includes(originPattern)) patterns.push(originPattern);
      } catch { /* ignore */ }
    }
    return await chrome.tabs.query({ url: patterns });
  } catch {
    return [];
  }
}

function countTasksFromRows(recRows, ralRows, fallbackHtml) {
  const recIds = new Set();
  const ralIds = new Set();
  const qualIds = new Set();
  const assocIds = new Set();

  const extractTicketKey = (txt, prefix) => {
    const mFull = txt.match(/\b(?:RAL|REC)-\d{3,10}\/\d{4}\b/);
    if (mFull) return mFull[0];
    const mNum = txt.match(/\b\d{4,10}\/\d{4}\b/);
    if (mNum) return `${prefix}-${mNum[0]}`;
    return null;
  };

  for (const cells of (recRows || [])) {
    const txt = (Array.isArray(cells) ? cells.join(' ') : Object.values(cells || {}).join(' ')).toUpperCase();
    const id = extractTicketKey(txt, 'REC');
    if (!id) continue;
    // Aplica o mesmo filtro da base manual: exige CF válido do painel e ignora BS
    if (!isPanelCfText(txt) || isBsRecText(txt)) continue;
    recIds.add(id);
    if (txt.includes('ASSOC')) assocIds.add(id);
  }

  for (const cells of (ralRows || [])) {
    const txt = (Array.isArray(cells) ? cells.join(' ') : Object.values(cells || {}).join(' ')).toUpperCase();
    const id = extractTicketKey(txt, 'RAL');
    if (!id) continue;
    // Aplica o mesmo filtro da base manual: exige CF válido do painel
    if (!isPanelCfText(txt)) continue;
    if (txt.includes('ASSOC')) assocIds.add(id);
    if (txt.includes('QUALIDADE') || txt.includes('QUAL.')) qualIds.add(id);
    else ralIds.add(id);
  }

  if (recIds.size === 0 && ralIds.size === 0 && qualIds.size === 0 && fallbackHtml) {
    return countTasksFromHtml(fallbackHtml);
  }
  return { ral: ralIds.size, rec: recIds.size, qual: qualIds.size, assoc: assocIds.size };
}

function countTasksFromHtml(html) {
  const rowChunks = splitSirTableRows(html);
  let ral = 0;
  let rec = 0;
  let qual = 0;
  let assoc = 0;
  for (const tr of rowChunks) {
    const txt = decodeHtmlEntitiesBasic(tr.replace(/<[^>]+>/g, ' ')).toUpperCase();
    const hasTicketId = /\b(?:RAL|REC)-\d{4,10}\/\d{4}\b/.test(txt) || /\b\d{5,8}\/\d{4}\b/.test(txt);
    if (!hasTicketId) continue;
    const isQual = txt.includes('QUALIDADE') || txt.includes('QUAL.');
    const isRec = /\bREC-\d{4,10}\/\d{4}\b/.test(txt) || txt.includes(' REC ') || txt.includes('REC/') || /\bREC\b/.test(txt);
    const isRal = /\bRAL-\d{4,10}\/\d{4}\b/.test(txt) || txt.includes(' RAL ') || txt.includes('RAL/') || /\bRAL\b/.test(txt);
    if (txt.includes('ASSOC')) assoc++;
    if (isQual) qual++;
    else if (isRec) rec++;
    else if (isRal) ral++;
  }
  return { ral, rec, qual, assoc };
}

function encodeHtmlForIngest(rawHtml) {
  // Remove scripts, styles e handlers mantendo tabelas aninhadas intactas (ColdFusion usa <table> aninhadas)
  const cleanHtml = String(rawHtml || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  const bytes = new TextEncoder().encode(cleanHtml);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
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

async function setBadge(text, color, title) {
  try {
    await chrome.action.setBadgeText({ text });
    await chrome.action.setBadgeBackgroundColor({ color });
    if (title) {
      await chrome.action.setTitle({ title });
    }
  } catch { /* ignore */ }
}

async function runCollection(manual = false, transientCreds = null) {
  const cfg = await getConfig();
  if (transientCreds) {
    if (transientCreds.sirUser) cfg.sirUser = transientCreds.sirUser;
    if (transientCreds.sirPass) {
      cfg.sirPass = transientCreds.sirPass;
      if (chrome.storage.session) {
        try { await chrome.storage.session.set({ sirPassSession: transientCreds.sirPass }); } catch { /* ignore */ }
      }
    }
  }
  if (!cfg.collectorEnabled && !manual) {
    return { ok: false, skipped: true };
  }
  if (isCollecting) {
    return { ok: false, error: 'Coleta já em andamento.' };
  }
  if (cfg.collectorEnabled) {
    const existingAlarm = await chrome.alarms.get(ALARM_NAME);
    if (!existingAlarm || existingAlarm.periodInMinutes !== 1) {
      await chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 });
    }
  }

  isCollecting = true;
  const logs = [];
  const pipeline = [
    { key: 'conn', label: '1. Conexão SIR', state: 'run', detail: 'Testando VPN/rede...' },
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
    statusDesc: 'Validando conexão, sessão, extração e gravação no banco.',
    warningMsg: '',
    lastError: '',
    pipelineSteps: pipeline.map((s) => ({ ...s })),
  });
  await setBadge('...', '#f59e0b', 'Gestão Rede Externa: Coletando SIR...');

  try {
    const candidates = buildNetworkCandidates(cfg);
    const active = await resolveActiveNetwork(candidates, logs);

    if (!active.ok) {
      const msg = 'Não foi possível alcançar o SIR na intranet (REDE 1 / REDE 2 / Reserva). Verifique VPN ou rede Claro.';
      await setPipe('conn', 'err', 'Sem resposta VPN/SIR');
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
    await setPipe('conn', 'ok', `${active.network.label} ativa`);
    await setPipe('auth', 'run', 'Verificando sessão...');

    if (cfg.authMode === 'login') {
      if (isLoginPage(active.entryHtml)) {
        logs.push('Sessão SIR ausente; autenticando com credenciais...');
        const loginRes = await performSirLogin(active, cfg, logs);
        if (!loginRes.ok) {
          await setPipe('auth', 'err', 'Login recusado');
          await chrome.storage.local.set({
            statusKey: 'expired',
            statusLabel: 'LOGIN FALHOU',
            statusTitle: 'Falha ao autenticar no SIR',
            statusDesc: loginRes.error,
            warningMsg: loginRes.error,
            lastError: loginRes.error,
            activeNetwork: active.network.label,
            diagnosticLog: logs.join('\n'),
          });
          await setBadge('OFF', '#ef4444', `Gestão Rede Externa: ${loginRes.error}`);
          return { ok: false, error: loginRes.error };
        }
      }
    }
    await setPipe('auth', 'ok', 'Sessão SIR ativa');

    // Regra operacional: se somente 1 aba do SIR estiver aberta, não atualizar e avisar o usuário
    const openSirTabs = await getOpenSirTabs(active.network.base);
    if (openSirTabs.length === 1) {
      const msg = 'As duas abas do SIR (RAL e REC) precisam estar abertas para atualizar o portal.';
      logs.push(`BLOQUEADO: apenas 1 aba do SIR aberta (${openSirTabs[0]?.url || ''}).`);
      await setPipe('extract', 'err', 'Apenas 1 aba SIR aberta');
      await chrome.storage.local.set({
        statusKey: 'warning',
        statusLabel: '2 ABAS SIR',
        statusTitle: 'As duas abas do SIR precisam estar abertas',
        statusDesc: msg,
        warningMsg: msg,
        lastError: msg,
        activeNetwork: active.network.label,
        diagnosticLog: logs.join('\n'),
      });
      await setBadge('2ABAS', '#f59e0b', `Gestão Rede Externa: ${msg}`);
      return { ok: false, error: msg };
    }

    await setPipe('extract', 'run', 'Lendo REC e RAL...');

    let tasksRes = await fetchSirTasksHtml(active.network.base, logs);

    if (tasksRes.loginRequired && cfg.authMode === 'login') {
      logs.push('Sessão SIR expirou; reconectando...');
      const reLogin = await performSirLogin(active, cfg, logs);
      if (reLogin.ok) {
        tasksRes = await fetchSirTasksHtml(active.network.base, logs);
      }
    }

    if (tasksRes.loginRequired) {
      const msg = cfg.authMode === 'session'
        ? `Sessão SIR expirada. Faça login em ${active.network.base}/index.cfm ou use a aba "Login do SIR".`
        : 'Sessão SIR expirada — verifique usuário e senha.';
      await setPipe('auth', 'err', 'Sessão expirada');
      await chrome.storage.local.set({
        statusKey: 'expired',
        statusLabel: 'SESSÃO EXPIRADA',
        statusTitle: 'Sessão SIR expirada',
        statusDesc: msg,
        warningMsg: msg,
        lastError: msg,
        activeNetwork: active.network.label,
        diagnosticLog: logs.join('\n'),
      });
      await setBadge('OFF', '#ef4444', 'Gestão Rede Externa: Sessão SIR expirada');
      return { ok: false, error: msg };
    }

    if (!tasksRes.hasRecTable || !tasksRes.hasRalTable) {
      const msg = 'As duas abas do SIR (RAL e REC) precisam estar abertas e carregadas para atualizar o portal.';
      logs.push(`BLOQUEADO: coleta incompleta (hasRec:${tasksRes.hasRecTable} hasRal:${tasksRes.hasRalTable}).`);
      await setPipe('extract', 'err', 'RAL e REC obrigatórias');
      await chrome.storage.local.set({
        statusKey: 'warning',
        statusLabel: '2 ABAS SIR',
        statusTitle: 'As duas abas do SIR precisam estar abertas',
        statusDesc: msg,
        warningMsg: msg,
        lastError: msg,
        activeNetwork: active.network.label,
        diagnosticLog: logs.join('\n'),
      });
      await setBadge('2ABAS', '#f59e0b', `Gestão Rede Externa: ${msg}`);
      return { ok: false, error: msg };
    }

    const counts = countTasksFromRows(tasksRes.recRows, tasksRes.ralRows, tasksRes.html);
    if ((tasksRes.tableCount || 0) === 0 || !hasSirTaskTable(tasksRes.html)) {
      const warn = 'A lista veio sem tabela de tarefas após consultar o SIR. Tentaremos novamente em 60s.';
      logs.push(`AVISO: ${warn}`);
      await setPipe('extract', 'err', 'Tabela vazia no SIR');
      await chrome.storage.local.set({
        statusKey: 'warning',
        statusLabel: 'LISTA VAZIA',
        statusTitle: 'Aguardando retorno da tabela SIR',
        statusDesc: 'O SIR respondeu sem linhas nesta tentativa.',
        warningMsg: warn,
        activeNetwork: active.network.label,
        diagnosticLog: logs.join('\n'),
      });
      await setBadge('0', '#f59e0b', 'Gestão Rede Externa: Lista vazia do SIR');
      return { ok: false, error: warn };
    }

    await setPipe('extract', 'ok', `${counts.rec} REC · ${counts.ral} RAL · ${counts.qual} QUAL`);
    await setPipe('send', 'run', 'Enviando para o portal...');

    const portalCandidates = ['https://gestaoredeexterna.shardweb.app'];
    if (cfg.portalUrl && !portalCandidates.includes(cfg.portalUrl)) {
      portalCandidates.push(cfg.portalUrl);
    }
    if (!portalCandidates.includes('https://gestaoredeexterna.com.br')) {
      portalCandidates.push('https://gestaoredeexterna.com.br');
    }
    if (!portalCandidates.includes('https://www.gestaoredeexterna.com.br')) {
      portalCandidates.push('https://www.gestaoredeexterna.com.br');
    }

    let resp = null;
    let data = {};
    let lastPortalErr = null;
    const htmlB64 = encodeHtmlForIngest(tasksRes.html);
    const extractedRows = (tasksRes.domRows && tasksRes.domRows.length > 0)
      ? [...tasksRes.domRows, ...extractSirRowsFromHtml(tasksRes.html)]
      : extractSirRowsFromHtml(tasksRes.html);
    const ingestPayload = {
      collector_id: cfg.collectorId,
      collector_name: cfg.collectorName || cfg.sirUser || undefined,
      collector_kind: 'extension',
      sir_network: active.network.label,
      html_b64: htmlB64,
      rows: extractedRows,
      rec_rows: tasksRes.recRows || [],
      ral_rows: tasksRes.ralRows || [],
      has_rec_table: Boolean(tasksRes.hasRecTable),
      has_ral_table: Boolean(tasksRes.hasRalTable),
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
        const rawText = await resp.text().catch(() => '');
        try { data = JSON.parse(rawText || '{}'); } catch { data = {}; }
        logs.push(`POST ${ingestUrl} -> ${resp.status} | CFs:[${(data.cfs_collected || []).join(',')}] ativos:${data.active_collectors || 1}`);
        break;
      } catch (e) {
        lastPortalErr = e;
        logs.push(`Falha ao conectar em ${ingestUrl}: ${e?.name === 'AbortError' ? 'timeout' : (e?.message || 'erro')}`);
      }
    }

    if (!resp || resp.status === 403) {
      const relay = await postIngestViaOpenPortalTab(ingestPayload, cfg.syncToken, logs);
      if (relay && relay.ok) {
        resp = { ok: true, status: relay.status };
        data = relay.data || {};
      }
    }

    if (!resp) {
      throw lastPortalErr || new Error('Portal inacessível');
    }

    if (!resp.ok) {
      await setPipe('send', 'err', `HTTP ${resp.status}`);
      if (resp.status === 403) {
        throw new Error('HTTP 403 (Cloudflare/VPN). Abra gestaoredeexterna.com.br em uma aba e clique em Atualizar agora.');
      }
      throw new Error(data?.error || `Portal retornou HTTP ${resp.status}`);
    }
    await setPipe('send', 'ok', `HTTP ${resp.status} enviado`);
    await setPipe('db', 'run', 'Validando gravação...');

    const finalCounts = data.counts || counts;
    const total = (finalCounts.ral || 0) + (finalCounts.rec || 0) + (finalCounts.qual || 0);
    const cfsList = data.cfs_collected || [];
    const nowStr = formatNowBr();

    if ((total === 0 && cfsList.length === 0) || data.db_saved === false) {
      const warn = data.warning || 'Tabela recebida sem linhas válidas de RAL/REC (CFs vazias).';
      logs.push(`AVISO: ${warn} (raw_rows:${data.raw_rows_count ?? '?'})`);
      await setPipe('db', 'err', 'CFs vazias (0 gravado)');
      await chrome.storage.local.set({
        statusKey: 'warning',
        statusLabel: 'SEM DADOS SIR',
        statusTitle: 'Nenhuma tarefa RAL/REC extraída',
        statusDesc: warn,
        warningMsg: warn,
        counts: finalCounts,
        cfsCollected: [],
        activeCollectors: data.active_collectors || 1,
        activeNetwork: active.network.label,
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
      statusDesc: `Atualização automática a cada 60 segundos (${active.network.label}).`,
      warningMsg: '',
      lastSyncAt: nowStr,
      lastError: '',
      counts: finalCounts,
      cfsCollected: cfsList,
      activeCollectors: data.active_collectors || 1,
      activeNetwork: active.network.label,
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
  await chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 });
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
      if (chrome.storage.session) {
        try { await chrome.storage.session.remove(['sirPassSession']); } catch { /* ignore */ }
      }
      await chrome.storage.local.set({ rememberLogin: false });
      sendResponse({ ok: true });
    })();
    return true;
  }
  return false;
});
