---
title: Idempotência e retries
order: 8
---

## O problema

Redes falham de formas ambíguas. O app envia "criar pedido", o servidor processa, mas a resposta se perde (timeout, túnel, troca de Wi-Fi para 4G). O app **não sabe** se o pedido foi criado. Se tentar de novo sem cuidado, cria dois pedidos. Se não tentar, pode perder o pedido.

```
App ──POST /orders──► Servidor  (pedido criado ✓)
App ◄──── ✗ resposta perdida ───
App ──POST /orders (retry)──► Servidor  → pedido duplicado?! 
```

A solução: tornar a operação **idempotente** — executar 1 ou N vezes tem o mesmo efeito.

## Idempotência por natureza

- `GET`, `PUT` (substituir o recurso inteiro) e `DELETE` são idempotentes por definição HTTP.
- `POST` não é. "Incrementar saldo" não é; "definir saldo = 100" é.
- Prefira modelar operações como **estado** em vez de **ação**: `PUT /posts/1/like {liked: true}` em vez de `POST /toggle-like`.

## Idempotency key

Para operações não idempotentes (pagamento, criar pedido), o cliente gera um **ID único** (UUID) por intenção e o envia em todas as tentativas:

```
POST /orders
Idempotency-Key: 7f3c1e9a-...
```

O servidor:
1. Procura a chave (Redis `SET NX` ou tabela com **unique constraint**).
2. Se nova: processa e grava `chave → resposta` (com TTL, ex. 24 h).
3. Se já existe e terminou: devolve a **mesma resposta** sem reprocessar.
4. Se já existe e está em processamento: `409` ou aguarda.

Essencial: gravar a chave e o efeito **na mesma transação**, senão há janela para duplicar. É o modelo da API do Stripe.

Em apps offline-first, o ID gerado no cliente (UUID/ULID do pedido ou `opId` da outbox) faz esse papel naturalmente: o servidor faz upsert por esse ID.

## Retries bem feitos

- Repita só erros **transitórios**: timeouts, `5xx`, `429`, erros de conexão. **Não** repita `400`, `401`, `403`, `422`.
- **Backoff exponencial**: 1 s, 2 s, 4 s, 8 s... até um máximo.
- **Jitter** (aleatoriedade): sem ele, mil clientes que falharam juntos tentam de novo juntos (thundering herd) e derrubam o servidor de novo. `sleep = random(0, base * 2^tentativa)`.
- **Respeite `Retry-After`**.
- **Limite de tentativas** e depois: DLQ (backend) ou estado `failed` visível ao usuário com botão de reenviar (mobile).
- **Retry budget**: limitar retries a uma % do tráfego para não multiplicar a carga durante um incidente. Cuidado com retries em várias camadas (app + gateway + serviço = tentativas multiplicadas).
- **Circuit breaker**: após muitas falhas, pare de chamar a dependência por um tempo e falhe rápido (Polly no .NET).
- **Timeouts** sempre definidos — sem timeout não há retry.

## Consumidores de fila

Filas entregam **at-least-once**, então consumidores precisam ser idempotentes: dedupe por ID da mensagem, upsert, ou checar estado antes de agir ("pedido já está faturado? ignore").

## Na entrevista

- "Mobile networks fail in ambiguous ways, so every write from the app carries a client-generated idempotency key, and the server stores the result keyed by it."
- "I'd retry only transient errors, with exponential backoff and jitter, and respect Retry-After."
- "The queue is at-least-once, so the consumer dedupes by message ID — effectively exactly-once processing."
- "I'd add a circuit breaker around the ERP integration so a slow ERP doesn't exhaust our threads."
