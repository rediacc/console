---
title: "GPUs"
description: "Dê a um repositório acesso a uma GPU através de uma concessão de dispositivo CDI: liste as GPUs da máquina, conceda e revogue dispositivos, reserve uma placa em exclusivo e execute no WSL."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: pt
sourceHash: "caa11265c095095e"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# GPUs

Um repositório só chega a uma GPU através de uma **concessão de dispositivo**. A máquina publica as suas GPUs como dispositivos com nome, e um operador concede a um repositório os nomes que ele pode usar. Um repositório sem concessão não tem GPU, e um [fork](/pt/docs/repositories) começa sem concessão mesmo que o original tenha uma.

Os nomes de dispositivos seguem a Container Device Interface (CDI) usada pelo Docker 25 e posteriores, na forma `<vendor>/<class>=<device>`, por exemplo `nvidia.com/gpu=all`.

## Como funciona uma concessão

Cada repositório corre o seu próprio daemon Docker, que recusa todas as formas de ligar hardware a um contentor, pelo que as opções do `docker run` não chegam a uma GPU. Uma concessão é a única porta.

- Uma concessão nomeia exatamente um dispositivo: `nvidia.com/gpu=all` admite esse nome e não `nvidia.com/gpu=0`.
- Produz efeito no pedido Docker seguinte, sem reiniciar o daemon.
- Um nome mal escrito é recusado quando a concessão é escrita.
- Os forks e as cópias precisam da sua própria concessão.

## Configurar a máquina

O `rdc machine setup <machine>` deteta as GPUs da máquina. Quando existe uma GPU NVIDIA, o setup instala também o NVIDIA Container Toolkit e publica os seus dispositivos, e atualiza-os em cada setup para acompanharem as alterações de driver.

Nomes de dispositivos:

- NVIDIA: `nvidia.com/gpu=all` e um nome por placa.
- Qualquer render node, sem software de fabricante no anfitrião: `rediacc.io/dri=renderD128`.
- AMD: `rediacc.io/amd=gpu0` por placa, ou `all`. A computação AMD precisa das bibliotecas ROCm dentro da imagem do contentor.

## Listar, conceder e revogar

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

O `gpu list` mostra cada GPU com o seu nome, versão do driver, memória e plataforma (nativa ou WSL), todos os nomes de dispositivo que podem ser concedidos e os repositórios que detêm cada um. Acrescente `-o json` para o inventário completo. Tanto o `grant` como o `revoke` podem ser repetidos com valores `--device` diferentes.

Depois de uma concessão, o `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L` funciona nesse repositório. Sem a concessão é recusado e a mensagem indica a concessão em falta. Um dispositivo revogado continua com os contentores que já o detêm até estes reiniciarem.

## Concessões exclusivas

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

Uma concessão exclusiva reserva um dispositivo para um repositório: é recusada quando outro repositório detém o nome, e as concessões posteriores desse nome são recusadas enquanto ela existir. É uma reserva, não um escalonador, pelo que os contentores dentro do repositório com a concessão continuam a partilhar a placa.

## Ferramentas do anfitrião num Rediaccfile

Uma ferramenta do anfitrião como o `nvidia-smi`, chamada a partir de `up()` ou `down()`, usa a mesma concessão. Sem ela, a ferramenta falha com o dispositivo em falta e o journal indica o comando de concessão. Uma ferramenta que precise de mais do que o dispositivo precisa de uma concessão de caminho, consulte [Privilégios](/pt/docs/services-privileges).

## Formas que continuam recusadas

`docker run --gpus all`, `runtime: nvidia`, `gpus: all`, `deploy.resources.reservations.devices`, dispositivos `/dev/dri` ou `/dev/kfd` em bruto, binds sob `/dev` e regras de cgroup de dispositivos são todos recusados, com ou sem concessão. Use antes o nome CDI (`--device nvidia.com/gpu=all`, ou `devices:` no compose, ou `rediacc.io/dri=renderD128`). O `group_add` com `video` ou `render` é aceite mas não concede nada.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

No WSL2, o driver do Windows fornece a GPU. A máquina comunica a sua plataforma como `wsl`, e o setup publica os dispositivos NVIDIA na forma WSL. Uma atualização do driver no Windows é aplicada na próxima execução do `rdc machine setup`. Conceder, listar e revogar funcionam como numa máquina nativa.

## Relacionado

- [Privilégios e capacidades](/pt/docs/services-privileges)
- [Serviços](/pt/docs/services)
- [Repositórios](/pt/docs/repositories)
