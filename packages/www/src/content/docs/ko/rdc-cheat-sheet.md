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
sourceHash: "8ad1b19a5069fd5c"
sourceCommit: "fd01ba8641972ab26953f275fafdf99881fecf2c"
---

# RDC CLI 치트 시트

모든 배포에서 나오는 명령을 작업별로 묶었습니다. 리포지터리는 ref로 지정합니다. `name`, 포크는 `name:tag`, 선택적으로 `name@machine`입니다. 백업과 마이그레이션 명령은 [백업 치트 시트](/en/docs/rdc-cheat-sheet-backup)에 있습니다. 모든 옵션은 명령에 `--help`를 붙여 확인하세요.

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
| `rdc repo delete <repo>` | 리포지터리 삭제 |

## 리포지터리별 시크릿

쓰기 전용의 배포 시점 자격 증명입니다. `get`은 값이 아니라 다이제스트를 돌려줍니다. 포크는 시크릿을 물려받지 않으므로 포크에 명시적으로 설정하세요. [리포지터리](/en/docs/repositories-secrets)를 참고하세요.

| 명령 | 설명 |
|---------|-------------|
| `rdc repo secret set <repo> --key <KEY> --value - --current ""` | 시크릿 생성. 값은 표준 입력에서 읽음. `--mode env\|file`로 전달 방식 선택 |
| `rdc repo secret unset <repo> --key <KEY> --current -` | 시크릿 제거. 표준 입력으로 전달한 해당 값이 증명이 됨. 그다음 새 값을 설정하세요. `--rotate-secret`은 확인을 건너뛰며 감사됨 |
| `rdc repo secret list <repo>` | 이름과 전달 모드 |
| `rdc repo secret get <repo> --key <KEY>` | 다이제스트와 모드 |
| `rdc repo secret unset <repo> --key <KEY> --current <prev>` | 시크릿 삭제 |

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

- [백업 치트 시트](/en/docs/rdc-cheat-sheet-backup)
- [CLI 레퍼런스](/en/docs/cli-application)
- [도구](/en/docs/tools)
- [문제 해결](/en/docs/troubleshooting)
