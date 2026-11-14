# PLANO_ETAPAS — Lunar Compass

Prazo real: hackathon 14–15/11/2026, **~10–15 h de trabalho no total**. As 7 etapas do roteiro original foram comprimidas em 5.

| # | Etapa | Orçamento | Status |
|---|---|---|---|
| 1 | Planejamento do produto (sem código) | — | ✅ Concluída (2026-11-14) |
| 2 | Fundação, dados e motor de cálculo | ~3,5 h (usou ~20 min) | ✅ Concluída (2026-11-14) |
| 3 | Tela principal: janela do céu, linha do tempo, contadores, seleção de site/data | ~3 h | ⏳ Próxima |
| 4 | Comparação, "Atrasar missão" e globo leve (plano B: mapa 2D) | ~3,5 h | Pendente |
| 5 | Modo Explorer, polimento e entrega (deploy, README, pitch 30 s, checklist) | ~3 h | Pendente |

## O que mudou depois da Etapa 2
- O **horizonte real (LOLA) está pronto** para os 8 sites. O ponto de corte "horizonte simplificado" não foi acionado e o aviso de "aproximado" na interface deixou de ser necessário.
- A Etapa 2 custou muito menos que o orçado. A folga fica como **reserva para polimento visual e para os extras**, nesta ordem sugerida: (1) polir a tela principal, (2) "melhor ponto da região" se o dono do produto quiser, (3) site de contraste fora do polo, (4) demais extras do `PLANO.md` §5. Nada disso entra antes do MVP completo.
- Duas decisões de produto ficaram para o início da Etapa 3: **site padrão da abertura** e **como tratar o ponto representativo das regiões Artemis** (ver `docs/etapas/etapa-2-relatorio.md`, pendências 1 e 2).

## Mudanças em relação ao roteiro original
- Etapas 2 e 3 (fundação/dados + motor) uniram-se.
- Etapas 5 e 6 (comparação + visual avançado) foram redistribuídas: comparação, atrasar e globo na Etapa 4; camada educativa na Etapa 5.
- Pitch final é de **30 s** (não 2–3 min).

## Pontos de corte
- **Metade do prazo (fim da Etapa 3 / início da 4):** globo 3D leve ainda não existe ou está instável → cair para mapa 2D do polo sul.
- **Extras** (coordenadas customizadas, relógio circular, cenário fantasma, recomendação automática, PT-BR, site de contraste) só entram depois do MVP completo.

## Detalhes por etapa
**Etapa 2 — concluída.** Ver `docs/etapas/etapa-2-relatorio.md`.
**Etapa 3 — Tela principal.** Substituir a página de verificação pela janela cinematográfica (panorama com a silhueta real do terreno + mini-bússola polar), painéis flutuantes, linha do tempo de duas faixas arrastável, dois contadores (pôr do Sol / Earthset), seletor de site (lista simples por enquanto; o globo vem na Etapa 4) e de data, abertura já animando, visual "Noite polar". Tudo alimentado por `src/engine`.
**Etapa 4 — Comparação e cenários.** Dois céus empilhados + linha de diferenças (`compareScenarios`); "Atrasar missão" (`delayScenario`); globo leve com pinos (ou mapa 2D).
**Etapa 5 — Educação e entrega.** Chave Explorer/Planner, balões "Por quê?", polimento visual e de performance, deploy, README, roteiro e gravação do pitch de 30 s, checklist de submissão.
