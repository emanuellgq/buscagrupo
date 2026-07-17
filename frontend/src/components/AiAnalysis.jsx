import { useEffect, useRef, useState } from 'react';
import {
  Sparkles, Inbox, FolderSearch, Building2, Users, Link2, Brain, BookOpen,
  BarChart3, PenLine, CheckCircle2, Loader2, Check, Crown, Lightbulb,
  AlertTriangle, Info, Landmark, ShieldCheck, Shield, ShieldAlert, ChevronRight, Layers,
} from 'lucide-react';
import Button from './Button.jsx';
import { analisarGrupo } from '../api.js';
import { getCache, setCache } from '../lib/resultCache.js';
import { useTypewriter } from '../hooks/useTypewriter.js';
import { formatCnpj } from '../lib/format.js';

const STEPS = [
  { ic: Inbox, label: 'Recebendo consulta' },
  { ic: FolderSearch, label: 'Localizando empresas do grupo' },
  { ic: Building2, label: 'Construindo estrutura societária' },
  { ic: Users, label: 'Identificando controladora' },
  { ic: Link2, label: 'Mapeando vínculos' },
  { ic: Brain, label: 'Avaliando consistência dos dados' },
  { ic: BookOpen, label: 'Pesquisando o grupo na web' },
  { ic: BarChart3, label: 'Consolidando evidências' },
  { ic: PenLine, label: 'Elaborando análise aprofundada' },
  { ic: CheckCircle2, label: 'Finalizando resposta' },
];

// Duração nominal (ms) de CADA etapa antes de avançar. A busca na web e a
// elaboração (Opus) são as mais lentas — é real. O último passo NÃO tem duração:
// segura até a IA responder. Soma ~36s, próxima do tempo típico da análise.
const STEP_DELAYS = [800, 2200, 2400, 1800, 2600, 3400, 12000, 4800, 6500];

const INSIGHT_IC = { info: Info, destaque: Lightbulb, alerta: AlertTriangle };
const CONF = {
  alta: { ic: ShieldCheck, lbl: 'Confiança alta' },
  media: { ic: Shield, lbl: 'Confiança média' },
  baixa: { ic: ShieldAlert, lbl: 'Confiança baixa' },
};

function ConfBadge({ nivel }) {
  const c = CONF[nivel] || CONF.media;
  const Ic = c.ic;
  return <span className={`conf-badge ${nivel}`}><Ic size={12} /> {c.lbl}</span>;
}

function GroupHeader({ grupo }) {
  if (!grupo) return null;
  if (grupo.situacao === 'consolidado' && grupo.nome) {
    return (
      <div className="grp-header">
        <div className="grp-rule" />
        <div className="grp-eyebrow">Grupo Econômico</div>
        <div className="grp-name">{grupo.nome}</div>
        <div className="grp-meta">
          <ConfBadge nivel={grupo.confianca} /> verificado publicamente na web
        </div>
        <div className="grp-rule" />
      </div>
    );
  }
  return (
    <div className="grp-header soft">
      <div className="grp-eyebrow">Grupo Econômico</div>
      <div className="grp-note"><Info size={16} /> Não foi encontrado um grupo econômico reconhecido publicamente. Exibindo a holding controladora identificada nos dados.</div>
      <div className="grp-meta"><ConfBadge nivel={grupo.confianca} /></div>
    </div>
  );
}

export default function AiAnalysis({ grupoId, dados, onDone }) {
  const [status, setStatus] = useState('idle'); // idle | running | ready | error
  const [step, setStep] = useState(0);
  const [marks, setMarks] = useState([]); // timestamps de conclusão de cada etapa
  const [analise, setAnalise] = useState(null);
  const [erro, setErro] = useState(null);
  const timer = useRef(null);

  const docCache = `analise:${String(dados?.grupo?.documento_origem || '').replace(/\D/g, '')}`;

  const { out: conclusao, typing } = useTypewriter(analise?.conclusao || '', status === 'ready');

  useEffect(() => () => clearTimeout(timer.current), []);

  // Se já geramos esta análise antes (revisita), carrega do cache — sem gastar token.
  useEffect(() => {
    const cache = getCache(docCache);
    if (cache) { setAnalise(cache); setStatus('ready'); }
    else { setAnalise(null); setStatus('idle'); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docCache]);

  // Agenda o avanço das etapas com durações realistas (± jitter). Não agenda
  // além da penúltima transição: a ÚLTIMA etapa fica "rodando" até a IA responder.
  function agendar(i) {
    if (i >= STEPS.length - 1) return;
    const base = STEP_DELAYS[i] ?? 1500;
    const dur = base * (0.85 + Math.random() * 0.3);
    timer.current = setTimeout(() => {
      setStep(i + 1);
      setMarks((m) => { const c = [...m]; c[i + 1] = Date.now(); return c; });
      agendar(i + 1);
    }, dur);
  }

  async function gerar() {
    setStatus('running');
    setErro(null);
    setStep(0);
    setMarks([Date.now()]);
    clearTimeout(timer.current);
    agendar(0);

    try {
      const data = await analisarGrupo(grupoId, dados);
      clearTimeout(timer.current);
      // Ao chegar a resposta, conclui as etapas restantes (o que faltava rodou "instantâneo").
      setMarks((m) => { const c = [...m]; for (let i = c.length; i <= STEPS.length; i++) c[i] = Date.now(); return c; });
      setStep(STEPS.length);
      if (!data) { setErro('A IA não está configurada (chave ausente).'); setStatus('error'); return; }
      setAnalise(data);
      setCache(docCache, data); // guarda p/ revisitas não re-gastarem token
      setTimeout(() => { setStatus('ready'); onDone?.(); }, 500);
    } catch (e) {
      clearTimeout(timer.current);
      setErro(e.message || 'Falha ao gerar a análise.');
      setStatus('error');
    }
  }

  const delta = (i) => {
    const a = marks[i]; const b = marks[i + 1];
    if (a && b) return `${((b - a) / 1000).toFixed(1)}s`;
    return null;
  };

  return (
    <section className="ai anim-up" style={{ marginTop: 24 }}>
      <div className="ai-head">
        <div className="ai-id">
          <div className={`ai-orb${status === 'running' ? ' live' : ''}`}><Sparkles size={18} /></div>
          <div>
            <div className="ai-t">Análise por IA</div>
            <div className="ai-s">
              {status === 'running' ? <>IA analisando o grupo<span className="dots" /></>
                : status === 'ready' ? 'Conclusões fundamentadas nos dados, com nível de confiança'
                  : 'Leitura executiva com evidências e confiança'}
            </div>
          </div>
        </div>
        {status === 'idle' && <Button icon={Sparkles} onClick={gerar}>Gerar análise</Button>}
        {status === 'ready' && <span className="chip"><CheckCircle2 size={13} /> Concluída</span>}
        {status === 'error' && <Button variant="outline" size="sm" onClick={gerar}>Tentar novamente</Button>}
      </div>

      {status === 'running' && <div className="ai-progress" />}

      <div className="ai-body">
        {status === 'idle' && (
          <p className="muted" style={{ fontSize: 14, lineHeight: 1.6, margin: 0 }}>
            Gere uma leitura executiva do grupo: existência (ou não) de grupo econômico, controladora,
            métricas-chave e insights — cada conclusão acompanhada das <strong>evidências</strong> e do
            seu <strong>nível de confiança</strong>.
          </p>
        )}

        {status === 'running' && (
          <div className="steps">
            {STEPS.map((s, i) => {
              const Ic = s.ic;
              const state = i < step ? 'done' : i === step ? 'active' : '';
              const d = delta(i);
              return (
                <div key={i} className={`step ${state}`}>
                  <span className="s-ic">
                    {i < step ? <Check size={14} /> : i === step ? <Loader2 size={13} /> : <Ic size={13} />}
                  </span>
                  <span className="s-label">{s.label}</span>
                  {i < step && d && <span className="s-time">{d}</span>}
                </div>
              );
            })}
          </div>
        )}

        {status === 'error' && (
          <div className="alert" style={{ marginTop: 0 }}><AlertTriangle size={16} /> {erro}</div>
        )}

        {status === 'ready' && analise && (
          <div className="ai-rich">
            <GroupHeader grupo={analise.grupo} />

            {analise.resumo && (
              <div className="r-section">
                <div className="r-block-label"><BookOpen size={13} /> Sobre o grupo</div>
                <p className="r-text">{analise.resumo}</p>
              </div>
            )}

            {analise.setores?.length > 0 && (
              <div className="r-section">
                <div className="r-block-label"><Layers size={13} /> Setores de atuação</div>
                <div className="ai-setores">
                  {analise.setores.map((s, i) => <span key={i} className="setor-chip">{s}</span>)}
                </div>
              </div>
            )}

            {analise.controlador && (
              <div className="r-section">
                <div className="r-block-label"><Crown size={13} /> Controladora</div>
                <div className="ai-ctrl">
                  <div className="c-ic"><Crown size={20} /></div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="c-head">
                      <span className="c-name">{analise.controlador.nome}</span>
                      <ConfBadge nivel={analise.controlador.confianca} />
                    </div>
                    {analise.controlador.cnpj && <div className="c-cnpj">{formatCnpj(analise.controlador.cnpj)}</div>}
                    {analise.controlador.evidencias?.length > 0 && (
                      <ul className="evid">
                        {analise.controlador.evidencias.map((ev, i) => (
                          <li key={i}><ChevronRight size={13} /> {ev}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            )}

            {analise.principais_empresas?.length > 0 && (
              <div className="r-section">
                <div className="r-block-label"><Building2 size={13} /> Principais empresas do grupo</div>
                <div className="ai-empresas">
                  {analise.principais_empresas.map((e, i) => (
                    <div key={i} className="ai-emp" style={{ animationDelay: `${i * 50}ms` }}>
                      <span className="ae-ic"><Building2 size={14} /></span>
                      <div style={{ minWidth: 0 }}>
                        <div className="ae-nome">{e.nome}</div>
                        {e.descricao && <div className="ae-desc">{e.descricao}</div>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {analise.metricas?.length > 0 && (
              <div className="r-section">
                <div className="r-block-label"><Landmark size={13} /> Métricas-chave</div>
                <div className="ai-metrics">
                  {analise.metricas.map((m, i) => (
                    <div key={i} className="ai-metric" style={{ animationDelay: `${i * 60}ms` }}>
                      <div className="m-val">{m.valor}</div>
                      <div className="m-lbl">{m.rotulo}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {analise.insights?.length > 0 && (
              <div className="r-section">
                <div className="r-block-label"><Lightbulb size={13} /> Insights</div>
                <div className="ai-insights">
                  {analise.insights.map((ins, i) => {
                    const Ic = INSIGHT_IC[ins.tipo] || Info;
                    return (
                      <div key={i} className={`ai-ins ${ins.tipo}`} style={{ animationDelay: `${i * 70}ms` }}>
                        <span className="i-ic"><Ic size={16} /></span>
                        <span className="i-txt">{ins.texto}</span>
                        {ins.confianca && <ConfBadge nivel={ins.confianca} />}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="r-section">
              <div className="r-block-label"><PenLine size={13} /> Conclusão</div>
              <p className="ai-concl">{conclusao}{typing && <span className="caret" />}</p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
