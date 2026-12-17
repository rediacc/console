---
title: "머신 설정"
description: "구성을 만들고, 서버를 등록하고, 암호화된 리포지토리를 위해 프로비저닝합니다."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: ko
sourceHash: "cf6f7b06bc6e5393"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 머신 설정

머신은 리포지토리를 호스팅하는 서버입니다. 설정은 명령 세 개로 끝납니다. 구성을 만들고, 서버를 등록하고, 프로비저닝합니다. 공개 트래픽, 스토리지 백엔드, 클라우드 프로비저닝은 선택 사항이며 각각 자체 페이지에서 다룹니다.

## 구성 만들기

구성은 SSH 설정, 머신, 리포지토리 매핑을 담은 이름 있는 파일입니다. `~/.config/rediacc/<name>.json`에 저장되며, 기본 구성은 `rediacc.json`이고 처음 사용할 때 자동으로 만들어집니다.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

`--renet-path <path>`는 원격 머신에서 Rediacc 에이전트가 있는 위치를 재정의합니다. 나중에 키를 바꾸려면 `rdc config ssh set --key <path>`를 실행하세요.

## 머신 추가

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| 옵션 | 설명 |
|--------|-------------|
| `--ip <address>` | 서버의 IP 주소 또는 호스트 이름 |
| `--user <username>` | SSH 사용자. `sudo` 권한이 필요함 |
| `--port <port>` | SSH 포트, 기본값 `22` |

이 명령은 서버의 SSH 호스트 키를 가져옵니다. 서버를 다시 설치한 뒤에는 `rdc machine scan-keys server-1`로 갱신하세요. 등록된 머신은 `rdc machine list`로 나열합니다.

## 머신 프로비저닝

```bash
rdc machine setup server-1
```

이 명령은 맞는 버전의 Rediacc 에이전트, Docker, containerd, 디스크 암호화 도구를 설치하고, `rediacc` 시스템 사용자를 만들고, 암호화된 리포지토리를 담는 데이터스토어를 준비합니다. 다시 실행해도 안전합니다.

| 옵션 | 설명 |
|--------|-------------|
| `--datastore-path <path>` | 서버의 데이터스토어 디렉터리, 기본값 `/mnt/rediacc` |
| `--datastore-size <size>` | 할당할 디스크 비율, 기본값 `95%`. `50G`나 `1T`도 허용 |
| `--offline` | 에어갭 설정: 패키지 관리자를 호출하지 않으므로 Docker와 도구가 이미 설치되어 있어야 함 |
| `--no-converge` | 이전 런타임 레이아웃을 쓰는 리포지토리 데몬의 재시작을 건너뜀 |
| `--debug` | 자세한 출력 |

데이터스토어 백엔드와 크기 조정은 [데이터스토어](/en/docs/setup-datastore)에 있습니다.

## 연결 확인

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

첫 번째 명령은 SSH로 명령 하나를 실행합니다. `rdc doctor`는 로컬 도구 체인, SSH 키, 구성을 검사합니다. 실패는 [문제 해결](/en/docs/troubleshooting)에서 설명합니다.

## 인프라 구성

공개 트래픽을 서비스하는 머신에는 기본 도메인, 공인 주소, TLS 연락처가 필요합니다. 이는 `rdc machine infra set`으로 설정하고 `rdc machine infra push`로 푸시합니다. 옵션과 DNS 동작은 [공개 트래픽 설정](/en/docs/setup-infrastructure)에 있습니다.

## 여러 구성

환경마다 구성을 하나씩 두고 어떤 명령에서든 `--config`로 선택하세요.

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current`는 활성 구성을 출력합니다. 환경 변수 `REDIACC_CONFIG`는 셸 전체에 구성 하나를 선택합니다.

## 관련 문서

- 로컬과 Ceph 스토리지는 [데이터스토어](/en/docs/setup-datastore)
- 도메인, TLS, DNS는 [공개 트래픽 설정](/en/docs/setup-infrastructure)
- 공급자에서 서버를 만들려면 [클라우드 프로비저닝](/en/docs/setup-cloud-provisioning)
- 지원되는 서버 운영 체제는 [요구 사항](/en/docs/requirements)
- 다음 단계는 [리포지토리](/en/docs/repositories)
