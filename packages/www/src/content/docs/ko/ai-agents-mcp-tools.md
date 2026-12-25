---
title: MCP 도구 레퍼런스
description: Rediacc MCP 서버가 제공하는 모든 도구와 설명, 파괴적 여부, 에이전트 대화 예시.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 35
language: ko
sourceHash: "ca091fde68276390"
sourceCommit: "e559ddf915dd0eb36629186214122d3e12fd39c4"
---

두 MCP 서버는 하나의 레지스트리에서 도구를 가져옵니다. 원격 서버는 로컬 전용 도구를 제외한 모든 도구를 제공하고, 로컬 서버는 모두 제공합니다. 파괴적인 도구는 데이터를 바꾸거나 삭제합니다. 그랜드 리포지토리에서 로컬 서버는 먼저 사람에게 확인을 요청합니다. 원격 서버는 이 기능이 켜져 있으면 포털에서 사람의 승인을 요청하고, 그렇지 않으면 사람이 실행할 명령을 알려 줍니다. 읽기 전용 권한 부여는 파괴적인 도구를 아예 숨깁니다.

## 대화 예시

- **머신 점검.** "프로덕션 머신의 상태가 어때?" 에이전트가 `machine_status`를 호출해 연결 정보, 컨테이너, 서비스, 리포지토리, 리소스 사용량을 가져옵니다.
- **배포.** "스테이징 머신에 gitlab을 배포해 줘." 에이전트가 리포지토리와 머신 이름으로 `repo_up`을 호출합니다.
- **긴 작업 따라가기.** "어젯밤의 nextcloud 백업을 복원해 줘." 에이전트가 `backup_restore`를 호출한 뒤, 작업이 끝날 때까지 `job_wait`(호출당 최대 50초)와 `job_logs`를 호출합니다.
- **디버깅.** "nextcloud 리포지토리가 느려." 에이전트가 `machine_health`, `machine_containers`, `repo_logs`를 호출한 뒤 해결책을 제안합니다.

## 원격과 로컬 도구

<!-- >>> translated-table: mcp-tools -->

| Tool | 파괴적 | 설명 |
|---|---|---|
| `advisory_check` | 아니요 | 지정한 리포지토리(지정하지 않으면 구성의 모든 리포지토리)에서 실행 중인 모든 컨테이너에 대해 권고의 프로브 사양을 실행하고, 컨테이너마다 판정 하나를 출력합니다: exposed, vulnerable-unreachable, unaffected, unknown. |
| `advisory_list` | 아니요 | 계정 서버의 서명된 피드와 rdc advisory import로 가져온 피드 파일의 선별된 권고를 나열합니다. |
| `advisory_show` | 아니요 | 선별된 권고 하나를 표시합니다: 심각도, KEV 플래그, 소스 id, 구성 요소, 프로브 사양, 게시 정보. |
| `backup_browse` | 아니요 | 리포지토리에 들어 있는 파일을 나열합니다. |
| `backup_cancel` | 아니요 | 원격 머신에서 실행 중인 백업을 취소합니다. |
| `backup_check` | 아니요 | 파일 하나를 복원해서 저장된 스냅샷이 암호로 열리는지 증명합니다 |
| `backup_immutability_show` | 아니요 | 적용 중인 지연 삭제 기간을 표시합니다 |
| `backup_list` | 아니요 | 머신의 백업 산출물을 나열합니다. |
| `backup_manifests` | 아니요 | 서버에 기록된 백업 스냅샷 매니페스트를 나열합니다 |
| `backup_reconcile` | 예 | 리포지토리의 저장 바이트 원장을 저장소가 보유한 값으로 재설정합니다(백업 데이터를 삭제하지는 않음) |
| `backup_repair` | 예 | 저장소가 잃었거나 잘못 보유한 백업 데이터를 이 머신의 사본에서 다시 업로드합니다 |
| `backup_restore` | 예 | 백업 산출물을 실행 가능한 리포지토리로 바꿉니다. |
| `backup_retention` | 아니요 | 서버가 적용 중인 스냅샷 보존 정책을 표시합니다. |
| `backup_retention_preview` | 아니요 | 다음 정리에서 삭제될 스냅샷과 확보될 공간을 표시합니다. |
| `backup_run` | 아니요 | 지금 백업을 실행합니다. |
| `backup_snapshot` | 아니요 | 백업 스냅샷을 업로드합니다: 처음에는 전체, 이후에는 바뀐 부분만. |
| `backup_status` | 아니요 | 원격 머신의 백업 상태와 타이머 상태를 표시합니다. |
| `backup_strategy_list` | 아니요 | 모든 백업 전략을 나열합니다 |
| `backup_strategy_show` | 아니요 | 백업 전략의 세부 정보를 표시합니다 |
| `backup_toc-key_sync` | 예 | 리포지토리의 목록 키를 머신에 설치하거나, 다른 키를 교체합니다 |
| `backup_undelete` | 아니요 | 적용되기 전에 지연된 스냅샷 삭제를 취소합니다 |
| `backup_usage` | 아니요 | 백업 스토리지 할당량, 저장된 바이트, 리포지토리별 사용량을 표시합니다 |
| `backup_verify` | 아니요 | 리포지토리의 백업 앵커를 백업 저장소와 대조해 검증합니다. |
| `cluster_snapshot_list` | 아니요 | 클러스터의 그룹 스냅샷을 나열합니다. |
| `cluster_status` | 아니요 | 모든 클러스터를 나열하거나, 클러스터 이름을 주면 그 클러스터의 전체 구성을 표시합니다. |
| `config_access_list` | 아니요 | 구성의 접근 키를 나열합니다 |
| `config_prune` | 예 | ~/.config/rediacc/&lt;config&gt;.json의 로컬 구성 파일에서 불필요한 항목을 제거합니다. |
| `config_reconcile` | 아니요 | 머신이 보고하는 내용으로 로컬 상태 영역을 다시 만듭니다. |
| `config_show` | 아니요 | 현재 구성 세부 정보를 표시합니다 |
| `datastore_list` | 아니요 | 이름 있는 데이터스토어, 연결된 위치, 담고 있는 것을 나열합니다. |
| `datastore_snapshot_list` | 아니요 | 데이터스토어의 스냅샷을 나열합니다. |
| `datastore_status` | 아니요 | 데이터스토어 하나를 표시합니다: 백엔드, 연결, 사용량, 리포지토리, 스냅샷. |
| `feedback_list` | 아니요 | 이 머신에서 볼 수 있는 피드백 보고서를 나열합니다: id, 짧은 핑거프린트, 상태, 날짜. |
| `feedback_report` | 아니요 | 가장 최근 실패한 명령(--last), 기록된 명령(--command &lt;n&gt;), 또는 메시지만으로 보고서를 만들고, 전송될 내용을 정확히 출력한 뒤, 확인 후 전송합니다. |
| `feedback_show` | 아니요 | id(또는 고유한 접두사)로 피드백 보고서 하나를 상태, 발생 횟수, 날짜와 함께 표시합니다. |
| `incident_status` | 아니요 | 조직의 인시던트를 나열하거나, 하나를 범위, 기간, 머신 단계, 조기 경보, 통지, 최종 보고서 기한 시계와 함께 표시합니다. |
| `job_cancel` | 예 | 실행 중인 분리된 작업을 취소합니다 |
| `job_dismiss` | 예 | 작업 티켓을 로컬에서 포기합니다: 처리해야 할 단계는 버려지고 티켓은 더 이상 표시되지 않습니다. |
| `job_gc` | 예 | 끝난 작업과 그 로그를 제거합니다 |
| `job_list` | 아니요 | 머신의 분리된 작업을 최신순으로 나열합니다 |
| `job_logs` | 아니요 | 분리된 작업의 이벤트 로그를 재생하거나 따라갑니다 |
| `job_status` | 아니요 | 분리된 작업의 상태를 표시합니다 |
| `job_wait` | 아니요 | 작업이 끝날 때까지 최대 50초 기다립니다. |
| `legal_credits` | 아니요 | rdc와 함께 제공되는 서드파티 구성 요소를 버전, 라이선스, 소스 아카이브 URL과 함께 표시합니다. |
| `legal_terms` | 아니요 | CLI 언어로 된 법률 문서 링크와 구속력 있는 영어 링크, 체크섬과 아카이브 URL이 있는 현재 서비스 약관 버전, 기록된 동의(로그인했다면 계정 서버, 익명이면 이 구성), 계약 당사자를 출력합니다. |
| `machine_access_show` | 아니요 | 머신에 묶인 접근 키와 각각이 그곳에서 해석되는 범위를 표시합니다 |
| `machine_add` | 아니요 | SSH로 접근할 수 있는 기존 머신을 등록합니다. |
| `machine_containers` | 아니요 | 머신의 Docker 컨테이너를 나열합니다. |
| `machine_converge` | 예 | 이전 런타임 레이아웃으로 아직 실행 중인 모든 리포지토리 데몬을 한 번에 리포지토리 하나씩 재시작해 현재 레이아웃으로 옮깁니다. |
| `machine_deprovision` | 예 | 클라우드로 프로비저닝한 머신을 삭제하고 구성에서 제거합니다 |
| `machine_gpu_list` | 아니요 | 머신에서 감지된 GPU, 사양이 정의한 CDI 디바이스 이름, 각 디바이스가 부여된 리포지토리를 나열합니다. |
| `machine_health` | 아니요 | CI/CD 파이프라인을 위해 머신 상태를 점검합니다. |
| `machine_infra_show` | 아니요 | 머신의 인프라 구성(기본 도메인, 공인 IP, 포트), 공유 TLS 설정(인증서 이메일, CF DNS 토큰), Cloudflare 영역 ID를 표시합니다 |
| `machine_infra_tls_status` | 아니요 | 캐시된 인증서 목록을 표시합니다 |
| `machine_list` | 아니요 | 머신을 나열합니다 |
| `machine_provision` | 예 | OpenTofu로 클라우드 공급자에 새 머신을 프로비저닝합니다. |
| `machine_prune` | 예 | 머신에서 고아가 된 데이터스토어 리소스와 오래된 스냅샷을 제거합니다. |
| `machine_remove` | 예 | 구성에서 머신을 제거합니다. |
| `machine_repos` | 아니요 | 머신에 배포된 리포지토리를 나열합니다. |
| `machine_restart-services` | 예 | 교체된 버전을 아직 실행하는 머신의 Rediacc 서비스를 한 번에 하나씩, 다음으로 넘어가기 전에 각각 새 버전으로 실행 중인지 확인하며 다시 시작합니다. |
| `machine_scan-keys` | 아니요 | 머신의 SSH 호스트 키를 로컬 구성에 기록합니다. |
| `machine_services` | 아니요 | 머신의 Rediacc 관리 서비스를 나열합니다(이름, 상태, 하위 상태, 재시작 횟수, 메모리, 이름으로 해석된 리포지토리와 repository_guid의 원본) |
| `machine_setup` | 아니요 | 머신 온보딩을 마칩니다: Rediacc 서버 에이전트를 설치하고 리포지토리를 호스팅할 준비를 합니다. |
| `machine_status` | 아니요 | 머신의 연결 정보(ip, user, port, datastore), 시스템 정보, 컨테이너(이름으로 해석된 리포지토리와 repository_guid의 원본, 도메인, autoRoute), 서비스(이름으로 해석된 리포지토리), 리포지토리(GUID에서 해석된 이름과 guid의 원본), 리소스 사용량을 가져옵니다. |
| `provider_add` | 아니요 | 클라우드 공급자를 추가합니다 |
| `provider_list` | 아니요 | 머신 프로비저닝용으로 구성된 클라우드 공급자를 나열합니다 |
| `provider_remove` | 예 | 클라우드 공급자 구성을 제거합니다 |
| `repo_admin_fsck` | 아니요 | 구성 ref(브랜치/HEAD)를 머신에 있는 객체와 대조해 검증하고, 끊어진 ref와 고아 커밋을 보고합니다. |
| `repo_cat` | 아니요 | 리포지토리 안 파일의 제한된 구간을 표준 출력으로 읽습니다(진단은 stderr로 감). |
| `repo_checkout` | 예 | 불변 커밋(또는 브랜치 끝)을 새 쓰기 가능한 작업 포크로 즉시 복제하고 HEAD가 그것을 가리키게 합니다. |
| `repo_commit` | 예 | 마운트된 작업 포크를 새 불변 커밋으로 고정합니다(Git 방식). |
| `repo_create` | 예 | 새 리포지토리를 만듭니다. |
| `repo_delete` | 예 | 리포지토리와 그 데이터를 삭제합니다. |
| `repo_diff` | 아니요 | 포크된 두 리포지토리 사이의 Git 스타일 파일 단위 diff. |
| `repo_down` | 예 | 리포지토리의 Docker 컨테이너를 중지합니다(Rediaccfile의 down을 실행). |
| `repo_exec` | 예 | 리포지토리 컨테이너 안에서 명령을 실행합니다. |
| `repo_flows` | 아니요 | 시간 구간 동안 리포지토리에 기록된 네트워크 플로를 나열합니다: 시각, 프로세스, 목적지, 송신 및 수신 바이트, 알려진 경우 목적지의 ASN과 국가. |
| `repo_fork` | 예 | 새 GUID와 자체 네트워크를 가진, 거의 즉시 만들어지는 리포지토리의 포크(완전히 독립된 복사본)를 만듭니다. |
| `repo_gc` | 예 | 도달 가능성 가비지 컬렉션: 어떤 브랜치/HEAD도 닿지 않는, 머신의 불변 커밋 객체를 삭제합니다. |
| `repo_health` | 아니요 | 리포지토리 Rediaccfile의 health() 점검을 실행하고 0(정상), 1(경고), 2(오류)로 종료합니다. |
| `repo_list` | 아니요 | 머신의 리포지토리를 나열합니다. |
| `repo_log` | 아니요 | 'rdc repo commit'이 기록한 부모 체인을 따라가며 작업 포크의 현재 커밋(또는 커밋 참조)에서 도달할 수 있는 커밋 이력을 출력합니다. |
| `repo_logs` | 아니요 | 리포지토리 컨테이너의 애플리케이션 로그를 표시합니다. |
| `repo_merge` | 예 | 소스 커밋/포크를 대상 작업 포크에 수명 주기를 지키며 안전하게 병합합니다. |
| `repo_migrate` | 예 | 최소한의 다운타임으로 리포지토리를 다른 머신으로 옮깁니다: 두 단계 복사(실행 중 대량 동기화, 그다음 짧은 정지와 델타 동기화, 대상에서 시작)와 DNS 전환. |
| `repo_opens` | 아니요 | 시간 구간 동안 리포지토리에 기록된 파일 열기를 나열합니다: 시각, 프로세스, 경로. 민감한 경로는 표시됩니다. |
| `repo_pull` | 예 | 다른 머신에서 리포지토리를 풀합니다. |
| `repo_push` | 예 | 리포지토리 백업을 스토리지나 다른 머신으로 직접 푸시합니다. |
| `repo_replicate` | 아니요 | 리포지토리의 읽기 복제본을 프로비저닝합니다. |
| `repo_replicate_remove` | 예 | 복제본 집합을 제거합니다: 생성된 k8s 객체(레이블 범위)를 삭제하고, 포크 데이터스토어를 폐기하고, 스냅샷을 버리고, 상태를 잊습니다. |
| `repo_replicate_status` | 아니요 | 관리되는 복제본 집합을 표시합니다: 복제본, 호스팅 노드, 포크 데이터스토어, 스냅샷, 갱신 시각. |
| `repo_secret_get` | 아니요 | 시크릿의 SHA-256 다이제스트를 표시합니다. |
| `repo_secret_list` | 아니요 | 시크릿 키와 모드를 나열합니다(값도 다이제스트도 절대 표시하지 않음). |
| `repo_status` | 아니요 | 리포지토리 상태를 가져옵니다(마운트 상태, Docker 데몬 실행 여부, 컨테이너 수, 디스크 사용량). |
| `repo_trim` | 아니요 | 마운트된 리포지토리에서 데이터스토어 풀 공간을 회수합니다(온라인, 다운타임 없음). |
| `repo_up` | 예 | 리포지토리를 배포하거나 업데이트합니다(Rediaccfile의 up() 단계를 실행하고 컨테이너를 시작). |

<!-- <<< translated-table -->

## 로컬 전용 도구

이 도구들은 호출자 자신의 디스크를 읽으므로 `rdc mcp serve`만 제공합니다.

<!-- >>> translated-table: mcp-tools-local -->

| Tool | 파괴적 | 설명 |
|---|---|---|
| `cluster_kubeconfig` | 아니요 | SSH로 클러스터 컨트롤 노드에서 kubeconfig를 가져와 kubectl용으로 로컬(0600)에 캐시합니다. |
| `config_audit_log` | 아니요 | 이 구성을 통해 이루어진 변경의 감사 로그를 읽습니다. |
| `config_audit_verify` | 아니요 | 감사 로그의 해시 체인이 변조되지 않았는지 검증합니다. |
| `config_current` | 아니요 | 활성 구성을 표시합니다: 이름, 파일, 확인된 서버와 채널, 토큰 상태 |
| `config_list` | 아니요 | 모든 구성 파일을 나열합니다 |
| `forensics_verify` | 아니요 | 증거 디렉터리(rdc incident export 디렉터리)의 감사 일별 파일 해시 체인과 서명된 포렌식 배치 체인을 다시 계산하고 모든 공백과 편집을 나열합니다. |
| `incident_export` | 아니요 | 인시던트의 기간을 디렉터리에 기록합니다: 시계가 있는 인시던트 기록, 병합된 타임라인, 송신 바이트 집계, 원시 체인 매니페스트, 그 매니페스트에 나열된 키 아래의 원시 파일. |
| `server_status` | 아니요 | 설치된 서버의 상태, 티어, 인증서, 이미지를 표시합니다 |
| `version` | 아니요 | CLI 버전, 플랫폼, 업데이트 채널, 활성 라이선스를 출력합니다: 로그인했다면 요금제, 로그인하지 않았다면 "anonymous (FREE per repository)", 계정 서버에 닿을 수 없으면 "unknown (server unreachable)". |

<!-- <<< translated-table -->

## 관련 문서

- [MCP 서버 설정](/en/docs/ai-agents-mcp)
- [원격 MCP 서버](/en/docs/ai-agents-mcp-remote)
- [AI 에이전트 안전](/en/docs/ai-agents-safety)
