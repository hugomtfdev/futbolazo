# Futbolazo — Guia de Direção de Arte (v2.0 — Referência NSS 5 PC)

> **Versão:** 2.0 (Etapa 1 da Sprint 1.6 — Baseado na análise direta de 14 screenshots reais do *New Star Soccer 5* PC)  
> **Estética:** **Classic 2D PC Sports (2010s) — Glossy Stadium UI + Campo Vertical Amplo em HD Nítido**

---

## 1. Desconstrução Visual dos Prints de Referência

A análise dos 14 prints reais do *New Star Soccer 5* de PC revelou que o jogo **não** usa estética 8-bit/16-bit "blocão" (pixels gigantes `3x`/`4x` + fonte `Press Start 2P`). Sua identidade única vem de **dois mundos visuais perfeitamente distintos**:

### A. Dentro de Campo (Partida em Tempo Real)
1. **Enquadramento e Escala da Câmera (Ampla e Tática):**
   * Renderização **HD nítida 1:1** (sem bloco gigante esticado) em campo **vertical (`68m x 105m`)**.
   * A câmera mostra **~85% a 100% da largura do campo** (de uma lateral à outra, incluindo placas, bancos e arquibancada na borda) e aproximadamente **45% a 55% do comprimento do campo** simultaneamente.
   * Os atletas são **compactos e proporcionais ao gramado** (altura visual ~18–24px em 1080p/720p), permitindo leitura clara dos 22 jogadores e dos espaços livres.
2. **Gramado Xadrez Vivo & Detalhes de Estádio:**
   * Padrão **quadriculado (xadrez)** em tons vibrantes de verde-grama (`#62b312`, `#5aa80f`, `#50980b`, `#498c09`), com pequenas manchas sutis de grama gasta/terra (`#8c7338`) espalhadas pelo campo.
   * **Linhas brancas finas e nítidas** (`1.5px–2px`), com marca d'água sutil (`FUTBOLAZO`) gravada na grama atrás da linha de fundo.
   * **Bancos de reservas** na lateral esquerda com cobertura translúcida e área técnica tracejada em branco (`- - -`).
   * **Placas de publicidade** coloridas em faixa contínua atrás do gol norte e fotógrafos/gandulas sentados atrás da linha de fundo.
   * **Arquibancada densa** nas laterais e atrás do gol norte, vista quase de cima, composta por fileiras compactas de torcedores coloridos separadas por corredores claros.
   * **Gol com sombra diagonal realista** projetada no gramado + malha fina branca retangular da rede.
3. **Sprites & Animações dos Atletas:**
   * Perspectiva **top-down 3/4 limpa** com contorno sutil e sombra elíptica suave projetada diagonalmente para baixo-direita.
   * **8 direções reais** (N, NE, L, SE, S, SO, O, NO), proporção esbelta (cabeça, camisa, calção, pernas bem definidas).
   * Ciclos fluidos de **corrida (6 frames)**, **chute**, **carrinho/desarme** e **mergulho do goleiro**.
4. **HUD Diegético & Minimalista na Partida:**
   * **Seta verde brilhante** com contorno escuro nos pés do seu jogador apontando a direção de mira/passe.
   * **Barra fina horizontal** logo acima da cabeça do atleta (fundo preto + preenchimento verde vivo) para força/stamina.
   * **Estrela/halo sutil no chão** sob a bola quando ela ganha altura ou distância, facilitando localizá-la instantaneamente no campo amplo.
   * **Placar compacto no canto superior esquerdo:** caixa escura translúcida estilo TV (`Placar | Time Casa`, `Placar | Time Fora`, minuto e ícone da competição).
   * **Minimapa (Radar) na lateral esquerda central:** retângulo verde translúcido com linhas brancas e pontinhos dos jogadores.
   * **Overlay de Estatísticas Pós-Jogo/Intervalo:** faixa horizontal clara/prateada translúcida sobre o campo visível ao fundo, com placar destacado em verde e estatísticas centralizadas.

---

### B. Fora de Campo (Menus, Hub da Carreira e Telas de Gestão)
1. **A Moldura Aérea Fixa do Estádio (`StadiumFrame`):**
   * Todas as telas de menu ficam centralizadas dentro de uma **janela emoldurada por um estádio visto de cima** (anéis de arquibancadas com assentos laranja/terracota `#9e5a16` e concreto cinza `#6f7782` contornando toda a tela).
2. **Fundo Interno da Janela de Menu:**
   * Céu azul degradê suave (`#4a6fa5` → `#a8c7ea`) com padrão geométrico hexagonal sutil, nuvens brancas estilizadas, faixa de grama verde brilhante na base e uma bola de futebol clássica apoiada na grama à esquerda.
3. **Componentes Glossy Sports PC (2010s):**
   * **Tipografia:** Sans-serif limpa, condensada e legível (*Barlow Condensed / Trebuchet MS / bold* com sombra suave — **zero fonte 8-bit `Press Start 2P`**).
   * **Paleta de UI:** Painéis prata/cinza metálico com brilho superior sutil (`#f3f5f8` → `#bfc5ce`), barras de cabeçalho grafite (`#626872` → `#343940`), barras de progresso **verde-limão vibrante (`#26e31c`)**, foco/seleção em **borda verde-neon (`#32f028`)** e **estrelas douradas (`#ffd233`)** para Habilidades (1–10) e Fama.
   * **Barra Superior Padrão:** `[FUTBOLAZO]`, `[Nome do Atleta]`, `[Banco R$]`, `[Energia %]`, ícones de ajuda/config/fechar.
   * **Dock Inferior Padrão:** `[Ano / Semana]`, 5 ícones de abas (`Perfil`, `Ligas/Copa`, `Habilidades`, `Relacionamentos`, `Estilo de Vida`), `[Próximo Adversário]` e botão verde de avançar (`→`).

---

## 2. Paleta Oficial (v2.0 — Padrão NSS 5 PC)

| Elemento | Cor / Gradiente | Uso |
| :--- | :--- | :--- |
| **Gramado Xadrez Claro** | `#62b312` / `#5aa80f` | Quadrantes claros do campo |
| **Gramado Xadrez Escuro** | `#50980b` / `#498c09` | Quadrantes escuros do campo |
| **Terra / Desgaste** | `#8c7338` (alpha 0.25) | Manchas sutis no gramado |
| **Linha de Campo** | `#f4f7f0` | Linhas finas `1.5px–2px` |
| **Seta / Barra Jogador** | `#25e61e` + borda `#0d2b0b` | Seta direcional e barra de energia/força |
| **Placar TV (HUD)** | `rgba(22, 26, 30, 0.84)` | Placar superior esquerdo da partida |
| **Estádio Moldura (Menu)** | `#6f7782` + assentos `#9e5a16` | Moldura aérea fixa nas telas de menu |
| **Fundo Céu Menu** | `#4a6fa5` → `#a8c7ea` | Degradê interno com hexágonos sutis |
| **UI Prata Glossy** | `#f3f5f8` → `#bfc5ce` | Botões e containers de menu |
| **UI Grafite Glossy** | `#626872` → `#343940` | Barras de título e células escuras |
| **Verde Destaque UI** | `#26e31c` → `#13a80d` | Barras de energia, titularidade e botão avançar |
| **Seleção Verde Neon** | `#32f028` | Borda de foco/botão selecionado |
| **Estrela Dourada** | `#ffd233` → `#d98c00` | Habilidades (1–10) e Fama |
