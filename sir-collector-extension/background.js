const GRAFANA_BASE = 'http://10.10.62.42:3000';
const GRAFANA_SOURCES = [
  {
    kind: 'RAL',
    uid: 'cdnavnupuuw3kc',
    url: `${GRAFANA_BASE}/d/cdnavnupuuw3kc/total-ral-rre?orgId=1`,
  },
  {
    kind: 'REC',
    uid: 'fdnaw97b647b4d',
    url: `${GRAFANA_BASE}/d/fdnaw97b647b4d/total-rec-rre?orgId=1`,
  },
];

const KNOWN_CFS = [
  'MTN', 'MTS', 'NOR', 'SUL',
  'SUF', 'SEF', 'NOF', 'LGS', 'BX1', 'MTP',
  'NO1', 'NO2', 'NO3', 'OE1', 'SU2', 'CZS',
];

const DEFAULT_PORTAL_URL = 'https://gestaoredeexterna.shardweb.app';
const DEFAULT_TOKEN = 'sgo_8f4c19a7e2b64d0391f5c8a2d7e4b609';
const ALARM_NAME = 'gestao_externa_auto_collect';
const POLL_ALARM_NAME = 'gestao_externa_remote_poll';
const FETCH_TIMEOUT_MS = 25000;

let isCollecting = false;
let isPollingRemote = false;

function formatNowBr() {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${dd}/${mm}, ${hh}:${mi}:${ss}`;
}

function formatTimeBr() {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mi}:${ss}`;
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
    collectorEnabled: data.collectorEnabled !== false,
  };
}

async function setBadge(text, color, title) {
  try {
    await chrome.action.setBadgeText({ text: String(text || '') });
    if (color) await chrome.action.setBadgeBackgroundColor({ color });
    if (title) await chrome.action.setTitle({ title });
  } catch { /* ignore */ }
}

async function resetPipeline() {
  const steps = [
    { key: 'conn', label: '1. Conectado', state: 'wait', detail: 'Aguardando' },
    { key: 'base', label: '2. Base salva', state: 'wait', detail: 'Aguardando' },
    { key: 'send', label: '3. Conectado com o servidor', state: 'wait', detail: 'Aguardando' },
    { key: 'db', label: '4. Grafana atualizado', state: 'wait', detail: 'Aguardando' },
  ];
  await chrome.storage.local.set({ pipelineSteps: steps });
  return steps;
}

async function setPipe(key, state, detail) {
  const { pipelineSteps } = await chrome.storage.local.get(['pipelineSteps']);
  const steps = Array.isArray(pipelineSteps) ? pipelineSteps : await resetPipeline();
  const next = steps.map((s) => (s.key === key ? { ...s, state, detail } : s));
  await chrome.storage.local.set({ pipelineSteps: next });
}

function getPortalCandidates(cfg, preferredOrigin = null) {
  const list = [];
  if (preferredOrigin && preferredOrigin.startsWith('http')) {
    list.push(preferredOrigin.replace(/\/+$/, ''));
  }
  if (cfg.portalUrl && !list.includes(cfg.portalUrl)) {
    list.push(cfg.portalUrl);
  }
  for (const def of [
    'https://gestaoredeexterna.shardweb.app',
    'https://gestaoredeexterna.com.br',
    'https://www.gestaoredeexterna.com.br',
  ]) {
    if (!list.includes(def)) list.push(def);
  }
  return list;
}

async function sendViaPortalTab(tabId, path, bodyObj, syncToken) {
  // 1a. Tenta via content script portal-bridge.js (não precisa de chrome.scripting)
  try {
    const bridgeRes = await new Promise((resolve) => {
      chrome.tabs.sendMessage(
        tabId,
        { action: 'relayPortalFetch', path, payload: bodyObj || {}, token: syncToken },
        (resp) => {
          if (chrome.runtime.lastError || !resp) return resolve(null);
          resolve(resp);
        }
      );
    });
    if (bridgeRes && bridgeRes.status > 0 && bridgeRes.status !== 403) {
      return bridgeRes;
    }
  } catch { /* tenta executeScript */ }

  // 1b. Tenta via chrome.scripting.executeScript na aba do portal
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: async (apiPath, payload, token) => {
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 15000);
          const r = await fetch(apiPath, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              'X-SIR-Sync-Token': token,
            },
            body: JSON.stringify(payload || {}),
            signal: ctrl.signal,
          });
          clearTimeout(timer);
          const txt = await r.text();
          let j = {};
          try { j = JSON.parse(txt || '{}'); } catch { j = {}; }
          return { ok: r.ok, status: r.status, data: j, basePortal: window.location.origin };
        } catch (err) {
          return { ok: false, status: 0, error: err?.message || 'relay_err' };
        }
      },
      args: [path, bodyObj || {}, syncToken],
    });
    const res = results?.[0]?.result;
    if (res && res.status > 0 && res.status !== 403) {
      return res;
    }
  } catch { /* ignore */ }
  return null;
}

async function portalApiRequest(path, bodyObj, cfg, preferredOrigin = null, logs = []) {
  const portalTabPatterns = [
    'https://gestaoredeexterna.shardweb.app/*',
    'https://gestaoredeexterna.com.br/*',
    'https://www.gestaoredeexterna.com.br/*',
    'http://127.0.0.1/*',
    'http://localhost/*',
  ];

  // Camada 1: Relay via aba já aberta do portal (mesma origem, usa proxy/cookies/Cloudflare do navegador)
  try {
    const tabs = await chrome.tabs.query({ url: portalTabPatterns });
    const orderedTabs = [...(tabs || [])].sort((a, b) => {
      if (preferredOrigin) {
        const aMatch = (a.url || '').startsWith(preferredOrigin) ? 1 : 0;
        const bMatch = (b.url || '').startsWith(preferredOrigin) ? 1 : 0;
        if (aMatch !== bMatch) return bMatch - aMatch;
      }
      return (b.active ? 1 : 0) - (a.active ? 1 : 0);
    });
    for (const tab of orderedTabs) {
      if (!tab?.id) continue;
      const res = await sendViaPortalTab(tab.id, path, bodyObj, cfg.syncToken);
      if (res) return res;
    }
  } catch (e) {
    if (logs) logs.push(`Relay aba aberta indisponível: ${e?.message || 'erro'}`);
  }

  // Camada 2: Fetch direto do Service Worker
  const candidates = getPortalCandidates(cfg, preferredOrigin);
  let lastErr = null;

  for (const basePortal of candidates) {
    const url = `${basePortal}${path}`;
    try {
      const resp = await fetchWithTimeout(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-SIR-Sync-Token': cfg.syncToken,
        },
        body: JSON.stringify(bodyObj || {}),
      }, 10000);
      const rawText = await resp.text().catch(() => '');
      let data = {};
      try { data = JSON.parse(rawText || '{}'); } catch { data = {}; }
      if (resp.status !== 403) {
        return { ok: resp.ok, status: resp.status, data, basePortal };
      }
      lastErr = new Error(`HTTP 403 em ${basePortal}`);
    } catch (e) {
      lastErr = e;
      if (logs) logs.push(`Falha direta ${url}: ${e?.message || 'erro'}`);
    }
  }

  // Camada 3: Se proxy corporativo bloqueou o Service Worker e não havia aba aberta, abre aba oculta temporária do portal
  for (const basePortal of candidates.slice(0, 2)) {
    let tempTab = null;
    try {
      tempTab = await chrome.tabs.create({ url: `${basePortal}/grafana`, active: false });
      if (tempTab?.id) {
        for (let i = 0; i < 12; i++) {
          await new Promise((r) => setTimeout(r, 700));
          const tInfo = await chrome.tabs.get(tempTab.id).catch(() => null);
          if (tInfo && tInfo.status === 'complete') break;
        }
        const res = await sendViaPortalTab(tempTab.id, path, bodyObj, cfg.syncToken);
        if (res) return res;
      }
    } catch { /* ignore */ }
    finally {
      if (tempTab?.id) {
        try { await chrome.tabs.remove(tempTab.id); } catch { /* ignore */ }
      }
    }
  }

  throw lastErr || new Error('Portal inacessível pelo notebook corporativo. Mantenha a aba do portal aberta.');
}

function flattenPanels(panels, out = []) {
  for (const p of panels || []) {
    if (!p) continue;
    if (Array.isArray(p.panels) && p.panels.length > 0) {
      flattenPanels(p.panels, out);
    }
    if (Array.isArray(p.targets) && p.targets.length > 0) {
      out.push(p);
    }
  }
  return out;
}

function buildTemplatingVars(dashboard) {
  const vars = {};
  const list = dashboard?.templating?.list || [];
  for (const v of list) {
    if (!v || !v.name) continue;
    let val = v.current?.value;
    if (Array.isArray(val)) val = val[0];
    if (val === undefined || val === null || val === '$__all') {
      const firstOpt = (v.options || []).find((o) => o && o.value && o.value !== '$__all');
      val = firstOpt ? firstOpt.value : '';
    }
    if (val !== undefined && val !== null && String(val) !== '') {
      vars[v.name] = String(val);
    }
  }
  return vars;
}

function substituteVars(str, vars) {
  if (typeof str !== 'string') return str;
  let out = str;
  for (const [k, v] of Object.entries(vars || {})) {
    out = out.replace(new RegExp(`\\$\\{${k}(?::[^}]+)?\\}`, 'g'), v);
    out = out.replace(new RegExp(`\\$${k}\\b`, 'g'), v);
  }
  return out;
}

function resolveGrafanaTimeMs(rawTime, isEnd = false) {
  const now = Date.now();
  if (!rawTime || rawTime === 'now') return now;
  const s = String(rawTime).trim();
  const m = s.match(/^now-(\d+)([smhdw])$/i);
  if (m) {
    const num = parseInt(m[1], 10);
    const unit = m[2].toLowerCase();
    const mult = unit === 's' ? 1000 : unit === 'm' ? 60000 : unit === 'h' ? 3600000 : unit === 'd' ? 86400000 : 604800000;
    return now - num * mult;
  }
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) return parsed;
  return isEnd ? now : now - 24 * 3600 * 1000;
}

function framesToRowObjects(dsResp) {
  const rows = [];
  const results = dsResp?.results || {};
  for (const refRes of Object.values(results)) {
    const frames = refRes?.frames || [];
    for (const frame of frames) {
      const fields = frame?.schema?.fields || [];
      const values = frame?.data?.values || [];
      if (!fields.length || !values.length) continue;
      const rowCount = values[0]?.length || 0;
      for (let r = 0; r < rowCount; r++) {
        const obj = {};
        for (let c = 0; c < fields.length; c++) {
          const fname = fields[c]?.name || fields[c]?.labels?.name || `col_${c}`;
          const val = values[c]?.[r];
          if (val !== undefined && val !== null) {
            obj[fname] = val;
          }
        }
        if (Object.keys(obj).length > 0) rows.push(obj);
      }
    }
  }
  return rows;
}

function extractCfCountsFromRows(rows, kind, cfCounts) {
  const seenTickets = new Set();
  for (const r of rows || []) {
    const entries = Object.entries(r || {});
    let detectedCf = null;
    let detectedNum = null;
    let ticketNum = '';
    let isQualRow = false;

    for (const [k, v] of entries) {
      const kl = String(k)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '');
      const vs = String(v ?? '').trim();
      const vUp = vs.toUpperCase();
      if (vUp.includes('QUALIDADE')) isQualRow = true;

      if (!ticketNum && /^(numero|numrecup|numrec|ticket|ticketnumber|ral|rec|col0)$/.test(kl) && /\d{4,}/.test(vs)) {
        ticketNum = vs.replace(/\s+/g, '');
      }

      if (!detectedCf) {
        if (/^(area|cf|cfresp|cfexec|col9|col8)$/.test(kl) || !kl.includes('design')) {
          for (const cf of KNOWN_CFS) {
            if (vUp === cf || vUp.includes(`/${cf}/`) || new RegExp(`\\b${cf}\\b`).test(vUp)) {
              detectedCf = cf === 'MTS' ? 'MTN' : cf;
              break;
            }
          }
        }
      }

      if (
        detectedNum === null &&
        typeof v === 'number' &&
        Number.isFinite(v) &&
        v >= 0 &&
        v < 50000 &&
        !/time|timestamp|id|ano|year|numero|numrec|ticket/i.test(kl)
      ) {
        detectedNum = Math.round(v);
      } else if (
        detectedNum === null &&
        /^\d{1,4}$/.test(vs) &&
        /(total|qtd|count|value|ral|rec|qual|abert)/i.test(kl)
      ) {
        detectedNum = parseInt(vs, 10);
      }
    }

    if (detectedCf && ticketNum) {
      const tKey = `${kind}:${ticketNum}`;
      if (seenTickets.has(tKey)) continue;
      seenTickets.add(tKey);
      if (!cfCounts[detectedCf]) cfCounts[detectedCf] = { ral: 0, rec: 0, qualidade: 0 };
      if (kind === 'RAL') {
        if (isQualRow) cfCounts[detectedCf].qualidade += 1;
        else cfCounts[detectedCf].ral += 1;
      } else {
        cfCounts[detectedCf].rec += 1;
      }
    } else if (detectedCf && detectedNum !== null) {
      if (!cfCounts[detectedCf]) cfCounts[detectedCf] = { ral: 0, rec: 0, qualidade: 0 };
      if (kind === 'RAL') {
        if (isQualRow) cfCounts[detectedCf].qualidade = Math.max(cfCounts[detectedCf].qualidade, detectedNum);
        else cfCounts[detectedCf].ral = Math.max(cfCounts[detectedCf].ral, detectedNum);
      } else {
        cfCounts[detectedCf].rec = Math.max(cfCounts[detectedCf].rec, detectedNum);
      }
    }
  }
}

async function fetchGrafanaDashboardViaApi(source, logs) {
  const apiUrl = `${GRAFANA_BASE}/api/dashboards/uid/${source.uid}`;
  const resp = await fetchWithTimeout(apiUrl, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  }, 15000);

  if (!resp.ok) {
    logs.push(`Grafana API ${source.kind} -> HTTP ${resp.status}`);
    return { ok: false, status: resp.status, rows: [] };
  }

  const dashJson = await resp.json().catch(() => null);
  const dashboard = dashJson?.dashboard;
  if (!dashboard) {
    logs.push(`Grafana API ${source.kind}: dashboard JSON vazio`);
    return { ok: false, status: resp.status, rows: [] };
  }

  const panels = flattenPanels(dashboard.panels || []);
  const vars = buildTemplatingVars(dashboard);
  const fromMs = resolveGrafanaTimeMs(dashboard.time?.from || 'now-24h', false);
  const toMs = resolveGrafanaTimeMs(dashboard.time?.to || 'now', true);

  const queries = [];
  for (const panel of panels) {
    const panelDs = panel.datasource;
    for (const tgt of panel.targets || []) {
      if (tgt.hide) continue;
      const ds = tgt.datasource || panelDs;
      if (!ds) continue;
      const q = {
        ...tgt,
        refId: `${panel.id || 'p'}_${tgt.refId || 'A'}`,
        datasource: ds,
      };
      if (typeof q.rawSql === 'string') q.rawSql = substituteVars(q.rawSql, vars);
      if (typeof q.expr === 'string') q.expr = substituteVars(q.expr, vars);
      if (typeof q.query === 'string') q.query = substituteVars(q.query, vars);
      queries.push(q);
    }
  }

  if (queries.length === 0) {
    logs.push(`Grafana ${source.kind}: 0 queries encontradas nos painéis`);
    return { ok: true, rows: [] };
  }

  const dsResp = await fetchWithTimeout(`${GRAFANA_BASE}/api/ds/query`, {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-cache, no-store',
      'Pragma': 'no-cache',
    },
    body: JSON.stringify({
      queries,
      from: String(fromMs),
      to: String(toMs),
    }),
  }, 20000);

  if (!dsResp.ok) {
    logs.push(`Grafana /api/ds/query ${source.kind} -> HTTP ${dsResp.status}`);
    return { ok: false, status: dsResp.status, rows: [] };
  }

  const dsData = await dsResp.json().catch(() => ({}));
  const rows = framesToRowObjects(dsData);
  logs.push(`Grafana API ${source.kind}: ${panels.length} painéis, ${rows.length} linhas extraídas`);
  return { ok: true, rows };
}

async function fetchGrafanaDashboardViaTab(source, logs) {
  let tab = null;
  let createdByUs = false;
  try {
    const existingTabs = await chrome.tabs.query({ url: `${GRAFANA_BASE}/d/${source.uid}*` });
    if (existingTabs && existingTabs.length > 0) {
      tab = existingTabs[0];
    } else {
      tab = await chrome.tabs.create({ url: source.url, active: false });
      createdByUs = true;
      for (let attempt = 0; attempt < 12; attempt++) {
        await new Promise((r) => setTimeout(r, 750));
        try {
          const probe = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: () => document.querySelectorAll('[role="row"], table tr').length,
          });
          if ((probe?.[0]?.result || 0) > 1) break;
        } catch { /* ainda carregando */ }
      }
    }

    if (!tab?.id) return [];

    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: async (knownCfs) => {
        const rowMap = new Map();
        const addRowObj = (obj) => {
          const vals = Object.values(obj || {}).map((v) => String(v ?? '').trim());
          if (!vals.some(Boolean)) return;
          const key = vals.slice(0, 3).join('|') + '|' + (vals[vals.length - 1] || '');
          if (!rowMap.has(key)) rowMap.set(key, obj);
        };

        const scrapeOnce = () => {
          const roleTables = Array.from(document.querySelectorAll('[role="table"], table'));
          for (const tbl of roleTables) {
            if (tbl.tagName === 'TABLE') {
              const trs = Array.from(tbl.querySelectorAll('tr'));
              if (trs.length < 2) continue;
              const headers = Array.from(trs[0].querySelectorAll('th,td')).map((el) => (el.innerText || '').trim());
              for (let i = 1; i < trs.length; i++) {
                const cells = Array.from(trs[i].querySelectorAll('td,th')).map((el) => (el.innerText || '').trim());
                if (!cells.some(Boolean)) continue;
                const obj = {};
                cells.forEach((val, idx) => {
                  const key = headers[idx] || `col_${idx}`;
                  obj[key] = val;
                });
                addRowObj(obj);
              }
            } else {
              const headerCells = Array.from(tbl.querySelectorAll('[role="columnheader"]')).map((el) => (el.innerText || '').trim());
              const bodyRows = Array.from(tbl.querySelectorAll('[role="row"]'));
              for (const rowEl of bodyRows) {
                const cells = Array.from(rowEl.querySelectorAll('[role="cell"], [role="gridcell"]')).map((el) => (el.innerText || '').trim());
                if (!cells.length || !cells.some(Boolean)) continue;
                const obj = {};
                cells.forEach((val, idx) => {
                  const key = headerCells[idx] || `col_${idx}`;
                  obj[key] = val;
                });
                addRowObj(obj);
              }
            }
          }
        };

        scrapeOnce();

        // Rola containers virtualizados do Grafana (react-window / scrollbar-view) para capturar todas as linhas
        const seenScroll = new Set();
        const scrollables = Array.from(
          document.querySelectorAll('[role="table"] div, .scrollbar-view, [data-testid*="panel"] div')
        ).filter((el) => {
          if (seenScroll.has(el)) return false;
          const style = window.getComputedStyle(el);
          const canScroll = el.scrollHeight > el.clientHeight + 15 && el.clientHeight >= 60;
          const isScrollStyle = /(auto|scroll)/i.test(style.overflowY || style.overflow || '');
          if (canScroll && (isScrollStyle || el.classList.contains('scrollbar-view') || el.getAttribute('role') === 'rowgroup')) {
            seenScroll.add(el);
            return true;
          }
          return false;
        });

        for (const sc of scrollables.slice(0, 6)) {
          const origTop = sc.scrollTop;
          const step = Math.max(180, Math.floor(sc.clientHeight * 0.65));
          for (let pos = 0; pos <= sc.scrollHeight + step; pos += step) {
            sc.scrollTop = Math.min(pos, sc.scrollHeight);
            sc.dispatchEvent(new Event('scroll', { bubbles: true }));
            await new Promise((r) => setTimeout(r, 220));
            scrapeOnce();
          }
          sc.scrollTop = origTop;
          sc.dispatchEvent(new Event('scroll', { bubbles: true }));
        }

        const rows = Array.from(rowMap.values());

        // 2. Fallback para painéis Stat/Bar com nome de CF + valor
        if (rows.length === 0) {
          const panels = Array.from(document.querySelectorAll('[data-testid*="panel"], .panel-container'));
          for (const p of panels) {
            const txt = (p.innerText || '').trim();
            if (!txt) continue;
            for (const cf of knownCfs) {
              const m = txt.match(new RegExp(`\\b${cf}\\b[\\s:\\-\\n]*(\\d{1,4})`, 'i'));
              if (m) {
                rows.push({ cf, total: parseInt(m[1], 10) });
              }
            }
          }
        }
        return rows;
      },
      args: [KNOWN_CFS],
    });

    const domRows = results?.[0]?.result || [];
    logs.push(`Grafana DOM ${source.kind}: ${domRows.length} linhas extraídas`);
    return domRows;
  } catch (err) {
    logs.push(`Grafana DOM ${source.kind} erro: ${err?.message || 'falha'}`);
    return [];
  } finally {
    if (createdByUs && tab?.id) {
      try { await chrome.tabs.remove(tab.id); } catch { /* ignore */ }
    }
  }
}

async function reportSyncProgress(requestUid, payload, cfg, preferredOrigin) {
  if (!requestUid) return;
  try {
    await portalApiRequest(`/api/grafana/sync-request/${encodeURIComponent(requestUid)}/progress`, payload, cfg, preferredOrigin);
  } catch { /* ignore */ }
}

function filterValidTicketRows(rows) {
  return (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r === 'object' && Object.keys(r).length >= 3);
}

function extractStatTotalFromRows(rows) {
  let maxStat = 0;
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || typeof r !== 'object' || Object.keys(r).length >= 3) continue;
    for (const v of Object.values(r)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 10000) {
        maxStat = Math.max(maxStat, Math.round(v));
      }
    }
  }
  return maxStat;
}

async function readExpectedStatTotalFromTab(tabId) {
  try {
    const res = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        const panels = Array.from(document.querySelectorAll('[data-testid*="panel"], .panel-container'));
        for (const p of panels) {
          const txt = (p.innerText || '').trim();
          if (/TOTAL\s+(RAL|REC)\s+RRE/i.test(txt)) {
            const m = txt.match(/\b(\d{1,4})\b/g);
            if (m && m.length) {
              return parseInt(m[m.length - 1], 10) || 0;
            }
          }
        }
        return 0;
      },
    });
    return res?.[0]?.result || 0;
  } catch {
    return 0;
  }
}

async function collectSourcePreferringOpenTab(source, logs) {
  // 1. Consulta sempre a API ao vivo (/api/ds/query) primeiro para evitar dados em cache de abas antigas
  const apiRes = await fetchGrafanaDashboardViaApi(source, logs);
  const apiTicketRows = filterValidTicketRows(apiRes.rows);
  let expectedTotal = extractStatTotalFromRows(apiRes.rows);

  if (apiRes.ok && apiTicketRows.length > 0 && (!expectedTotal || apiTicketRows.length >= expectedTotal)) {
    logs.push(`${source.kind}: API ao vivo retornou ${apiTicketRows.length}/${expectedTotal || apiTicketRows.length} linhas.`);
    return { ok: true, rows: apiTicketRows, expectedTotal: expectedTotal || apiTicketRows.length };
  }

  // 2. Fallback via DOM (com rolagem completa de virtualização) se API não trouxe todas as linhas do banner
  const existingTabs = await chrome.tabs.query({ url: `${GRAFANA_BASE}/d/${source.uid}*` });
  if (existingTabs && existingTabs.length > 0 && existingTabs[0]?.id) {
    logs.push(`Aba aberta encontrada para ${source.kind} (tab ${existingTabs[0].id}); recarregando dados...`);
    try {
      await chrome.scripting.executeScript({
        target: { tabId: existingTabs[0].id },
        func: () => {
          const btn =
            document.querySelector('[data-testid="data-testid RefreshPicker run button"]') ||
            document.querySelector('[aria-label*="Refresh dashboard"]') ||
            document.querySelector('button[aria-label*="Refresh"]');
          if (btn && typeof btn.click === 'function') btn.click();
        },
      });
      await new Promise((r) => setTimeout(r, 3000));
    } catch { /* ignore */ }
    const tabStat = await readExpectedStatTotalFromTab(existingTabs[0].id);
    if (tabStat > 0) expectedTotal = tabStat;
  }

  const tabRows = filterValidTicketRows(await fetchGrafanaDashboardViaTab(source, logs));
  const bestRows = tabRows.length >= apiTicketRows.length ? tabRows : apiTicketRows;
  logs.push(`${source.kind}: Melhor coleta trouxe ${bestRows.length}/${expectedTotal || bestRows.length} linhas.`);
  return { ok: true, rows: bestRows, expectedTotal };
}

async function runCollection(manual = false, requestUid = null, preferredOrigin = null) {
  if (isCollecting) {
    return { ok: false, error: 'Coleta já está em andamento.' };
  }
  isCollecting = true;
  const logs = [`[${formatNowBr()}] Iniciando coleta Grafana (${GRAFANA_BASE})`];
  const cfg = await getConfig();

  try {
    await resetPipeline();
    await chrome.storage.local.set({
      statusKey: 'collecting',
      statusLabel: 'COLETANDO',
      statusTitle: 'Coletando painéis do Grafana...',
      statusDesc: 'Conectando em 10.10.62.42:3000 via VPN.',
      warningMsg: '',
    });
    await setBadge('...', '#f59e0b', 'Coletando dados do Grafana...');
    await setPipe('conn', 'run', 'Testando VPN / Grafana...');

    // 1. Verifica acesso ao Grafana na VPN / rede interna
    try {
      const ping = await fetchWithTimeout(`${GRAFANA_BASE}/api/health`, { method: 'GET', cache: 'no-store' }, 8000);
      logs.push(`GET /api/health -> ${ping.status}`);
      await setPipe('conn', 'ok', `10.10.62.42:3000 (${formatTimeBr()})`);
    } catch (netErr) {
      const msg = 'Sem acesso ao Grafana (10.10.62.42:3000). Conecte a VPN ou rede da empresa.';
      logs.push(`ERRO VPN: ${netErr?.message || msg}`);
      await setPipe('conn', 'err', 'Sem acesso');
      if (requestUid) {
        await reportSyncProgress(requestUid, { action: 'release' }, cfg, preferredOrigin);
      }
      await chrome.storage.local.set({
        statusKey: 'error',
        statusLabel: 'SEM VPN',
        statusTitle: 'Grafana inacessível',
        statusDesc: msg,
        warningMsg: msg,
        diagnosticLog: logs.join('\n'),
      });
      await setBadge('VPN', '#ef4444', msg);
      return { ok: false, error: msg };
    }

    // 2. Abre / lê as páginas RAL e REC e salva base local
    await setPipe('base', 'run', 'Lendo páginas RAL e REC...');
    if (requestUid) {
      await reportSyncProgress(requestUid, {
        step_code: 'collecting_ral',
        step_message: `Coletando RAL do Grafana às ${formatTimeBr()}...`,
      }, cfg, preferredOrigin);
    }
    const ralRes = await collectSourcePreferringOpenTab(GRAFANA_SOURCES[0], logs);

    if (requestUid) {
      await reportSyncProgress(requestUid, {
        step_code: 'collecting_rec',
        step_message: `Coletando REC do Grafana às ${formatTimeBr()}...`,
      }, cfg, preferredOrigin);
    }
    const recRes = await collectSourcePreferringOpenTab(GRAFANA_SOURCES[1], logs);

    const cfCounts = {};
    extractCfCountsFromRows(ralRes.rows, 'RAL', cfCounts);
    extractCfCountsFromRows(recRes.rows, 'REC', cfCounts);

    if (ralRes.rows.length === 0 && recRes.rows.length === 0 && Object.keys(cfCounts).length === 0) {
      const warn = 'Nenhuma linha ou contagem extraída dos painéis RAL/REC do Grafana.';
      logs.push(`AVISO: ${warn}`);
      await setPipe('base', 'err', '0 linhas extraídas');
      if (requestUid) {
        await reportSyncProgress(requestUid, { action: 'error', error: warn }, cfg, preferredOrigin);
      }
      await chrome.storage.local.set({
        statusKey: 'warning',
        statusLabel: 'SEM DADOS',
        statusTitle: 'Painéis do Grafana vazios ou bloqueados',
        statusDesc: warn,
        warningMsg: warn,
        diagnosticLog: logs.join('\n'),
      });
      await setBadge('0', '#f59e0b', warn);
      return { ok: false, error: warn };
    }

    // Proteção estrita: se não trouxe a quantidade sinalizada no topo do link (RAL/REC), não atualiza o portal
    if (
      (ralRes.expectedTotal > 0 && ralRes.rows.length < ralRes.expectedTotal) ||
      (recRes.expectedTotal > 0 && recRes.rows.length < recRes.expectedTotal)
    ) {
      const incMsg = `Coleta incompleta: RAL ${ralRes.rows.length}/${ralRes.expectedTotal || ralRes.rows.length} · REC ${recRes.rows.length}/${recRes.expectedTotal || recRes.rows.length}. Painel mantido sem atualização.`;
      logs.push(`BLOQUEADO: ${incMsg}`);
      await setPipe('base', 'err', `Incompleto (RAL ${ralRes.rows.length}/${ralRes.expectedTotal || '?'} · REC ${recRes.rows.length}/${recRes.expectedTotal || '?'})`);
      if (requestUid) {
        await reportSyncProgress(requestUid, { action: 'error', error: incMsg }, cfg, preferredOrigin);
      }
      await chrome.storage.local.set({
        statusKey: 'warning',
        statusLabel: 'INCOMPLETO',
        statusTitle: 'Quantidade divergente do banner Grafana',
        statusDesc: incMsg,
        warningMsg: incMsg,
        diagnosticLog: logs.join('\n'),
      });
      await setBadge('!', '#f59e0b', incMsg);
      return { ok: false, error: incMsg };
    }

    const ralLabel = ralRes.expectedTotal ? `${ralRes.rows.length}/${ralRes.expectedTotal}` : `${ralRes.rows.length}`;
    const recLabel = recRes.expectedTotal ? `${recRes.rows.length}/${recRes.expectedTotal}` : `${recRes.rows.length}`;
    await setPipe('base', 'ok', `RAL ${ralLabel} · REC ${recLabel}`);

    // 3. Conecta e envia ao servidor do portal
    await setPipe('send', 'run', 'Conectando com o servidor...');
    if (requestUid) {
      await reportSyncProgress(requestUid, {
        step_code: 'saving',
        step_message: `Espelhando dados no portal às ${formatTimeBr()}...`,
      }, cfg, preferredOrigin);
    }

    let ingestRes = await portalApiRequest('/api/grafana/grafana-ingest', {
      collector_id: cfg.collectorId,
      collector_name: cfg.collectorName || 'Máquina VPN',
      request_uid: requestUid || undefined,
      ral_rows: ralRes.rows,
      rec_rows: recRes.rows,
      expected_ral_total: ralRes.expectedTotal || 0,
      expected_rec_total: recRes.expectedTotal || 0,
      cf_counts: cfCounts,
      manual,
    }, cfg, preferredOrigin, logs);

    // Proteção contra queda brusca: se o portal solicitar 2ª conferência, aguarda 4s e re-coleta ao vivo
    if (ingestRes.status === 202 || ingestRes.data?.needs_second_check) {
      logs.push(`2ª conferência solicitada: ${ingestRes.data?.message || 'queda brusca detectada'}`);
      await setPipe('db', 'run', '2ª conferência (queda brusca)...');
      await new Promise((r) => setTimeout(r, 4000));

      const ralRes2 = await collectSourcePreferringOpenTab(GRAFANA_SOURCES[0], logs);
      const recRes2 = await collectSourcePreferringOpenTab(GRAFANA_SOURCES[1], logs);
      const cfCounts2 = {};
      extractCfCountsFromRows(ralRes2.rows, 'RAL', cfCounts2);
      extractCfCountsFromRows(recRes2.rows, 'REC', cfCounts2);

      ingestRes = await portalApiRequest('/api/grafana/grafana-ingest', {
        collector_id: cfg.collectorId,
        collector_name: cfg.collectorName || 'Máquina VPN',
        request_uid: requestUid || undefined,
        ral_rows: ralRes2.rows,
        rec_rows: recRes2.rows,
        cf_counts: cfCounts2,
        manual,
      }, cfg, preferredOrigin, logs);
    }

    if (!ingestRes.ok) {
      const errMsg = ingestRes.data?.error || `Portal retornou HTTP ${ingestRes.status}`;
      await setPipe('send', 'err', `HTTP ${ingestRes.status}`);
      if (requestUid) {
        await reportSyncProgress(requestUid, { action: 'error', error: errMsg }, cfg, preferredOrigin);
      }
      throw new Error(errMsg);
    }

    await setPipe('send', 'ok', `HTTP ${ingestRes.status} OK`);
    const data = ingestRes.data || {};
    const finalCounts = data.counts || { ral: 0, rec: 0, qual: 0 };
    const total = (finalCounts.ral || 0) + (finalCounts.rec || 0) + (finalCounts.qual || 0);
    const cfsList = data.cfs_collected || Object.keys(cfCounts);
    const nowStr = formatNowBr();

    await setPipe('db', 'ok', `${cfsList.length} CFs · ${data.saved_at || formatTimeBr()}`);
    await chrome.storage.local.set({
      statusKey: 'ok',
      statusLabel: 'SINCRONIZADO',
      statusTitle: 'Espelhado do Grafana (10.10.62.42)',
      statusDesc: `Atualização automática de 5 em 5 min · Última: ${nowStr}`,
      warningMsg: '',
      lastSyncAt: nowStr,
      lastError: '',
      counts: { ...finalCounts, assoc: 0 },
      cfsCollected: cfsList,
      activeNetwork: 'Grafana 10.10.62.42',
      diagnosticLog: logs.join('\n'),
    });

    await setBadge(
      String(total),
      '#10b981',
      `Grafana Espelhado (${nowStr})\nRAL: ${finalCounts.ral || 0} | REC: ${finalCounts.rec || 0} | QUAL: ${finalCounts.qual || 0}`
    );
    return { ok: true, data };
  } catch (err) {
    const friendly = err?.message || 'Erro ao sincronizar com o portal.';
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
    await setBadge('ERR', '#f59e0b', `Erro: ${friendly}`);
    return { ok: false, error: friendly };
  } finally {
    isCollecting = false;
  }
}

async function checkRemoteSyncRequests(preferredOrigin = null) {
  if (isCollecting || isPollingRemote) return;
  const cfg = await getConfig();
  if (!cfg.collectorEnabled) return;
  isPollingRemote = true;
  try {
    const res = await portalApiRequest('/api/grafana/sync-request/poll', {
      collector_id: cfg.collectorId,
      collector_name: cfg.collectorName || 'Máquina Portal',
      has_vpn: true,
    }, cfg, preferredOrigin);

    if (res.ok && res.data?.has_request && res.data?.request?.request_uid) {
      await runCollection(true, res.data.request.request_uid, preferredOrigin);
    }
  } catch {
    // silencioso no poll de background
  } finally {
    isPollingRemote = false;
  }
}

async function syncAlarmState() {
  const { collectorEnabled } = await chrome.storage.local.get(['collectorEnabled']);
  if (collectorEnabled === false) {
    await chrome.alarms.clear(ALARM_NAME);
    await chrome.alarms.clear(POLL_ALARM_NAME);
    await setBadge('OFF', '#64748b', 'Coletor Grafana desligado');
    return false;
  }
  await chrome.alarms.create(ALARM_NAME, { periodInMinutes: 5 });
  await chrome.alarms.create(POLL_ALARM_NAME, { periodInMinutes: 1 });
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
  } else if (alarm.name === POLL_ALARM_NAME) {
    await checkRemoteSyncRequests();
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.action === 'collectNow') {
    runCollection(true, msg.requestUid || null, msg.portalOrigin || null).then(sendResponse);
    return true;
  }
  if (msg?.action === 'pollRemoteSync') {
    checkRemoteSyncRequests(msg.portalOrigin || null).then(() => sendResponse({ ok: true }));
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
              statusTitle: 'Coletor Grafana ativado',
              statusDesc: 'Sincronizando a cada 5 minutos...',
            }
          : {
              statusKey: 'off',
              statusLabel: 'DESLIGADO',
              statusTitle: 'Coletor pausado',
              statusDesc: 'Clique em "Ligar Coletor" para retomar a coleta de 5 em 5 min.',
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
  return false;
});
