# ETAPA 3 — TELA PRINCIPAL (JANELA DO CÉU, LINHA DO TEMPO, CONTADORES)

## Papéis
Estou participando do NASA Space Apps Challenge 2026 (hackathon de 14–15/11/2026), desafio "Lunar Landing Site Navigator". Vamos construir a solução em etapas.
- EU sou o dono do produto: decido o que a solução é, como ela parece, como se comporta, o que entra no escopo e como será apresentada.
- VOCÊ é o responsável técnico: decide stack, arquitetura, fontes de dados, bibliotecas, hospedagem e implementação, sem pedir minha aprovação. Só me informe, em linguagem simples, quando algo técnico afetar o produto (prazo, limitação, risco).

## Briefing do desafio (resumo)
Missões ao polo sul da Lua enfrentam condições extremas de iluminação e comunicação. Existem ferramentas para obter posições do Sol e da Terra em sítios candidatos, mas suas interfaces complicadas dificultam a avaliação eficiente. OBJETIVO: app intuitivo que permita a planejadores, educadores e público geral comparar rapidamente locais e datas de pouso, visualizando Sol e Terra em relação ao horizonte, para avaliar energia e janelas de comunicação direta com a Terra, incluindo tempo até o pôr do Sol e o "Earthset". Sem atmosfera não há refração (horizonte = terreno + curvatura). Recursos oficiais: Quickmap https://quickmap.lroc.asu.edu/ · Moon Trek https://trek.nasa.gov/moon/ · JPL Horizons https://ssd.jpl.nasa.gov/horizons/. Critérios de julgamento assumidos: impacto, criatividade, validade, apresentação, relevância. Pitch oficial: 30 segundos.

## ESTADO ATUAL DO PROJETO
Leia ANTES de começar: `docs/PLANO.md` (visão, MVP, wireframes aprovados, identidade "Noite polar"), `docs/DECISOES.md`, `docs/PLANO_ETAPAS.md`, `docs/FONTES.md`, `docs/etapas/etapa-1-relatorio.md`, `docs/etapas/etapa-2-relatorio.md`, `README.md`.

O que já existe em `D:\NasaSpaceApps` (repositório git, ramo `main`):
- **Projeto web** Vite + TypeScript + Vitest. Comandos: `npm test` (93 testes passando), `npm run dev`, `npm run build`, `npm run report`. Ainda não há biblioteca de interface escolhida.
- **Dados que o navegador carrega** (0,55 MB): `public/data/ephemeris.json` (Sol e Terra de hora em hora, 2026-11-14 a 2027-12-15, JPL Horizons) e `public/data/sites.json` (8 sites com fonte, altitude e perfil de horizonte real do LOLA: 720 direções, uma a cada 0,5°, começando no norte, sentido horário).
- **Motor de cálculo** em `src/engine` (importe só de `src/engine/index.ts`): `loadEngine()`, `engine.sites`, `engine.coverage`, `engine.skyAt(siteId, tMs)`, `engine.countdown(siteId, body, tMs)`, `engine.nextEvent(...)`, `engine.windows(siteId, body, t0, t1)`, `engine.timeline(siteId, t0, t1, stepMs)`, `engine.summarize(siteId, tMs, dias)`, `compareScenarios(...)`, `delayScenario(...)`. Tipos em `src/engine/types.ts`. Validado contra o Horizons (erro máximo 0,006°).
- **Critério único de nascer/pôr** (`src/engine/criteria.ts`): visível = centro do disco acima do terreno, observador a 2 m, sem atmosfera. `visibleFraction` dá a parte do disco à mostra (0–1). Sol ~0,53° de diâmetro, Terra ~1,9°.
- **Página provisória de verificação** (`index.html` + `src/main.ts`): uma tabela. Deve ser SUBSTITUÍDA pela interface real nesta etapa.
- **8 sites:** Peak near Shackleton, de Gerlache Rim, Haworth, Malapert Massif, Nobile Rim 1 / Mons Mouton, Peak near Cabeus B (regiões candidatas Artemis III; o ponto é o centro do mosaico LROC, não um ponto de pouso oficial), IM-2 Athena target e IM-1 Odysseus (CLPS).
- Fora do git: `data-raw/` (terreno LOLA, 232 MB, só para regenerar horizontes), `node_modules/`, `.npm-cache/`, `dist/`. Disco quase cheio (C: ~6 GB livres): não baixe dados grandes.
- Limites conhecidos do motor: todos os horários em UTC; sem resposta depois de 2027-12-15 (contagens devolvem `null`, resumos vêm com `truncated`); terreno menor que 80 m não aparece.

Orçamento total do projeto: ~10–15 h. **Esta etapa: ~3 h.** A Etapa 2 usou só ~20 min; a folga é reserva para polimento, não para aumentar escopo sem me consultar.

## Perguntas de produto ANTES de construir (uma rodada só, com AskUserQuestion, 2–3 perguntas, opções claras e a recomendada marcada)
1. **Site padrão da abertura.** Traga os números do motor para a data de hoje e recomende o que der o melhor "uau em 10 segundos" (Sol e Terra aparecendo e se movendo).
2. **Ponto representativo das regiões Artemis.** Só avisar na interface que o número vale para aquele ponto exato, ou também calcular e mostrar um "melhor ponto da região" rotulado como cálculo nosso (diga o custo em tempo).
3. Qualquer outra dúvida de produto/visual que realmente bloqueie a tela (no máximo uma). Não pergunte sobre stack, bibliotecas ou arquitetura.

## Objetivos da etapa
1. **Janela cinematográfica em tela cheia** (vista C + layout A do `PLANO.md` §7): panorama do horizonte com a **silhueta real do terreno** (perfil LOLA do site), céu preto, Sol (âmbar) e Terra (azul) como discos no tamanho aparente correto ou com exagero declarado, na posição certa de azimute/elevação. Como o Sol dá a volta inteira no horizonte, a janela precisa acompanhar ou permitir girar a direção do olhar; indique os pontos cardeais.
2. **Mini-bússola polar** no canto: o céu inteiro visto de cima, com Sol, Terra e a direção para onde a janela olha.
3. **Abertura já animando sozinha**: zero cliques para ver o Sol e a Terra se moverem; com controle de pausar/retomar e velocidade.
4. **Linha do tempo de duas faixas** (Sol e Terra, opção A do plano): blocos de visível/oculto vindos do motor, marcador arrastável que move o céu, alcance de pelo menos um ciclo lunar com como avançar pelo ano de dados.
5. **Dois contadores grandes**: tempo até o pôr do Sol e até o Earthset (ou até o nascer, quando o corpo está oculto; e uma mensagem clara quando não há evento dentro dos dados).
6. **Painéis flutuantes translúcidos**: seletor de site (lista simples com nome e programa; o globo 3D é da Etapa 4), seletor de data (dentro do período dos dados) com atalho "próximo dia lunar", e leituras de elevação do Sol/Terra e do terreno naquela direção.
7. **Identidade "Noite polar"**: fundo preto-azulado, Sol âmbar, Terra azul, tipografia limpa e geométrica. Interface em **inglês**.
8. **Honestidade na tela**: mostrar em algum lugar discreto a fonte dos dados (JPL Horizons, LRO LOLA), o critério de nascer/pôr e que os horários são UTC (ou converter com clareza).
9. Funcionar bem em notebook (tela da demo) e não quebrar em celular.

## Regras
- Não implemente nesta etapa: comparação de cenários, "Atrasar missão", globo 3D, chave Explorer/Planner e balões educativos (Etapas 4 e 5). Deixe o layout preparado para recebê-los.
- Não altere os números do motor nem os dados sem me avisar; se achar um erro no motor, corrija com teste que falha primeiro e me conte.
- Nunca invente coordenadas nem fatos mostrados no app; novas fontes vão para `docs/FONTES.md`.
- Use as skills `test-driven-development` e `systematic-debugging` se estiverem instaladas (lógica nova testável: teste primeiro). Não instale skills por conta própria.
- Decida a stack sem me consultar; informe só impactos de produto. Mantenha os dados do navegador abaixo de ~10 MB e não baixe mais de ~1 GB no total do projeto.
- Commits por marco. Não commite `.claude/`, `.agents/` nem `skills-lock.json` sem eu pedir.
- Se algo for arriscado para as ~3 h, diga logo e proponha a versão mais simples que preserve a intenção.
- Todo texto para mim em português do Brasil, sem jargão.

## Critérios de "pronto"
- `npm run dev` abre a tela principal já animando, sem cliques, no site padrão escolhido.
- Sol e Terra aparecem na posição que o motor calcula, sobre a silhueta real do terreno; um corpo que o motor marca como oculto aparece atrás do terreno.
- Arrastar a linha do tempo move o céu; trocar de site ou de data atualiza tudo.
- Os dois contadores batem com `engine.countdown` para pelo menos 3 combinações de site e data conferidas por você.
- `npm test` e `npm run build` passam; nenhum erro no console do navegador durante o uso.
- Você abriu a tela no navegador, usou cada controle e me disse em linguagem simples o que verificou (com capturas de tela, se conseguir).

## Entregáveis
- Tela principal funcionando, commitada.
- `docs/etapas/etapa-3-relatorio.md`, `docs/PLANO_ETAPAS.md` atualizado, `docs/DECISOES.md` com as respostas desta etapa, `docs/prompts/etapa-4.md`.

## REGRA DE ENCERRAMENTO (vale para esta etapa e deve ser copiada integralmente para todo prompt de etapa que você gerar)
Quando a etapa estiver concluída e eu a tiver aprovado:
1. Escreva docs/etapas/etapa-3-relatorio.md com: o que foi feito, arquivos criados/alterados (use git status/diff quando houver repositório), decisões tomadas, desvios do plano, pendências e bugs conhecidos, e como rodar/testar o resultado.
2. Atualize docs/PLANO_ETAPAS.md: marque a etapa como concluída e ajuste as próximas com base no que realmente aconteceu.
3. Gere docs/prompts/etapa-4.md: um prompt COMPLETO e autossuficiente, no mesmo formato deste (papéis, briefing resumido do desafio, ESTADO ATUAL do projeto descrito a partir do que você realmente fez e dos arquivos reais, objetivos da etapa, regras, critérios de "pronto", entregáveis e esta mesma REGRA DE ENCERRAMENTO com N atualizado). Deve apontar para docs/PLANO.md, docs/DECISOES.md e os relatórios anteriores em vez de repetir tudo.
4. Mostre o prompt gerado no chat dentro de um bloco de código para eu copiar, diga em 2 linhas o que eu devo ver/testar nesta etapa e PARE. Não comece a próxima etapa.
Nas etapas com código: valide o que construiu (rode, teste, abra) antes de dizer que está pronto, e me diga em linguagem simples o que verifiquei.
