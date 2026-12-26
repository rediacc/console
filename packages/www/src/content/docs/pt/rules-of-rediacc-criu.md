---
title: "Regras de Migração em Direto"
description: "O que o rdc faz com --checkpoint e --skip-checkpoint nesta versão, e o que a opção exigia até agora."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: pt
sourceHash: "9bf150bef905c00f"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# Regras de Migração em Direto

> `--checkpoint` não é aceite nesta versão. A aplicação arranca a partir do seu disco. Esta página descreve o que poderá voltar numa versão posterior.

| Comando | Efeito |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | É recusado nesta versão. A aplicação arranca a partir do seu disco. |
| `rdc repo push <repo> --to <machine> --checkpoint` | É recusado nesta versão. A aplicação arranca a partir do seu disco. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | É recusado nesta versão. A aplicação arranca a partir do seu disco. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | É recusado nesta versão. A aplicação arranca a partir do seu disco. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | É recusado nesta versão. A aplicação arranca a partir do seu disco. |
| `rdc repo up <repo> --skip-checkpoint` | Sem efeito nesta versão: a aplicação arranca sempre a partir do seu disco. |

## Numa versão posterior

A opção poderá voltar numa versão posterior. Eis o que exigia até agora.

O checkpoint e restauro (CRIU) guarda o estado de memória dos contentores em execução para que continuem onde pararam, na mesma máquina ou noutra. É por adesão em cada contentor, e as aplicações têm de tolerar as quebras de ligação que um restauro provoca.

### Aderir com uma etiqueta

Acrescente `rediacc.checkpoint=true` a cada contentor cujo estado de processo deva ser mantido. Os contentores sem a etiqueta, como as bases de dados e as caches, arrancam de novo e recuperam pelos seus próprios mecanismos (um registo de escrita antecipada ou um ficheiro só de acréscimo). O CRIU é instalado pelo `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Não defina as capacidades do CRIU à mão. O `renet compose` acrescenta o mínimo de que um contentor etiquetado precisa: um pequeno conjunto de capacidades adicionais, sem confinamento AppArmor e com o espaço de nomes de utilizador do anfitrião. Os contentores sem a etiqueta mantêm a postura predefinida mais estrita. O perfil seccomp predefinido do Docker mantém-se.

### Fluxos de checkpoint

O `repo up` restaura automaticamente os dados do checkpoint quando existem. A imagem de memória só é reposta se nada tiver sido executado no disco desde que foi captada. Caso contrário, a aplicação arranca a partir do seu disco, e o rdc indica-o. O restauro segue o `depends_on` do compose: as bases de dados arrancam e ficam saudáveis primeiro, e só depois os contentores de aplicação etiquetados são restaurados.

Os processos restaurados que detêm os endereços do original chegam, em vez disso, aos serviços do próprio fork, pelo que usam os dados do fork e nunca os do original.

### Escrever aplicações que sobrevivam a um restauro

- **As ligações TCP ficam obsoletas depois de um restauro.** Nenhum fluxo suportado preserva ligações estabelecidas, pelo que todas as ligações persistentes (pools de bases de dados, websockets, filas) têm de tratar `ECONNRESET` e voltar a ligar-se.
- Use bibliotecas de pools de ligações que voltem a ligar-se automaticamente.
- Acrescente uma rede de segurança para os erros de sockets obsoletos levantados pelo interior das bibliotecas, como um handler `uncaughtException` em Node.js.
- Deixe as políticas de reinício em paz. São geridas automaticamente.
- Ligue-se a outros serviços pelo nome do serviço, não pelos nomes DNS do Docker.

O [modelo heartbeat](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) é uma implementação de referência.

### Limites do checkpoint e do restauro

Os checkpoints têm estas restrições:

- **Kernel.** Linux 6.1 ou posterior nas duas máquinas.
- **Rede do anfitrião.** Os contentores com configurações de rede personalizadas não podem ter checkpoint.
- **Memória.** O checkpoint é tão grande como a memória residente do processo. Um processo que mantenha 4 GB em cache produz um checkpoint de 4 GB.
- **Fork em direto na mesma máquina.** O `rdc repo fork <name> --tag <tag> --checkpoint` seguido de `rdc repo up` funciona enquanto o original corre. Os processos restaurados são redirecionados dos endereços do original para os do próprio fork, e a primeira reutilização de uma ligação TCP restaurada continua a falhar.

## Relacionado

- [Regras do Rediacc](/pt/docs/rules-of-rediacc)
- [Cópia de Segurança e Restauro](/pt/docs/backup-restore)
- [Repositórios](/pt/docs/repositories)
- [Tutorial de migração em direto](/pt/docs/tutorial-live-migration)
