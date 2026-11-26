# SPEC — voz-painel

**Fase:** 01 SPECIFY · **Nível:** Large (mod TS + servidor Python + testes, três sistemas) · **Estado:** APROVADA em 2026-11-23
**Racional e alternativas:** [paper.md](paper.md) (FECHADO em 2026-11-23). Esta spec não reabre o design.
**Base:** branch `faixa-enxuta` (faixa com 🔊, Parar, ⚙ Painel).

## Objetivo

Tornar o painel lateral o lugar das configurações do voz. Deixar a pessoa montar a faixa acima do chat com os blocos que usa, arrastando. Tirar o Kokoro da memória (~500–600 MB) quando ele não é necessário, sem tirar o mod.

## Out of Scope

- Arrastar no celular e no VS Code: lá vale só o plano B por botões.
- Blocos novos (velocidade etc.), blocos de tamanhos diferentes e disposição da faixa por conversa.
- Mostrar a memória exata usada pelo Kokoro (só carregado / descarregado / não instalado).
- Mudanças no fluxo do `/voz setup`, README, LICENSE e abertura pública.
- Mudanças na fala em si (texto, idioma, vozes, interrupção).

## Requisitos

### R1 — Faixa

- **R1.1** WHEN a faixa é desenhada THEN ela SHALL mostrar o ícone 🔊/🔇 fixo à esquerda (mostra se a voz está ligada nesta conversa) e o botão ⚙ Painel fixo à direita, aberta ou fechada, independente da disposição escolhida.
- **R1.2** *(emenda de 2026-11-23: vagas livres)* A disposição SHALL ser 6 vagas fixas, 2 por linha, cada uma com um bloco ou livre. WHEN a faixa aberta é desenhada THEN cada bloco SHALL ficar na sua vaga (50% da largura); uma vaga livre SHALL guardar o lugar, vazia; uma linha com as duas vagas livres SHALL NOT aparecer.
- **R1.3** *(emenda de 2026-11-23, depois do teste no app)* WHEN a pessoa clica no ícone 🔊/🔇 THEN a faixa SHALL abrir ou fechar. Fechada, mostra só o 🔊 e o ⚙; aberta, mostra todos os blocos ao lado do ícone. O ícone SHALL NOT ligar nem desligar a voz.
- **R1.4** *(emenda)* A faixa SHALL NOT ter botão ▾/▴: quem abre e fecha é o ícone.
- **R1.5** WHEN a pessoa abre ou fecha a faixa THEN isso SHALL valer só para esta conversa e começar fechado em conversa nova.
- **R1.6** *(emenda)* WHEN nenhuma disposição foi gravada THEN a faixa SHALL usar o padrão: Esta conversa e Parar. Com o ícone abrindo e fechando a faixa, ligar e desligar nesta conversa vem como bloco.
- **R1.7** WHEN a disposição gravada é inválida (não é lista, id desconhecido, repetido, mais de 6) THEN o mod SHALL tornar livres as vagas com id desconhecido ou repetido, ignorar o que passa da 6ª, e cair no padrão se não sobrar nenhum bloco numa lista que não era só de vagas livres. A lista antiga, sem vagas livres, SHALL valer como as primeiras vagas.
- **R1.8** Os blocos móveis SHALL ser exatamente: Esta conversa, Todas as conversas, Idioma, Voz, Ouvir amostra e Parar. Cada um se comporta como o controle equivalente do painel.

### R2 — Painel

- **R2.1** WHEN o painel é aberto (por ⚙ ou `/voz painel`) THEN ele SHALL mostrar, nesta ordem: Estado, Fala (Esta conversa, Todas as conversas), Voz (Idioma, Voz, Ouvir amostra, Parar), Faixa (editor) e Kokoro.
- **R2.2** WHEN o Kokoro não está instalado THEN o painel SHALL avisar para rodar `/voz setup`, e a seção Kokoro SHALL mostrar "não instalado", sem o botão de descarregar.
- **R2.3** O widget do painel (placement `widget`) SHALL continuar mostrando só o ícone e o nome da voz.

### R3 — Editor da faixa

- **R3.1** WHEN o painel é desenhado numa superfície com `Client` (desktop, terminal) THEN o editor SHALL mostrar as vagas da faixa (2 por linha, na ordem real) e a área "Fora da faixa" com os blocos restantes.
- **R3.2** WHEN um bloco é arrastado de uma vaga para outra THEN os dois SHALL trocar de lugar; se a de destino era livre, o bloco SHALL ir para ela e a de origem SHALL ficar livre. *(emenda: vagas livres)*
- **R3.3** WHEN um bloco é arrastado de uma vaga para "Fora da faixa" THEN ele SHALL sair da faixa e a vaga SHALL ficar livre; os outros blocos SHALL NOT mudar de vaga. *(emenda: vagas livres)*
- **R3.4** WHEN um bloco é arrastado de "Fora da faixa" para uma vaga THEN ele SHALL ocupar essa vaga, livre ou não. O que estava nela SHALL ir para "Fora". *(emenda: vagas livres)*
- **R3.5** WHEN um bloco é solto no mesmo lugar ou fora de qualquer área THEN a disposição SHALL NOT mudar.
- **R3.6** WHEN a disposição muda THEN o mod SHALL gravá-la (`$.store`, para todas as conversas) e redesenhar a faixa e o painel.
- **R3.7** WHEN a disposição muda por fora do editor THEN o editor SHALL mostrar a disposição nova, fora de um arraste em andamento.
- **R3.8** WHEN a superfície não tem `Client` (celular, VS Code), ou o `Client` falha (`ui.fault`), THEN o editor SHALL ser uma lista com, por bloco, ✓/○ (na faixa ou fora) e ↑ ↓. ✓ põe o bloco na primeira vaga livre; ○ deixa a vaga dele livre; ↑ ↓ trocam com o bloco vizinho, pulando vagas livres (a lista não as mostra).
- **R3.9** WHEN a faixa já tem 6 blocos THEN pôr mais um SHALL NOT ser possível. No plano B, o ✓ de um bloco fora fica desabilitado ou sem efeito.

### R4 — Kokoro sob demanda

- **R4.1** WHEN a voz é desligada nesta conversa, ou em todas, THEN o mod SHALL interromper a fala e descarregar o Kokoro (o servidor fecha).
- **R4.2** WHEN a pessoa escolhe "Voz do sistema" THEN o mod SHALL descarregar o Kokoro.
- **R4.3** WHEN a pessoa aperta "Descarregar agora" no painel THEN o mod SHALL descarregar o Kokoro, mesmo com a voz ligada.
- **R4.4** WHEN a voz é ligada (nesta conversa ou em todas), ou uma voz do Kokoro é escolhida, com o Kokoro instalado e o motor Kokoro THEN o mod SHALL pré-carregá-lo em segundo plano, sem falar e sem atrasar a resposta da ação.
- **R4.5** WHEN o servidor passa o tempo de "Liberar memória após" sem pedido nem fala THEN ele SHALL fechar. As opções SHALL ser 5 min, 30 min (padrão), 2 h e Nunca, gravadas para todas as conversas.
- **R4.6** WHEN a pessoa muda "Liberar memória após" THEN o servidor em execução SHALL passar a usar o novo valor sem reiniciar.
- **R4.7** WHEN uma fala é pedida com o Kokoro descarregado THEN o mod SHALL subir o servidor e falar, como hoje.
- **R4.8** WHEN o painel é desenhado THEN a seção Kokoro SHALL mostrar "carregado" ou "descarregado" conforme o servidor responde, sem travar o desenho se ele estiver fora.
- **R4.9** WHEN descarregar e pré-carregar acontecem em sequência rápida (desligar e religar em ~1 s) THEN o servidor SHALL acabar no ar e a próxima fala SHALL sair pelo Kokoro.
- **R4.10** Descarregar SHALL NOT apagar nada do disco (ambiente, modelo, escolhas).
- **R4.11** R4.1 a R4.9 SHALL valer em Windows, macOS e Linux.

## Critérios de Aceitação

1. `claude plugin test voz` passa com testes novos para: R1.1–R1.7 (incluindo disposição inválida e ▾/▴), R2.1–R2.2, R3.2–R3.7 com ponteiro simulado (`ui.pointer`), R3.8 numa superfície sem `Client`, e R4.1–R4.4 e R4.6 pelos pedidos HTTP que o mod faz.
2. Os testes atuais continuam passando (os de faixa e painel, adaptados ao desenho novo).
3. Teste do servidor (script em Python, rodado à mão): subir, `/sair`, pré-carregar de novo em menos de 1 s, falar; `ocioso` curto (por exemplo 5 s) fecha o servidor; "Nunca" não fecha.
4. No app desktop (Mac): arrastar troca, tira e põe blocos; a faixa muda na hora; ▾/▴ aparece com 3 blocos ou mais; desligar 🔊 faz o servidor sumir (`lsof` na porta 50721 vazio); religar sobe o servidor antes da próxima fala; "Descarregar agora" e "Liberar memória após" funcionam.
5. No Windows: o critério 3 e a parte de servidor do critério 4.
6. `claude plugin validate voz` sem erros.

## Decisões Tomadas

Detalhadas no paper. Resumo:

- 🔊 e ⚙ fixos; até 6 vagas, 2 por linha. *Emenda (2026-11-23, depois do teste no app):* o 🔊 abre e fecha a faixa, como na primeira versão (a pessoa achou que a primeira linha sempre aberta e o ▾ gastavam espaço demais); fechada fica 🔊 e ⚙; aberta por conversa; padrão Esta conversa + Parar. *Emenda (2026-11-23, vagas livres):* a pessoa queria deixar espaços vazios ao arrastar, e antes só dava para organizar enchendo cada linha. A disposição passou a ser 6 vagas fixas, com `null` na vaga livre (gravada sem as livres do fim). Uma vaga livre guarda o lugar na faixa, e uma linha toda livre some, porque uma linha em branco acima do chat só gastaria espaço.
- Editor por arraste com `Client` no painel; plano B por botões onde não há `Client` ou ele falha.
- Disposição global (`$.store`); estado aberto/fechado da faixa por conversa (`$.state`).
- Desligar, mesmo só nesta conversa, descarrega o Kokoro. Pode cortar uma fala em andamento de outra conversa (aceito). A pré-carga ao ligar compensa a espera.
- O tempo de espera é configurável e vai ao servidor sem reiniciar.
- Descarregar = fechar o processo do servidor (não só soltar o modelo).
