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
sourceHash: "9f70969f6bd1600f"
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

## Dados de utilização

O `rdc` só envia dados de utilização, por exemplo que comando foi executado, quanto tempo demorou e se falhou, depois de uma pessoa ter dito que sim. Pergunta uma vez num terminal, durante `rdc auth login` ou `rdc config init`. A [Política de Telemetria](/pt/telemetry-policy) enumera tudo. A resposta pode ser alterada a qualquer momento:

| Tarefa | Comando |
|------|---------|
| Dizer que não | `rdc telemetry off` |
| Ver a pergunta de novo e responder | `rdc telemetry on` |
| Mostrar se estão ligados e porquê | `rdc telemetry status` |

A resposta aplica-se a cada configuração e a cada comando `rdc` da mesma conta de utilizador. Fica guardada apenas no dispositivo e nunca é sincronizada. A ausência de resposta, ou uma que não se consegue ler, conta como não: nesse caso, o `rdc` não abre nenhuma ligação para dados de utilização. Um script, uma tarefa de CI ou um agente de IA nunca é questionado, e `rdc telemetry on` recusa-os. As variáveis de ambiente `REDIACC_TELEMETRY_DISABLED=1` e `CI` mantêm os dados de utilização desligados mesmo depois de um sim.

O agente Rediacc num servidor só envia dados de utilização quando o proprietário da organização o permitiu nas definições da organização do portal. Quando é o `rdc` a iniciar o agente, a resposta no dispositivo também tem de ser sim. A mesma página desliga os dados de utilização de todos os computadores da organização e as estatísticas da consola alojada.

O interruptor de um dispositivo não chega a:

- Outras pessoas, outras contas de utilizador e outros dispositivos. Cada um tem a sua própria resposta.
- Comandos executados na consola alojada ou através de um proxy. A Política de Telemetria diz o que é registado aí.
- Trabalho que já está a decorrer. Uma tarefa numa máquina mantém a definição com que começou, e um comando em execução ainda pode enviar o seu último perfil de desempenho.

Os backups agendados e os outros temporizadores numa máquina funcionam sem o `rdc` e não enviam dados de utilização.

## Países fechados

O direito da União Europeia fecha a Rússia, a Bielorrússia e a Coreia do Norte a este software. A verificação olha para o país do endereço de rede nesse momento. Não se pergunta a nacionalidade a ninguém e não se procuram VPN nem Tor.

| Local | Transferência e atualizações | Conta nova | Licença gratuita | Encomenda paga |
|------|------|------|------|------|
| Rússia, Bielorrússia, Coreia do Norte | Não | Não | Não | Não |
| Irão, Síria, Cuba, as partes ocupadas da Ucrânia | Sim | Sim | Sim | Não |

Um acesso fechado responde com o estado HTTP 451 e um texto curto. A documentação e o código-fonte público continuam abertos em todo o lado.

Para um cliente que viaja para a Rússia, a Bielorrússia ou a Coreia do Norte:

- As aplicações em execução continuam. As licenças instaladas continuam válidas até à sua própria data de fim, e os servidores noutros países renovam as suas como habitualmente.
- Iniciar sessão numa conta existente funciona.
- O `rdc update` e uma licença nova ou renovada são recusados com uma mensagem que indica o motivo.

Após uma recusa por engano, por exemplo devido a um endereço de rede errado, escreva para contact@rediacc.com.

## Relacionado

- [Requisitos](/pt/docs/requirements)
- [Início Rápido](/pt/docs/quick-start)
- [Canais de Lançamento](/pt/docs/release-channels)
- [Ferramentas](/pt/docs/tools)
