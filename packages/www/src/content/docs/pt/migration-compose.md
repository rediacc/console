---
title: "Migrar Ficheiros Compose"
description: "Adapte um docker-compose.yml a um repositório do Rediacc: rede do anfitrião, nomes de serviços e ligação automática."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: pt
sourceHash: "fe55625706381a04"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

# Migrar Ficheiros Compose

Cada repositório executa o seu próprio daemon Docker, e os seus serviços partilham o espaço de nomes de rede do anfitrião, cada um com um endereço de loopback único. Um ficheiro compose escrito para o Docker normal precisa de algumas remoções antes de correr com o `renet compose`. Não é preciso acrescentar nada.

## Antes e depois

Ficheiro tradicional:

```yaml
services:
  postgres:
    image: postgres:16
    ports:
      - "5432:5432"
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    ports:
      - "8080:8080"
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

Ficheiro do repositório:

```yaml
services:
  postgres:
    image: postgres:16
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

## O que muda

1. **Remova os mapeamentos `ports:`.** A rede do anfitrião ignora-os. Para expor um serviço por HTTP, acrescente a etiqueta `rediacc.service_port`. O encaminhamento TCP e UDP usa `rediacc.tcp_ports` e `rediacc.udp_ports`.
2. **Remova o `network_mode`.** O `renet compose` define a rede do anfitrião em todos os serviços.
3. **Mantenha as políticas de reinício.** São tratadas automaticamente, e os contentores parados são recuperados por um watchdog.
4. **Ligue-se pelo nome do serviço.** Cada nome de serviço resolve-se para o endereço certo dentro do repositório, por exemplo `postgres` ou `redis`. Os IPs em bruto nas cadeias de ligação, sobretudo os guardados em bases de dados ou ficheiros de configuração, quebram o isolamento dos forks. Os nomes resolvem-se corretamente em todos os forks.
5. **Deixe a ligação em paz.** Um serviço pode escutar em `0.0.0.0` ou `localhost`; o kernel redireciona a ligação para o endereço de loopback do próprio serviço. Os conflitos de portas entre repositórios não podem ocorrer.

O endereço de um serviço está também disponível como `{SERVICE}_IP`: o nome do serviço em maiúsculas, com os hífenes substituídos por sublinhados. O serviço `listmonk-app` passa a `LISTMONK_APP_IP`. A ligação explícita a ele é opcional.

## Definições bloqueadas

`privileged: true`, `pid: host`, `ipc: host` e os bind mounts do anfitrião para caminhos do sistema são rejeitados. Não defina etiquetas `rediacc.*` além das etiquetas de porta acima, já que as restantes são injetadas automaticamente.

## Verificar o resultado

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Se um serviço se portar mal, confirme que arrancou através do `renet compose` e não do `docker compose`.

## Relacionado

- [Guia de Migração](/pt/docs/migration)
- [Serviços](/pt/docs/services-networking) para a atribuição de endereços
- [Rede](/pt/docs/networking) para rotas e domínios
- [Regras do Rediacc](/pt/docs/rules-of-rediacc)
