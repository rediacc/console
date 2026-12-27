---
title: "Hub 운영"
description: "대시보드와 감사 로그로 Hub 환경을 모니터링하고, 방치된 사용자별 데이터를 정리합니다."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: ko
sourceHash: "8207245f4d8e46db"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hub 운영

이 페이지는 실행 중인 Hub의 운영 작업을 다룹니다. 대시보드, 감사 로그, 방치된 사용자 데이터 정리입니다. 설치는 [Hub](/ko/docs/hub)를 참고하세요.

## 대시보드

사용자마다 Hub 도메인의 `/_hub/dashboard`에 대시보드가 있습니다. 실행 중인 환경의 상태와 템플릿, 각 라우트로 가는 원클릭 링크, 유휴 타이머, 사용자별 디스크 사용량과 컨테이너 및 이미지 수가 표시됩니다. 통계는 약 30초마다 갱신됩니다.

## 감사 로그

사용자별 데몬에서 사용자가 일으킨 컨테이너 또는 이미지 이벤트(create, start, stop, destroy, kill, pull, push)는 모두 `/var/log/rediacc/hub/<user>.log`에 JSON 한 줄로 추가됩니다.

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

컨테이너가 제거되고 새 컨테이너가 만들어져도 로그는 이어집니다. 크기는 `logrotate`로 제한하세요.

```
/var/log/rediacc/hub/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
```

## 방치된 데이터 정리

오래 가동한 호스트에는 사용자별 데이터 루트가 쌓입니다. 데몬이 사라졌고 기준(기본 30일)보다 오래된 것을 먼저 미리 보고 나서 삭제하세요. 그 안의 이미지도 함께 삭제됩니다.

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

매일 실행하려면 cron 같은 호스트의 스케줄러로 두 번째 명령을 예약하세요. `--max-age`에는 `12h`, `30d`, `2w`처럼 시간, 일, 주 단위를 지정할 수 있지만 `0`은 지정할 수 없습니다.

## 사용자 환경 중지

[대시보드](#dashboard)에는 환경마다 **Stop** 버튼이 있습니다. 사용자는 자신의 환경을 직접 중지합니다. 관리자는 모든 환경을 볼 수 있고 각각을 중지할 수 있습니다. 중지하면 실행 중인 프로세스가 종료됩니다. 워크스페이스와 홈 폴더는 그대로 남지만, [임시 모드](/ko/docs/hub-configuration#ephemeral-mode)에서는 예외입니다.

관리자를 지정하려면 `hub/.env`의 `HUB_ADMIN_USERS`에 관리자의 사용자 이름을 쉼표로 구분해 설정하고, 머신에서 Hub를 다시 시작하세요.

```bash
sudo systemctl restart rediacc-hub
```

다시 시작해도 환경은 중지되지 않으며, 사용자는 로그인 상태를 유지합니다.

root는 로그인 없이 Hub가 있는 머신에서 작업할 수도 있습니다. Hub가 7112가 아닌 다른 포트에서 수신하면 `--port <port>`를 추가하세요.

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

공급자에서 사용자를 삭제하면 다음 로그인부터 적용됩니다. `signout`은 지금 바로 접근을 끝내고 열린 터미널을 닫지만, 환경은 `stop`을 실행하거나 유휴 시간 제한이 될 때까지 계속 실행됩니다. 중지하기 전에 사용자를 먼저 로그아웃시키세요. 로그인된 사용자의 다음 요청이 환경을 다시 시작하기 때문입니다.

`HUB_ADMIN_USERS`, 이 세 가지 명령, 그리고 일이나 주 단위의 `--max-age`를 사용하려면 4.0.1보다 새로운 Rediacc 에이전트가 필요합니다. `rdc machine setup <machine>`이 에이전트를 업데이트합니다.

## 관련 문서

- [Hub](/ko/docs/hub)
- [Hub 구성](/ko/docs/hub-configuration)
- [Hub OAuth](/ko/docs/hub-oauth)
- [백업 및 복원](/ko/docs/backup-restore)
