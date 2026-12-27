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
sourceHash: "c83e1490d45712ec"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Migrar Ficheiros Compose

Cada repositório executa o seu próprio daemon Docker, e cada um dos seus serviços recebe o seu próprio endereço. Um ficheiro compose escrito para o Docker normal precisa de algumas remoções antes de correr com o `renet compose`, o comando do agente Rediacc que inicia os serviços. Não é preciso acrescentar nada.

`rdc repo import-check` lista as alterações de que um ficheiro compose precisa, verificadas face às regras que um repositório aplica. Consulte [Verifique primeiro a aplicação](/pt/docs/migration#check-the-app-first).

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
5. **Deixe a ligação em paz.** Um serviço pode escutar em `0.0.0.0` ou `localhost` e acaba mesmo assim no seu próprio endereço. Os conflitos de portas entre repositórios não podem ocorrer.

O endereço de um serviço está também disponível como `{SERVICE}_IP`: o nome do serviço em maiúsculas, com os hífenes substituídos por sublinhados. O serviço `listmonk-app` passa a `LISTMONK_APP_IP`. A ligação explícita a ele é opcional.

## Definições bloqueadas

`privileged: true`, `pid: host`, `ipc: host` e os bind mounts do anfitrião para caminhos do sistema são rejeitados. Não defina as etiquetas que o `renet compose` injeta, como `rediacc.service_ip`. As etiquetas a definir à mão estão listadas em [Etiquetas de Encaminhamento](/pt/docs/networking-labels).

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
