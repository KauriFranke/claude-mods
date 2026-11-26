# DESIGN — voz-painel

**Fase:** 02 DESIGN · **Estado:** pré-aprovado pela pessoa ("pode fazer todo o resto com aprovação prévia", 2026-11-23)
**Spec:** [spec.md](spec.md) · **Paper:** [paper.md](paper.md)

## Componentes

```mermaid
flowchart LR
  subgraph mod [hooks/register.tsx]
    faixa[Faixa AbovePrompt] --> blocos[controles: catálogo de blocos]
    painel[Painel Pane] --> blocos
    painel --> editor[Editor: Client ou plano B]
    regras[faixa.ts: validar, soltar, mover] 
    editor -- "post {gesto}" --> msg[ui.message] --> regras --> store[(\$.store faixa)]
    kok[kokoro: carregar / descarregar / ociosidade]
  end
  editor -.Client.-> cli[hooks/editor-faixa.tsx]
  kok -- "GET /ping, POST /falar /sair /ocioso" --> srv[bin/kokoro_servidor.py]
  kok -- "run" --> ini[bin/iniciar_servidor.py] --> srv
```

## 1. Servidor (`bin/kokoro_servidor.py`, `bin/iniciar_servidor.py`)

- **Serve antes de carregar.** Reserva a porta, começa a atender numa thread e só então carrega o modelo. `GET /ping` responde `carregando`, `ok` ou `saindo`, sempre na hora (o `$.http.fetch` não tem tempo limite: o mod nunca pode ficar preso esperando).
- **`POST /falar` durante o carregamento** espera o modelo ficar pronto (até 60 s) e só então fala. Com isso, "subir e falar" vira um pedido só.
- **`POST /sair`** marca `saindo`, interrompe a fala, responde e fecha o servidor numa thread (o `shutdown()` não pode ser chamado da thread do `serve_forever`). Depois, `server_close()` libera a porta.
- **`POST /ocioso {"segundos": N}`**, e o campo opcional `ocioso` no `/falar`, trocam o tempo de espera na hora. `0` = nunca. O vigia confere a cada 1 s (antes, 30 s), o que importa para o caso de 5 min e para os testes com poucos segundos.
- **Valor inicial:** `iniciar_servidor.py [segundos]` passa `CLAUDE_VOZ_OCIOSO` ao processo.
- **Porta exclusiva no Windows.** O `HTTPServer` liga `SO_REUSEADDR`, que no Windows deixa **dois** servidores ocuparem a mesma porta, e aí a porta deixa de servir de trava contra dois modelos carregados. No Windows: `allow_reuse_address = False` e `SO_EXCLUSIVEADDRUSE`. No macOS e no Linux continua o `SO_REUSEADDR` (que lá só serve para religar logo após fechar).

## 2. Mod — Kokoro sob demanda (`register.tsx`)

- `pingKokoro($)` → `'ok' | 'carregando' | 'saindo' | 'fora'` (`fora` quando a conexão é recusada ou dá erro).
- `carregarKokoro($)`: só roda com o Kokoro instalado e o motor Kokoro. Tem um laço limitado (~12 s, passo de 300 ms):
  - `ok` / `carregando` → pronto;
  - `saindo` → espera e tenta de novo;
  - `fora` → roda `iniciar_servidor.py <ocioso>`. Se continuar `fora` 1,5 s depois de lançar (o novo perdeu a corrida pela porta para o que estava saindo), lança de novo, até 3 vezes.

  Um carregamento por vez: uma promessa compartilhada em variável do módulo.
- `descarregarKokoro($)`: `POST /sair`. Ignora falha (já estava fora).
- **Pré-carga sem atrasar (R4.4):** `void carregarKokoro($).catch(() => {})`.
- **Gatilhos:**
  - `ajustar(ligar=false)` → descarregar (já chamava `calar`);
  - `ajustar(ligar=true)` e voz Kokoro escolhida → pré-carregar;
  - `escolherVoz('sistema')` → descarregar;
  - botão "Descarregar agora" → descarregar.
- **`falarKokoro`:** tenta `/falar`. Se falhar, `await carregarKokoro` e tenta `/falar` de novo, até 3 vezes. O servidor segura o pedido enquanto carrega.
- **Tempo de espera:** chave `ocioso` no `$.store` (`5m` | `30m` | `2h` | `nunca`, padrão `30m`), convertida em segundos. Ao trocar → `POST /ocioso` (sem efeito se o servidor está fora). O valor também vai em todo `/falar` e na hora de lançar o servidor.

## 3. Disposição da faixa (`hooks/faixa.ts`, funções puras)

- `BLOCOS = ['aqui','todas','idioma','voz','amostra','parar']`, `MAX = 6`, `PADRAO = ['parar']`.
- `validarFaixa(v): Bloco[]`: filtra os ids conhecidos, tira repetidos, limita a 6. Lista vazia vinda de valor inválido → padrão. Lista vazia gravada de propósito → vazia (a pessoa tirou tudo).
- `foraDaFaixa(faixa)`: os `BLOCOS` que não estão na faixa, na ordem do catálogo.
- `soltar(faixa, de, para)` com `{ area: 'faixa' | 'fora', i }`. É a regra de R3.2–R3.5 e vive **só aqui**. O `Client` manda o gesto, não a lista nova, então a regra não é duplicada e o `Client` não guarda a disposição.
- `alternar(faixa, id)` e `mover(faixa, id, ±1)` para o plano B (R3.8–R3.9).
- Gravada em `$.store['faixa']`. Ler: `validarFaixa`, com `PADRAO` quando não há nada gravado.

## 4. Faixa (`ui.render` AbovePrompt)

```
[🔊] [ vaga | vaga ] [▾] [⚙]      ← linha 1 sempre
     [ vaga | vaga ]               ← linhas 2–3 só com faixaAberta
```

- Linha externa: o ícone (`flexShrink 0`), a coluna da grade (`flexGrow 1`), o ▾/▴ (se houver mais de 2 blocos) e o ⚙.
- Cada vaga é um `Box width="50%"`. Para os seletores: rótulo (42%) + seletor, como na grade antiga. Para os botões (Ouvir amostra, Parar): só o botão.
- `faixaAberta` volta como átomo de `$.state` (por conversa, padrão `false`). A chave é a mesma que existia antes do commit `325eb7c`: um valor velho gravado continua um booleano válido.

## 5. Editor (`hooks/editor-faixa.tsx`, módulo do `Client`)

- **Props:** `{ faixa, fora, nomes, largura, titulos: { faixa, fora } }`.
- **Coordenadas** (`ALTURA = 3` linhas por vaga):
  - y=0: título "Na faixa";
  - y=1..9: 3 linhas de 2 vagas, as vazias desenhadas tracejadas;
  - y=10: título "Fora da faixa";
  - y≥11: os blocos de fora, 2 por linha (pelo menos uma linha, que serve de área de soltura mesmo vazia).
- **Altura** (calculada no mod): `11 + 3 × max(1, ceil(fora/2))`.
- **Gesto:** down guarda `de`, move guarda `sobre`, up faz `post({ gesto: { de, para } })` quando muda algo. Estado local só durante o arraste. Fora dele, desenha a partir das props (R3.7).
- `onPointer` registrado a cada desenho. Largura = `surface.columns || props.largura`.
- **No mod:** `ui.message` → `soltar` → grava → `invalidate`. `ui.fault` → `clientFalhou = true` → invalidate → plano B.

## 6. Painel (`ui.render` Pane)

Seções com título em negrito, nesta ordem:

1. **Estado:** "🔊 Falando…" e o aviso de setup.
2. **Fala:** Esta conversa, Todas as conversas.
3. **Voz:** Idioma, Voz, Ouvir amostra, Parar.
4. **Faixa:** o `Client` (terminal/desktop e sem falha) ou o plano B.
5. **Kokoro:** "carregado / carregando / descarregado / não instalado", Descarregar agora (só se instalado) e Liberar memória após.

O widget continua igual.

## 7. Testes

- **`voz.test.tsx`:** o `motorFalso` ganha o `GET /ping` (resposta configurável) e registra os métodos.
- **Testes novos:**
  - vagas e ▾/▴;
  - disposição inválida;
  - soltar (pura, todos os casos);
  - arraste com `ui.pointer`;
  - plano B em `mobile`;
  - `ui.fault` → plano B;
  - descarregar nos gatilhos;
  - pré-carga ao ligar;
  - `ocioso` ao trocar;
  - painel em seções;
  - estado do Kokoro.
- **`bin/testar_servidor.py`** (manual, critério 3): sobe com `ocioso=5`; checa `carregando` → `ok`; `/sair` + relançar em menos de 1 s → `ok`; fecha sozinho depois de 5 s parado; com `ocioso=0`, não fecha.

## Alternativas descartadas (neste nível)

- **`fetch` com tempo limite para o ping:** a API não tem. Servir antes de carregar resolve na origem.
- **O `Client` mandar a lista nova pronta:** duplicaria a regra de soltar no `Client` e no plano B. Mandar o gesto deixa a regra num lugar só.
- **Reiniciar o servidor para trocar o tempo de espera:** recarregaria o modelo (~4 s) por causa de uma configuração.
