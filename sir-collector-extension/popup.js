async function renderState() {
  const data = await chrome.storage.local.get([
    'status',
    'lastSyncAt',
    'lastError',
    'counts',
    'cfsCollected',
    'activeCollectors',
    'portalUrl',
    'syncToken',
  ]);

  document.getElementById('statusBadge').textContent = data.status || 'Aguardando';
  const c = data.counts || {};
  document.getElementById('valRal').textContent = String(c.ral ?? 0);
  document.getElementById('valRec').textContent = String(c.rec ?? 0);
  document.getElementById('valQual').textContent = String(c.qual ?? 0);
  document.getElementById('valAssoc').textContent = String(c.assoc ?? 0);

  const cfs = Array.isArray(data.cfsCollected) && data.cfsCollected.length > 0
    ? data.cfsCollected.join(', ')
    : '--';
  document.getElementById('metaInfo').textContent =
    `Última coleta: ${data.lastSyncAt || '--:--'} · CFs: ${cfs} · Coletores ativos: ${data.activeCollectors || 1}`;
  document.getElementById('errBox').textContent = data.lastError || '';

  const pInput = document.getElementById('portalUrl');
  const tInput = document.getElementById('syncToken');
  if (!pInput.value) pInput.value = data.portalUrl || 'https://gestaoredeexterna.com.br';
  if (!tInput.value) tInput.value = data.syncToken || 'sgo_8f4c19a7e2b64d0391f5c8a2d7e4b609';
}

document.getElementById('btnCollect').addEventListener('click', async () => {
  const btn = document.getElementById('btnCollect');
  btn.disabled = true;
  btn.textContent = 'Coletando...';
  await chrome.storage.local.set({
    portalUrl: document.getElementById('portalUrl').value.trim(),
    syncToken: document.getElementById('syncToken').value.trim(),
  });
  await chrome.runtime.sendMessage({ action: 'collectNow' });
  await renderState();
  btn.disabled = false;
  btn.textContent = 'Coletar e Sincronizar Agora';
});

renderState();
