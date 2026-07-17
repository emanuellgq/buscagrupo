import { useEffect, useRef, useState } from 'react';
import {
  Inbox, Database, Network, Crown, Globe, Filter, CheckCircle2,
  Loader2, Check, Sparkles,
} from 'lucide-react';

// Etapas mostradas durante a consulta completa (teia + IA/web + depuração).
const FASES = [
  { ic: Inbox, label: 'Recebendo o CNPJ' },
  { ic: Database, label: 'Cruzando sócios e empresas na base da Receita' },
  { ic: Network, label: 'Montando a teia societária' },
  { ic: Crown, label: 'Identificando a holding controladora' },
  { ic: Globe, label: 'Descobrindo o grupo econômico na web' },
  { ic: Filter, label: 'Depurando falsos positivos' },
  { ic: CheckCircle2, label: 'Consolidando o resultado' },
];
// Duração nominal de cada etapa antes de avançar. A busca na web é a mais lenta.
// A última etapa NÃO avança sozinha: fica rodando até a consulta terminar
// (quando o componente é desmontado e o resultado aparece).
const DELAYS = [700, 2400, 2800, 2200, 16000, 8000];

export default function ConsultaLoading() {
  const [step, setStep] = useState(0);
  const [marks, setMarks] = useState([Date.now()]);
  const timer = useRef(null);

  useEffect(() => {
    function agendar(i) {
      if (i >= FASES.length - 1) return; // segura a última etapa
      const base = DELAYS[i] ?? 2000;
      const dur = base * (0.85 + Math.random() * 0.3);
      timer.current = setTimeout(() => {
        setStep(i + 1);
        setMarks((m) => { const c = [...m]; c[i + 1] = Date.now(); return c; });
        agendar(i + 1);
      }, dur);
    }
    agendar(0);
    return () => clearTimeout(timer.current);
  }, []);

  const delta = (i) => {
    const a = marks[i]; const b = marks[i + 1];
    return a && b ? `${((b - a) / 1000).toFixed(1)}s` : null;
  };

  return (
    <div className="consulta-load">
      <div className="cl-card anim-up">
        <div className="cl-head">
          <div className="ai-orb live"><Sparkles size={20} /></div>
          <div>
            <div className="cl-title">Consultando grupo econômico</div>
            <div className="cl-sub">Mapeando a teia societária e verificando na web<span className="dots" /></div>
          </div>
        </div>

        <div className="ai-progress" />

        <div className="steps">
          {FASES.map((f, i) => {
            const Ic = f.ic;
            const state = i < step ? 'done' : i === step ? 'active' : '';
            const d = delta(i);
            return (
              <div key={i} className={`step ${state}`}>
                <span className="s-ic">
                  {i < step ? <Check size={14} /> : i === step ? <Loader2 size={13} /> : <Ic size={13} />}
                </span>
                <span className="s-label">{f.label}</span>
                {i < step && d && <span className="s-time">{d}</span>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
