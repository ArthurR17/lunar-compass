# ETAPA 5 — PONTO CUSTOMIZADO (QUALQUER COORDENADA; TERRENO REAL NA CALOTA POLAR SUL)

## Papéis
Estou participando do NASA Space Apps Challenge 2026 (hackathon de 14–15/11/2026), desafio "Lunar Landing Site Navigator". Vamos construir a solução em etapas.
- EU sou o dono do produto: decido o que a solução é, como ela parece, como se comporta, o que entra no escopo e como será apresentada.
- VOCÊ é o responsável técnico: decide stack, arquitetura, fontes de dados, bibliotecas, hospedagem e implementação, sem pedir minha aprovação. Só me informe, em linguagem simples, quando algo técnico afetar o produto (prazo, limitação, risco).

## Briefing do desafio (resumo)
Missões ao polo sul da Lua enfrentam condições extremas de iluminação e comunicação. Existem ferramentas para obter posições do Sol e da Terra em sítios candidatos, mas suas interfaces complicadas dificultam a avaliação eficiente. OBJETIVO: app intuitivo que permita a planejadores, educadores e público geral comparar rapidamente locais e datas de pouso, visualizando Sol e Terra em relação ao horizonte, para avaliar energia e janelas de comunicação direta com a Terra. O desafio cita explicitamente "lista curada + coordenadas customizadas" e "topografia LOLA para horizonte realista; sem atmosfera, horizonte = terreno + curvatura". Recursos oficiais: Quickmap https://quickmap.lroc.asu.edu/ · Moon Trek https://trek.nasa.gov/moon/ · JPL Horizons https://ssd.jpl.nasa.gov/horizons/. Critérios de julgamento assumidos: impacto, criatividade, validade, apresentação, relevância. Pitch oficial: 30 segundos.

## ESTADO ATUAL DO PROJETO
Leia ANTES de começar: `docs/PLANO.md`, `docs/DECISOES.md`, `docs/PLANO_ETAPAS.md` (seção "Etapa 5 — Ponto customizado"), `docs/FONTES.md`, `README.md` e os relatórios `docs/etapas/etapa-1` a `etapa-4-relatorio.md`.

O que já existe em `D:\NasaSpaceApps` (git, ramo `main`):
- **Projeto** Vite + TypeScript + Vitest, sem framework de interface (HTML + CSS + Canvas 2D). `npm test` (201 testes passando), `npm run dev`, `npm run build`, `npm run report`.
- **Dados no navegador** (0,55 MB): `public/data/ephemeris.json` (Sol/Terra de hora em hora, 2026-11-14 a 2027-12-15, JPL Horizons) e `public/data/sites.json` (8 sites com fonte, altitude e horizonte real: 720 direções, uma a cada 0,5°).
- **Motor** `src/engine` (importe de `src/engine/index.ts`; não altere sem me avisar):
  - `createEngine({ ephemeris, sites, observerHeightM })` só conhece os sites recebidos na criação; todas as funções recebem `siteId`.
  - `topocentric`, `interpolateEphemeris`, `horizonAt` funcionam para qualquer latitude/longitude. Um site é `SiteData` com `horizon: { source, approximate, azStepDeg, elevDeg[] }`; `source: 'LOLA'` significa terreno real, qualquer outro valor deve aparecer na tela como aproximado.
  - Critério único de nascer/pôr: centro do disco acima do terreno, observador a 2 m.
- **Tela** (`index.html`, `src/main.ts`, `src/styles.css`, `src/ui/*`): janela do céu, mini-bússola, contadores, linha do tempo, comparação de dois cenários ("Compare sites"), "Delay mission", seletor de site com globo desenhado + lista.
- **Preparação já feita para esta etapa:**
  - `src/app/scenarios.ts`: `createSiteRegistry(sites)` com `resolve(id)`, `all()` e `add(site)`; cenários e comparação carregam o site completo; `encodeLink`/`decodeLink` para o endereço (`?site=&t=&vs=&dt=&days=`).
  - `src/main.ts`: função única `resolveSite`; `pickPoint(latDeg, lonDeg)` recebe a latitude e a longitude do clique no globo (hoje seleciona um site listado a até 0,6°, senão mostra "no listed site at this point").
  - `src/app/globe.ts`: `unprojectGlobe` devolve latitude/longitude sob um ponto da tela.
  - `src/app/windowCache.ts`: janelas de visibilidade por site, calculadas uma vez (cerca de 60–130 ms por site); os contadores e os resumos consultam esse cache. **Nunca chame `engine.countdown`, `nextEvent`, `windows` ou `summarize` a cada quadro.**
  - `src/app/loadData.ts` carrega os dados e cria o motor; `src/app/clock.ts` trava o tempo dentro dos dados.
  - `scripts/lib/horizon-math.mjs` (testado): projeção polar do LOLA, caminhada sobre o terreno e ângulo de elevação com a curvatura; `scripts/build-horizon.mjs` gerou os horizontes dos 8 sites com LOLA de 80 m (até 80°S) e 120 m (até 75°S), até 450 km, observador a 2 m.
- **O que NÃO está pronto:** a lista de sites, os pinos do globo e o menu "Site B" são montados uma vez na abertura; o motor é criado uma vez com os 8 sites; o link só aceita ids do catálogo.
- **Terreno bruto**: `data-raw/lola/ldem_80s_80m.img` e `ldem_75s_120m.img` (232 MB, fora do git, só no meu computador). Não vão para o navegador.
- Disco quase cheio (C: ~6 GB livres). Fora do git: `data-raw/`, `node_modules/`, `.npm-cache/`, `dist/`, `.claude/`, `.agents/`, `skills-lock.json`.
- Não verificado ao vivo nas Etapas 3 e 4: animação contínua e quadros por segundo (o painel do navegador ficou oculto). Custo por quadro medido: abaixo de 2 ms.

Orçamento total do projeto: ~10–15 h. **Esta etapa: ~3 h.**

## Perguntas de produto ANTES de construir (uma rodada só, com AskUserQuestion, 2–4 perguntas, opções claras e a recomendada marcada; diga custo e risco em linguagem simples)
1. **Como o usuário informa o ponto:** digitando latitude e longitude, clicando no globo, ou os dois; e quantos pontos customizados podem existir ao mesmo tempo.
2. **Como o ponto aparece e é rotulado:** nome ("Custom point"), rótulo "geometric only" no nível 1 e o rótulo do nível 2; onde fica o aviso de que o nível 1 não considera o terreno.
3. **Tamanho e precisão do terreno reduzido (nível 2):** traga os números de erro e de tamanho de 2 ou 3 opções de resolução, medidos contra os 8 sites, e recomende uma.
4. No máximo mais uma dúvida que realmente bloqueie. Não pergunte sobre stack, bibliotecas ou arquitetura.

## Objetivos da etapa
1. **Nível 1 — qualquer ponto da Lua, horizonte plano.** O usuário informa (ou clica) uma coordenada e o app mostra Sol e Terra, contadores, linha do tempo, comparação e atraso como para qualquer site. O horizonte é a linha de nível (terreno não considerado) e a tela diz isso claramente com o rótulo **"geometric only"** em todos os lugares onde o site aparece (título, lista, rótulos A/B, link). Validar latitude −90 a 90 e longitude em qualquer convenção razoável (0–360 ou −180–180), com mensagem que diga como corrigir.
2. **Nível 2 — terreno real dentro da calota polar sul (latitude ≤ −75°).**
   - Gerar, a partir do LOLA já baixado, um **modelo de terreno reduzido** para o navegador (script em `scripts/`, documentado em `docs/FONTES.md`). Tamanho: o total de dados do navegador deve continuar abaixo de ~10 MB.
   - **Carregar só quando o usuário abrir o modo de ponto customizado**, com progresso visível e possibilidade de continuar usando o app enquanto carrega.
   - **Calcular o horizonte num Web Worker**, com progresso, sem travar a animação.
   - **Validar contra os 8 sites** que já têm horizonte LOLA de 80 m: comparar o perfil do modelo reduzido com o perfil guardado e, principalmente, o efeito no que o usuário vê (horas de Sol e de Terra numa missão de 14 dias, instantes de nascer/pôr). Registrar erro médio e máximo no relatório e mostrar na tela um aviso honesto do nível de precisão ("reduced terrain model").
   - Fora da calota, ou se o modelo falhar ao carregar, cair para o nível 1 com o rótulo correspondente.
3. **Integração**: ponto customizado selecionável como site A ou B, presente na lista, no globo (pino próprio), no menu "Site B" e no **link** (o endereço deve guardar a coordenada, não um id).
4. **Honestidade**: nunca apresentar um ponto customizado como se tivesse a mesma confiança dos 8 sites; nada de coordenadas inventadas; a matemática do horizonte reaproveitada deve continuar coberta por testes.
5. Manter desempenho e não alterar os números dos 8 sites do catálogo.

## Regras
- Não implemente nesta etapa: chave Explorer/Planner e balões "Why?" (Etapa 6).
- **Ponto de corte:** se o nível 2 não estiver validado em ~2 h, entregue só o nível 1 bem rotulado e documente o nível 2 como pendência, me avisando.
- Não altere `src/engine` sem me avisar; se precisar (por exemplo, para o motor aceitar um site novo), faça com teste que falha primeiro e explique o motivo.
- Limites de dados: navegador abaixo de ~10 MB no total; downloads novos só se indispensáveis e abaixo de ~1 GB no total do projeto (hoje 232 MB); confira o espaço em disco antes.
- Trave tudo dentro de `engine.coverage`.
- Use as skills `frontend-design` (antes de desenhar), `web-design-guidelines` (revisão ao fim), `test-driven-development` e `systematic-debugging`. Não instale skills por conta própria.
- Decida a stack sem me consultar; informe só impactos de produto. Commits por marco. Não commite `.claude/`, `.agents/` nem `skills-lock.json` sem eu pedir.
- Antes de dizer que está pronto, rode `npm test` e `npm run build` e registre os resultados no relatório.
- Todo texto para mim em português do Brasil, sem jargão.

## Critérios de "pronto"
- Informar uma coordenada qualquer (por exemplo um local Apollo no equador) mostra Sol e Terra com o rótulo "geometric only"; os valores batem com `topocentric` do motor em pelo menos 3 pontos conferidos por você (e, se possível, com o JPL Horizons em 1 deles).
- Dentro da calota polar sul, o ponto ganha horizonte real calculado no navegador, com progresso, sem travar a tela; o erro contra os 8 sites está medido e registrado.
- O ponto customizado funciona em "Compare sites", em "Delay mission" e num link copiado e reaberto.
- Entradas inválidas são recusadas com mensagem clara.
- `npm test` e `npm run build` passam; nenhum erro no console do navegador.
- Você abriu a tela, usou cada controle novo e me disse em linguagem simples o que verificou e o que não conseguiu verificar.

## Entregáveis
- Ponto customizado (nível 1 e, se validado, nível 2) funcionando, commitado.
- `docs/etapas/etapa-5-relatorio.md`, `docs/PLANO_ETAPAS.md` atualizado, `docs/DECISOES.md` com as respostas desta etapa, `docs/FONTES.md` e `README.md` atualizados, `docs/prompts/etapa-6.md`.

## REGRA DE ENCERRAMENTO (vale para esta etapa e deve ser copiada integralmente para todo prompt de etapa que você gerar)
Quando a etapa estiver concluída e eu a tiver aprovado:
1. Escreva docs/etapas/etapa-5-relatorio.md com: o que foi feito, arquivos criados/alterados (use git status/diff quando houver repositório), decisões tomadas, desvios do plano, pendências e bugs conhecidos, e como rodar/testar o resultado.
2. Atualize docs/PLANO_ETAPAS.md: marque a etapa como concluída e ajuste as próximas com base no que realmente aconteceu.
3. Gere docs/prompts/etapa-6.md: um prompt COMPLETO e autossuficiente, no mesmo formato deste (papéis, briefing resumido do desafio, ESTADO ATUAL do projeto descrito a partir do que você realmente fez e dos arquivos reais, objetivos da etapa, regras, critérios de "pronto", entregáveis e esta mesma REGRA DE ENCERRAMENTO com N atualizado). Deve apontar para docs/PLANO.md, docs/DECISOES.md e os relatórios anteriores em vez de repetir tudo.
4. Mostre o prompt gerado no chat dentro de um bloco de código para eu copiar, diga em 2 linhas o que eu devo ver/testar nesta etapa e PARE. Não comece a próxima etapa.
Nas etapas com código: valide o que construiu (rode, teste, abra) antes de dizer que está pronto, e me diga em linguagem simples o que verifiquei.
