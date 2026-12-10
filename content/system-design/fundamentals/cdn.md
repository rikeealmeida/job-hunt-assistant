---
title: CDN (Content Delivery Network)
order: 6
---

## O que é

Uma CDN é uma rede de servidores (**edge / PoPs**) espalhados pelo mundo que cacheiam conteúdo perto do usuário. Um usuário em Belém baixa a imagem de um PoP em Fortaleza ou São Paulo, não do servidor de origem na Virgínia. Resultado: menos latência (dezenas de ms em vez de centenas), menos carga e banda na origem, e proteção contra picos e DDoS.

```
Usuário ──► Edge PoP (perto) ──hit──► responde do cache
                    │
                    └─miss──► Origin shield ──► Origem (S3 / API)
```

## O que colocar na CDN

- **Estático**: imagens, vídeos, JS/CSS, fontes, bundles do app web, arquivos de OTA update.
- **Mídia gerada por usuário**: fotos de feed em várias variantes (thumb, médio, full; WebP/AVIF).
- **Respostas de API públicas e iguais para todos**: catálogo, config/feature flags por plataforma, snapshot inicial de sync.
- **Vídeo**: streaming adaptativo (HLS/DASH) em segmentos cacheáveis.

Não coloque respostas personalizadas sem cuidado — risco de servir dados de um usuário para outro. Use `Cache-Control: private` ou não cacheie.

## Controle de cache

- `Cache-Control: public, max-age=31536000, immutable` para arquivos com hash no nome (`app.3f9a1c.js`, `photo_abc_720.webp`): cache "para sempre", e uma nova versão ganha um novo nome. Essa é a melhor forma de invalidação: **não precisar invalidar**.
- `s-maxage` controla só a CDN; `max-age` o navegador/cliente.
- `stale-while-revalidate`: serve o velho enquanto busca o novo em background.
- `ETag` / `If-None-Match` → `304 Not Modified` economiza banda.
- **Purge/invalidação** explícita existe, mas é lenta (segundos a minutos) e às vezes cobrada — use para emergências.
- **Cache key**: cuidado com query strings e headers que fragmentam o cache (`Vary`).

## Push vs pull

- **Pull** (o padrão): a CDN busca na origem no primeiro miss.
- **Push**: você envia o conteúdo antecipadamente — útil para lançamentos de arquivos grandes.

## Recursos de edge

- **Redimensionamento on-the-fly**: `?w=720&fmt=webp` gera a variante na edge (Cloudflare Images, imgix, CloudFront + Lambda).
- **URLs assinadas** com expiração para conteúdo privado (fotos de pedidos, documentos).
- **Edge functions**: lógica simples perto do usuário (redirects, A/B, auth leve).
- **Origin shield**: uma camada intermediária que reduz os misses que chegam à origem.

## Mobile

Para apps, a CDN importa ainda mais: redes móveis têm alta latência. Combine CDN + cache em disco no app + pedir a variante do tamanho exato da tela. Uploads também podem ir direto para o object storage via **URL pré-assinada**, sem passar pela sua API.

## Na entrevista

- "Images go to S3, and we serve them through a CDN with several pre-generated sizes, so the client requests exactly the width it renders."
- "Static assets use content-hashed filenames with a one-year immutable cache, so we never need to purge."
- "The feature-flag snapshot is the same for every user on a platform, so it's a perfect fit for the CDN with ETags."
- "I'd never cache personalized responses at the edge without a private cache key."
