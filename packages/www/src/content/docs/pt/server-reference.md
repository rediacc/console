---
title: "Referência do Servidor"
description: "Onde estão os ficheiros dos repositórios, que serviços em segundo plano mantêm os repositórios em execução e as tarefas do dia a dia num servidor Rediacc."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: pt
sourceHash: "8a22892414c7dfef"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# Referência do Servidor

Esta página cobre o que um servidor Rediacc oferece quando uma tarefa precisa de mais do que os comandos `rdc` do dia a dia: onde estão os ficheiros dos repositórios, o que mantém os repositórios em execução e como fazer as tarefas comuns. A maior parte do trabalho faz-se a partir de uma estação de trabalho com o `rdc`. Para o desenho geral, consulte [Arquitetura](/pt/docs/architecture), e para as duas partes do Rediacc, [A CLI e o agente do servidor](/pt/docs/cli-and-server-agent).

## Estrutura de diretórios

O datastore guarda todos os repositórios da máquina, por omissão em `/mnt/rediacc`. Os ficheiros de um repositório só podem ser lidos enquanto ele está montado, e uma shell aberta com `rdc term connect my-app` começa dentro dele. Cada serviço tem o seu próprio diretório:

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

As imagens Docker, os volumes e os dados dos contentores também ficam guardados dentro do repositório, pelo que são encriptados com ele e acompanham-no nos backups e nos forks.

## Serviços systemd

O agente Rediacc corre como serviços em segundo plano na máquina e não precisa de atenção em funcionamento normal. Estes serviços:

- Executam um daemon Docker isolado por cada repositório montado.
- Mantêm as rotas do proxy reverso sincronizadas com os contentores em execução.
- Montam os repositórios de arranque automático no arranque e, a cada poucos minutos, reiniciam qualquer repositório de arranque automático que tenha caído.

`rdc machine status server-1` mostra-os, e `rdc machine health server-1` assinala um serviço que não esteja a correr. Depois de uma atualização, `rdc machine restart-services server-1` passa-os para a nova versão. Consulte [Arranque automático](/pt/docs/services-autostart).

## Tarefas comuns

### Executar um comando num contentor

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### Recriar serviços depois de uma alteração de configuração

Execute novamente `rdc repo up` a partir da estação de trabalho:

```bash
rdc repo up my-app
```

Os contentores alterados são recriados. Dentro de uma shell do repositório, `renet compose -- up -d`, executado a partir do diretório que contém o `docker-compose.yml`, faz o mesmo para um serviço.

### Descobrir que daemon executa um contentor

```bash
rdc machine status server-1
```

O relatório lista cada repositório com os seus contentores. `rdc repo status my-app` restringe-o a um único repositório.

### Criar e iniciar um repositório

1. Crie-o. Os repositórios são encriptados por omissão:

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. Acrescente `docker-compose.yml` e um `Rediaccfile` ao repositório.
3. Inicie-o:

   ```bash
   rdc repo up my-app
   ```

## Dicas

- Execute o compose a partir do diretório que contém o `docker-compose.yml`.
- Nunca altere o slot de endereço de um serviço no `.rediacc.json` depois da implementação.
- Execute `rdc machine prune server-1 --dry-run` de vez em quando para encontrar recursos que sobraram.
- Faça um snapshot de backup antes de alterações arriscadas (`rdc backup snapshot`).
- Perder a palavra-passe de um repositório significa perder os seus dados.

## Relacionado

- [Referência do Servidor: comandos](/pt/docs/server-reference-commands)
- [Referência do Servidor: armazenamento](/pt/docs/server-reference-storage)
- [Rede](/pt/docs/networking)
- [Hub](/pt/docs/hub)
