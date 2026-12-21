"""Fatores por família de entrega (análise do BL-029, versão 2).

Refaz as contas de docs/design/fatores/analise-fatores.md: a faixa de
referência por família (seção 4), a tabela anterior -> novo por papel
(seção 5), o efeito esperado no total (seção 6) e a precisão da conferência
opcional por amostra (seção 8).
Só usa a biblioteca padrão do Python 3. Não lê banco nem arquivo: todas as
entradas estão aqui embaixo e são PREMISSAS (ritmos de referência), não
medições deste time. Os cenários de efeito no total usam distribuições
HIPOTÉTICAS das horas de execução entre os papéis: a distribuição real só
existe no banco. Rodar: python3 docs/design/fatores/faixas_referencia.py
"""
import math

# Ritmo "tudo incluído" (ler o contexto, produzir, conferir), por hora.
# (mínimo, máximo). Unidade: palavras de documento pronto ou linhas de código
# pronto e testado.
HUMANO = {
    "documento": (150, 500),   # palavras por hora de trabalho focado
    "codigo": (15, 50),        # linhas por hora de trabalho focado
}
AGENTE = {
    "documento": (10_000, 30_000),  # palavras por hora de execução concluída
    "codigo": (600, 2_500),         # linhas por hora de execução concluída
}

# Família de entrega de cada papel (decisão do dono do painel em 21/12/2026)
# e fator anterior (time_agentes/catalogo_agentes.sql lido em 21/12/2026,
# antes da troca). None = papel sem fator (contava zero hora humana).
PAPEIS = [
    ("Product Owner", "documento", 22),
    ("Cientista de dados", "misto", None),
    ("Go-to-market", "documento", 115),
    ("Arquiteto", "documento", 63),
    ("UX/UI", "documento", 80),
    ("Dev Backend/DBA", "codigo", 36),
    ("Dev Frontend", "codigo", 52),
    ("QA", "misto", 31),
    ("Segurança/LGPD", "documento", 60),
    ("DevOps", "codigo", 75),
]


def faixa(familia):
    """Devolve (mínimo, centro, máximo) do fator da família."""
    if familia == "misto":  # metade documento, metade código
        d, c = faixa("documento"), faixa("codigo")
        return (min(d[0], c[0]), math.sqrt(d[1] * c[1]), max(d[2], c[2]))
    h_min, h_max = HUMANO[familia]
    a_min, a_max = AGENTE[familia]
    minimo, maximo = a_min / h_max, a_max / h_min
    return (minimo, math.sqrt(minimo * maximo), maximo)  # centro: média geométrica


def um_algarismo(x):
    """Arredonda para 1 algarismo significativo (63,2 -> 60; 167 -> 200)."""
    p = 10 ** math.floor(math.log10(x))
    return int(round(x / p) * p)


def dois_algarismos(x):
    p = 10 ** (math.floor(math.log10(x)) - 1)
    return int(round(x / p) * p)


print("Faixa de referência por família (horas humanas por hora de execução)")
for f in ("documento", "codigo", "misto"):
    mi, ce, ma = faixa(f)
    print(f"  {f:10s} mín {mi:6.1f}  centro {ce:6.1f}  máx {ma:6.1f}"
          f"  -> faixa {dois_algarismos(mi)} a {dois_algarismos(ma)},"
          f" centro arredondado {um_algarismo(ce)}")

print()
print("Papel                família    anter. centro  faixa        anter./centro dentro da faixa?")
for nome, f, atual in PAPEIS:
    mi, ce, ma = faixa(f)
    fx = f"{dois_algarismos(mi)} a {dois_algarismos(ma)}"
    if atual is None:
        print(f"{nome:20s} {f:10s} {'—':>5s}  {um_algarismo(ce):6d}  {fx:12s} {'—':>12s}  —")
    else:
        dentro = "sim" if mi <= atual <= ma else "NÃO"
        print(f"{nome:20s} {f:10s} {atual:5d}  {um_algarismo(ce):6d}  {fx:12s} {atual / ce:12.2f}  {dentro}")

print()
print("Tamanho da amostra da conferência opcional, Fase B (premissa: coeficiente de variação 1,0")
print("da razão horas humanas / duração entre execuções do mesmo papel)")
for n in (15, 30, 50, 100):
    erro = 1.0 / math.sqrt(n)
    print(f"  n = {n:3d}: erro-padrão relativo {erro:5.1%}; faixa de 90% aproximada ±{1.645 * erro:5.1%}")


# ---------------------------------------------------------------------------
# Regra de família (decisão do dono do painel em 21/12/2026, opção A):
# o fator do papel é o centro arredondado da sua família.
# ---------------------------------------------------------------------------
NOVO = {f: um_algarismo(faixa(f)[1]) for f in ("documento", "codigo", "misto")}

print()
print("Fator por família (centro arredondado):", NOVO)
print()
print("Papel                família    anterior  novo  novo/anterior")
for nome, f, atual in PAPEIS:
    if atual is None:
        print(f"{nome:20s} {f:10s} {'—':>8s}  {NOVO[f]:4d}  {'entra na soma':>13s}")
    else:
        print(f"{nome:20s} {f:10s} {atual:8d}  {NOVO[f]:4d}  {NOVO[f] / atual:13.2f}")

com_fator = [(n, f, a) for n, f, a in PAPEIS if a is not None]
ant = [a for _, _, a in com_fator]
nov = [NOVO[f] for _, f, _ in com_fator]
print()
print(f"Distância entre o maior e o menor fator: antes {max(ant)}/{min(ant)} ="
      f" {max(ant) / min(ant):.1f} vezes; depois {max(nov)}/{min(nov)} ="
      f" {max(nov) / min(nov):.1f} vezes")

razoes = [NOVO[f] / a for _, f, a in com_fator]
print()
print("Efeito no total da estimativa (novo total / total anterior)")
print(f"  Limites sem contar o Cientista de dados: de {min(razoes):.2f} a {max(razoes):.2f}"
      " (todas as horas no papel que mais cai / que mais sobe)")


def efeito(pesos):
    """pesos: parcela das horas de execução concluída de cada papel de PAPEIS."""
    antes = sum(p * (a or 0) for p, (_, _, a) in zip(pesos, PAPEIS))
    depois = sum(p * NOVO[f] for p, (_, f, _) in zip(pesos, PAPEIS))
    return depois / antes


n = len(PAPEIS)
sem_cd = [0 if a is None else 1 / (n - 1) for _, _, a in PAPEIS]
print(f"  Cenário hipotético 1, horas iguais nos 9 papéis que já tinham fator:"
      f" {efeito(sem_cd):.2f} ({efeito(sem_cd) - 1:+.0%})")
iguais = [1 / n] * n
print(f"  Cenário hipotético 2, horas iguais nos 10 papéis:"
      f" {efeito(iguais):.2f} ({efeito(iguais) - 1:+.0%})")
print("  Cenário hipotético 3, um papel com metade das horas e o resto igual entre os outros 9:")
res = []
for i, (nome, _, _) in enumerate(PAPEIS):
    pesos = [0.5 if j == i else 0.5 / (n - 1) for j in range(n)]
    res.append((efeito(pesos), nome))
for r, nome in sorted(res):
    print(f"    {nome:20s} {r:.2f} ({r - 1:+.0%})")
