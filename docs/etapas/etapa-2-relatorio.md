# Relatório — Etapa 2: Fundação, dados e motor de cálculo

Concluída e aprovada em 2026-11-14. Tempo de relógio usado: cerca de 20 minutos (19:04 a 19:24 no relógio da máquina), bem abaixo do orçamento de ~3,5 h.

## O que foi feito
1. **Correção de conteúdo** em `docs/PLANO.md` §8 (mensagem 2, "noites de 2 semanas") e conferência da frase do pitch com números reais.
2. **Repositório git** iniciado, 4 commits por marco (mais o commit de encerramento).
3. **Projeto base** web (Vite + TypeScript + Vitest). Roda, testa e compila com um comando cada.
4. **8 sites do polo sul** com coordenada copiada de página oficial (LROC), todos `verified`: 6 regiões candidatas Artemis III + IM-1 e IM-2 (CLPS).
5. **Efemérides** de hora em hora do JPL Horizons, 2026-11-14 a 2027-12-15 (ponto sub-solar e sub-Terra na Lua + distâncias). Um arquivo de 503 KB serve para qualquer ponto da Lua.
6. **Horizonte real** de cada site a partir do terreno LOLA (80 m e 120 m por pixel, até 450 km, uma direção a cada 0,5°). O plano B (horizonte simplificado) **não foi necessário**.
7. **Motor de cálculo** (`src/engine`): posição do Sol e da Terra no céu, terreno naquela direção, visível ou não, fração do disco, próximo nascer/pôr, contagem regressiva, janelas de visibilidade, série para a linha do tempo, resumo de missão, comparação de dois cenários, atraso (+1 dia, +1 semana, +1 ciclo lunar).
8. **Critério único de pôr do Sol / Earthset**, documentado em `src/engine/criteria.ts` e em `docs/DECISOES.md`: centro do disco acima do terreno, observador a 2 m do chão, sem atmosfera.
9. **Página mínima de verificação** (tabela provisória, não é a interface do produto).
10. **Documentação:** `docs/FONTES.md`, `README.md`, novas entradas em `docs/DECISOES.md`.

## Arquivos criados / alterados (git)
Criados:
- Base: `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `.gitignore`, `index.html`, `README.md`
- Dados: `data/sites.json` (catálogo com fontes), `public/data/ephemeris.json` (503 KB), `public/data/sites.json` (41 KB, catálogo + altitude + horizonte)
- Scripts: `scripts/fetch-ephemeris.mjs`, `scripts/fetch-validation.mjs`, `scripts/build-horizon.mjs`, `scripts/site-report.ts`, `scripts/lib/horizons-api.mjs`, `scripts/lib/horizon-math.mjs`
- Motor: `src/engine/types.ts`, `geometry.ts`, `criteria.ts`, `engine.ts`, `index.ts`; página provisória `src/main.ts`, `src/vite-env.d.ts`
- Testes: `tests/engine/geometry.test.ts`, `criteria.test.ts`, `engine.test.ts`, `real-data.test.ts`, `tests/scripts/horizon-math.test.ts`, `tests/fixtures/horizons-topocentric.json`
- Docs: `docs/FONTES.md`, este relatório, `docs/prompts/etapa-3.md`

Alterados: `docs/PLANO.md` (§8, §9, §10), `docs/DECISOES.md`, `docs/PLANO_ETAPAS.md`.

Fora do git (de propósito): `data-raw/` (232 MB de terreno LOLA), `node_modules/`, `.npm-cache/` (142 MB, pode ser apagada), `dist/`. Também não foram commitados `.claude/`, `.agents/` e `skills-lock.json` (já existiam; `.claude/launch.json` foi criado para abrir a página no navegador do app).

## Decisões tomadas
Registradas em `docs/DECISOES.md` (seção "Etapa 2"). Resumo: critério de nascer/pôr pelo centro do disco; horizonte LOLA real; 8 sites com fonte LROC; período de 13 meses; coordenadas customizadas continuam extra (no navegador só teriam horizonte plano).

## Números verificados
- **Concordância com o JPL Horizons** (1.074 amostras independentes, 3 sites, Sol e Terra, 13 meses): diferença máxima de 0,0008° em elevação e 0,006° em azimute.
- **Terreno:** altitude lida na posição do IM-1 = 2.593 m; publicada pela LROC = 2.579 m.
- **Por site, em 396 dias** (`npm run report`):

| Site | Lat | Sol (% do tempo) | Sol máx. | Maior período de luz | Maior escuridão | Terra (% do tempo) | Maior período sem Terra |
|---|---|---|---|---|---|---|---|
| Peak near Shackleton | −88,80 | 51,6 | 2,76° | 18,6 d | 17,8 d | 32,8 | 19,3 d |
| de Gerlache Rim | −88,50 | 35,2 | 3,01° | 13,0 d | 25,2 d | 54,6 | 13,0 d |
| Haworth | −86,70 | 30,8 | 4,81° | 10,4 d | 21,4 d | 23,2 | 21,5 d |
| Malapert Massif | −86,00 | 32,8 | 5,52° | 16,6 d | 26,4 d | 40,8 | 17,1 d |
| Nobile Rim 1 / Mons Mouton | −85,40 | 14,3 | 6,14° | 4,8 d | 27,5 d | 59,4 | 12,0 d |
| Peak near Cabeus B | −83,60 | 47,9 | 7,91° | 15,9 d | 16,7 d | 36,6 | 18,3 d |
| IM-2 Athena target | −84,78 | 46,7 | 6,76° | 15,3 d | 19,0 d | 81,7 | 5,8 d |
| IM-1 Odysseus | −80,13 | 40,3 | 11,39° | 12,8 d | 18,9 d | 100,0 | 0,0 d |

- **Tamanhos:** downloads 232 MB (limite 1 GB); dados no navegador 0,55 MB (limite 10 MB). C: ficou com os mesmos 5,9 GB livres.

## Desvios do plano
- Etapa muito mais rápida que o previsto: sobra folga no orçamento total (ver `docs/PLANO_ETAPAS.md`).
- Não entrou site de contraste fora do polo (Apollo / Chandrayaan-3): o terreno baixado cobre só de 75°S ao polo.
- Conferência visual no Quickmap / Moon Trek não foi feita; link "abrir no Quickmap" não foi incluído.
- Testes antes do código foram aplicados ao motor e à matemática do horizonte. Os três scripts que só baixam/montam dados (`fetch-ephemeris`, `fetch-validation`, `build-horizon`) não têm teste próprio; são conferidos pelos testes sobre os arquivos que geram.

## Pendências e limites conhecidos
1. **Ponto representativo das regiões Artemis (decisão de produto para a Etapa 3):** o ponto é o centro do mosaico de imagens da LROC (precisão ~3 km), não um ponto de pouso oficial. Os números valem para aquele ponto exato. Opções: só avisar na interface, ou também calcular e mostrar um "melhor ponto da região", rotulado como cálculo nosso.
2. **Site padrão da abertura** ainda não escolhido (decisão de produto).
3. **Resolução do horizonte:** terreno menor que 80 m não aparece; direções a cada 0,5°; picos estreitos e distantes podem escapar entre duas direções.
4. **Busca de eventos** a cada 10 minutos, refinada a 15 segundos: uma ocultação mais curta que 10 minutos pode passar despercebida.
5. **Fim dos dados:** depois de 2027-12-15 não há resposta. Contagens que passam do fim devolvem "sem evento dentro dos dados" e resumos vêm marcados como encurtados (`truncated`).
6. **Horários em UTC** em todo o motor; a interface decide como mostrar.
7. **Aviso no console do navegador do app** ("WebSocket connection failed"): é a recarga automática do servidor de desenvolvimento, não afeta a página.
8. **Coordenadas customizadas** (extra): o motor aceita qualquer ponto, mas o horizonte real depende dos arquivos LOLA, que não vão para o navegador.

## Como rodar / testar
```bash
npm install
npm test         # 93 testes
npm run report   # tabela acima + precisão contra o Horizons
npm run dev      # página de verificação em http://localhost:5173
npm run build    # site estático em dist/
```
Para regenerar dados: `npm run data:ephemeris`, `npm run data:validation`, `npm run data:horizon` (este último precisa dos arquivos em `data-raw/lola/`; endereços em `docs/FONTES.md`).
