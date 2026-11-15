# Relatório — Etapa 4: Comparação, "Delay mission" e globo

Concluída e aprovada em 2026-11-14.

## O que foi feito
1. **Conferência ao vivo da tela da Etapa 3** (pedida antes de construir): arrastar o céu com o mouse muda a direção do olhar e passa para o modo manual; arrastar a linha do tempo move o tempo e pausa; a faixa "All 13 months" abre e responde a cliques (um clique perto do fim levou a 5 Nov 2027). **Não foi possível medir** a animação contínua nem os quadros por segundo: o painel do navegador ficou oculto e, nesse estado, o navegador não desenha quadros (0 quadros em 15 s).
2. **Rodada de perguntas de produto** (3 respostas em `docs/DECISOES.md`): missão de 14 dias por padrão com opção de 7 dias e 1 ciclo lunar; "Compare" abre o site atual contra Nobile Rim 1; globo desenhado em painel, com a lista ao lado.
3. **Comparação de 2 cenários**: dois céus empilhados (A em cima, B embaixo), rótulos A/B com site e instante de pouso, tabela de diferenças (Sunlight, Earth in view, Sun and Earth together, Longest darkness) com o melhor valor sublinhado e a diferença B − A colorida, e uma frase-resumo. Botões de duração da missão e menu "Site B". A linha do tempo ganha quatro faixas (A Sol, A Terra, B Sol, B Terra) e a janela de missão sombreada.
4. **"Delay mission"**: +1 day, +1 week, +1 lunar cycle. Um clique abre a comparação do mesmo site com o pouso atrasado; clicar de novo fecha. Quando o atraso passa do fim dos dados, B é segurado em 15 Dec 2027 e a tela avisa.
5. **Seletor de site com globo**: esfera desenhada (sem foto), sombreada pelo lado iluminado no instante da tela, que gira até o polo sul e aproxima até a calota polar; um pino (botão real) por site; lista ao lado. Um clique devolve latitude e longitude (`pickPoint`): seleciona o site se cair a até 0,6° de um pino, senão mostra as coordenadas.
6. **Sites dinâmicos (preparação)**: registro único de sites (`createSiteRegistry` / `resolveSite`), cenários com o site completo, link com o segundo cenário.
7. **Relógio da animação** refeito com teste: não aceita passo negativo e trava o tempo dentro dos dados a cada quadro.
8. **README** reescrito; "About the data" cita e liga Quickmap, Moon Trek e JPL Horizons; `docs/FONTES.md` com a seção de elementos visuais.

## Arquivos criados / alterados (git, desde o fim da Etapa 3)
Criados: `src/app/scenarios.ts`, `src/app/globe.ts`, `src/app/clock.ts`, `src/app/loadData.ts`, `src/ui/globeCanvas.ts`, `tests/app/scenarios.test.ts`, `tests/app/globe.test.ts`, `tests/app/clock.test.ts`, este relatório, `docs/prompts/etapa-5.md`.
Alterados: `src/main.ts` (reescrito em torno de cenários), `src/ui/timelineCanvas.ts` (faixas genéricas e janela de missão), `src/ui/skyCanvas.ts` (indicadores fora da área do título), `index.html`, `src/styles.css`, `README.md`, `docs/DECISOES.md`, `docs/FONTES.md`, `docs/PLANO_ETAPAS.md`.
`src/engine` não foi alterado.

## Resultados de teste e build (fechamento)
- `npm test`: **201 testes passando** em 10 arquivos.
- `npm run build`: **compila**; `dist/` com 664 KB (dados incluídos).
- Console do navegador: sem erros da versão atual. (Apareceram erros de "tempo fora dos dados" de uma versão anterior, causados pelo defeito descrito abaixo e já corrigido.)

## Números conferidos
- **IM-2 contra Nobile Rim 1**, pouso 15 Nov 2026 11:15 UTC, 14 dias: Sol 336 h contra 116 h (−220 h); Terra 336 contra 327 (−9); os dois juntos 336 contra 116; maior escuridão 0 contra 158 h. Frase na tela: "B gets 220 h less sunlight than A in the 14 days after landing."
- **Atraso no IM-2** (14 dias): +1 dia 336 → 336 h de Sol; **+1 semana 336 → 198 h de Sol e 336 → 286 h de Terra**; +1 ciclo lunar 336 → 332 h.
- **Teste automático**: `summarizeFromWindows` igual a `compareScenarios` do motor em 4 pares (incluindo um que passa do fim dos dados), diferença menor que 0,05 h.
- **Fim dos dados**: em 10 Dec 2027 com +1 semana, B fica em 15 Dec 2027 00:00 e a nota explica.

## Desempenho (1366×720)
Custo por quadro (cálculo + desenho), 600 quadros, cedendo o controle ao navegador entre quadros:
- Tela simples: média 0,55–0,65 ms, pior 6,5 ms.
- Comparação (dois céus, quatro faixas): média 0,76–0,80 ms, pior 7,3 ms.
- Comparação com o globo aberto: média 1,75 ms, pior 11,6 ms.
- Abrir a comparação: 2 a 9 ms (96 ms quando o cache do site B ainda não existe).
Um quadro a 60 por segundo tem 16,7 ms. **Quadros por segundo ao vivo continuam sem medição** (painel oculto).

## Defeitos encontrados e corrigidos
1. **Tempo andando para trás e saindo dos dados.** Causa raiz: o gancho de medição (`lunarCompassPerf.benchmark`) adiantava o relógio interno do laço; o quadro seguinte recebia um intervalo negativo e, a 1 dia por segundo, recuava dias, até antes de 14 Nov 2026, onde o motor lança erro. Correção com teste que falha primeiro (`tests/app/clock.test.ts`): `frameDelta` nunca é negativo, `advanceClock` e o laço travam o tempo dentro dos dados, e o gancho restaura o relógio. Em uso normal o gancho não é chamado, mas a trava protege contra qualquer horário irregular do navegador.
2. **Pico de ~650 ms no teste de desempenho.** Investigado com a skill systematic-debugging: as pausas caíam dentro de chamadas triviais de desenho, só quando centenas de quadros eram desenhados de uma vez sem devolver o controle ao navegador; um laço puro de cálculo não tinha pausas. Era artefato do gancho. O gancho passou a ceder o controle entre quadros, como a animação real, e o pico sumiu.

## Desvios do plano
- A comparação é contada **a partir do instante mostrado na tela**; não existe um campo separado de "data de pouso". Os números mudam ao arrastar a linha do tempo e durante a animação.
- Ampliação limitada a **2×** durante a comparação (3× na tela simples), declarada na tela.
- O ponto de corte do globo (75 min) não foi acionado; o globo desenhado ficou pronto. Não há relevo nem foto.
- A revisão web-design-guidelines das partes novas foi feita de cabeça contra as regras já baixadas na Etapa 3, sem rodar a skill de novo.

## Pendências e limites conhecidos
1. **Não verificado ao vivo:** animação contínua, quadros por segundo e a animação de abertura do globo em tempo real (foi vista quadro a quadro).
2. **Altura em notebook:** na comparação a base ocupa ~316 px de 720; cada céu fica com ~200 px.
3. **Pinos próximos** (IM-2 e Nobile Rim 1, ~25 km) quase se sobrepõem no globo; a lista e o texto ao passar o mouse resolvem.
4. **Painéis podem cobrir os corpos:** o seletor aberto e o painel "Sky readings" ficam por cima do céu; a Terra alta (~10°) pode ficar atrás do título.
5. **Sombreamento do globo** não considera sombras de relevo (declarado na tela).
6. **Site customizado ainda não existe:** o registro aceita sites novos, mas o motor só conhece os 8 do catálogo e a lista, os pinos e o menu "Site B" são montados uma vez na abertura. É o trabalho da Etapa 5.
7. Limites herdados: sem dados depois de 2027-12-15; terreno menor que 80 m não aparece; conferência visual no Quickmap/Moon Trek pendente.

## Como rodar / testar
```bash
npm install
npm test
npm run dev      # http://localhost:5173
npm run build
```
Roteiro do pitch: abrir, clicar em "Compare sites", depois em "+1 week".
Links diretos: `?site=im2-mons-mouton&t=2026-11-15T11:15&vs=nobile-rim-1&dt=0&days=14` (comparação) e `?site=im2-mons-mouton&t=2026-11-15T11:15&vs=im2-mons-mouton&dt=10080&days=14` (atraso de 1 semana).
Medição: no console do navegador, `await lunarCompassPerf.benchmark(600)`.
