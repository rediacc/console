---
title: "Privilégios e capacidades"
description: "O que as funções do Rediaccfile podem fazer, como um operador concede mais e que etiquetas de capacidade os contentores podem pedir."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: pt
sourceHash: "cdaecf96720e54a1"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# Privilégios e capacidades

O `up()` e o `down()` correm como o utilizador universal (`rediacc`), não como root, dentro de uma sandbox que limita onde podem ler e escrever. O ambiente é construído para a função: as variáveis listadas em [Serviços](/pt/docs/services), os valores `REDIACC_SECRET_*` do repositório e um `PATH` mínimo. O `sudo` não está disponível em nenhum caso. Uma máquina cujo kernel não tem a sandbox recusa o `up()` e o `down()` em vez de os executar sem confinamento.

## O que falha e como corrigir

Quando uma linha precisa de mais do que o predefinido, falha com o erro da sandbox. O journal e a CLI imprimem a linha correspondente do Rediaccfile juntamente com o comando de concessão.

| Um Rediaccfile faz | Vê | Solução |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | Elimine o `sudo`. O passo ou não precisa de root ou precisa de uma concessão |
| `chown` ou `rm -rf` de um diretório que pertence a um contentor | `Operation not permitted` | Execute o passo num contentor pontual como root: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| Escreve `.env` ou outros ficheiros na montagem | Funciona, os ficheiros pertencem ao utilizador universal | Nenhuma |
| Lê um caminho de sistema protegido ou um dispositivo de blocos | `Permission denied` | Peça a um operador uma concessão de caminho |
| Lê diretamente um segredo em ficheiro | `Permission denied` | Use o `secrets:` do compose ou um segredo em modo env |
| `nvidia-smi` sem concessão de dispositivo | O dispositivo está em falta | Conceda o dispositivo, consulte [GPUs](/pt/docs/gpu) |
| `sysctl -w` | `Permission denied` | Defina-o uma vez na máquina como administrador |

## Conceder mais acesso

Só um operador concede acesso, a partir do exterior do repositório:

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- O `--path` acrescenta um caminho, só de leitura a menos que se indique `:rw`. A máquina recusa um caminho que chegue a outro repositório, ao datastore ou à própria configuração do Rediacc.
- O `--root` executa as funções como root, sem perda de privilégios. Um backup a frio recusa esse repositório.
- Um agente não pode dar `--root`, a menos que o operador tenha definido `REDIACC_ALLOW_GRAND_REPO` antes de o agente arrancar.
- Um fork começa sem concessão.

## Declarar o que um Rediaccfile precisa

Uma linha de comentário indica um requisito. É apenas um pedido e não concede nada:

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

O `up()` compara a declaração com as concessões. Quando falta uma, o `up()` é recusado antes de qualquer linha correr e a mensagem imprime o comando de concessão exato. O `down()` nunca a verifica, para que um comentário editado não possa bloquear o `repo down` de um operador. O `machine converge` ignora esse repositório como `needs_lifecycle_grant`.

## Etiquetas de capacidade

Os contentores arrancam com um conjunto mínimo de capacidades Linux. Um serviço pede mais com uma etiqueta do compose:

| Etiqueta | Concede | Usar para |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | Checkpoint e restauro CRIU. `--checkpoint` não é aceite nesta versão. Consulte [Regras de Migração em Direto](/pt/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` e `/dev/net/tun` | Um cliente WireGuard dentro do contentor |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

Todos os serviços usam a rede do anfitrião, pelo que deve confinar um túnel WireGuard a um espaço de nomes de rede dentro do contentor para o impedir de alterar o encaminhamento do anfitrião. Opções como `privileged: true`, `pid: host` e `ipc: host` são rejeitadas, digam as etiquetas o que disserem, e o daemon Docker do repositório responde-lhes com `403`.

## Relacionado

- [Serviços](/pt/docs/services)
- [GPUs](/pt/docs/gpu)
- [Segurança dos agentes de IA](/pt/docs/ai-agents-safety)
