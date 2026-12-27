---
title: Portas, Rotas e Certificados
description: Que portas o Rediacc abre, como expor mais e os limites de rotas HTTPS e de certificados.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: pt
sourceHash: "aac6e2c1d7e552d7"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Portas, Rotas e Certificados

Uma máquina não abre nenhuma porta até ser configurado um IP público com `rdc machine infra set <machine> --public-ipv4 <ip>`. A partir daí, fica aberto um pequeno conjunto fixo e tudo o resto permanece fechado até ser pedido.

## Portas abertas por omissão

| Porta | Protocolo | Finalidade |
|---|---|---|
| 80 | TCP | HTTP, tratado pelo Traefik |
| 443 | TCP | HTTPS, tratado pelo Traefik |
| 10000-10010 | TCP | Intervalo para o encaminhamento TCP gerido pelo Rediacc |

As portas 80 e 443 diferem das portas TCP em bruto. O proxy inverso verifica cada pedido numa tabela de encaminhamento explícita. Um pedido para um domínio sem serviço configurado recebe um 404 e nunca chega ao código da aplicação.

## Abrir outra porta

As portas de bases de dados, caches, brokers de mensagens, DNS e correio estão fechadas por omissão. Para expor uma porta de um serviço, acrescente etiquetas no seu ficheiro compose:

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

Para abrir uma porta para todos os serviços de uma máquina:

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

Evite expor externamente as portas de bases de dados ou de caches. Os serviços web usam rotas HTTPS automáticas, e os serviços de armazenamento ficam internos.

## Rotas HTTPS e certificados

Cada serviço com a etiqueta `rediacc.service_port` recebe automaticamente uma rota HTTPS. O número de rotas é limitado apenas pelo teto de 61 serviços do repositório.

Os certificados vêm do Let's Encrypt, que permite 50 novos por domínio registado por semana. A rapidez com que esse limite é atingido depende do [token da Cloudflare](/pt/docs/networking-tls#configure-issuance):

- **Com token**, cada repositório recebe um certificado wildcard na primeira implementação, e os seus forks usam-no. 50 repositórios novos sob um mesmo domínio numa semana atingem o limite.
- **Sem token**, cada endereço recebe um certificado próprio, pelo que um fork novo pede um por cada serviço web. 50 endereços novos numa semana atingem o limite.

## Relacionado

- [Rede](/pt/docs/networking)
- [Limites e Quotas](/pt/docs/limits)
