---
title: "Instalação"
description: "Instale, atualize e reverta a CLI rdc em Linux, macOS e Windows."
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: pt
sourceHash: "0ec3bc74ac89589d"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Instalação

O `rdc` é a única ferramenta instalada manualmente e corre na estação de trabalho. O agente Rediacc no servidor é instalado pelo `rdc machine setup`. Escolha um dos métodos de instalação abaixo e verifique-o depois com `rdc --version`.

## Script de instalação

Linux e macOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

O binário fica em `$HOME/.local/bin`. Adicione esse diretório ao `PATH` no perfil da shell, se estiver em falta.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

O binário fica em `%LOCALAPPDATA%\rediacc\bin`, e o instalador oferece-se para o adicionar ao `PATH`.

## Gestores de pacotes

Todos os repositórios estão em `releases.rediacc.com/<format>/<channel>/`. Substitua `stable` por `edge` para o canal edge.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora, compatíveis com RHEL)**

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

O **npm** exige Node.js 24.15 ou posterior:

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

Estes gestores de pacotes instalam apenas a CLI. Os sistemas operativos de servidor estão listados em [Requisitos](/pt/docs/requirements); o Rocky e o Alma 10 executam a CLI, mas não como servidores.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

Etiquetas: `:stable` (também `:latest`), `:edge` e `:<version>` para uma fixação imutável.

## Atualizar e reverter

| Tarefa | Comando |
|------|---------|
| Atualizar | `rdc update` |
| Verificar sem instalar | `rdc update --check-only` |
| Mostrar versão, canal e estado | `rdc update --status` |
| Voltar à versão anterior | `rdc update --rollback` |

## Canais de lançamento

O `stable` recebe uma versão depois de sete dias no `edge`; o `edge` recebe cada merge no main. As compilações de pré-visualização usam um canal `pr-N`. O canal aplica-se aos scripts de instalação, aos repositórios de pacotes, às etiquetas Docker e ao `rdc update`. Consulte [Canais de Lançamento](/pt/docs/release-channels) para os compromissos de cada um.

Os scripts de instalação usam `edge` por omissão, ou o canal já guardado numa configuração existente. Escolha outro canal definindo a variável na shell que executa o script:

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

Uma CLI instalada a partir de um site de pré-visualização de pull request fica configurada para essa pré-visualização automaticamente: as atualizações e os comandos de conta seguem o canal e o servidor `pr-N`.

## Atualizações do binário remoto

Os comandos que alteram uma máquina, como as implementações, os backups e o `rdc machine setup`, instalam primeiro nela o agente Rediacc correspondente. A atualização não interrompe o tráfego: as rotas continuam a servir a partir da última configuração, as ligações existentes não são afetadas e os contentores das aplicações não são tocados. Os comandos só de leitura nunca substituem o agente e imprimem um aviso quando as versões diferem.

Dispense a atualização das rotas do proxy após uma atualização com `--skip-router-restart` ou `REDIACC_SKIP_ROUTER_RESTART=1`.

## Relacionado

- [Requisitos](/pt/docs/requirements)
- [Início Rápido](/pt/docs/quick-start)
- [Canais de Lançamento](/pt/docs/release-channels)
- [Ferramentas](/pt/docs/tools)
