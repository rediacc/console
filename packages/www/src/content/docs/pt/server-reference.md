---
title: "Referência do Servidor"
description: "Estrutura de diretórios, serviços systemd e fluxos de trabalho do dia a dia para trabalhar diretamente num servidor Rediacc."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: pt
sourceHash: "2c30e5a8e1477481"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Referência do Servidor

Esta página descreve o aspeto de um servidor Rediacc por SSH: onde ficam os ficheiros, que serviços correm e como fazer as tarefas comuns. A maior parte do trabalho faz-se a partir de uma estação de trabalho com o `rdc`. O acesso direto ao servidor serve para depuração. Para a arquitetura, consulte [Arquitetura](/pt/docs/architecture), e para a diferença entre as duas ferramentas, [rdc vs renet](/pt/docs/rdc-vs-renet).

## Estrutura de diretórios

```
/mnt/rediacc/                          main datastore
├── repositories/{uuid}                encrypted disk images (LUKS)
├── mounts/{uuid}/                     decrypted repository
│   ├── .rediacc.json                  service to IP slot mapping
│   ├── .rediacc/docker/               Docker daemon data
│   └── {service}/                     docker-compose.yml, Rediaccfile, data/
└── immovable/                         read-only shared content

/opt/rediacc/proxy/                    reverse proxy configuration and certificates
/run/rediacc/net-{id}/docker-{id}.sock per-repository Docker socket
```

O `{id}` é o ID de rede do repositório, mostrado por `renet list repositories`.

## Serviços systemd

Cada repositório tem estas unidades:

| Unidade | Finalidade |
|---|---|
| `rediacc-docker-{id}.service` e `.socket` | Daemon Docker isolado e o seu socket |
| `rediacc-loopback-{id}.service` | Aliases de IPs de loopback |
| `rediacc-k3s-{id}.service` | Nó de cluster (apenas em anfitriões de cluster) |

Partilhadas por todos os repositórios:

| Unidade | Finalidade |
|---|---|
| `rediacc-router.service` | Descoberta de rotas |
| `rediacc-autostart.service` | Monta os repositórios no arranque |
| `rediacc-autostart-reconcile.timer` | A cada poucos minutos, reinicia os repositórios de arranque automático que caíram |

## Tarefas comuns

Todos os comandos `renet` precisam de root. O `renet compose` e o `renet docker` precisam de `--` antes dos argumentos que são passados.

### Executar um comando num contentor

```bash
sudo renet docker --network-id {id} -- exec -it {container} bash
```

### Recriar serviços depois de uma alteração de configuração

Execute a partir do diretório que contém o `docker-compose.yml`:

```bash
sudo renet compose -- up -d
```

Os contentores alterados são recriados.

### Descobrir que daemon executa um contentor

```bash
renet list containers
```

O mesmo socket Docker é acessível diretamente com `DOCKER_HOST=unix:///run/rediacc/net-{id}/docker-{id}.sock docker ps`.

### Criar e iniciar um repositório

1. Crie-o. Os repositórios são encriptados por omissão:

   ```bash
   sudo renet repository create --name {uuid} --network-id {id} --size 2G
   ```

2. Acrescente `docker-compose.yml`, `Rediaccfile` e `.rediacc.json` à montagem.
3. Inicie-o:

   ```bash
   sudo renet repository up --name {uuid} --network-id {id} --password-stdin
   ```

## Dicas

- Execute o compose a partir do diretório que contém o `docker-compose.yml`.
- Nunca altere as atribuições de slots do `.rediacc.json` depois da implementação.
- Use os caminhos de socket `/run/rediacc/...`, não os antigos `/var/run/`.
- Execute `renet prune --dry-run` de vez em quando para encontrar redes e IPs órfãos.
- Faça um snapshot de backup antes de alterações arriscadas (`rdc backup snapshot`).
- Perder a palavra-passe de um repositório significa perder os seus dados.

## Relacionado

- [Referência do Servidor: comandos](/pt/docs/server-reference-commands)
- [Referência do Servidor: armazenamento](/pt/docs/server-reference-storage)
- [Rede](/pt/docs/networking)
- [Hub](/pt/docs/hub)
