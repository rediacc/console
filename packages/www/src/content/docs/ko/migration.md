---
title: "마이그레이션 가이드"
description: "기존 프로젝트를 파일, Docker 서비스, 데이터베이스와 함께 암호화된 Rediacc 리포지토리로 옮깁니다."
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: ko
sourceHash: "5e57054e217a547b"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 마이그레이션 가이드

기존 서버나 개발 머신에 있는 프로젝트는 여섯 단계로 암호화된 리포지토리로 옮겨집니다. 리포지토리를 만들고, 파일을 업로드하고, 소유권을 바로잡고, Rediaccfile을 추가하고, compose 파일을 조정하고, 서비스를 시작합니다. 사전 요구 사항은 설치된 [rdc CLI](/en/docs/installation)와 [머신 설정](/en/docs/setup)을 거친 머신입니다.

## 1. 리포지토리 만들기

프로젝트에 Docker 이미지와 컨테이너 데이터를 더한 크기로 정하세요.

```bash
rdc repo create my-project -m server-1 --size 20G
```

중지된 리포지토리는 `rdc repo resize`로, 실행 중인 리포지토리는 `rdc repo expand`로 키울 수 있습니다.

## 2. 파일 업로드

서비스를 시작하지 않고 리포지토리를 마운트하고, 전송을 미리 보고, 업로드합니다.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

로컬 디렉터리와 정확히 일치해야 하는 이후 동기화에는 로컬에 없는 원격 파일을 삭제하는 `--mirror`를 추가합니다. 먼저 `--dry-run`으로 실행하세요. 더 많은 옵션은 [도구](/en/docs/tools)에 있습니다.

## 3. 파일 소유권 바로잡기

업로드된 파일에는 로컬 사용자의 소유권이 붙습니다. 리포지토리 파일에는 공통 소유자 하나가 있으므로 VS Code, 터미널, 도구가 모두 같은 접근 권한을 갖습니다. 다음 명령이 이를 적용합니다.

```bash
rdc repo admin ownership my-project
```

Docker 컨테이너가 있으면 명령은 컨테이너의 쓰기 가능한 데이터 디렉터리를 감지해서 건너뜁니다. MariaDB나 Nextcloud 같은 서비스가 자체 사용자로 자기 파일을 소유하기 때문입니다.

- 업로드 후에 실행하세요.
- 데이터 디렉터리를 제외해야 한다면 첫 `repo up` 뒤에 다시 실행하세요. 컨테이너가 실행되기 전에는 아무것도 제외되지 않으며, 컨테이너는 첫 시작에서 데이터를 다시 만듭니다.
- `--uid <uid>`는 레거시 파일에 다른 소유자를 선택합니다. 새 리포지토리에는 기본값을 유지하세요.

## 4. Rediaccfile 추가

프로젝트 루트의 `Rediaccfile`은 서비스가 시작되고 멈추는 방식을 정의합니다.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

`docker compose`나 `sudo docker`가 아니라 항상 `renet compose --`를 사용하세요. 이 래퍼는 리포지토리가 의존하는 호스트 네트워킹, 서비스별 주소, 서비스 검색을 더해 주며, 그냥 `docker compose`는 검증 중에 거부됩니다. `sudo`도 `DOCKER_HOST`를 지워서 컨테이너를 시스템 데몬으로 보냅니다. 수명 주기 세부 사항은 [서비스](/en/docs/services)에 있습니다.

## 5. compose 파일 조정

`ports:` 매핑과 `network_mode`를 제거하고 이름으로 서비스를 연결하세요. 자세한 내용과 전후 예시는 [Compose 파일 마이그레이션](/en/docs/migration-compose)에 있습니다.

## 6. 서비스 시작

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up`은 리포지토리를 마운트하고, Docker 데몬을 시작하고, Rediaccfile의 `up()`을 실행합니다. 서버를 재부팅한 뒤 서비스를 자동으로 시작하려면 `rdc repo admin autostart enable my-project`를 실행하세요. 서버에 키가 저장되므로 root 권한이 있는 누구나 리포지토리를 마운트할 수 있습니다. [서비스](/en/docs/services-autostart)를 참고하세요.

## 데이터베이스와 의존성

MariaDB가 있는 WordPress나 Redis가 있는 API처럼 데이터베이스가 있는 프로젝트는, 파일을 업로드하고, 컨테이너가 데이터 디렉터리를 만들도록 `repo up`을 실행한 뒤, 소유권 수정을 실행하세요. 업로드할 때 `node_modules`는 건너뛰고 `up()`에서 의존성을 설치하세요.

## 문제 해결

| 증상 | 해결 |
|---------|-----|
| 업로드 후 Permission denied | `rdc repo admin ownership my-project`를 실행하세요 |
| 소유권 수정 후 컨테이너가 동작하지 않음 | `rdc repo down`으로 멈추고, 그 컨테이너의 데이터 디렉터리를 삭제하고, `rdc repo up`을 실행하세요. 컨테이너가 다시 만듭니다 |
| 컨테이너가 시작되지 않음 | `rdc repo logs my-project -c <container>`를 읽고 서비스가 `renet compose`로 시작되었는지 확인하세요 |

## 관련 문서

- [Compose 파일 마이그레이션](/en/docs/migration-compose)
- [서비스](/en/docs/services)
- [Rediacc의 규칙](/en/docs/rules-of-rediacc)
- [백업 및 복원](/en/docs/backup-restore)
