---
title: "Hub"
description: "사용자마다 자체 Docker 데몬을 가진 인증된 격리 컨테이너 환경을 제공하며, 필요할 때 시작하고 유휴 상태에서는 체크포인트합니다."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: ko
sourceHash: "e6b810a3d351c5ba"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Hub

Hub는 OAuth2 로그인 뒤에서 사용자별 컨테이너 환경을 제공합니다. 사용자는 URL 하나를 열고, 아무 OAuth2 공급자로 인증하고, 개인 컨테이너에 들어갑니다. 컨테이너는 필요할 때 시작되고, 사용자마다 격리된 Docker 데몬을 받으며, 유휴 세션은 CRIU로 체크포인트되어 몇 초 만에 재개됩니다.

Hub는 리포지토리의 `docker-compose.yml`에 있는 서비스 하나의 레이블만으로 구성됩니다. 호스트의 서비스로 실행되며 머신에서 `sudo renet hub install`로 설치합니다.

## 동작 방식

1. 사용자가 `code.example.com` 또는 구성된 다른 접두사를 엽니다.
2. 세션 쿠키가 없으면 Hub는 OAuth2 공급자로 리다이렉트합니다.
3. 로그인한 뒤 Hub는 사용자의 컨테이너를 찾습니다. 없으면 전용 Docker 데몬을 만들고 컨테이너를 시작합니다.
4. 요청은 그 컨테이너로 프록시됩니다.
5. 유휴 제한 시간이 지나면 컨테이너가 체크포인트되고 사용자의 데몬이 멈춰 메모리를 비웁니다. 다음 로그인에서는 둘 다 복원됩니다.

## Hub 설정

1. 리포지토리의 `docker-compose.yml`에 Hub 서비스를 추가합니다. 레이블 `rediacc.install_as=systemd`는 이를 호스트 서비스로 실행하며, 사용자별 데몬에 필요합니다.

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
         - --checkpoint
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

2. OAuth2 설정을 `hub/.env`에 넣습니다([Hub OAuth](/en/docs/hub-oauth) 참고).
3. 호스트 유닛을 root로 한 번 설치합니다.

   ```bash
   sudo renet hub install /path/to/docker-compose.yml
   systemctl daemon-reload && systemctl enable --now rediacc-hub
   ```

## 명령

| 명령 | 용도 |
|---|---|
| `sudo renet hub install <compose-file>` | `install_as=systemd` 서비스를 위한 호스트 서비스 생성 |
| `sudo renet hub uninstall <compose-file>` | 서비스 제거. 사용자 데이터 루트는 유지됨. |
| `sudo renet hub gc <workspace-dir>` | 방치된 사용자별 데이터 루트 제거(`--max-age`, `--dry-run`) |
| `renet hub status` | 모든 컨테이너의 JSON 상태 |
| `renet hub stop <username>` | 사용자 한 명의 컨테이너 중지 |

## 시작 플래그

| 플래그 | 기본값 | 의미 |
|---|---|---|
| `--idle-timeout` | `30m` | 이보다 오래 유휴인 컨테이너를 체크포인트하거나 중지 |
| `--max-containers` | `30` | 동시 컨테이너 최대 수 |
| `--checkpoint` | 꺼짐 | 유휴 컨테이너를 CRIU로 체크포인트 |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | 레이블이 이미지를 지정하지 않을 때 사용하는 이미지 |
| `--port` | `7112` | Hub 수신 포트 |

## 관련 문서

- [Hub 구성](/en/docs/hub-configuration): 템플릿, 한도, 훅, 모드
- [Hub OAuth](/en/docs/hub-oauth): 공급자 설정
- [Hub 운영](/en/docs/hub-operations): 대시보드, 감사 로그, 정리
- [네트워킹](/en/docs/networking)
- [개발 환경](/en/docs/development-environments)
