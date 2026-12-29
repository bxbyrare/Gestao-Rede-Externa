import { useEffect, useState } from 'react';
import { Play, Square } from 'lucide-react';

export const GRAFANA_SGO_SLIDE_KEY = 'grafana_sgo_slide_active';
export const GRAFANA_SGO_SLIDE_SEC_KEY = 'grafana_sgo_slide_seconds';
export const GRAFANA_SGO_SLIDE_EVENT = 'grafana-sgo-slide-change';

function readSlideState(): { active: boolean; seconds: number } {
  try {
    const active = sessionStorage.getItem(GRAFANA_SGO_SLIDE_KEY) === '1';
    const rawSec = parseInt(sessionStorage.getItem(GRAFANA_SGO_SLIDE_SEC_KEY) || '60', 10);
    const seconds = Number.isFinite(rawSec) && rawSec > 0 ? rawSec : 60;
    return { active, seconds };
  } catch {
    return { active: false, seconds: 60 };
  }
}

export function setGrafanaSgoSlideActive(active: boolean) {
  try {
    if (active) {
      sessionStorage.setItem(GRAFANA_SGO_SLIDE_KEY, '1');
      sessionStorage.setItem(GRAFANA_SGO_SLIDE_SEC_KEY, '60');
    } else {
      sessionStorage.removeItem(GRAFANA_SGO_SLIDE_KEY);
      sessionStorage.removeItem(GRAFANA_SGO_SLIDE_SEC_KEY);
    }
  } catch {
    // ignore
  }
  window.dispatchEvent(new CustomEvent(GRAFANA_SGO_SLIDE_EVENT));
}

export default function GrafanaSgoSlideButton() {
  const [state, setState] = useState(readSlideState);

  useEffect(() => {
    const sync = () => setState(readSlideState());
    window.addEventListener(GRAFANA_SGO_SLIDE_EVENT, sync);
    return () => window.removeEventListener(GRAFANA_SGO_SLIDE_EVENT, sync);
  }, []);

  return (
    <button
      type="button"
      onClick={() => setGrafanaSgoSlideActive(!state.active)}
      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
        state.active
          ? 'bg-indigo-600 hover:bg-indigo-500 border-indigo-400 text-white shadow-sm shadow-indigo-500/30'
          : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-200'
      }`}
      title={
        state.active
          ? 'Modo Slide ativo (alterna Grafana e SGO a cada 1 min). Clique para parar.'
          : 'Ativar modo Slide (alterna entre Grafana e SGO de 1 em 1 minuto)'
      }
    >
      {state.active ? (
        <>
          <Square className="w-3 h-3 fill-current shrink-0" />
          <span>Slide ({state.seconds}s)</span>
        </>
      ) : (
        <>
          <Play className="w-3.5 h-3.5 shrink-0" />
          <span>Slide</span>
        </>
      )}
    </button>
  );
}
