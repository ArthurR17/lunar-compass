# Lunar Compass

[Abrir o simulador](https://arthurr17.github.io/lunar-compass/) · [English](README.md) · [Fontes e metodologia](docs/SOURCES.md)

O Lunar Compass ajuda a explorar quando um local de pouso no polo sul lunar recebe luz solar e tem visada direta para a Terra. Você pode acompanhar o céu e o relevo, comparar dois locais ou datas e verificar como um atraso muda as janelas de visibilidade de uma missão.

O projeto foi criado por **Arthur Santos** e **Cauê Waitman**, do time [Azimoon](https://www.spaceappschallenge.org/2026/find-a-team/azimoon/), para o desafio [Lunar Landing Site Navigator](https://www.spaceappschallenge.org/2026/challenges/lunar-landing-site-navigator/) do NASA Space Apps Challenge 2026.

## Experimente

Abra **Tempo**, selecione **Momento destaque**, pause a simulação e avance para o próximo nascer do Sol. Em **Missão**, use a comparação de locais e experimente um atraso de uma semana. A exportação gera relatórios em HTML, CSV ou JSON.

Em **Configurações → Experimental**, você pode habilitar as imagens da Terra e o terreno lunar texturizado, com iluminação e sombras ajustáveis. Os recursos são carregados sob demanda. O aplicativo tem interface em português e inglês.

## Rode localmente

Use Node.js 22.12+ na série 22, 24 LTS ou 26+. O código da versão 1.3.0 está na branch de integração. A demonstração pública acompanha a `main`.

```sh
git clone --branch main-interface-fixes https://github.com/ArthurR17/lunar-compass.git
cd lunar-compass
npm ci
npm run dev
```

Abra [localhost:5173](http://localhost:5173). Use `npm test` para rodar os testes e `npm run build` seguido de `npm run preview` para conferir a versão de produção.

## Escopo e contribuições

Os dados cobrem **14 de novembro de 2026 a 15 de dezembro de 2027 UTC**. A visibilidade é calculada em relação ao horizonte do terreno. O modelo estima luz solar e visada para a Terra. Eclipses, potência gerada e orçamento de enlace ficam fora do escopo.

[Abra uma issue](https://github.com/ArthurR17/lunar-compass/issues/new) para relatar um problema ou propor uma melhoria. Consulte a [licença MIT](LICENSE), os [créditos dos dados](docs/SOURCES.md) e o [guia de contribuição](CONTRIBUTING.md).
