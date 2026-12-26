---
title: "Modelo de Segurança: Aprovações, Mudança de Chave e Recuperação"
description: "As funções das passkeys, como os comandos perigosos são aprovados, o que acontece quando a chave da organização muda e o que é recuperável."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: pt
sourceHash: "ed66a23f2d519ccb"
sourceCommit: "5bbb7a8901ea687511414fefd623064bf57d00b6"
---

# Modelo de segurança: aprovações, mudança de chave e recuperação

Esta página trata das passkeys que desbloqueiam e aprovam, dos modos de aprovação dos comandos perigosos, da mudança de chave e da recuperação. O modelo mais amplo está em [Modelo de segurança](/pt/docs/security-model).

## Funções das passkeys

| Função | Passkey | Finalidade |
|---|---|---|
| Chave de desbloqueio | Uma passkey com PRF: uma chave de segurança, um telemóvel, o iCloud Keychain, o Google Password Manager, o 1Password | Abre a configuração |
| Chave de aprovação | Qualquer passkey, incluindo o Bitwarden | Assina as aprovações; nunca abre a configuração |

Por omissão, uma passkey faz as duas coisas quando consegue desbloquear. Um membro ou a organização pode exigir uma chave de aprovação separada. Cada membro guarda o código de recuperação e uma segunda chave de desbloqueio.

## Aprovações

- **Modo seguro (predefinido).** Um toque por comando perigoso. Cada aprovação assina exatamente esse comando e é válida uma só vez.
- **Permitir por sua conta e risco.** A organização ativa-o (desativado por omissão). Um membro liga-o durante 15 minutos a 8 horas, uma faixa aparece enquanto está ligado, e termina quando a configuração bloqueia.
- **Não abrangido.** Os repositórios grand e as eliminações de repositórios inteiros também perguntam enquanto Permitir por sua conta e risco está ligado, e Permitir por sua conta e risco não abrange os comandos que uma IA propõe. A IA pergunta-lhe antes de alguns passos, e outros passos podem correr sem uma pergunta.
- **Rotinas agendadas.** As verificações de segurança, os backups e as verificações de saúde aplicam apenas os tipos de correção que um administrador pré-aprovou, nas máquinas e repositórios aprovados. Tudo o resto aguarda por uma pessoa.

## Que comandos pedem uma passkey

Na consola Web, estes comandos pedem uma passkey. Todos os outros são executados sem ela. Uma pré-visualização (`--dry-run`, ou um comando que apenas pré-visualiza até ser indicado `--apply`) não altera nada e não precisa de passkey.

| Área | Comandos |
|---|---|
| Repositórios | `repo delete`, `repo down`, `repo gc`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete` |
| Backups | `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup strategy remove`, `backup toc-key sync` |
| Máquinas | `machine access push`, `machine access remove`, `machine deprovision`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `plan machines remove`, `plan retire` |
| Clusters e datastores | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Configuração e cofre | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Outros | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Alguns comandos só a pedem em certos casos:

- **Num repositório original, não numa cópia:** `repo merge` e `repo pull`.
- **Com uma opção que compra uma máquina:** `repo push --provision` e `repo migrate --provision`.
- **Com uma opção que descarta dados:** `ops up --discard-snapshots` e `ops up --discard-disks`.
- **Com uma palavra-passe para o primeiro início de sessão numa máquina:** `machine add --password`.

A lista indica como um comando é confirmado, e não que todos os comandos possam ser executados na consola Web.

## Mudança de chave

Mudar a chave da organização tem quatro efeitos:

1. Cada membro atual cujo código o administrador comparou recebe a nova chave.
2. Todas as configurações e o seu histórico recebem chaves novas.
3. O segredo do próprio servidor é substituído.
4. Os membros removidos não recebem nada.

Dois códigos são comparados por telefone ou pessoalmente: o administrador escreve o código de cada membro, e cada membro escreve o código do cofre antes de a nova chave ser usada. O servidor não mostra nenhum dos dois. Em alternativa, uma organização pode voltar a convidar todos os membros após uma mudança de chave.

## O que é recuperável

![Caminhos de desbloqueio e recuperação](/img/security-unlock-recovery.svg)

| Situação | Recuperação |
|---|---|
| Dispositivo perdido | Desbloqueie com a segunda chave de desbloqueio e adicione depois uma de substituição |
| Chaves de desbloqueio perdidas | Desbloqueie com o kit de recuperação e inscreva depois uma nova chave de desbloqueio |
| Kit perdido | Gere-o de novo a partir de uma chave de desbloqueio que funcione; a impressão antiga deixa de funcionar |
| Tudo perdido | Um proprietário ou administrador volta a adicionar o membro |
| O último titular de chave perde tudo | Irrecuperável, e é por isso que se pedem uma segunda chave de desbloqueio e um segundo titular de chave |
| Membro removido | As suas chaves e tokens desaparecem de imediato |

O servidor recusa a eliminação de uma chave de desbloqueio, a remoção de um membro ou a saída de um membro que deixasse menos de dois titulares de chaves e nenhum código de recuperação.

## Relacionado

- [Modelo de segurança](/pt/docs/security-model)
- [Avisos de segurança](/pt/docs/security-advisories#approvals)
- [Segurança dos agentes de IA](/pt/docs/ai-agents-safety)
