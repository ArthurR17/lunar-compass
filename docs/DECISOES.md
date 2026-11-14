# DECISOES — Lunar Compass

Log de decisões do dono do produto. Formato: pergunta → escolha → data. (Todas em 2026-11-14.)

## Rodada 1 — Contexto e prioridades
| Pergunta | Escolha | Data |
|---|---|---|
| Prazo real e horas disponíveis | Tempo apertado: ~10–15 h no total | 2026-11-14 |
| Público prioritário | Equilíbrio planejador + público geral | 2026-11-14 |
| Sentimento dos jurados na demo | "Uau, entendi em 10 segundos" | 2026-11-14 |
| Idioma da interface e do pitch | Inglês | 2026-11-14 |
| Critérios de julgamento | Clássicos assumidos: impacto, criatividade, validade, apresentação, relevância | 2026-11-14 |
| Nome | Lunar Compass | 2026-11-14 |
| Tom | Cinematográfico e didático, mas confiável | 2026-11-14 |

## Rodada 2 — Fluxo e escopo
| Pergunta | Escolha | Data |
|---|---|---|
| Primeiros 60 s | Abre já vendo um site com Sol e Terra no horizonte, animando sozinho | 2026-11-14 |
| Sites padrão | 6–8 sites curados do polo sul (CLPS/Artemis, Shackleton, Malapert etc.) | 2026-11-14 |
| Coordenadas customizadas | Sim, mas como extra se sobrar tempo | 2026-11-14 |
| Faixa de datas | 1 ano a partir de hoje, com atalhos para "próximo dia lunar" | 2026-11-14 |
| Cenários comparados | 2 lado a lado | 2026-11-14 |
| "E se a missão atrasar?" | Controle "Atrasar missão" (+1 dia, +1 semana, +1 ciclo lunar) com antes/depois | 2026-11-14 |
| Modo planejador vs público | Um app, uma tela, chave Explorer / Planner | 2026-11-14 |

## Rodada 3 — Visual
| Pergunta | Escolha | Data |
|---|---|---|
| Vista do céu | C — janela cinematográfica + mini-bússola polar | 2026-11-14 |
| Layout geral | A — céu em tela cheia com painéis flutuantes | 2026-11-14 |
| Linha do tempo e contagem regressiva | A — duas faixas (Sol e Terra) + dois contadores | 2026-11-14 |
| Identidade visual | A — "Noite polar" (preto-azulado, âmbar, azul) | 2026-11-14 |
| Tela de comparação | A — dois céus empilhados + linha de diferenças | 2026-11-14 |
| Mapa / 3D | Pediu globo 3D no MVP; ajustado após aviso de risco (ver Rodada 4) | 2026-11-14 |

## Rodada 4 — Conteúdo educativo e demo
| Pergunta | Escolha | Data |
|---|---|---|
| Globo 3D (risco de prazo) | Globo leve no MVP, plano B mapa 2D se atrasar (ponto de corte: metade do prazo) | 2026-11-14 |
| Mensagens "uau" | Sol só alguns graus acima do horizonte; dia lunar ~29,5 dias; pequenas mudanças de local/data mudam muito | 2026-11-14 |
| Camada educativa | Balões "Por quê?" no Explorer, sem tour nem mascote | 2026-11-14 |
| Roteiro da demo | Dono do produto informou que o pitch oficial é de **30 segundos** (substitui o roteiro de 2–3 min); narrativa "a missão atrasou" mantida, comprimida | 2026-11-14 |

## Rodada 5 — Fechamento
| Pergunta | Escolha | Data |
|---|---|---|
| Aprovação do resumo e geração dos docs | Aprovado, pode gerar tudo | 2026-11-14 |

## Correções de conteúdo registradas
- "O Sol nunca passa de ~1,5°" vale exatamente no polo; nos sites candidatos (85–89°S) são poucos graus. O texto do app diz "no máximo alguns graus". (2026-11-14)
- **Mensagem 2 ("Noites de ~2 semanas") corrigida a pedido do dono do produto.** Os ~29,5 dias são o tempo que o Sol leva para dar a volta no horizonte; na região polar, o tempo de luz ou de escuro de cada local depende do terreno (de dias a meses) e é calculado site a site. `docs/PLANO.md` §8 reescrito. (2026-11-14)
- **Frase do pitch "weeks of darkness": mantida, porque os números do motor sustentam.** Nos 13 meses calculados, o maior período contínuo sem Sol vai de 16,7 a 27,5 dias nos 8 sites (2,4 a 3,9 semanas). Exemplo de "pequena mudança": alvo do IM-2 e Nobile Rim 1 ficam a ~25 km um do outro e têm 47% contra 14% do tempo com Sol (maior escuridão 19,0 contra 27,5 dias). "A few degrees" vale para os 7 sites ao sul de 83°S (máximo do Sol entre 2,8° e 7,9°); no IM-1 (80°S) chega a 11,4°. (2026-11-14)

## Etapa 2 — Instruções do dono do produto (2026-11-14)
| Pergunta / instrução | Escolha | Data |
|---|---|---|
| Repositório | Iniciar git agora, commits por marco | 2026-11-14 |
| Coordenadas | Nunca inventar; fonte verificável por site; marcar "não verificada" se faltar; registrar em `docs/FONTES.md` | 2026-11-14 |
| Fonte de validação | JPL Horizons; Quickmap e Moon Trek para conferência visual quando possível | 2026-11-14 |
| Critério de pôr do Sol / Earthset | Definir, documentar e usar o mesmo em todo o motor | 2026-11-14 |
| Downloads | Máx. ~1 GB no total; conferir espaço em disco antes | 2026-11-14 |
| Dados no navegador | Máx. ~10 MB | 2026-11-14 |
| Ponto de decisão do horizonte | Aos ~90 min sem perfis válidos, adotar plano B | 2026-11-14 |

## Etapa 2 — Decisões técnicas que afetam o produto (tomadas pelo responsável técnico)
| Assunto | Decisão | Efeito para o produto | Data |
|---|---|---|---|
| Critério de nascer/pôr | Um corpo conta como **visível quando o centro do disco está acima do terreno real** na direção em que ele está (≈ metade do disco aparecendo). Observador a 2 m do chão. Sem atmosfera, sem refração. Tamanho dos discos pela distância real (Sol ~0,53°, Terra ~1,9°). | "Pôr do Sol" e "Earthset" significam sempre isso. O motor também informa a fração do disco visível (0–100%) para mostrar luz parcial. | 2026-11-14 |
| Horizonte | **Terreno real do LOLA** (80 m e 120 m por pixel, até 450 km de distância) para os 8 sites. Plano B não foi necessário. | Nenhum aviso de "aproximado" é necessário; o dado traz `source: "LOLA"`. Detalhes menores que 80 m não aparecem. | 2026-11-14 |
| Sites | 8 sites: 6 regiões candidatas Artemis III + 2 missões CLPS (IM-1 e IM-2). Todos com fonte LROC. | Nas regiões Artemis o ponto é o centro do mosaico de imagens, não um ponto de pouso oficial. | 2026-11-14 |
| Período | 2026-11-14 a 2027-12-15 (13 meses), de hora em hora, interpolado. | Datas fora disso não têm resposta; o motor recusa com erro claro. | 2026-11-14 |
| Coordenadas customizadas | O motor já calcula Sol/Terra para qualquer ponto; o horizonte real exige rodar o script com os arquivos LOLA. | O extra "coordenadas customizadas" continua extra: no navegador só daria horizonte plano (teria de ser sinalizado). | 2026-11-14 |

## Etapa 3 — Tela principal (2026-11-14)
| Pergunta | Escolha | Data |
|---|---|---|
| Site e instante da abertura | IM-2 Athena target, "featured moment": começa 12 h antes do nascer do Sol de 15/11/2026 11:15 UTC, com a Terra já no céu; rotulado "Featured moment" na tela | 2026-11-14 |
| Ponto das 6 regiões Artemis | Só rotular: "Region center point (LROC mosaic)"; sem "melhor ponto da região" por enquanto | 2026-11-14 |
| Escala da janela do céu | Ampliada por padrão (discos e altura do terreno 3×), declarada na tela, com botão "Show true scale" (1×) | 2026-11-14 |

Instruções do dono do produto para a etapa: usar as skills frontend-design e web-design-guidelines; contadores por cache de janelas (sem chamar o motor a cada quadro); velocidade padrão de ~1 dia por segundo; travar data e marcador dentro do período dos dados; rótulos "Intended landing site" (IM-2) e "Actual landing site" (IM-1); horários em UTC.

Decisões técnicas que afetam o produto:
| Assunto | Decisão | Efeito para o produto | Data |
|---|---|---|---|
| Fator de ampliação | 3× (não 4×) | Com 4× o Sol saía do topo da tela em notebook nos sites mais ao norte | 2026-11-14 |
| Direção do olhar | Modo "Sun and Earth" (padrão): enquadra os dois quando cabem na janela, senão segue o Sol; também "Sun", "Earth" e arrastar | Quando um corpo fica fora da janela, uma seta indica para que lado e a quantos graus | 2026-11-14 |
| "Próximo dia lunar" | Botão "Next sunrise": salta para o próximo nascer do Sol naquele site | No polo o "dia" de cada local depende do terreno, então o atalho usa o nascer do Sol real | 2026-11-14 |
| Link com o cenário | O endereço guarda site e data (`?site=...&t=...`, UTC) | Dá para copiar o link de um cenário e abrir direto nele, pausado | 2026-11-14 |
| Estrelas | Campo de estrelas ilustrativo, declarado em "About the data" | Não representa o céu real | 2026-11-14 |
| Estilo dos botões | Texto em minúsculas (sentence case), seguindo a skill frontend-design | A skill web-design-guidelines pede Title Case; não adotado | 2026-11-14 |

## Etapa 4 — Comparação, atraso e globo (2026-11-14)
| Pergunta | Escolha | Data |
|---|---|---|
| Janela de missão da comparação | 14 dias por padrão, com opção de 7 dias e 1 ciclo lunar | 2026-11-14 |
| Par inicial de "Compare" | Site atual contra Nobile Rim 1, mesma data (se o atual for o Nobile, o segundo é o IM-2) | 2026-11-14 |
| Globo | Globo desenhado (sem foto), em painel sobre o céu; a lista de sites continua ao lado | 2026-11-14 |

Instruções do dono do produto para a etapa: conferir a tela ao vivo antes de construir; preparar o código para sites dinâmicos (uma função única de busca de site e cenários com o site completo); o globo deve devolver latitude e longitude do ponto clicado; atualizar o README e citar Quickmap e Moon Trek em "About the data"; **nova Etapa 5 "Ponto customizado"** (nível 1: qualquer ponto com horizonte plano, rotulado "geometric only"; nível 2: terreno real na calota polar sul, modelo reduzido carregado sob demanda, calculado em Web Worker e validado contra os 8 sites); "Explorer, polimento e entrega" passa a ser a Etapa 6.

Decisões técnicas que afetam o produto:
| Assunto | Decisão | Efeito para o produto | Data |
|---|---|---|---|
| Quando a comparação é contada | A partir do **instante mostrado na tela** (o "pouso"), pela duração da missão escolhida | Os números mudam ao arrastar a linha do tempo ou durante a animação; não há um campo separado de "data de pouso" | 2026-11-14 |
| "Delay mission" | Um clique abre a comparação do mesmo site com o pouso 1 dia, 1 semana ou 1 ciclo lunar depois; clicar de novo fecha | Cenário B acompanha o site A; os dois céus mostram o mesmo tempo decorrido desde cada pouso | 2026-11-14 |
| Escala durante a comparação | Ampliação limitada a 2× (em vez de 3×), declarada na tela | Os dois céus têm metade da altura; com 3× o Sol e a Terra sairiam do quadro | 2026-11-14 |
| Linha do tempo na comparação | Quatro faixas (A Sol, A Terra, B Sol, B Terra) e a janela de missão sombreada; as faixas de B são deslocadas pelo atraso | Dá para ver de relance por que B perde ou ganha horas | 2026-11-14 |
| Globo | Sombreado mostra o lado iluminado no instante da tela, sem sombras de relevo; gira até o polo e aproxima até a calota (79°S na borda) | Não usa foto nem textura, então não há nova fonte de imagem a creditar | 2026-11-14 |
| Clique no globo | Devolve latitude e longitude; seleciona o site se o clique cair a até 0,6° de um pino, senão mostra as coordenadas e "no listed site at this point" | Preparação para o ponto customizado da Etapa 5 | 2026-11-14 |
| Link | Passa a guardar também o segundo cenário (`vs`, `dt` em minutos, `days`) | Um link abre direto numa comparação ou num atraso | 2026-11-14 |
