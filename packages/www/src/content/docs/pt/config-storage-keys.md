---
title: Chaves e Recuperação do Armazenamento de Configuração
description: Chaves de desbloqueio, chaves de aprovação, o kit de recuperação, membros e a mudança da chave da organização
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.1
language: pt
sourceHash: "4b0fbbc67679a59f"
sourceCommit: "bb7011f71a5759fd627296e13f316a393f0b2659"
---

# Chaves e recuperação

Cada membro abre a configuração com as suas próprias chaves de desbloqueio e aprova os comandos perigosos com uma chave de aprovação. Esta página trata dos tipos de chaves, do kit de recuperação, da gestão de membros e da mudança da chave da organização. Para a configuração inicial, consulte [Armazenamento de Configuração](/pt/docs/config-storage).

## Tipos de chaves

| Função | Que passkeys | O que faz |
|---|---|---|
| **Chave de desbloqueio** | Uma passkey que produz um segredo PRF | Abre a configuração |
| **Chave de aprovação** | Qualquer passkey | Assina as aprovações de comandos perigosos |
| **Código de recuperação** | Código `RC1-` do kit de recuperação | Abre a configuração quando não há nenhuma chave de desbloqueio à mão |

Uma organização pode ativar **Exigir chaves de acesso** na página Cofre. Os membros passam então a desbloquear com uma passkey, e o código de recuperação é a única outra forma. As chaves de desbloqueio são adicionadas e removidas na página Cofre sem reencriptar nada.

## Compatibilidade das passkeys

| Fornecedor | Chave de desbloqueio | Chave de aprovação |
|---|:---:|:---:|
| YubiKey e outras chaves de segurança FIDO2 | Sim | Sim |
| iCloud Keychain (macOS 15+, iOS 18+) | Sim | Sim |
| Google Password Manager | Sim | Sim |
| 1Password, Dashlane | Sim | Sim |
| Extensão Bitwarden | Não | Sim |
| Windows Hello | Não | Sim |

Um computador sem autenticador PRF local pode usar um telemóvel: o navegador mostra um código QR e o telemóvel aprova o pedido. O PRF híbrido exige iOS 18.4+ ou um Android recente.

## Kit de recuperação

Cada membro recebe um kit na inscrição, com o nome do armazenamento, o e-mail da conta, o código, um QR do código e os passos de recuperação. Uma verificação de gravação pede os últimos 4 carateres do código ou a leitura do seu QR antes de a inscrição continuar. Usar o código de recuperação notifica todos os membros do armazenamento, e o membro mantém depois o código ou substitui-o.

## Salvaguarda contra o bloqueio

O servidor recusa eliminar uma chave de desbloqueio, remover um membro ou aceitar a saída de um membro quando isso deixasse menos de dois titulares de chaves e nenhum código de recuperação. Os segredos de máquina e as concessões de agentes não contam como titulares de chaves. Se o último titular de chave perder todas as chaves de desbloqueio e o kit, o armazenamento não pode ser recuperado.

## Membros

Gira os membros na página **Membros do cofre** do portal.

1. **Add.** O novo membro cria um par de chaves no navegador, e o navegador desbloqueado de um administrador sela a chave da organização para ele.
2. **Verify.** Antes de a chave ser partilhada, o membro lê o código do próprio ecrã, por telefone ou pessoalmente, e o administrador escreve-o. Depois o administrador lê o código do cofre, e o membro escreve-o antes de abrir a chave. O portal mostra ambos os códigos na página dos métodos de desbloqueio.
3. **Remove.** As chaves e os tokens do membro são eliminados de imediato. São exigidas autenticação de dois fatores e nova autenticação.

## Mudar a chave da organização

Use a página Cofre ou execute:

```bash
rdc vault rotate-key
```

- A nova chave vai para cada membro cujo código o administrador escreveu. Cada um deles escreve, no próximo desbloqueio, o código do cofre lido pelo administrador. Os restantes são convidados de novo.
- Um administrador que desbloqueia com uma passkey guarda primeiro um novo kit de recuperação. O antigo vale até a mudança terminar.
- Todas as configurações, o seu histórico e a sua política são reencriptados.
- Os membros removidos não recebem nada.
- Os segredos de máquina e as concessões de agentes terminam e têm de ser emitidos de novo.

Uma organização pode escolher antes **Convidar de novo após a mudança de chave**: a nova chave vai apenas para o administrador, e todos os outros membros voltam a entrar através de um convite.

## Relacionado

- [Armazenamento de Configuração](/pt/docs/config-storage)
- [Segurança](/pt/docs/config-storage-security)
- [Modelo de Segurança](/pt/docs/security-model)
