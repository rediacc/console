---
title: "문제 해결: Docker"
description: "엉뚱한 Docker 데몬에서 도는 컨테이너, 네트워크가 없는 컨테이너, Rediacc 에이전트 업그레이드 후 실패하는 리포지터리 데몬을 해결합니다."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: ko
sourceHash: "baaa161ad9ff5978"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# 문제 해결: Docker

각 리포지터리는 호스트와 다른 리포지터리에서 격리된 자체 Docker 데몬을 실행합니다. Docker 관련 문제의 대부분은 엉뚱한 데몬과 통신하거나 이 격리 때문에 생깁니다.

## Docker 명령이 엉뚱한 데몬을 사용함

각 리포지터리에는 자체 Docker 데몬이 있습니다. 올바른 데몬을 선택해 주는 리포지터리 셸을 통해 Docker 명령을 실행하세요.

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

호스트 자체의 Docker에 컨테이너가 보인다면 대개 Rediaccfile의 `sudo docker` 때문입니다. `sudo`는 리포지터리 데몬을 선택하는 환경을 지워 버리므로 Rediacc가 그 호출을 차단합니다. `sudo`를 빼세요. Rediaccfile 함수는 이미 필요한 권한으로 실행됩니다.

## `docker run` 안에 네트워크가 없음

리포지터리 셸 안에서 평범한 `docker run`으로 시작한 컨테이너에는 라우팅 가능한 네트워크가 없어서 `apt update`, `pip install`, `curl`이 DNS 단계에서 실패합니다. 의도된 동작입니다. 리포지터리끼리는 서로 격리되어 있고, `renet compose`로 시작한 서비스는 각자 자체 주소를 받습니다. 일회성 컨테이너에는 `--network host`를 추가하세요.

```bash
docker run --rm --network host -it ubuntu bash
```

프로덕션 서비스에는 Rediaccfile을 사용하세요([서비스](/ko/docs/services)).

## Rediacc 에이전트 업그레이드 후 데몬이 실패함

리포지터리의 Docker 설정은 시작할 때마다 다시 만들어지므로 마이그레이션이 필요 없습니다. 리포지터리 데몬을 설치된 버전으로, 한 번에 리포지터리 하나씩 재시작하세요. 이 작업은 각 리포지터리의 컨테이너를 재시작합니다.

```bash
rdc machine restart-services server-1 --include-docker
```

그래도 리포지터리 하나가 계속 실패하면, 중지했다가 다시 시작한 뒤 머신의 진단 결과를 확인하세요.

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## 관련 문서

- [문제 해결](/ko/docs/troubleshooting)
- [서비스](/ko/docs/services)
