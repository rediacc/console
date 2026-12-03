---
title: "Regras de Migração em Direto"
description: "Etiquete contentores para checkpoint e restauro e escreva aplicações que sobrevivam a um restauro."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: pt
sourceHash: "74182c661afa2aca"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# Regras de Migração em Direto

O checkpoint e restauro (CRIU) guarda o estado de memória dos contentores em execução para que continuem onde pararam, na mesma máquina ou noutra. É por adesão em cada contentor, e as aplicações têm de tolerar as quebras de ligação que um restauro provoca.

## Aderir com uma etiqueta

Acrescente `rediacc.checkpoint=true` a cada contentor cujo estado de processo deva ser mantido. Os contentores sem a etiqueta, como as bases de dados e as caches, arrancam de novo e recuperam pelos seus próprios mecanismos (um registo de escrita antecipada ou um ficheiro só de acréscimo). O CRIU é instalado pelo `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Não defina as capacidades do CRIU à mão. O `renet compose` acrescenta o mínimo de que um contentor etiquetado precisa: um pequeno conjunto de capacidades adicionais, sem confinamento AppArmor e com o espaço de nomes de utilizador do anfitrião. Os contentores sem a etiqueta mantêm a postura predefinida mais estrita. O perfil seccomp predefinido do Docker mantém-se.

## Fluxos de checkpoint

| Comando | Efeito |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Guarda o estado dos processos antes de parar. O `repo up` seguinte restaura-o. É o fluxo principal na mesma máquina. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Capta o estado de memória e de disco dos contentores etiquetados e transfere o volume. Restaure no destino. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Clona o estado do original em execução para um fork. O `repo up` do fork restaura-o enquanto o original continua a correr. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Move um repositório com o seu estado de processos. |
| `rdc repo up <repo> --skip-checkpoint` | Ignora o estado guardado e arranca de novo. |

O `repo up` restaura automaticamente os dados do checkpoint quando existem. O restauro segue o `depends_on` do compose: as bases de dados arrancam e ficam saudáveis primeiro, e só depois os contentores de aplicação etiquetados são restaurados.

Os processos restaurados que detêm os endereços de loopback do original são redirecionados para os endereços do próprio fork, pelo que usam os dados do fork e nunca os do original.

## Escrever aplicações que sobrevivam a um restauro

- **As ligações TCP ficam obsoletas depois de um restauro.** Nenhum fluxo suportado preserva ligações estabelecidas, pelo que todas as ligações persistentes (pools de bases de dados, websockets, filas) têm de tratar `ECONNRESET` e voltar a ligar-se.
- Use bibliotecas de pools de ligações que voltem a ligar-se automaticamente.
- Acrescente uma rede de segurança para os erros de sockets obsoletos levantados pelo interior das bibliotecas, como um handler `uncaughtException` em Node.js.
- Deixe as políticas de reinício em paz. São geridas automaticamente.
- Ligue-se a outros serviços pelo nome do serviço, não pelos nomes DNS do Docker.

O [modelo heartbeat](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) é uma implementação de referência.

## Relacionado

- [Regras do Rediacc](/pt/docs/rules-of-rediacc)
- [Cópia de Segurança e Restauro](/pt/docs/backup-restore)
- [Repositórios](/pt/docs/repositories)
- [Tutorial de migração em direto](/pt/docs/tutorial-live-migration)
