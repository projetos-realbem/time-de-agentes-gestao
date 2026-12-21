# ADR 0004: agente sem fator fica sem estimativa até alguém definir

- **Status:** Substituído em parte pelo ADR 0005 (decisão do dono em 21/12/2026). Ver a nota logo abaixo.
- **Data:** 18/12/2026
- **Documentos:** `docs/design/monitor-horas/arquitetura-catalogo.md` (pergunta 4), `docs/design/monitor-horas/proposta.md` versão 4 (textos da faixa e da gestão), `docs/design/monitor-horas/mockup-gestao-pendente.html`, `docs/design/monitor-horas/contrato.md` (versão 2).

> **Nota de 21/12/2026: substituído em parte pelo ADR 0005** (`0005-fator-por-familia-de-entrega.md`).
>
> **Deixa de valer:** a regra de que agente novo do catálogo fica sem fator até alguém definir (agora ele entra com o fator da sua família de entrega: documento 60, código 40, misto 50); o descarte da opção "fator provisório"; e a frase do Contexto que dá os fatores como vindos da mediana das estimativas manuais do painel antigo (o dono confirmou que eram uma estimativa inicial, sem medição). O Cientista de dados passa a ter fator.
>
> **Continua valendo:** os itens 1 a 5 do detalhamento técnico. O campo `fator` aceita `null`; agente não cadastrado (pendente) e papel sem fator ficam fora da soma; o banco avisa quando a soma ficou incompleta; os textos "Estimativa · exclui papéis sem fator" (TV) e "Não inclui {Nome}, sem fator." (gestão) são os mesmos; e definir ou trocar um fator é um PR no arquivo do catálogo.
>
> O texto abaixo fica como foi escrito em 18/12/2026.

## Contexto

O fator de cada papel (horas de uma squad humana por hora de execução concluída) veio da mediana das estimativas manuais do painel antigo. Um agente novo não tem esse histórico. Hoje só o Cientista de dados está sem fator, e as telas dizem isso com um texto fixo ("Sem o Cientista de dados").

## Opções consideradas

- **Sem estimativa até alguém definir o fator.**
- **Fator provisório** (por exemplo, a mediana dos outros papéis). Descartada: daria aparência de medida a um número sem base.

## Decisão

**Do dono:** agente novo sem fator fica sem estimativa até alguém definir. O texto "Sem o Cientista de dados" vira genérico.

**Detalhamento técnico (Arquiteto):**

1. No arquivo do catálogo, `fator` pode ser vazio (`null`). Papel sem fator fica fora da soma da estimativa. O mesmo vale para agente pendente (ADR 0002).
2. O banco avisa quando a soma ficou incompleta: na gestão, a lista dos códigos sem fator que tiveram execução concluída no período; na vitrine pública, só verdadeiro ou falso (`sem_fator`), sem dizer quais.
3. Definir o fator depois é um PR no arquivo do catálogo (ADR 0001).
4. **Textos (mockups v4, aprovados pelo dono em 18/12/2026):**
   - na TV, o complemento "Estimativa · exclui papéis sem fator", sem citar o papel, porque o servidor não informa qual é;
   - na gestão, "Não inclui {Nome}, sem fator." com 1 papel; "Não inclui {Nome 1} e {Nome 2}, sem fator." com 2; "Não inclui {N} papéis sem fator." a partir de 3. Os nomes saem do catálogo; agente pendente aparece pelo código.
5. Com menos de 10 execuções concluídas no período, a TV não mostra a estimativa ("—"; texto do complemento em ADR 0003, item 6), e o aviso de papel sem fator também não aparece (ADR 0003).

## Consequências

- A estimativa total pode ficar abaixo do real enquanto houver papel sem fator; as duas telas dizem isso.
- Definir o fator de um papel recalcula os últimos 30 dias inteiros desse papel (ADR 0003): na gestão, na hora; na TV, quando a foto dos números públicos avançar.
- Os fatores continuam públicos (estão no repositório), mas a vitrine não os devolve, porque o monitor não precisa deles.
