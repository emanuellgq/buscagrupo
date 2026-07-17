import { useEffect, useRef, useState } from 'react';

/**
 * Digitação procedural: revela o texto com velocidade VARIÁVEL e pausas
 * naturais (mais lento no início de frase, pausa em pontuação e quebra de
 * parágrafo). Respeita prefers-reduced-motion (mostra tudo de uma vez).
 *
 * @param {string} text       Texto a digitar.
 * @param {boolean} start     Quando true, começa a digitar.
 * @param {() => void} onDone  Callback ao concluir.
 */
export function useTypewriter(text, start, onDone) {
  const [out, setOut] = useState('');
  const [typing, setTyping] = useState(false);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    if (!start || !text) { setOut(''); return; }

    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { setOut(text); doneRef.current?.(); return; }

    setOut('');
    setTyping(true);
    let i = 0;
    let cancelled = false;
    let timer;

    const tick = () => {
      if (cancelled) return;
      if (i >= text.length) { setTyping(false); doneRef.current?.(); return; }
      const ch = text[i];
      i += 1;
      setOut(text.slice(0, i));

      // velocidade variável + pausas naturais
      let delay = 12 + Math.random() * 22;           // base
      if ('.!?'.includes(ch)) delay = 260 + Math.random() * 160; // fim de frase
      else if (',;:'.includes(ch)) delay = 120;       // pausa curta
      else if (ch === '\n') delay = 320;              // parágrafo
      timer = setTimeout(tick, delay);
    };
    timer = setTimeout(tick, 120);

    return () => { cancelled = true; clearTimeout(timer); };
  }, [text, start]);

  return { out, typing };
}
