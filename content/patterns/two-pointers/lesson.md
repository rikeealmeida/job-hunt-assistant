## Intuição

Imagine um array ordenado e a pergunta "existe um par que soma 10?". A força bruta testa todos os pares: O(n²). Mas olhe para as pontas: se `menor + maior` passa de 10, o maior **não serve com ninguém** (até o menor valor estoura). Descarte-o. Se a soma é pequena demais, o menor não serve com ninguém. Descarte-o.

Cada comparação elimina uma ponta inteira, e é por isso que dois índices andando um em direção ao outro resolvem em O(n), com O(1) de memória. A ideia central é: **a estrutura do input (ordem, simetria) permite decidir qual ponteiro mover com segurança.**

## Quando usar

Pistas no enunciado:

- **"sorted array"**: a palavra mais forte. Ordenado + par/tripla com soma X = two pointers.
- **"in-place"**, "O(1) extra space", "sem array auxiliar": remover duplicatas, mover zeros para o fim, particionar.
- **palíndromo**, "inverta", "compare começo e fim".
- **"maior área/container"** entre duas linhas.
- **mesclar** duas sequências ordenadas, ou checar se uma é subsequência da outra.

Se o array **não** é ordenado e você precisa dos índices originais, prefira HashMap. Se pedem um **trecho contíguo** com restrição, é sliding window (que é uma forma especial de two pointers).

## Como funciona

**Pontas opostas (soma num array ordenado):**
1. `left = 0`, `right = n - 1`.
2. Enquanto `left < right`: calcule `nums[left] + nums[right]`.
3. Igual ao alvo → resposta. Menor → `left++` (precisa crescer). Maior → `right--` (precisa diminuir).

**Mesma direção (leitor/escritor):**
1. `write = 0`. `read` percorre o array todo.
2. Quando `nums[read]` deve ser mantido, copie para `nums[write]` e avance `write`.
3. No fim, `write` é o novo tamanho. Tudo in-place, O(1) de espaço.

**Para 3Sum/4Sum:** ordene, fixe um elemento com um loop externo e rode two pointers no restante. O(n²) para 3Sum.

## Armadilhas comuns

- **Aplicar em array não ordenado**: a lógica de descarte só vale com ordem. Se ordenar, lembre do custo O(n log n) e que os índices originais se perdem.
- **`left <= right` em vez de `<`**: no problema de par, isso faz um elemento ser somado com ele mesmo.
- **Duplicatas no 3Sum**: depois de achar uma tripla, pule valores iguais nos dois ponteiros (e no loop externo) para não repetir respostas.
- **Container de água**: mova sempre o ponteiro da **menor** altura. Mover o maior nunca melhora a área.
- **Não justificar o movimento**: o entrevistador quer ouvir *por que* é seguro descartar aquela ponta.

## Variações

- **Fast/slow pointers** (Floyd): detectar ciclo, achar o meio, número "feliz". Um anda 1, o outro anda 2.
- **Dutch national flag**: três ponteiros (low, mid, high) para ordenar 0s, 1s e 2s numa passada.
- **Dois arrays**: um ponteiro em cada para merge, interseção ou "is subsequence".
- **Sliding window**: os dois andam na mesma direção mantendo um trecho contíguo válido.

## Na entrevista

- *"Since the array is sorted, I can use two pointers from both ends. If the sum is too small, the left value can't pair with anything, so I move left forward; if it's too big, I move right back."*
- *"Each step discards one candidate for good, so it's O(n) time and O(1) space, versus O(n²) for checking every pair."*
- *"If the input weren't sorted, I'd either sort first for O(n log n) or use a hash map for O(n) time with O(n) space."*
