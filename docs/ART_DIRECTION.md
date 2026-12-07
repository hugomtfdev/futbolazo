# Futbolazo — Guia de Direção de Arte (Art Direction)

> **Versão:** 1.0 (Sprint 1.5)  
> **Referências:** *New Star Soccer 5* (PC), *Sensible World of Soccer*, clássicos 16-bit esportivos.

---

## 1. Identidade Visual Geral
O **Futbolazo** rejeita o visual genérico de aplicativos web modernos (cards escuros com glassmorphism, gradientes suaves e círculos vetoriais lisos). Toda tela e todo elemento do campo seguem estética **16-bit Pixel Art Esportiva Retrô**:
* **Perspectiva de jogo:** **Top-Down 3/4 inclinado** — enxergamos a cabeça, tronco/camisa, calção, meião e pernas em movimento dos atletas, além da profundidade visual das traves e arquibancadas.
* **Orientação do campo:** **Vertical nativo (`68m x 105m`)** — ataque sempre para o **topo da tela** (`y = 0`), defesa na base (`y = 105`).
* **Atmosfera padrão:** **Dia ensolarado vibrante** — gramado verde vivo com faixas cortadas horizontais, linhas branco-giz, estádio colorido com placas retrô fictícias e arquibancadas cheias de torcedores pixelados animados.

---

## 2. Regras Técnicas de Pixel Art (Pixel-Perfect)
1. **Resolução Virtual Única:** O jogo renderiza em um *buffer* lógico de baixa resolução (escala inteira `3x` ou `4x` na tela final) com `imageSmoothingEnabled = false` e CSS `image-rendering: pixelated`. Todo pixel tem o mesmo tamanho físico — zero mistura de vetores HD com pixel art.
2. **Contorno Escuro Coerente:** Sprites de atletas, bola e elementos de destaque usam contorno escuro `#181425` (nunca preto puro chapado `#000000`) para destacar sobre o gramado verde ensolarado.
3. **Troca Dinâmica de Paleta:** Sprites são definidos por matrizes simbólicas de cor (pele, cabelo, camisa, detalhe, calção, meião, chuteira), permitindo renderizar os uniformes de qualquer clube fictício da liga brasileira com o mesmo conjunto de animações.
4. **Sombra & Altura (`z`):** A leitura de altura da bola no 2D é garantida separando a sombra pixelada no gramado `(x, y)` do sprite da bola elevado `(x, y - z * escala)`.

---

## 3. Paleta de Cores Oficial (Dia Ensolarado 16-bit)
| Uso | Hex | Descrição |
| :--- | :--- | :--- |
| **Contorno / Tinta** | `#181425` | Bordas de sprites, UI e sombras duras |
| **Gramado Claro** | `#4ea832` | Faixa clara de grama cortada |
| **Gramado Escuro** | `#3f9128` | Faixa escura de grama cortada |
| **Linha de Giz** | `#f4f4e8` | Marcações de campo e traves |
| **Camisa Jogador** | `#f7c948` / `#1e7e34` | Amarelo-ouro com detalhe verde (padrão treino) |
| **Painel UI Claro** | `#f5f0dc` | Fundo estilo caderno/jornal esportivo retrô |
| **Placar / Topo UI** | `#1b2e4b` | Azul-marinho clássico de transmissão esportiva |
| **Destaque Ouro** | `#f7c948` | Títulos, conquistas, efeito/curva |
| **Destaque Gol / Verde** | `#38b764` | Confirmações, stamina cheia, gol |
| **Alerta / Perigo** | `#d93b3b` | Cartão, stamina baixa, ponto de impacto na bola |

---

## 4. Diretrizes de Interface (UI Retrô Esportiva)
* **Tipografia:** Fontes pixeladas legíveis (`Press Start 2P` para títulos/placares e `Silkscreen` para botões, abas e labels).
* **Componentes:** Bordas retas (`0px` ou no máximo `2px`), contorno sólido de `3px`, sombra dura deslocada (`3px 3px 0 #181425`), botões táteis que afundam ao clicar e **zero `backdrop-blur`**.
* **HUD de Partida:** Compacto, inspirado em placares clássicos de TV esportiva retrô + medidor de bola pixelado para o efeito/curva.
