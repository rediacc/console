---
title: "문제 해결"
description: "SSH, 설정, 리포지터리, 서비스, Docker, 터미널의 흔한 문제 해결과 지원 팀에 문의하는 방법."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: ko
sourceHash: "872f870150eec9b2"
sourceCommit: "79992ed9c5402e9ca4182f9e7c3652c1d3f7b50d"
---

# 문제 해결

대부분의 문제는 몇 군데에서 나타납니다. SSH 연결, 머신 설정, 리포지터리의 서비스, 또는 Docker 데몬입니다. CLI, Rediacc 에이전트, Docker, 활성 구성을 점검하고 `0`, `1`(경고), `2`(오류)로 종료하는 `rdc doctor`부터 시작하세요.

## SSH 연결 실패

1. `rdc term connect server-1 -c "hostname"`으로 연결을 시험합니다. DNS, SSH 포트, 키 인증을 한 번에 확인합니다.
2. `rdc machine list`로 주소, 사용자, 포트를 확인합니다.
3. CLI 문제와 네트워크 문제를 가르기 위해 `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50`으로 직접 연결합니다.
4. `rdc machine scan-keys server-1`로 호스트 키를 갱신합니다.

## 호스트 키 불일치

서버를 다시 설치했거나 SSH 키가 바뀌면 "host key verification failed"가 나옵니다. 새 키를 가져오면 구성이 갱신됩니다.

```bash
rdc machine scan-keys server-1
```

## 머신 설정 실패

- SSH 사용자에게는 암호 없는 `sudo`가 필요합니다.
- 서버에 여유 디스크 공간이 필요합니다.
- 자세한 출력을 보려면 `--debug`로 다시 실행하세요: `rdc machine setup server-1 --debug`.

배포판별 원인(SELinux, AppArmor, 패키지 관리자, 누락된 커널 모듈)은 [문제 해결: 배포판](/en/docs/troubleshooting-distributions)에 있습니다.

## 리포지터리 생성 실패

- 머신 설정이 끝나서 데이터스토어가 있는지 확인하세요.
- 여유 디스크 공간을 확인하세요.
- Rediacc 에이전트가 없다면 설정을 다시 실행해 설치하세요.

## 서비스가 시작되지 않음

1. Rediaccfile이 유효한 Bash인지 확인하세요.
2. `docker compose`가 아니라 `renet compose --`를 호출하는지 확인하세요([서비스](/en/docs/services)).
3. 이미지를 받을 수 있는지 확인하세요. 예: `up()`에서 `renet compose -- pull`.
4. 컨테이너 로그를 읽으세요.

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## 권한 거부

- 리포지터리 작업은 서버에서 `sudo`로 실행되므로 SSH 사용자가 이를 사용할 수 있어야 합니다.
- 데이터스토어 디렉터리의 권한을 확인하세요.

## Docker 문제

리포지터리가 아니라 호스트의 Docker에 있는 컨테이너, `docker run` 안의 네트워크 없음, Rediacc 에이전트 업그레이드 후 실패하는 데몬은 [문제 해결: Docker](/en/docs/troubleshooting-docker)에서 다룹니다.

## VS Code 권한 오류

`rdc vscode connect`에서 `scp: ... Permission denied` 같은 오류는 이전 Rediacc 에이전트 버전의 세션이 남긴 파일 때문에 생깁니다. 현재 버전은 연결할 때 소유권을 바로잡습니다. 오류가 계속되면 [리포지터리 데몬을 재시작](/ko/docs/troubleshooting-docker)하고 다시 연결하세요.

## 터미널이 열리지 않음

- `rdc term connect server-1 -c "ls -la"`로 명령을 인라인으로 실행하세요.
- 별도의 터미널 창을 강제하려면 `--external`을 추가하세요.
- Linux에서는 `gnome-terminal`, `xterm` 또는 다른 터미널 에뮬레이터를 설치하세요.

## 지원 팀에 문의

이런 해결책으로도 해결되지 않으면 포털의 지원 페이지(`/account/support`)가 Rediacc 팀에 메시지를 보냅니다. 48시간 안에 답변을 받을 수 있습니다.

1. `rdc doctor`를 실행하고 출력을 보관합니다.
2. 제목을 고릅니다. General Inquiry, Technical Support, Partnership, Disaster Recovery, Other.
3. 명령, 오류 텍스트, 관련된 머신과 함께 문제를 설명합니다.
4. **Send Message**를 선택합니다.

## 관련 문서

- [모니터링](/en/docs/monitoring)
- [문제 해결: Docker](/en/docs/troubleshooting-docker)
- [서비스](/en/docs/services)
- [요구 사항](/en/docs/requirements)
