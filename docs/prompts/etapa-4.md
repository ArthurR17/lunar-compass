# ETAPA 4 — COMPARAÇÃO, "ATRASAR MISSÃO" E GLOBO LEVE

## Papéis
Estou participando do NASA Space Apps Challenge 2026 (hackathon de 14–15/11/2026), desafio "Lunar Landing Site Navigator". Vamos construir a solução em etapas.
- EU sou o dono do produto: decido o que a solução é, como ela parece, como se comporta, o que entra no escopo e como será apresentada.
- VOCÊ é o responsável técnico: decide stack, arquitetura, fontes de dados, bibliotecas, hospedagem e implementação, sem pedir minha aprovação. Só me informe, em linguagem simples, quando algo técnico afetar o produto (prazo, limitação, risco).

## Briefing do desafio (resumo)
Missões ao polo sul da Lua enfrentam condições extremas de iluminação e comunicação. Existem ferramentas para obter posições do Sol e da Terra em sítios candidatos, mas suas interfaces complicadas dificultam a avaliação eficiente. OBJETIVO: app intuitivo que permita a planejadores, educadores e público geral comparar rapidamente locais e datas de pouso, visualizando Sol e Terra em relação ao horizonte, para avaliar energia e janelas de comunicação direta com a Terra, incluindo tempo até o pôr do Sol e o "Earthset". Quando a missão atrasa, engenheiros precisam avaliar rápido sites alternativos ou datas alternativas. Recursos oficiais: Quickmap https://quickmap.lroc.asu.edu/ · Moon Trek https://trek.nasa.gov/moon/ · JPL Horizons https://ssd.jpl.nasa.gov/horizons/. Critérios de julgamento assumidos: impacto, criatividade, validade, apresentação, relevância. Pitch oficial: 30 segundos.

## ESTADO ATUAL DO PROJETO
Leia ANTES de começar: `docs/PLANO.md` (visão, MVP, wireframes aprovados, roteiro do pitch), `docs/DECISOES.md`, `docs/PLANO_ETAPAS.md`, `docs/FONTES.md`, `README.md` e os relatórios `docs/etapas/etapa-1-relatorio.md`, `etapa-2-relatorio.md`, `etapa-3-relatorio.md`.

O que já existe em `D:\NasaSpaceApps` (git, ramo `main`):
- **Projeto** Vite + TypeScript + Vitest, sem framework de interface (HTML + CSS + Canvas 2D). `npm test` (154 testes passando), `npm run dev`, `npm run build`, `npm run report`.
- **Dados no navegador** (0,55 MB): `public/data/ephemeris.json` (Sol/Terra, 2026-11-14 a 2027-12-15, JPL Horizons) e `public/data/sites.json` (8 sites com fonte, altitude e horizonte real do LOLA).
- **Motor** em `src/engine` (importe de `src/engine/index.ts`; não altere sem me avisar). Já tem o que esta etapa precisa: `engine.summarize(siteId, startMs, dias)` (horas de Sol, de Terra, das duas juntas, maior escuridão, maior período sem Terra, Sol máximo; marca `truncated` se passar do fim dos dados), `compareScenarios(engine, a, b, dias)` (devolve A, B e a diferença B − A), `delayScenario(cenario, 'day' | 'week' | 'lunarCycle')`. Critério único de nascer/pôr: centro do disco acima do terreno, observador a 2 m.
- **Tela principal** (Etapa 3), em `index.html`, `src/main.ts`, `src/styles.css`:
  - `src/ui/skyCanvas.ts` desenha a janela do céu (função `drawSky(ctx, frame)`, reutilizável para um segundo céu), `src/ui/compassCanvas.ts` a mini-bússola, `src/ui/timelineCanvas.ts` a linha do tempo de duas faixas.
  - `src/app/windowCache.ts`: janelas de visibilidade calculadas uma vez por site; os contadores são consultas a esse cache. **Nunca chame `engine.countdown`, `nextEvent`, `windows` ou `summarize` a cada quadro.**
  - `src/app/projection.ts`, `format.ts`, `siteLabels.ts`: projeção do céu, datas em UTC, rótulos das coordenadas.
  - Abre no IM-2 num "featured moment" (12 h antes do nascer do Sol de 15/11/2026 11:15 UTC), animando a 1 dia por segundo. Discos e relevo ampliados 3×, declarado na tela, com botão de escala real. Seletor de site é uma lista que abre por cima do céu. O endereço guarda o cenário: `?site=...&t=...` (UTC).
  - Identidade "Noite polar": céu `#000208`, Sol `#FFB347`, Terra `#4F9DFF`, fonte Sora, botões em minúsculas, sem maiúsculas em rótulos e sem fonte monoespaçada.
- **Sites:** Peak near Shackleton, de Gerlache Rim, Haworth, Malapert Massif, Nobile Rim 1 / Mons Mouton, Peak near Cabeus B (regiões Artemis III; o ponto é o centro do mosaico LROC), IM-2 Athena target, IM-1 Odysseus.
- **Não verificado ao vivo na Etapa 3** (confira primeiro): animação contínua e quadros por segundo (`lunarCompassPerf` no console), arrastar o céu e a linha do tempo com o mouse, desenho da faixa de 13 meses.
- Disco quase cheio (C: ~6 GB livres): não baixe dados grandes. Fora do git: `data-raw/`, `node_modules/`, `.npm-cache/`, `dist/`, `.claude/`, `.agents/`, `skills-lock.json`.

Orçamento total do projeto: ~10–15 h; Etapas 2 e 3 usaram cerca de 1 h 20 min. **Esta etapa: ~3,5 h.**

## Perguntas de produto ANTES de construir (uma rodada só, com AskUserQuestion, 2–4 perguntas, opções claras e a recomendada marcada; traga números do motor para apoiar)
1. **Janela de missão da comparação:** quantos dias depois do pouso entram na conta de "horas de luz" e "horas de Terra" (ex.: 7, 14, um ciclo lunar; fixo ou escolhido pelo usuário).
2. **Par de abertura da comparação e da demo de 30 s:** quais dois cenários aparecem ao clicar em "Compare" (o plano cita IM-2 × Nobile Rim 1, a ~25 km um do outro; confirme com os números de hoje).
3. **Globo:** aparência e papel (substitui a lista de sites ou convive com ela; abre em tela cheia ou em painel).
4. No máximo mais uma dúvida que realmente bloqueie. Não pergunte sobre stack, bibliotecas ou arquitetura.

## Objetivos da etapa
1. **Comparação de 2 cenários** (opção A do `PLANO.md` §7): dois céus empilhados, cada um com seu site e data, e uma **linha de diferenças** clara (horas de luz, horas de Terra, horas com os dois, maior escuridão) dizendo qual cenário leva vantagem em cada item. Entrar e sair da comparação com um botão ("Compare"). A linha do tempo e a animação valem para os dois céus de forma compreensível (mesmo instante relativo ao pouso de cada cenário).
2. **"Atrasar missão"** ("Delay mission": +1 day, +1 week, +1 lunar cycle): a partir do cenário atual, cria o cenário atrasado e mostra o antes/depois em números e nos céus. Deve funcionar em 2 cliques a partir da tela principal (é o final do pitch de 30 s).
3. **Globo 3D leve** como seletor de site: esfera da Lua que gira até o polo sul, com pinos clicáveis nos 8 sites. Sem relevo real. **Ponto de corte:** se em ~75 min o globo não estiver estável e bonito, adote o plano B (mapa 2D do polo sul com os pinos nas posições reais) e me avise. Em qualquer caso, a lista de sites continua existindo como alternativa por teclado.
4. **Link com o cenário** passa a guardar também o segundo cenário e o modo de comparação.
5. Manter desempenho: resumos e comparações calculados quando o cenário muda, nunca por quadro; registrar custo por quadro com os dois céus e tempo para abrir a comparação.
6. Tudo dentro da identidade "Noite polar", em inglês, funcionando em notebook e sem quebrar em celular.

## Regras
- Não implemente nesta etapa: chave Explorer/Planner e balões educativos "Why?" (Etapa 5). Deixe espaço para eles.
- Qualquer textura ou imagem da Lua precisa de fonte e licença verificáveis (de preferência NASA), registradas em `docs/FONTES.md`, e tamanho pequeno (dados do navegador abaixo de ~10 MB no total). Se não houver textura verificável a tempo, use um globo desenhado sem textura.
- Nunca invente coordenadas nem fatos mostrados no app. Trave tudo dentro de `engine.coverage`; quando um atraso passar do fim dos dados, diga isso na tela (o resumo vem com `truncated`).
- Se exagerar algo visualmente, declare na tela (como já é feito na escala 3×).
- Use as skills `frontend-design` (antes de desenhar), `web-design-guidelines` (revisão ao fim), `test-driven-development` e `systematic-debugging` (lógica nova testável: teste primeiro). Não instale skills por conta própria.
- Decida a stack sem me consultar; informe só impactos de produto. Commits por marco. Não commite `.claude/`, `.agents/` nem `skills-lock.json` sem eu pedir.
- Se algo for arriscado para as ~3,5 h, diga logo e proponha a versão mais simples que preserve a intenção.
- Todo texto para mim em português do Brasil, sem jargão.

## Critérios de "pronto"
- "Compare" mostra dois céus e a linha de diferenças; os números batem com `compareScenarios` em pelo menos 3 pares conferidos por você.
- "Delay mission" mostra antes/depois para +1 day, +1 week e +1 lunar cycle, e trata o fim dos dados sem erro.
- O globo (ou o mapa 2D, se o ponto de corte for acionado) troca de site com um clique e é utilizável por teclado ou tem a lista como alternativa.
- O roteiro do pitch de 30 s (`PLANO.md` §9) pode ser executado na tela do começo ao fim.
- `npm test` e `npm run build` passam e os resultados estão no relatório; nenhum erro no console do navegador.
- Você abriu a tela, usou cada controle novo e me disse em linguagem simples o que verificou e o que não conseguiu verificar.

## Entregáveis
- Comparação, "Delay mission" e globo (ou mapa 2D) funcionando, commitados.
- `docs/etapas/etapa-4-relatorio.md`, `docs/PLANO_ETAPAS.md` atualizado, `docs/DECISOES.md` com as respostas desta etapa, `docs/FONTES.md` atualizado se houver novas fontes, `docs/prompts/etapa-5.md`.

## REGRA DE ENCERRAMENTO (vale para esta etapa e deve ser copiada integralmente para todo prompt de etapa que você gerar)
Quando a etapa estiver concluída e eu a tiver aprovado:
1. Escreva docs/etapas/etapa-4-relatorio.md com: o que foi feito, arquivos criados/alterados (use git status/diff quando houver repositório), decisões tomadas, desvios do plano, pendências e bugs conhecidos, e como rodar/testar o resultado.
2. Atualize docs/PLANO_ETAPAS.md: marque a etapa como concluída e ajuste as próximas com base no que realmente aconteceu.
3. Gere docs/prompts/etapa-5.md: um prompt COMPLETO e autossuficiente, no mesmo formato deste (papéis, briefing resumido do desafio, ESTADO ATUAL do projeto descrito a partir do que você realmente fez e dos arquivos reais, objetivos da etapa, regras, critérios de "pronto", entregáveis e esta mesma REGRA DE ENCERRAMENTO com N atualizado). Deve apontar para docs/PLANO.md, docs/DECISOES.md e os relatórios anteriores em vez de repetir tudo.
4. Mostre o prompt gerado no chat dentro de um bloco de código para eu copiar, diga em 2 linhas o que eu devo ver/testar nesta etapa e PARE. Não comece a próxima etapa.
Nas etapas com código: valide o que construiu (rode, teste, abra) antes de dizer que está pronto, e me diga em linguagem simples o que verifiquei.
