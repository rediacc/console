---
title: "Ramificação ao estilo Git"
description: "Trate os forks como commits git: congele um fork num commit imutável, dê nome a ramos, faça checkout de commits para forks graváveis e percorra o histórico."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: pt
sourceHash: "bc3cbc366cf18cbc"
sourceCommit: "00f0d9ca6834ec1c2f44ded20bc1e8c7b8ca887a"
---

# Ramificação ao estilo Git

O Rediacc transforma os forks instantâneos num histórico ao estilo git. Um **commit** é um fork congelado, estável byte a byte, que se recusa a ser montado. Um **ramo** é um nome que aponta para um commit. O `rdc repo checkout` transforma um commit de novo num fork gravável, e o `rdc repo merge` combina duas linhas de histórico.

A máquina guarda os commits. A configuração local da CLI guarda os nomes dos ramos, o `HEAD` e o reflog, que é a mesma divisão que o git faz entre objetos e refs.

## Quando usar

- Congelar um fork que vale a pena guardar, como o resultado de uma execução de um agente de IA num fork da produção, e dar-lhe um nome.
- Fazer commit antes de uma migração arriscada para obter um ponto de reversão que não pode mudar.
- Comparar quaisquer dois commits com [`rdc repo diff`](/pt/docs/repo-diff).
- Fundir de volta uma linha de trabalho revista com [`rdc repo merge`](/pt/docs/repo-branching-merge).

Um simples `rdc repo fork` basta para uma cópia descartável. Os commits compensam quando um estado vale a pena ser nomeado ou enviado.

## Commit

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

O fork tem de estar montado. O commit regista a mensagem, o autor, a hora e o pai, e o fork de trabalho continua inalterado. Fazer commit de um repositório imutável é recusado: faça primeiro checkout para um fork gravável.

## Ramo

```bash
rdc repo branch my-app:work --branch staging
```

Isto apenas regista um nome na configuração local. O fork precisa de pelo menos um commit.

## Checkout

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

A primeira forma faz checkout de um commit pelo seu GUID completo, que o `rdc repo commit` mostra. Um GUID abreviado não é encontrado. Com `--from`, o primeiro argumento é o nome de um ramo nesse fork de trabalho. O checkout é quase instantâneo, qualquer que seja o tamanho do repositório.

## Percorrer o histórico

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

O `log` lê a cadeia de pais registada no momento do commit sem montar nada, do mais recente para o mais antigo. O resultado JSON tem `success`, `start` e um array `entries`. Cada entrada tem `guid`, `parent`, `immutable` e, quando definidos, `message`, `author` e `committed_at`.

## Forks imutáveis

O `rdc repo fork --immutable` cria um fork congelado num só passo, sem um commit separado. É útil como base que tem de ser idêntica em duas máquinas para a [transferência delta](/pt/docs/repo-branching-delta).

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## Limitações

- Os nomes dos ramos, o `HEAD` e o reflog vivem na configuração local, não na máquina. Fazer push de um commit envia o commit, não o nome do ramo.
- Um commit não pode ser montado. Faça checkout dele para o executar ou editar.
- O histórico é uma única cadeia de pais. O `log` pára num commit cujos metadados faltam na máquina consultada.

## Relacionado

- [Fundir e limpar](/pt/docs/repo-branching-merge)
- [Push e pull delta](/pt/docs/repo-branching-delta)
- [rdc repo diff](/pt/docs/repo-diff)
- [Repositórios](/pt/docs/repositories)
- [Tutorial de ramificação](/pt/docs/tutorial-branching)
