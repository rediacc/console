---
title: 빠른 시작
description: rdc를 설치하고, 서버를 추가하고, 암호화된 리포지터리에서 컨테이너 서비스를 실행합니다.
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: ko
sourceHash: "221846a8e7bff970"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 빠른 시작

Rediacc는 고객이 소유한 서버에서 암호화되고 격리된 컨테이너 환경을 실행합니다. 리포지터리는 디스크의 암호화된 파일 하나이며, 마운트하면 자체 Docker 데몬과 앱 데이터가 있는 폴더가 됩니다. 이 페이지는 새 워크스테이션에서 시작해 실행 중인 서비스와 그 포크까지 갑니다.

두 가지 도구가 쓰입니다. `rdc`는 워크스테이션의 CLI입니다. Rediacc 에이전트는 서버에서 실행되며 `rdc machine setup`이 설치하므로 서버에 직접 설치할 것은 없습니다.

## CLI 설치

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor`는 도구 체인과 SSH 키를 점검합니다. Windows, 패키지 관리자, Docker는 [설치](/ko/docs/installation)에서 다루며, 서버 요구 사항은 [요구 사항](/ko/docs/requirements)에 있습니다.

## rdc에 SSH 키 주기

서버는 워크스테이션의 공개 키를 신뢰해야 합니다.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## 서버 추가와 설정

계정이 있다면 서버를 추가하기 전에 `rdc auth login`을 실행한 다음 [`rdc vault enable`](/ko/docs/config-storage-sync)을 실행합니다. 그러면 계정 포털에 이 컴퓨터의 서버와 앱이 표시됩니다.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

설정은 호스트 키를 스캔하고, Rediacc 에이전트를 설치하고, 암호화된 데이터스토어를 만듭니다. 옵션은 [머신 설정](/ko/docs/setup)에 있습니다.

## 리포지터리 만들기와 시작

1. 2GB 리포지터리를 만듭니다. 마운트되고 Docker 데몬이 시작됩니다.

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. 템플릿을 나열하고 하나를 적용합니다. 무엇이든 시작하려면 리포지터리에 `docker-compose.yml`과 `Rediaccfile`이 필요합니다.

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. 서비스를 시작하고 상태를 확인합니다.

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up`은 필요하면 리포지터리를 마운트합니다.

## 리포지터리 안에서 작업

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code와 터미널은 리포지터리 샌드박스 안에서 열리며, 여기서 `docker ps`는 이 리포지터리의 컨테이너만 나열합니다. 터널은 컨테이너 포트를 `localhost`로 포워딩합니다. 파일 전송과 더 많은 옵션은 [도구](/ko/docs/tools)에 있습니다.

## 리포지터리 포크

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

포크는 바뀌지 않은 데이터를 원본과 공유하는 격리된 사본이어서, 리포지터리가 아무리 커도 몇 초 만에 준비됩니다. 마이그레이션이나 업그레이드를 시험하기에 안전한 곳입니다. 포크를 삭제해도 원본은 건드리지 않습니다.

## 백업과 이동

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

스냅샷은 청크 저장소로 가며 계정 서버와 라이선스가 있는 리포지터리가 필요합니다. `repo push`는 리포지터리를 다른 머신으로 복사합니다. 일정, 보존, 복원은 [백업 및 복원](/ko/docs/backup-restore)을 참고하세요.

## 관련 문서

- 크기 조정, 포크, 승격은 [리포지터리](/ko/docs/repositories)
- Rediaccfile은 [서비스](/ko/docs/services)
- 도메인과 TLS는 [네트워킹](/ko/docs/networking)
- 격리 모델은 [아키텍처](/ko/docs/architecture)
- 기존 프로젝트를 가져오려면 [마이그레이션 가이드](/ko/docs/migration)
- 첫 프로덕션 배포 전에 [Rediacc의 규칙](/ko/docs/rules-of-rediacc)
- [문제 해결](/ko/docs/troubleshooting)
