---
title: "Compose 파일 마이그레이션"
description: "Rediacc 리포지터리에 맞게 docker-compose.yml을 조정합니다. 호스트 네트워킹, 서비스 이름, 자동 바인딩."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: ko
sourceHash: "c83e1490d45712ec"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Compose 파일 마이그레이션

모든 리포지터리는 자체 Docker 데몬을 실행하며, 각 서비스는 자체 주소를 받습니다. 일반 Docker용으로 작성된 compose 파일은 서비스를 시작하는 Rediacc 에이전트 명령인 `renet compose`에서 실행하려면 몇 군데를 지워야 합니다. 추가할 것은 없습니다.

`rdc repo import-check`는 리포지터리가 적용하는 규칙에 따라 compose 파일에 필요한 변경 사항을 나열합니다. [먼저 앱 확인하기](/ko/docs/migration#check-the-app-first)를 참고하세요.

## 변경 전과 후

기존 파일:

```yaml
services:
  postgres:
    image: postgres:16
    ports:
      - "5432:5432"
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    ports:
      - "8080:8080"
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

리포지터리 파일:

```yaml
services:
  postgres:
    image: postgres:16
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

## 바뀌는 점

1. **`ports:` 매핑을 제거합니다.** 호스트 네트워킹은 이를 무시합니다. 서비스를 HTTP로 노출하려면 `rediacc.service_port` 레이블을 추가하세요. TCP와 UDP 포워딩에는 `rediacc.tcp_ports`와 `rediacc.udp_ports`를 사용합니다.
2. **`network_mode`를 제거합니다.** `renet compose`가 모든 서비스에 호스트 네트워킹을 설정합니다.
3. **재시작 정책은 그대로 둡니다.** 자동으로 처리되며, 중지된 컨테이너는 워치독이 복구합니다.
4. **서비스 이름으로 연결합니다.** 각 서비스 이름은 리포지터리 안에서 올바른 주소로 해석됩니다. 예: `postgres`, `redis`. 연결 문자열에 들어 있는 원시 IP, 특히 데이터베이스나 구성 파일에 저장된 IP는 포크 격리를 깨뜨립니다. 이름은 모든 포크에서 올바르게 해석됩니다.
5. **바인딩은 그대로 둡니다.** 서비스는 `0.0.0.0`이나 `localhost`에서 수신할 수 있으며, 그래도 서비스 자신의 주소에 놓입니다. 리포지터리 사이에 포트 충돌이 생길 수 없습니다.

서비스의 주소는 `{SERVICE}_IP`로도 쓸 수 있습니다. 서비스 이름을 대문자로 하고 하이픈을 밑줄로 바꾼 것입니다. 서비스 `listmonk-app`은 `LISTMONK_APP_IP`가 됩니다. 이 주소에 명시적으로 바인딩하는 것은 선택 사항입니다.

## 차단되는 설정

`privileged: true`, `pid: host`, `ipc: host`, 시스템 경로에 대한 호스트 바인드 마운트는 거부됩니다. `rediacc.service_ip`처럼 `renet compose`가 주입하는 레이블은 설정하지 마세요. 직접 설정하는 레이블은 [라우팅 레이블](/ko/docs/networking-labels)에 정리되어 있습니다.

## 결과 확인

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

서비스가 이상하게 동작하면 `docker compose`가 아니라 `renet compose`를 통해 시작되었는지 확인하세요.

## 관련 문서

- [마이그레이션 가이드](/ko/docs/migration)
- 주소 할당은 [서비스](/ko/docs/services-networking)
- 라우트와 도메인은 [네트워킹](/ko/docs/networking)
- [Rediacc의 규칙](/ko/docs/rules-of-rediacc)
