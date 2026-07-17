// =============================================================================
// RateLimiter — limitador por "token bucket" simples, sem dependências.
//
// As APIs gratuitas de CNPJ costumam permitir ~3 req/min. Estourar esse limite
// resulta em HTTP 429 e bloqueio temporário. Esta classe enfileira as chamadas
// e libera no máximo `rpm` execuções por janela de 60s, espaçando-as.
// =============================================================================

export default class RateLimiter {
  /**
   * @param {number} rpm  Requisições permitidas por minuto.
   */
  constructor(rpm = 3) {
    this.intervaloMs = Math.ceil(60000 / Math.max(1, rpm)); // espaçamento mínimo entre chamadas
    this.proximoLivreEm = 0; // timestamp (ms) em que o próximo slot fica livre
  }

  /** Aguarda até o próximo slot disponível e o reserva. */
  async aguardarSlot() {
    const agora = Date.now();
    // Se o próximo slot está no futuro, dorme até lá; senão, parte de agora.
    const inicio = Math.max(agora, this.proximoLivreEm);
    this.proximoLivreEm = inicio + this.intervaloMs;
    const espera = inicio - agora;
    if (espera > 0) await new Promise((r) => setTimeout(r, espera));
  }

  /**
   * Executa `fn` respeitando o rate limit.
   * @template T
   * @param {() => Promise<T>} fn
   * @returns {Promise<T>}
   */
  async executar(fn) {
    await this.aguardarSlot();
    return fn();
  }
}
