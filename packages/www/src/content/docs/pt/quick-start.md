---
title: Início Rápido
description: Instale o rdc, adicione um servidor e execute um serviço em contentores num repositório encriptado.
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: pt
sourceHash: "221846a8e7bff970"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Início Rápido

O Rediacc executa ambientes de contentores encriptados e isolados em servidores que pertencem ao cliente. Um repositório é um único ficheiro encriptado em disco; quando montado, torna-se uma pasta com o seu próprio daemon Docker e os dados da aplicação. Esta página vai de uma estação de trabalho nova até um serviço em execução e um fork dele.

Estão envolvidas duas ferramentas. O `rdc` é a CLI na estação de trabalho. O agente Rediacc corre no servidor e é instalado pelo `rdc machine setup`, pelo que nada é instalado à mão no servidor.

## Instalar a CLI

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

O `rdc doctor` verifica a toolchain e a chave SSH. O Windows, os gestores de pacotes e o Docker estão em [Instalação](/pt/docs/installation); os requisitos do servidor estão em [Requisitos](/pt/docs/requirements).

## Dar uma chave SSH ao rdc

O servidor tem de confiar na chave pública da estação de trabalho.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## Adicionar e configurar o servidor

Se tiver uma conta, execute `rdc auth login` e depois [`rdc vault enable`](/pt/docs/config-storage-sync) antes de adicionar um servidor. A partir daí, o portal da conta lista os servidores e as aplicações deste computador.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

O setup analisa as chaves do anfitrião, instala o agente Rediacc e cria o datastore encriptado. As opções estão em [Configuração da Máquina](/pt/docs/setup).

## Criar e iniciar um repositório

1. Crie um repositório de 2 GB. É montado e o seu daemon Docker arranca:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. Liste os modelos e aplique um. Um repositório precisa de um `docker-compose.yml` e de um `Rediaccfile` antes de algo poder arrancar:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Inicie os serviços e verifique depois o estado:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

O `repo up` monta o repositório quando necessário.

## Trabalhar dentro do repositório

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

O VS Code e o terminal abrem dentro da sandbox do repositório, onde o `docker ps` lista apenas os contentores deste repositório. O túnel reencaminha uma porta de um contentor para `localhost`. A transferência de ficheiros e mais opções estão em [Ferramentas](/pt/docs/tools).

## Fazer fork do repositório

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

Um fork é uma cópia isolada que partilha com o original os dados não alterados, pelo que fica pronto em segundos, qualquer que seja o tamanho do repositório. É um local seguro para testar uma migração ou uma atualização. Eliminar o fork deixa o original intacto.

## Fazer backup e mover

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

Os snapshots vão para o armazenamento de chunks e precisam de um servidor de conta e de um repositório licenciado. O `repo push` copia um repositório para outra máquina. Consulte [Cópia de Segurança e Restauro](/pt/docs/backup-restore) para agendas, retenção e restauros.

## Relacionado

- [Repositórios](/pt/docs/repositories) para redimensionar, fazer fork e promover
- [Serviços](/pt/docs/services) para o Rediaccfile
- [Rede](/pt/docs/networking) para domínios e TLS
- [Arquitetura](/pt/docs/architecture) para o modelo de isolamento
- [Guia de Migração](/pt/docs/migration) para trazer um projeto existente
- [Regras do Rediacc](/pt/docs/rules-of-rediacc) antes da primeira implementação em produção
- [Resolução de Problemas](/pt/docs/troubleshooting)
