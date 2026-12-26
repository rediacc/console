---
title: "Regras de Migração em Direto"
description: "A memória dos contentores não é guardada nesta versão: o que faz --checkpoint e o que isso significa para uma aplicação."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: pt
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Regras de Migração em Direto

> A memória dos contentores em execução não é guardada nem reposta nesta versão. Todas as aplicações arrancam a partir do seu disco.

| Comando | Efeito |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | É recusado nesta versão. A aplicação arranca a partir do seu disco. |
| `rdc repo push <repo> --to <machine> --checkpoint` | É recusado nesta versão. A aplicação arranca a partir do seu disco. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | É recusado nesta versão. A aplicação arranca a partir do seu disco. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | É recusado nesta versão. A aplicação arranca a partir do seu disco. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | É recusado nesta versão. A aplicação arranca a partir do seu disco. |
| `rdc repo up <repo> --skip-checkpoint` | Sem efeito nesta versão: a aplicação arranca sempre a partir do seu disco. |
| `renet hub start --checkpoint` e a etiqueta `rediacc.hub.checkpoint` | Sem efeito nesta versão: um contentor inativo é removido e o seu espaço de trabalho mantém-se. |
| A etiqueta `rediacc.checkpoint=true` | Sem efeito nesta versão: não guarda nada e não dá ao contentor nenhum direito adicional. O arranque da aplicação indica-o. |

## O que isto significa para uma aplicação

- **A memória termina com uma paragem.** O que um contentor tem apenas em memória perde-se depois de uma paragem, de uma migração ou de um arranque noutra máquina, e um fork não o recebe. Guarde num volume tudo o que tiver de sobreviver.
- **As ligações também terminam.** Todas as ligações duradouras (pools de bases de dados, websockets, filas) têm de voltar a ligar-se sozinhas. Use bibliotecas que o façam.
- **Uma cópia de uma aplicação em execução** contém o que está no disco nesse momento, tal como após um corte de energia. Para uma cópia que contenha tudo, pare primeiro a aplicação.
- **Direitos.** Um serviço que precise para si de uma capacidade como `NET_ADMIN` indica-a no seu ficheiro compose com `cap_add`. [Etiquetas de capacidade](/pt/docs/services-privileges#capability-labels) diz quais são aceites.
- **As políticas de reinício** são geridas automaticamente. Deixe-as em paz.
- **Endereços.** Ligue-se a outros serviços pelo nome do serviço, não pelos nomes DNS do Docker.

## Memória que uma versão anterior guardou

Uma aplicação pode ainda ter memória que uma versão anterior guardou. O arranque seguinte não a usa: põe-na de lado no volume, e a aplicação arranca a partir do seu disco. O arranque indica o comando que a elimina.

## Relacionado

- [Regras do Rediacc](/pt/docs/rules-of-rediacc)
- [Cópia de Segurança e Restauro](/pt/docs/backup-restore)
- [Repositórios](/pt/docs/repositories)
- [Tutorial de migração em direto](/pt/docs/tutorial-live-migration)
