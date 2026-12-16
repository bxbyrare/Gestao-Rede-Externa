const SIR_BASE = 'http://10.13.54.150:20020';
const SIR_TASKS_URL = `${SIR_BASE}/generico/NOVAlistaDeTarefasItensRecebidos.cfm`;
const DEFAULT_PORTAL_URL = 'https://gestaoredeexterna.com.br';
const DEFAULT_TOKEN = 'sgo_8f4c19a7e2b64d0391f5c8a2d7e4b609';
const ALARM_NAME = 'sir_auto_collect';

async function getConfig() {
  const data = await chrome.storage.local.get(['portalUrl', 'syncToken', 'collectorId']);
  let collectorId = data.collectorId;
  if (!collectorId) {
    collectorId = 'ext_' + Math.random().toString(36).slice(2, 10) + '_' + Date.now().toString(36);
    await chrome.storage.local.set({ collectorId });
  }
  return {
    portalUrl: (data.portalUrl || DEFAULT_PORTAL_URL).replace(/\/+$/, ''),
    syncToken: data.syncToken || DEFAULT_TOKEN,
    collectorId,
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

function countTasksFromHtml(html) {
  // Contagem rápida por tipo na tabela HTML do SIR
  const rowMatches = html.match(/<tr[\s\S]*?<\/tr>/gi) || [];
  let ral = 0;
  let rec = 0;
  let qual = 0;
  let assoc = 0;
  for (const tr of rowMatches) {
    const txt = tr.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').toUpperCase();
    if (!/\b\d{5,8}\/\d{4}\b/.test(txt) && !/\b(RAL|REC)\b/.test(txt)) continue;
    const isQual = txt.includes('QUALIDADE') || txt.includes('QUAL.');
    const isRec = txt.includes(' REC ') || txt.includes('REC/') || /\bREC\b/.test(txt);
    const isRal = txt.includes(' RAL ') || txt.includes('RAL/') || /\bRAL\b/.test(txt);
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

async function fetchSirAllCfsHtml() {
  // 1) Busca a página inicial de tarefas
  const res = await fetch(SIR_TASKS_URL, { credentials: 'include', cache: 'no-store' });
  const html = await res.text();
  if (!res.ok || isLoginPage(html)) {
    return { loginRequired: true, html: '' };
  }

  // 2) Se houver frameFiltro com filtro pré-marcado na sessão do navegador,
  // envia POST com filtros de CF/regional/tipo limpos para puxar TODAS as CFs e QUALIDADE
  try {
    const filtroUrl = `${SIR_BASE}/generico/frameFiltro.cfm`;
    const fRes = await fetch(filtroUrl, { credentials: 'include', cache: 'no-store' });
    if (fRes.ok) {
      const fHtml = await fRes.text();
      if (!isLoginPage(fHtml)) {
        const formActionMatch = fHtml.match(/<form[^>]+action=["']([^"']+)["']/i);
        const targetAction = formActionMatch
          ? new URL(formActionMatch[1], filtroUrl).toString()
          : SIR_TASKS_URL;
        const params = new URLSearchParams();
        // Extrai inputs hidden/selects e limpa filtros de CF, regional e tipo (sem excluir QUALIDADE)
        const inputRe = /<input[^>]+name=["']([^"']+)["'][^>]*>/gi;
        let m;
        while ((m = inputRe.exec(fHtml)) !== null) {
          const tag = m[0];
          const name = m[1];
          const valM = tag.match(/value=["']([^"']*)["']/i);
          const lowName = name.toLowerCase();
          if (lowName.includes('cf') || lowName.includes('regional') || lowName.includes('tipo') || lowName.includes('area')) {
            params.set(name, '');
          } else if (valM) {
            params.set(name, valM[1]);
          }
        }
        const postRes = await fetch(targetAction, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: params.toString(),
        });
        if (postRes.ok) {
          const postHtml = await postRes.text();
          if (!isLoginPage(postHtml) && postHtml.length > 500) {
            return { loginRequired: false, html: postHtml };
          }
        }
      }
    }
  } catch {
    // Fallback para a resposta direta de NOVAlistaDeTarefasItensRecebidos.cfm
  }

  return { loginRequired: false, html };
}

async function runCollection(manual = false) {
  const cfg = await getConfig();
  await chrome.storage.local.set({ status: 'Coletando SIR...', lastError: '' });

  try {
    const sirRes = await fetchSirAllCfsHtml();
    if (sirRes.loginRequired) {
      await chrome.storage.local.set({
        status: 'Sessão SIR expirada — faça login no SIR',
        lastError: 'Faça login em http://10.13.54.150:20020/index.cfm',
      });
      await chrome.action.setBadgeText({ text: 'OFF' });
      await chrome.action.setBadgeBackgroundColor({ color: '#ef4444' });
      await chrome.action.setTitle({ title: 'SIR Coletor: Sessão expirada (faça login no SIR)' });
      return { ok: false, error: 'Sessão SIR expirada' };
    }

    const counts = countTasksFromHtml(sirRes.html);
    const ingestUrl = `${cfg.portalUrl}/api/grafana/sir-ingest`;
    const resp = await fetch(ingestUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SIR-Sync-Token': cfg.syncToken,
      },
      body: JSON.stringify({
        collector_id: cfg.collectorId,
        html: sirRes.html,
        counts,
        manual,
      }),
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data?.error || `HTTP ${resp.status}`);
    }

    const finalCounts = data.counts || counts;
    const total = (finalCounts.ral || 0) + (finalCounts.rec || 0) + (finalCounts.qual || 0);
    const nowStr = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

    await chrome.storage.local.set({
      status: 'Ativo e sincronizado',
      lastSyncAt: nowStr,
      lastError: '',
      counts: finalCounts,
      cfsCollected: data.cfs_collected || [],
      activeCollectors: data.active_collectors || 1,
    });

    await chrome.action.setBadgeText({ text: String(total) });
    await chrome.action.setBadgeBackgroundColor({ color: '#10b981' });
    await chrome.action.setTitle({
      title: `SIR Coletor (${nowStr})\nRAL: ${finalCounts.ral || 0} | REC: ${finalCounts.rec || 0} | QUAL: ${finalCounts.qual || 0} | ASSOC: ${finalCounts.assoc || 0}`,
    });

    return { ok: true, data };
  } catch (err) {
    const msg = err?.message || 'Erro ao conectar';
    await chrome.storage.local.set({
      status: 'Erro na coleta',
      lastError: msg,
    });
    await chrome.action.setBadgeText({ text: 'ERR' });
    await chrome.action.setBadgeBackgroundColor({ color: '#f59e0b' });
    return { ok: false, error: msg };
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.alarms.create(ALARM_NAME, { periodInMinutes: 2 });
  await runCollection(false);
});

chrome.runtime.onStartup.addListener(async () => {
  await chrome.alarms.create(ALARM_NAME, { periodInMinutes: 2 });
  await runCollection(false);
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === ALARM_NAME) {
    await runCollection(false);
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.action === 'collectNow') {
    runCollection(true).then(sendResponse);
    return true;
  }
  return false;
});
