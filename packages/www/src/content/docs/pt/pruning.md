---
title: "Limpeza"
description: "Remova artefactos órfãos do datastore, imagens de repositórios desconhecidos e restos da configuração local para recuperar espaço em disco e manter o estado coerente."
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: pt
sourceHash: "75b4727cea984677"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Limpeza

A limpeza remove o estado que já não corresponde a um recurso ativo. Dois comandos cobrem dois âmbitos, e cada um corre sem o outro. Ambos aplicam as alterações por omissão, por isso execute primeiro `--dry-run`. Uma simulação não escreve nada, nem na máquina nem na configuração.

| Comando | Limpa |
|---|---|
| `rdc machine prune <machine>` | Artefactos do datastore na máquina e, opcionalmente, imagens de repositórios órfãs ou desconhecidas |
| `rdc config prune` | Restos na configuração local: cache de certificados, arquivos expirados, referências soltas |

Os snapshots no armazenamento de chunks não são limpos aqui. O servidor limpa-os ao abrigo de uma [política de retenção](/pt/docs/backup-restore-retention). Para recuperar espaço dentro de repositórios ativos, use o [`rdc repo trim`](/pt/docs/repositories-storage#reclaim-space-with-trim).

## Limpeza da máquina

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

A execução base limpa o que os repositórios eliminados deixam para trás: diretórios de montagem vazios, ficheiros de bloqueio obsoletos, snapshots de execuções de backup terminadas à força, sandboxes órfãs do VS Code, cadeias de firewall órfãs e entradas órfãs de `authorized_keys` SSH de repositórios que já não estão ativos. Algumas categorias expõem outras, pelo que uma segunda execução apanha a cascata. Um datastore limpo termina a simulação com `No orphaned resources found. Datastore is clean.`

### Eliminar imagens de repositórios

Duas opções por adesão eliminam também imagens de repositórios. Ambas verificam primeiro: um repositório montado ou em execução na máquina é reportado e ignorado, e o `--force-delete-mounted` substitui isso.

- O `--orphaned-repos` é grosseiro. Elimina todas as imagens que nenhum ficheiro de configuração em `~/.config/rediacc/` indica, incluindo os forks feitos por outras ferramentas.
- O `--prune-unknown` é cirúrgico, e a escolha para a limpeza de rotina. Elimina apenas as imagens que não estão em nenhum desses ficheiros de configuração e não têm marca de fork no espelho de estado da máquina.

Uma imagem indicada por uma configuração nunca é eliminada, nem a imagem de que descende um fork configurado. Para remover uma imagem-mãe dessas, elimine primeiro os seus forks: a execução indica-os. A imagem de um repositório eliminado só é removida na máquina onde ele foi eliminado. Noutra máquina permanece, digam o que disserem `--force` ou `--grace-days`, e a execução indica o comando que a elimina ali: `rdc repo admin orphan delete <guid>@<machine>`. O mesmo acontece quando a entrada arquivada não diz onde o repositório foi eliminado. O `--force` apenas termina o período de tolerância das imagens arquivadas. Não salta nenhuma pergunta. De uma configuração armazenada no servidor de contas são lidos tanto a cópia do servidor como o ficheiro local, pelo que uma alteração local ainda não enviada também conta. Uma configuração que não se consegue ler faz recusar a execução, mesmo com `--force`, e o comando termina com um código diferente de zero.

Imediatamente antes de cada eliminação, a máquina e todas as configurações são lidas de novo. Uma imagem que entretanto tenha sido montada, restaurada ou registada é ignorada, e a execução diz porquê. Se a meio deixar de ser possível ler uma configuração, a execução para, reporta o que eliminou e o que deixou, também em JSON, e termina com o código 1.

Na consola web, e através de `rdc serve`, uma execução lê uma só configuração. Lista as imagens que essa própria configuração arquivou e não elimina nenhuma. Para as eliminar, execute o comando com o `rdc` num computador.

### Eliminar imagens desconhecidas com `--prune-unknown`

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Os repositórios criados antes de existir o espelho de estado e não montados de novo desde então aparecem como `unknown` em `rdc repo list -m`, sejam eles o que forem. Reveja a simulação antes de eliminar.

Iniciar um fork com `rdc repo up` regista que é um fork, e o `--prune-unknown` nunca elimina um fork registado. Só um repositório indicado por uma configuração pode ser iniciado desta forma. Um repositório original só está protegido por uma configuração que este computador consiga ler. Quando uma imagem da lista pertence a uma configuração noutro computador, não execute aqui o comando sem `--dry-run`: a execução pode eliminar essa imagem.

A execução lista o GUID, o tamanho e a idade de cada imagem, bem como as configurações que leu. As configurações noutros computadores não estão entre elas, por isso uma imagem usada por uma delas pode aparecer na lista.

### Remover o que os push guardaram

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

Um push para outra máquina guarda uma cópia da imagem nas duas máquinas, para que o push seguinte envie apenas a diferença. O `--push-bases` lista estas cópias e não remove mais nada. Só é removida uma cópia que o é com certeza: a máquina ou uma configuração tem registo do push. Uma cópia que alguém abriu como aplicação permanece, tal como tudo aquilo de que a execução não tenha a certeza. Primeiro lista o espaço e pergunta. O push seguinte destas aplicações envia a imagem inteira uma vez. Uma IA e uma execução na consola web obtêm apenas a lista. Um repositório eliminado leva consigo as suas cópias nas duas máquinas e indica as que uma máquina guardou. `--push-bases` remove-as mais tarde.

## Limpeza da configuração

O `rdc config prune` trabalha apenas sobre o ficheiro de configuração local, sem SSH. Limpa três grupos:

1. **Entradas da cache de certificados** cujo repositório, máquina ou GUID já não está na configuração.
2. **Repositórios arquivados expirados**, eliminados há mais de 90 dias, quando outra entrada da configuração tem a mesma chave de disco. Uma entrada que contém a única cópia de uma chave de disco mantém-se, por mais antiga que seja, e o comando indica o seu nome. As entradas mais recentes são reportadas com os dias restantes.
3. **Referências soltas**: uma máquina associada a uma estratégia que já não existe, e filtros de estratégias que indicam um repositório que já não existe. Um repositório na lista `--include` de uma estratégia de backup só é retirado quando foi eliminado, ou depois de uma pergunta, porque uma aplicação que mudou de nome perderia o seu backup. Quando o novo nome é certo, a lista acompanha-o. O último nome de uma lista fica sempre, porque uma lista vazia significa todos os originais.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Opção | Efeito |
|------|--------|
| `--purge-archived` | Elimina todos os repositórios arquivados com a sua chave de disco, independentemente da idade. Os backups destes repositórios deixarão de poder ser abertos. O comando lista cada um, assinala as únicas cópias de uma chave e pede a uma pessoa que escreva o número de repositórios. Os agentes são recusados |
| `--orphan-repos` | Move para o arquivo as entradas de repositórios que não estão em nenhuma máquina. Cada uma mantém a sua chave de disco e os segredos do repositório. Uma IA só faz isto com a aprovação de uma pessoa. Execute primeiro `rdc config reconcile` |
| `--gone-machine-repos` | Arquiva as entradas colocadas numa máquina que já não está na configuração. Seleciona apenas este grupo |

Os recursos ativos, as credenciais, o bloco da conta e os known hosts nunca são tocados.

## Segurança

- **Várias configurações.** Ambas as opções leem todos os ficheiros de configuração do computador, pelo que um repositório em `production.json` sobrevive a uma limpeza feita contra `staging.json`. Uma configuração desatualizada perde essa proteção.
- **Entradas arquivadas.** Um repositório removido com `--archive-config` pode ser restaurado com `rdc repo admin archive restore <guid>`. Passados 90 dias, ambos os comandos de limpeza eliminam a entrada, a não ser que ela contenha a única cópia da sua chave de disco. Uma entrada assim só desaparece quando uma pessoa a elimina definitivamente com `rdc repo admin archive purge <guid>`.
- **Período de tolerância das imagens.** Ambas as opções deixam a imagem de um repositório arquivado na máquina onde ele foi eliminado durante 7 dias, a menos que se passe `--force`. O `--grace-days` prevalece sobre `defaults.pruneGraceDays`, que prevalece sobre 7. Defina o valor predefinido com `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. Isso não encurta os 90 dias. Quando os relógios do computador e da máquina diferem, conta o que marca a hora mais atrasada.
- **Máquinas e datastores inteiros.** O `rdc machine deprovision` e o `rdc datastore delete` são recusados enquanto houver lá dentro uma imagem que a configuração atual não indica, enquanto uma aplicação eliminada ainda lá for conservada, ou quando não é possível listar as imagens. O `--force` não altera isso. Uma máquina que desapareceu ou já não responde remove-se da configuração com `rdc machine remove`, que não destrói nada.

## Relacionado

- [Retenção e armazenamento](/pt/docs/backup-restore-retention)
- [Repositórios](/pt/docs/repositories)
- [Transferência de Backups](/pt/docs/backup-download)
