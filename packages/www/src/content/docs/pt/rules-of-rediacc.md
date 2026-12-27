---
title: "Regras do Rediacc"
description: "As convenções que uma aplicação tem de seguir para correr num repositório do Rediacc: Rediaccfile, compose, implementação e erros comuns."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: pt
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Regras do Rediacc

Cada repositório corre num ambiente isolado com o seu próprio daemon Docker, um volume encriptado e um intervalo de endereços dedicado. Uma aplicação que siga as regras desta página funciona lá sem alterações. A rede, o armazenamento, a migração em direto e a segurança têm as suas próprias páginas.

## Rediaccfile

- Cada repositório precisa de um `Rediaccfile`, um script bash com funções de ciclo de vida.
- O `up()` inicia os serviços e o `down()` pára-os. O `info()` é opcional e reporta o estado.
- O ficheiro é carregado com source, pelo que pode usar variáveis de shell além de variáveis de ambiente.

| Variável | Descrição |
|----------|-------------|
| `REDIACC_WORKING_DIR` | Raiz do repositório montado |
| `REDIACC_NETWORK_ID` | Identificador do ambiente isolado do repositório |
| `REDIACC_REPOSITORY` | GUID do repositório |
| `{SVCNAME}_IP` | Endereço de um serviço, com o nome do serviço em maiúsculas |

Exemplo mínimo:

```bash
#!/bin/bash

up() {
  renet compose -- up -d
}

down() {
  renet compose -- down
}
```

## Compose

- **Use `renet compose`, nunca `docker compose`.** É o comando do agente Rediacc na máquina e aplica o isolamento de rede, a rede do anfitrião, os endereços por serviço e as etiquetas de serviço.
- **Não defina `network_mode`.** A rede do anfitrião é imposta em todos os serviços.
- **Não defina as etiquetas que o `renet compose` injeta**, como `rediacc.service_ip`. As etiquetas a definir à mão estão listadas em [Etiquetas de Encaminhamento](/pt/docs/networking-labels).
- **Os mapeamentos `ports:` são ignorados.** Acrescente `rediacc.service_port` para uma rota HTTP (um serviço sem ela não recebe nenhuma) e `rediacc.tcp_ports` ou `rediacc.udp_ports` para reencaminhar outras portas.
- **Não inicie serviços com um `docker run` simples.** Um contentor assim é removido quando a máquina reinicia ou o repositório é parado, com tudo o que escreveu fora de um volume. Os serviços Compose que o `up()` inicia são criados novamente no arranque seguinte.
- **As políticas de reinício são seguras.** São geridas automaticamente, e os contentores parados são recuperados.
- **As definições perigosas são rejeitadas.** `privileged: true`, `pid: host`, `ipc: host` e bind mounts do anfitrião para caminhos do sistema falham, no compose e na API do Docker.

Dentro de cada contentor, o `SERVICE_IP` contém o seu próprio endereço e o `REDIACC_NETWORK_ID` o identificador do ambiente do repositório.

## Implementação

| Comando | Efeito |
|---------|--------|
| `rdc repo up` | Monta o volume quando necessário e executa depois o `up()` |
| `rdc repo down` | Executa o `down()`; `--unmount` pára também o Docker da aplicação e bloqueia o volume |
| `rdc repo fork` | Cria uma cópia isolada com o seu próprio GUID e ambiente, pronta em segundos para qualquer tamanho porque partilha com o original os dados não alterados |
| `rdc repo promote <fork>` | Substitui os dados do original pelos do fork, mantendo a sua identidade; os dados antigos ficam como um fork de backup, e o `promote` nele reverte |

Depois de uma implementação, o `repo up` e o `repo fork --up` imprimem o padrão de URL de todos os serviços com a etiqueta `rediacc.service_port`. As rotas ficam ativas alguns segundos depois. Um aviso "Proxy is not running" em ambientes de desenvolvimento é meramente informativo.

Promover um fork testado é o caminho seguro de atualização: fork, atualizar o fork, verificar e depois promover.

## Erros comuns

| Erro | Em vez disso |
|---------|---------|
| `docker compose` no Rediaccfile | `renet compose` |
| `privileged: true` | Não é necessário. Um serviço pede capacidades uma a uma com uma [etiqueta ou `cap_add`](/pt/docs/services-privileges#capability-labels) |
| IPs em bruto na configuração guardada | Nomes de serviços, que se resolvem corretamente em todos os forks |
| `rdc term connect -c` para contornar um comando que falha | Comunique a falha com `rdc feedback report` |
| Restos depois de uma eliminação antiga | `rdc machine prune <machine>` |

## Relacionado

- [Regras de Rede](/pt/docs/rules-of-rediacc-networking) para endereços, rotas e armazenamento
- [Regras de Migração em Direto](/pt/docs/rules-of-rediacc-criu) para checkpoint e restauro
- [Regras de Segurança](/pt/docs/rules-of-rediacc-security) para encriptação, sandbox e políticas do anfitrião
- [Serviços](/pt/docs/services)
- [Guia de Migração](/pt/docs/migration)
