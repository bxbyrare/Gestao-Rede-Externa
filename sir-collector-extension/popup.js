const DEFAULT_PORTAL_URL = 'https://gestaoredeexterna.shardweb.app';
const DEFAULT_TOKEN = 'sgo_8f4c19a7e2b64d0391f5c8a2d7e4b609';

let currentAuthMode = 'login';
let hasSavedPassword = false;
let collectorEnabled = true;

function applyAuthMode(mode) {
  currentAuthMode = mode === 'session' ? 'session' : 'login';
  document.getElementById('tabLogin').classList.toggle('active', currentAuthMode === 'login');
  document.getElementById('tabSession').classList.toggle('active', currentAuthMode === 'session');
  document.getElementById('loginFields').style.display = currentAuthMode === 'login' ? 'block' : 'none';
  document.getElementById('sessionNote').classList.toggle('visible', currentAuthMode === 'session');
}

function updateNetworkVisibility() {
  const net = document.getElementById('sirNetwork').value;
  document.getElementById('rede2Wrap').style.display = net === 'rede2' ? 'block' : 'none';
}

async function saveFormSettings() {
  const existing = await chrome.storage.local.get(['sirPass']);
  const typedPass = document.getElementById('sirPass').value;
  const remember = document.getElementById('rememberLogin').checked;
  const userVal = document.getElementById('sirUser').value.trim();

  const payload = {
    authMode: currentAuthMode,
    sirUser: remember ? userVal : '',
    rememberLogin: remember,
    collectorName: document.getElementById('collectorName').value.trim(),
    sirNetwork: document.getElementById('sirNetwork').value,
    rede2Url: document.getElementById('rede2Url').value.trim(),
    portalUrl: document.getElementById('portalUrl').value.trim() || DEFAULT_PORTAL_URL,
    syncToken: document.getElementById('syncToken').value.trim() || DEFAULT_TOKEN,
  };

  if (!remember) {
    payload.sirPass = '';
  } else if (typedPass.length > 0) {
    payload.sirPass = typedPass;
  } else if (existing.sirPass) {
    payload.sirPass = existing.sirPass;
  }

  await chrome.storage.local.set(payload);
  return { sirUser: userVal, sirPass: typedPass, remember };
}

async function renderState(populateInputs = false) {
  const data = await chrome.storage.local.get([
    'statusKey',
    'statusLabel',
    'statusTitle',
    'statusDesc',
    'warningMsg',
    'lastSyncAt',
    'counts',
    'cfsCollected',
    'activeCollectors',
    'activeNetwork',
    'portalUrl',
    'syncToken',
    'collectorName',
    'authMode',
    'sirUser',
    'sirPass',
    'rememberLogin',
    'sirNetwork',
    'rede2Url',
    'collectorEnabled',
    'diagnosticLog',
    'pipelineSteps',
  ]);

  const statusKey = data.statusKey || 'idle';
  const badge = document.getElementById('statusBadge');
  badge.textContent = data.statusLabel || 'AGUARDANDO';
  badge.className = `badge badge-${statusKey}`;

  const banner = document.getElementById('statusBanner');
  banner.className = `status-banner st-${statusKey}`;
  document.getElementById('statusTitle').textContent = data.statusTitle || 'Pronto para coletar';
  document.getElementById('statusDesc').textContent = data.statusDesc || 'Clique em "Atualizar agora" para sincronizar com o portal.';

  const warnBox = document.getElementById('warnBox');
  if (data.warningMsg) {
    warnBox.textContent = data.warningMsg;
    warnBox.classList.add('visible');
  } else {
    warnBox.textContent = '';
    warnBox.classList.remove('visible');
  }

  const c = data.counts || {};
  document.getElementById('valRal').textContent = String(c.ral ?? 0);
  document.getElementById('valRec').textContent = String(c.rec ?? 0);
  document.getElementById('valQual').textContent = String(c.qual ?? 0);
  document.getElementById('valAssoc').textContent = String(c.assoc ?? 0);

  const cfs = Array.isArray(data.cfsCollected) && data.cfsCollected.length > 0
    ? data.cfsCollected.join(', ')
    : '--';
  const netLabel = data.activeNetwork || 'REDE 1';
  document.getElementById('metaInfo').textContent =
    `Último envio: ${data.lastSyncAt || '--:--'} · ${netLabel} · CFs: ${cfs} · Ativos: ${data.activeCollectors || 1}`;

  collectorEnabled = data.collectorEnabled !== false;
  document.getElementById('btnToggleCollector').textContent = collectorEnabled ? 'Desligar Coletor' : 'Ligar Coletor';

  hasSavedPassword = Boolean(data.sirPass);
  document.getElementById('savedHint').classList.toggle('visible', hasSavedPassword);
  document.getElementById('diagPre').textContent = data.diagnosticLog || 'Nenhuma coleta registrada ainda.';

  const pipeEl = document.getElementById('pipelineBox');
  if (pipeEl) {
    const defaultSteps = [
      { key: 'conn', label: '1. Conexão SIR', state: 'wait', detail: 'Aguardando' },
      { key: 'auth', label: '2. Login / Sessão', state: 'wait', detail: 'Aguardando' },
      { key: 'extract', label: '3. Retirada da Base', state: 'wait', detail: 'Aguardando' },
      { key: 'send', label: '4. Envio ao Portal', state: 'wait', detail: 'Aguardando' },
      { key: 'db', label: '5. Chegada no Banco', state: 'wait', detail: 'Aguardando' },
    ];
    const steps = Array.isArray(data.pipelineSteps) && data.pipelineSteps.length ? data.pipelineSteps : defaultSteps;
    pipeEl.textContent = '';
    steps.forEach((st) => {
      const row = document.createElement('div');
      row.className = 'pipe-row';

      const left = document.createElement('div');
      left.className = 'pipe-left';
      const pill = document.createElement('span');
      const stateCls = st.state === 'ok' ? 'pipe-ok' : st.state === 'err' ? 'pipe-err' : st.state === 'run' ? 'pipe-run' : 'pipe-wait';
      pill.className = `pipe-pill ${stateCls}`;
      pill.textContent = st.state === 'ok' ? 'OK' : st.state === 'err' ? 'ERRO' : st.state === 'run' ? '...' : '--';
      const lbl = document.createElement('span');
      lbl.textContent = st.label || '';
      left.append(pill, lbl);

      const det = document.createElement('span');
      det.className = 'pipe-detail';
      det.textContent = st.detail || '';
      det.title = st.detail || '';

      row.append(left, det);
      pipeEl.appendChild(row);
    });
  }

  if (populateInputs) {
    applyAuthMode(data.authMode || 'login');
    document.getElementById('sirUser').value = data.sirUser || '';
    document.getElementById('sirPass').value = '';
    document.getElementById('rememberLogin').checked = data.rememberLogin !== false;
    document.getElementById('collectorName').value = data.collectorName || '';
    document.getElementById('sirNetwork').value = data.sirNetwork || 'auto';
    document.getElementById('rede2Url').value = data.rede2Url || '';
    document.getElementById('portalUrl').value = data.portalUrl || DEFAULT_PORTAL_URL;
    document.getElementById('syncToken').value = data.syncToken || DEFAULT_TOKEN;
    updateNetworkVisibility();
  }
}

document.getElementById('tabLogin').addEventListener('click', async () => {
  applyAuthMode('login');
  await saveFormSettings();
});

document.getElementById('tabSession').addEventListener('click', async () => {
  applyAuthMode('session');
  await saveFormSettings();
});

document.getElementById('sirNetwork').addEventListener('change', async () => {
  updateNetworkVisibility();
  await saveFormSettings();
});

document.getElementById('btnTogglePass').addEventListener('click', () => {
  const input = document.getElementById('sirPass');
  input.type = input.type === 'password' ? 'text' : 'password';
});

document.getElementById('btnCollect').addEventListener('click', async () => {
  const btn = document.getElementById('btnCollect');
  btn.disabled = true;
  btn.textContent = 'Atualizando...';
  const creds = await saveFormSettings();
  const r2 = document.getElementById('rede2Url').value.trim();
  if (document.getElementById('sirNetwork').value === 'rede2' && r2) {
    try {
      const origin = new URL(r2).origin + '/*';
      await chrome.permissions.request({ origins: [origin] });
    } catch { /* ignora URL inválida */ }
  }
  await chrome.runtime.sendMessage({
    action: 'collectNow',
    forceRestart: true,
    transientCreds: creds.remember ? null : { sirUser: creds.sirUser, sirPass: creds.sirPass },
  });
  document.getElementById('sirPass').value = '';
  await renderState(false);
  btn.disabled = false;
  btn.textContent = 'Atualizar agora';
});

document.getElementById('btnToggleCollector').addEventListener('click', async () => {
  const next = !collectorEnabled;
  const creds = await saveFormSettings();
  await chrome.runtime.sendMessage({
    action: 'toggleCollector',
    enabled: next,
    transientCreds: creds.remember ? null : { sirUser: creds.sirUser, sirPass: creds.sirPass },
  });
  await renderState(false);
});

document.getElementById('btnForget').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ action: 'forgetLogin' });
  document.getElementById('sirUser').value = '';
  document.getElementById('sirPass').value = '';
  document.getElementById('collectorName').value = '';
  document.getElementById('rememberLogin').checked = false;
  hasSavedPassword = false;
  await renderState(false);
});

document.getElementById('btnDiagToggle').addEventListener('click', () => {
  document.getElementById('diagBox').classList.toggle('visible');
});

document.getElementById('btnCopyDiag').addEventListener('click', async () => {
  const text = document.getElementById('diagPre').textContent;
  await navigator.clipboard.writeText(text);
  const btn = document.getElementById('btnCopyDiag');
  btn.textContent = 'Copiado!';
  setTimeout(() => { btn.textContent = 'Copiar'; }, 1500);
});

chrome.storage.onChanged.addListener(() => {
  renderState(false);
});

renderState(true);
