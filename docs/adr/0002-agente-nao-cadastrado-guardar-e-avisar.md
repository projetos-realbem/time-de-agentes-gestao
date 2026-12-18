# ADR 0002: execução de agente não cadastrado é guardada, e a gestão avisa

- **Status:** Aceito (decisão do dono). Desenho revisado pela Segurança/LGPD em 18/12/2026 (aprovado com ressalvas, já incorporadas abaixo). Tela do alerta aprovada pelo dono em 18/12/2026 (mockups v4).
- **Data:** 18/12/2026
- **Documentos:** `docs/design/monitor-horas/arquitetura-catalogo.md` (Decisão 2, opção 2b), `docs/design/monitor-horas/proposta.md` versão 4 (seções "Novos agentes" e "Gestão: agente não cadastrado e papel sem fator"), `docs/design/monitor-horas/mockup-gestao-pendente.html`, `docs/design/monitor-horas/contrato.md` (versão 2), `docs/design/monitor-horas/parecer-seguranca.md`.

## Contexto

Hoje o aviso de um agente fora da lista é recusado duas vezes (na função `ta-aviso` e no banco) e a execução se perde, sem alerta. Com o catálogo mudado por PR (ADR 0001), sempre haverá um intervalo entre o agente novo sair no plugin e o arquivo ser aplicado.

## Opções consideradas

- **2a. Recusar, como hoje.** Perde as execuções até o cadastro.
- **2b. Guardar como pendente e avisar na gestão.**
- **2c. Guardar e mostrar na hora.** Descartada: texto de terceiros na TV.

## Decisão

**Do dono:** 2b. A execução fica guardada, entra nos totais, nunca aparece no monitor, e a gestão alerta.

**Detalhamento técnico (Arquiteto):**

1. A função `ta-aviso` e o banco deixam de conferir a lista e passam a conferir só o **formato** do código: letras minúsculas sem acento, números e hífen; começa por letra; sem hífen no começo, no fim ou dobrado; de 2 a 40 caracteres. Expressão: `^[a-z][a-z0-9]*(-[a-z0-9]+)*$`.
2. Código no formato certo que não está na tabela `time_agentes.agentes`: o aviso de **início** cria uma linha "pendente" na tabela (só o código) e guarda a execução. Avisos de fim e de falha nunca criam pendente.
3. **No máximo 5 pendentes ao mesmo tempo.** O sexto código diferente é recusado e conta num alerta próprio. Os limites de volume por hora e por dia continuam valendo antes disso.
4. **Vitrine pública:** o código pendente nunca sai. As execuções dele entram só em somas sem código (`atividade.outros` e `periodo_30d`). O mesmo vale para agente desativado.
5. **Gestão:** alerta "agente ainda não cadastrado" com o código, e o cartão dele no fim da lista, marcado como pendente, sem estimativa.
6. **Sair de pendente:** incluir o código no arquivo do catálogo e aplicar (o histórico guardado aparece junto), ou descartar com `time_agentes._pendente_descartar('codigo')` no SQL Editor (apaga as execuções desse código). Não há tela para isso.

**Complementos de 18/12/2026 (parecer de Segurança e mockups v4 aprovados pelo dono):**

7. **Uma regra só para o formato (O4):** no banco, a função `time_agentes._codigo_valido`, usada em todos os pontos; confere o tamanho antes da expressão. Na `ta-aviso`, a mesma expressão, e um teste compara o texto das duas.
8. **O que o alerta mostra (R1):** para cada pendente, o código, quando apareceu e **quantas execuções** tem guardadas. A quantidade ajuda a perceber um código falso ou "reservado" antes de cadastrar. Sem apelido.
9. **Quem vê o quê:** gestores da ferramenta e administradores do painel veem o alerta, o código e o cartão. **Só o administrador** vê o caminho do arquivo e o comando de descarte; o gestor vê "avise um administrador do painel". O banco manda a mesma resposta para os dois, e a página decide pelo papel. É orientação de tela, não controle de acesso: o caminho e o comando não são segredo, e o comando só funciona no SQL Editor.
10. **Limite atingido:** as recusas do sexto código aparecem na gestão como alerta de limite do tipo `pendente` (quantas vezes e quando; o código recusado não é guardado).
11. **Monitor:** execução de pendente não conta em "Agentes usados hoje" nem em "● N rodando fora da tela". Entra só nas somas e na frase do rodapé "…de agente que não está no catálogo".
12. **Descarte no meio de um início (R2):** se o código for descartado enquanto um início dele está sendo gravado, o banco desfaz o aviso inteiro e a `ta-aviso` responde erro. Nada fica gravado pela metade. `_pendente_descartar` não tem privilégio elevado (sem `security definer`).
13. **Teste obrigatório (O2):** o texto do código pendente e do aposentado (antes chamado "inativo", ADR 0001) não aparece em nenhum lugar da resposta pública da vitrine.

## Consequências

- Nenhuma execução de agente novo se perde.
- Quem tem a chave de envio (ela vem embutida no plugin) pode criar até 5 códigos falsos. Eles não aparecem em página pública; aparecem para os gestores, como texto puro e dentro do formato. Com os 5 lugares ocupados, um agente novo de verdade volta a ser recusado até alguém descartar os falsos; a gestão avisa.
- Execuções falsas com código inventado entram nos totais públicos, como já podem entrar hoje com um código válido. Os limites de volume e o interruptor da chave continuam sendo a proteção.
- O código `qa` (errado; o certo é `qa-revisor`) deixa de ser recusado e vira pendente. O alerta na gestão mostra o engano.
- Alguém com a chave pode mandar execuções com o código de um agente que ainda vai ser lançado. Quando ele for cadastrado, essas execuções passam para o nome dele. Por isso o alerta mostra a data e a quantidade, e o passo de cadastro manda conferir antes de aplicar (ADR 0001).
- O gancho do plugin pode ter a sua própria lista dos dez agentes. Se tiver, o agente novo só envia aviso depois de o plugin ser atualizado. Se, ao contrário, ele mandar outros tipos de agente (por exemplo `general-purpose`), eles ocupam os lugares de pendente. **A confirmar** com quem mantém o plugin.
