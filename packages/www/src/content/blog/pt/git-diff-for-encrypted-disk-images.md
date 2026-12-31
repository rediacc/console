---
title: "Veja o que um agente de IA ou um colega alterou numa aplicação em execução, antes de aceitar"
description: "O rdc repo diff lista cada ficheiro que um fork alterou, na gramática do git status, para que uma alteração a uma aplicação em execução seja revista antes de chegar à produção."
author: Rediacc
publishedDate: 2026-05-28T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - ai-agents
  - code-review
  - disaster-recovery
  - cli
featured: false
language: pt
audience: "Equipas que deixam agentes de IA ou colegas alterar cópias da produção e precisam de rever o resultado antes de entrar em produção"
readerProblem: "Depois de um agente ou de um colega trabalhar numa cópia de uma aplicação em execução, ninguém consegue dizer exatamente que ficheiros, definições ou dados mudaram."
benefit: "Uma lista de ficheiros ao estilo do git com tudo o que um fork alterou, a um custo que acompanha o tamanho da alteração e não o tamanho da aplicação."
proofSource:
  - packages/www/src/content/docs/en/repo-diff.md
  - packages/www/src/content/docs/en/ai-agents-json-output.md
  - packages/www/src/content/docs/en/backup-restore-verify.md
sourceHash: "fc0fb91df64386a7"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> **Resumo.** As equipas que deixam um agente de IA ou um colega trabalhar numa cópia da produção chegam sempre à mesma pergunta no fim: o que mudou exatamente? O `rdc repo diff` responde com a lista de ficheiros que quem usa git já sabe ler (A, M, D, R), e o seu custo acompanha a alteração, por isso uma aplicação de 1 GB e uma de 100 GB com as mesmas edições demoram o mesmo tempo.

## O problema

Um fork de uma aplicação em execução é o sítio seguro para uma alteração arriscada: um agente de IA experimenta uma correção, um colega testa uma atualização, um restauro é feito para verificação. A parte difícil vem depois. Antes de algo voltar à produção, alguém tem de saber em que é que o trabalho mexeu.

Sem um diff, as opções são fracas. Montar as duas cópias e comparar cada ficheiro à mão, o que demora mais à medida que a aplicação cresce. Confiar no resumo do próprio agente, que é uma afirmação e não uma prova. Ou saltar a revisão e promover, que é como uma "pequena correção" acaba por levar para produção uma configuração alterada que ninguém viu.

## O que muda

- **Um passo de revisão para infraestrutura em execução.** O fork é o branch; o diff é a revisão. O conjunto de alterações fica visível antes de ser aceite.
- **Um resultado familiar.** Ficheiros adicionados, modificados, apagados e renomeados na gramática do `git status --short`, com tamanhos por ficheiro e diffs de texto a pedido.
- **O custo acompanha a alteração.** O comando compara o que as duas cópias não partilham, por isso uma pequena alteração numa aplicação grande continua rápida.
- **Seguro de executar em qualquer lado.** O diff é só de leitura e corre na máquina que tem as duas cópias.

A [referência do repo diff](/pt/docs/repo-diff) tem todas as opções.

## Como funciona na prática

Um agente fez o fork da aplicação `orders`, aplicou uma correção no fork e parou. A revisão começa com um comando:

```bash
rdc repo diff orders:fix-checkout
```

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

Para o próprio agente, o mesmo resultado em JSON, para que possa reportar o seu conjunto de alterações antes de pedir aprovação:

```bash
rdc repo diff orders:fix-checkout -o json
```

Outras vistas servem a mesma revisão:

```bash
rdc repo diff orders:fix-checkout --stat             # bytes and blocks changed per file
rdc repo diff orders:fix-checkout --name-only        # bare path list
rdc repo diff orders:fix-checkout --content hello.txt  # unified diff of one text file
rdc repo diff orders:fix-checkout --base orders:latest # compare with any related copy
```

### Revisão do agente

Um agente que mostra o seu diff antes de promover é um agente que uma equipa pode deixar aproximar-se da produção. O raio de impacto pode ser inspecionado, não apenas afirmado. Um revisor lê a lista, abre os diffs de texto que interessam e aprova ou apaga o fork.

### Ensaio de recuperação

O mesmo comando verifica um restauro sem tocar na produção. Restaure uma cópia de segurança para uma cópia separada e depois compare-a com a aplicação em produção. A lista mostra se o restauro trouxe de volta o conjunto de ficheiros esperado e o que divergiu desde a cópia de segurança. Para uma verificação agendada de que uma cópia de segurança sequer se restaura, o `rdc backup verify orders --restore-test` faz o ciclo completo e apaga a cópia ([verificar cópias de segurança](/pt/docs/backup-restore-verify)).

## Provas

- **O tamanho não define o tempo.** O custo acompanha o número de blocos alterados, por isso um repositório de 1 GB e um de 100 GB com as mesmas edições demoram o mesmo tempo ([referência do repo diff](/pt/docs/repo-diff)).
- **Um ficheiro num repositório de 1 GB.** O resultado acima vem de uma execução real num repositório de teste de 1 GB (aqui renomeado `orders`) com um ficheiro editado. O diff reportou exatamente esse ficheiro.
- **Preciso por omissão.** Cada ficheiro assinalado como alterado é confirmado comparando o seu conteúdo nos dois lados. O `--fast` salta essa confirmação quando a velocidade importa mais do que um raro falso positivo.

## Limites

- **Apenas cópias relacionadas.** Os dois lados têm de partilhar um antepassado, como um fork e o seu pai. Dois repositórios sem relação não podem ser comparados, tal como um `git diff` entre históricos sem relação diz pouco.
- **Apenas diffs de texto.** O `--content` mostra um diff unificado para ficheiros de texto. Os ficheiros binários reportam `Binary files differ`.
- **Os renomeados seguem a identidade do ficheiro.** Um ficheiro apagado e recriado com um nome novo aparece como uma eliminação e uma adição, não como um renomeado.
- **Muita rotatividade torna-o mais lento.** Um sistema de ficheiros que sofreu muitas escritas aleatórias demora mais a analisar, segundos em vez de milissegundos, mesmo quando poucos bytes mudaram. Continua a ser independente do tamanho da aplicação.

## Próximo passo

Faça o fork de uma aplicação, altere um ficheiro e execute o diff, seguindo a [referência do repo diff](/pt/docs/repo-diff).
