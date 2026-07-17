# BuscaGrupo — Resumo rápido

Ferramenta que, a partir de **um CNPJ**, descobre o **grupo econômico** por trás da
empresa: a holding controladora, as empresas ligadas, os sócios e o nome do grupo.

## De onde vêm os dados
- **Base de Dados Aberta do CNPJ da Receita Federal** (empresas + sócios do país
  inteiro), carregada localmente num banco de dados — é a fonte de tudo que é
  estrutural (empresas, sócios, capital, vínculos).
- **Inteligência Artificial (Claude) com pesquisa na web** — confirma o nome do
  grupo e monta a análise. Só nomeia o grupo se houver **confirmação pública**;
  não inventa.

## Como funciona a pesquisa (em 4 passos)
1. Você digita um **CNPJ**.
2. O sistema percorre a **teia societária**: parte da empresa, olha os sócios e,
   pela **busca reversa** (dado um sócio, quais outras empresas ele tem), vai
   descobrindo as empresas ligadas — o que forma o grupo.
3. Elege a **holding controladora** ("CNPJ Mãe") por um cálculo que pondera capital,
   antiguidade, tipo de empresa (holding) e centralidade na rede.
4. A **IA pesquisa na web** para confirmar o nome do grupo e gerar uma **análise
   aprofundada** (setores, principais empresas, história, controle) — sempre com
   nível de confiança e evidências.

## O que aparece na tela
Empresa consultada + dados cadastrais, holding controladora, nome do grupo
(verificado na web), métricas do grupo, todas as empresas, a rede de sócios e uma
análise da IA sobre o grupo. Tem ainda **Pesquisa Patrimonial** (bens e empresas
em nome de alguém, para cobranças/investigações).

## Em uma frase
> Junta a base oficial da Receita (para os vínculos reais) com IA + pesquisa na web
> (para reconhecer e descrever o grupo), entregando o mapa do grupo econômico a
> partir de um único CNPJ.
