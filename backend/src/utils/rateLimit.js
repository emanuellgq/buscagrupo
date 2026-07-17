// =============================================================================
// rateLimit — limitador de requisições HTTP por janela fixa, em memória e sem
// dependências. Protege contra abuso/brute force (login) e sobrecarga do banco
// (buscas pesadas). Serve bem 1 processo; para múltiplas instâncias, trocar o
// store por Redis.
// =============================================================================

/** IP real do cliente. Atrás do Cloudflare Tunnel, vem em CF-Connecting-IP. */
export const clientIp = (req) =>
  req.headers['cf-connecting-ip'] ||
  (req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
  req.ip ||
  req.socket?.remoteAddress ||
  'desconhecido';

/** Chave por usuário autenticado (se houver token); senão, cai no IP. */
export const userKey = (req) => (req.auth?.user ? `u:${req.auth.user}` : `ip:${clientIp(req)}`);

/**
 * Cria um middleware de rate limit.
 * @param {object} opts
 * @param {number} opts.janelaMs  Tamanho da janela (ms).
 * @param {number} opts.max       Máx. de requisições por janela.
 * @param {(req)=>string} [opts.chave]  Função que extrai a chave do cliente.
 * @param {string} [opts.mensagem]      Mensagem do 429.
 */
export function criarRateLimit({ janelaMs, max, chave = clientIp, mensagem }) {
  const hits = new Map(); // chave -> { count, reset }

  // Limpeza periódica das janelas expiradas (não segura o processo vivo).
  const timer = setInterval(() => {
    const agora = Date.now();
    for (const [k, v] of hits) if (v.reset <= agora) hits.delete(k);
  }, Math.max(janelaMs, 30_000));
  timer.unref?.();

  return (req, res, next) => {
    const k = chave(req);
    const agora = Date.now();
    let e = hits.get(k);
    if (!e || e.reset <= agora) { e = { count: 0, reset: agora + janelaMs }; hits.set(k, e); }
    e.count += 1;

    res.setHeader('X-RateLimit-Limit', max);
    res.setHeader('X-RateLimit-Remaining', Math.max(0, max - e.count));
    res.setHeader('X-RateLimit-Reset', Math.ceil(e.reset / 1000));

    if (e.count > max) {
      const retry = Math.ceil((e.reset - agora) / 1000);
      res.setHeader('Retry-After', retry);
      return res.status(429).json({
        erro: mensagem || `Muitas requisições. Tente novamente em ${retry}s.`,
        code: 'RATE_LIMIT',
        retryAfter: retry,
      });
    }
    next();
  };
}
