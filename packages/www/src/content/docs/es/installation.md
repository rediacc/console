---
title: Instalación
description: "Instala, actualiza y revierte la CLI rdc en Linux, macOS y Windows."
category: Guides
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: es
sourceHash: "9f70969f6bd1600f"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Instalación

`rdc` es la única herramienta que se instala a mano, y se ejecuta en la estación de trabajo. El agente de Rediacc del servidor lo instala `rdc machine setup`. Elige uno de los métodos de instalación siguientes y verifícalo con `rdc --version`.

## Script de instalación

Linux y macOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

El binario se instala en `$HOME/.local/bin`. Añade ese directorio al `PATH` en el perfil del shell si falta.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

El binario se instala en `%LOCALAPPDATA%\rediacc\bin`, y el instalador ofrece añadirlo al `PATH`.

## Gestores de paquetes

Todos los repositorios están en `releases.rediacc.com/<format>/<channel>/`. Sustituye `stable` por `edge` para el canal edge.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora, compatibles con RHEL)**

```bash
sudo curl -fsSL https://releases.rediacc.com/rpm/stable/rediacc.repo -o /etc/yum.repos.d/rediacc.repo
sudo dnf install rediacc-cli
```

**Zypper (openSUSE Leap 16.0+)**

```bash
sudo zypper addrepo https://releases.rediacc.com/rpm/stable/rediacc.repo
sudo zypper --gpg-auto-import-keys refresh
sudo zypper install rediacc-cli
```

**APK (Alpine)**

```bash
echo "https://releases.rediacc.com/apk/stable" | sudo tee -a /etc/apk/repositories
sudo apk update && sudo apk add --allow-untrusted rediacc-cli
```

**Pacman (Arch)**

```bash
echo "[rediacc]
SigLevel = Optional TrustAll
Server = https://releases.rediacc.com/archlinux/stable/\$arch" | sudo tee -a /etc/pacman.conf
sudo pacman -Sy rediacc-cli
```

**npm** necesita Node.js 24.15 o posterior:

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

Estos gestores de paquetes instalan solo la CLI. Los sistemas operativos de servidor se listan en [Requisitos](/es/docs/requirements); Rocky y Alma 10 ejecutan la CLI pero no como servidores.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

Etiquetas: `:stable` (también `:latest`), `:edge` y `:<version>` para una versión fija inmutable.

## Actualizar y revertir

| Tarea | Comando |
|------|---------|
| Actualizar | `rdc update` |
| Comprobar sin instalar | `rdc update --check-only` |
| Mostrar versión, canal y estado | `rdc update --status` |
| Volver a la versión anterior | `rdc update --rollback` |

## Canales de versiones

`stable` recibe una versión tras siete días en `edge`; `edge` recibe cada fusión en main. Las compilaciones de vista previa usan un canal `pr-N`. El canal se aplica por igual a los scripts de instalación, los repositorios de paquetes, las etiquetas de Docker y `rdc update`. Consulta [Canales de versiones](/es/docs/release-channels) para ver las ventajas e inconvenientes.

Los scripts de instalación usan `edge` por defecto, o el canal ya guardado en una configuración existente. Selecciona otro canal definiendo la variable en el shell que ejecuta el script:

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

Una CLI instalada desde un sitio de vista previa de un pull request se configura automáticamente para esa vista previa: las actualizaciones y los comandos de cuenta siguen el canal y el servidor `pr-N`.

## Actualizaciones del binario remoto

Los comandos que modifican una máquina, como los despliegues, las copias de seguridad y `rdc machine setup`, instalan antes en ella el agente de Rediacc correspondiente. La actualización no interrumpe el tráfico: las rutas siguen sirviendo con su última configuración, las conexiones existentes no se ven afectadas y los contenedores de las aplicaciones no se tocan. Los comandos de solo lectura nunca sustituyen el binario y muestran una advertencia cuando las versiones difieren.

Omite la actualización de las rutas del proxy tras una actualización con `--skip-router-restart` o `REDIACC_SKIP_ROUTER_RESTART=1`.

## Datos de uso

`rdc` envía datos de uso, por ejemplo qué comando se ejecutó, cuánto tardó y si falló, solo después de que una persona haya dicho que sí. Lo pregunta una vez en un terminal, durante `rdc auth login` o `rdc config init`. La [Política de telemetría](/es/telemetry-policy) lo enumera todo. La respuesta se puede cambiar en cualquier momento:

| Tarea | Comando |
|------|---------|
| Decir que no | `rdc telemetry off` |
| Ver de nuevo la pregunta y responderla | `rdc telemetry on` |
| Mostrar si están activados y por qué | `rdc telemetry status` |

La respuesta vale para cada configuración y cada comando `rdc` de la misma cuenta de usuario. Se guarda solo en el dispositivo y nunca se sincroniza. Si no hay respuesta, o no se puede leer, cuenta como un no: `rdc` no abre entonces ninguna conexión para datos de uso. A un script, un trabajo de CI o un agente de IA nunca se le pregunta, y `rdc telemetry on` los rechaza. Las variables de entorno `REDIACC_TELEMETRY_DISABLED=1` y `CI` mantienen los datos de uso desactivados incluso después de un sí.

El agente de Rediacc de un servidor envía datos de uso solo cuando el propietario de la organización lo ha permitido en la configuración de la organización del portal. Cuando `rdc` inicia el agente, la respuesta del dispositivo también debe ser sí. La misma página desactiva los datos de uso de todos los ordenadores de la organización y las estadísticas de la consola alojada.

El interruptor de un dispositivo no llega a:

- Otras personas, otras cuentas de usuario y otros dispositivos. Cada uno tiene su propia respuesta.
- Los comandos que se ejecutan en la consola alojada o a través de un proxy. La Política de telemetría dice qué se registra allí.
- El trabajo que ya está en marcha. Un trabajo en una máquina conserva el ajuste con el que empezó, y un comando en ejecución aún puede enviar su último perfil de rendimiento.

Las copias de seguridad programadas y los demás temporizadores de una máquina funcionan sin `rdc` y no envían datos de uso.

## Países cerrados

El Derecho de la Unión Europea cierra Rusia, Bielorrusia y Corea del Norte a este software. Se comprueba el país de la dirección de red en ese momento. A nadie se le pregunta la nacionalidad y no se buscan VPN ni Tor.

| Lugar | Descarga y actualizaciones | Cuenta nueva | Licencia gratuita | Pedido de pago |
|------|------|------|------|------|
| Rusia, Bielorrusia, Corea del Norte | No | No | No | No |
| Irán, Siria, Cuba, las partes ocupadas de Ucrania | Sí | Sí | Sí | No |

Una puerta cerrada responde con el estado HTTP 451 y un texto breve. La documentación y el código fuente público siguen abiertos en todas partes.

Para un cliente que viaja a Rusia, Bielorrusia o Corea del Norte:

- Las aplicaciones en marcha siguen funcionando. Las licencias instaladas siguen siendo válidas hasta su propia fecha de fin, y los servidores de otros países renuevan las suyas como siempre.
- Iniciar sesión en una cuenta existente funciona.
- `rdc update` y una licencia nueva o renovada se rechazan con un mensaje que indica el motivo.

Tras un rechazo por error, por ejemplo por una dirección de red equivocada, escribe a contact@rediacc.com.

## Relacionado

- [Requisitos](/es/docs/requirements)
- [Inicio rápido](/es/docs/quick-start)
- [Canales de versiones](/es/docs/release-channels)
- [Herramientas](/es/docs/tools)
