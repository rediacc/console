---
title: "Guia de Migração"
description: "Mova um projeto existente, com os seus ficheiros, serviços Docker e bases de dados, para um repositório encriptado do Rediacc."
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: pt
sourceHash: "5e57054e217a547b"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Guia de Migração

Um projeto existente, quer esteja num servidor tradicional quer numa máquina de desenvolvimento, passa para um repositório encriptado em seis passos: criar o repositório, enviar os ficheiros, corrigir a propriedade, acrescentar um Rediaccfile, adaptar o ficheiro compose e iniciar os serviços. Os pré-requisitos são a [CLI rdc](/pt/docs/installation) instalada e uma máquina que já passou pela [Configuração da Máquina](/pt/docs/setup).

## 1. Criar um repositório

Dimensione-o para o projeto mais as imagens Docker e os dados dos contentores.

```bash
rdc repo create my-project -m server-1 --size 20G
```

Um repositório parado pode ser aumentado com `rdc repo resize`, e um em execução com `rdc repo expand`.

## 2. Enviar os ficheiros

Monte o repositório sem iniciar serviços, pré-visualize a transferência e depois envie.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

As sincronizações posteriores que tenham de coincidir exatamente com o diretório local acrescentam `--mirror`, que elimina os ficheiros remotos que não existem localmente. Execute-o primeiro com `--dry-run`. Há mais opções em [Ferramentas](/pt/docs/tools).

## 3. Corrigir a propriedade dos ficheiros

Os ficheiros enviados trazem a propriedade do utilizador local. Os ficheiros do repositório têm um proprietário comum, para que o VS Code, os terminais e as ferramentas tenham todos o mesmo acesso. Este comando aplica-o:

```bash
rdc repo admin ownership my-project
```

Quando existem contentores Docker, o comando deteta os seus diretórios de dados com escrita e ignora-os, porque serviços como o MariaDB ou o Nextcloud são donos dos seus ficheiros com os seus próprios utilizadores.

- Execute-o depois do envio.
- Execute-o de novo depois do primeiro `repo up` quando os diretórios de dados devam ser excluídos. Antes de os contentores terem corrido, nada é excluído, e os contentores recriam os seus dados no primeiro arranque.
- O `--uid <uid>` escolhe outro proprietário para ficheiros antigos. Mantenha o predefinido nos repositórios novos.

## 4. Acrescentar um Rediaccfile

O `Rediaccfile` na raiz do projeto define como os serviços arrancam e param.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Use `renet compose --`, nunca `docker compose` nem `sudo docker`. O wrapper acrescenta a rede do anfitrião, os endereços por serviço e a descoberta de serviços de que os repositórios dependem, e um `docker compose` simples é rejeitado na validação. O `sudo` também descarta o `DOCKER_HOST`, o que envia os contentores para o daemon do sistema. Os detalhes do ciclo de vida estão em [Serviços](/pt/docs/services).

## 5. Adaptar o ficheiro compose

Remova os mapeamentos `ports:` e o `network_mode`, e ligue os serviços pelo nome. Os detalhes e um exemplo de antes e depois estão em [Migrar Ficheiros Compose](/pt/docs/migration-compose).

## 6. Iniciar os serviços

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

O `repo up` monta o repositório, inicia o seu daemon Docker e executa o `up()` dos Rediaccfiles. Para iniciar os serviços automaticamente depois de um reinício do servidor, execute `rdc repo admin autostart enable my-project`, que guarda uma chave no servidor, pelo que qualquer pessoa com root pode montar o repositório. Consulte [Serviços](/pt/docs/services-autostart).

## Bases de dados e dependências

Nos projetos com base de dados, como o WordPress com MariaDB ou uma API com Redis, envie os ficheiros, execute `repo up` para que os contentores criem os seus diretórios de dados e execute depois a correção de propriedade. Dispense o `node_modules` no envio e instale as dependências no `up()`.

## Resolução de problemas

| Sintoma | Solução |
|---------|-----|
| Permissão negada depois do envio | Execute `rdc repo admin ownership my-project` |
| Um contentor deixou de funcionar depois da correção de propriedade | Pare com `rdc repo down`, elimine o diretório de dados desse contentor e execute `rdc repo up`; o contentor recria-o |
| Um contentor não arranca | Leia `rdc repo logs my-project -c <container>` e confirme que o serviço arrancou através do `renet compose` |

## Relacionado

- [Migrar Ficheiros Compose](/pt/docs/migration-compose)
- [Serviços](/pt/docs/services)
- [Regras do Rediacc](/pt/docs/rules-of-rediacc)
- [Cópia de Segurança e Restauro](/pt/docs/backup-restore)
