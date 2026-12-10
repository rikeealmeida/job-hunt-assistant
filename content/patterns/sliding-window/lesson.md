## Intuição

Você quer o melhor **trecho contíguo** de um array ou string. A força bruta testa todos os O(n²) trechos e recalcula cada um do zero. Mas dois trechos vizinhos compartilham quase tudo: de `[i..j]` para `[i..j+1]` só **entrou um elemento**. Então mantenha uma **janela** `[left, right]` e um estado incremental (soma, contagem, Set de caracteres): some o que entra pela direita e subtraia o que sai pela esquerda.

Como `left` e `right` só andam para frente, cada elemento entra e sai uma única vez: O(n).

## Quando usar

A pista número 1 é **contíguo**: "subarray", "substring", "consecutive elements". Combine com:

- **"maior"/"menor"/"mais longo"/"mais curto"** trecho que satisfaz uma condição.
- **"de tamanho k"**, "a cada k dias": janela **fixa**.
- **"sem repetidos"**, "no máximo K distintos", "contém todos os caracteres de T", "no máximo K trocas".
- soma/produto de trecho com **valores não negativos**.

Contra-pistas: "**subsequence**" (não contígua) costuma ser DP ou two pointers em duas strings. Soma de subarray com **negativos** costuma ser prefix sum + HashMap (ou Kadane para soma máxima).

## Como funciona

**Janela variável (o caso mais comum):**
1. `left = 0`, estado vazio.
2. Para cada `right` de 0 a n-1: **inclua** `nums[right]` no estado.
3. **Enquanto** a janela violar (ou satisfizer, se buscamos a menor) a condição: atualize a resposta se for o caso, **remova** `nums[left]` e faça `left++`.
4. Atualize a resposta com `right - left + 1` no lugar certo:
   - **menor janela válida** → dentro do while (enquanto válida, registra e encolhe);
   - **maior janela válida** → depois do while (encolheu até voltar a ser válida, registra).

**Janela fixa k:** some `nums[right]`; se `right >= k`, subtraia `nums[right - k]`; a partir de `right >= k - 1`, avalie.

O segredo é escolher o **estado** que torna "a janela é válida?" uma checagem O(1): soma, `Map<char, count>`, número de caracteres distintos, quantos requisitos já foram satisfeitos.

## Armadilhas comuns

- **Usar `if` em vez de `while` para encolher**: às vezes é preciso tirar vários elementos de uma vez.
- **Esquecer de desfazer o estado** ao mover `left`: decrementar a contagem e, se chegar a 0, remover a chave do Map.
- **Off-by-one no tamanho**: a janela `[left, right]` tem `right - left + 1` elementos.
- **Negativos**: com valores negativos, encolher não diminui a soma garantidamente. A lógica quebra.
- **Recalcular a janela inteira a cada passo** (ex.: `Math.max(...slice)`): volta para O(n·k). Para máximo/mínimo de janela, use um deque monotônico.

## Variações

- **Fixa vs. variável**: decida logo no início qual é a sua.
- **"Exatamente K"** = `atMost(K) - atMost(K - 1)`, usando duas janelas "no máximo".
- **Minimum window substring**: Map de necessidades + contador de quantos requisitos estão satisfeitos.
- **Máximo da janela deslizante**: deque monotônico guardando índices.

## Na entrevista

- *"The problem asks for a contiguous substring with a constraint, so I'll use a sliding window: expand the right pointer, and shrink from the left whenever the window becomes invalid."*
- *"I'll keep a frequency map of the current window so checking validity is O(1)."*
- *"Both pointers only move forward, so each element is added and removed at most once: O(n) time, and O(k) space for the map, where k is the alphabet size."*
