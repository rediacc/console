---
title: "설치"
description: "Linux, macOS, Windows에서 rdc CLI를 설치, 업데이트, 롤백합니다."
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: ko
sourceHash: "0ec3bc74ac89589d"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 설치

`rdc`는 직접 설치하는 유일한 도구이며 워크스테이션에서 실행됩니다. 서버의 Rediacc 에이전트는 `rdc machine setup`이 설치합니다. 아래에서 설치 방법 하나를 고른 뒤 `rdc --version`으로 확인하세요.

## 설치 스크립트

Linux와 macOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

바이너리는 `$HOME/.local/bin`에 놓입니다. 이 디렉터리가 없으면 셸 프로필의 `PATH`에 추가하세요.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

바이너리는 `%LOCALAPPDATA%\rediacc\bin`에 놓이며, 설치 프로그램이 이를 `PATH`에 추가할지 묻습니다.

## 패키지 관리자

모든 리포지토리는 `releases.rediacc.com/<format>/<channel>/` 아래에 있습니다. edge 채널은 `stable`을 `edge`로 바꾸세요.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora, RHEL 호환)**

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

**npm**에는 Node.js 24.15 이상이 필요합니다.

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

이 패키지 관리자들은 CLI만 설치합니다. 서버 운영 체제는 [요구 사항](/en/docs/requirements)에 나열되어 있으며, Rocky와 Alma 10은 CLI는 실행하지만 서버로는 쓸 수 없습니다.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

태그: `:stable`(`:latest`도 해당), `:edge`, 변하지 않는 고정용 `:<version>`.

## 업데이트와 롤백

| 작업 | 명령 |
|------|---------|
| 업데이트 | `rdc update` |
| 설치하지 않고 확인 | `rdc update --check-only` |
| 버전, 채널, 상태 표시 | `rdc update --status` |
| 이전 버전으로 복귀 | `rdc update --rollback` |

## 릴리스 채널

`stable`은 `edge`에서 7일을 보낸 뒤 릴리스를 받고, `edge`는 main에 병합되는 모든 변경을 받습니다. 미리 보기 빌드는 `pr-N` 채널을 사용합니다. 채널은 설치 스크립트, 패키지 리포지토리, Docker 태그, `rdc update`에 똑같이 적용됩니다. 트레이드오프는 [릴리스 채널](/en/docs/release-channels)을 참고하세요.

설치 스크립트의 기본값은 `edge`이거나 기존 구성에 이미 저장된 채널입니다. 스크립트를 실행하는 셸에 변수를 설정해 다른 채널을 고르세요.

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

풀 리퀘스트 미리 보기 사이트에서 설치한 CLI는 그 미리 보기용으로 자동 구성됩니다. 업데이트와 계정 명령이 `pr-N` 채널과 서버를 따릅니다.

## 원격 바이너리 업데이트

배포, 백업, `rdc machine setup`처럼 머신을 바꾸는 명령은 먼저 맞는 Rediacc 에이전트를 설치합니다. 업데이트는 트래픽을 중단하지 않습니다. 라우트는 마지막 구성으로 계속 서비스하고, 기존 연결은 영향을 받지 않으며, 애플리케이션 컨테이너는 건드리지 않습니다. 읽기 전용 명령은 에이전트를 교체하지 않으며 버전이 다르면 경고를 출력합니다.

업데이트 후 프록시 라우트 새로 고침을 건너뛰려면 `--skip-router-restart` 또는 `REDIACC_SKIP_ROUTER_RESTART=1`을 사용하세요.

## 관련 문서

- [요구 사항](/en/docs/requirements)
- [빠른 시작](/en/docs/quick-start)
- [릴리스 채널](/en/docs/release-channels)
- [도구](/en/docs/tools)
