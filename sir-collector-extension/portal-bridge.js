// Ponte entre o portal Gestão Rede Externa (botão "Atualizar Agora") e a extensão Coletor SIR
(() => {
  if (window.__gestaoSirBridgeLoaded) return;
  window.__gestaoSirBridgeLoaded = true;

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'GESTAO_EXTERNA_PING') {
      window.postMessage(
        { type: 'GESTAO_EXTERNA_PONG', version: '3.2.0' },
        window.location.origin
      );
      return;
    }

    if (msg.type === 'GESTAO_EXTERNA_COLLECT_NOW') {
      const reqId = msg.reqId || null;
      try {
        chrome.runtime.sendMessage({ action: 'collectNow' }, (response) => {
          const lastErr = chrome.runtime.lastError;
          if (lastErr) {
            window.postMessage(
              {
                type: 'GESTAO_EXTERNA_COLLECT_DONE',
                reqId,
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
              ok: Boolean(response && response.ok),
              error: response?.error || null,
              data: response?.data || null,
            },
            window.location.origin
          );
        });
      } catch (err) {
        window.postMessage(
          {
            type: 'GESTAO_EXTERNA_COLLECT_DONE',
            reqId,
            ok: false,
            error: err?.message || 'Erro ao acionar o Coletor SIR.',
          },
          window.location.origin
        );
      }
    }
  });
})();
