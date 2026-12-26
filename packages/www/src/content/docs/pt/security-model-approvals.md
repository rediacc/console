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
sourceHash: "96b3df9a9269fc57"
sourceCommit: "bb7011f71a5759fd627296e13f316a393f0b2659"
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
