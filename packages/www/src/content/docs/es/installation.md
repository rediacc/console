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
sourceHash: "0ec3bc74ac89589d"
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

## Relacionado

- [Requisitos](/es/docs/requirements)
- [Inicio rápido](/es/docs/quick-start)
- [Canales de versiones](/es/docs/release-channels)
- [Herramientas](/es/docs/tools)
