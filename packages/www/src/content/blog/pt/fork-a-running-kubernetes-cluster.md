---
title: "Faça o fork de um cluster Kubernetes em execução, com os dados"
description: "Copie um cluster Kubernetes inteiro em execução, com os dados, para um ensaio, ou mova-o para outra máquina com um corte curto. Os números medidos estão no artigo."
author: Rediacc
publishedDate: 2026-07-07T00:00:00.000Z
updatedDate: 2026-12-17
category: announcement
tags:
  - announcement
  - kubernetes
  - migration
  - disaster-recovery
featured: true
language: pt
audience: "Equipas de plataforma que executam aplicações com estado em Kubernetes e precisam de cópias de teste realistas ou de uma forma de mover clusters"
readerProblem: "Testar uma atualização ou mover um cluster obriga a reconstruí-lo a partir de cópias de segurança, o que leva horas e mesmo assim deixa de fora os dados em produção."
benefit: "Uma cópia completa do cluster em execução, com os dados, em cerca de 85 segundos com um nó, enquanto o original continua a servir."
proofSource:
  - packages/www/src/content/blog/en/fork-a-running-kubernetes-cluster.md
  - packages/www/src/content/docs/en/kubernetes.md
  - packages/www/src/content/docs/en/kubernetes-clusters.md
sourceHash: "c2625d2748bf8021"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
translatedFrom: en
---

> Atualizado em 2026-12-13: números medidos de novo na arquitetura atual.

> **Resumo.** As equipas de plataforma que executam aplicações com estado em Kubernetes raramente têm uma cópia realista da produção para testar, e mover um cluster costuma significar uma paragem longa seguida de um restauro. O Rediacc faz o fork de um cluster inteiro em execução, com os dados, em cerca de 85 segundos com um único nó, e no nosso laboratório de testes o original respondeu a 4941 de 4943 verificações de saúde (99,96%) enquanto era copiado.

## O problema

Uma atualização do Kubernetes, uma mudança de armazenamento ou um deploy arriscado merecem um ensaio no sistema real. Na prática, o ensaio corre num cluster de staging que já divergiu: outros dados, outros volumes, a configuração do trimestre passado. Construir uma cópia fiel a partir de cópias de segurança leva horas, e quando a cópia fica pronta já está desatualizada.

Mover um cluster para outra máquina tem a mesma forma. O caminho habitual é fazer uma cópia de segurança, parar, restaurar noutro lado e esperar que nada tenha ficado para trás.

## O que muda

- **Um ensaio no cluster real.** Um único comando cria um cluster separado com as mesmas aplicações, definições e dados dos volumes, e o original continua em execução.
- **Uma mudança com um corte curto e medido.** As cargas de trabalho param por pouco tempo e reiniciam no destino, com os seus dados.
- **O mesmo modelo de uma aplicação isolada.** Uma aplicação Kubernetes é um namespace dentro do cluster e faz-se o fork dela como de qualquer repositório. O cluster contém os namespaces; cada namespace é um repositório.

Numa frase: o Rediacc trata os discos dos nós do cluster e cada volume persistente como um único conjunto que consegue copiar ou mover. A [documentação do Kubernetes](/pt/docs/kubernetes) explica o modelo.

## Como funciona na prática

```bash
# Clone an entire cluster, including its repos' data, into a new cluster
rdc cluster fork prod --to spare --tag staging

# Move an entire cluster, including its repos' data, to another machine on the same Ceph storage
rdc cluster migrate prod --to server-2
```

Isto não é um Kubernetes novo. O Rediacc executa o k3s pela equipa, ou liga-se a um cluster existente com o seu próprio kubeconfig, e os manifestos ficam iguais. Corre nos hosts KVM da própria equipa ou em clouds como a Linode com VLAN privadas, e os node pools mantêm separados os nós pesados em armazenamento e os nós pesados em computação, para que cada lado escale por si.

## Provas

Medido de ponta a ponta no nosso laboratório de testes KVM:

| Operação | Resultado | Medido |
|---|---|---|
| Fork do cluster inteiro, um nó | Um cluster separado com identidade própria; o original continua a servir | ~85 s |
| Fork do cluster inteiro, vários nós | O mesmo, distribuído pelos nós | 125 a 161 s |
| Verificações de saúde no original durante o fork | Respondidas | 4941 de 4943 (99,96%) |
| Mudança do cluster para outra máquina no mesmo armazenamento Ceph | Indisponibilidade segundo a contagem do orquestrador | 21,6 s |
| A mesma mudança, contada do início ao fim | Inclui a libertação dos volumes na origem | 53 a 56 s |

O valor mais longo da mudança é o que deve usar para planear.

Ferramentas de cópia de segurança como o Velero e o Kasten K10 fazem backup de um cluster e restauram-no noutro. O `clusterctl move` do Cluster API muda a definição do cluster de sítio, não os seus dados. O mirroring RBD do Ceph copia volumes para um segundo cluster para recuperação de desastres, não move o cluster. Um fork de cluster mantém o original em execução e leva os dados consigo.

## Limites

- **Uma mudança tem indisponibilidade.** As cargas de trabalho reiniciam no destino durante o corte. Não é migração em direto, e a indisponibilidade indicada acima é real.
- **As cópias são crash-consistent.** Um fork ou uma mudança guarda o mesmo estado que ficaria depois de um corte de energia. As bases de dados recuperam como recuperam depois de um corte de energia, por isso uma aplicação que precise de um encerramento limpo deve ser parada antes ou descarregar as suas escritas.
- **Números de laboratório são números de laboratório.** Outro hardware e outros tamanhos de cluster vão alterá-los. Meça no equipamento da própria equipa antes de prometer uma janela a alguém.
- **Uma mudança fica num único armazenamento Ceph.** O valor de 21,6 s refere-se a uma mudança entre máquinas que o partilham. Mover para um cluster noutro armazenamento Ceph é experimental.

## Próximo passo

O guia completo está na [documentação do Kubernetes](/pt/docs/kubernetes). As equipas que já usam o Rediacc podem atualizar a CLI e começar por um fork de namespace.
