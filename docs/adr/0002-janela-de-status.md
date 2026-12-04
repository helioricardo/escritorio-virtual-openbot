# ADR 0002 · Janela de status de 10 minutos

- Status: aceita por Hélio e aplicada ao `ovo-bridge`.
- Data: 2026-12-04.
- Substitui somente a janela de 90 segundos de `STATUS_WINDOW_MS` no [ADR 0001](0001-derivacao-de-fase-real.md). As demais decisões daquele ADR permanecem em vigor.

## Contexto

A janela de 90 segundos adotada inicialmente define por quanto tempo a atividade recente conta na derivação de `working`. Hélio autorizou a alteração para 10 minutos sabendo que a ponte também atende o OVO e afeta todos os agentes exibidos por ela.

## Decisão

Adotar `STATUS_WINDOW_MS = 600_000` (10 minutos), em lugar de `90_000` (90 segundos). Na implementação atual da ponte, a constante equivalente é `STATUS_WINDOW_S = 600` em `ovo-bridge/bridge.py`. Ela é usada para a evidência de trabalho recente e para a atividade `responded`.

## Consequências

Atividade recente pode manter um agente na fase `working` por até 10 minutos, conforme as demais regras e prioridades de derivação. A alteração afeta os consumidores da ponte, inclusive o OVO; não altera as demais janelas. A confirmação operacional de funcionamento e eventuais limitações de teste devem acompanhar a publicação da mudança.
