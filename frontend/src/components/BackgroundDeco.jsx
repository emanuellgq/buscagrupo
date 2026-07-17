import { useEffect, useRef } from 'react';
import {
  Building2, Network, Landmark, Scale, Briefcase, Search, Share2, PieChart, Globe, FileText, GitBranch, Users,
} from 'lucide-react';

// Fundo decorativo do app: grade pontilhada sutil + símbolos do domínio em
// cinza, flutuando devagar, com PARALLAX que acompanha o mouse (duas camadas
// de profundidade). Puramente estético: fixo, atrás de tudo, sem capturar clique.
//
// [Icone, top, left, tamanho, opacidade, duração do float, delay]
const CAMADA_LONGE = [
  [Building2, '13%', '9%', 46, 0.10, '9s', '0s'],
  [Network, '9%', '86%', 60, 0.09, '11s', '1.4s'],
  [Landmark, '76%', '7%', 50, 0.09, '10s', '0.8s'],
  [PieChart, '86%', '72%', 44, 0.08, '12s', '2.2s'],
  [Briefcase, '42%', '4%', 34, 0.08, '9.5s', '1.8s'],
  [Globe, '30%', '93%', 32, 0.08, '10.5s', '0.4s'],
];
const CAMADA_PERTO = [
  [Scale, '70%', '90%', 46, 0.12, '8s', '0.6s'],
  [Search, '88%', '30%', 38, 0.10, '9s', '1.1s'],
  [Share2, '50%', '95%', 36, 0.11, '8.5s', '2s'],
  [GitBranch, '62%', '12%', 30, 0.10, '10s', '0.2s'],
  [FileText, '24%', '76%', 26, 0.09, '9s', '2.6s'],
  [Users, '92%', '52%', 30, 0.09, '11s', '1.6s'],
];

function Icones({ itens }) {
  return itens.map(([Ic, top, left, size, op, dur, delay], i) => (
    <span
      key={i}
      className="bd-ic"
      style={{ top, left, opacity: op, animationDuration: dur, animationDelay: delay }}
    >
      <Ic size={size} strokeWidth={1.5} />
    </span>
  ));
}

export default function BackgroundDeco() {
  const longe = useRef(null);
  const perto = useRef(null);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let raf;
    const alvo = { x: 0, y: 0 };
    const cur = { x: 0, y: 0 };
    const onMove = (e) => {
      alvo.x = e.clientX / window.innerWidth - 0.5;
      alvo.y = e.clientY / window.innerHeight - 0.5;
    };
    // Interpolação suave (lerp): o fundo "persegue" o mouse com inércia.
    const tick = () => {
      cur.x += (alvo.x - cur.x) * 0.055;
      cur.y += (alvo.y - cur.y) * 0.055;
      if (longe.current) longe.current.style.transform = `translate(${cur.x * -14}px, ${cur.y * -10}px)`;
      if (perto.current) perto.current.style.transform = `translate(${cur.x * -34}px, ${cur.y * -24}px)`;
      raf = requestAnimationFrame(tick);
    };
    window.addEventListener('mousemove', onMove);
    raf = requestAnimationFrame(tick);
    return () => { window.removeEventListener('mousemove', onMove); cancelAnimationFrame(raf); };
  }, []);

  return (
    <div className="bg-deco" aria-hidden="true">
      <div ref={longe} className="bd-layer"><Icones itens={CAMADA_LONGE} /></div>
      <div ref={perto} className="bd-layer"><Icones itens={CAMADA_PERTO} /></div>
    </div>
  );
}
