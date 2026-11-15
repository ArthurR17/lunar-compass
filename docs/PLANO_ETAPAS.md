# PLANO_ETAPAS — Lunar Compass

Prazo real: hackathon 14–15/11/2026, **~10–15 h de trabalho no total**. O roteiro tem agora 6 etapas (o dono do produto inseriu a Etapa 5 "Ponto customizado" em 2026-11-14).

| # | Etapa | Orçamento | Status |
|---|---|---|---|
| 1 | Planejamento do produto (sem código) | — | ✅ Concluída (2026-11-14) |
| 2 | Fundação, dados e motor de cálculo | ~3,5 h (usou ~20 min) | ✅ Concluída (2026-11-14) |
| 3 | Tela principal: janela do céu, linha do tempo, contadores, seleção de site/data | ~3 h (usou ~1 h) | ✅ Concluída (2026-11-14) |
| 4 | Comparação, "Delay mission" e globo | ~3,5 h | ✅ Concluída (2026-11-14) |
| 5 | **Ponto customizado** (qualquer coordenada; terreno real na calota polar sul) | ~3 h | ⏳ Próxima |
| 6 | Modo Explorer, polimento e entrega (deploy, README, pitch 30 s, checklist) | ~3 h | Pendente |

## Etapa 5 — Ponto customizado (decisão do dono do produto)
O usuário informa ou clica qualquer coordenada e o app calcula Sol e Terra.
- **Nível 1 — qualquer ponto da Lua, horizonte plano.** Rotulado na tela como "geometric only" (sem terreno). Funciona com o que já existe: o motor calcula Sol e Terra para qualquer latitude e longitude.
- **Nível 2 — terreno real dentro da calota polar sul (latitude ≤ −75°).** O horizonte é calculado no navegador a partir de um modelo de terreno reduzido, **carregado só quando o usuário abre o modo** (com barra de progresso), **num Web Worker** para não travar a tela, e **validado contra os 8 sites** que já têm horizonte LOLA de 80 m (registrar o erro).
- O que já está pronto para isso (Etapa 4): registro único de sites, cenários que carregam o site completo, clique no globo devolvendo latitude e longitude (`pickPoint`), e a matemática do horizonte em `scripts/lib/horizon-math.mjs` (testada).
- Pontos de atenção: os dados do navegador devem continuar abaixo de ~10 MB no total; o terreno bruto tem 232 MB e fica fora do navegador; o motor só conhece os sites entregues na criação.
- **Ponto de corte:** se o nível 2 não estiver validado em ~2 h, entregar só o nível 1 bem rotulado e deixar o nível 2 documentado como pendência.

## Etapa 6 — Explorer, polimento e entrega (era a Etapa 5)
Chave Explorer/Planner, balões "Why?" com as 3 mensagens "uau", polimento visual e de desempenho, deploy, README final, roteiro e gravação do pitch de 30 s, checklist de submissão.

## O que mudou depois da Etapa 4
- Comparação, atraso e globo estão prontos (ver `docs/etapas/etapa-4-relatorio.md`). O ponto de corte "globo vira mapa 2D" não foi acionado.
- O roteiro do pitch de 30 s já pode ser executado na tela: abrir, "Compare sites", "+1 week".
- Continua sem verificação ao vivo: animação contínua e quadros por segundo (o painel do navegador ficou oculto nas Etapas 3 e 4). O custo por quadro medido fica abaixo de 2 ms.
- A comparação é contada a partir do instante mostrado na tela; em notebook os dois céus ficam com ~200 px de altura cada. Se isso incomodar na demo, é assunto de polimento da Etapa 6.

## O que mudou depois das Etapas 2 e 3
- O horizonte real (LOLA) está pronto para os 8 sites; o aviso de "aproximado" não foi necessário para eles (volta a ser necessário no nível 1 do ponto customizado).
- As etapas custaram muito menos que o orçado; a folga foi usada para inserir a Etapa 5.

## Mudanças em relação ao roteiro original
- Etapas 2 e 3 originais (fundação/dados + motor) uniram-se.
- "Coordenadas customizadas" deixou de ser um extra e virou a Etapa 5.
- Pitch final é de **30 s**.

## Extras que continuam fora do MVP
Relógio circular do dia lunar, cenário "fantasma", recomendação automática de melhor site/data, interface em PT-BR, site de contraste fora do polo, "melhor ponto da região".
