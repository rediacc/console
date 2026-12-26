---
title: Tarefas, Tickets e Sondagem
description: Como os comandos do plano de máquina correm como tarefas, como os clientes voltam a ligar-se e o que acontece aos passos seguintes
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: pt
sourceHash: "5d54f2b562339fb8"
sourceCommit: "6f53ade754bc4d862d71534073d628924fd4a04f"
---

# Tarefas, tickets e sondagem

Cada comando do plano de máquina corre na máquina como uma tarefa. Uma ligação interrompida nunca pára o trabalho, e qualquer cliente pode retomar a tarefa pelo seu id. Para o modelo de execução, consulte [Proxy e Executor](/pt/docs/proxy-and-executor).

## Janela de ligação

O executor transmite os eventos de uma tarefa durante até 20 segundos, com um heartbeat a cada 10 segundos enquanto está calmo.

- Uma tarefa que termina dentro da janela devolve o seu resultado no mesmo pedido.
- Uma tarefa mais longa devolve `state: running` com o id da tarefa, depois de uma linha que indica a máquina e as tarefas sobrepostas.

O cliente consulta então os eventos posteriores à última linha que viu, com espera crescente entre respostas vazias, e pode cancelar a tarefa. Ambas as chamadas aplicam a mesma política do comando que a iniciou.

## Gerir tarefas a partir da CLI

Cada invocação escreve um ticket no diretório de configuração da CLI.

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

O `job wait` termina com o código de saída da tarefa. Se a tarefa teve êxito, mas um passo seguinte falhou ou ainda está pendente, o comando termina com 1. O Ctrl-C durante um follow desliga sem cancelar.

## Passos seguintes

O trabalho que se segue a uma tarefa, como registar um resultado na configuração ou imprimir uma listagem, é um **passo** registado no ticket e na máquina. Um passo corre uma vez, no primeiro local que vê a tarefa terminar: o próprio comando, o `rdc job wait`, o aviso impresso pelo comando seguinte ou a sondagem do executor.

- Um passo de êxito só corre quando a tarefa teve êxito. Um passo de falha, como uma reversão, só corre quando ela falhou ou foi cancelada.
- Uma tarefa que termina dentro da janela de ligação completa os seus passos mesmo que o cliente se tenha desligado.
- Os passos só correm para a configuração que iniciou a tarefa. Qualquer outra configuração mostra `N steps pending for config <name>`.
- O aviso do comando seguinte executa os passos pendentes durante até 20 segundos, apenas em execuções de texto interativas. Com `-o json`, `-q` ou MCP não executa nada e imprime `steps pending: rdc job wait <id>` no stderr.
- Um passo que é executado depois de o seu comando ter terminado não faz nada se aquilo a que se destinava tiver mudado entretanto. Antes de eliminar algo definitivamente, pergunta a uma pessoa num terminal; quando nenhuma pessoa pode responder, não o elimina e indica o comando a executar.
- Enquanto os passos esperam, o serviço continua a correr, mas os nomes DNS, a sincronização de certificados, a listagem de URLs depois do `repo up`, as agendas de backup de um fork, de uma migração ou de um restauro, e o registo base do push seguinte ficam atrasados. O `rdc job list` mostra `steps pending`.

## Tarefas sobrepostas

Um arranque que se sobreponha a uma tarefa ativa no mesmo repositório ou máquina imprime um aviso com o comando que se liga a ela. Quando a política de sobreposição recusa o arranque, o comando termina com 15 (`BUSY`) e a recusa lista as tarefas sobrepostas.

## Comandos que não são tarefas

Os comandos interativos (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i`, `repo logs -f`), as transferências do lado do cliente (`repo sync upload`, `download` e `status`, `backup upload` e `download`), os comandos `job`, o `serve`, o `cluster kubeconfig` e o `machine access push` não correm como tarefas. As etapas locais do OpenTofu de `machine provision` e `deprovision` correm no cliente. Todos os outros comandos do plano de máquina são tarefas.

## Retenção

| Tarefa | Mantida durante |
|---|---|
| Tarefa só de leitura terminada | 1 hora |
| Qualquer outra tarefa terminada | 7 dias |
| Tarefa com um passo por reclamar | 7 dias |
| Tarefa em execução | Nunca recolhida |

A fila guarda no máximo 2000 tarefas terminadas e 256 MiB, das mais antigas para as mais recentes, saltando as tarefas com passos por reclamar. A recolha corre quando uma tarefa começa, no máximo uma vez por hora.

## Relacionado

- [Proxy e Executor](/pt/docs/proxy-and-executor)
- [Consola Web](/pt/docs/web-console)
- [Acesso e passes de máquina](/pt/docs/proxy-and-executor-access)
