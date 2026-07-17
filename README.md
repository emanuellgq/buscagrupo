# BuscaGrupo — Descoberta e Mapeamento de Grupos Econômicos

Sistema que, a partir de um **CPF ou CNPJ**, realiza uma **varredura profunda (deep search)**
na teia societária brasileira para mapear o **grupo econômico**: sócios, empresas vinculadas
e inferência do **"CNPJ Mãe"** (holding / controladora / matriz).

---

## 1. Arquitetura Macro e Fluxo de Dados

```
                         ┌──────────────────────────────────────────────┐
                         │                 FRONT-END                     │
                         │            React + Vite (SPA)                 │
                         │  - Form de busca (CPF/CNPJ)                    │
                         │  - Visualização do grupo (grafo / lista)      │
                         └───────────────┬──────────────────────────────┘
                                         │ HTTPS / REST (JSON)
                                         ▼
        ┌────────────────────────────────────────────────────────────────────┐
        │                       BACK-END (Node.js / Express)                   │
        │  Azure App Service  ──ou──  Azure Functions (HTTP + Queue Trigger)   │
        │                                                                      │
        │  ┌──────────────┐   ┌────────────────────┐   ┌───────────────────┐  │
        │  │ Routes/API   │──▶│ DeepSearchService   │──▶│ CnpjMaeService    │  │
        │  │ /grupo/:doc  │   │ (BFS recursivo +     │   │ (algoritmo de     │  │
        │  └──────────────┘   │  controle de ciclos) │   │  inferência)      │  │
        │                     └─────────┬───────────┘   └───────────────────┘  │
        │                               │                                      │
        │                     ┌─────────▼───────────┐   ┌───────────────────┐  │
        │                     │ CnpjClient          │   │ GrupoRepository   │  │
        │                     │ (rate limit + retry │   │ (persistência     │  │
        │                     │  + cache + circuit) │   │  PostgreSQL)      │  │
        │                     └─────────┬───────────┘   └─────────┬─────────┘  │
        └───────────────────────────────┼─────────────────────────┼───────────┘
                                         │                         │
                         ┌───────────────▼──────┐        ┌─────────▼──────────┐
                         │  APIs externas QSA   │        │ PostgreSQL(AzureDB)│
                         │  ReceitaWS / BrasilAPI│       │  empresa / socio / │
                         │  CNPJ.ws / CasaDados  │        │  participacao /    │
                         └──────────────────────┘        │  grupo + VIEWS     │
                                                          └─────────┬──────────┘
                                                                    │
                                                          ┌─────────▼──────────┐
                                                          │  Power BI (DAX)    │
                                                          │  via VIEWS vw_*     │
                                                          └────────────────────┘
```

### Fluxo de execução (passo a passo)

1. Usuário informa um **CNPJ/CPF** no front-end → `POST /api/grupo/buscar`.
2. O back-end inicia um **job de deep search** (BFS):
   - Camada 0: consulta cadastral do documento raiz na API externa.
   - Extrai o **QSA** (Quadro de Sócios e Administradores).
   - Para cada sócio (PF/PJ) ainda **não visitado**, agenda a próxima camada
     respeitando o **limite de profundidade** e o **rate limit** da API.
   - Para sócios **PJ**, busca os dados cadastrais; para sócios **PF**, faz a
     **busca reversa** (de quais outras empresas a pessoa participa).
3. Cada entidade/relacionamento é **persistido no PostgreSQL** de forma idempotente
   (UPSERT por documento).
4. Ao final, o `CnpjMaeService` **infere o CNPJ Mãe** do grupo (ver §4).
5. O grupo consolidado é devolvido ao front e fica disponível em **VIEWS**
   para consumo em Power BI.

---

## 2. Melhores APIs de QSA (recomendação)

| API | QSA | Busca reversa (sócio → empresas) | Rate limit (free) | Observação |
|-----|:---:|:---:|---|---|
| **BrasilAPI** (`/cnpj/v1`) | ✅ | ❌ | generoso, sem chave | Espelha a base da Receita; ótima como fonte primária estável. |
| **CNPJ.ws** | ✅ | ⚠️ (plano pago) | 3 req/min (free) | Dados ricos; plano comercial libera volume e busca avançada. |
| **ReceitaWS** | ✅ | ❌ | 3 req/min (free) | Popular, mas instável sob carga; use só como *fallback*. |
| **Casa dos Dados / CNPJá** | ✅ | ✅ | pago | **Único caminho confiável** para reverse-lookup CPF→empresas via REST. |
| **Base aberta da Receita Federal** (dumps CSV) | ✅ | ✅ | ilimitado (local) | **Recomendado para produção**: importe os arquivos `Socios`/`Empresas`/`Estabelecimentos` para o PostgreSQL e faça a teia 100% local — sem rate limit e com reverse-lookup nativo. |

> **Recomendação de estabilidade:** use **BrasilAPI como fonte primária** (cadastral + QSA)
> com **CNPJ.ws como fallback**, e a **base aberta da Receita carregada no PostgreSQL** para a
> busca reversa por CPF (que as APIs REST gratuitas não oferecem). O cliente
> (`CnpjClient`) já implementa *failover* entre provedores, cache e retry com backoff.

---

## 3. Estrutura do repositório

```
BuscaGrupo/
├── README.md                 ← este arquivo (arquitetura)
├── docker-compose.yml        ← PostgreSQL local para desenvolvimento
├── db/
│   └── schema.sql            ← DDL: tabelas + índices + VIEWS para Power BI
├── backend/
│   ├── .env.example
│   ├── package.json
│   └── src/
│       ├── server.js                  ← bootstrap Express
│       ├── config/db.js               ← pool de conexões PostgreSQL
│       ├── clients/CnpjClient.js      ← integração + rate limit + retry + failover
│       ├── services/DeepSearchService.js  ← **busca recursiva (teia societária)**
│       ├── services/CnpjMaeService.js     ← **algoritmo do CNPJ Mãe**
│       ├── repositories/GrupoRepository.js← persistência idempotente
│       ├── utils/RateLimiter.js       ← limitador de requisições (token bucket)
│       ├── utils/documento.js         ← normalização/validação CPF-CNPJ
│       └── routes/grupo.routes.js     ← endpoints REST
└── frontend/
    ├── package.json
    ├── vite.config.js
    └── src/
        ├── main.jsx
        ├── api.js
        └── components/
            ├── BuscaGrupoForm.jsx     ← **formulário de busca**
            └── GrupoEconomico.jsx     ← **renderização do grupo**
```

---

## 4. Algoritmo do "CNPJ Mãe" (resumo)

A holding/controladora é inferida por um **score ponderado** (ver `CnpjMaeService.js`):

1. **CNAE de holding** (`64.62-0/00` — holdings de instituições não-financeiras,
   `64.63-8/00`, `64.61-1/00`) → peso alto.
2. **Maior capital social** do grupo → normalizado e ponderado.
3. **Empresa mais antiga** (menor `data_abertura`) → peso médio.
4. **Centralidade societária** — entidade que aparece como **sócia de mais membros**
   do grupo (grau de saída no grafo) → peso alto.
5. **Matriz vs. filial** (ordem `0001` no CNPJ) → desempate.

A empresa com maior score recebe a flag `is_cnpj_mae = 1` no grupo.

---

## 5. Deploy no Azure (resumo)

- **Back-end:** Azure **App Service** (Node 20) para a API síncrona + Azure
  **Functions (Queue Trigger)** para processar deep searches longas de forma assíncrona,
  evitando timeout HTTP. Fila no **Azure Storage Queue** / **Service Bus**.
- **Banco:** **Azure Database for PostgreSQL — Flexible Server** (com VIEWS expostas ao Power BI
  via *Gateway* ou conexão direta).
- **Segredos:** **Azure Key Vault** (chaves das APIs, string de conexão).
- **Front:** **Azure Static Web Apps** (build Vite) com proxy para a API.
- **Observabilidade:** **Application Insights** (latência das APIs externas, rate-limit hits).

Veja `backend/.env.example` para as variáveis necessárias.
