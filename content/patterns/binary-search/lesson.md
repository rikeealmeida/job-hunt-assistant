## Intuição

Binary search não é só "procurar um número num array ordenado". A ideia geral é: se existe uma pergunta sim/não cujas respostas, ao longo de um intervalo, ficam **false, false, false, true, true, true**, você acha a fronteira testando o meio e descartando metade do intervalo a cada passo. Isso dá O(log n): um milhão de posições em ~20 passos, um bilhão em ~30.

Pensar em "**primeiro true**" resolve quase todas as variações com um único template, sem decorar cinco versões diferentes.

## Quando usar

- **Array ordenado** e pedem melhor que O(n), ou o enunciado exige **O(log n)**.
- **"primeira/última ocorrência"**, "ponto de inserção", "menor elemento maior que X".
- **Array ordenado rotacionado**: uma das metades sempre está ordenada.
- **Busca na resposta**: "menor capacidade/velocidade/tempo tal que dá para terminar", "maximize o mínimo". A pista é a **monotonicidade**: se X funciona, X+1 também funciona.
- Intervalo de valores **enorme** (até 10⁹) e uma checagem barata para um candidato.

Se não existe essa ordem (nem nos dados, nem na resposta), binary search não se aplica.

## Como funciona

1. Defina o intervalo `[lo, hi]` de candidatos (índices do array, ou valores possíveis da resposta).
2. Defina `ok(x)`: monotônica, false para os pequenos e true para os grandes.
3. Enquanto `lo <= hi`: `mid = lo + (hi - lo) / 2` (divisão inteira).
   - `ok(mid)` true → `mid` é candidato; guarde em `ans` e procure mais à esquerda: `hi = mid - 1`.
   - false → a resposta está à direita: `lo = mid + 1`.
4. Ao terminar, `ans` é o primeiro true (ou -1 se não existe).

Para "última posição com X", inverta: guarde o candidato e vá para a direita. Na **busca na resposta**, `ok` é uma simulação (ex.: "com velocidade v, termino em h horas?"), e o custo total vira O(n · log R).

## Armadilhas comuns

- **Loop infinito**: com `while (lo < hi)` e `lo = mid` (sem +1), o intervalo pode parar de encolher. Usar `lo <= hi` com `mid ± 1` e uma variável `ans` evita isso.
- **Overflow**: `(lo + hi) / 2` estoura em Java/C++ com valores grandes; `lo + (hi - lo) / 2` é o hábito seguro.
- **Esquecer que JS divide em float**: use `Math.floor` (ou `>> 1`). Em Dart, `~/`.
- **Retornar na primeira igualdade** quando pedem a primeira/última ocorrência.
- **Limites errados na busca na resposta**: o `lo` precisa ser um valor possível (ex.: velocidade 1, não 0) e o `hi` precisa garantir que funciona (ex.: o maior elemento).

## Variações

- **Lower/upper bound**: primeira posição `>= x` e primeira `> x`. Contagem de x = diferença entre as duas.
- **Rotated sorted array**: compare `nums[mid]` com `nums[hi]` para saber qual metade está ordenada.
- **Peak element**: compare `nums[mid]` com `nums[mid+1]` e suba a ladeira.
- **Matriz ordenada**: trate como um array de `rows * cols` e converta o índice em `(i / cols, i % cols)`.
- **Busca na resposta**: Koko e as bananas, capacidade de envio, dividir array minimizando a maior soma.

## Na entrevista

- *"The array is sorted, so instead of a linear scan I'll binary search for the first index where the value is at least the target, which is O(log n)."*
- *"There's no sorted array here, but the answer space is monotonic: if speed k works, any faster speed also works. So I'll binary search on the answer and check each candidate in O(n)."*
- *"That gives O(n log M), where M is the maximum value. Testing every value would be O(n · M)."*
