# Futbolazo — Arquitetura Técnica

> **Versão:** 0.1.0  
> **Stack:** TypeScript + Vite + React + Tailwind CSS + HTML5 Canvas 2D + Zustand + Vitest

---

## 1. Princípio Fundamental: Desacoplamento Total
O projeto segue uma separação estrita em **3 camadas independentes** para manter o código limpo, testável e fácil de evoluir:

1. **`src/engine/` (Motor 2D da Partida — Zero React):**
   * Roda em loop de tempo fixo (*fixed timestep* a 60 Hz) para física determinística independente do monitor (60Hz, 120Hz, 144Hz).
   * Toda a física da bola (`physics/`), IA dos jogadores (`ai/`), regras da partida (`match/`) e renderização Canvas (`renderer/`) vivem aqui.
   * Comunica eventos importantes para a UI (gol, placar, stamina, fim de jogo) via callbacks/assinaturas leves — nunca mistura estado de renderização 60 FPS no React.
2. **`src/simulation/` (Simulação de Carreira e Ligas — Funções Puras):**
   * Gerencia tabelas, calendário, sorteio de rodadas, simulação de jogos da CPU, evolução de atributos, contratos, finanças, relacionamentos e eventos.
   * 100% TypeScript puro, sem DOM/Canvas, coberto por testes unitários no **Vitest**.
3. **`src/ui/` + `src/store/` (Interface e Estado Global):**
   * `src/store/` usa **Zustand** como ponte entre a simulação e as telas React, além de persistir/carregar saves em JSON versionado (`saveVersion`).
   * `src/ui/` renderiza menus, Hub Semanal, tabelas, loja, jornal e o HUD leve sobreposto ao Canvas da partida.

---

## 2. Estrutura de Diretórios
```text
src/
├── audio/           # Web Audio API (SFX procedurais e futuramente assets de áudio)
├── data/            # Catálogos estáticos (clubes fictícios BR, itens, eventos, nomes)
├── engine/
│   ├── ai/          # Comportamento de companheiros, marcadores e goleiro
│   ├── match/       # Loop 60fps, regras de campo, placar, câmera, input
│   ├── physics/     # Vetores 2D/3D, bola (curva/Magnus, quique, atrito), colisões
│   └── renderer/    # Desenho no HTML5 Canvas 2D
├── simulation/
│   ├── career/      # Atleta, atributos, treino, contratos
│   ├── events/      # Motor de dilemas e notícias
│   ├── league/      # Tabela, calendário e simulador de rodadas
│   └── lifestyle/   # Relacionamentos, loja e finanças
├── store/           # Zustand store + serialização de Save/Load
└── ui/
    ├── components/  # Componentes reutilizáveis
    └── screens/     # Telas principais do jogo
```

---

## 3. Convenções de Código e Qualidade
* **Strict TypeScript:** `strict: true`, sem `any` desnecessário.
* **Aliases:** Importações internas usando `@/` apontando para `src/`.
* **Testes obrigatórios:** Toda regra de física central (ex.: trajetória da bola, colisão) e toda regra de simulação (ex.: classificação da tabela, critérios de desempate, saldo financeiro) deve ter testes em `tests/`.
* **Commits semânticos:** `feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`.
