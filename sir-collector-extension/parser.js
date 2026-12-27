// Motor de parsing HTML do SIR (baseado no Coletor-SIR-Extensao)
export const REDES = [
  { id: 'rede1', label: 'REDE 1', base: 'http://10.13.54.150:20020', entry: '/index.cfm?nofoc=yes' },
  { id: 'rede2', label: 'REDE 2', base: 'http://10.53.224.155', entry: '/index.cfm?finalizada=sim' },
  { id: 'rede2_nofoc', label: 'REDE 2 (nofoc)', base: 'http://10.53.224.155', entry: '/index.cfm?nofoc=yes' },
  { id: 'reserva', label: 'Reserva', base: 'http://172.30.130.133', entry: '/index.cfm?nofoc=yes' },
];

export const REC_PATH = '/generico/NOVAlistaDeTarefasItensRecebidos.cfm';
export const RAL_PATH = '/navegacao/NOVAframesetNivel2ListaDeTarefas.cfm';
export const F_FILTRO = 'frameFiltro';
export const F_LISTA = [
  'framesetNivel2ListaDeTarefas',
  'frameNivel3ItensRecebidos',
  'frameNivel2ItensRecebidosPrincipal',
];

export const HEAD_RAL = [
  'Designação', 'Tipo Ral', 'Anorm.', 'Num.Recup.', 'Abertura', 'Duração',
  'Item', 'CF Exec.', 'Ass.', 'Técn.', 'Resp.', 'Anatel', 'Prejuízo',
];

export const HEAD_REC = [
  'ID', 'Prioridade', 'Num.Recup.', 'Cliente', 'Designação',
  'Abertura', 'CF Exec.', 'Resp.', 'Técnico',
];

const CFS_PAINEL = [
  'RT/VTA /MTN/FFA/FO', 'RT/VTA /MTS/FFA/FO', 'RT/VTA /NOR/FFA/FO', 'RT/VTA /SUL/FFA/FO',
  'RC/VTA /MTP/NET/FO', 'RC/VTA /SUL/NET/FO', 'RC/VTA /NOR/NET/FO', 'RC/VTA /JM/NET/FO',
  'RT/RJO /SUF/NET/FO', 'RC/RJO /SUF/NET/FO', 'RT/RJO /SEF/NET/FO', 'RC/RJO /SEF/NET/FO',
  'RT/RJO /NOF/NET/FO', 'RC/RJO /NOF/NET/FO', 'RT/RJO /LGS/NET/FO', 'RC/RJO /LGS/NET/FO',
  'RT/RJO /BX1/NET/FO', 'RC/RJO /BX1/NET/FO', 'RT/RJO /MTP/NET/FO', 'RC/RJO /MTP/NET/FO',
  'RT/RJO /NO1/NET/FO', 'RC/RJO /NO1/NET/FO', 'RT/RJO /NO2/NET/FO', 'RC/RJO /NO2/NET/FO',
  'RT/RJO /NO3/PCS/FO', 'RC/RJO /NO3/NET/FO', 'RT/RJO /OE1/NET/FO', 'RC/RJO /OE1/NET/FO',
  'RT/RJO /SU2/NET/FO', 'RC/RJO /SU2/NET/FO', 'RT/RJO /CZS/NET/FO', 'RC/RJO /CZS/NET/FO',
];

const CF_SET = new Set(
  CFS_PAINEL.map((c) => c.replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ').trim().toUpperCase())
);

const RX_REC = /^(?:(REC|RAL)\s*-?\s*)?(\d{4,8})\s*\/\s*(20\d\d)$/i;

const HTML_ENTITIES = {
  nbsp: '\u00A0', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'",
  aacute: 'á', agrave: 'à', acirc: 'â', atilde: 'ã', auml: 'ä',
  eacute: 'é', egrave: 'è', ecirc: 'ê', euml: 'ë',
  iacute: 'í', igrave: 'ì', icirc: 'î', iuml: 'ï',
  oacute: 'ó', ograve: 'ò', ocirc: 'ô', otilde: 'õ', ouml: 'ö',
  uacute: 'ú', ugrave: 'ù', ucirc: 'û', uuml: 'ü',
  ccedil: 'ç', ntilde: 'ñ', ordm: 'º', ordf: 'ª', deg: '°',
  Aacute: 'Á', Agrave: 'À', Acirc: 'Â', Atilde: 'Ã', Auml: 'Ä',
  Eacute: 'É', Egrave: 'È', Ecirc: 'Ê', Euml: 'Ë',
  Iacute: 'Í', Igrave: 'Ì', Icirc: 'Î', Iuml: 'Ï',
  Oacute: 'Ó', Ograve: 'Ò', Ocirc: 'Ô', Otilde: 'Õ', Ouml: 'Ö',
  Uacute: 'Ú', Ugrave: 'Ù', Ucirc: 'Û', Uuml: 'Ü',
  Ccedil: 'Ç', Ntilde: 'Ñ', ndash: '–', mdash: '—', laquo: '«', raquo: '»',
};

export function decodeHtmlEntities(str) {
  return String(str || '').replace(/&(#x[0-9a-f]+|#[0-9]+|[a-zA-Z][a-zA-Z0-9]+);/g, (m, code) => {
    if (code[0] === '#') {
      const cp = (code[1] === 'x' || code[1] === 'X')
        ? parseInt(code.slice(2), 16)
        : parseInt(code.slice(1), 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 1114111 ? String.fromCodePoint(cp) : m;
    }
    return Object.prototype.hasOwnProperty.call(HTML_ENTITIES, code) ? HTML_ENTITIES[code] : m;
  });
}

export function decodificarBytes(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  try {
    const utf8 = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (!utf8.includes('\uFFFD')) return utf8;
  } catch {
    // cai para Windows-1252 / ISO-8859-1
  }
  return new TextDecoder('windows-1252').decode(bytes);
}

export function juntarUrl(baseUrl, rel) {
  return rel ? new URL(decodeHtmlEntities(rel), baseUrl).toString() : baseUrl;
}

export function atributos(attrStr) {
  const out = {};
  const s = String(attrStr || '');
  const re = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  let m;
  while ((m = re.exec(s)) !== null) {
    const val = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : m[4]);
    out[m[1].toLowerCase()] = decodeHtmlEntities(val);
  }
  const flagRe = /(?:^|\s)(checked|selected)(?=[\s/>]|$)/gi;
  while ((m = flagRe.exec(s)) !== null) {
    out[m[1].toLowerCase()] = '1';
  }
  return out;
}

export function quadros(html) {
  const list = [];
  const re = /<i?frame\b([^>]*)>/gi;
  let m;
  while ((m = re.exec(String(html || ''))) !== null) {
    const a = atributos(m[1]);
    if (a.src) {
      list.push({ nome: String(a.name || a.id || ''), src: a.src });
    }
  }
  return list;
}

export function formularios(html) {
  const list = [];
  const re = /<form\b([^>]*)>([\s\S]*?)(?:<\/form>|$)/gi;
  let m;
  while ((m = re.exec(String(html || ''))) !== null) {
    const fa = atributos(m[1]);
    const body = m[2];
    const campos = {};
    const botoes = {};
    const selects = {};

    const inRe = /<input\b([^>]*)>/gi;
    let im;
    while ((im = inRe.exec(body)) !== null) {
      const ia = atributos(im[1]);
      const name = ia.name;
      if (!name) continue;
      const type = String(ia.type || '').toLowerCase();
      if (type === 'submit' || type === 'button' || type === 'image' || type === 'reset') {
        botoes[name] = String(ia.value || '');
        continue;
      }
      if (type === 'file') continue;
      if ((type === 'checkbox' || type === 'radio') && !ia.checked) continue;
      campos[name] = String(ia.value || '');
    }

    const btnRe = /<button\b([^>]*)>/gi;
    while ((im = btnRe.exec(body)) !== null) {
      const ba = atributos(im[1]);
      if (ba.name) botoes[ba.name] = String(ba.value || '');
    }

    const selRe = /<select\b([^>]*)>([\s\S]*?)<\/select>/gi;
    while ((im = selRe.exec(body)) !== null) {
      const name = atributos(im[1]).name;
      if (!name) continue;
      const opts = [];
      let chosen = null;
      let hasSelected = false;
      const optRe = /<option\b([^>]*)>([^<]*)/gi;
      let om;
      while ((om = optRe.exec(im[2])) !== null) {
        const oa = atributos(om[1]);
        const val = Object.prototype.hasOwnProperty.call(oa, 'value')
          ? oa.value
          : decodeHtmlEntities(om[2]).trim();
        opts.push(val);
        if (chosen === null) chosen = val;
        if (oa.selected && !hasSelected) {
          chosen = val;
          hasSelected = true;
        }
      }
      selects[name] = opts;
      campos[name] = String(chosen === null ? '' : chosen);
    }

    const taRe = /<textarea\b([^>]*)>([\s\S]*?)<\/textarea>/gi;
    while ((im = taRe.exec(body)) !== null) {
      const ta = atributos(im[1]);
      if (ta.name) campos[ta.name] = decodeHtmlEntities(im[2]);
    }

    list.push({
      action: String(fa.action || ''),
      method: String(fa.method || '').toLowerCase() === 'post' ? 'POST' : 'GET',
      campos,
      botoes,
      selects,
    });
  }
  return list;
}

export function ehLogin(html) {
  const s = String(html || '');
  return /<input\b[^>]*type\s*=\s*["']?password/i.test(s) || /loginexecutar\.cfm/i.test(s);
}

export function textoCelula(cellHtml) {
  let s = String(cellHtml || '');
  s = s.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ');
  s = s.replace(/<[^>]*>/g, ' ');
  s = decodeHtmlEntities(s).replace(/\u00A0/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

export function linhasTabela(html) {
  const rows = [];
  const rawRows = [];
  const chunks = String(html || '').split(/<tr\b[^>]*>/i);
  for (let i = 1; i < chunks.length; i++) {
    const rowPart = chunks[i].split(/<\/tr\s*>/i)[0];
    const cellsPart = rowPart.split(/<t[dh]\b[^>]*>/i);
    if (cellsPart.length < 2) continue;
    const textCells = [];
    const htmlCells = [];
    for (let j = 1; j < cellsPart.length; j++) {
      const cellHtml = cellsPart[j].split(/<\/t[dh]\s*>/i)[0];
      htmlCells.push(cellHtml);
      textCells.push(textoCelula(cellHtml));
    }
    if (textCells.some(Boolean)) {
      rows.push(textCells);
      rawRows.push(htmlCells);
    }
  }

  // Encontra a cardinalidade dominante de colunas (tabela principal do SIR)
  const colCounts = new Map();
  for (const r of rows) {
    colCounts.set(r.length, (colCounts.get(r.length) || 0) + 1);
  }
  let bestCols = 0;
  let bestFreq = 0;
  for (const [cols, freq] of colCounts.entries()) {
    if (freq > bestFreq) {
      bestFreq = freq;
      bestCols = cols;
    }
  }

  const linhas = [];
  const brutas = [];
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].length === bestCols) {
      linhas.push(rows[i]);
      brutas.push(rawRows[i]);
    }
  }
  return { cols: bestCols, linhas, brutas, url: '' };
}

export function linkDaCelula(cellHtml) {
  const s = String(cellHtml || '');
  const hrefRe = /\bhref\s*=\s*(?:"([^"]+)"|'([^']+)')/gi;
  let m;
  while ((m = hrefRe.exec(s)) !== null) {
    const href = decodeHtmlEntities(m[1] !== undefined ? m[1] : m[2]).trim();
    if (href && !/^(javascript:|#)/i.test(href)) return href;
  }
  const cfmMatch = /["']([^"']*?\.cfm[^"']*)["']/i.exec(s);
  return cfmMatch ? decodeHtmlEntities(cfmMatch[1]).trim() : null;
}

export function limpo(str) {
  return String(str || '').replace(/[|^;\r\n"]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function ehCfAlvo(cf) {
  const norm = String(cf || '').replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ').trim().toUpperCase();
  return CF_SET.has(norm) || /^DP\//.test(norm);
}

export function extrairRecsDaPagina(html, numRal, found = {}) {
  let hdr = null;
  const ralAsRec = String(numRal || '').replace(/^RAL/i, 'REC');
  const trs = String(html || '').split(/<tr\b[^>]*>/i);

  for (let i = 1; i < trs.length; i++) {
    const tds = trs[i].split(/<\/tr\s*>/i)[0].split(/<t[dh]\b[^>]*>/i);
    if (tds.length < 2) continue;
    const cells = [];
    for (let j = 1; j < tds.length; j++) {
      cells.push(textoCelula(tds[j].split(/<\/t[dh]\s*>/i)[0]));
    }
    const idx = cells.findIndex((c) => RX_REC.test(c));
    if (idx < 0) {
      if (/cliente|designa|abertura/i.test(cells.join(' '))) hdr = cells;
      continue;
    }
    const m = RX_REC.exec(cells[idx]);
    const recId = `${m[1] ? m[1].toUpperCase() : 'REC'}-${m[2]}/${m[3]}`;
    if (recId === ralAsRec || recId === numRal || Object.prototype.hasOwnProperty.call(found, recId)) continue;

    const item = { rec: recId, cliente: '', desig: '', abertura: '', tipo: '', cf: '' };
    if (hdr && hdr.length === cells.length) {
      for (let j = 0; j < hdr.length; j++) {
        const h = hdr[j].toUpperCase();
        if (h.includes('CLIENTE')) item.cliente = cells[j];
        else if (h.includes('DESIGNA')) item.desig = cells[j];
        else if (h.includes('ABERTURA')) item.abertura = cells[j];
        else if (/^CF/.test(h) && !item.cf) item.cf = cells[j];
        else if (/TIPO|SERVI|PRODUTO|ANORM/.test(h) && !item.tipo) item.tipo = cells[j];
      }
    } else {
      for (const c of cells) {
        if (!item.abertura && /^\d\d\/\d\d\/\d{4}/.test(c)) item.abertura = c;
      }
    }
    found[recId] = item;
  }

  if (Object.keys(found).length === 0) {
    const plain = textoCelula(html);
    const rxAll = /\b(REC|RAL)\s*-?\s*(\d{4,8})\s*\/\s*(20\d\d)/gi;
    let m;
    while ((m = rxAll.exec(plain)) !== null) {
      const recId = `${m[1].toUpperCase()}-${m[2]}/${m[3]}`;
      if (recId !== numRal && recId !== ralAsRec && !Object.prototype.hasOwnProperty.call(found, recId)) {
        found[recId] = { rec: recId, cliente: '', desig: '', abertura: '', tipo: '', cf: '' };
      }
    }
  }

  return { achadas: found, quadros: quadros(html) };
}

export function formatarAssociadas(found) {
  return Object.values(found || {})
    .map((e) => [e.rec, e.cliente, e.desig, e.abertura, e.tipo, e.cf].map(limpo).join(' ^ '))
    .join(' | ');
}

export function filtrarLinhasDados(tabela, expectedHead) {
  if (tabela.cols !== expectedHead.length) {
    throw new Error(`formato: esperava ${expectedHead.length} colunas, veio ${tabela.cols}`);
  }
  return tabela.linhas.filter((l) => !(l[0] === expectedHead[0] && l[1] === expectedHead[1]));
}

export function contarRalQual(linhasRal) {
  let ral = 0;
  let qual = 0;
  for (const l of linhasRal) {
    const tipo = String(l[1] || '').toUpperCase();
    const num = String(l[3] || '').toUpperCase();
    if (!num) continue;
    if (tipo.includes('QUALIDADE') || tipo.includes('QUAL.')) qual++;
    else ral++;
  }
  return { ral, qual };
}

export function ordenarRedes(pref, customRede2Url = '') {
  const list = [];
  if (pref === '2' || pref === 'rede2') {
    if (customRede2Url) {
      list.push({ id: 'rede2_custom', label: 'REDE 2', base: customRede2Url, entry: '/index.cfm?nofoc=yes' });
    }
    list.push(REDES[1], REDES[2], REDES[0], REDES[3]);
  } else if (pref === '1' || pref === 'rede1') {
    list.push(REDES[0], REDES[1], REDES[2], REDES[3]);
  } else {
    list.push(...REDES);
    if (customRede2Url && !REDES.some((n) => n.base === customRede2Url)) {
      list.push({ id: 'rede2_custom', label: 'REDE 2', base: customRede2Url, entry: '/index.cfm?nofoc=yes' });
    }
  }
  return list;
}
