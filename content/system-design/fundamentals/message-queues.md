---
title: Filas de mensagens e processamento assíncrono
order: 2
---

## A ideia

Nem tudo precisa acontecer dentro do request do usuário. Enviar email, gerar thumbnail, integrar com o ERP, fazer fan-out de um post: o serviço publica uma mensagem numa fila e responde rápido (`202 Accepted`); **workers** consomem e processam no próprio ritmo.

```
Produtor (API) ──► [ Fila / Tópico ] ──► Worker 1
                                    ──► Worker 2
                                    ──► Worker N   (escala horizontal)
                         │
                         └──► DLQ (mensagens que falharam N vezes)
```

## Benefícios

- **Desacoplamento**: produtor não conhece consumidores nem depende da disponibilidade deles (o ERP pode estar fora; a mensagem espera).
- **Absorção de picos (load leveling)**: fila cresce no pico e esvazia depois; o banco não recebe a avalanche.
- **Escala independente**: mais workers quando a fila cresce.
- **Resiliência**: retries automáticos sem o usuário esperar.

## Fila vs log (SQS/RabbitMQ vs Kafka)

| | Fila (SQS, RabbitMQ) | Log (Kafka, Kinesis) |
|---|---|---|
| Modelo | mensagem consumida e removida | log append-only retido por dias |
| Consumidores | competem pela mensagem | vários grupos leem o mesmo stream de forma independente |
| Ordem | geralmente sem garantia (SQS FIFO tem) | ordem garantida **por partição** |
| Replay | não | sim (reposicionar offset) |
| Uso típico | jobs, tarefas | eventos, event sourcing, analytics, CDC |

Para ordem por entidade no Kafka, use a entidade como **chave de partição** (ex. `orderId`, `conversationId`).

## Garantias de entrega

- **At-most-once**: pode perder, nunca duplica.
- **At-least-once**: nunca perde, pode duplicar — o padrão realista.
- **Exactly-once**: na prática, é **at-least-once + consumidor idempotente** (dedupe por ID da mensagem, upsert, unique constraint).

Regra de ouro: **todo consumidor precisa ser idempotente**.

## Padrões importantes

- **Retry com backoff exponencial + jitter** e limite de tentativas; depois, **Dead Letter Queue** para inspeção manual e reprocessamento.
- **Outbox pattern**: gravar o evento numa tabela `outbox` na **mesma transação** do dado de negócio; um relay publica na fila. Evita o problema de "salvei no banco mas a publicação falhou" (dual write). Funciona igual no app mobile offline.
- **Backpressure**: limitar a taxa de consumo para não derrubar o recurso a jusante (provedor de SMS, ERP).
- **Pub/Sub**: um evento (`order.created`) consumido por vários serviços (email, estoque, analytics).
- **Visibility timeout** (SQS): a mensagem fica invisível enquanto o worker processa; se ele morrer, ela volta para a fila.

## Custos

Consistência eventual (o usuário pode não ver o resultado na hora), mais infraestrutura para operar, debugging distribuído (use correlation IDs e tracing), e monitoramento de **consumer lag** — a métrica que diz se você está ficando para trás.

## Na entrevista

- "I'd make this asynchronous: the API writes the order and returns 202, and a worker integrates with the ERP through a queue, so the ERP being slow or down doesn't affect the user."
- "Delivery is at-least-once, so consumers must be idempotent — I'd dedupe by message ID."
- "To avoid the dual-write problem I'd use the outbox pattern."
- "I'd partition the Kafka topic by conversation ID so messages in the same conversation stay ordered."
