---
title: "Instalação On-Premise"
description: "Instale o servidor de conta do Rediacc numa máquina sob o controlo do operador com um único comando e mantenha-o atualizado."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: pt
sourceHash: "1dd0a3795414c4d9"
sourceCommit: "079f0b93db1aa6c2dc92e6057931bdde7660b1c4"
---

# Instalação On-Premise

O Rediacc pode executar o servidor de conta, o portal web e a distribuição da CLI numa infraestrutura controlada pelo cliente. O `rdc server install` trata de tudo numa máquina acessível por SSH: verificações da máquina, configuração do agente Rediacc, DNS, TLS, geração de chaves, licenciamento, arranque e a conta do proprietário. É necessária uma conta registada (`rdc auth login`). O servidor passa então a gerir as suas próprias licenças dentro dos limites do plano.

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
   | `letsencrypt` | Porta 443 acessível a partir da internet. O Let's Encrypt recebe o endereço de `--cert-email`, mas não envia avisos de expiração. |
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

## Passkeys e armazenamento de configuração

O [armazenamento de configuração](/pt/docs/config-storage) precisa de passkeys, e o navegador associa cada passkey ao domínio do portal. O servidor obtém os dois valores do seu endereço público, por isso uma instalação com `--domain` não precisa de mais nenhuma definição. Duas variáveis no ficheiro `secrets.env` do servidor permitem substituí-los:

| Variável | Valor |
|---|---|
| `WEBAUTHN_ORIGIN` | O endereço em que o portal é aberto, por exemplo `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | O domínio a que as passkeys ficam associadas: o anfitrião desse endereço ou um domínio superior |

Se um valor definido não puder funcionar, o servidor não arranca e o registo indica qual corrigir. Com um endereço IP ou em HTTP simples, os navegadores não oferecem passkeys. O servidor funciona então sem armazenamento de configuração e regista o motivo.

Se o domínio mudar mais tarde, as passkeys existentes deixam de funcionar. Os membros voltam a abrir o armazenamento de configuração com o kit de recuperação e adicionam uma nova passkey.

## Atualizar

| Componente | Comando |
|---|---|
| CLI | `rdc update` |
| O agente Rediacc na máquina | `rdc machine setup <machine>` |
| Imagem e modelo do servidor | `rdc server upgrade <domain>` |

O `rdc server upgrade` faz fork do repositório como ponto de reversão, coloca a nova imagem, reaplica o modelo quando o incorporado é mais recente e reinicia. Aceita `--image`, `--image-file` e `--local-image` como a instalação.

## Endpoint MCP remoto

O servidor também aloja o [endpoint MCP remoto](/pt/docs/ai-agents-mcp-remote) em `/mcp`, pelo que um agente se liga a `/mcp/g/<grantId>` no domínio do próprio servidor, em vez de um endereço `mcp.<region>.rediacc.cloud`. Aqui corre o mesmo handler que na cloud, sobre a base de dados do próprio servidor e com os mesmos limites de 60 chamadas por minuto e 5 em curso por concessão.

As chamadas de ferramentas executam-se num daemon controlado pela organização, iniciado com `rdc serve --mode daemon` e com `REDIACC_TOKEN` definido com um token com os âmbitos `proxy:exec` e `audit:write`, criado por um proprietário ou administrador (consulte [Proxy e Executor](/pt/docs/proxy-and-executor)). O servidor chega a ele pela definição `EXECUTOR_URL` ou por um URL de executor guardado na organização, quando uma instalação serve várias. O URL tem de ser HTTPS, ou HTTP apenas para um endereço de loopback, e um certificado de CA guardado fixa o certificado do daemon. Uma organização sem um daemon utilizável recebe `EXECUTOR_NOT_MAPPED` ou `EXECUTOR_ENDPOINT_REFUSED`, nunca o daemon de outra organização. A licença de que um comando precisa é emitida em nome da pessoa que o chamou.

Diferenças em relação à cloud:

- Não há Cloudflare no caminho. Os segredos que a cloud guarda como segredos de Worker são aqui variáveis de ambiente ou configuração no anfitrião do servidor, pelo que o acesso a esse anfitrião substitui a fronteira dos segredos de Worker.
- As duas chaves de assinatura de pedidos são aleatórias em cada processo. Um início de sessão ou uma confirmação em curso durante um reinício são pedidos de novo.
- Os clientes OAuth que se registam através de um documento de metadados precisam que o servidor o obtenha, por isso um anfitrião sem acesso à internet não os consegue registar. O token de portador do agente continua a funcionar.

## Relacionado

- [Licenciamento on-premise](/pt/docs/on-premise-licensing): certificados de delegação e renovação
- [On-premise offline e CLI](/pt/docs/on-premise-offline): instalações isoladas da rede e a CLI a partir do servidor
- [Cadeia de Licenças e Delegação](/pt/docs/license-chain)
- [Canais de Lançamento](/pt/docs/release-channels)
