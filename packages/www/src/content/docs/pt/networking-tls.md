---
title: "Certificados TLS"
description: "Certificados Let's Encrypt automáticos, cobertura wildcard, exportação de certificados para um repositório e sincronização da cache do cliente."
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: pt
sourceHash: "e4f19b9d0ef98f0e"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Certificados TLS

Os certificados são emitidos automaticamente através do Let's Encrypt com o desafio DNS-01 da Cloudflare. As credenciais são definidas uma vez por configuração e partilhadas por todas as máquinas. A renovação acontece na máquina cerca de 30 dias antes da expiração, sem qualquer ação.

## Configurar a emissão

1. Crie um token de API da Cloudflare com `Zone:DNS:Edit` nos domínios a proteger.
2. Guarde-o e faça push da configuração:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email admin@example.com --cf-dns-token -
   rdc machine infra push server-1
   ```

Sem o token, os certificados wildcard não podem ser emitidos. O HTTP continua a funcionar e o HTTPS não.

## O que recebe cada rota

- **As rotas automáticas** usam um wildcard por repositório, `*.marketing.server-1.example.com`, pedido no primeiro `rdc repo up`.
- **Os forks** reutilizam o wildcard do original e nunca desencadeiam um novo pedido.
- **As rotas de domínio personalizado** (`rediacc.domain`) usam um wildcard ao nível da máquina, `*.server-1.example.com`.
- **As rotas com `tls.certresolver=letsencrypt`** recebem nomes wildcard acrescentados a partir do nome de anfitrião da rota.

## Usar um certificado dentro de um contentor

Um serviço que lê ele próprio os ficheiros de certificado, como um servidor de correio, adere com a etiqueta `rediacc.cert_export=true` no seu contentor encaminhado. A máquina escreve então os certificados dos anfitriões indicados nas regras Traefik desse repositório na montagem do repositório:

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

Só são exportados os anfitriões do próprio repositório, pelo que nenhum repositório pode receber o certificado de outro. Os ficheiros são atualizados a cada poucos minutos e sempre que as rotas mudam. Monte o diretório só de leitura a partir do ficheiro compose. Um ficheiro compose num subdiretório como `mail/` chega lá através do diretório pai:

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

Se `data/tls/<domain>/` ficar vazio, verifique três coisas:

1. O contentor encaminhado tem `rediacc.cert_export=true`.
2. O domínio aparece numa das suas regras `Host` ou `HostSNI` do Traefik e tem um certificado emitido.
3. A exportação está instalada. O `rdc machine infra push <machine>` instala-a juntamente com o proxy; execute-o de novo em caso de dúvida.

## Cache de certificados do lado do cliente

A CLI guarda na configuração uma cópia comprimida dos certificados emitidos, indexada pelo domínio base. Permite que várias máquinas partilhem certificados e serve de inventário offline.

| Ação | Comando |
|---|---|
| Obter de uma máquina | `rdc machine infra tls pull <machine>` |
| Enviar para uma máquina | `rdc machine infra tls push <machine>` |
| Obter ao verificar o estado | `rdc machine status <machine> --sync-certs` |
| Mostrar a cache | `rdc machine infra tls status` |
| Remover entradas obsoletas | `rdc config prune --certs-only` |

O `rdc repo up` obtém automaticamente quando a cópia em cache do domínio base tem mais de 6 horas. O `rdc machine infra push` envia a cache para a máquina, e prevalece o certificado com a expiração mais tardia. Cada obtenção limpa as entradas obsoletas de rotas automáticas e os certificados expirados há mais de 7 dias.

## Relacionado

- [Rede](/pt/docs/networking)
- [Etiquetas de encaminhamento](/pt/docs/networking-labels)
- [DNS e portas](/pt/docs/networking-dns-ports)
- [Configuração da Máquina](/pt/docs/setup#infrastructure-configuration)
