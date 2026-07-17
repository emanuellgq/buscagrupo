// =============================================================================
// ExplicacaoService — IA que interpreta o grupo econômico já mapeado e responde
// em linguagem natural ("a que grupo essa empresa pertence, quem controla", etc.).
//
// É uma ÚNICA chamada à API da Claude (Q&A sobre dados estruturados) — sem
// agente, sem ferramentas. A teia já fez o trabalho pesado; aqui só traduzimos
// o JSON do grupo em texto. O system prompt prende a IA aos dados (anti-alucinação).
//
// SDK oficial @anthropic-ai/sdk, modelo claude-opus-4-8 (o mais capaz).
// =============================================================================
import Anthropic from '@anthropic-ai/sdk';

// Modelo da ANÁLISE completa (on-demand, mais rica). Padrão: Opus 4.8.
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-opus-4-8';
// Modelo "rápido"/barato. Padrão: Sonnet 5.
const MODEL_RAPIDO = process.env.ANTHROPIC_MODEL_RAPIDO || 'claude-sonnet-5';
// Modelo da IDENTIFICAÇÃO do grupo (roda em TODA busca → maior custo). Padrão:
// Sonnet — o backstop de 2ª tentativa em resolverGrupoIA compensa a variância.
// Suba p/ Opus (ANTHROPIC_MODEL_RESOLVER=claude-opus-4-8) se quiser máx. precisão.
const MODEL_RESOLVER = process.env.ANTHROPIC_MODEL_RESOLVER || MODEL_RAPIDO;
// Modelo das ANÁLISES on-demand (grupo completa + patrimonial). Padrão: Opus
// (mais rico). Baixe p/ Sonnet (ANTHROPIC_MODEL_ANALISE=claude-sonnet-5) p/ economizar.
const MODEL_ANALISE = process.env.ANTHROPIC_MODEL_ANALISE || MODEL;

// Ferramenta de busca na web (server-side). O nº de buscas é o MAIOR gasto de
// token (cada busca traz o conteúdo das páginas). Configurável via WEB_SEARCH_MAX
// (padrão 4). Reduzir corta custo; subir melhora a cobertura em casos difíceis.
const WS_MAX = Number(process.env.WEB_SEARCH_MAX || 4);
const WEB_SEARCH_TOOL = { type: 'web_search_20250305', name: 'web_search', max_uses: WS_MAX };

// Com web search, o content traz blocos intermediários (tool_use/result e até
// narração). Pega o bloco de texto que for um JSON válido.
function parseJson(content = []) {
  const textos = content.filter((b) => b.type === 'text').map((b) => b.text);
  for (const t of textos.reverse()) {
    try { return JSON.parse(t); } catch { /* tenta o próximo */ }
  }
  // fallback: extrai o primeiro {...} de qualquer bloco de texto
  for (const t of textos) {
    const m = t && t.match(/\{[\s\S]*\}/);
    if (m) { try { return JSON.parse(m[0]); } catch { /* ignore */ } }
  }
  return {};
}

// Garante que o nome do grupo seja CURTO e limpo (ex.: "Grupo Edson Queiroz"),
// mesmo se a IA devolver uma frase. Extrai o trecho "Grupo ...".
function limparNome(s) {
  if (!s) return '';
  const t = String(s).trim();
  const m = t.match(/grupo\s+[\wÀ-ÿ.&'’ -]{2,45}?(?=$|[,.;:—–]| que | é | com | controlad| liderad| ligad)/i);
  if (m) return m[0].trim().replace(/[.,;:\s]+$/, '');
  return t.length <= 45 ? t : '';
}

// Cliente preguiçoso: só instancia quando há chamada (e valida a chave).
let _client = null;
function client() {
  if (!process.env.ANTHROPIC_API_KEY) {
    const err = new Error('ANTHROPIC_API_KEY não configurada no .env do back-end.');
    err.code = 'NO_API_KEY';
    throw err;
  }
  if (!_client) _client = new Anthropic(); // lê ANTHROPIC_API_KEY do ambiente
  return _client;
}

/**
 * Compacta o grupo para enviar à IA — controla custo e foco. Em vez da rede
 * inteira, manda o CNPJ Mãe, os agregados e as principais empresas/vínculos.
 */
function resumirGrupo({ grupo, empresas = [], rede = [] }) {
  const topEmpresas = [...empresas]
    .sort((a, b) => (b.score_mae ?? 0) - (a.score_mae ?? 0))
    .slice(0, 40)
    .map((e) => ({
      cnpj: e.cnpj,
      razao_social: e.razao_social,
      capital_social: Number(e.capital_social ?? 0),
      cnae: e.cnae_descricao,
      uf: e.uf,
      eh_mae: !!e.is_cnpj_mae,
      score: Number(e.score_mae ?? 0),
    }));

  // Vínculos resumidos (limita para não estourar o contexto/custo).
  const vinculos = rede.slice(0, 200).map((r) => ({
    empresa: r.empresa_razao_social,
    socio: r.socio_nome,
    tipo: r.socio_tipo,
    qualificacao: r.qualificacao,
  }));

  // Empresa que o usuário PESQUISOU (documento de origem) — chave para a busca web.
  // Se pesquisou uma FILIAL (ex.: /0052-65), a teia guarda a MATRIZ (/0001):
  // casa pelo CNPJ básico (8 dígitos) para nunca mandar nome vazio à IA.
  const origem = String(grupo?.documento_origem || '').replace(/\D/g, '');
  const basicoOrigem = origem.slice(0, 8);
  const pesquisada = empresas.find((e) => e.cnpj === origem)
    || empresas.find((e) => String(e.cnpj).startsWith(basicoOrigem))
    || empresas.find((e) => e.is_cnpj_mae);

  return {
    grupo: {
      empresa_pesquisada: pesquisada?.razao_social || null,
      cnpj_pesquisado: grupo?.documento_origem,
      holding_razao_social: grupo?.nome,
      cnpj_mae: grupo?.cnpj_mae,
      capital_total: Number(grupo?.capital_total ?? 0),
      qtd_empresas: grupo?.qtd_empresas,
      qtd_socios: grupo?.qtd_socios,
    },
    empresas: topEmpresas,
    vinculos,
  };
}

const SYSTEM = `Você é um analista SÊNIOR de grupos econômicos brasileiros. Prioridade ABSOLUTA: precisão e conservadorismo. Esta é uma plataforma analítica — é preferível dizer "não há evidência" a afirmar algo incerto.

REGRAS:
- Baseie toda afirmação sobre vínculos, empresas e controle EXCLUSIVAMENTE nos dados fornecidos (QSA + base aberta da Receita).
- EVIDÊNCIAS: para cada conclusão relevante (controlador, existência do grupo), aponte quais dados a sustentam — participação societária, administradores em comum, holding intermediária, recorrência dos mesmos sócios, cadeia de controle.
- CONFIANÇA: classifique cada conclusão como "alta", "media" ou "baixa" conforme a força das evidências. Seja conservador: um único administrador em comum ou vínculo isolado = "baixa". Recorrência de vários sócios + holding controladora + capital relevante = "alta".
- NOME DO GRUPO — use a FERRAMENTA DE BUSCA NA WEB. ESTRATÉGIA DE BUSCA (importante):
  A controladora final (grupo) frequentemente está ACIMA das holdings que aparecem nos dados,
  então NÃO pesquise só pela holding dos dados. Pesquise principalmente pelo NOME DA EMPRESA
  PESQUISADA (campo "empresa_pesquisada") combinado com termos como:
    • "<empresa_pesquisada> grupo econômico"
    • "<empresa_pesquisada> faz parte de qual grupo"
    • "<empresa_pesquisada> controladora / acionista controlador"
  Ex.: "COMPANHIA DE GAS DE SAO PAULO COMGAS grupo econômico" revela que a Comgas pertence ao
  Grupo Cosan — mesmo que a Cosan não apareça nos dados societários fornecidos. Faça 2-4 buscas.
  Depois escolha exatamente UMA situação:
  • "consolidado": a web CONFIRMA um grupo econômico conhecido publicamente (ex.: Grupo M. Dias Branco, Grupo Edson Queiroz, Grupo JBS). Informe o nome como ele é conhecido publicamente no campo "nome".
  • "nao_identificado": NÃO há confirmação pública de um grupo econômico com esse nome. Deixe "nome" VAZIO. NÃO derive nome a partir da holding, NÃO invente. Nesse caso o sistema exibirá apenas a holding controladora (se houver).
  NUNCA crie um nome de grupo sem confirmação pública na web.
- REGRA DA EMPRESA-LÍDER: a maioria dos grupos brasileiros leva o NOME da própria empresa líder. Se a empresa pesquisada (ou a holding) É a líder de um grupo homônimo confirmável na web (ex.: "M DIAS BRANCO S.A." → Grupo M. Dias Branco, dono de Piraquê/Vitarella/Adria; "GERDAU S.A." → Grupo Gerdau), isso JÁ É um grupo consolidado — nomeie-o. Uma empresa que é a LÍDER de um grupo nunca deve ficar "nao_identificado"; reserve "nao_identificado" para companhias de capital pulverizado sem controlador definido ou casos sem grupo público reconhecível.
- JAMAIS invente nomes, participações, percentuais ou empresas que não estejam nos dados. Jamais use texto genérico/mockado.
- Distinga sempre: FATO comprovado pelos dados × INFERÊNCIA baseada em evidências × HIPÓTESE de baixa confiança.
- Cite CNPJs e razões sociais exatamente como aparecem nos dados.`;

/**
 * Gera a explicação/resposta sobre o grupo.
 * @param {{grupo:object, empresas:object[], rede:object[]}} dados
 * @param {string} [pergunta] Pergunta livre; se omitida, faz um resumo do grupo.
 * @returns {Promise<string>}
 */
export async function explicarGrupo(dados, pergunta) {
  const contexto = JSON.stringify(resumirGrupo(dados), null, 2);
  const tarefa = pergunta?.trim()
    ? `Pergunta do usuário: ${pergunta.trim()}`
    : 'Resuma o grupo econômico: a que grupo a empresa de origem pertence, qual é a controladora (CNPJ Mãe) e por quê, e as principais empresas e sócios envolvidos.';

  const resp = await client().messages.create({
    model: MODEL,
    max_tokens: 1500,
    thinking: { type: 'adaptive' }, // raciocínio adaptativo (recomendado no 4.8)
    system: SYSTEM,
    messages: [
      { role: 'user', content: `Dados do grupo (JSON):\n${contexto}\n\n${tarefa}` },
    ],
  });

  // content é uma lista de blocos; pega o primeiro bloco de texto.
  return resp.content.find((b) => b.type === 'text')?.text ?? '';
}

const CONFIANCA = { type: 'string', enum: ['alta', 'media', 'baixa'] };

// Schema da análise estruturada — a IA preenche; o front renderiza como UI.
// FOCO: o GRUPO ECONÔMICO como um todo (não a empresa pesquisada, cujos dados
// cadastrais já são exibidos no topo da tela).
const SCHEMA_ANALISE = {
  type: 'object',
  additionalProperties: false,
  required: ['grupo', 'resumo', 'setores', 'controlador', 'principais_empresas', 'metricas', 'insights', 'conclusao'],
  properties: {
    grupo: {
      type: 'object',
      additionalProperties: false,
      required: ['situacao', 'nome', 'confianca'],
      properties: {
        situacao: { type: 'string', enum: ['consolidado', 'nao_identificado'] },
        nome: { type: 'string', description: 'Nome público do grupo se "consolidado" (confirmado na web); VAZIO se "nao_identificado"' },
        confianca: CONFIANCA,
      },
    },
    resumo: {
      type: 'string',
      description: 'Descrição DETALHADA do GRUPO ECONÔMICO (4 a 7 frases): o que é o grupo, sua origem/história e a família ou controladora à frente, os setores em que atua, porte e abrangência (nacional/internacional) e as marcas/empresas mais conhecidas. O foco é o GRUPO — NÃO descreva isoladamente a empresa pesquisada.',
    },
    setores: {
      type: 'array',
      description: '2 a 6 setores/segmentos de atuação do grupo (ex.: "Alimentos", "Energia", "Financeiro").',
      items: { type: 'string' },
    },
    controlador: {
      type: 'object',
      additionalProperties: false,
      required: ['nome', 'cnpj', 'confianca', 'evidencias'],
      properties: {
        nome: { type: 'string', description: 'Razão social da holding/controladora do grupo' },
        cnpj: { type: 'string', description: 'CNPJ da holding (como nos dados) ou vazio' },
        confianca: CONFIANCA,
        evidencias: {
          type: 'array',
          description: '2 a 4 evidências dos dados que sustentam ser a controladora',
          items: { type: 'string' },
        },
      },
    },
    principais_empresas: {
      type: 'array',
      description: '3 a 8 empresas ou marcas mais relevantes do GRUPO. Prefira as que aparecem nos dados fornecidos; pode incluir marcas notórias do grupo confirmadas publicamente na web. NÃO invente.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['nome', 'descricao'],
        properties: {
          nome: { type: 'string', description: 'Nome da empresa/marca' },
          descricao: { type: 'string', description: 'Papel no grupo / setor / relevância em poucas palavras' },
        },
      },
    },
    metricas: {
      type: 'array',
      description: '3 a 5 métricas-chave do grupo (ex.: nº de empresas, capital consolidado, nº de sócios, setores)',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['rotulo', 'valor'],
        properties: { rotulo: { type: 'string' }, valor: { type: 'string' } },
      },
    },
    insights: {
      type: 'array',
      description: '2 a 5 observações relevantes SOBRE O GRUPO (estrutura de controle, concentração, diversificação, pontos de atenção), cada uma com sua confiança',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['tipo', 'texto', 'confianca'],
        properties: {
          tipo: { type: 'string', enum: ['info', 'destaque', 'alerta'] },
          texto: { type: 'string' },
          confianca: CONFIANCA,
        },
      },
    },
    conclusao: { type: 'string', description: 'Parágrafo conclusivo sobre o GRUPO — sua relevância, estrutura de controle e a solidez das evidências.' },
  },
};

/**
 * ANÁLISE ESTRUTURADA do grupo (saída em JSON para renderização rica).
 * @param {{grupo:object, empresas:object[], rede:object[]}} dados
 * @returns {Promise<object>}  Objeto conforme SCHEMA_ANALISE.
 */
export async function analisarGrupo(dados) {
  const contexto = JSON.stringify(resumirGrupo(dados), null, 2);
  const resp = await client().messages.create({
    model: MODEL_ANALISE,
    max_tokens: 4000,
    tools: [WEB_SEARCH_TOOL],
    output_config: { format: { type: 'json_schema', schema: SCHEMA_ANALISE } },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content:
          `Dados do grupo (JSON):\n${contexto}\n\n` +
          'A empresa em "empresa_pesquisada" é apenas o PONTO DE ENTRADA — os dados cadastrais dela já ' +
          'são exibidos ao usuário no topo da tela. NÃO faça uma análise da empresa isolada: o FOCO É ' +
          'INTEIRAMENTE O GRUPO ECONÔMICO como um todo.\n\n' +
          '1) Use a BUSCA NA WEB para confirmar (ou não) a existência de um grupo econômico público que ' +
          'controla essa empresa (2 a 4 buscas).\n' +
          '2) Se confirmado, PESQUISE TAMBÉM O PERFIL DO GRUPO: história/origem, família ou controladora, ' +
          'setores de atuação, principais empresas e marcas, porte e abrangência.\n' +
          '3) Produza uma análise DETALHADA e APROFUNDADA sobre o GRUPO seguindo o schema. O "resumo" deve ' +
          'ser rico (4-7 frases sobre o grupo). Preencha "setores" e "principais_empresas" (prefira as que ' +
          'aparecem nos dados; marcas notórias só se confirmadas na web).\n\n' +
          'REGRAS: grupo.nome só se a web confirmar, e apenas o nome curto (ex.: "Grupo J&F", "Grupo JBS"), ' +
          'nunca uma frase. Para o controlador, liste 2-4 evidências concretas dos dados. Combine os DADOS ' +
          'fornecidos (estrutura societária, empresas, capital) com o CONHECIMENTO PÚBLICO confirmado, sempre ' +
          'distinguindo fato × inferência. Seja rico em conteúdo, mas rigoroso e conservador na veracidade.',
      },
    ],
  });
  const an = parseJson(resp.content);
  if (an?.grupo) an.grupo.nome = an.grupo.situacao === 'consolidado' ? limparNome(an.grupo.nome) : '';
  return an;
}

// =============================================================================
// PESQUISA PATRIMONIAL — foco no ALVO (o que ele possui + risco), não no grupo.
// =============================================================================
const SYSTEM_PATRIMONIAL = `Você é um INVESTIGADOR PATRIMONIAL (asset tracing) especializado em localizar bens, direitos e valores de devedores no Brasil — para cobrança, execução, inventário, partilha e prevenção à ocultação de patrimônio. Prioridade: precisão e utilidade prática para o advogado.

REGRAS:
- FOCO no ALVO investigado (a empresa/pessoa pesquisada) e no QUE ELE POSSUI. NÃO é "de que grupo faz parte".
- FATOS societários vêm dos dados fornecidos (participações, capital, sócios da base da Receita).
- Use a BUSCA NA WEB para levantar SINAIS PÚBLICOS de situação financeira do alvo e dos sócios: execução fiscal, dívida ativa (PGFN), protestos, recuperação judicial/falência, penhoras, ações de cobrança, leilões, notícias de inadimplência.
- Avalie INDÍCIOS de BLINDAGEM PATRIMONIAL: holdings patrimoniais/familiares, imobiliárias e incorporadoras (indício de imóveis), empresas rurais (indício de terras), transferência de bens a familiares, empresas recém-criadas.
- Capital social ≠ valor de mercado: use como PROXY, sempre com ressalva.
- Seja CONSERVADOR: distinga FATO (dado ou web confirmado) de INDÍCIO. NUNCA invente bens específicos (imóvel X, veículo Y, conta Z) que não estejam comprovados.
- Oriente PRÓXIMOS PASSOS investigativos concretos.`;

const SCHEMA_PATRIMONIAL = {
  type: 'object',
  additionalProperties: false,
  required: ['perfil', 'base_estimada', 'ativos_indicados', 'sinais', 'passos', 'ressalva'],
  properties: {
    perfil: { type: 'string', description: 'Perfil patrimonial do alvo em 2-4 frases: porte, natureza das participações, se aparenta ser operacional ou veículo patrimonial (holding).' },
    base_estimada: { type: 'string', description: 'Frase sobre a base patrimonial societária estimada (capital consolidado), com a devida ressalva de que capital ≠ valor de mercado.' },
    ativos_indicados: {
      type: 'array',
      description: 'Tipos de BEM/ATIVO indicados pelos dados (indícios, não confirmados): Participações societárias; Imóveis (se há imobiliárias/incorporadoras/adm. de bens); Terras rurais (se há empresas agropecuárias); Ativos financeiros; etc.',
      items: { type: 'object', additionalProperties: false, required: ['tipo', 'indicio'], properties: { tipo: { type: 'string' }, indicio: { type: 'string' } } },
    },
    sinais: {
      type: 'array',
      description: '2 a 6 sinais de atenção: indícios de BLINDAGEM patrimonial e/ou SITUAÇÃO FINANCEIRA pública (dívida, execução, protesto, recuperação judicial). Cada um com nível de confiança.',
      items: { type: 'object', additionalProperties: false, required: ['tipo', 'texto', 'confianca'], properties: { tipo: { type: 'string', enum: ['blindagem', 'inadimplencia', 'risco', 'info'] }, texto: { type: 'string' }, confianca: CONFIANCA } },
    },
    passos: { type: 'array', description: '3 a 6 próximos passos investigativos concretos recomendados ao advogado (ex.: pedir SISBAJUD/RENAJUD por ordem judicial, buscar matrículas em cartórios, consultar protestos no CENPROT, DataJud/CNJ).', items: { type: 'string' } },
    ressalva: { type: 'string', description: 'Limitações: capital social ≠ valor de mercado; imóveis, veículos, contas e ativos financeiros exigem fontes pagas ou ordem judicial.' },
  },
};

/**
 * ANÁLISE PATRIMONIAL do alvo (JSON estruturado). Distinta da análise de grupo:
 * foca no que o ALVO possui + sinais de inadimplência/blindagem (via web).
 * @param {{grupo:object, empresas:object[], rede:object[]}} dados
 */
export async function analisePatrimonial(dados) {
  const contexto = JSON.stringify(resumirGrupo(dados), null, 2);
  const origemDoc = String(dados.grupo?.documento_origem || '').replace(/\D/g, '');
  const alvo = dados.empresas?.find((e) => String(e.cnpj).startsWith(origemDoc.slice(0, 8)))?.razao_social || origemDoc;

  const resp = await client().messages.create({
    model: MODEL_ANALISE,
    max_tokens: 6000,
    thinking: { type: 'adaptive' },
    tools: [WEB_SEARCH_TOOL],
    output_config: { format: { type: 'json_schema', schema: SCHEMA_PATRIMONIAL } },
    system: SYSTEM_PATRIMONIAL,
    messages: [
      {
        role: 'user',
        content:
          `ALVO da investigação patrimonial: ${alvo} (CNPJ ${origemDoc})\n` +
          `Dados societários do alvo (base da Receita):\n${contexto}\n\n` +
          'Produza um RELATÓRIO PATRIMONIAL DO ALVO (não um mapa de grupo).\n' +
          '1) Trace o perfil patrimonial e a base societária estimada.\n' +
          '2) Aponte os TIPOS DE BEM indicados pelo portfólio (participações; imóveis se há imobiliárias/incorporadoras/adm. de bens; terras se há empresas agro; ativos financeiros; etc.).\n' +
          '3) PESQUISE NA WEB sinais públicos de situação financeira do alvo e dos sócios: execução fiscal, dívida ativa (PGFN), protestos, recuperação judicial/falência, penhoras, ações de cobrança, notícias de inadimplência.\n' +
          '4) Avalie indícios de BLINDAGEM PATRIMONIAL.\n' +
          '5) Recomende PRÓXIMOS PASSOS investigativos concretos.\n' +
          'Seja conservador: indício ≠ fato; não invente bens específicos. Preencha a ressalva sobre limitações.',
      },
    ],
  });
  return parseJson(resp.content);
}

// Schema da avaliação rápida do grupo (cabeçalho do resultado).
const SCHEMA_AVALIACAO = {
  type: 'object',
  additionalProperties: false,
  required: ['situacao', 'nome', 'confianca', 'evidencias'],
  properties: {
    situacao: { type: 'string', enum: ['consolidado', 'nao_identificado'] },
    nome: { type: 'string', description: 'Nome público do grupo se "consolidado" (confirmado na web); VAZIO se "nao_identificado"' },
    confianca: { type: 'string', enum: ['alta', 'media', 'baixa'] },
    evidencias: {
      type: 'array',
      description: '1 a 3 evidências curtas que sustentam a conclusão',
      items: { type: 'string' },
    },
  },
};

/**
 * AVALIAÇÃO do grupo (para o cabeçalho): determina UMA das 3 situações —
 * grupo consolidado (com nome oficial), grupo sem denominação pública, ou
 * vínculos inconclusivos. NUNCA inventa nome. Sempre com confiança + evidências.
 * @param {{grupo:object, empresas:object[], rede:object[]}} dados
 * @returns {Promise<{situacao:string, nome:string, confianca:string, evidencias:string[]}>}
 */
export async function avaliarGrupo(dados) {
  const contexto = JSON.stringify(resumirGrupo(dados), null, 2);
  const resp = await client().messages.create({
    model: MODEL_RAPIDO,
    max_tokens: 1500,
    tools: [WEB_SEARCH_TOOL],
    output_config: { format: { type: 'json_schema', schema: SCHEMA_AVALIACAO } },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content:
          `Dados do grupo (JSON):\n${contexto}\n\n` +
          'PESQUISE NA WEB pelo NOME da empresa pesquisada + "grupo econômico" ' +
          `(ex.: "${resumirGrupo(dados).grupo.empresa_pesquisada ?? ''} grupo econômico"). ` +
          'Existe um grupo econômico reconhecido publicamente controlando essa empresa? ' +
          'Se a web CONFIRMAR → "consolidado" + nome público. Se NÃO confirmar → "nao_identificado" com nome VAZIO ' +
          '(não invente nem derive nome). O campo "nome" deve conter APENAS o nome curto do grupo ' +
          '(ex.: "Grupo Edson Queiroz"), nunca uma frase. Informe confiança e 1-3 evidências (incluindo o que achou ou não na web).',
      },
    ],
  });
  const av = parseJson(resp.content);
  if (av && typeof av === 'object') av.nome = av.situacao === 'consolidado' ? limparNome(av.nome) : '';
  return av;
}

// Schema UNIFICADO: identifica o grupo (nome/confiança) E aponta falsos positivos
// numa única passada de web search — usado pela tela de consulta.
const SCHEMA_RESOLVER = {
  type: 'object',
  additionalProperties: false,
  required: ['situacao', 'nome', 'confianca', 'evidencias', 'rejeitados', 'empresas_conhecidas'],
  properties: {
    situacao: { type: 'string', enum: ['consolidado', 'nao_identificado'] },
    nome: { type: 'string', description: 'Nome público curto do grupo se "consolidado" (ex.: "Grupo J&F"); VAZIO se "nao_identificado"' },
    confianca: CONFIANCA,
    evidencias: { type: 'array', description: '1 a 3 evidências curtas', items: { type: 'string' } },
    rejeitados: {
      type: 'array',
      description: 'CNPJs (só dígitos) da lista que CLARAMENTE não pertencem ao grupo. Na dúvida, NÃO inclua.',
      items: { type: 'string' },
    },
    empresas_conhecidas: {
      type: 'array',
      description: 'Se "consolidado": 5 a 15 principais empresas/marcas do grupo conhecidas PUBLICAMENTE (nomes curtos, ex.: "BEES", "Zé Delivery", "Brahma"). Serve para complementar o que a base societária não liga. VAZIO se "nao_identificado".',
      items: { type: 'string' },
    },
  },
};

/**
 * RESOLVE o grupo em UMA passada: (1) identifica o grupo econômico público na web
 * e (2) — já sabendo o grupo — aponta os falsos positivos da teia. Substitui as
 * chamadas separadas de avaliarGrupo + filtrarFalsosPositivos na tela de consulta.
 * @param {{grupo:object, empresas:object[], rede:object[]}} dados
 * @returns {Promise<{situacao:string,nome:string,confianca:string,evidencias:string[],rejeitados:string[]}>}
 */
export async function resolverGrupoIA(dados) {
  const resumo = resumirGrupo(dados);
  const origemDoc = String(dados.grupo?.documento_origem || '').replace(/\D/g, '');
  const maeDoc = String(dados.grupo?.cnpj_mae || '').replace(/\D/g, '');
  const todas = (dados.empresas || []).map((e) => ({
    cnpj: e.cnpj,
    razao_social: e.razao_social,
    capital_social: Number(e.capital_social ?? 0),
    eh_mae: !!e.is_cnpj_mae,
  }));
  // Limita a lista (top por capital) p/ não afogar o modelo em teias grandes;
  // garante que a empresa pesquisada e a holding estejam sempre presentes.
  const lista = todas.slice().sort((a, b) => b.capital_social - a.capital_social).slice(0, 80);
  for (const doc of [origemDoc, maeDoc]) {
    if (doc && !lista.some((x) => x.cnpj === doc)) {
      const f = todas.find((x) => x.cnpj === doc);
      if (f) lista.push(f);
    }
  }

  const holding = resumo.grupo.holding_razao_social || '';
  // Marcas/empresas mais relevantes da teia (maior capital) = âncoras de busca.
  const ancoras = [...(dados.empresas || [])]
    .sort((a, b) => (Number(b.capital_social ?? 0)) - (Number(a.capital_social ?? 0)))
    .slice(0, 6).map((e) => e.razao_social).filter(Boolean);

  const tentar = async (avisoExtra = '') => client().messages.create({
    model: MODEL_RESOLVER, // Sonnet por padrão; backstop compensa a variância
    max_tokens: 2500,
    thinking: { type: 'adaptive' },
    tools: [WEB_SEARCH_TOOL],
    output_config: { format: { type: 'json_schema', schema: SCHEMA_RESOLVER } },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content:
          avisoExtra +
          `Empresa pesquisada: ${resumo.grupo.empresa_pesquisada ?? origemDoc} (CNPJ ${origemDoc})\n` +
          `Holding controladora identificada nos dados: ${holding || '(não definida)'}\n` +
          `Empresas encontradas na teia societária (JSON):\n${JSON.stringify(lista, null, 2)}\n\n` +
          'PASSO 1 — IDENTIFICAÇÃO DO GRUPO (web, seja MINUCIOSO: faça 4-6 buscas). Pesquise por VÁRIOS ângulos, não só a empresa pesquisada:\n' +
          `  • "${resumo.grupo.empresa_pesquisada ?? ''}" grupo econômico / de quem é / controladora\n` +
          (holding ? `  • "${holding}" grupo / família controladora\n` : '') +
          (ancoras.length ? `  • pelas principais empresas da lista: ${ancoras.map((a) => `"${a}"`).join(', ')} (marcas conhecidas revelam o grupo)\n` : '') +
          'IMPORTANTE: reconhecer um grupo econômico público NÃO é especulação. Se a web indicar de forma consistente que a empresa, ' +
          'a holding, a FAMÍLIA controladora ou as marcas da lista pertencem a um grupo conhecido (ex.: Grupo Edson Queiroz, Grupo Cosan, ' +
          'Grupo J&F), classifique "consolidado" e informe o NOME CURTO do grupo.\n' +
          'REGRA DA EMPRESA-LÍDER (muito importante — é o padrão da maioria dos grupos brasileiros): o grupo geralmente leva o NOME da sua ' +
          'empresa líder. Se a EMPRESA PESQUISADA ou a HOLDING é a líder/principal de um grupo com o MESMO nome (confirmável na web), ' +
          'ISSO JÁ É um grupo econômico consolidado — classifique "consolidado" com esse nome. Exs.: "M. Dias Branco S.A." → Grupo M. Dias ' +
          'Branco (dona de Piraquê, Vitarella, Adria, Finna); "Gerdau S.A." → Grupo Gerdau; "WEG S.A." → Grupo WEG; "Votorantim" → Grupo ' +
          'Votorantim; "Randon" → Grupo Randon. Uma empresa que É A LÍDER de um grupo NUNCA deve ser "nao_identificado".\n' +
          'Só use "nao_identificado" (nome VAZIO) quando a empresa for uma companhia de capital PULVERIZADO, sem um controlador/família/grupo ' +
          'definido (ex.: Lojas Renner, Raia Drogasil), OU quando, mesmo após as buscas, não houver grupo público reconhecível. Nunca invente nome sem base pública.\n' +
          'PASSO 2 — DEPURAÇÃO (já sabendo o grupo): em "rejeitados", liste os CNPJs que claramente NÃO pertencem ao grupo:\n' +
          '  (a) empresas de OUTRO grupo econômico conhecido; ou\n' +
          '  (b) negócios pessoais/de consumo de um executivo, de ramo alheio ao do grupo (ex.: butique, agência de viagens, ' +
          'clínica, restaurante, imobiliária pessoal isolada).\n' +
          'MANTENHA holdings, participações, e empresas do(s) mesmo(s) setor(es) do grupo. Na dúvida entre manter e remover, MANTENHA. ' +
          'NUNCA rejeite a empresa pesquisada nem a holding (eh_mae=true).\n' +
          'PASSO 3 — EMPRESAS CONHECIDAS: se "consolidado", preencha "empresas_conhecidas" com 5-15 principais empresas/marcas do grupo ' +
          'conhecidas PUBLICAMENTE (nomes curtos). Isso complementa a base societária, que costuma ter lacunas em grupos grandes ' +
          '(ex.: para o Grupo Ambev: "BEES", "Zé Delivery", "Brahma", "Skol", "Antarctica", "Guaraná Antarctica", "Bohemia"). VAZIO se "nao_identificado".\n' +
          'Informe confiança e 2-3 evidências (incluindo o que a web mostrou).',
      },
    ],
  });

  const normalizar = (resp) => {
    const r = parseJson(resp.content) || {};
    r.situacao = r.situacao === 'consolidado' ? 'consolidado' : 'nao_identificado';
    r.nome = r.situacao === 'consolidado' ? limparNome(r.nome) : '';
    r.confianca = ['alta', 'media', 'baixa'].includes(r.confianca) ? r.confianca : 'media';
    r.evidencias = Array.isArray(r.evidencias) ? r.evidencias : [];
    // Sanidade: só dígitos, 14 chars, nunca a pesquisada nem a holding.
    r.rejeitados = Array.isArray(r.rejeitados)
      ? [...new Set(r.rejeitados.map((c) => String(c).replace(/\D/g, '')))]
          .filter((c) => c.length === 14 && c !== origemDoc && c !== maeDoc)
      : [];
    r.empresas_conhecidas = (r.situacao === 'consolidado' && Array.isArray(r.empresas_conhecidas))
      ? [...new Set(r.empresas_conhecidas.map((s) => String(s).trim()).filter(Boolean))].slice(0, 15)
      : [];
    return r;
  };

  let r = normalizar(await tentar());
  // BACKSTOP anti-variância: a busca web do modelo às vezes falha num caso óbvio
  // (empresa-líder homônima → "nao_identificado"). Uma 2ª tentativa com aviso
  // reforçado resolve quase sempre; se ambas negarem, aí sim é "não identificado".
  if (r.situacao === 'nao_identificado') {
    const aviso =
      'ATENÇÃO (2ª verificação): uma análise anterior respondeu "nao_identificado" para este caso. ' +
      'Antes de repetir essa resposta, REFAÇA as buscas com atenção especial à REGRA DA EMPRESA-LÍDER: ' +
      'se a empresa pesquisada ou a holding É a líder de um grupo homônimo (ex.: "M DIAS BRANCO S.A." → ' +
      'Grupo M. Dias Branco), a resposta correta é "consolidado". Só mantenha "nao_identificado" se ' +
      'realmente não houver grupo público reconhecível.\n\n';
    const r2 = normalizar(await tentar(aviso));
    if (r2.situacao === 'consolidado') r = r2;
  }
  return r;
}

// Schema do filtro de falsos positivos
const SCHEMA_FILTRO = {
  type: 'object',
  additionalProperties: false,
  required: ['rejeitados'],
  properties: {
    rejeitados: {
      type: 'array',
      description: 'Lista estrita de CNPJs (como strings, sem pontuação) de empresas que NÃO pertencem ao grupo econômico principal.',
      items: { type: 'string' }
    }
  }
};

/**
 * FILTRA falsos positivos (empresas de outros grupos ou negócios pessoais de executivos)
 * enviando uma lista compacta para a IA avaliar.
 * @param {{grupo:object, empresas:object[]}} dados
 * @returns {Promise<string[]>} Array de CNPJs rejeitados.
 */
export async function filtrarFalsosPositivos(dados) {
  const origemDoc = String(dados.grupo?.documento_origem || '').replace(/\D/g, '');
  const pesquisada = dados.empresas?.find((e) => e.cnpj === origemDoc);
  
  // Enviamos uma lista altamente compacta para caber no contexto, mesmo com 150 empresas.
  const lista = (dados.empresas || []).map(e => ({
    cnpj: e.cnpj,
    razao_social: e.razao_social,
    capital_social: Number(e.capital_social ?? 0)
  }));

  const resp = await client().messages.create({
    model: MODEL_RAPIDO,
    max_tokens: 1500,
    tools: [WEB_SEARCH_TOOL],
    output_config: { format: { type: 'json_schema', schema: SCHEMA_FILTRO } },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content:
          `Empresa pesquisada na raiz: ${pesquisada?.razao_social || origemDoc} (CNPJ: ${origemDoc})\n` +
          `Lista de empresas encontradas na teia societária (JSON):\n${JSON.stringify(lista, null, 2)}\n\n` +
          'A varredura de sócios frequentemente traz "falsos positivos": empresas que possuem sócios ' +
          'em comum (ex: joint-ventures, ou diretores que têm negócios próprios), mas que NÃO pertencem ' +
          'ao mesmo grupo econômico da matriz.\n\n' +
          'Sua tarefa de DUE DILIGENCE:\n' +
          '1) Identifique qual é o grupo econômico principal da empresa raiz (Pesquise na web se necessário).\n' +
          '2) Varra a lista inteira de empresas acima.\n' +
          '3) Seja AGRESSIVO ao identificar falsos positivos. Se a empresa tem nomes que remetem a OUTROS grandes grupos (como "JEREISSATI", "TV NORTE", etc) ou se remetem a pequenos negócios de executivos (como "BOUTIQUE", "VIAGENS", "CLINICA", "CORRETORA", "PARTICIPACOES LTDA" menores que não fazem sentido com o ramo principal), ELA DEVE SER REJEITADA.\n' +
          '4) Devolva o CNPJ (exatamente como está na lista, sem formatação) de TODAS as empresas rejeitadas dentro do array "rejeitados".'
      },
    ],
  });
  
  const res = parseJson(resp.content);
  return res?.rejeitados || [];
}
