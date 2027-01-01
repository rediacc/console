---
title: "Hub"
description: "사용자마다 자체 Docker 데몬을 가진 인증된 격리 컨테이너 환경을 제공하며, 필요할 때 시작하고 유휴 상태에서는 제거합니다. 워크스페이스는 남습니다."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: ko
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hub

Hub는 OAuth2 로그인 뒤에서 사용자별 컨테이너 환경을 제공합니다. 사용자는 URL 하나를 열고, 아무 OAuth2 공급자로 인증하고, 개인 컨테이너에 들어갑니다. 컨테이너는 필요할 때 시작되고, 사용자마다 격리된 Docker 데몬을 받으며, 유휴 컨테이너는 제거되고 워크스페이스는 남습니다.

Hub는 리포지터리의 `docker-compose.yml`에 있는 서비스 하나의 레이블만으로 구성됩니다. 호스트의 서비스로 실행되며, 머신의 Rediacc 에이전트 명령인 `sudo renet hub install`로 머신에 설치합니다.

## 동작 방식

1. 사용자가 `code.example.com` 또는 구성된 다른 접두사를 엽니다.
2. 세션 쿠키가 없으면 Hub는 OAuth2 공급자로 리다이렉트합니다.
3. 로그인한 뒤 Hub는 사용자의 컨테이너를 찾습니다. 없으면 전용 Docker 데몬을 만들고 컨테이너를 시작합니다.
4. 요청은 그 컨테이너로 프록시됩니다.
5. 유휴 제한 시간이 지나면 컨테이너가 제거되고 사용자의 데몬이 멈춰 메모리를 비웁니다. 워크스페이스와 홈 폴더는 남습니다. 다음에 방문하면 새 컨테이너가 만들어집니다. 워크스페이스와 홈 폴더의 파일은 그대로 있습니다. 실행 중이던 프로그램, 터미널 세션, 컨테이너의 다른 위치에 설치한 것은 남아 있지 않습니다.

## Hub 설정

1. 리포지터리의 `docker-compose.yml`에 Hub 서비스를 추가합니다. 레이블 `rediacc.install_as=systemd`는 이를 호스트 서비스로 실행하며, 사용자별 데몬에 필요합니다.

   ```yaml
   services:
     hub:
       env_file:
         - ./hub/.env
       command:
         - hub
         - start
         - --docker-socket=${DOCKER_SOCKET}
         - --network-id=${REDIACC_NETWORK_ID}
         - --base-domain=${HUB_DOMAIN}
         - --workspace-dir=${REDIACC_WORKING_DIR}/devbox/workspaces
         - --idle-timeout=30m
       labels:
         - "rediacc.install_as=systemd"
         - "rediacc.hub.route.code=8080"
         - "rediacc.hub.image=ghcr.io/your-org/devcontainer:latest"
         - "rediacc.hub.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
         - "rediacc.hub.docker=per-user"
         - "traefik.http.routers.hub-code.rule=Host(`code.${HUB_DOMAIN}`)"
         - "traefik.http.routers.hub-code.entrypoints=websecure"
         - "traefik.http.routers.hub-code.tls.certresolver=letsencrypt"
         - "traefik.http.services.hub-code.loadbalancer.server.port=7112"
   ```

   각 라우트에는 Hub의 포트 7112를 가리키는 자체 Traefik 라우터가 필요합니다.

2. OAuth2 설정과 `HUB_DOMAIN`을 `hub/.env`에 넣습니다([Hub OAuth](/ko/docs/hub-oauth) 참고). `HUB_ALLOWED_GROUPS`도 이 파일에 설정하세요. 값은 구성원의 로그인을 허용할 그룹이며 쉼표로 구분합니다. 이 값이 없으면 Hub는 모든 로그인을 거부합니다.
3. `rdc repo up`으로 리포지터리를 한 번 시작합니다. 그런 다음 머신에서 root로 호스트 서비스를 설치합니다. 이 명령은 리포지터리의 설정을 compose 파일이 있는 폴더에서 읽으므로 그 폴더에서 실행하세요.

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo`만 사용하면 설정이 빠지므로, `sudo env`로 셸에 이미 있는 설정을 함께 넘깁니다. Hub를 시작하는 데 꼭 필요한 설정이 없으면, 명령은 그 설정의 이름을 알려 주고 아무것도 기록하지 않습니다. 그렇지 않으면 Hub도 시작합니다.

## 명령

| 명령 | 용도 |
|---|---|
| `sudo renet hub install <compose-file>` | `install_as=systemd` 서비스를 위한 호스트 서비스 생성 |
| `sudo renet hub uninstall <compose-file>` | 서비스 제거. 사용자 데이터 루트는 유지됨. |
| `sudo renet hub gc <workspace-dir>` | 방치된 사용자별 데이터 루트 제거(`--max-age`, `--dry-run`) |
| `sudo renet hub status` | 모든 컨테이너의 JSON 상태 |
| `sudo renet hub stop <username>` | 사용자 한 명의 컨테이너 중지 |
| `sudo renet hub signout <username>` | 사용자 한 명을 즉시 로그아웃. 사용자 이름 대신 `--all`을 지정하면 모든 사용자를 로그아웃. |

## 시작 플래그

| 플래그 | 기본값 | 의미 |
|---|---|---|
| `--idle-timeout` | `30m` | 이보다 오래 유휴인 컨테이너를 제거합니다. 워크스페이스와 홈 폴더는 남습니다. |
| `--max-containers` | `30` | 동시 컨테이너 최대 수 |
| `--checkpoint` | 꺼짐 | 이 버전에서는 효과가 없습니다. 유휴 컨테이너는 제거되고 워크스페이스는 남습니다 |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | 레이블이 이미지를 지정하지 않을 때 사용하는 이미지 |
| `--port` | `7112` | Hub 수신 포트 |

## 관련 문서

- [Hub 구성](/ko/docs/hub-configuration): 템플릿, 한도, 훅, 모드
- [Hub OAuth](/ko/docs/hub-oauth): 공급자 설정
- [Hub 운영](/ko/docs/hub-operations): 대시보드, 감사 로그, 정리
- [네트워킹](/ko/docs/networking)
- [개발 환경](/ko/docs/development-environments)
