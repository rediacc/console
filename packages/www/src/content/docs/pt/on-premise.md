---
title: "Instalação On-Premise"
description: "Instale o servidor de contas do Rediacc numa máquina sob o controlo do operador com um único comando e mantenha-o atualizado."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: pt
sourceHash: "ad1d0279cc629974"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Instalação On-Premise

O Rediacc pode executar o servidor de contas, o portal web e a distribuição da CLI numa infraestrutura controlada pelo cliente. O `rdc server install` trata de tudo numa máquina acessível por SSH: verificações da máquina, configuração do renet, DNS, TLS, geração de chaves, licenciamento, arranque e a conta do proprietário. É necessária uma conta registada (`rdc auth login`). O servidor passa então a gerir as suas próprias licenças dentro dos limites do plano.

Cada valor tem uma opção. Num terminal, um valor em falta é pedido. Com `--yes`, nada é pedido e um valor em falta é recusado. Cada passo fica registado, pelo que uma nova execução salta o que já está feito.

## Instalar

A máquina tem de existir já: um servidor num centro de dados ou um dispositivo na LAN. As VMs na nuvem são criadas primeiro com `rdc machine provision`.

1. Instale numa máquina configurada, ou registe uma nova por endereço:

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   O `--port` e o `--name` definem a porta SSH e o nome registado da máquina.

2. Crie os registos DNS que a instalação imprime. Lista os registos A e AAAA do domínio do servidor e do domínio do seu armazenamento de backups (`--store-domain`) e espera até ambos resolverem. Nenhum registo é escrito numa zona. O `--no-dns-wait` imprime-os e continua, o que serve para um nome de LAN.

3. Escolha um método de TLS com `--tls`:

   | Método | Precisa de |
   |---|---|
   | `letsencrypt` | Portas 80 e 443 acessíveis a partir da internet. O `--cert-email` recebe os avisos de expiração. |
   | `cloudflare` | `--cf-token`, para o desafio DNS-01 |
   | `byo` | `--tls-cert` e `--tls-key` para um certificado PEM que cubra ambos os domínios. O `--tls-ca` indica a CA usada pela verificação de saúde. |

4. Guarde o pacote de recuperação. Num terminal, a instalação termina imprimindo-o uma vez: as chaves de assinatura e as credenciais do armazenamento de objetos. Nunca é registado em log nem faz parte de `--output json`. Escreva-o de novo em qualquer altura:

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   O `--out` escreve o ficheiro com permissões apenas para o proprietário. Sem ele, o pacote vai para o stdout. O `--bws-project <id>` copia também as chaves para um projeto do Bitwarden Secrets Manager. Sem ele, as chaves só saem da máquina no pacote de recuperação.

A imagem do servidor é por omissão `ghcr.io/rediacc/server:latest`. O `--image` escolhe outra referência, o `--image-file` envia um tar de `docker save` e o `--local-image` guarda a `--image` a partir do Docker local e envia-a. As duas últimas evitam o acesso a registos a partir da máquina.

## Verificar o estado

```bash
rdc server status accounts.example.com
```

O estado mostra a saúde, o nível, o certificado e a imagem. O `--machine` e o `--repo` indicam o alvo quando o dispositivo não tem registo de instalação para o domínio.

## Atualizar

| Componente | Comando |
|---|---|
| CLI | `rdc update` |
| renet na máquina | `rdc machine setup <machine>` |
| Imagem e modelo do servidor | `rdc server upgrade <domain>` |

O `rdc server upgrade` faz fork do repositório como ponto de reversão, coloca a nova imagem, reaplica o modelo quando o incorporado é mais recente e reinicia. Aceita `--image`, `--image-file` e `--local-image` como a instalação.

## Relacionado

- [Licenciamento on-premise](/pt/docs/on-premise-licensing): certificados de delegação e renovação
- [On-premise offline e CLI](/pt/docs/on-premise-offline): instalações isoladas da rede e a CLI a partir do servidor
- [Cadeia de Licenças e Delegação](/pt/docs/license-chain)
- [Canais de Lançamento](/pt/docs/release-channels)
