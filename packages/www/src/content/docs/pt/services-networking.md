---
title: "Rede dos serviços"
description: "Como os serviços obtêm IPs de loopback, como os contentores se alcançam pelo nome e como se comportam as políticas de reinício."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: pt
sourceHash: "3e717c7f0501abc7"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Rede dos serviços

Cada repositório recebe a sua própria sub-rede de 64 endereços de loopback no intervalo `127.x.x.x`, e cada serviço liga-se a um endereço único nela. Os serviços de repositórios diferentes podem usar as mesmas portas sem conflitos. Para saber como os serviços são expostos através do proxy inverso, consulte [Rede](/pt/docs/networking).

## O mapa de serviços

O `.rediacc.json` na raiz do repositório associa cada nome de serviço a um **slot**, e cada slot é um endereço da sub-rede:

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

O ficheiro não precisa de ser escrito à mão. O `rdc repo up` analisa todos os diretórios que têm um Rediaccfile à procura de um ficheiro compose (`docker-compose.yml`, `docker-compose.yaml`, `compose.yml` ou `compose.yaml`), acrescenta os serviços novos ao slot livre seguinte e guarda o resultado.

O endereço de um serviço é `slot + 2` dentro da sub-rede do repositório. Os dois primeiros endereços e o último são reservados, pelo que um repositório contém até 61 serviços (slots 0 a 60). Para o ID de rede `2816`, a base é `127.0.11.0`:

| Serviço | Slot | Endereço |
|---|---|---|
| api | 0 | `127.0.11.2` |
| postgres | 1 | `127.0.11.3` |
| redis | 2 | `127.0.11.4` |

Cada endereço é exportado para o Rediaccfile como `{SERVICE}_IP`, com o nome em maiúsculas e os hífenes convertidos em sublinhados: o `listmonk-app` torna-se `LISTMONK_APP_IP`.

## Usar os serviços no compose

O `renet compose` define a rede do anfitrião em todos os serviços. Não acrescente `network_mode: host` à mão. Um serviço pode ligar-se a `0.0.0.0` ou `localhost` e acaba mesmo assim no seu próprio endereço. Para se ligar a outro serviço, use o seu **nome de serviço**, que se resolve para o endereço certo, forks incluídos.

```yaml
services:
  postgres:
    image: postgres:16
  api:
    image: my-api:latest
    environment:
      DATABASE_URL: postgresql://app:secret@postgres:5432/mydb
      LISTEN_ADDR: 0.0.0.0:8080
```

Não ponha `${POSTGRES_IP}` em cadeias de ligação guardadas em bases de dados ou ficheiros de configuração. Isso fixa um IP em bruto, quebra o isolamento dos forks e falha a validação.

Os forks recebem rotas sob o subdomínio do original, `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Os domínios personalizados são ignorados nos forks.

## Políticas de reinício

`restart: always`, `unless-stopped` e `on-failure` podem ser mantidos no compose com segurança. O Rediacc substitui-os por `restart: no` nos contentores em execução, para que o reinício do próprio Docker não possa retomar um contentor a partir de um estado obsoleto durante o checkpoint e o restauro. O valor original fica guardado no `.rediacc.json` em `services.<name>.restart_policy`, e um watchdog ao nível da máquina reinicia os contentores parados de acordo com ele.

- O watchdog espera 30 segundos depois de uma paragem para não lutar com um operador que acabou de executar `docker stop`.
- O `on-failure` só reinicia depois de uma saída diferente de zero. Uma paragem limpa (saída 0) não é uma falha e fica parada.
- Os contentores parados de propósito para um backup a frio são reiniciados depois, seja qual for a sua política.
- O `docker inspect` mostra sempre `no`. A política guardada no `.rediacc.json` é a verdadeira intenção.
- Uma política guardada desatualizada é corrigida executando de novo o `rdc repo up`, que recria o contentor.

## A rede em ponte está desativada

O daemon Docker de um repositório não tem rede em ponte. Um `docker run <image>` simples numa shell do repositório arranca, mas o contentor só tem uma interface de loopback, sem DNS nem acesso de saída, porque o isolamento de loopback entre repositórios seria contornado. Use o `renet compose` para os serviços. Para depuração pontual, passe `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

## Relacionado

- [Serviços](/pt/docs/services)
- [Rede](/pt/docs/networking)
- [Cópia de segurança e restauro](/pt/docs/backup-restore)
