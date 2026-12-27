---
title: RDC CLI 치트 시트
description: "모든 배포에서 쓰는 rdc 명령 빠른 참조. 전체 옵션은 아무 명령에나 --help를 붙여 확인하세요."
category: Guides
tags:
  - cli
subcategory: cli-tools
order: 3
cardGrid: true
language: ko
sourceHash: "680d4ae26532d270"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# RDC CLI 치트 시트

모든 배포에서 나오는 명령을 작업별로 묶었습니다. 리포지터리는 ref로 지정합니다. `name`, 포크는 `name:tag`, 선택적으로 `name@machine`입니다. 백업과 마이그레이션 명령은 [백업 치트 시트](/ko/docs/rdc-cheat-sheet-backup)에 있습니다. 모든 옵션은 명령에 `--help`를 붙여 확인하세요.

## 리포지터리 수명 주기

| 명령 | 설명 |
|---------|-------------|
| `rdc repo create <repo> -m <machine> --size <size>` | 리포지터리 생성 |
| `rdc repo up <repo>` | 리포지터리 마운트와 배포 |
| `rdc repo down <repo>` | 리포지터리 중지. `--unmount`는 잠금까지 수행 |
| `rdc repo list [-m <machine>]` | 리포지터리 나열 |
| `rdc repo fork <repo> --tag <tag>` | 바뀌지 않은 데이터를 공유하며 거의 즉시 만들어지는 포크. `--up`은 시작까지 수행 |
| `rdc repo promote <repo>:<tag>` | 검증된 포크를 프로덕션으로 승격 |
| `rdc repo resize <repo> --size <size>` | 중지된 리포지터리의 크기 조정. 실행 중인 리포지터리는 `repo expand`로 확장 |
| `rdc repo delete <repo>` | 리포지터리 삭제. 앱의 디스크는 최소 7일 동안 보관됩니다 |
| `rdc repo undelete <repo>` | 삭제된 앱 되살리기 |

## 백업의 정확한 파일 목록

`rdc backup browse --at`은 저장된 스냅샷에 있는 파일을 보여 줍니다. 부팅 시 자동으로 시작되지 않는 리포지터리의 경우 이 목록은 실행 중인 파일에서 읽어 오므로 스냅샷과 조금 다를 수 있습니다. 어느 경우든 복원되는 파일은 정확합니다. 정확 탐색은 목록을 정확하게 만듭니다. 기본적으로 꺼져 있으며 머신에 cryptsetup 2.7 이상이 필요합니다.

| 명령 | 설명 |
|---------|-------------|
| `rdc repo exact-browse enable <repo>` | 켭니다. 다음 마운트부터 적용됩니다. `--yes`는 확인 질문을 건너뜁니다 |
| `rdc repo exact-browse disable <repo>` | 끄고 키를 즉시 제거합니다. 리포지터리 대신 `-m <machine>`을 지정하면 머신 전체에 적용됩니다 |
| `rdc repo exact-browse status <repo>` | 설정을 표시합니다. `keyActive`는 키가 메모리에 있는지 알려 줍니다 |

리포지터리가 마운트되어 있는 동안 암호화 키의 두 번째 사본이 커널 메모리에 남습니다. 프로그램은 이를 읽을 수 없으며, 디스크에 기록되지도 않습니다. 머신의 root는 이를 사용해 리포지터리의 다른 사본을 열 수 있습니다. 커널이 `lockdown=confidentiality`로 실행되는 머신에서는 끈 상태로 두세요. 그런 머신에서는 root가 원래 갖지 못하는 권한을 root에게 주게 됩니다.

`disable` 후에는 `status`에 `keyActive`가 `no`로 표시되어야 합니다. 머신에서 `sudo keyctl search @u logon rediacc:vk:<guid>`를 실행해도 키가 발견되지 않습니다.

## 리포지터리별 시크릿

쓰기 전용의 배포 시점 자격 증명입니다. `get`은 값이 아니라 다이제스트를 돌려줍니다. 포크는 시크릿을 물려받지 않으므로 포크에 명시적으로 설정하세요. [리포지터리](/ko/docs/repositories-secrets)를 참고하세요.

| 명령 | 설명 |
|---------|-------------|
| `rdc repo secret set <repo> --key <KEY> --value - --current ""` | 시크릿 생성. 값은 표준 입력에서 읽음. `--mode env\|file`로 전달 방식 선택 |
| `rdc repo secret unset <repo> --key <KEY> --current -` | 시크릿 제거. 표준 입력으로 전달한 해당 값이 증명이 됨. 그다음 새 값을 설정하세요. `--rotate-secret`은 확인을 건너뛰며 감사됨 |
| `rdc repo secret list <repo>` | 이름과 전달 모드 |
| `rdc repo secret get <repo> --key <KEY>` | 다이제스트와 모드 |
| `rdc repo secret unset <repo> --key <KEY> --current -` | 시크릿 삭제 |

## 머신

| 명령 | 설명 |
|---------|-------------|
| `rdc machine add <machine> --ip <host> --user <user>` | 머신 등록 |
| `rdc machine setup <machine>` | 머신 프로비저닝 |
| `rdc machine status <machine>` | 전체 상태. `--system`, `--containers`, `--repositories`, `--services`, `--network`, `--block-devices`를 더해 좁힘 |
| `rdc machine prune <machine>` | 고아 리소스 제거. `--dry-run`은 미리 보기 |
| `rdc machine deprovision <machine>` | 클라우드로 프로비저닝한 머신 삭제 |

## 터미널, 컨테이너, 동기화

| 명령 | 설명 |
|---------|-------------|
| `rdc term connect <machine\|repo>` | 머신 또는 리포지터리 안의 셸 |
| `rdc term connect <repo> -c "<command>"` | 명령 하나를 실행하고 종료 |
| `rdc repo sync upload <repo> --local <paths...>` | 파일이나 디렉터리 업로드 |
| `rdc repo sync download <repo> --local <dir>` | 디렉터리 다운로드 |
| `rdc repo logs <repo> -c <container> --follow` | 컨테이너 로그 스트리밍 |
| `rdc repo exec <repo> -c <container> -- <command>` | 컨테이너에서 명령 실행. 셸은 `-i` |
| `rdc repo tunnel <repo> -c <container> --port <port>` | 컨테이너 포트 포워딩 |
| `rdc vscode connect <repo>` | 원격 SSH 세션. `--browser`는 브라우저에서 편집기를 제공 |

## 구성

| 명령 | 설명 |
|---------|-------------|
| `rdc config init <name>` | 이름 있는 구성 생성 |
| `rdc config list` | 구성 나열. `show`와 `current`로 확인 |
| `rdc --config <name> <command>` | 이름 있는 구성으로 실행 |
| `rdc doctor` | 도구 체인과 설정 점검 |

## 피드백

| 명령 | 설명 |
|---------|-------------|
| `rdc feedback report --last` | 가장 최근 실패한 명령의 보고서 미리 보기. `--yes`는 전송 |
| `rdc feedback list` | 보고서 추적 |

## 관련 문서

- [백업 치트 시트](/ko/docs/rdc-cheat-sheet-backup)
- [CLI 레퍼런스](/ko/docs/cli-application)
- [도구](/ko/docs/tools)
- [문제 해결](/ko/docs/troubleshooting)
