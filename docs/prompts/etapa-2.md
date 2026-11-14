# ETAPA 2 — FUNDAÇÃO, DADOS E MOTOR DE CÁLCULO

## Papéis
Estou participando do NASA Space Apps Challenge 2026 (hackathon de 14–15/11/2026), desafio "Lunar Landing Site Navigator". Vamos construir a solução em etapas.
- EU sou o dono do produto: decido o que a solução é, como ela parece, como se comporta, o que entra no escopo e como será apresentada.
- VOCÊ é o responsável técnico: decide stack, arquitetura, fontes de dados, bibliotecas, hospedagem e implementação, sem pedir minha aprovação. Só me informe, em linguagem simples, quando algo técnico afetar o produto (prazo, limitação, risco).

## Briefing do desafio (resumo)
Missões ao polo sul da Lua enfrentam condições extremas de iluminação e comunicação. Existem ferramentas para obter posições do Sol e da Terra em sítios candidatos, mas suas interfaces complicadas dificultam a avaliação eficiente. OBJETIVO: app intuitivo que permita a planejadores, educadores e público geral comparar rapidamente locais e datas de pouso, visualizando Sol e Terra em relação ao horizonte, para avaliar energia e janelas de comunicação direta com a Terra, incluindo tempo até o pôr do Sol e o "Earthset". Considerações: efemérides via JPL Horizons ou datasets pré-computados; topografia LOLA para horizonte realista; sem atmosfera não há refração (horizonte = terreno + curvatura); elevação solar como métrica de destaque; libração da Terra; sombras extremas. Recursos: Quickmap https://quickmap.lroc.asu.edu/ · Moon Trek https://trek.nasa.gov/moon/ · JPL Horizons https://ssd.jpl.nasa.gov/horizons/. Critérios oficiais de julgamento desconhecidos (assumidos: impacto, criatividade, validade, apresentação, relevância).

## ESTADO ATUAL DO PROJETO
- Etapa 1 (planejamento) concluída em 2026-11-14. Só existem documentos em `D:\NasaSpaceApps\docs\`; **não há código, projeto nem repositório git**.
- Leia ANTES de começar: `docs/PLANO.md` (visão, MVP, telas, direção visual), `docs/DECISOES.md`, `docs/PLANO_ETAPAS.md`, `docs/etapas/etapa-1-relatorio.md`.
- Resumo: produto **Lunar Compass**, inglês, tom cinematográfico-didático, identidade "Noite polar". MVP: janela do céu + mini-bússola, linha do tempo de duas faixas + contadores (pôr do Sol / Earthset), 6–8 sites curados do polo sul, 1 ano de datas, comparação de 2 cenários, "Atrasar missão", globo 3D leve (plano B mapa 2D), chave Explorer/Planner. Pitch de 30 s.
- **Orçamento total do projeto: ~10–15 h. Esta etapa: ~3,5 h.** Hoje é 14/11/2026.

## Objetivos da etapa
1. **Projeto base** executável localmente e publicável depois (web, estático/no navegador sempre que possível; você decide a stack).
2. **Lista curada de 6–8 sites do polo sul** (alvos CLPS/Artemis, Shackleton rim/Connecting Ridge, Malapert etc.), com nome, missão/programa associado e coordenadas de fonte oficial citada. Opcional: 1 site fora do polo como contraste se custar pouco.
3. **Dados de horizonte/terreno:** tentar perfil de horizonte por site a partir de dados LOLA. Se não ficar pronto dentro do orçamento, usar horizonte simplificado (curvatura + terreno aproximado) e **marcar claramente no dado que é aproximado** (a interface exibirá aviso).
4. **Efemérides pré-computadas** de Sol e Terra (posição aparente vista de cada site, com libração) cobrindo **hoje até ~13 meses à frente**, em resolução adequada para animar e calcular janelas.
5. **Validação contra o JPL Horizons:** comparar pelo menos alguns pontos (site × data) e registrar o erro máximo observado.
6. **Motor de cálculo** (módulo reutilizável pela interface): posição Sol/Terra (azimute/elevação) em site e instante; elevação solar; duração de luz; janelas de visibilidade da Terra; **tempo até o pôr do Sol e até o Earthset**; séries temporais para linha do tempo; comparação de dois cenários (diferenças em horas de luz e de Terra visível); efeito de atrasar (+1 dia, +1 semana, +1 ciclo lunar).
7. **Testes automatizados** do motor (casos conhecidos, bordas como Sol sempre acima/abaixo do horizonte) e um comando simples para rodá-los.

## Regras
- Sem interface nesta etapa, além de uma página/saída mínima de verificação (se ajudar a validar).
- Tudo que o app mostrar deve ser **verdadeiro e honesto**: se algo for aproximado, diga no dado e no relatório. Mensagem do Sol: "poucos graus" nos sites candidatos (~1,5° é só exatamente no polo).
- Decida a stack sem me consultar; informe só impactos de produto (prazo, limitação, risco).
- Se uma fonte de dados falhar (download, formato, tempo), aplique o plano B já descrito e avise em linguagem simples.
- Respeite os pontos de corte do plano (`docs/PLANO_ETAPAS.md`). Não gaste mais de ~3,5 h; ao estourar, simplifique e documente.
- Não inicie a interface principal (Etapa 3).
- Todo texto para mim em português do Brasil, sem jargão.

## Critérios de "pronto"
- Projeto roda localmente com um comando documentado; testes passam.
- Existe a lista de sites com coordenadas e fontes; cada site tem dados de horizonte (real ou aproximado, sinalizado).
- Efemérides pré-computadas cobrem o período; validação contra o Horizons registrada com erro numérico.
- Funções do motor respondem: elevação do Sol, tempo até pôr do Sol/Earthset, janelas da Terra, comparação de 2 cenários, atrasar missão — com testes.
- Relatório honesto de limitações.

## Entregáveis
- Código do projeto base, dados e motor, testados.
- `docs/etapas/etapa-2-relatorio.md`, `docs/PLANO_ETAPAS.md` atualizado, `docs/prompts/etapa-3.md`.

## REGRA DE ENCERRAMENTO (vale para esta etapa e deve ser copiada integralmente para todo prompt de etapa que você gerar)
Quando a etapa estiver concluída e eu a tiver aprovado:
1. Escreva docs/etapas/etapa-2-relatorio.md com: o que foi feito, arquivos criados/alterados (use git status/diff quando houver repositório), decisões tomadas, desvios do plano, pendências e bugs conhecidos, e como rodar/testar o resultado.
2. Atualize docs/PLANO_ETAPAS.md: marque a etapa como concluída e ajuste as próximas com base no que realmente aconteceu.
3. Gere docs/prompts/etapa-3.md: um prompt COMPLETO e autossuficiente, no mesmo formato deste (papéis, briefing resumido do desafio, ESTADO ATUAL do projeto descrito a partir do que você realmente fez e dos arquivos reais, objetivos da etapa, regras, critérios de "pronto", entregáveis e esta mesma REGRA DE ENCERRAMENTO com N atualizado). Deve apontar para docs/PLANO.md, docs/DECISOES.md e os relatórios anteriores em vez de repetir tudo.
4. Mostre o prompt gerado no chat dentro de um bloco de código para eu copiar, diga em 2 linhas o que eu devo ver/testar nesta etapa e PARE. Não comece a próxima etapa.
Nas etapas com código: valide o que construiu (rode, teste, abra) antes de dizer que está pronto, e me diga em linguagem simples o que verifiquei.
