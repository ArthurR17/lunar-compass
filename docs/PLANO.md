# PLANO — Lunar Compass

> NASA Space Apps Challenge 2026 · desafio "Lunar Landing Site Navigator" · hackathon 14–15/11/2026
> Decisões detalhadas (pergunta → escolha → data) em `docs/DECISOES.md`. Etapas em `docs/PLANO_ETAPAS.md`.

## 1. Visão
**Lunar Compass** mostra em 10 segundos como o Sol e a Terra se movem sobre o horizonte do polo sul lunar. Permite comparar locais e datas de pouso e responder "e se a missão atrasar?" — o oposto das ferramentas complicadas (Quickmap, Moon Trek, Horizons) citadas no desafio.

Sensação desejada nos jurados: **"uau, entendi em 10 segundos."**

## 2. Público e tom
- Equilíbrio **planejador de missão + público geral**, na mesma tela, com chave **Explorer / Planner**.
  - **Explorer:** balões "Por quê?", textos curtos, poucos números.
  - **Planner:** métricas completas (elevação solar, duração de luz, janelas de Terra), comparação detalhada.
- Idioma: **inglês** (interface e pitch). PT-BR é extra.
- Tom: cinematográfico e didático, mas confiável (números precisos, avisos honestos sobre aproximações).
- Nome: **Lunar Compass**.

## 3. Restrições reais
- Tempo: **~10–15 h** no total, a partir de 14/11/2026.
- Pitch oficial: **30 segundos**.
- Critérios de julgamento assumidos (não oficiais): impacto, criatividade, validade, apresentação, relevância.
- Maior risco: horizonte realista com topografia (LOLA). Plano B: horizonte simplificado, com aviso visível na interface de que é aproximado.

## 4. MVP (obrigatório para a demo)
1. Abertura direto na **janela cinematográfica**: panorama do horizonte + mini-bússola polar do céu, com Sol e Terra animando sozinhos.
2. Painéis flutuantes de **site** e **data**: 6–8 sites curados do polo sul (alvos CLPS/Artemis, Shackleton, Malapert etc.); data cobre 1 ano a partir de hoje, com atalhos "próximo dia lunar".
3. **Linha do tempo** com duas faixas (Sol e Terra) e **dois contadores grandes**: tempo até o pôr do Sol e até o Earthset.
4. **Comparação de 2 cenários** (dois céus empilhados + linha de diferenças: luz e Terra visível).
5. Controle **"Atrasar missão"** (+1 dia, +1 semana, +1 ciclo lunar) mostrando antes/depois.
6. **Globo 3D leve** (esfera com textura simples que gira até o polo sul, pinos clicáveis) como seletor de site. **Plano B:** mapa 2D do polo sul se o ponto de corte (metade do prazo) estourar.
7. **Modo Explorer** com balões "Por quê?" e as 3 mensagens "uau"; **modo Planner** com métricas.

## 5. Extras (só se sobrar tempo)
- Coordenadas customizadas (lat/lon).
- Relógio circular do dia lunar (Explorer).
- Cenário "fantasma" sobreposto.
- Recomendação automática de melhor site/data.
- Globo com relevo real.
- Interface em PT-BR.

## 6. Mapa de telas / fluxos
Uma tela principal só, com estados:
1. **Céu (padrão):** abre animando um site padrão. Painéis flutuantes: site/data (esq.), métricas Sol/Terra (dir.), linha do tempo (base).
2. **Seletor de site:** globo leve (ou mapa 2D) abre sobre a tela; clicar num pino troca o site.
3. **Comparação:** botão "Compare" divide em dois céus empilhados + linha de diferenças.
4. **Atrasar missão:** controle disponível na comparação e na tela principal; mostra antes/depois.
5. **Explorer / Planner:** chave no topo; muda densidade de números e balões.

Fluxo dos primeiros 60 s: abrir → já vê o céu animando → trocar site (globo) → arrastar a linha do tempo → "Compare" → "Delay mission".

## 7. Direção visual (opções escolhidas)
**Identidade A — "Noite polar":** fundo preto-azulado, Sol em âmbar quente, Terra em azul, tipografia limpa e geométrica. Sol e Terra são os protagonistas de cor.

### Vista do céu — opção C (janela cinematográfica + mini-bússola)
```
┌────────────────────────────────┐
│   ☀            🌍        ┌──┐  │
│ ═══════ horizonte ═══════│ ◎│  │
│ ▂▅▇█▆▃▁▂▅▇█▆▃▁▂▅▆▃▁      └──┘  │
└────────────────────────────────┘
```
A janela mostra o panorama (silhueta do terreno, Sol e Terra como discos). A mini-bússola polar (canto) mostra o céu inteiro para o planejador.

### Layout — opção A (céu em tela cheia, painéis flutuantes)
```
┌──────────────────────────────────┐
│ Lunar Compass   [Explorer|Planner]│
│                                  │
│        CÉU EM TELA CHEIA         │
│  ┌────────┐            ┌───────┐ │
│  │ site/  │            │ Sol 8°│ │
│  │ data   │            │ Terra │ │
│  └────────┘            └───────┘ │
│ ═══ linha do tempo ══════════════│
└──────────────────────────────────┘
```

### Linha do tempo e contadores — opção A (duas faixas + dois contadores)
```
Sol  ▇▇▇▇▇░░░▇▇▇▇▇▇░░░░▇▇▇  ← você está aqui ▼
Terra▇▇▇▇▇▇▇▇▇░░░▇▇▇▇▇▇▇▇▇▇
      hoje        +7d       +14d
  [ Pôr do Sol em 3d 4h ] [ Earthset em 6d 2h ]
```
Arrastar o marcador anima o céu.

### Comparação — opção A (dois céus empilhados + linha de diferenças)
```
┌────────────────────────────────┐
│ A: Shackleton · 12 Jan    ☀ 🌍 │
│ ▂▅▇█▆▃▁▂▅▇█▆▃▁▂▅▆▃▁            │
├────────────────────────────────┤
│ B: Malapert · 19 Jan      ☀ 🌍 │
│ ▁▂▃▅▇▆▃▂▁▂▄▇█▆▃▂▁▁▂▅           │
├────────────────────────────────┤
│ Luz: +38h   Terra: −12h   ▲ B  │
└────────────────────────────────┘
```

### Seletor de site — globo 3D leve (plano B: mapa 2D)
Globo (esfera com textura simples) que gira até o polo sul; pinos clicáveis. Plano B 2D:
```
      ·  ·
   ·  [S]  ·
  ·  [M] ·  ·
   ·   [A]  ·
```

## 8. Conteúdo educativo
Balões "Por quê?" contextuais no modo Explorer (sem tour, sem mascote). Três mensagens "uau":
1. **O Sol quase não sobe no polo sul.** Exatamente no polo, o máximo é ~1,5° acima do horizonte; nos sites candidatos (85–89°S), poucos graus. Por isso as sombras são enormes e a energia solar é delicada. *(Texto do app: "no máximo alguns graus" — sem afirmar "nunca passa de 1,5°" para todos os sites.)*
2. **Um dia lunar dura ~29,5 dias terrestres.** Esse é o tempo que o Sol leva para dar uma volta completa no horizonte. Na região polar, quanto tempo um local fica iluminado ou no escuro varia muito com o terreno (de dias a meses) e precisa ser calculado site a site — não existe uma "noite de 2 semanas" padrão como no equador lunar. *(Corrigido em 2026-11-14; ver `docs/DECISOES.md`.)*
3. **Pequenas mudanças de local ou data mudam muito a luz e a Terra visível.** É o coração do desafio e justifica a comparação.

Extra de contexto (se couber em um balão): sem atmosfera não há crepúsculo nem refração; sombras totalmente negras; o horizonte é terreno + curvatura da Lua.

## 9. Roteiro do pitch (30 s) — rascunho
- **0–8 s:** abre no céu animado. *"At the lunar south pole, the Sun barely climbs a few degrees above the horizon. Tiny changes mean weeks of darkness."*
- **8–20 s:** compara dois sites. *"Compare two landing sites side by side — light and Earth visibility at a glance."*
- **20–30 s:** aperta "Delay mission +1 week", antes/depois aparece. *"Mission slipped? See the impact in seconds. Lunar Compass."*

Se houver vídeo de 30 s além do pitch ao vivo, gravar a tela com narração seguindo este roteiro.

**Conferência com o motor (Etapa 2, 2026-11-14):** as duas afirmações da primeira fala se sustentam nos 8 sites ao longo de 13 meses.
- *"barely climbs a few degrees"*: o máximo do Sol fica entre 2,8° e 7,9° nos 7 sites ao sul de 83°S (11,4° no IM-1, a 80°S — evitar usar o IM-1 como exemplo dessa fala).
- *"weeks of darkness"*: o maior período contínuo sem Sol vai de 16,7 a 27,5 dias (2,4 a 3,9 semanas) em todos os 8 sites.
- *"Tiny changes"*: alvo do IM-2 e Nobile Rim 1 ficam a ~25 km e têm 47% contra 14% do tempo com Sol. Se quiser uma fala mais concreta: *"Move 25 km and you lose a week of sunlight."* (maior escuridão 19,0 → 27,5 dias).
Números completos: `npm run report`.

## 10. Sites (definidos na Etapa 2)
8 sites, todos com coordenada copiada de fonte oficial (tabela e links em `docs/FONTES.md`; dados em `data/sites.json`):
Peak near Shackleton · de Gerlache Rim · Haworth · Malapert Massif · Nobile Rim 1 / Mons Mouton · Peak near Cabeus B (regiões candidatas Artemis III) · IM-2 Athena target · IM-1 Odysseus (missões CLPS).
Nas regiões Artemis o ponto é o centro do mosaico de imagens da LROC, não um ponto de pouso oficial. Não entrou site fora do polo (Apollo/Chandrayaan-3): o terreno baixado só cobre de 75°S ao polo.
