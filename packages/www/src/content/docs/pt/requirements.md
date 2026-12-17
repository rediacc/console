---
title: Requisitos
description: Plataformas de estação de trabalho e de servidor suportadas para executar o Rediacc.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: pt
sourceHash: "73c335819c2ec181"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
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

O servidor executa o agente Rediacc como root. Mantém cada repositório encriptado e dá a cada um o seu próprio daemon Docker isolado. Para saber que ferramenta corre onde, consulte [A CLI e o agente do servidor](/pt/docs/rdc-vs-renet).

### Sistemas operativos suportados

Cinco distribuições são testadas em cada pull request e são as únicas suportadas. Todas correm em `x86_64`.

| SO | Versão | Kernel | Controlo de acesso obrigatório |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (recomendado) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor disponível |
| Fedora | 43 | 6.12 | SELinux enforcing |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, com UEK | UEK | SELinux enforcing |

Outras distribuições com systemd e Docker podem funcionar, mas podem falhar numa atualização sem aviso.

O armazenamento encriptado do Rediacc precisa de um módulo de armazenamento do kernel que o kernel de origem do RHEL 10 não inclui, pelo que o Rocky Linux 10, o AlmaLinux 10 e o RHEL 10 não podem ser servidores. O Oracle Linux 10 pode, porque o seu Unbreakable Enterprise Kernel (UEK) o inclui.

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

O `rdc machine setup` instala o Docker, o containerd, as ferramentas de encriptação de disco e o agente Rediacc. Nenhum deles precisa de instalação manual. Com `--offline`, o Docker e as suas ferramentas já têm de estar presentes.

**Mais do que uma máquina.** Um servidor basta para começar. Crescer para além dele dá até quatro passos, todos opcionais:

1. **Um servidor.** O `rdc machine setup` cria um datastore local no disco do próprio servidor. Consulte [Datastores](/pt/docs/setup-datastore).
2. **Vários servidores.** O `rdc repo push <repo> --to <machine>` copia um repositório para outro servidor, e o `rdc repo migrate <repo> --to <machine>` move-o para lá enquanto continua a funcionar. Consulte [Cópias de Máquina para Máquina](/pt/docs/backup-restore-machine-copy) e [Migrar um repositório](/pt/docs/repositories-migrate).
3. **Armazenamento partilhado.** Um datastore num cluster Ceph externo distribui os seus dados por muitos discos e máquinas. Uma máquina de cada vez detém-no, e o `rdc datastore attach <datastore> --to <machine>` passa-o para outra, de modo que o armazenamento de uma máquina avariada possa ser assumido (o `--force` isola um detentor que não o largou de forma limpa). Consulte [Usar o Ceph para armazenamento partilhado](/pt/docs/setup-datastore#usar-o-ceph-para-armazenamento-partilhado).
4. **Clusters.** O `rdc cluster create` constrói um cluster Kubernetes (k3s). Com os volumes no Ceph, o `rdc cluster fork` e o `rdc cluster migrate` copiam ou movem um cluster inteiro em execução para outras máquinas no mesmo armazenamento Ceph. Consulte [Kubernetes](/pt/docs/kubernetes) e [Clusters Kubernetes](/pt/docs/kubernetes-clusters).

Cada máquina de um cluster usa uma licença flutuante. Consulte [Slots de Máquina e Clusters](/pt/docs/subscription-licensing-slots#clusters).

## Máquinas virtuais locais

Testar implementações localmente com `rdc ops` precisa de KVM em Linux ou QEMU em macOS. Consulte [VMs Experimentais](/pt/docs/experimental-vms).

## Relacionado

- [Instalação](/pt/docs/installation)
- [Configuração da Máquina](/pt/docs/setup)
- [Início Rápido](/pt/docs/quick-start)
- [Limites e Quotas](/pt/docs/limits) e [Subscrição e Licenciamento](/pt/docs/subscription-licensing) para os limites de máquinas do plano
