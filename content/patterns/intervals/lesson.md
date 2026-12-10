## Intuição

Pegue as reuniões do dia e desenhe-as numa linha do tempo. Bagunçadas, é difícil ver quais se sobrepõem. Depois de **ordenadas pelo horário de início**, o problema fica local: um intervalo só pode se sobrepor ao **bloco que está aberto agora**, ou seja, ao último que você guardou. Quase todo problema de intervalos é **sort + uma varredura**.

O teste de sobreposição que vale decorar: `[a, b]` e `[c, d]` se sobrepõem se e somente se **`a < d && c < b`** (troque por `<=` se intervalos que só se encostam contarem).

## Quando usar

Pistas no enunciado:

- A entrada é uma lista de **pares `[start, end]`**: reuniões, reservas de hotel, janelas de manutenção, faixas de números.
- Os verbos **merge**, **insert**, **overlap**, **conflict**, **cover**.
- **"Minimum number of rooms/platforms/machines"**: é o **pico de sobreposições**, contado com heap ou com dois ponteiros (inícios e fins ordenados).
- **"Can attend all meetings?"**: ordene e veja se algum `start[i] < end[i-1]`.
- **"Minimum intervals to remove"** / **"minimum arrows to burst balloons"**: guloso, **ordenando pelo fim**.
- "Employee free time", interseção de duas agendas, gaps entre horários.

**Contra-pista**: se os intervalos são **subarrays contíguos de um array** ("maior subarray com soma ≤ k"), o padrão é sliding window, não intervals.

## Como funciona

**Merge intervals:**

1. Ordene por `start`.
2. Coloque o primeiro em `merged`.
3. Para cada intervalo seguinte `cur`:
   - Se `cur.start <= last.end`: sobrepõe, então `last.end = max(last.end, cur.end)`.
   - Senão: `merged.push(cur)`.

**Insert interval** (a lista já está ordenada e sem sobreposição), em três fases num único loop O(n):

1. Copie todos os que terminam **antes** do novo começar (`end < new.start`).
2. Funda todos os que se sobrepõem ao novo (`start <= new.end`), expandindo `new` com min/max.
3. Adicione `new` e copie o resto.

**Meeting rooms II:**

- Com min-heap: ordene por início. Para cada reunião, se o topo da heap (o término mais cedo) ≤ início atual, faça `pop` (a sala ficou livre). Depois faça `push` do término atual. A resposta é o tamanho máximo da heap.
- Com dois ponteiros: ordene inícios e fins separadamente (como no template). Cada início antes do próximo fim exige uma sala nova.

**Guloso por fim** (remover o mínimo para não haver sobreposição): ordene por `end` e mantenha o intervalo que termina primeiro, porque ele deixa mais espaço para os próximos. Conte quantos conflitam e descarte esses.

## Armadilhas comuns

- **Esquecer de ordenar**, ou ordenar com `sort()` sem comparador em JS (ordem de string!).
- **`last.end = cur.end` em vez de `max`**: falha quando `cur` está contido em `last`.
- **Encostar conta ou não?** `[1,3]` e `[3,5]` se fundem? Em merge, geralmente sim. Em reuniões, geralmente uma pode começar quando a outra termina. **Pergunte ao entrevistador** e ajuste `<` / `<=`.
- **Mutar a entrada** sem querer (ao ordenar ou alterar `last[1]`, que pode ser referência ao array original). Copie se importar.
- **Ordenar pela chave errada**: merge e rooms ordenam por início; o guloso de remoção mínima ordena por fim.
- **Intervalo vazio ou lista vazia**: trate antes de acessar `sorted[0]`.

## Variações

- Merge intervals / insert interval.
- Meeting rooms I (há conflito?) e II (quantas salas).
- Non-overlapping intervals / minimum arrows (guloso por fim).
- Interval list intersections (dois ponteiros sobre duas listas ordenadas).
- Employee free time (merge de todas as agendas e depois os gaps).
- **Line sweep**: transforme cada intervalo em eventos `(+1 no start, -1 no end)`, ordene e acumule. Generaliza o "pico de sobreposição".

## Na entrevista

- *"Once the intervals are sorted by start time, each interval can only overlap with the last merged one, so a single pass is enough. Overall O(n log n), dominated by the sort."*
- *"The number of rooms is really the maximum number of meetings happening at the same time, so I'll track end times in a min-heap and reuse a room whenever the earliest one has ended."*
- *"Quick clarification: if one meeting ends at 10 and another starts at 10, do they conflict?"*
