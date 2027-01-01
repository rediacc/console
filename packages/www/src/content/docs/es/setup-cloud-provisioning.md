---
title: Aprovisionamiento en la nube
description: "Crea y destruye servidores en un proveedor de nube desde la CLI rdc, con la configuración y la del proxy incluidas."
category: Guides
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: es
sourceHash: "c11ae943b94e8040"
sourceCommit: "8f6b79c367106d4c05b4d70105b14fb132b0e08a"
---

# Aprovisionamiento en la nube

En lugar de crear un servidor a mano, registra un proveedor de nube una sola vez y deja que `rdc machine provision` cree la máquina virtual, la registre y la configure. El aprovisionamiento se hace con [OpenTofu](https://opentofu.org/), que debe estar instalado en la estación de trabajo.

## Preparación

1. Instala OpenTofu desde [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/).
2. Registra una clave SSH en la configuración, para que los servidores nuevos confíen en ella:

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. Exporta el token de API del proveedor en una variable de entorno. El token nunca se pasa en la línea de comandos.

## Añadir un proveedor

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| Opción | Descripción |
|--------|-------------|
| `--provider <source>` | Proveedor conocido, como `linode/linode` o `hetznercloud/hcloud`. Solo unos pocos están probados. Los ajustes para AWS, Azure y Google Cloud aún no están probados |
| `--source <source>` | Origen de OpenTofu de un proveedor personalizado, con `--resource`, `--ipv4-output` y `--ssh-key-attr` para asignarlo |
| `--token-env <var>` | Variable de entorno que contiene el token de API |
| `--region <region>`, `--type <type>`, `--image <image>` | Valores predeterminados para las máquinas nuevas |
| `--ssh-user <user>` | Usuario SSH, `root` por defecto |

Se necesita una de las dos opciones, `--provider` o `--source`. `rdc provider list` muestra los proveedores registrados y `rdc provider remove <name>` elimina uno.

## Aprovisionar una máquina

```bash
rdc machine provision prod-2 --provider my-linode
```

El comando:

1. Crea la máquina virtual.
2. Espera a que haya SSH.
3. Registra la máquina en la configuración.
4. Instala el agente de Rediacc y sus dependencias.
5. Configura el proxy y el DNS, tomando el dominio base de las máquinas hermanas salvo que se indique `--base-domain`.

`--region`, `--type` y `--image` sustituyen los valores predeterminados del proveedor para una máquina. `--no-infra` omite el paso del proxy y el DNS, y `--debug` imprime una salida detallada.

## Desaprovisionar una máquina

```bash
rdc machine deprovision prod-2
```

El comando destruye la máquina virtual y la elimina de la configuración. Pide confirmación salvo que se indique `--force`, y funciona solo con máquinas creadas con `machine provision`. `--archive-repos` archiva las entradas de configuración de los repositorios situados en la máquina, con las credenciales conservadas y restaurables.

El comando lista primero los repositorios de la máquina. Se rechaza, también con `--force`, cuando la configuración actual no nombra alguno de ellos o cuando no se puede leer la lista, porque se perdería el repositorio de otra configuración. Una máquina que ya no existe o que ya no responde se quita de la configuración con `rdc machine remove prod-2`, que no destruye nada. Si el servidor todavía existe, elimínalo después en el proveedor.

## Relacionado

- [Configuración de la máquina](/es/docs/setup) para servidores creados a mano
- [Configuración del tráfico público](/es/docs/setup-infrastructure) para el paso del proxy y el DNS
- [Copia de seguridad y restauración](/es/docs/backup-restore) para proteger los repositorios antes de desaprovisionar
