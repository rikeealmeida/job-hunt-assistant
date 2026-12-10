---
title: Tempo real — WebSocket vs SSE vs long polling
order: 7
---

## O problema

HTTP clássico é request-response: o cliente pergunta, o servidor responde. Para chat, tracking de entregador, notificações ao vivo e dashboards, o **servidor precisa empurrar** dados. Opções, da mais simples à mais poderosa:

```
Short polling:  C──req──►S  ◄─vazio─   (a cada 5 s, mesmo sem novidade)
Long polling:   C──req──►S  ...espera até ter dado (ou timeout 30 s)... ◄─dado─  C──req──►S
SSE:            C──GET──►S  ◄─evento─ ◄─evento─ ◄─evento─   (stream HTTP, só servidor→cliente)
WebSocket:      C══upgrade══S  ◄═══ frames nos dois sentidos ═══►
```

## Short polling

O cliente pergunta periodicamente. Trivial, funciona em qualquer lugar, mas desperdiça requests e tem latência de até o intervalo. Ótimo **fallback** e suficiente para coisas lentas (status de pedido a cada 30 s).

## Long polling

O servidor segura o request até ter algo novo (ou timeout), responde, e o cliente reabre imediatamente. Quase tempo real, funciona atrás de qualquer proxy. Custos: overhead de reabrir conexões, mais difícil garantir ordem, servidor segura muitos requests abertos.

## Server-Sent Events (SSE)

Uma resposta HTTP que nunca termina (`Content-Type: text/event-stream`), onde o servidor escreve eventos. **Unidirecional** (servidor → cliente). Vantagens: HTTP puro (funciona com LBs, HTTP/2 multiplexa), reconexão automática no navegador com `Last-Event-ID` para retomar de onde parou. Ideal para: feed ao vivo, tracking do entregador no app do cliente, progresso de jobs, streaming de respostas de LLM. O cliente envia dados por requests REST normais.

## WebSocket

Upgrade de uma conexão HTTP para um canal TCP **full-duplex** e persistente com frames leves. Ideal para: chat, jogos, colaboração em tempo real, qualquer coisa com muita troca nos dois sentidos e baixa latência. Custos:
- **Stateful**: cada conexão vive num servidor específico → precisa de session store + pub/sub para rotear mensagens entre servidores (backplane do SignalR, adapter Redis do Socket.IO).
- LB L4 ou L7 com suporte a upgrade, timeouts longos.
- Você implementa por conta própria: heartbeat, reconexão, ack, retomada após queda.
- Deploys precisam drenar conexões.

Bibliotecas como **Socket.IO** e **SignalR** adicionam reconexão, rooms, fallback para long polling e acks.

## Mobile: as restrições reais

- **Em background, o socket morre**: iOS suspende o app em segundos; Android tem Doze. A solução é **push notification** (APNs/FCM) para acordar/avisar, e sincronizar ao voltar para foreground.
- Redes móveis trocam de IP (Wi-Fi ↔ 4G): espere reconexões frequentes; reconecte com **backoff exponencial + jitter**.
- **Bateria**: heartbeat a cada 30-60 s só em foreground; o rádio celular acordando custa caro.
- Após reconectar, **sincronize o que perdeu** (`since=lastSeq`) — nunca assuma que o stream não teve buracos.

## Como escolher

| Necessidade | Escolha |
|---|---|
| Atualizações raras, simplicidade | polling |
| Servidor → cliente, alto volume, HTTP padrão | SSE |
| Bidirecional, baixa latência (chat, colaboração) | WebSocket |
| App em background | push notification |

## Na entrevista

- "The customer only needs to receive the courier's position, so SSE is enough — it's plain HTTP and reconnects with Last-Event-ID. For chat I'd use WebSockets because traffic goes both ways."
- "WebSocket servers are stateful, so I'd keep a session registry in Redis and use pub/sub to route messages between gateways."
- "On mobile I don't rely on the socket in the background; I use push notifications and sync missed messages when the app comes back to the foreground."
- "I've shipped real-time features with Socket.IO and SignalR, so I know the reconnection and backplane pieces well."
