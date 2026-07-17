// =============================================================================
// Rotas REST do grupo econômico.
// =============================================================================
import { Router } from 'express';
import { mapearGrupo, enriquecerEmpresas } from '../services/DeepSearchService.js';
import { explicarGrupo, avaliarGrupo, analisarGrupo, filtrarFalsosPositivos, resolverGrupoIA, analisePatrimonial } from '../services/ExplicacaoService.js';
import { carregarGrupo } from '../repositories/GrupoRepository.js';
import { soDigitos, isCnpjValido } from '../utils/documento.js';

const router = Router();

/**
 * POST /api/grupo/buscar
 * Body: { documento: "12345678000195" }
 * Dispara o deep search e devolve o grupo mapeado.
 *
 * OBS de produção: para grupos grandes a varredura pode levar minutos.
 * No Azure, mova esta execução para uma Azure Function com Queue Trigger e
 * devolva aqui um 202 + jobId, consultando o resultado depois.
 */
router.post('/buscar', async (req, res) => {
  try {
    const doc = soDigitos(req.body?.documento);
    if (!isCnpjValido(doc)) {
      return res.status(400).json({ erro: 'CNPJ inválido.' });
    }
    const resultado = await mapearGrupo(doc, req.auth?.user || null);
    return res.json(resultado);
  } catch (err) {
    console.error('[grupo/buscar]', err);
    return res.status(500).json({ erro: 'Falha ao mapear o grupo econômico.' });
  }
});

/**
 * POST /api/grupo/:id/explicar
 * Body: { pergunta?: "Quem controla esse grupo?" }
 * Usa a IA (Claude) para interpretar o grupo já mapeado e responder em texto.
 */
router.post('/:id/explicar', async (req, res) => {
  try {
    const dados = await carregarGrupo(Number(req.params.id));
    if (!dados.grupo) return res.status(404).json({ erro: 'Grupo não encontrado.' });
    const resposta = await explicarGrupo(dados, req.body?.pergunta);
    return res.json({ resposta });
  } catch (err) {
    if (err.code === 'NO_API_KEY') {
      return res.status(503).json({ erro: err.message });
    }
    console.error('[grupo/:id/explicar]', err);
    return res.status(500).json({ erro: 'Falha ao gerar a explicação por IA.' });
  }
});

/**
 * POST /api/grupo/:id/nome — usa a IA para devolver só o nome de mercado do grupo.
 * Body opcional: { dados } (resultado fresco da busca). Se ausente, recarrega do banco.
 */
router.post('/:id/nome', async (req, res) => {
  try {
    const dados = req.body?.dados ?? (await carregarGrupo(Number(req.params.id)));
    if (!dados.grupo) return res.status(404).json({ erro: 'Grupo não encontrado.' });
    const avaliacao = await avaliarGrupo(dados);
    return res.json({ avaliacao });
  } catch (err) {
    if (err.code === 'NO_API_KEY') return res.status(503).json({ erro: err.message });
    console.error('[grupo/:id/nome]', err);
    return res.status(500).json({ erro: 'Falha ao avaliar o grupo.' });
  }
});

/**
 * POST /api/grupo/:id/analise — análise estruturada (JSON) por IA para render rico.
 * Body opcional: { dados } (resultado fresco da busca).
 */
router.post('/:id/analise', async (req, res) => {
  try {
    const dados = req.body?.dados ?? (await carregarGrupo(Number(req.params.id)));
    if (!dados.grupo) return res.status(404).json({ erro: 'Grupo não encontrado.' });
    const analise = await analisarGrupo(dados);
    return res.json({ analise });
  } catch (err) {
    if (err.code === 'NO_API_KEY') return res.status(503).json({ erro: err.message });
    console.error('[grupo/:id/analise]', err);
    return res.status(500).json({ erro: 'Falha ao gerar a análise por IA.' });
  }
});

/**
 * POST /api/grupo/:id/resolver — passada ÚNICA da IA: identifica o grupo público
 * (web) e, já sabendo o grupo, aponta os falsos positivos da teia.
 * Body opcional: { dados }. Devolve { situacao, nome, confianca, evidencias, rejeitados }.
 */
router.post('/:id/resolver', async (req, res) => {
  try {
    const dados = req.body?.dados ?? (await carregarGrupo(Number(req.params.id)));
    if (!dados.grupo) return res.status(404).json({ erro: 'Grupo não encontrado.' });
    const ia = await resolverGrupoIA(dados);
    return res.json({ ia });
  } catch (err) {
    if (err.code === 'NO_API_KEY') return res.status(503).json({ erro: err.message });
    console.error('[grupo/:id/resolver]', err);
    return res.status(500).json({ erro: 'Falha ao resolver o grupo por IA.' });
  }
});

/**
 * POST /api/grupo/:id/filtrar-ia — usa a IA para achar falsos positivos na teia
 * Body opcional: { dados } (resultado fresco da busca).
 */
router.post('/:id/filtrar-ia', async (req, res) => {
  try {
    const dados = req.body?.dados ?? (await carregarGrupo(Number(req.params.id)));
    if (!dados.grupo) return res.status(404).json({ erro: 'Grupo não encontrado.' });
    const rejeitados = await filtrarFalsosPositivos(dados);
    return res.json({ rejeitados });
  } catch (err) {
    if (err.code === 'NO_API_KEY') return res.status(503).json({ erro: err.message });
    console.error('[grupo/:id/filtrar-ia]', err);
    return res.status(500).json({ erro: 'Falha ao filtrar o grupo por IA.' });
  }
});

/**
 * POST /api/grupo/:id/enriquecer — completa os dados cadastrais (CNAE, UF,
 * município, situação, data de abertura) dos CNPJs informados via API externa.
 * Body: { cnpjs: ["..."] }. Devolve { enriquecidas: { cnpj: {campos} } }.
 */
router.post('/:id/enriquecer', async (req, res) => {
  try {
    const enriquecidas = await enriquecerEmpresas(Number(req.params.id), req.body?.cnpjs || []);
    return res.json({ enriquecidas });
  } catch (err) {
    console.error('[grupo/:id/enriquecer]', err);
    return res.status(500).json({ erro: 'Falha ao enriquecer dados cadastrais.' });
  }
});

/**
 * POST /api/grupo/:id/patrimonial — relatório patrimonial do ALVO (bens indicados,
 * sinais de blindagem/inadimplência via web, próximos passos). Body opcional: { dados }.
 */
router.post('/:id/patrimonial', async (req, res) => {
  try {
    const dados = req.body?.dados ?? (await carregarGrupo(Number(req.params.id)));
    if (!dados.grupo) return res.status(404).json({ erro: 'Alvo não encontrado.' });
    const analise = await analisePatrimonial(dados);
    return res.json({ analise });
  } catch (err) {
    if (err.code === 'NO_API_KEY') return res.status(503).json({ erro: err.message });
    console.error('[grupo/:id/patrimonial]', err);
    return res.status(500).json({ erro: 'Falha ao gerar a análise patrimonial.' });
  }
});

/** GET /api/grupo/:id — recupera um grupo já mapeado. */
router.get('/:id', async (req, res) => {
  try {
    const dados = await carregarGrupo(Number(req.params.id));
    if (!dados.grupo) return res.status(404).json({ erro: 'Grupo não encontrado.' });
    return res.json(dados);
  } catch (err) {
    console.error('[grupo/:id]', err);
    return res.status(500).json({ erro: 'Falha ao carregar o grupo.' });
  }
});

export default router;
