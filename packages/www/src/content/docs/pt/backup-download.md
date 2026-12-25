---
title: "Transferência de Backups"
description: "Copie a imagem encriptada de um repositório para um diretório local ou uma unidade externa, mantenha um ficheiro por snapshot ou reconstrua-a a partir do armazenamento de backups sem nenhuma máquina."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: pt
sourceHash: "081d4435f059ca03"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Transferência de Backups

O `rdc backup download` mantém uma cópia da imagem encriptada de um repositório num diretório local ou numa unidade externa. A cópia é o mesmo texto cifrado que está na máquina, e a chave de disco que a abre fica na configuração, pelo que a inscrição no [armazenamento de configuração](/pt/docs/config-storage) é a forma de a manter segura. Sem a chave de disco, a imagem não pode ser aberta.

## Transferir a partir de uma máquina

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. Monte a unidade. O `--to` tem de ser um diretório existente e com permissão de escrita, e nunca é criado.
2. Execute o comando. Cada execução faz um snapshot temporário do repositório, envia as diferenças com rsync e compara um sha256 com o snapshot da máquina.
3. Encontre a imagem em `<machine>/<name>.<tag>.<time>.img`, com um ficheiro `.state.json` ao lado.

Cada execução escreve um ficheiro próprio, por isso as cópias anteriores mantêm-se. Para poupar transferência e espaço, acrescente `--update`: a execução transforma então a cópia anterior mais recente no novo snapshot por delta do rsync, e o destino precisa de espaço para uma cópia, não duas. A cópia mais antiga deixa de existir, e a saída indica os dois snapshots. `--update <file>` escolhe outra cópia. O espaço livre é verificado primeiro.

Opções úteis: `--all -m <machine>` copia todos os repositórios grand da máquina (`--include-forks` acrescenta os forks), `--bwlimit <rate>` limita a largura de banda (`100Mbps`, `12.5M`), `--checkpoint` congela primeiro o repositório, `--retries <n>` define as tentativas após uma falha de rede (predefinido 3), `--skip-verify` dispensa a comparação sha256 e `--skip-space-check` avisa em vez de recusar quando o espaço livre pode ser insuficiente.

### Execuções interrompidas

O ficheiro de estado regista o `status`, que se mantém `incomplete` (não utilizável) até uma execução ser verificada. Depois de uma interrupção, execute o mesmo comando de novo. Só são enviadas as diferenças, e termina com 0 quando o estado passa a `complete`.

### Requisitos e unidades

A transferência exige o rsync 3.1.3 ou superior localmente, sem recurso a SFTP. No macOS execute `brew install rsync`, porque o openrsync incluído não o consegue executar. No Windows, instale o MSYS2 com rsync ou use a aplicação de ambiente de trabalho. O FAT32 não suporta ficheiros com mais de 4 GiB, e a execução é recusada. O exFAT sem suporte para ficheiros esparsos guarda o tamanho aparente completo.

## Transferir a partir do armazenamento de backups

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

O `--store` reconstrói a imagem a partir do armazenamento de chunks sem nenhuma máquina envolvida. Recebe exatamente um nome de repositório e nenhuma das opções de transferência de máquina acima, porque a obtenção do armazenamento verifica todos os chunks e retoma por si.

- **Token.** O `REDIACC_TOKEN` precisa dos âmbitos `backup:read` e `backup:restore`. Um início de sessão da CLI nunca traz `backup:restore`, por isso crie o token na página API Tokens do portal, numa equipa, como proprietário ou administrador da organização.
- **Snapshot.** É obtido o mais recente do repositório indicado. Um fork tem snapshots próprios, por isso indique-o como `name:tag`. O `--at <time|snapshot>` escolhe outro, e o `--from <storeId>` lê um [armazenamento](/pt/docs/backup-destinations) indicado.
- **Script.** Quando os backups do repositório vêm de duas máquinas e o `rdc` não consegue saber qual é a pretendida, um script é recusado. Indique a máquina uma vez, como `mail@<machine>`, e o mesmo comando funciona todas as noites. Para uma máquina que não está na configuração, a recusa apresenta um código a usar em vez do nome.
- **Retoma.** Uma obtenção interrompida mantém a cópia parcial, e o mesmo comando continua.

A imagem é escrita em `<dir>/<name>.<tag>.<snapshot>.img`. `<snapshot>` é a hora UTC e o id curto do snapshot, por isso cada snapshot mantém o seu próprio ficheiro e um download nunca altera outro. Fora do Linux permanece encriptada e não pode ser aberta localmente, por isso envie-a para uma máquina Linux com `rdc backup upload`.

Para poupar transferência e espaço, `--update <file>` transforma uma imagem mais antiga do mesmo diretório no snapshot obtido. A imagem mais antiga deixa de existir, e a saída indica os dois snapshots.

## Enviar uma cópia de volta

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

O `rdc backup upload` envia uma imagem transferida para uma máquina e regista-a como um novo repositório. A transferência retoma após uma interrupção, e a máquina verifica o sha256 e confirma que a imagem é um repositório encriptado válido antes de a colocar. O ficheiro de estado ao lado da imagem fornece a chave de disco, ou o `--from-repo <name>` indica o repositório que a fornece quando o ficheiro se perdeu. Outras opções: `--as <name>` dá nome ao repositório, `--datastore <name>` escolhe o datastore, `--up` inicia-o, `--bwlimit` e `--retries` equivalem às da transferência, e `--skip-verify` dispensa a comparação sha256.

Uma imagem enviada traz de volta os dados próprios do cliente. A sua primeira licença nunca espera por causa do número de máquinas, mesmo que o repositório arranque dias depois ou a partir de outro computador com a mesma configuração. Se a conta não conhecer o repositório de onde a imagem foi copiada, a licença conta como trabalho novo, e o `rdc` avisa antes da transferência. Um `rdc` mais antigo que altere a configuração antes dessa primeira licença perde a origem, e a licença conta então como trabalho novo: atualizar primeiro cada `rdc` que use a configuração.

## Snapshots de transferência obsoletos

Uma transferência terminada à força pode deixar o seu snapshot para trás. O `rdc machine prune <machine>` remove-o (`--dry-run` lista primeiro).

## Relacionado

- [Cópia de Segurança e Restauro](/pt/docs/backup-restore)
- [Cópias de máquina para máquina](/pt/docs/backup-restore-machine-copy)
- [Limpeza](/pt/docs/pruning)
