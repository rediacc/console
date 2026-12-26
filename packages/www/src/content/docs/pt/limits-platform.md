---
title: Sistemas Suportados e Limites de Checkpoint
description: "Sistemas operativos suportados e requisitos de kernel."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: pt
sourceHash: "3d91bf5fb2f17272"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# Sistemas Suportados e Limites de Checkpoint

As máquinas remotas têm de correr um dos sistemas abaixo testados no CI e um kernel **6.1 ou posterior**. O setup rejeita kernels mais antigos com um erro claro. A lista coincide com os [Requisitos](/pt/docs/requirements).

## Sistemas operativos suportados

| SO | Versão mínima | Kernel predefinido |
|---|---|---|
| Ubuntu | 24.04 LTS (recomendado) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

O kernel 6.1 traz melhorias de armazenamento que importam para datastores grandes, e é necessário para o isolamento de rede que separa os repositórios. O Rocky Linux 10 e o RHEL 10 não são suportados, porque o seu kernel de origem é distribuído sem um módulo de armazenamento de que o Rediacc precisa. O Oracle Linux 10 funciona porque o seu Unbreakable Enterprise Kernel o inclui.

Os cinco sistemas oferecem as funcionalidades do kernel de que o Rediacc precisa, incluindo cgroups v2. O Landlock é obrigatório: o Rediacc recusa shells e transferências com chave de repositório quando a verificação da sandbox não o indica como disponível. Quatro sistemas ativam o Landlock por omissão. O Oracle Linux 10 precisa que seja acrescentado à lista `lsm=` do arranque. Consulte [Requisitos](/pt/docs/requirements).

## Limites do checkpoint e do restauro

`--checkpoint` não é aceite nesta versão. A aplicação arranca a partir do seu disco. O que a opção exigia até agora está descrito em [Regras de Migração em Direto](/pt/docs/rules-of-rediacc-criu).

## Relacionado

- [Requisitos](/pt/docs/requirements)
- [Limites e Quotas](/pt/docs/limits)
