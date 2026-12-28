---
title: "Configuração do Tráfego Público"
description: "Defina o domínio base, os endereços públicos e o contacto TLS de uma máquina e faça depois push da configuração do proxy."
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: pt
sourceHash: "3458c86c13ab5afb"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Configuração do Tráfego Público

Uma máquina que serve repositórios na internet precisa de um domínio base, dos seus endereços públicos e de um contacto TLS. Estas definições de infraestrutura ficam guardadas na configuração, e um push implementa o proxy inverso que encaminha o tráfego para os serviços dos repositórios.

## Configurar uma máquina

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| Opção | Âmbito | Descrição |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | Máquina | Endereço IPv4 público |
| `--public-ipv6 <ip>` | Máquina | Endereço IPv6 público |
| `--base-domain <domain>` | Máquina | Domínio base das aplicações |
| `--cert-email <email>` | Configuração | Endereço que o Let's Encrypt recebe para os certificados. Não envia avisos de expiração |
| `--cf-dns-token <token>` | Configuração | Token de API DNS da Cloudflare para o desafio do certificado |
| `--tcp-ports <ports>` | Máquina | Portas TCP adicionais a reencaminhar, separadas por vírgulas (`25,143,993`) |
| `--udp-ports <ports>` | Máquina | Portas UDP adicionais a reencaminhar (`53`) |

As opções com âmbito de máquina aplicam-se a uma máquina. As opções com âmbito de configuração (`--cert-email`, `--cf-dns-token`) são definidas uma vez e partilhadas por todas as máquinas da configuração. Os pontos de entrada do proxy existem apenas para as famílias de endereços que estão configuradas.

Reveja o resultado:

```bash
rdc machine infra show server-1
```

## Fazer push da configuração

```bash
rdc machine infra push server-1
```

O push implementa o agente Rediacc correspondente, configura o proxy inverso e os seus serviços e cria registos DNS na Cloudflare para a máquina (`server-1.example.com` e `*.server-1.example.com`) quando existe um token DNS. Os registos em falta são criados, os endereços alterados são atualizados e os registos corretos são deixados em paz. Sem token, o DNS é ignorado com um aviso.

Os registos wildcard por repositório são criados pelo `rdc repo up`.

## Verificar o resultado

1. Execute `rdc machine infra show server-1` para confirmar as definições guardadas.
2. Implemente um repositório cujo serviço tenha uma etiqueta `rediacc.service_port`.
3. Abra o URL que o `rdc repo up` imprime no fim da implementação.

As novas rotas ficam ativas alguns segundos depois de uma implementação.

## Partilhar certificados entre máquinas

Os certificados ficam em cache na configuração. O `rdc machine infra tls push <machine>` copia a cache para uma máquina, o `tls pull` transfere dela e o `tls status` lista o inventário em cache. Consulte [Rede](/pt/docs/networking) para o fluxo dos certificados.

## Relacionado

- [Rede](/pt/docs/networking) para etiquetas, encaminhamento e registos DNS
- [Configuração da Máquina](/pt/docs/setup) para a configuração base
- [Aprovisionamento na Nuvem](/pt/docs/setup-cloud-provisioning), que pode configurar a infraestrutura automaticamente
