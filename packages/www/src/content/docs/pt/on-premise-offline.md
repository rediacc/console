---
title: "On-Premise Offline e CLI"
description: "Instale o servidor numa máquina isolada da rede, e instale e atualize a CLI a partir do servidor on-premise."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: pt
sourceHash: "80255c0fef27d0d8"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# On-Premise Offline e CLI

As máquinas isoladas da rede instalam a partir de um pacote assinado construído noutro local. Depois de o servidor estar em execução, a CLI pode ser instalada a partir dele e configurada para se atualizar a partir dele. Para a instalação normal, consulte [Instalação On-Premise](/pt/docs/on-premise).

## Instalar numa máquina isolada da rede

1. Numa máquina com acesso à internet, construa o pacote:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   O comando imprime uma impressão digital do signatário. Leve-a para o lado isolado por um caminho diferente do do pacote.

2. Mova o pacote para a estação de trabalho que alcança a máquina e inicie a instalação:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   A instalação verifica o pacote, não chama nada a montante e pára no passo de licenciamento. Escreve um ficheiro de pedido de certificado. Só o `--tls byo` funciona offline.

3. Numa máquina online e com sessão iniciada, emita o certificado:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Execute de novo a instalação do passo 2 com `--cert cert.json`.

Atualize da mesma forma, com `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## Instalar a CLI a partir do servidor

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

O script transfere a CLI do servidor, lê o canal de atualização do servidor e escreve uma configuração predefinida que aponta para ele. O `rdc update` verifica então o servidor. Não é preciso nenhuma variável de canal.

Sem acesso à internet, defina também a localização das versões para que as atualizações venham do servidor e não da CDN pública:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Usar vários servidores

As configurações com nome mantêm os ambientes separados. Cada uma guarda o seu próprio URL do servidor de contas e token de API, pelo que mudar de configuração muda todo o contexto.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Variáveis

| Variável | Usada por | Finalidade |
|---|---|---|
| `REDIACC_SERVER_URL` | Script de instalação | URL do servidor de contas |
| `REDIACC_RELEASES_URL` | Script de instalação, atualizador | Endpoint de versões. Predefinido: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Script de instalação | Substitui o canal de atualização detetado a partir do servidor |
| `REDIACC_ACCOUNT_SERVER` | CLI | Substitui o servidor de contas em todos os comandos |
| `REDIACC_UPDATE_CHANNEL` | CLI | Substitui o canal do `rdc update` |

A CLI obtém do próprio servidor a chave pública de encriptação do servidor, a versão mínima suportada da CLI e o canal de atualização, pelo que só é preciso o URL do servidor.

## Relacionado

- [Instalação On-Premise](/pt/docs/on-premise)
- [Licenciamento on-premise](/pt/docs/on-premise-licensing)
- [Canais de Lançamento](/pt/docs/release-channels)
