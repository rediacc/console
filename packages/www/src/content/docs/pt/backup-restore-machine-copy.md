---
title: "Cópias de Máquina para Máquina"
description: "Envie um repositório para outra máquina, traga-o de volta, liste o que um envio deixou e migre um repositório entre máquinas."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: pt
sourceHash: "a0edcb303573dd26"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Cópias de Máquina para Máquina

O `rdc repo push` e o `rdc repo pull` copiam um repositório encriptado entre duas máquinas já presentes na configuração, por SSH. A cópia em si não envolve nenhum servidor de conta nem armazenamento na nuvem. Ambos os comandos precisam de uma licença de repositório válida, e uma Licença gratuita é suficiente ([O que cada operação precisa](/pt/docs/subscription-licensing-operations)). Para um histórico ponto a ponto, use antes [snapshots](/pt/docs/backup-restore-snapshots).

Cada comando atua sobre um repositório, indicado por ref (`name`, `name:tag` ou `name@machine`). Não existe uma forma para todos os repositórios.

## Um fork noutra máquina

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

Isto cria um fork temporário, envia-o para `server-1`, remove o fork temporário da primeira máquina e arranca a cópia na outra máquina. A configuração regista-a como `my-app-server-1:staging`. Sem `--up`, a cópia não é arrancada.

- O original continua a funcionar e não é alterado.
- Todos os dados da aplicação vão junto, incluindo as palavras-passe guardadas. Os limites de recursos também.
- Após uma interrupção, execute novamente o mesmo comando. Continua a partir de onde ficou.

Se `server-1` não tiver domínio, a cópia não tem endereço público. Para lhe atribuir um:

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## Push

```bash
rdc repo push my-app --to server-1
```

A imagem é copiada com o mesmo GUID, pelo que isto é um backup ou uma migração, não um fork. Para uma cópia independente, [crie um fork na outra máquina](#a-fork-on-another-machine). O primeiro envio leva a imagem inteira. Os envios seguintes enviam apenas os blocos alterados em relação a uma imagem base retida, sem opções. A cópia fica como artefacto de backup, não como repositório em execução. Transforme-a num com:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Opção | Efeito |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Destino. Um nome de armazenamento é recusado |
| `--provision <provider>` | Cria o destino através de um fornecedor de nuvem, se não existir |
| `--checkpoint` | Não é aceite nesta versão. A aplicação arranca a partir do seu disco |
| `--force` | Substitui um backup existente |
| `--bwlimit <limit>` | Limite de transferência, como `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Escolhe explicitamente a imagem base ou a estratégia de delta por blocos |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Desmonte o repositório, se estiver montado. O pull recusa-se a substituir um repositório que está em uso, incluindo um baseado em diretório.
2. Execute o pull. As opções `--from-machine`, `--force`, `--bwlimit`, `--delta-base` e `--strategy` equivalem às do push.
3. Passe `--up` para montar e implementar no mesmo comando, ou execute `rdc repo up` depois.

## Quando a cópia no destino pode ser mais recente

Um push ou um pull só substitui a cópia no seu destino quando essa cópia é um estado anterior daquilo que é enviado. Qualquer atualização normal é um desses casos, e nada é perguntado.

| A cópia no destino | O que acontece |
|-----------------------------|--------------|
| É o que uma transferência anterior a partir daqui lá deixou | É substituída |
| Foi lá usada desde então, ou outra coisa foi posta no seu lugar | A transferência é recusada antes de se enviar o que quer que seja, também com `--force` |
| Nada prova qual delas é mais antiga | É posta de lado, e a transferência continua |

O resultado da transferência nomeia a cópia que foi posta de lado, com o seu tamanho e a última escrita. Fica lá até que uma pessoa a elimine. O `rdc machine health` comunica-a, e comunica também as transferências recusadas, com o código de saída 1 até que alguém decida. Na máquina que tem a cópia, isto mostra cada uma com os comandos que a recuperam ou eliminam:

```bash
sudo renet repository put-aside --list
```

A primeira transferência depois de uma atualização pode pôr uma cópia de lado uma vez, porque nenhuma anterior deixou um registo. É conservada uma cópia por cada repositório. Quando há uma segunda em dúvida, a transferência é recusada.

Arrancar uma réplica de reserva conta como usá-la, e o push seguinte para ela é recusado. Para experimentar uma réplica de reserva, faça um fork da cópia nessa máquina e arranque o fork.

Uma escrita conta pela sua hora. O rdc não vê uma escrita que devolva a um ficheiro num repositório baseado em diretório exatamente a sua hora antiga, como o `rsync --inplace -t` ou um contentor VeraCrypt podem fazer.

Um pull não verifica primeiro o espaço livre. Na máquina que faz o pull, precisa de espaço até ao tamanho do repositório. Quando o disco fica cheio, o pull falha, o que foi obtido é removido e a cópia que lá está fica como estava.

É o rdc que inicia a transferência que decide isto, por isso todos os computadores e todas as tarefas que fazem push precisam de um rdc atualizado.

## Ver o que um envio deixou

```bash
rdc repo list --machine server-1
```

A cópia aparece com o seu próprio nome. Uma segunda linha com um GUID em bruto é a base retida que torna o envio seguinte incremental. O `rdc backup list --machine <machine>` lê apenas as pastas `hot/` e `cold/` das execuções agendadas, pelo que não mostra uma cópia enviada.

## Migrar

```bash
rdc repo migrate my-app@server-1 --to server-2
```

A migração transfere em duas fases, uma cópia em massa enquanto o repositório corre e uma breve paragem para o delta. Move o repositório: depois disso, nada corre na máquina antiga. O seu disco é conservado lá durante pelo menos 7 dias, ou com `--keep-source` até que uma pessoa o elimine. Consulte [o disco antigo](/pt/docs/repositories-migrate#the-old-disk). O push deixa a origem intacta.

| Opção | Efeito |
|--------|--------|
| `--provision <provider>` | Cria o destino através de um fornecedor como `hetzner` ou `linode` |
| `--checkpoint` | Não é aceite nesta versão. A aplicação arranca a partir do seu disco |
| `--skip-dns` | Dispensa a atualização dos registos DNS |
| `--bwlimit`, `--delta-base`, `--strategy` | Como no push |

## Relacionado

- [Cópia de Segurança e Restauro](/pt/docs/backup-restore)
- [Transferência de Backups](/pt/docs/backup-download)
- [Repositórios](/pt/docs/repositories)
