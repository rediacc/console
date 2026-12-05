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
sourceHash: "fc64105ce4d0a360"
sourceCommit: "ee7c0947f5b215a3c314a58358e6260795c50bbb"
---

# Rede

Cada repositório corre no seu próprio daemon Docker isolado, com o seu próprio intervalo de IPs de loopback. Um proxy inverso na máquina descobre os contentores em execução a partir das suas etiquetas e encaminha o tráfego da internet para eles, incluindo TLS e o reencaminhamento TCP/UDP. Esta página trata do modelo e de uma implementação completa. Os detalhes estão nas páginas filhas.

Para saber como os serviços obtêm IPs de loopback e o sistema de slots do `.rediacc.json`, consulte [Serviços](/pt/docs/services-networking).

## Isolamento de rede

O isolamento é automático e exige o kernel Linux 6.1 ou posterior.

- Os serviços ligam-se a `0.0.0.0` ou `127.0.0.1` como habitualmente. O kernel reescreve o endereço para o IP de loopback atribuído ao serviço.
- Uma ligação a um IP de loopback fora do intervalo `/26` do próprio repositório é bloqueada, pelo que um repositório não consegue alcançar outro. Os forks são a única exceção: as suas ligações ao intervalo do original são redirecionadas para os serviços do próprio fork (consulte [Limites](/pt/docs/limits)).

## Como funciona o encaminhamento

Correm dois componentes em cada máquina. O servidor de rotas descobre os contentores em todos os daemons dos repositórios e lê as suas etiquetas. O Traefik consulta o servidor de rotas a cada poucos segundos e aplica o resultado: encaminhamento HTTP/HTTPS, terminação TLS e reencaminhamento TCP/UDP.

Um contentor iniciado com `renet compose` torna-se encaminhável sem configuração manual do proxy. Atualizar o renet numa máquina reinicia brevemente o servidor de rotas. Entretanto, o Traefik continua a servir a última configuração conhecida, pelo que o tráfego não é interrompido e os contentores das aplicações não são tocados.

Dois níveis de etiquetas controlam o encaminhamento:

- **As etiquetas `rediacc.*`** são injetadas automaticamente. Um contentor só com elas recebe uma rota automática, `{service}.{repo}.{machine}.{baseDomain}`. Um fork recebe `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` sob o certificado wildcard do original, pelo que um fork não precisa de um novo certificado.
- **As etiquetas `traefik.*`** são escritas no ficheiro compose para domínios personalizados, TLS e entrypoints.

Consulte [Etiquetas de encaminhamento](/pt/docs/networking-labels) para os dois níveis.

## Implementar uma aplicação web

Isto implementa uma aplicação em `app.example.com` com TLS. A base de dados não tem etiquetas Traefik e fica interna.

1. Configure a máquina uma vez ([Configuração da Máquina](/pt/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email admin@example.com --cf-dns-token -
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

Execute as verificações na máquina com `renet proxy status`, `renet proxy routes` e `renet proxy health`.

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
