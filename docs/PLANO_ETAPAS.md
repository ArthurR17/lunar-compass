# PLANO_ETAPAS — Lunar Compass

Prazo real: hackathon 14–15/11/2026, **~10–15 h de trabalho no total** (orçamento abaixo soma ~13 h + folga). As 7 etapas do roteiro original foram comprimidas em 5.

| # | Etapa | Orçamento | Status |
|---|---|---|---|
| 1 | Planejamento do produto (sem código) | — | ✅ Concluída (2026-11-14) |
| 2 | Fundação, dados e motor de cálculo | ~3,5 h | ⏳ Próxima |
| 3 | Tela principal: janela do céu, linha do tempo, contadores, seleção de site/data | ~3 h | Pendente |
| 4 | Comparação, "Atrasar missão" e globo leve (plano B: mapa 2D) | ~3,5 h | Pendente |
| 5 | Modo Explorer, polimento e entrega (deploy, README, pitch 30 s, checklist) | ~3 h | Pendente |

## Mudanças em relação ao roteiro original
- Etapas 2 e 3 (fundação/dados + motor) uniram-se: com ~13 h úteis, separar não compensa.
- Etapas 5 e 6 (comparação + visual avançado) foram redistribuídas: comparação, atrasar e globo na Etapa 4; camada educativa na Etapa 5.
- Pitch final é de **30 s** (não 2–3 min).

## Pontos de corte (decididos no plano)
- **Metade do prazo (fim da Etapa 3 / início da 4):** globo 3D leve ainda não existe ou está instável → cair para mapa 2D do polo sul.
- **Horizonte realista:** se os dados de terreno não estiverem prontos ao fim da Etapa 2 → usar horizonte simplificado, com aviso visível na interface.
- **Extras** (coordenadas customizadas, relógio circular, cenário fantasma, recomendação automática, PT-BR) só entram depois do MVP completo.

## Detalhes por etapa
**Etapa 2 — Fundação, dados e motor.** Projeto base; lista curada de 6–8 sites com coordenadas de fonte oficial; dados de terreno LOLA/horizonte (ou plano B); efemérides pré-computadas; validação contra o JPL Horizons; motor com posição Sol/Terra, séries temporais e métricas (elevação solar, duração de luz, janelas da Terra, tempo até pôr do Sol/Earthset); testes.
**Etapa 3 — Tela principal.** Janela cinematográfica (panorama + mini-bússola), painéis flutuantes, linha do tempo de duas faixas, dois contadores, seletor de site e data, visual "Noite polar".
**Etapa 4 — Comparação e cenários.** Dois céus empilhados + linha de diferenças; "Atrasar missão"; globo leve com pinos (ou mapa 2D).
**Etapa 5 — Educação e entrega.** Chave Explorer/Planner, balões "Por quê?", polimento visual e de performance, deploy, README, roteiro e gravação do pitch de 30 s, checklist de submissão.
