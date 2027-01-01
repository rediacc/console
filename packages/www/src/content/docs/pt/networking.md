---
title: "Rede"
description: "Como os serviços em repositórios isolados se tornam acessíveis: isolamento de rede no kernel, o proxy inverso, rotas automáticas e uma implementação completa."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: pt
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Rede

Cada repositório corre no seu próprio daemon Docker isolado, com a sua própria gama de endereços privados. Um proxy inverso na máquina descobre os contentores em execução a partir das suas etiquetas e encaminha o tráfego da internet para eles, incluindo TLS e o reencaminhamento TCP/UDP. Esta página trata do modelo e de uma implementação completa. Os detalhes estão nas páginas filhas.

Para saber como os serviços obtêm os seus endereços e o sistema de slots do `.rediacc.json`, consulte [Serviços](/pt/docs/services-networking).

## Isolamento de rede

O isolamento é automático e exige o kernel Linux 6.1 ou posterior.

- Os serviços ligam-se a `0.0.0.0` ou `127.0.0.1` como habitualmente. Cada um acaba mesmo assim no seu próprio endereço atribuído.
- Um repositório não consegue alcançar os serviços de outro repositório. Os forks são tratados da mesma forma: uma ligação que um fork faz aos endereços do original chega aos serviços do próprio fork, pelo que um fork nunca toca no original (consulte [Limites](/pt/docs/limits)).

## Como funciona o encaminhamento

Um proxy inverso Traefik em cada máquina deteta em segundos os contentores em execução de todos os repositórios, lê as suas etiquetas e aplica o resultado: encaminhamento HTTP/HTTPS, terminação TLS e reencaminhamento TCP/UDP.

Um contentor com a etiqueta `rediacc.service_port` iniciado com `renet compose` torna-se encaminhável sem configuração manual do proxy. Atualizar o agente Rediacc numa máquina não interrompe o tráfego: o proxy continua a servir a última configuração conhecida e os contentores das aplicações não são tocados.

Dois níveis de etiquetas controlam o encaminhamento:

- **As etiquetas `rediacc.*`** são injetadas automaticamente. Um serviço que também define `rediacc.service_port` recebe uma rota automática, `{service}.{repo}.{machine}.{baseDomain}`. Um fork recebe `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Com um token da Cloudflare, usa o certificado wildcard do original. Sem ele, cada endereço recebe [um certificado próprio](/pt/docs/networking-tls).
- **As etiquetas `traefik.*`** são escritas no ficheiro compose para domínios personalizados, TLS e entrypoints.

Consulte [Etiquetas de encaminhamento](/pt/docs/networking-labels) para os dois níveis.

## Implementar uma aplicação web

Isto implementa uma aplicação em `app.example.com` com TLS. A base de dados não tem etiquetas Traefik e fica interna.

1. Configure a máquina uma vez ([Configuração da Máquina](/pt/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Aponte um registo A `app.example.com` para o IP público da máquina ([DNS e portas](/pt/docs/networking-dns-ports)).
3. Acrescente etiquetas ao serviço no `docker-compose.yml`:

   ```yaml
   services:
     webapp:
       image: myregistry/webapp:latest
       labels:
         - "traefik.enable=true"
         - "traefik.http.routers.webapp.rule=Host(`app.example.com`)"
         - "traefik.http.routers.webapp.entrypoints=websecure,websecure-v6"
         - "traefik.http.routers.webapp.tls.certresolver=letsencrypt"
         - "traefik.http.services.webapp.loadbalancer.server.port=3000"
     postgres:
       image: postgres:17
   ```

4. Inicie o repositório a partir de um Rediaccfile cujo `up()` execute `renet compose -- up -d`:

   ```bash
   rdc repo up my-app
   ```

Em segundos, a rota é descoberta e um certificado é pedido, e o `https://app.example.com` fica ativo.

## Resolução de problemas

O agente Rediacc na máquina informa sobre o estado do proxy, as suas rotas e o estado de saúde delas. A partir da estação de trabalho:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| Problema | Causa | Solução |
|---|---|---|
| Serviço em falta nas rotas | Contentor parado ou etiquetas em falta | Verifique o contentor no daemon do repositório e as suas etiquetas |
| Certificado não emitido | O DNS não aponta para a máquina, ou o token da Cloudflare é inválido | Verifique a resolução DNS e as permissões do token |
| 502 Bad Gateway | A aplicação não está a escutar em `loadbalancer.server.port` | Faça coincidir a porta com a da aplicação |
| Porta TCP inacessível | Porta não registada | Execute `rdc machine infra set <machine> --tcp-ports ...` e depois `rdc machine infra push` |
| Relay (STUN/TURN) inacessível | Endereços guardados em cache no arranque | Recrie o serviço depois de alterações de DNS ou de IP |

## Relacionado

- [Etiquetas de encaminhamento](/pt/docs/networking-labels)
- [Certificados TLS](/pt/docs/networking-tls)
- [DNS e portas](/pt/docs/networking-dns-ports)
- [Serviços](/pt/docs/services)
- [Configuração da Máquina](/pt/docs/setup)
