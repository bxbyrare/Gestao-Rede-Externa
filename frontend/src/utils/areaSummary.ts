const AREA_ABBREV_RULES: Array<[RegExp, string]> = [
  [/baixada/i, 'BXD'],
  [/lagos/i, 'LGS'],
  [/norte\s*fluminense/i, 'NOF'],
  [/metropolitana/i, 'MTP'],
  [/serrana/i, 'SEF'],
  [/sul\s*fluminense/i, 'SUF'],
  [/centro/i, 'CTR'],
  [/zona\s*norte/i, 'ZNR'],
  [/zona\s*sul/i, 'ZSL'],
  [/zona\s*oeste/i, 'ZOE'],
  [/jacarepagu[áa]/i, 'JPA'],
  [/barra/i, 'BAR'],
  [/ilha/i, 'ILH'],
  [/niter[óo]i/i, 'NIT'],
  [/s[ãa]o\s*gon[çc]alo/i, 'SGO'],
  [/esp[íi]rito\s*santo|vit[óo]ria/i, 'ES'],
];

/** Formata nomes completos de área em siglas curtas (ex.: Baixada -> BXD). */
export function formatAreaSummary(rawArea?: string | null): string {
  if (!rawArea) return '';
  const parts = rawArea
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return '';
  const mapped = parts.map((part) => {
    for (const [re, code] of AREA_ABBREV_RULES) {
      if (re.test(part)) return code;
    }
    return part.length <= 5 ? part.toUpperCase() : part.slice(0, 3).toUpperCase();
  });
  return Array.from(new Set(mapped)).join('/');
}
