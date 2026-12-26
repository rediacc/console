---
title: "Resolução de Problemas: Distribuições"
description: "Resolva recusas do SELinux e do AppArmor, erros do gestor de pacotes e um módulo do kernel em falta nos sistemas operativos de servidor suportados."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: pt
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Resolução de problemas: distribuições

Os sistemas operativos de servidor suportados são o Ubuntu 24.04, o Debian 13, o Fedora 43, o openSUSE Leap 16.0 e o Oracle Linux 10 ([Requisitos](/pt/docs/requirements)). Diferem na política de segurança e no gestor de pacotes. A maioria das configurações funciona sem alterações; os casos abaixo cobrem as exceções.

## Recusas do SELinux

O Fedora 43 e o Oracle Linux 10 correm o SELinux em modo enforcing. O setup não instala nenhuma política personalizada. Quando o setup falha com recusas de acesso, encontre-as no registo de auditoria:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Se uma recusa indicar um caminho de ficheiro, volte a etiquetá-lo com `restorecon -v /path` em vez de desativar o SELinux. Para descartar ou confirmar temporariamente o SELinux, execute `sudo setenforce 0` e depois `sudo setenforce 1` quando a nova etiquetagem estiver estabelecida.

## Recusas do AppArmor

O Ubuntu 24.04 e o openSUSE Leap 16.0 correm o AppArmor. Quando um contentor é bloqueado, procure a recusa:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

Um serviço que o perfil bloqueia pode indicar `security_opt: [apparmor=unconfined]` no seu ficheiro compose. Passa então a correr sem esta proteção, por isso faça-o apenas onde nada mais ajudar. Consulte [Regras do Rediacc](/pt/docs/rules-of-rediacc).

## Erros do gestor de pacotes

| SO | Erro | Solução |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | Uma cache está brevemente desatualizada. Repita o `apt-get update` ao fim de cerca de 15 segundos |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Metadados do repositório obsoletos. Execute `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Execute `sudo zypper refresh rediacc` uma vez |

## Falta um módulo do kernel

No RHEL 10, Rocky Linux 10 e AlmaLinux 10, o `rdc machine setup` para com uma mensagem que contém `failed to load` e `module`. Falta um módulo do kernel de que o Rediacc precisa para o armazenamento.

O kernel de origem do RHEL 10 é distribuído sem este módulo, o que é uma decisão da distribuição e não uma falha do Rediacc. Use antes o Oracle Linux 10: o seu Unbreakable Enterprise Kernel predefinido inclui-o. Consulte [Requisitos](/pt/docs/requirements).

## Relacionado

- [Resolução de Problemas](/pt/docs/troubleshooting)
- [Requisitos](/pt/docs/requirements)
