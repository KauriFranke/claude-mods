# TASKS — voz-painel

**Fase:** 03 TASKS · **Estado:** pré-aprovado (2026-11-23) · **Design:** [design.md](design.md)
Cada task: Plan → Implement → Verify, com um commit próprio no branch `voz-painel`.

| ID | O que faz | Arquivos | Depende | Requisitos |
|---|---|---|---|---|
| T-01 | Servidor: serve antes de carregar (`/ping` carregando/ok/saindo), `/falar` espera o modelo, `/sair`, `/ocioso` e `ocioso` no `/falar`, vigia a cada 1 s, porta exclusiva no Windows; `iniciar_servidor.py [segundos]`; `testar_servidor.py` | `voz/bin/kokoro_servidor.py`, `voz/bin/iniciar_servidor.py`, `voz/bin/testar_servidor.py` | — | R4.5, R4.6, R4.9, R4.10 |
| T-02 | Mod: `pingKokoro`, `carregarKokoro` (laço com relançamento), `descarregarKokoro`, `falarKokoro` novo, gatilhos de descarregar e pré-carregar, chave `ocioso`; testes | `voz/hooks/register.tsx`, `voz/tests/voz.test.tsx` | T-01 | R4.1–R4.4, R4.6, R4.7 |
| T-03 | Regras puras da disposição (`validarFaixa`, `foraDaFaixa`, `soltar`, `alternar`, `mover`) e testes | `voz/hooks/faixa.ts`, `voz/tests/faixa.test.ts` | — | R1.6, R1.7, R3.2–R3.5, R3.9 |
| T-04 | Faixa com vagas, rótulos, ▾/▴ e `faixaAberta`; testes | `voz/hooks/register.tsx`, `voz/types/index.d.ts`, `voz/tests/voz.test.tsx` | T-03 | R1.1–R1.8 |
| T-05 | Editor: módulo do `Client`, `ui.message` → `soltar`, `ui.fault` → plano B, plano B com ✓/○ e ↑ ↓; testes com `ui.pointer` e em `mobile` | `voz/hooks/editor-faixa.tsx`, `voz/hooks/register.tsx`, `voz/tests/voz.test.tsx` | T-03, T-04 | R3.1–R3.9 |
| T-06 | Painel em seções (Estado, Fala, Voz, Faixa, Kokoro) com o estado do Kokoro, Descarregar agora e Liberar memória após; testes | `voz/hooks/register.tsx`, `voz/tests/voz.test.tsx` | T-02, T-05 | R2.1–R2.3, R4.3, R4.8 |
| T-07 | Verificação: `testar_servidor.py` no Mac; validate; app desktop (arraste, faixa, descarregar e recarregar com `lsof`); STATE | `.specs/STATE.md` | T-01–T-06 | critérios 1–4, 6 |

**Fica para a pessoa:** critério 5 (Windows), que precisa de uma máquina Windows.
