---
title: "Regras de Segurança"
description: "Encriptação, credenciais, sandboxing e políticas de segurança do anfitrião para os repositórios do Rediacc."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: pt
sourceHash: "35d07e89d15e1ca9"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Regras de Segurança

Os repositórios são encriptados em repouso e isolados uns dos outros. Algumas consequências afetam a forma como as aplicações e os operadores trabalham, e estão reunidas aqui.

## Encriptação e credenciais

- **A encriptação é obrigatória** nos repositórios normais, e cada repositório tem a sua própria chave.
- **As credenciais vivem na configuração da CLI**, `~/.config/rediacc/rediacc.json` para a configuração predefinida. Perder a configuração significa perder o acesso aos volumes encriptados, por isso faça backup dela.
- **Nunca faça commit de credenciais.** Use `env_file`, segredos por repositório (consulte [Repositórios](/pt/docs/repositories-secrets)) e segredos gerados no `up()`.
- **Isolamento.** O daemon Docker, a rede e o armazenamento de cada repositório estão separados de todos os outros repositórios da máquina.

## Sandbox

Os agentes de IA trabalham por omissão no modo apenas com forks. Cada repositório tem a sua própria chave SSH, e cada ligação fica em sandbox: os outros repositórios são ilegíveis, as escritas na pasta pessoal são por repositório e o kernel impõe a fronteira.

O `sudo` falha dentro de uma sandbox com `no new privileges flag is set`. É deliberado: a sandbox proíbe a elevação de privilégios, e o proprietário do repositório já tem todas as permissões necessárias dentro dele. Execute o trabalho privilegiado do anfitrião fora da sandbox, ou a partir do `up()` num Rediaccfile implementado através de `rdc repo up`.

## Políticas de segurança do anfitrião

O `rdc machine setup` não instala nenhuma política SELinux nem perfil AppArmor personalizados. Os contentores correm sob a política predefinida do anfitrião em todos os sistemas operativos suportados. Os anfitriões que precisem de um confinamento mais estrito na camada dos contentores têm de o configurar antes de implementar.

| SO | Política predefinida |
|----|----------------|
| Ubuntu 24.04, openSUSE Leap 16.0 | AppArmor com o perfil de contentor Docker padrão |
| Fedora 43, Oracle Linux 10 | SELinux enforcing, contexto de contentor padrão; sem política adicional |
| Debian 13 | AppArmor disponível mas não imposto em todos os domínios; o perfil Docker continua a aplicar-se |

Um serviço só sai do perfil AppArmor quando o seu ficheiro compose indica `security_opt: [apparmor=unconfined]`. Se o setup falhar com recusas do SELinux, consulte [Resolução de Problemas](/pt/docs/troubleshooting).

## Relacionado

- [Regras do Rediacc](/pt/docs/rules-of-rediacc)
- [Requisitos](/pt/docs/requirements)
- [Modelo de Segurança](/pt/docs/security-model)
