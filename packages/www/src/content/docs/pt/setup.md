---
title: "Configuração da Máquina"
description: "Crie uma configuração, registe um servidor e aprovisione-o para repositórios encriptados."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: pt
sourceHash: "cf6f7b06bc6e5393"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Configuração da Máquina

Uma máquina é um servidor que aloja repositórios. Configurar uma exige três comandos: criar uma configuração, registar o servidor e aprovisioná-lo. O tráfego público, os backends de armazenamento e o aprovisionamento na nuvem são opcionais e estão descritos nas suas próprias páginas.

## Criar uma configuração

Uma configuração é um ficheiro com nome que contém as definições SSH, as máquinas e os mapeamentos de repositórios. É guardada em `~/.config/rediacc/<name>.json`; a configuração predefinida é `rediacc.json` e é criada automaticamente na primeira utilização.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

O `--renet-path <path>` substitui o local onde o agente Rediacc fica nas máquinas remotas. Para mudar a chave mais tarde, execute `rdc config ssh set --key <path>`.

## Adicionar uma máquina

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| Opção | Descrição |
|--------|-------------|
| `--ip <address>` | Endereço IP ou nome de anfitrião do servidor |
| `--user <username>` | Utilizador SSH, que precisa de direitos de `sudo` |
| `--port <port>` | Porta SSH, `22` por omissão |

O comando obtém as chaves de anfitrião SSH do servidor. Depois de um servidor ser reinstalado, atualize-as com `rdc machine scan-keys server-1`. Liste as máquinas registadas com `rdc machine list`.

## Aprovisionar a máquina

```bash
rdc machine setup server-1
```

O comando instala o agente Rediacc correspondente, o Docker, o containerd e as ferramentas de encriptação de disco, cria o utilizador de sistema `rediacc` e prepara o datastore que contém os repositórios encriptados. É seguro executá-lo de novo.

| Opção | Descrição |
|--------|-------------|
| `--datastore-path <path>` | Diretório do datastore no servidor, `/mnt/rediacc` por omissão |
| `--datastore-size <size>` | Parte do disco a alocar, `95%` por omissão; aceita `50G` ou `1T` |
| `--offline` | Configuração isolada da rede: sem chamadas ao gestor de pacotes, pelo que o Docker e as suas ferramentas já têm de estar instalados |
| `--no-converge` | Salta o reinício dos daemons de repositórios que correm uma estrutura de runtime mais antiga |
| `--debug` | Saída detalhada |

Os backends de datastore e o redimensionamento estão em [Datastores](/pt/docs/setup-datastore).

## Verificar a ligação

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

O primeiro comando executa um comando por SSH. O `rdc doctor` verifica a toolchain local, a chave SSH e a configuração. As falhas estão explicadas em [Resolução de Problemas](/pt/docs/troubleshooting).

## Configuração da infraestrutura

Uma máquina que serve tráfego público precisa de um domínio base, de endereços públicos e de um contacto TLS. Definem-se com `rdc machine infra set` e fazem-se push com `rdc machine infra push`. As opções e o comportamento do DNS estão em [Configuração do Tráfego Público](/pt/docs/setup-infrastructure).

## Várias configurações

Mantenha uma configuração por ambiente e selecione-a em qualquer comando com `--config`:

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

O `rdc config current` imprime a configuração ativa. A variável de ambiente `REDIACC_CONFIG` seleciona uma para uma shell inteira.

## Relacionado

- [Datastores](/pt/docs/setup-datastore) para armazenamento local e Ceph
- [Configuração do Tráfego Público](/pt/docs/setup-infrastructure) para domínios, TLS e DNS
- [Aprovisionamento na Nuvem](/pt/docs/setup-cloud-provisioning) para criar servidores a partir de um fornecedor
- [Requisitos](/pt/docs/requirements) para os sistemas operativos de servidor suportados
- [Repositórios](/pt/docs/repositories) para o passo seguinte
