---
title: 작업, 티켓, 폴링
description: 머신 플레인 명령이 작업으로 실행되는 방식, 클라이언트가 다시 연결하는 방식, 후속 단계에 일어나는 일
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: ko
sourceHash: "5d54f2b562339fb8"
sourceCommit: "6f53ade754bc4d862d71534073d628924fd4a04f"
---

# 작업, 티켓, 폴링

모든 머신 플레인 명령은 머신에서 작업으로 실행됩니다. 연결이 끊겨도 작업이 멈추는 일은 없으며, 어떤 클라이언트든 작업 id로 다시 이어받을 수 있습니다. 실행 모델은 [프록시와 실행기](/ko/docs/proxy-and-executor)를 참고하세요.

## 연결 창

실행기는 작업의 이벤트를 최대 20초 동안 스트리밍하며, 조용한 동안에는 10초마다 하트비트를 보냅니다.

- 창 안에서 끝나는 작업은 같은 요청에서 결과를 돌려줍니다.
- 더 긴 작업은 머신과 겹치는 작업을 알리는 줄 다음에 작업 id와 함께 `state: running`을 돌려줍니다.

그러면 클라이언트는 마지막으로 본 줄 이후의 이벤트를 폴링하며, 빈 응답 사이에는 간격을 늘리고, 작업을 취소할 수 있습니다. 두 호출 모두 작업을 시작한 명령과 같은 정책을 적용합니다.

## CLI에서 작업 관리

각 호출은 CLI의 구성 디렉터리에 티켓을 기록합니다.

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

`job wait`는 작업의 종료 코드로 종료합니다. 작업은 성공했지만 후속 단계가 실패했거나 아직 대기 중이면 명령은 1로 종료합니다. follow 중에 Ctrl-C를 누르면 취소하지 않고 분리됩니다.

## 후속 단계

구성에 결과를 기록하거나 목록을 출력하는 것처럼 작업 뒤에 이어지는 일은 티켓과 머신에 기록되는 **단계**입니다. 단계는 작업이 끝난 것을 가장 먼저 본 곳에서 한 번 실행됩니다. 명령 자체, `rdc job wait`, 다음 명령이 출력하는 안내, 또는 실행기의 폴링입니다.

- 성공 단계는 작업이 성공했을 때만 실행됩니다. 롤백 같은 실패 단계는 작업이 실패하거나 취소되었을 때만 실행됩니다.
- 연결 창 안에서 끝나는 작업은 클라이언트의 연결이 끊겨도 단계를 완료합니다.
- 단계는 작업을 시작한 구성에서만 실행됩니다. 다른 구성은 `N steps pending for config <name>`을 표시합니다.
- 다음 명령의 안내는 대화형 텍스트 실행에서만 최대 20초 동안 대기 중인 단계를 실행합니다. `-o json`, `-q`, MCP에서는 아무것도 실행하지 않고 stderr에 `steps pending: rdc job wait <id>`를 출력합니다.
- 해당 명령이 끝난 뒤에 실행되는 단계는 대상으로 삼았던 것이 그 사이에 바뀌었으면 아무것도 하지 않습니다. 무언가를 영구적으로 삭제하기 전에는 터미널의 사람에게 묻습니다. 대답할 수 있는 사람이 없으면 삭제하지 않고 실행할 명령을 알려 줍니다.
- 단계가 기다리는 동안 서비스는 계속 실행되지만, DNS 이름, 인증서 동기화, `repo up` 뒤의 URL 목록, 포크, 마이그레이션, 복원의 백업 일정, 다음 푸시를 위한 베이스 레코드는 지연됩니다. `rdc job list`는 `steps pending`을 표시합니다.

## 겹치는 작업

같은 리포지터리나 머신에서 실행 중인 작업과 겹치는 시작은 그 작업에 연결하는 명령과 함께 경고를 출력합니다. 겹침 정책이 시작을 거부하면 명령은 15(`BUSY`)로 종료하고, 거부 메시지에는 겹치는 작업이 나열됩니다.

## 작업이 아닌 명령

대화형 명령(`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i`, `repo logs -f`), 클라이언트 측 전송(`repo sync upload`, `download`, `status`, `backup upload`, `download`), `job` 명령, `serve`, `cluster kubeconfig`, `machine access push`는 작업으로 실행되지 않습니다. `machine provision`과 `deprovision`의 로컬 OpenTofu 구간은 클라이언트에서 실행됩니다. 그 밖의 모든 머신 플레인 명령은 작업입니다.

## 보존

| 작업 | 보존 기간 |
|---|---|
| 끝난 읽기 전용 작업 | 1시간 |
| 그 밖의 끝난 작업 | 7일 |
| 처리되지 않은 단계가 있는 작업 | 7일 |
| 실행 중인 작업 | 수거되지 않음 |

스풀은 끝난 작업을 최대 2000개, 256MiB까지 오래된 것부터 보관하며, 처리되지 않은 단계가 있는 작업은 건너뜁니다. 수거는 작업이 시작될 때, 최대 한 시간에 한 번 실행됩니다.

## 관련 문서

- [프록시와 실행기](/ko/docs/proxy-and-executor)
- [웹 콘솔](/ko/docs/web-console)
- [접근과 머신 패스](/ko/docs/proxy-and-executor-access)
