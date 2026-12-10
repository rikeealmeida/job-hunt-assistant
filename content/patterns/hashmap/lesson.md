## Intuição

Quase todo problema de array resolvido com dois loops aninhados esconde a mesma pergunta: "para este elemento, **já vi** algum outro que combina com ele?". O loop interno responde isso varrendo tudo de novo, em O(n). Um `Map` (ou `Set`) responde em O(1): você guarda o que já passou e consulta na hora.

A troca é simples e vale ouro em entrevista: **memória O(n) em troca de tempo O(n)** no lugar de O(n²). Quando o entrevistador pergunta "can you do better?", na maioria das vezes a resposta é um HashMap.

## Quando usar

Procure estas frases no enunciado:

- **"dois números que somam X"**, "par com diferença K": para cada `x`, procure o **complemento** (`target - x`) no Map.
- **"conte"**, "frequência", "mais frequente", "aparece exatamente uma vez", "tem duplicado?".
- **"agrupe"** itens equivalentes: anagramas, palavras com o mesmo padrão, pontos na mesma reta.
- **comparar coleções**: "é anagrama de", "a revista tem as letras do bilhete?", "interseção".
- **"quantos subarrays somam K"**: Map de prefix sums já vistos (soma atual − K apareceu antes?).

Contra-pista: se o array já vem **ordenado** e pedem O(1) de espaço, pense em two pointers antes.

## Como funciona

**Padrão complemento (uma passada):**
1. Crie um Map vazio `valor → índice` (ou `valor → contagem`).
2. Para cada elemento `x`, calcule o que você precisa (`need = target - x`).
3. Se `need` está no Map, achou a resposta.
4. Senão, guarde `x` no Map e siga.

Repare na ordem: **consulta primeiro, insere depois**. Assim você nunca combina um elemento com ele mesmo.

**Padrão frequência/agrupamento:**
1. Defina a **chave**: o próprio valor, ou uma assinatura canônica (letras ordenadas, contagem de 26 letras, tupla `"r,c"`).
2. Percorra uma vez, acumulando contagem ou lista por chave.
3. Responda olhando o Map (máximo, quem tem contagem 1, os valores agrupados...).

## Armadilhas comuns

- **Usar o mesmo elemento duas vezes**: inserir antes de consultar faz `[5]` com target 10 "achar" 5+5.
- **Chave de array em JS/TS**: `map.set([1,2], ...)` compara por referência. Serialize (`"1,2"`) ou use número codificado.
- **Assinatura cara demais**: ordenar cada palavra custa O(k log k); com alfabeto pequeno, um vetor de 26 contagens dá O(k).
- **Esquecer o espaço**: diga em voz alta que a solução usa O(n) de memória. O entrevistador quer ver que você conhece o trade-off.
- **Map quando um array basta**: se as chaves são `a-z` ou `0..n`, um array de tamanho fixo é mais rápido e simples.

## Variações

- **HashSet**: só precisa saber "existe?" (duplicados, maior sequência consecutiva, ciclo visitado).
- **Prefix sum + Map**: subarrays com soma K, ou com o mesmo número de 0s e 1s.
- **Map + outra estrutura**: LRU cache (Map + lista duplamente ligada), top-K frequentes (Map + heap ou bucket sort).
- **Dois Maps**: mapeamento bijetor (padrão de palavras, strings isomórficas).

## Na entrevista

- *"The brute force compares every pair, which is O(n²). I can trade space for time by storing what I've already seen in a hash map, so each lookup is O(1) and the whole thing is a single O(n) pass."*
- *"For each number I'll check whether its complement is already in the map before inserting it, so I never pair an element with itself."*
- *"The cost is O(n) extra space for the map. If memory were tight and the input were sorted, I'd switch to two pointers instead."*
