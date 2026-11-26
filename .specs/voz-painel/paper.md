# PAPER — voz: painel de configurações, faixa personalizável e Kokoro sob demanda

**Estado:** FECHADO — aprovado em 2026-11-23. Segue para a SPECIFY (`.specs/voz-painel/spec.md`).
**Base:** branch `faixa-enxuta` (faixa só com 🔊, Parar, ⚙ Painel), protótipo `arraste` (Client com ponteiro, confirmado no app desktop em 2026-11-23).

## Fatia & enquadramento

Fecha três coisas que se apoiam umas nas outras:

1. **Painel lateral = o lugar das configurações.** Tudo que é escolhido de vez em quando mora nele.
2. **Faixa personalizável.** A pessoa escolhe, no painel, quais blocos aparecem na faixa acima do chat e em que ordem, arrastando.
3. **Kokoro sob demanda.** O mod continua instalado, com faixa e escolhas, mas o modelo (~500–600 MB no servidor residente, medido no Mac) sai da memória quando não é necessário.

Fora desta fatia: ver "Ainda NÃO desenhado".

## Visão geral & decisões globais

- **A faixa é para uso rápido; o painel, para configurar** (decidido em 2026-11-23).
- **Fixos na faixa:** o ícone 🔊/🔇 à esquerda (liga/desliga nesta conversa, um clique) e o ⚙ Painel à direita. Nunca escondíveis: são o caminho de volta ao painel.
- **Blocos móveis (6):** Esta conversa (seletor), Todas as conversas (seletor), Idioma, Voz, Ouvir amostra, Parar. Cada bloco ocupa **uma vaga**; **2 vagas por linha, até 6 vagas (3 linhas)**.
- **Padrão de fábrica:** um bloco na faixa, Parar. Resultado igual à faixa enxuta de hoje.
- **A disposição vale para todas as conversas** (`$.store`). Abrir ou fechar a faixa vale só para a conversa (`$.state`).
- **O servidor do Kokoro é um só para todas as conversas.** Descarregar nunca quebra nada: a próxima fala sobe o servidor de novo (~4 s).

## Design

### 1. Faixa

```
fechada:   [🔊]  [ bloco 1 ][ bloco 2 ]  [▾] [⚙]
aberta:    [🔊]  [ bloco 1 ][ bloco 2 ]  [▴] [⚙]
                 [ bloco 3 ][ bloco 4 ]
                 [ bloco 5 ][ bloco 6 ]
```

- A primeira linha (até 2 blocos) aparece sempre.
- **▾/▴** (fixo, ao lado do ⚙) expande ou recolhe as linhas 2 e 3. Ele só aparece quando há mais de 2 blocos na faixa. É a volta da mecânica de expandir, agora limitada às linhas extras.
- Com 0 blocos, a faixa fica só com 🔊 e ⚙.
- As vagas são fixas em porcentagem (50% cada), a mesma grade que a faixa já usou. O texto do idioma não mexe na largura.

### 2. Painel (seções, em coluna, 36 colunas)

1. **Estado:** "🔊 Falando nesta conversa" / "🔇 Muda nesta conversa"; aviso de `/voz setup` se o Kokoro não estiver instalado.
2. **Fala:** Esta conversa, Todas as conversas.
3. **Voz:** Idioma, Voz, Ouvir amostra, Parar.
4. **Faixa:** o editor (abaixo).
5. **Kokoro:** estado (carregado / descarregado / não instalado), botão **Descarregar agora** e seletor **Liberar memória após**: 5 min · 30 min (padrão) · 2 h · Nunca.

### 3. Editor da faixa (no painel)

- Um `Client` desenha as **6 vagas da faixa** (2 por linha, na ordem real) e, abaixo, a área **Fora da faixa** com os blocos que sobraram.
- **Arrastar** de uma vaga para outra troca os dois blocos. Arrastar para "Fora" tira o bloco da faixa, e os seguintes sobem. Arrastar de "Fora" para uma vaga põe o bloco nela, e o que estava lá vai para "Fora".
- Ao soltar, o `Client` envia a nova lista (`surface.post`). O mod valida (só ids conhecidos, sem repetir, no máximo 6), grava no `$.store` e redesenha a faixa e o painel.
- **Onde não há `Client`** (celular, VS Code): o editor vira uma lista com ✓/○ (na faixa ou fora) e ↑ ↓ por bloco. O resultado é o mesmo, só a interação muda.
- O `Client` usa estado local só durante o arraste. Fora dele, desenha a partir das props, para que uma mudança feita fora dele (por exemplo, por outro painel) apareça.
- Antes do primeiro layout, `surface.columns` é 0, então usa a largura do painel recebida nas props (lição do protótipo).

### 4. Kokoro sob demanda

O Kokoro **descarrega** (o mod chama a rota nova `POST /sair` e o servidor fecha) quando:

- a voz é desligada **nesta conversa** (decidido: descarrega também, mesmo que outra conversa esteja com a voz ligada);
- a voz é desligada em **todas as conversas**;
- a pessoa escolhe **Voz do sistema**;
- a pessoa aperta **Descarregar agora**;
- passa o tempo de **Liberar memória após** sem uso (já existe, fixo em 30 min; agora configurável).

O Kokoro **pré-carrega** (sobe em segundo plano, sem falar) quando a voz é ligada (nesta conversa ou em todas) ou quando uma voz do Kokoro é escolhida. Isso compensa o descarregamento mais agressivo: a primeira fala depois de religar não espera os ~4 s.

O tempo de espera vai ao servidor em cada pedido (`ocioso` no `/falar` e numa rota de pré-carga), sem precisar reiniciar. "Nunca" desliga o fechamento por tempo.

O estado do painel (carregado ou não) vem de um `GET /ping` ao desenhar. Com o servidor fora, a conexão é recusada na hora, então isso é barato.

## Emenda depois do teste no app (2026-11-23)

Com a feature no ar, a pessoa preferiu a mecânica da primeira versão. Agora **o 🔊 abre e fecha a faixa**: fechada mostra 🔊 e ⚙; aberta mostra todos os blocos ao lado do ícone. A primeira linha sempre visível com ▾/▴ ocupava espaço demais. Consequências:
- o ícone só mostra o estado da voz, não liga nem desliga;
- o padrão passa a ser Esta conversa + Parar, para que ligar e desligar continue a um clique de distância depois de abrir;
- o ▾/▴ sai.

## Alternativas descartadas

- **Arrastar na própria faixa:** a faixa é pequena e fica sempre à vista, o que facilita arrastar sem querer. Editar no painel é explícito.
- **Layout livre (tamanho e posição à vontade):** custo alto (área de soltura, colisões) sem necessidade real. Vagas fixas resolvem.
- **Só ✓/○ + ↑ ↓, sem arrastar:** funciona em toda parte, mas é pior no desktop, onde o arraste foi provado. Fica como plano B para onde não há `Client`.
- **Faixa grande sempre aberta (6 vagas visíveis):** ocupa até 3 linhas acima do chat o tempo todo. O ▾/▴ deixa as linhas extras escondidas até serem pedidas.
- **Esconder 🔊 ou ⚙:** a pessoa poderia perder o caminho de volta ao painel.
- **Descarregar só o modelo e manter o processo:** ganho pequeno sobre fechar o processo; o Python vazio gasta pouco.
- **Só encurtar o tempo de espera fixo:** toda primeira fala depois da pausa esperaria ~4 s, sem a pessoa escolher.
- **Não descarregar ao desligar só nesta conversa:** era a recomendação. A decisão foi descarregar também, com a pré-carga ao religar para reduzir a espera.

## Revisão por lentes — CONCLUÍDA

- **Problema real:** as dores são três: configuração espalhada (faixa e painel repetidos), faixa que cresce com cada opção nova e ~600 MB presos mesmo com a voz desligada. O desenho ataca as três. A personalização serve à faixa pequena, não é enfeite: cada pessoa põe à mão o que usa.
- **Alternativa mais simples:** existe (✓/○ + ↑ ↓, tempo fixo). Foi mantida como plano B para outras superfícies. O arraste fica porque o protótipo provou que é barato com vagas fixas.
- **Falha:** (a) lista gravada inválida (id desconhecido, repetido, versão velha) → o mod valida e cai no padrão. (b) `Client` falha num lugar (`ui.fault`) → o painel mostra o plano B. (c) Descarregar enquanto outra conversa fala → a fala é cortada e a próxima sobe o servidor de novo. **Mudou por causa desta lente:** entrou a pré-carga ao ligar, e ficou explícito que a fala em andamento de outra conversa é cortada. (d) Corrida entre `/sair` e uma pré-carga → o servidor novo só sobe depois que a porta é liberada (o `iniciar_servidor` já sai se a porta está ocupada; o mod tenta de novo, como já faz no `/falar`).
- **Reversibilidade:** alta. A lista da faixa é um valor no `$.store` com padrão; o descarregamento é comportamento do mod e do servidor, sem dado do usuário em jogo.
- **Acoplamento:** a rota `/sair`, o `ocioso` por pedido e a pré-carga mexem no `kokoro_servidor.py` e no `iniciar_servidor.py`, e precisam valer nos 3 sistemas. A faixa e o editor compartilham o catálogo de blocos (`controles()`), que vira a fonte única.
- **Quem mantém:** a regra das vagas é simples (índice = linha × 2 + coluna). O `Client` concentra a parte não óbvia, e as lições do protótipo vão em comentários e no STATE.
- **Fronteira:** sem tamanhos diferentes de bloco, sem disposição por conversa, sem blocos novos (velocidade etc.) nesta fatia.
- **Prova:** o arraste no app desktop está provado (protótipo). Falta provar o descarregar/recarregar em sequência rápida (de-risk 1).

## De-risk (ordem obrigatória)

1. **Ciclo descarregar → pré-carregar em sequência rápida** (desligar e religar em 1 s, nos três sistemas, começando pelo Mac): a porta 50721 libera a tempo? `ThreadingHTTPServer` usa `allow_reuse_address`, mas isso precisa ser medido.
2. **`Client` no painel junto com os seletores e redesenhos vindos do `$.store`:** o estado local não pode ficar velho quando a lista muda de fora.
3. **Celular / VS Code:** confirmar que o plano B (✓/○ + ↑ ↓) aparece onde o `Client` não existe, e que o `ui.fault` cai nele.

## Ainda NÃO desenhado

- Arrastar no celular e no VS Code (plano B só com botões).
- Blocos novos (velocidade da fala, outros) e blocos de tamanhos diferentes.
- Disposição da faixa por conversa.
- Melhorias no fluxo do `/voz setup` (instalar Python etc.).
- README, LICENSE, histórico limpo e abertura pública.
- Mostrar o consumo de memória exato no painel (por ora: carregado ou não).

## Handoff → SPECIFY

**Gate:** fechado (aprovado em 2026-11-23).
A spec deve assumir como fechado: os fixos (🔊 e ⚙), os 6 blocos móveis em até 6 vagas (2 por linha), a primeira linha sempre visível com ▾/▴ para o resto, o editor por arraste no painel com plano B por botões, o padrão "Parar", e o descarregamento nos cinco casos acima, com pré-carga ao ligar e tempo de espera configurável (5 min · 30 min · 2 h · Nunca).
