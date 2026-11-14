# Relatório — Etapa 3: Tela principal

Concluída e aprovada em 2026-11-14. Tempo de relógio: cerca de 1 hora (19:26 a 20:25 no relógio da máquina, com uma pausa no meio), dentro do orçamento de ~3 h.

## O que foi feito
1. **Rodada de perguntas de produto** (3 respostas, registradas em `docs/DECISOES.md`): abertura no IM-2 com "featured moment"; regiões Artemis só rotuladas; escala ampliada declarada com botão de escala real.
2. **Janela do céu em tela cheia**: silhueta real do terreno (perfil LOLA do site), Sol âmbar e Terra azul na posição que o motor calcula, corpos desenhados antes do terreno (o que o relevo cobre fica de fato escondido), contorno tracejado e rótulo "behind terrain" quando oculto, régua de graus de elevação, escala de azimute com pontos cardeais, seta "Sun/Earth, N° to the right/left" quando o corpo está fora da janela.
3. **Mini-bússola**: horizonte inteiro visto de cima, anel do terreno, Sol e Terra, e o setor para onde a janela olha.
4. **Dois contadores grandes**: "Sunset in / Sunrise in" e "Earthset in / Earthrise in", com mensagem própria quando não há evento dentro dos dados.
5. **Linha do tempo de duas faixas** (Sol e Terra) com marcador arrastável, faixas de 30 dias, 90 dias ou os 13 meses, e marcação de onde os dados começam e terminam.
6. **Controles**: pausar/retomar, cinco velocidades (padrão 1 dia por segundo), data e hora em UTC, botões "Featured moment", "Now" e "Next sunrise", direção do olhar ("Sun and Earth", "Sun", "Earth" ou arrastar o céu), seletor de site com 8 sites e o rótulo do que cada coordenada representa.
7. **Abertura**: IM-2, 12 h antes do nascer do Sol de 15/11/2026 11:15 UTC, animando sozinha, com o rótulo "Featured moment". Com "reduzir movimento" ativado no sistema, abre pausada com os dois corpos visíveis.
8. **Cache de janelas** (`src/app/windowCache.ts`), sem alterar `src/engine`: as janelas de visibilidade são calculadas uma vez por site e os contadores são respondidos por consulta. Os outros sites são preparados em segundo plano depois da abertura.
9. **Link com o cenário**: o endereço guarda site e data (`?site=...&t=...`, UTC).
10. **Identidade "Noite polar"** seguindo a skill frontend-design; revisão final com a skill web-design-guidelines.

## Arquivos criados / alterados (git, desde o fim da Etapa 2)
Criados: `src/app/windowCache.ts`, `src/app/projection.ts`, `src/app/format.ts`, `src/app/siteLabels.ts`, `src/ui/skyCanvas.ts`, `src/ui/compassCanvas.ts`, `src/ui/timelineCanvas.ts`, `src/ui/theme.ts`, `src/styles.css`, `tests/app/windowCache.test.ts`, `tests/app/view.test.ts`, este relatório, `docs/prompts/etapa-4.md`.
Alterados: `index.html` e `src/main.ts` (a página de verificação da Etapa 2 foi substituída pela tela real), `package.json` e `package-lock.json` (fonte Sora, pacote `@fontsource-variable/sora`), `tsconfig.json`, `docs/DECISOES.md`, `docs/PLANO_ETAPAS.md`.
`src/engine` não foi alterado. Fora do git continuam `.claude/`, `.agents/`, `skills-lock.json`, `data-raw/`, `node_modules/`, `.npm-cache/`, `dist/`.

## Resultados de teste e build (fechamento)
- `npm test`: **154 testes passando** em 7 arquivos (93 da Etapa 2 + 61 novos).
- `npm run build`: **compila**; `dist/` com 644 KB no total (dados incluídos).
- Console do navegador: sem erros durante o uso.

## Desempenho medido
- **Custo por quadro** (cálculo + desenho, 600 quadros seguidos a 1366×720): média de **0,54 ms**, pior caso **8,6 ms**. Um quadro a 60 por segundo tem 16,7 ms disponíveis.
- **Troca de site**: **33 a 72 ms** na primeira vez em cada site (construção do cache), **cerca de 1 ms** depois. Em uso normal os outros sites já estarão prontos, porque são preparados em segundo plano.
- **Quadros por segundo durante a animação: sem medição sustentada.** O painel do navegador ficou oculto durante os testes e, nesse estado, o navegador quase não desenha quadros. Numa leitura isolada o contador marcou 60. Para medir: abrir o app, deixar animar e digitar `lunarCompassPerf` no console do navegador (campos `fps` e `worstFrameMs`).

## O que foi conferido no navegador
- Contadores iguais aos de `engine.countdown` em 3 combinações: IM-2 em 2026-11-20 00:00 (Sunset in 10d 17h 44m, Earthset in 14d 09h 00m); Peak near Shackleton em 2027-03-01 12:00 (Sunrise in 1d 16h 57m, Earthrise in 7d 01h 37m); Haworth em 2027-08-10 06:00 (Sunrise in 9d 23h 08m, Earthrise in 9d 22h 29m).
- O teste automático do cache compara com `engine.countdown` em 4 sites × 3 datas × 2 corpos; as respostas batem dentro de 30 segundos (a precisão do motor é de 15 segundos por evento).
- Linha do tempo pelo teclado (setas, Shift+seta, Page Up, Home, End); travas no início e no fim dos dados; data digitada fora do período vai para o limite e avisa; no fim dos dados o Play fica desativado.
- "Next sunrise" cai em 15/11/2026 11:15 UTC com 50% do disco à mostra (o critério de nascer do Sol).
- Escala real (1×), link com cenário, layout de celular a 375×812 sem rolagem lateral.

## Desvios do plano
- Ampliação de **3×** em vez dos 4× citados como exemplo (com 4× o Sol sairia do topo da tela em notebook nos sites mais ao norte).
- O atalho "próximo dia lunar" virou **"Next sunrise"** (próximo nascer do Sol real no site).
- Botões em minúsculas (frontend-design) em vez de iniciais maiúsculas (web-design-guidelines).
- Datas formatadas à mão em UTC, e não com o formato do sistema, para que todos vejam o mesmo horário.
- Entrou um extra não pedido: link com o cenário no endereço.
- O campo de estrelas é ilustrativo (declarado em "About the data").

## Pendências e limites conhecidos
1. **Não verificado ao vivo:** animação contínua e quadros por segundo; arrastar o céu e a linha do tempo com o mouse (só o teclado foi testado); desenho da faixa de 13 meses.
2. Em telas com menos de ~1100 px de largura os controles da base quebram em mais linhas e a base fica mais alta (cerca de 280 px a 1024 px de largura).
3. No modo "Sun and Earth", quando os dois corpos estão a mais de ~118° um do outro, a janela segue o Sol e a Terra sai de cena (a seta indica onde ela está).
4. O painel "Sky readings" (canto superior direito) pode cobrir picos altos do relevo ou o Sol quando ele está muito alto.
5. A lista de sites abre por cima do céu e fecha ao escolher.
6. Limites herdados do motor: sem dados depois de 2027-12-15; terreno menor que 80 m não aparece; conferência visual no Quickmap/Moon Trek continua pendente.
7. `lunarCompassPerf.step()` e `.benchmark()` são ganchos de medição deixados no código; não afetam o uso.

## Como rodar / testar
```bash
npm install
npm test
npm run dev      # http://localhost:5173
npm run build
```
Cenário direto pelo endereço: `http://localhost:5173/?site=haworth&t=2027-08-10T06:00`.
