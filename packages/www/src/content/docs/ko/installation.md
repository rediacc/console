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
sourceHash: "9f70969f6bd1600f"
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

모든 리포지터리는 `releases.rediacc.com/<format>/<channel>/` 아래에 있습니다. edge 채널은 `stable`을 `edge`로 바꾸세요.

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

이 패키지 관리자들은 CLI만 설치합니다. 서버 운영 체제는 [요구 사항](/ko/docs/requirements)에 나열되어 있으며, Rocky와 Alma 10은 CLI는 실행하지만 서버로는 쓸 수 없습니다.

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

`stable`은 `edge`에서 7일을 보낸 뒤 릴리스를 받고, `edge`는 main에 병합되는 모든 변경을 받습니다. 미리 보기 빌드는 `pr-N` 채널을 사용합니다. 채널은 설치 스크립트, 패키지 리포지터리, Docker 태그, `rdc update`에 똑같이 적용됩니다. 트레이드오프는 [릴리스 채널](/ko/docs/release-channels)을 참고하세요.

설치 스크립트의 기본값은 `edge`이거나 기존 구성에 이미 저장된 채널입니다. 스크립트를 실행하는 셸에 변수를 설정해 다른 채널을 고르세요.

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

풀 리퀘스트 미리 보기 사이트에서 설치한 CLI는 그 미리 보기용으로 자동 구성됩니다. 업데이트와 계정 명령이 `pr-N` 채널과 서버를 따릅니다.

## 원격 바이너리 업데이트

배포, 백업, `rdc machine setup`처럼 머신을 바꾸는 명령은 먼저 맞는 Rediacc 에이전트를 설치합니다. 업데이트는 트래픽을 중단하지 않습니다. 라우트는 마지막 구성으로 계속 서비스하고, 기존 연결은 영향을 받지 않으며, 애플리케이션 컨테이너는 건드리지 않습니다. 읽기 전용 명령은 에이전트를 교체하지 않으며 버전이 다르면 경고를 출력합니다.

업데이트 후 프록시 라우트 새로 고침을 건너뛰려면 `--skip-router-restart` 또는 `REDIACC_SKIP_ROUTER_RESTART=1`을 사용하세요.

## 사용 데이터

`rdc`는 어떤 명령을 실행했는지, 얼마나 걸렸는지, 실패했는지와 같은 사용 데이터를 사람이 예라고 답한 후에만 전송합니다. 질문은 `rdc auth login` 또는 `rdc config init` 중에 터미널에서 한 번 표시됩니다. 모든 항목은 [텔레메트리 정책](/ko/telemetry-policy)에 나와 있습니다. 답변은 언제든지 바꿀 수 있습니다.

| 작업 | 명령 |
|------|---------|
| 아니요라고 답하기 | `rdc telemetry off` |
| 질문을 다시 보고 답하기 | `rdc telemetry on` |
| 켜짐 또는 꺼짐과 그 이유 보기 | `rdc telemetry status` |

답변은 같은 사용자 계정의 모든 구성과 모든 `rdc` 명령에 적용됩니다. 기기에만 저장되고 동기화되지 않습니다. 답변이 없거나 읽을 수 없으면 거부로 처리하며, 이때 `rdc`는 사용 데이터용 연결을 열지 않습니다. 스크립트, CI 작업, AI 에이전트에는 묻지 않으며 `rdc telemetry on`도 이들을 거부합니다. 환경 변수 `REDIACC_TELEMETRY_DISABLED=1`과 `CI`는 예라고 답한 뒤에도 사용 데이터를 꺼진 상태로 유지합니다.

서버의 Rediacc 에이전트는 조직 소유자가 포털의 조직 설정에서 허용한 경우에만 사용 데이터를 전송합니다. `rdc`가 에이전트를 시작할 때는 기기의 답변도 예여야 합니다. 같은 페이지에서 조직의 모든 컴퓨터의 사용 데이터와 호스팅 콘솔의 통계를 끌 수 있습니다.

기기의 스위치가 적용되지 않는 대상:

- 다른 사람, 다른 사용자 계정, 다른 기기. 각각 자체 답변이 있습니다.
- 호스팅 콘솔이나 프록시를 통해 실행되는 명령. 그곳에서 기록되는 내용은 텔레메트리 정책에 나와 있습니다.
- 이미 실행 중인 작업. 머신의 작업은 시작할 때의 설정을 유지하고, 실행 중인 명령은 마지막 성능 프로파일을 보낼 수 있습니다.

머신의 예약 백업과 기타 타이머는 `rdc` 없이 실행되며 사용 데이터를 보내지 않습니다.

## 제공 금지 국가

유럽 연합 법에 따라 러시아, 벨라루스, 북한에는 이 소프트웨어를 제공할 수 없습니다. 그 시점의 네트워크 주소 국가를 확인합니다. 국적을 묻지 않으며 VPN이나 Tor를 찾지 않습니다.

| 지역 | 다운로드 및 업데이트 | 새 계정 | 무료 라이선스 | 유료 주문 |
|------|------|------|------|------|
| 러시아, 벨라루스, 북한 | 아니요 | 아니요 | 아니요 | 아니요 |
| 이란, 시리아, 쿠바, 우크라이나의 점령 지역 | 예 | 예 | 예 | 아니요 |

제공할 수 없는 경우 HTTP 상태 451과 짧은 안내문으로 응답합니다. 문서와 공개 소스 코드는 어디서나 이용할 수 있습니다.

러시아, 벨라루스, 북한으로 여행하는 고객의 경우:

- 실행 중인 앱은 계속 작동합니다. 설치된 라이선스는 각각의 종료일까지 유효하며, 다른 국가에 있는 서버는 평소처럼 라이선스를 갱신합니다.
- 기존 계정에 로그인할 수 있습니다.
- `rdc update`와 새 라이선스 또는 갱신된 라이선스는 이유를 알려 주는 메시지와 함께 거부됩니다.

잘못된 네트워크 주소 등으로 인해 실수로 거부된 경우 contact@rediacc.com으로 문의하세요.

## 관련 문서

- [요구 사항](/ko/docs/requirements)
- [빠른 시작](/ko/docs/quick-start)
- [릴리스 채널](/ko/docs/release-channels)
- [도구](/ko/docs/tools)
