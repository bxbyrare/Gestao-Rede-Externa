// Ponte entre o portal Gestão Rede Externa (botão "Atualizar Agora" e fluxo remoto VPN) e a extensão Coletor Grafana
(() => {
  if (window.__gestaoSirBridgeLoaded) return;
  window.__gestaoSirBridgeLoaded = true;

  // Informa à página que a extensão v5.0.0 está instalada
  try {
    window.postMessage({ type: 'GESTAO_EXTERNA_PONG', version: '5.0.0' }, window.location.origin);
  } catch { /* ignore */ }

  // Relay same-origin para contornar bloqueios de proxy/CORS em notebooks corporativos
  try {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (!msg || msg.action !== 'relayPortalFetch') return false;
      (async () => {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 15000);
        try {
          const r = await fetch(msg.path, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              'X-SIR-Sync-Token': msg.token || '',
            },
            body: JSON.stringify(msg.payload || {}),
            signal: ctrl.signal,
          });
          const txt = await r.text();
          let data = {};
          try { data = JSON.parse(txt || '{}'); } catch { data = {}; }
          sendResponse({ ok: r.ok, status: r.status, data, basePortal: window.location.origin });
        } catch (err) {
          sendResponse({ ok: false, status: 0, error: err?.message || 'relay_fetch_error' });
        } finally {
          clearTimeout(timer);
        }
      })();
      return true;
    });
  } catch { /* ignore */ }

  // Quando o usuário está logado no portal, aciona poll leve no background para atender pedidos remotos de VPN
  const pollTimer = window.setInterval(() => {
    try {
      chrome.runtime.sendMessage({ action: 'pollRemoteSync', portalOrigin: window.location.origin }, () => {
        void chrome.runtime.lastError;
      });
    } catch { /* ignore */ }
  }, 10000);

  window.addEventListener('beforeunload', () => {
    clearInterval(pollTimer);
  });

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'GESTAO_EXTERNA_PING') {
      window.postMessage(
        { type: 'GESTAO_EXTERNA_PONG', version: '5.0.0' },
        window.location.origin
      );
      return;
    }

    if (msg.type === 'GESTAO_EXTERNA_COLLECT_NOW') {
      const reqId = msg.reqId || null;
      const requestUid = msg.requestUid || null;
      try {
        chrome.runtime.sendMessage(
          { action: 'collectNow', requestUid, portalOrigin: window.location.origin },
          (response) => {
            const lastErr = chrome.runtime.lastError;
            if (lastErr) {
              window.postMessage(
                {
                  type: 'GESTAO_EXTERNA_COLLECT_DONE',
                  reqId,
                  requestUid,
                  ok: false,
                  error: lastErr.message || 'Falha ao comunicar com a extensão.',
                },
                window.location.origin
              );
              return;
            }
            window.postMessage(
              {
                type: 'GESTAO_EXTERNA_COLLECT_DONE',
                reqId,
                requestUid,
                ok: Boolean(response && response.ok),
                error: response?.error || null,
                data: response?.data || null,
              },
              window.location.origin
            );
          }
        );
      } catch (err) {
        window.postMessage(
          {
            type: 'GESTAO_EXTERNA_COLLECT_DONE',
            reqId,
            requestUid,
            ok: false,
            error: err?.message || 'Erro ao acionar o Coletor Grafana.',
          },
          window.location.origin
        );
      }
    }
  });
})();
