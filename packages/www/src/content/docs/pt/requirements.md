---
title: Requisitos
description: Plataformas de estação de trabalho e de servidor suportadas para executar o Rediacc.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: pt
sourceHash: "18420e7e33cfeb06"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# Requisitos

Estão envolvidas duas máquinas: uma estação de trabalho que executa a CLI `rdc` e um ou mais servidores que alojam repositórios. A estação de trabalho controla os servidores por SSH, pelo que os requisitos de cada lado são diferentes.

## Estação de trabalho

| Plataforma | Mínimo |
|----------|---------|
| macOS | 12 (Monterey), Intel ou Apple Silicon |
| Linux x86_64 | glibc 2.31 ou posterior (Ubuntu 20.04, Debian 11, Fedora 34 ou mais recentes) |
| Windows | 10, através do instalador PowerShell |

A estação de trabalho precisa também de um par de chaves SSH e de acesso de rede à porta SSH de cada servidor (22 por omissão). O Alpine 3.19+ e o Arch Linux também podem instalar a CLI, mas não como servidores. Consulte [Instalação](/pt/docs/installation).

## Servidor

O servidor executa o `renet` como root. Gere as imagens de disco encriptadas e um daemon Docker isolado por repositório. Para a escolha entre os dois binários, consulte [rdc vs renet](/pt/docs/rdc-vs-renet).

### Sistemas operativos suportados

Cinco distribuições são testadas em cada pull request e são as únicas suportadas. Todas correm em `x86_64`.

| SO | Versão | Kernel | Controlo de acesso obrigatório |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (recomendado) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor disponível |
| Fedora | 43 | 6.12 | SELinux enforcing |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, com UEK | UEK | SELinux enforcing |

Outras distribuições com systemd, Docker e cryptsetup podem funcionar, mas podem falhar numa atualização sem aviso.

O armazenamento encriptado do Rediacc precisa do módulo de kernel `btrfs`. O kernel de origem do RHEL 10 é distribuído sem ele, pelo que o Rocky Linux 10, o AlmaLinux 10 e o RHEL 10 não podem ser servidores. O Oracle Linux 10 pode, porque o seu Unbreakable Enterprise Kernel (UEK) inclui o btrfs.

### Oracle Linux 10: ativar o Landlock

O Landlock está incorporado no UEK mas falta na lista de arranque predefinida, e as shells e transferências dos repositórios precisam dele. Acrescente-o e reinicie:

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### Políticas de segurança

O setup não instala nenhuma política SELinux nem perfil AppArmor personalizados. Os contentores dos repositórios correm sob a política de contentores predefinida do anfitrião em todos os sistemas operativos suportados. A única exceção é um contentor com etiqueta para checkpoint e restauro, que corre sem confinamento AppArmor. Os anfitriões que precisem de um confinamento de contentores mais estrito têm de o configurar antes de implementar. Consulte [Regras do Rediacc](/pt/docs/rules-of-rediacc) e [Resolução de Problemas](/pt/docs/troubleshooting) para as recusas durante o setup.

### Conta e recursos

- Um utilizador com direitos de `sudo`, de preferência sem palavra-passe
- A chave pública da estação de trabalho em `~/.ssh/authorized_keys`
- Pelo menos 20 GB de disco livre, mais para cargas de trabalho maiores
- Acesso à internet para obter imagens Docker, ou um registo privado

### Instalado pelo setup

O `rdc machine setup` instala o Docker, o containerd, o cryptsetup e o binário `renet`. Nenhum deles precisa de instalação manual. Com `--offline`, o Docker e as suas ferramentas já têm de estar presentes.

## Máquinas virtuais locais

Testar implementações localmente com `rdc ops` precisa de KVM em Linux ou QEMU em macOS. Consulte [VMs Experimentais](/pt/docs/experimental-vms).

## Relacionado

- [Instalação](/pt/docs/installation)
- [Configuração da Máquina](/pt/docs/setup)
- [Início Rápido](/pt/docs/quick-start)
- [Limites e Quotas](/pt/docs/limits) e [Subscrição e Licenciamento](/pt/docs/subscription-licensing) para os limites de máquinas do plano
