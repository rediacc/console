---
title: "Checkpoints e histórico"
description: "O que um checkpoint guarda, como ler o histórico e as alterações, como voltar atrás numa nova cópia e quanto custa cada checkpoint no seu plano."
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: pt
sourceHash: "895d77c23b59d58b"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Checkpoints e histórico

Um **checkpoint** é um estado guardado de um repositório inteiro: a aplicação, a sua base de dados e os seus ficheiros, em conjunto. O `rdc repo commit` cria um num instante, qualquer que seja o tamanho do repositório, porque um checkpoint partilha todos os dados não alterados com a cópia de trabalho. Os checkpoints dão a um operador, ou a um agente de IA que trabalhe para ele, um histórico para consultar, uma forma de ver o que mudou e uma forma segura de voltar atrás.

## O que é um checkpoint

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

A cópia de trabalho tem de estar montada e pode estar em execução. O checkpoint regista uma mensagem, um autor, a hora e o checkpoint pai, pelo que os checkpoints formam um histórico. A cópia de trabalho continua inalterada. O comando mostra o GUID do checkpoint e regista na configuração local onde ele se encontra.

Um checkpoint é só de leitura. Não pode ser montado nem iniciado, e nada o pode alterar mais tarde, o que faz dele um ponto fiável para onde regressar. Para executar ou editar um checkpoint, faça checkout dele para uma nova cópia (consulte [Voltar atrás](#go-back)).

## Consistente face a falhas

Um checkpoint de uma aplicação em execução é consistente face a falhas (crash-consistent): contém o que um corte de energia súbito deixaria no disco. As bases de dados com journal ou write-ahead log (PostgreSQL, MySQL, SQLite e a maioria das outras) recuperam desse estado no arranque seguinte, tal como fariam após um corte de energia. As escritas que ainda estão na memória da aplicação não ficam no checkpoint. Para um estado totalmente parado, pare a aplicação com `rdc repo down` antes do commit.

## Ler o histórico

```bash
rdc repo log my-app:work
```

O `log` lista os checkpoints por trás de uma cópia de trabalho, do mais recente para o mais antigo, com a mensagem, o autor e a hora de cada um. Lê apenas os registos do histórico, por isso não desbloqueia nada e mantém-se rápido, independentemente do número de checkpoints.

## Ver o que mudou

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

O `diff` lista os ficheiros adicionados, modificados, eliminados ou renomeados entre dois estados relacionados, como um checkpoint e a cópia de trabalho, ou dois checkpoints. Funciona sem ler os dados do repositório, pelo que o seu custo depende do tamanho da alteração e não do tamanho do repositório. O `--content <path>` mostra as diferenças linha a linha de um ficheiro de texto. Consulte [rdc repo diff](/pt/docs/repo-diff) para ver todas as opções.

## Voltar atrás

Voltar atrás nunca substitui nada. O `checkout` copia um checkpoint para uma **nova** cópia gravável, e a cópia de trabalho e todos os checkpoints ficam como estavam:

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

O primeiro argumento é um nome de ramo na cópia de trabalho (consulte [Nomes de ramos](#branch-names)) ou, sem `--from`, o GUID completo de um checkpoint, tal como o `rdc repo commit` e o `rdc repo log` o mostram. Escrito como `<guid>@<machine>`, indica também a máquina que guarda o checkpoint. Inicie a nova cópia, verifique-a e guarde-a ou elimine-a. Quando tiver de substituir a produção, o `rdc repo promote my-app:rollback-test` torna-a o repositório de produção. A promoção é destrutiva, porque substitui o que a produção contém, por isso altera um repositório grand e pede sempre aprovação, um toque na passkey quando a configuração está no [Armazenamento de Configuração](/pt/docs/config-storage).

## Fundir

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

A fusão é deliberadamente grosseira. Sem `--resolve`, o destino recebe a imagem de origem inteira. Com `--resolve ours` ou `--resolve theirs`, os ficheiros alterados de um só lado vêm desse lado, e os ficheiros alterados dos dois lados são retirados por inteiro do lado indicado pela opção. Não há fusões linha a linha nem marcadores de conflito. Consulte [Fundir e limpar commits](/pt/docs/repo-branching-merge).

## Limpar

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Nada é removido automaticamente: não existe política de retenção. Um checkpoint só ocupa disco para os dados que mudaram depois dele, mas isso acumula-se, pelo que o armazenamento cresce com cada checkpoint até o `gc` ser executado. O `gc` elimina os checkpoints que nenhum nome de ramo nem nenhum `HEAD` alcança, e só com `--apply`. Não toca no que uma promoção substituiu, ou seja, nas entradas com a etiqueta `pre-promote-`.

## Nomes de ramos

```bash
rdc repo branch my-app:work --branch before-migration
```

Um nome de ramo aponta para o checkpoint mais recente de uma cópia de trabalho, para que o `checkout` o possa indicar em vez de um GUID. Os nomes dos ramos, o `HEAD` e o registo das posições anteriores vivem na configuração local da CLI, não na máquina, que é a mesma divisão que o git faz entre objetos e refs. Enviar um checkpoint para outra máquina envia o checkpoint, não os nomes dos seus ramos.

## Para agentes de IA

O [servidor MCP](/pt/docs/ai-agents-mcp) oferece as mesmas operações como ferramentas: `repo_commit`, `repo_log`, `repo_diff` e `repo_checkout`. Um agente pode criar um checkpoint antes de um passo arriscado, ler o que o seu trabalho alterou e recomeçar a partir de um checkpoint numa nova cópia, sem tocar na produção. Alterar um repositório de produção continua a ser recusado, a menos que uma pessoa o autorize; consulte [Segurança dos agentes de IA](/pt/docs/ai-agents-safety).

## Quanto custa um checkpoint

Cada checkpoint é um novo repositório com a sua própria licença, e o mesmo acontece com cada checkout.

- **Com uma conta** (plano Gratuito ou um plano pago), cada checkpoint e cada checkout usa uma configuração de servidor da quota mensal do plano. Os [limites dos planos](/pt/docs/subscription-licensing) indicam as configurações por mês. Um checkpoint usa exatamente uma configuração, e renovar a sua licença mais tarde não usa nenhuma.
- **Os checkpoints não contam para o limite de repositórios.** O limite conta apenas os repositórios originais, por isso um histórico longo nunca faz um plano ultrapassá-lo.
- **Sem conta** (a Licença gratuita), cada checkpoint e cada checkout usa uma das 3 licenças gratuitas que uma máquina pode ter em simultâneo, cada uma válida durante 48 horas.

Precisar de mais checkpoints é um dos motivos para passar a um plano pago: a quota de configurações maior cobre checkpoints frequentes, por exemplo um antes de cada execução de um agente.

**Relacionado:** [Ramificação ao estilo Git](/pt/docs/repo-branching), [rdc repo diff](/pt/docs/repo-diff), [Tutorial de branching](/pt/docs/tutorial-branching), [Segurança dos agentes de IA](/pt/docs/ai-agents-safety).
