# Ajuste: tabela de itens da aba Backlog

Tela: `#/projeto/<slug>`, aba Backlog, lista de itens por grupo.
Arquivos envolvidos: `docs/app.css` (linhas 138-151, 160 e 204) e `docs/app.js`
(`montarItens`, cabeçalho na linha 2099; `linhaItem`, linha 2108).
Visual atual mantido: cores, selos, tipografia, raios e espaçamentos não mudam.
Nível de acessibilidade: WCAG 2.1 AA.

## 1. Causa confirmada

O diagnóstico preliminar está certo, com um detalhe a mais sobre o desalinhamento.

1. **O modo tabela depende da janela, não da lista.** A grade de 6 colunas liga com
   `@media (min-width:1024px)`. No print (janela de 1316px), o `main` tem 1200px de
   largura máxima, 16px à esquerda e 500px à direita por causa do painel aberto
   (`body.com-painel main`): sobram cerca de 684px para a lista.
2. **As colunas fixas não cabem.** 90+130+150+110+130 = 610px, mais 5 vãos de 12px = 670px,
   mais o padding da linha (24px) = 694px no cabeçalho e 696px na linha (com a borda).
   Passa dos 684px disponíveis, e a coluna `1fr` fica no seu mínimo.
3. **Por que "Título" quebra letra a letra.** `1fr` equivale a `minmax(auto, 1fr)`: o
   mínimo é o min-content do conteúdo. Com `body{overflow-wrap:anywhere}`, o min-content
   de um texto é a largura de uma letra. No cabeçalho, a coluna encolhe até uma letra.
4. **Por que o cabeçalho não alinha com as linhas.** O cabeçalho e cada linha são grades
   separadas, e cada uma calcula a própria coluna `1fr`. Nas linhas, a coluna do título
   tem um selo com `white-space:nowrap` (por exemplo "🔒 Segurança"), por isso o mínimo
   fica do tamanho do selo (perto de 100px). No cabeçalho, o mínimo é uma letra. Resultado:
   o título tem uma largura no cabeçalho e outra em cada linha, e as colunas da direita se
   deslocam de forma diferente em cada linha. A borda de 1px que só a linha tem soma 2px a
   esse desalinhamento.
5. **"Item de segurança" + selo 🔒 Segurança não é defeito.** "Item de segurança" é o
   título neutro que o banco grava quando o título original não passa na regra N3
   (`time_agentes._titulo_neutro_ok`, migration 20261215b, linha 487). O selo vem de
   `classe = 'seguranca'`. A repetição é esperada; veja a sugestão no fim.

## 2. Comportamento desejado

### 2.1 Quem decide o modo é a largura da lista

- Cada grupo (o `section` que envolve o cabeçalho e a `ul.itens`) passa a ser um
  **contêiner de consulta**: `container-type: inline-size`.
- **Modo tabela quando a largura do grupo for de 860px ou mais**; abaixo disso, **modo
  cartão**. A regra é `@container (min-width: 860px)`, nunca uma media query da janela.
- O estilo base (sem consulta) é o modo cartão. Navegador sem suporte a container query
  fica no modo cartão, que sempre funciona.
- Saem as regras de viewport que hoje controlam a lista: o bloco
  `@media (min-width:1024px)` das linhas 146-150, a linha 151
  (`@media (max-width:1023px){.item .col-dep{display:none}}`) e a linha 204
  (`@media (max-width:1023px){.item{display:flex...}}`). O resto do arquivo não muda,
  inclusive o `padding-right:500px` do painel.

Justificativa do limite: a soma dos mínimos abaixo (764px) + 5 vãos (60px) + padding (24px)
+ borda (2px) = 850px. 860px deixa 10px de folga. Com o painel aberto numa janela comum
(lista de cerca de 685px), a lista fica em cartão, que lê melhor que uma tabela espremida.

### 2.2 Colunas no modo tabela

Uma única definição de colunas, usada pelo cabeçalho e pelas linhas (variável CSS no
contêiner, por exemplo `--cols-backlog`):

| Coluna | Largura | Observação |
|---|---|---|
| Id | 80px | `white-space:nowrap`. Ids como "BL-012" ou "SEG-03" cabem com folga em mono 15px. |
| Título | `minmax(240px, 1fr)` | Fica com toda a sobra. Nunca abaixo de 240px. |
| Prioridade | 96px | Cabe "Sem prioridade" em 13px e os selos P1/P2/P3. |
| Situação | 140px | Cabe o selo mais longo de situação. |
| Prazo | 104px | Data ou "Concluído em dd/mm/aaaa" quebra em duas linhas por palavra. |
| Depende de | 112px | Lista de ids quebra por vírgula/espaço. |

O mínimo de 240px do título é o que impede o colapso. As células da linha usam
`align-items:start` (alinhar ao topo, não ao centro), para que um título em duas linhas
não desloque visualmente os selos das colunas vizinhas.

### 2.3 Cabeçalho alinhado com as linhas

- O cabeçalho usa **a mesma variável de colunas**, o mesmo `gap` (`var(--e1) var(--e3)`),
  o mesmo padding lateral (`var(--e3)`) e uma **borda de 1px transparente** igual à da
  linha (`border:1px solid transparent`). Assim as duas caixas têm exatamente a mesma
  largura interna.
- Como a coluna do título tem largura fixa mínima e a sobra é dividida igual, todas as
  linhas e o cabeçalho ficam com as mesmas colunas, seja qual for o conteúdo.
- O cabeçalho só aparece no modo tabela (base `display:none`; `display:grid` dentro da
  consulta de contêiner). Continua `aria-hidden="true"`, como hoje.
- Texto do cabeçalho em `white-space:nowrap` (são palavras curtas e as colunas comportam).

### 2.4 Como o título quebra

- Na coluna do título e no cabeçalho: `overflow-wrap: break-word` (no lugar do
  `anywhere` herdado do body) e `min-width: 0`. Com isso o texto quebra **entre
  palavras**; só uma palavra que sozinha não cabe na linha inteira (um caminho ou URL
  muito longo) é partida, e mesmo assim ocupando a linha toda.
- Os selos (🔒 Segurança, ⚠ Sumiu do arquivo) ficam **numa linha abaixo do título**,
  dentro da mesma célula: o título como bloco e os selos num `flex-wrap` com `gap:6px`.
  Assim o selo não disputa espaço com o título nem muda a largura da coluna.
- O título não é cortado com reticências: aparece inteiro, quantas linhas precisar.

### 2.5 Modo cartão (lista abaixo de 860px)

Mantém o que já existe hoje abaixo de 1024px, só que acionado pela largura da lista:

```
┌─────────────────────────────────────────────┐
│ BL-012                                      │  id (mono, text-2)
│ Revisar a política de retenção dos registros│  título, peso 600, quebra por palavra
│ [🔒 Segurança]                              │  selos do título, quando houver
│ [P1] [◐ Em andamento]   Prazo: 20/12/2026   │  selos e prazo em flex-wrap, gap 6px 8px
└─────────────────────────────────────────────┘
```

- Linha 1: id. Linha 2: título (largura total). Linha 3: selos do título, quando houver.
  Linha 4: prioridade, situação e "Prazo: …", que quebram para a linha seguinte se não
  couberem.
- "Depende de" continua oculto no cartão (está no painel do item), como hoje.
- O rótulo "Prazo:" (`.rot-m`) aparece só no cartão.
- Área de toque: o cartão inteiro é o botão, com altura mínima de 44px (já é).
- Sem rolagem horizontal em nenhuma largura a partir de 320px.

## 3. Critérios de aceite

Medir a largura do `section` do grupo pelo inspetor do navegador. Testar em tema claro e
escuro, com um grupo que tenha ao menos: um item de segurança ("Item de segurança" +
selo), um item "Sumiu do arquivo", um título com mais de 80 caracteres e um item
concluído ("Concluído em …").

**Lista com 1200px (janela larga, painel fechado)**
1. Modo tabela, com o cabeçalho Id | Título | Prioridade | Situação | Prazo | Depende de.
2. A borda esquerda de cada coluna do cabeçalho coincide com a das células das linhas,
   em todas as linhas do grupo, com tolerância de 1px (conferir no inspetor o `left` de
   cada célula).
3. Nenhuma palavra do cabeçalho quebra; "Título" fica numa linha só.
4. Selos de segurança e "Sumiu do arquivo" aparecem abaixo do título, não ao lado.

**Lista com cerca de 685px (janela de ~1316px com o painel lateral aberto)**
5. Modo cartão, sem cabeçalho de colunas e sem rolagem horizontal.
6. Abrir e fechar o painel troca entre cartão e tabela sem recarregar a página (a
   consulta é pelo contêiner).
7. O título quebra só entre palavras; nenhuma palavra comum aparece partida.

**Lista de 860px exatos e de 850px (limite)**
8. Com 860px: tabela, coluna do título com 240px ou mais, nada transborda.
   Com 850px: cartão.

**Celular, 375px de largura de janela**
9. Modo cartão, sem rolagem horizontal, cartões ocupando a largura toda.
10. Id, título, selos do título e a linha de selos/prazo nessa ordem; prioridade e situação
    legíveis e com o rótulo "Prazo:".

**Em qualquer largura**
11. Zoom do navegador em 200% numa janela de 1316px: a lista vira cartão e nada quebra
    letra a letra.
12. A ordem de leitura do leitor de tela não muda: id, título, selos, prioridade,
    situação, prazo, depende de (quando visível). O foco visível do botão do item continua
    como hoje.
13. Cores, selos, fontes e raios iguais aos atuais nos dois temas.

## Sugestão para o Product Owner (não faz parte deste ajuste)

Quando o título é o neutro "Item de segurança", a linha diz a mesma coisa duas vezes
("Item de segurança" + "🔒 Segurança"). Opções: manter como está (zero risco), ou mostrar
nesses casos o título em cor secundária (`--text-2`). Não recomendo esconder o selo, porque
ele é o que identifica a classe também nos itens que mantêm um título neutro próprio
(por exemplo "Segurança: ajuste no módulo de anexos").
