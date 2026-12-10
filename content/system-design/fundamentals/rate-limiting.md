---
title: Algoritmos de rate limiting
order: 9
---

## Para que serve

Rate limiting protege o sistema de abuso (scraping, brute force no login), de clientes com bug que entram em loop, e garante uso justo entre clientes e tiers de plano. Também protege dependências caras (provedor de SMS) e o seu orçamento.

Onde aplicar: no **API Gateway / middleware**, antes da lógica cara. Chave do limite: API key, userId, IP, endpoint — ou combinações.

## Os quatro algoritmos

### 1. Fixed window counter
Conta requests por janela fixa (`ratelimit:user42:12:05` com `INCR` + `EXPIRE 60`).
- Simples e barato (um contador por chave).
- Problema de **borda**: 100 requests às 12:05:59 + 100 às 12:06:00 = 200 em 2 segundos.

### 2. Sliding window log
Guarda o timestamp de cada request (sorted set no Redis); remove os mais velhos que a janela e conta.
- Preciso.
- Memória O(número de requests) por chave — caro em alto volume.

### 3. Sliding window counter
Combina a janela atual e a anterior com peso: `estimado = atual + anterior × (fração da janela anterior ainda dentro do intervalo)`.
- Quase tão preciso quanto o log, com memória de dois contadores. Ótimo compromisso (usado pela Cloudflare).

### 4. Token bucket
Um balde com capacidade `C` recebe `r` tokens por segundo; cada request consome um token; sem token → `429`.
- Permite **bursts** controlados (até C) mantendo a taxa média r. Natural para APIs (Stripe, AWS).
- Estado pequeno: `tokens` + `lastRefill`. Recarga calculada preguiçosamente a cada request.

```
capacidade 10, recarga 1 token/s

 t=0   [##########] 10  → burst de 10 requests passa
 t=0   [          ]  0  → request 11: 429
 t=3   [###       ]  3  → 3 requests passam
```

**Leaky bucket** é o parente: requests entram numa fila e saem a taxa constante — suaviza o tráfego (bom para proteger uma dependência a jusante), mas adiciona latência.

## Distribuído

Com dezenas de servidores, o contador precisa ser compartilhado — normalmente **Redis**. Cuidados:
- **Atomicidade**: ler, calcular e escrever num **script Lua** (ou `INCR` atômico), senão dois servidores leem o mesmo valor e ambos deixam passar.
- **Latência**: uma ida ao Redis por request (~1 ms). Alternativa: limite local aproximado por nó + sincronização periódica.
- **Falha do Redis**: decidir **fail-open** (deixa passar — disponibilidade) ou **fail-closed** (bloqueia — segurança, ex. login).
- **Multi-região**: dividir o limite entre regiões ou aceitar imprecisão.

## Resposta ao cliente

`429 Too Many Requests` + `Retry-After` + `X-RateLimit-Limit/Remaining/Reset`. Clientes bem-feitos (inclusive seu app mobile) leem esses headers e fazem backoff em vez de martelar.

## Do lado do cliente

Rate limiting também se faz no app: **debounce** em busca enquanto digita, **throttle** em eventos de scroll/localização, batching de eventos de analytics. Menos requests = menos bateria e menos dados.

## Na entrevista

- "I'd use a token bucket per API key, stored in Redis and updated atomically with a Lua script, because it allows short bursts while enforcing the average rate."
- "A fixed window has the boundary problem — a client can send twice the limit around the window edge."
- "If Redis is unavailable I'd fail open for regular endpoints but fail closed for login, to protect against brute force."
- "On the mobile side I debounce search input and honor Retry-After when I get a 429."
