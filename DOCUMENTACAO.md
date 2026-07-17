# BuscaGrupo — Documentação do Projeto

> Plataforma de inteligência societária que, a partir de **um CNPJ**, descobre e
> mapeia o **grupo econômico** ao qual a empresa pertence: a holding controladora
> ("CNPJ Mãe"), as empresas vinculadas, os sócios e o nome de mercado do grupo
> (confirmado por pesquisa na web + IA).
>
> Desenvolvido para **Santiago Advogados Associados**.
> Autor: Emanuel Quintela.

---

## Sumário

1. [O que é e para que serve](#1-o-que-é-e-para-que-serve)
2. [Como foi o processo de criação](#2-como-foi-o-processo-de-criação)
3. [Arquitetura geral](#3-arquitetura-geral)
4. [Como funciona a pesquisa (passo a passo)](#4-como-funciona-a-pesquisa-passo-a-passo)
5. [O algoritmo do "CNPJ Mãe"](#5-o-algoritmo-do-cnpj-mãe)
6. [A camada de Inteligência Artificial](#6-a-camada-de-inteligência-artificial)
7. [Confiança e relevância (no front)](#7-confiança-e-relevância-no-front)
8. [Funcionalidades da interface](#8-funcionalidades-da-interface)
9. [Segurança e acesso](#9-segurança-e-acesso)
10. [Hospedagem e deploy](#10-hospedagem-e-deploy)
11. [Limitações e próximos passos](#11-limitações-e-próximos-passos)
12. [Glossário](#12-glossário)

---

## 1. O que é e para que serve

Descobrir a que **grupo econômico** uma empresa pertence normalmente exige
cruzar, à mão, dezenas de quadros societários (QSA), seguir sócios pessoa
jurídica até as holdings e reconhecer a "marca" do grupo. O BuscaGrupo
automatiza esse trabalho investigativo.

**Casos de uso no escritório:**
- Due diligence e conhecimento do cliente / da parte contrária.
- **Pesquisa patrimonial**: localizar empresas e participações em nome de um
  devedor para cobranças, execuções, inventários e partilhas — evitando a
  ocultação de patrimônio.
- Investigação de conflitos de interesse e de partes relacionadas.

O usuário digita um **CNPJ** e recebe, em segundos, o desenho do grupo:
controladora, empresas ligadas, sócios recorrentes e o nome do grupo.

---

## 2. Como foi o processo de criação

O projeto evoluiu em ondas, cada uma resolvendo um gargalo concreto:

**a) Prova de conceito — de onde vêm os dados.**
A primeira pergunta foi *"existe uma API que faça a busca reversa (sócio →
empresas)?"*. A resposta é **não** para fontes públicas/gratuitas: APIs como a
BrasilAPI/ReceitaWS respondem *empresa → sócios*, mas não o caminho inverso, que
é justamente o que revela o grupo. A decisão foi **carregar localmente a Base de
Dados Aberta do CNPJ da Receita Federal** (dezenas de milhões de linhas de
sócios e empresas) num **PostgreSQL**. Isso deu busca reversa real, QSA completo
e ausência de rate limit.

**b) O motor da teia societária.**
Com a base carregada, construiu-se a **busca em largura (BFS)** que parte do
CNPJ e caminha pelos vínculos societários, camada a camada, montando o grafo do
grupo. Primeiro caso validado: **M. Dias Branco** descoberto a partir da Piraquê.

**c) Inferência da controladora.**
Como não existe um campo "controladora" na base, criou-se um **score ponderado**
(CNAE de holding, capital, antiguidade, centralidade no grafo, matriz) para
eleger o **CNPJ Mãe**.

**d) Camada de IA para o "nome do grupo".**
A base diz *quais* empresas se ligam, mas não que aquilo "é o Grupo Cosan". Para
isso entrou a **Claude** com **pesquisa na web**: ela confirma o nome de mercado
do grupo. Regra de ouro adotada após testes (ex.: Comgás → Cosan): **a IA nunca
inventa** — só nomeia o grupo se houver **confirmação na web**; caso contrário,
mostra apenas a holding.

**e) Redesenho do front (o que se vê hoje).**
Interface premium em React, orientada a um **design system de variáveis CSS**
(que habilitou o **tema claro/escuro**), com navegação em Página Inicial →
Pesquisa (Visão geral, Empresas, Rede societária) → Ferramentas (Pesquisa
Patrimonial, Salvos) → Configurações. Recursos de produtividade: histórico,
favoritos, compartilhar por link, exportar PDF, login e responsividade mobile.

**f) Hospedagem com banco local.**
Como o banco (a base da Receita) precisa ficar na máquina, o acesso público é
feito por um **túnel Cloudflare**, servindo app + API pela mesma origem.

Ao longo do caminho, decisões foram calibradas por testes reais com CNPJs do
escritório (M. Dias Branco, BSPAR/BSCash, Cosan/Comgás), ajustando o modelo de
IA (fixado no **Sonnet 5** para a avaliação rápida) e as heurísticas de score e
relevância.

---

## 3. Arquitetura geral

```
┌─────────────────────────────────────────────────────────────┐
│  NAVEGADOR (React + Vite)                                    │
│  Sidebar · Topbar · Home · Resultado · Patrimonial · Config │
└───────────────┬─────────────────────────────────────────────┘
                │  HTTP (mesma origem)
┌───────────────▼─────────────────────────────────────────────┐
│  BACK-END (Node.js + Express)  :3001                         │
│  /api/grupo/buscar   → DeepSearchService (BFS na teia)       │
│  /api/grupo/:id/nome → ExplicacaoService (IA + web search)   │
│  /api/login · /api/change-password                           │
│  serve o front (frontend/dist) na mesma origem               │
└──────┬───────────────────────────────┬──────────────────────┘
       │                                │
┌──────▼───────────┐          ┌─────────▼──────────────────────┐
│ PostgreSQL 18    │          │  API da Claude (Anthropic)     │
│ Base aberta RF   │          │  Opus 4.8 (análise completa)   │
│ rf_socio ~27,8M  │          │  Sonnet 5  (nome do grupo)     │
│ rf_empresa ~60M  │          │  web_search (confirma o nome)  │
└──────────────────┘          └────────────────────────────────┘
       ▲
       │ acesso público via  Cloudflare Tunnel (URL trycloudflare)
```

**Stack:**
- **Front-end:** React 18, Vite 5, `lucide-react` (ícones), fonte Inter. Todo o
  visual é dirigido por **variáveis CSS**, o que torna o tema escuro uma simples
  troca de valores (`html[data-theme='dark']`).
- **Back-end:** Node.js + Express. Serve também o build do front (origem única).
- **Banco:** PostgreSQL 18 com a Base de Dados Aberta do CNPJ da Receita.
- **IA:** SDK `@anthropic-ai/sdk` (Claude), com ferramenta de **web search**.
- **Deploy:** `cloudflared` (túnel efêmero) mantendo o banco na máquina local.

**Principais arquivos do back-end:**

| Arquivo | Papel |
|---|---|
| `routes/grupo.routes.js` | Rotas REST do grupo. |
| `services/DeepSearchService.js` | **Motor da teia** (BFS na base da Receita). |
| `services/CnpjMaeService.js` | **Score** que elege a controladora. |
| `services/ExplicacaoService.js` | IA: nome do grupo, análise, Q&A + web search. |
| `repositories/GrupoRepository.js` | Acesso ao banco (empresas, sócios, participações). |
| `server.js` | Bootstrap Express, login e troca de senha. |

---

## 4. Como funciona a pesquisa (passo a passo)

O coração do sistema é o **DeepSearchService**. Quando o usuário busca um CNPJ,
acontece o seguinte:

1. **Validação.** O documento é limpo (só dígitos) e validado como CNPJ. A
   pesquisa é **exclusivamente por CNPJ** (a busca por CPF foi removida da
   interface).

2. **Registro da busca.** Cria-se um `grupo` e um `busca_log` (auditoria: origem,
   profundidade, status, nós visitados).

3. **Escolha do motor.**
   - Se a **base da Receita está carregada** → **modo principal** (teia completa).
   - Senão → **fallback via API** (mapeia só a empresa-raiz + seu QSA, sem
     expandir o grupo).

4. **Busca em largura (BFS) pela teia societária** *(modo principal)*.
   Trabalha-se com o **CNPJ base** (os 8 primeiros dígitos). Uma fila processa os
   nós por camadas e um conjunto `visitados` **quebra ciclos**:

   Para cada empresa retirada da fila:
   - **a)** Lê o cadastral local (razão social, capital) e **persiste** a empresa
     no grupo.
   - **b)** Lê o **QSA** (sócios) da empresa, com documento e qualificação, e
     grava cada sócio + a participação.
   - **c)** **Expande** cada sócio (até o limite de profundidade):
     - Sócio **PJ** → entra na fila o **CNPJ base** dele (sobe na cadeia rumo à
       holding).
     - Sócio **PF/estrangeiro** → faz a **busca reversa**: procura **outras
       empresas dessa mesma pessoa** e adiciona à fila (é isso que revela irmãs e
       coligadas do grupo). **Guarda anti-ruído (veracidade):** se a pessoa é
       sócia de mais que `EXPANDIR_SOCIO_MAX_EMPRESAS` empresas (padrão **60**),
       ela é tratada como *hub* — um contador/advogado/administrador de massa,
       não um elo de grupo. O vínculo é registrado, mas **não se expande por ela**,
       evitando puxar dezenas de empresas alheias para dentro do grupo.

   Dois limites protegem o desempenho: **profundidade máxima**
   (`DEEP_SEARCH_MAX_DEPTH`, padrão 1) e **número máximo de nós**
   (`DEEP_SEARCH_MAX_NODES`, padrão 200).

5. **Inferência da controladora.** Com o grupo montado, roda o
   [algoritmo do CNPJ Mãe](#5-o-algoritmo-do-cnpj-mãe) e consolida-se o grupo
   (marca-se a holding e guardam-se os scores).

6. **Retorno.** O back-end devolve `{ grupo, empresas, rede }` — a empresa
   pesquisada, a controladora, as empresas ligadas e os vínculos (sócio →
   empresa).

7. **Nome do grupo (assíncrono, na tela).** O front chama a IA para **confirmar o
   nome de mercado** do grupo (ver seção 6). Enquanto isso, mostra a holding.

> **Por que a base local é essencial:** o passo **4c** (busca reversa: *sócio →
> empresas*) é o que materializa o grupo econômico e **não existe** em APIs
> públicas gratuitas. É a razão de o banco precisar ficar na máquina.

---

## 5. O algoritmo do "CNPJ Mãe"

Não há campo oficial de "controladora". O `CnpjMaeService` infere a holding por
um **score ponderado** de sinais independentes; a empresa de maior score recebe a
flag `is_cnpj_mae`:

| Sinal | Peso | Intuição |
|---|---:|---|
| **CNAE de holding** (64.6x não-financeira) | 0,35 | Sinal mais forte de que a empresa existe para controlar outras. |
| **Capital social** (normalizado) | 0,25 | Holdings concentram capital. |
| **Antiguidade** (mais antiga = 1) | 0,15 | A controladora costuma ser anterior às controladas. |
| **Centralidade** no grafo | 0,20 | De quantas **outras** empresas do grupo ela é sócia. |
| **Matriz** (estabelecimento 0001) | 0,05 | Critério de desempate. |

Capital, antiguidade e centralidade são normalizados (0–1) dentro do grupo; CNAE
e matriz são binários. O score final é a soma ponderada. Os pesos ficam num único
objeto de configuração, fáceis de calibrar.

---

## 6. A camada de Inteligência Artificial

A base diz *quem se liga a quem*; a IA responde *"que grupo é esse?"*. Usa-se a
**Claude** (Anthropic), em duas frentes:

- **Avaliação do nome (roda em toda busca):** modelo **Sonnet 5**
  (`ANTHROPIC_MODEL_RAPIDO`) — rápido e econômico. Recebe um **resumo** do grupo
  (controladora + principais empresas/vínculos) e usa **pesquisa na web**
  (`web_search`) para **confirmar o nome de mercado**. A estratégia que funcionou
  em casos difíceis é pesquisar por *"&lt;nome da empresa&gt; grupo econômico"*,
  porque a cadeia dentro da base nem sempre chega até a holding de topo
  (ex.: Comgás, cuja controladora real — Cosan — está acima da profundidade dos
  dados locais).

- **Análise completa (sob demanda):** modelo **Opus 4.8** (`ANTHROPIC_MODEL`) —
  o mais capaz. O **foco é INTEIRAMENTE o grupo econômico** (a empresa pesquisada
  é só o ponto de entrada, já detalhada no topo da tela). A IA pesquisa na web o
  **perfil público do grupo** (história, família/controladora, setores, marcas) e
  produz uma leitura aprofundada e estruturada: *Sobre o grupo* (resumo rico),
  *Setores de atuação*, *Controladora* + evidências, *Principais empresas/marcas*,
  *Métricas-chave*, *Insights* e *Conclusão* — cada conclusão com nível de
  confiança. Na tela, o progresso da geração tem **etapas com durações realistas**
  (a busca na web é a mais demorada) em vez de tempos uniformes.

**Anti-alucinação (regras de projeto):**
- O *system prompt* prende a IA aos **dados fornecidos**.
- A IA **não inventa** nome de grupo: só nomeia se houver **confirmação na web**;
  sem isso, a tela mostra **apenas a holding**.
- Uma função `limparNome` normaliza a saída para um rótulo curto (ex.:
  *"Grupo Edson Queiroz"*), mesmo que o modelo responda uma frase.

O envio à IA é **compactado** (apenas o CNPJ Mãe, agregados e as principais
empresas/vínculos) para controlar custo e manter o foco.

---

## 7. Confiança e relevância (no front)

Duas métricas ajudam o usuário a ler o resultado:

- **Confiança por empresa:** calculada a partir dos **sócios recorrentes** — quão
  fortemente cada empresa se conecta ao núcleo do grupo. Há um **filtro de
  confiança** na tela de Empresas para separar o núcleo do grupo de vínculos
  periféricos.

- **Relevância:** combina o **log do capital social** com a **centralidade**
  (sócios recorrentes compartilhados). Antes o valor ficava sempre travado em
  ~13%; com a fórmula atual, distribui-se de forma útil (ex.: 100% / 96% / 76% /
  32% / 13%), destacando quem realmente comanda o grupo.

A **rede societária** é apresentada de forma **colapsável por sócio**, para
navegar grupos grandes sem poluição visual.

---

## 8. Funcionalidades da interface

**Navegação (barra lateral) — entrada de busca única, sem duplicidade:**
- **Página Inicial** — é o **único ponto de pesquisa**: o hero com o campo de
  busca em destaque, mais consultas recentes, salvos e atalho para a Pesquisa
  Patrimonial. (Removidos o campo de busca duplicado que ficava na sidebar e o
  item "Pesquisar grupo", que repetiam essa mesma função.)
- **Ferramentas** — *Pesquisa Patrimonial*, *Salvos*.
- **Configurações**.
- **`Ctrl + K`** leva à Página Inicial e foca o campo de busca de qualquer tela.

**Abas do resultado (estilo navegador).** Após uma pesquisa, aparecem abaixo do
header três abas — **Visão geral / Empresas / Rede societária** — que trocam o
conteúdo sem sair da tela (as duas últimas trazem a contagem: nº de empresas e de
vínculos). As abas só existem quando há um resultado carregado. O **breadcrumb do
topo** também é dinâmico conforme a área aberta.

**Produtividade:**
- **Histórico** de consultas (com o nome da **empresa pesquisada**).
- **Salvos (favoritos)** — botão *Salvar* no topo + tela dedicada.
- **Compartilhar** — copia um link `?cnpj=...` que reabre a mesma consulta.
- **Exportar PDF** — via impressão do navegador.
- **Ctrl + K** foca a busca.
- **Responsividade mobile** — a barra lateral vira gaveta (drawer).

**Pesquisa Patrimonial (funcional):** ferramenta investigativa para localizar
bens, direitos, empresas e ativos em nome de pessoas físicas/jurídicas. A **fase
de busca inicial** está implementada e roda de verdade: informa-se um CNPJ e a
ferramenta gera um **relatório patrimonial** a partir da Base de Dados Aberta do
CNPJ — alvo, nº de empresas/participações, **capital social consolidado**,
holding controladora, lista de bens societários (com o capital de cada empresa) e
as **pessoas físicas ligadas** (titulares em potencial de bens pessoais). Um botão
leva ao mapa societário completo.

A **fase de constrição (judicial)** — SISBAJUD (bloqueio de valores), RENAJUD
(veículos) e SNIPER (cruzamento de dados) — é apresentada como o passo seguinte,
mas **não é integrável por uma aplicação privada**: são sistemas restritos ao
Poder Judiciário, acessíveis apenas mediante **ordem judicial** e **sem API
pública**. Por isso ficam documentados no relatório, não automatizados. Imóveis
(cartórios), veículos (Detran) e protestos dependem de certidões/fontes
adicionais — roadmap.

**Configurações:**
- **Tema** claro ↔ escuro (persistido; o logo troca para a versão branca no
  escuro, e o tema é aplicado antes da renderização para não "piscar").
- **Trocar senha** (senha atual + nova + confirmação).

---

## 9. Segurança e acesso

- **Login** (tela dedicada). Usuários-base ficam na variável de ambiente
  `APP_USERS` (JSON). O login devolve um **token de sessão assinado** e a sessão
  fica em `localStorage`.
- **Proteção por token (HMAC).** Todas as rotas de dados (`/api/grupo/*`) e a
  troca de senha exigem `Authorization: Bearer <token>`. O token é
  `payload.assinatura` em base64url, assinado com **HMAC-SHA256** (segredo
  `AUTH_SECRET` do `.env`), com validade (`AUTH_TTL_HORAS`, padrão 12h). A
  verificação usa comparação **timing-safe** e checa a expiração. Token ausente,
  adulterado ou expirado → **401**; no front, o interceptor derruba a sessão e
  volta à tela de login.
- **Troca de senha** (`POST /api/change-password`): protegida por token, usa
  **sempre o usuário do token** (não é possível alterar a senha de outro). Valida
  a senha atual e **persiste a nova** num arquivo de override
  (`data/auth-override.json`), já que variáveis de ambiente não podem ser
  reescritas em tempo de execução.
- **Rate limiting** (janela fixa, em memória, sem dependências —
  `utils/rateLimit.js`). Tetos configuráveis por `.env`:
  - **Login** — 12 tentativas / 5 min **por IP** (`RL_LOGIN`), contém brute force.
    Atrás do túnel, o IP real vem em `CF-Connecting-IP`.
  - **Troca de senha** — 8 / 10 min **por usuário** (`RL_SENHA`).
  - **Rotas de dados** (`/api/grupo/*`) — 120 / min **por usuário** (`RL_GRUPO`).
  - **Busca** (pesada: BFS + IA) — 20 / min **por usuário** (`RL_BUSCAR`).
  - Estouro → **429** com `Retry-After` e cabeçalhos `X-RateLimit-*`.

---

## 10. Hospedagem e deploy

O banco (a base da Receita) precisa ficar **local**. Por isso o acesso público é
feito por um **túnel Cloudflare** (`cloudflared`, *quick tunnel*), que expõe uma
URL efêmera `*.trycloudflare.com` apontando para o Express na porta 3001 — que
serve **tanto a API quanto o front** (origem única).

**Passos típicos de atualização:**
1. `cd frontend && npm run build` (gera `frontend/dist`).
2. Reiniciar o back-end (`node src/server.js` em `backend/`).
3. O túnel serve automaticamente o novo build.

Variáveis relevantes (`backend/.env`): `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`,
`ANTHROPIC_MODEL_RAPIDO`, `APP_USERS`, `DEEP_SEARCH_MAX_DEPTH`,
`DEEP_SEARCH_MAX_NODES`, conexão do Postgres.

---

## 11. Limitações e próximos passos

- **Profundidade padrão = 1 camada.** Cadeias muito longas (holding de topo várias
  camadas acima) podem não ser totalmente percorridas pela base; a IA + web search
  cobrem parte desses casos ao confirmar o nome do grupo.
- **Estabelecimentos — enriquecimento sob demanda.** ✅ A base local não carregou
  os Estabelecimentos, então CNAE/UF/município/situação/data nascem nulos. Foi
  implementado um enriquecimento via API (BrasilAPI, `POST /api/grupo/:id/
  enriquecer`) que roda **em background** após a busca e completa esses campos
  para a **empresa consultada** e a **holding** — exibidos como chips de dados
  cadastrais na Visão geral e na localização dos cards de Empresas. Evolução:
  estender a todas as empresas do grupo (fila respeitando o rate limit externo)
  ou carregar o arquivo de Estabelecimentos na base.
- **Proteção de API.** ✅ Concluída — rotas de dados exigem token HMAC e há
  **rate limiting** por usuário/IP (login, troca de senha, dados e busca).
  Evoluções possíveis: refresh token, revogação de token e store distribuído
  (Redis) caso rode em múltiplas instâncias.
- **Pesquisa Patrimonial — expansão.** Integrar imóveis (cartórios), veículos
  (Detran/Renavam), ativos financeiros e protestos (as fontes públicas/oficiais
  disponíveis; os sistemas judiciais SISBAJUD/RENAJUD/SNIPER permanecem restritos
  ao Judiciário).
- **Escalonamento.** Para grupos muito grandes, mover a varredura para um
  processamento assíncrono (fila + job), retornando o resultado sob consulta.

---

## 12. Glossário

- **QSA** — Quadro de Sócios e Administradores de uma empresa.
- **CNPJ base** — os 8 primeiros dígitos do CNPJ (identificam a empresa,
  independentemente do estabelecimento).
- **CNPJ Mãe** — nome interno para a **holding controladora** inferida do grupo.
- **BFS** — *Breadth-First Search*, busca em largura; percorre o grafo por camadas.
- **Busca reversa** — dado um sócio, descobrir **todas** as empresas dele (o
  contrário do que APIs públicas oferecem).
- **Base de Dados Aberta do CNPJ** — dados públicos da Receita Federal com
  empresas, sócios e estabelecimentos de todo o país.

---

*Documento gerado para registro técnico do BuscaGrupo — Santiago Advogados.*
