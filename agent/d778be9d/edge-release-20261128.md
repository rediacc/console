# Edge Workers release of 1121-1, 2026-11-28 (operator answer ASKED:2026-11-28T03:20Z)

Command: `RELEASE_ASKED=ASKED:2026-11-28T03:20Z npm run release:local -- --channel edge --workers-only --branch-release --regions eu,us,asia`, rc 0, from pushed head b1a15af0-era 1121-1 (records under `release-records/v4.0.1/edge/branch-1121-1.db888ade/`, run record `release-records/v4.0.1/edge/run-20261128T071259Z-d921d960.json`). Every deploy, smoke and record step rc 0; verify-endpoints rc 0.

| Region | Worker | Before (rollback target) | After |
|---|---|---|---|
| global | www | 9ae4e478-36f5-44d2-9061-936317cb9f2c | 1159ac52-a289-4119-8858-63bd42d0e186 |
| eu | signer | 5011830a-c5fd-4698-908d-81fd5ea3e504 | 6c7ec4b9-8697-45a2-be39-87c203a6f65d |
| us | signer | bb211a8b-a407-474e-b6ae-1976cbe2bcd5 | 7ab35d30-4584-4061-a52e-d88b1545f576 |
| asia | signer | 3c7d1806-255d-4994-82ec-5475c41122e8 | 0ae05cec-9aa1-498d-a280-6728a055c0c7 |
| eu | account | 9a8f9326-5cfb-46a6-8ccf-1a5fb0c900d9 | 67fe01bf-a85a-4379-a78a-956b049d8b35 |
| us | account | 34c7b4c8-8d47-47df-9b5f-5312bc0db00b | 02dba832-1ae9-488c-98b7-7cbc838efcbe |
| asia | account | 69a44ac3-0dc2-4a76-a0dc-74ded9d96f78 | 652d4cdf-8471-4544-9a7c-8823d5bfff52 |
| eu | proxy | 0fb278e9-39ab-4a03-a77d-87f597bf6e3e | 157e57df-9acc-4080-a241-99ccef341d37 |
| us | proxy | 08690835-138a-4e34-b2ba-2984d5634faf | 20d3f151-64cb-4d28-b35d-51d0fe75ef22 |
| asia | proxy | 3abe652a-5169-4055-9c6b-3724e35fe04c | 2f0319d2-368e-4271-b1e5-b6baa18afa31 |

D1 Time Travel bookmarks taken before the migrations:

- account-eu `00000ba1-00000012-00005131-7cc526b116433e250b3336a7fedcf1a7`
- account-us `00000243-00000000-00005131-6e31737be96baa8b573f754f0e5304e9`
- account-asia `00000252-00000000-00005131-29443559e59e311d544489c8e0c77d60`

Rollback (operator-run; the guard refuses `wrangler rollback` from agent Bash): `cd workers/<account|proxy> && npx --no-install wrangler rollback <before id> --config wrangler.<region>.toml`; signer `--config workers/signer/.generated/wrangler.<region>.toml`; www `cd workers/www && npx --no-install wrangler rollback 9ae4e478-36f5-44d2-9061-936317cb9f2c --config wrangler.toml` (from deploy-record-www-stable-global.json); D1 `cd workers/account && npx --no-install wrangler d1 time-travel restore account-<region> --bookmark=<bookmark> --config wrangler.<region>.toml`. Console executor enabled per region after the proxy smoke (executor-enable-* rc 0); its rollback is `wrangler secret delete EXECUTOR_MODE` on the account Worker.

## Recovery releases (the account API 500 fix, account 19e01bd2)

The 07:13Z release served 500 on every /account/api/v1 route in eu, us and asia (forensicsStoreFromEnv counted the plain bucket variable; fixed in account 19e01bd2). Operator answer: fix forward, no rollback.

- Run 7 (`release-records/v4.0.1/edge/...`, D1 bookmarks before: account-eu `00000c19-00000000-00005131-4de2844135906c3133a2bd8436894fd1`, account-us `000002bb-00000000-00005131-b48ae27397d76d28363137933995bc2a`, account-asia `000002ca-00000000-00005131-d46847907f4fee0d59068bf1eda9ecef`) deployed eu (account-eu `073f268d-253d-46eb-9353-dd36bdda681a`) and stopped on a false portal-smoke alarm: the smoke read 4 MB of a 5.46 MB bundle and missed its Turnstile key (fixed b8dd2a07fb). eu recovered.
- Run 8 (`release-records/v4.0.1/edge/run-20261128T165359Z-277ee3c6.json`), every step rc 0: health 200 and the portal captcha check GREEN in eu, us and asia.

| Region | Worker | Before (rollback target) | After |
|---|---|---|---|
| global | www | 10cedd32-052a-4e9c-b676-6f4782221ea7 | d58cf156-af62-499a-b11f-624ff23c5c77 |
| eu | signer | 2be1d2b7-2c4e-4d94-89bf-a1a0b3ef6679 | 1e2c83cb-b9c0-489d-bf15-f003f0fe7c9d |
| us | signer | 8046ef27-a969-40c5-ba2b-baaf6c6efacf | 3bb905e3-3057-4500-9b9c-ec5a74fbf75f |
| asia | signer | 361b4103-0f54-4c95-aae2-cfb4f31031fe | 8e294fbd-021e-455c-8e6b-0bc99f556cf2 |
| eu | account | f3baadc3-9e08-4588-acc1-dc49f2d133a5 | 07a31ed5-bcc4-4ca8-b7d6-bef804830795 |
| us | account | a8c5cf5d-85e5-4a8e-85b2-db964b685fcc | fcda9fd9-3b60-4345-b22e-703a053e9c20 |
| asia | account | 0501dc72-a32b-441c-ae25-7b622258aec9 | 96d73e3e-1999-4466-b388-299fa41c0240 |
| eu | proxy | 157e57df-9acc-4080-a241-99ccef341d37 | fd45b05c-c075-4065-a076-3d4f20b1d1f2 |
| us | proxy | 20d3f151-64cb-4d28-b35d-51d0fe75ef22 | b5dbbb65-fa78-442e-93e2-1a3d99b392d7 |
| asia | proxy | 2f0319d2-368e-4271-b1e5-b6baa18afa31 | edab1f8f-f4ef-40b9-b2c9-97dfd8c718a3 |

(corrected 2026-11-29) The www rollback target differs per release: `9ae4e478-36f5-44d2-9061-936317cb9f2c` (rollback command above) is the version before the first 2026-11-28 release and its After is `1159ac52-a289-4119-8858-63bd42d0e186`; run 8's table lists `10cedd32-052a-4e9c-b676-6f4782221ea7`, the www version live immediately before run 8, so a rollback of run 8 uses `10cedd32-052a-4e9c-b676-6f4782221ea7` (`wrangler rollback 10cedd32-052a-4e9c-b676-6f4782221ea7 --config wrangler.toml` from workers/www) and each other Before id in the run 8 table, while the rollback line above applies only to the first release.

D1 Time Travel bookmarks taken before run 8's migrations: account-eu `00000c21-00000000-00005131-50851c5a3052ba0a69bbe96ed8554867`, account-us `000002c2-00000000-00005131-fb5bdb4c50a3a8b03bc13fee1b7a0a57`, account-asia `000002d1-00000000-00005131-44e713e52476dee069846fff49f6a12e`. Rollback commands follow the pattern above (operator-run).
