---
title: Sistemas Suportados e Limites de Checkpoint
description: Sistemas operativos suportados, requisitos de kernel e as restrições do checkpoint e do restauro.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: pt
sourceHash: "1124f8ffe8c1acd4"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Sistemas Suportados e Limites de Checkpoint

As máquinas remotas têm de correr um dos sistemas abaixo testados no CI e um kernel **6.1 ou posterior**. O setup rejeita kernels mais antigos com um erro claro. A lista coincide com os [Requisitos](/pt/docs/requirements).

## Sistemas operativos suportados

| SO | Versão mínima | Kernel predefinido |
|---|---|---|
| Ubuntu | 24.04 LTS (recomendado) | 6.8 |
| Debian | 13 (Trixie); o 12 também funciona | 6.12 (6.1 no Debian 12) |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

O kernel 6.1 traz melhorias de armazenamento que importam para datastores grandes, e é necessário para o isolamento de rede que separa os repositórios. O Rocky Linux 10 e o RHEL 10 não são suportados, porque o seu kernel de origem é distribuído sem um módulo de armazenamento de que o Rediacc precisa. O Oracle Linux 10 funciona porque o seu Unbreakable Enterprise Kernel o inclui.

Os cinco sistemas oferecem as funcionalidades do kernel de que o Rediacc precisa, incluindo cgroups v2. O Landlock é obrigatório: o Rediacc recusa shells e transferências com chave de repositório quando a verificação da sandbox não o indica como disponível. Quatro sistemas ativam o Landlock por omissão. O Oracle Linux 10 precisa que seja acrescentado à lista `lsm=` do arranque. Consulte [Requisitos](/pt/docs/requirements).

## Limites do checkpoint e do restauro

A migração em direto com CRIU tem estas restrições:

- **Por adesão.** Só os contentores com a etiqueta `rediacc.checkpoint=true` têm checkpoint. As bases de dados e os serviços sem estado arrancam de novo no restauro.
- **Kernel.** Linux 6.1 ou posterior nas duas máquinas.
- **Rede do anfitrião.** Os contentores com configurações de rede personalizadas não podem ter checkpoint.
- **Memória.** O checkpoint é tão grande como a memória residente do processo. Um processo que mantenha 4 GB em cache produz um checkpoint de 4 GB.
- **Ligações TCP.** As ligações ativas não são preservadas. O processo restaurado vê sockets fechados e tem de voltar a ligar-se.
- **Fork em direto na mesma máquina.** O `rdc repo fork <name> --tag <tag> --checkpoint` seguido de `rdc repo up` funciona enquanto o original corre. Os processos restaurados são redirecionados dos endereços do original para os do próprio fork, e a primeira reutilização de uma ligação TCP restaurada continua a falhar.

## Relacionado

- [Requisitos](/pt/docs/requirements)
- [Limites e Quotas](/pt/docs/limits)
