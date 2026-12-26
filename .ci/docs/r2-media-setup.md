# R2 Media Distribution Setup (tutorial/solution videos)

Mirrors `.ci/docs/r2-setup.md` (release binaries), but a **separate bucket and domain** — video assets are overwritten in place when a tutorial/solution is re-recorded, unlike release binaries which are write-once/immutable. Sharing the releases bucket's sentinel/write-once guards with mutable-in-place media would either trip those guards or require weakening them for an unrelated
use case.

## 1. R2 Bucket

- **Bucket name:** `media`
- **Region:** EEUR
- **Created:** 2026-07-01

## 2. Custom Domain

Domain: `media.rediacc.com` (not `videos.rediacc.com` — poster images/subtitles
live here too, `media` is the more durable name as scope grows).

Dashboard steps (or via API, see below):
1. Go to R2 → `media` → Settings
2. Under **Custom Domains**, click **Add**
3. Enter `media.rediacc.com`, click **Continue**
4. Confirm the CNAME record, click **Connect Domain**
5. Wait for status to change from "Initializing"/"pending" to "Active"

API equivalent (Global API Key or a token with R2 + Zone edit permissions):
```bash
curl -sS -X POST "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/r2/buckets/media/domains/custom" \
  -H "X-Auth-Email: $CF_EMAIL" -H "X-Auth-Key: $CF_GLOBAL_API_KEY" -H "Content-Type: application/json" \
  -d '{"domain": "media.rediacc.com", "zoneId": "9e802649c143c9cefd811d8fd671d31c", "enabled": true, "minTLS": "1.0"}'
```

## 3. R2 API Token (S3-compatible)

Dashboard steps:
1. Go to R2 → **Manage R2 API Tokens** → **Create API Token**
2. Token name: `ci-www-media-rw`
3. Permissions: **Object Read & Write**
4. Specify bucket: `media` only (not account-wide — least privilege,
a compromised www-media credential can't touch release binaries)
5. TTL: No expiration
6. Click **Create API Token**

Record the following values (also stored in the team password vault):

```
CLOUDFLARE_R2_MEDIA_ACCESS_KEY_ID=
CLOUDFLARE_R2_MEDIA_SECRET_ACCESS_KEY=
CLOUDFLARE_R2_MEDIA_ENDPOINT=https://fa51e4a18d553c30e1633288e9733d04.r2.cloudflarestorage.com
```

Note: if creating the token via the Cloudflare API (`/user/tokens`) instead of
the dashboard, the S3-compatible credentials are **derived**, not returned directly: `Access Key ID = token.id`, `Secret Access Key = sha256_hex(token.value)`. Permission groups needed: "Workers R2 Storage Bucket Item Read" + "Workers R2 Storage Bucket Item Write", scoped via resource key `com.cloudflare.edge.r2.bucket.<account_id>_default_media`.

## 4. GitHub Org Secrets

```bash
gh secret set CLOUDFLARE_R2_MEDIA_ACCESS_KEY_ID --org rediacc --body "<access-key-id>"
gh secret set CLOUDFLARE_R2_MEDIA_SECRET_ACCESS_KEY --org rediacc --body "<secret-access-key>"
gh secret set CLOUDFLARE_R2_MEDIA_ENDPOINT --org rediacc --body "https://fa51e4a18d553c30e1633288e9733d04.r2.cloudflarestorage.com"
```

**These three no longer come from GitHub org secrets in CI.** The `gh secret set` lines above are kept because they are still how you would seed a fresh account, but the live reader is Bitwarden: `.github/workflows/ci-quality.yml` fetches all three through `./.github/actions/bws-secrets` as `BWS_CLOUDFLARE_R2_MEDIA_*` and hands them to its "Restore tutorial-narration audio cache
from R2" step, which runs `PYTHONPATH=.ci python3 -m rediacc_ci.deploy.sync_media_from_r2 --audio-only`. That step is deliberately not held by the `media_quality` label, because it is setup rather than a gate.

Re-derive the wiring rather than trusting this paragraph:

```bash
grep -n CLOUDFLARE_R2_MEDIA .github/workflows/*.yml
```

Corrected 2026-09-06. This section previously said "Not yet wired into any workflow", which stopped being true when the audio-cache restore landed: the gate chain `check:ci-i18n-media -> validate:content-media -> validate:tutorial-audio` silently SKIPS its central assertion when the audio tree is absent, and that restore step is what stops the skip.

## 5. Cloudflare Cache Rule

Unlike `releases.rediacc.com` (which **bypasses** cache to avoid stale package-manager signature checks), `media.rediacc.com` **wants** aggressive CDN caching — large video files, byte-range scrubbing, and cost control all benefit from edge caching. The rule respects origin `Cache-Control` rather than overriding it (avoiding the same zone-wide 4h-TTL-override bug documented in
`r2-setup.md`), so the per-object header set at upload time (`public, max-age=31536000`, no `immutable` — paths *can* legitimately change content on re-record) governs caching.

| | |
|---|---|
| **Zone** | `rediacc.com` (ID `9e802649c143c9cefd811d8fd671d31c`) |
| **Phase** | `http_request_cache_settings` |
| **Expression** | `(http.host eq "media.rediacc.com")` |
| **Action** | `set_cache_settings` with `cache: true`, `edge_ttl.mode: respect_origin`, `browser_ttl.mode: respect_origin` |

Recreate via API if ever needed (appends to the existing ruleset without disturbing the `releases.rediacc.com` rule).

The phase entrypoint's `/rules` path answers 405 ("Method not allowed for this authentication scheme", measured 2026-11-06 with the Global API Key and with a zone token carrying Cache Settings Write), so read the entrypoint's ruleset id first and append to that ruleset. Authenticate with a zone-scoped `$CLOUDFLARE_API_TOKEN` (Zone > Cache Rules > Edit); the account-wide Global API Key (`-H "X-Auth-Email: $CF_EMAIL" -H "X-Auth-Key: $CF_GLOBAL_API_KEY"` in place of the Bearer header) grants far more than this one write needs and is the fallback only when the scoped token is refused. The id lookup stops on a failed call or an empty id, so the POST never targets `/rulesets//rules`:
```bash
ZONE=9e802649c143c9cefd811d8fd671d31c
RULESET=$(curl -fsS "https://api.cloudflare.com/client/v4/zones/$ZONE/rulesets/phases/http_request_cache_settings/entrypoint" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" | jq -er '.result.id | select(length > 0)') || { echo "ruleset id not read" >&2; exit 1; }
curl -fsS -X POST \
  "https://api.cloudflare.com/client/v4/zones/$ZONE/rulesets/$RULESET/rules" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H "Content-Type: application/json" \
  --data '{
    "description": "Cache media.rediacc.com, respect origin TTL",
    "expression": "(http.host eq \"media.rediacc.com\")",
    "action": "set_cache_settings",
    "action_parameters": { "cache": true, "edge_ttl": {"mode": "respect_origin"}, "browser_ttl": {"mode": "respect_origin"} },
    "enabled": true
  }'
```

The rule respects the origin TTL, so `Cache-Control: public, max-age=31536000, immutable` is set on each object at upload time, not by the rule. Upload before probing: a probe of a key that does not exist yet caches the 404 at the edge until it is purged (`POST /zones/<zone>/purge_cache` with `{"files": ["<url>"]}`).

Verify caching + range-request support (needed for video seeking):
```bash
curl -sI https://media.rediacc.com/<some-path>.mp4 | grep -iE "cf-cache-status|accept-ranges|cache-control"
curl -sI -r 0-99 https://media.rediacc.com/<some-path>.mp4   # expect HTTP 206
```

## 5b. CORS policy

`media.rediacc.com` is a different origin than `www.rediacc.com`, so the tutorial player's `<video crossOrigin="anonymous">` element (needed for cross-origin `<track>` subtitle/chapter loading) and its plain `fetch()` for `words.json` both require the bucket to send `Access-Control-Allow-Origin`. R2's CORS config is set via the Cloudflare API (not the
S3-compatible API — the scoped `ci-www-media-rw` token's Object Read & Write permission doesn't cover it; use a Global API Key / account-admin token instead):

```bash
curl -X PUT "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/r2/buckets/media/cors" \
  -H "X-Auth-Key: $CF_GLOBAL_API_KEY" -H "X-Auth-Email: $CF_EMAIL" -H "Content-Type: application/json" \
  --data '{
    "rules": [{
      "id": "public-media-read",
      "allowed": { "origins": ["*"], "methods": ["GET", "HEAD"] },
      "exposeHeaders": ["Content-Length", "Content-Range", "ETag"],
      "maxAgeSeconds": 3600
    }]
  }'
```

`origins: ["*"]` is intentional — every file in this bucket is already individually fetchable by anyone at `media.rediacc.com/<path>` with no credentials, so scoping CORS to specific origins would add no real restriction, just friction for local dev / PR previews on other hostnames.

Verify: `curl -sI -H "Origin: https://www.rediacc.com" https://media.rediacc.com/<path> | grep -i access-control-allow-origin` should show `*`.

Also see `packages/www/public/_headers`: the CSP's `media-src` and `connect-src` directives must include `https://media.rediacc.com`, or the browser blocks the loads before CORS is even evaluated.

**Gotcha — CDN cache doesn't retroactively apply new CORS rules.** Any file already fetched (even once, by a plain `curl` health-check with no `Origin` header) gets cached at the edge as a specific response — including the *absence* of `Access-Control-Allow-Origin` — for up to a year (`max-age=31536000`, no `vary: origin` on that stale entry). Applying the CORS policy in §5b only
affects the R2 *origin* response for future cache misses; anything already `HIT`-cached keeps serving the pre-CORS response until it's purged or expires. After applying/changing the CORS policy (or republishing a file that needs the fix to actually be visible), purge the CDN cache for the hostname:

```bash
PYTHONPATH=.ci python3 -m rediacc_ci.deploy.purge_media_cache
```

(Needs `CLOUDFLARE_API_TOKEN`, or `CF_GLOBAL_API_KEY` + `CF_EMAIL`.)

Confirm with the same `curl -sI -H "Origin: ..."` check above — look for `cf-cache-status: MISS` (first hit after purge) or `HIT` *with* `access-control-allow-origin` present and `vary: origin` set (subsequent hits, correctly cached this time).

## 6. Syncing media

Use `PYTHONPATH=.ci python3 -m rediacc_ci.deploy.sync_media_to_r2` — wraps `aws s3 sync`, which is incremental by default (only uploads files whose size/mtime differ from what's already in the bucket). Safe to re-run any time a tutorial or solution video is re-recorded; it will only push what changed.

```bash
export CLOUDFLARE_R2_MEDIA_ACCESS_KEY_ID=... CLOUDFLARE_R2_MEDIA_SECRET_ACCESS_KEY=... CLOUDFLARE_R2_MEDIA_ENDPOINT=...
PYTHONPATH=.ci python3 -m rediacc_ci.deploy.sync_media_to_r2                  # sync everything
PYTHONPATH=.ci python3 -m rediacc_ci.deploy.sync_media_to_r2 --dry-run        # preview only
PYTHONPATH=.ci python3 -m rediacc_ci.deploy.sync_media_to_r2 --tutorials-only # just tutorials/video/
# Solution videos are not synced from public/: growth's `./run.sh --publish-www` uploads them
# straight from the rendered originals (2026-12-21); `--solutions-only` is refused.
```

The URL builders (`src/utils/solution-video.ts`,
`src/plugins/remark-tutorial-embed.ts`, through `src/utils/media-url.ts`)
resolve every video LOCAL FIRST: a file present under `public/assets/...` is
emitted as that local path, and anything absent is emitted as
`<baseUrl>/<key>` with the key from `video-manifest.json` and the base from
the manifest's `baseUrl` (`https://media.rediacc.com`). `PUBLIC_VIDEO_CDN_BASE_URL`
overrides the base when set (the "Build pages" step of
`.github/workflows/cd-deploy-worker.yml` sets it); it is no longer required
for local dev, which plays from the CDN until a local render exists. Once an
edge/stable deploy with that path has been verified serving real traffic,
the local `public/assets/{tutorials/video,videos/solutions,tutorials/audio}`
copies are removed from git entirely (gitignored) — see root `CLAUDE.md`'s
"Media Assets" section for current status.

There is a **fourth** media tree that this document historically omitted and that no sync script covers: `packages/www/public/media/founder/` (narration audio, captions, photos, posters, 138 files). It was untracked in #512 alongside the three above, but unlike them it was never mirrored to R2 and never added to `packages/www/.gitignore`, so for a while git history was the only copy of it that existed anywhere. Nothing in `HEAD` can regenerate it today: its generators (`packages/www/scripts/generate-team-video-audio.ts` and three siblings) were deleted in `c482e6246`. If the team-video feature is ever restored, restore the R2 coverage with it rather than letting it land back in git.

## 7. Restoring media after a fresh clone

**Clone blobless.** Nothing in this repo tells you how to clone it, so here is the one recommendation worth having:

```bash
git clone --filter=blob:none --recurse-submodules https://github.com/rediacc/console.git
```

Measured 2026-08-23: a full working tree with a **54 MB** `.git`, in **11.4 seconds**. An unfiltered clone of the same repo transfers gigabytes of historical media blobs that no build, test, or gate ever opens. Git fetches individual blobs on demand if some command genuinely needs one, so this is not a shallow clone and does not truncate history. CI already does the same thing:
every `fetch-depth: 0` checkout in `.github/workflows/` passes `filter: blob:none`.

The pairing is the durable claim; the COUNT is not, and this line used to carry one. It said "11 of them", which was true when written and was 14 when checked on 2026-09-06. Count it rather than reading a number here:

```bash
python3 -c 'import glob,yaml
d=[s for f in glob.glob(".github/workflows/*.yml") for j in (yaml.safe_load(open(f)).get("jobs") or {}).values() for s in (j.get("steps") or []) if "actions/checkout" in str(s.get("uses",""))]
w=[(s.get("with") or {}) for s in d]
deep=[x for x in w if str(x.get("fetch-depth",""))=="0"]
print(len(deep), "deep,", sum(1 for x in deep if x.get("filter")=="blob:none"), "of them filtered")'
```

`.ci/scripts/quality/check_git_history_depth.py` is the gate that keeps deep checkouts honest in the other direction, by refusing a job that reads history without having fetched it.

The media itself is not in the working tree either way, which is what the rest of this section is for.

`rediacc_ci.deploy.sync_media_from_r2` is the download counterpart — restores `packages/www/public/assets/tutorials/video/` and `packages/www/public/assets/videos/` from R2 into a local checkout. Same incremental behavior as the upload script (only pulls what's missing or changed locally), and needs the same `R2_MEDIA_*` credentials (the S3 API is used to list/diff the bucket;
the public `media.rediacc.com` domain doesn't expose a listing endpoint, only individual file GETs).

```bash
export CLOUDFLARE_R2_MEDIA_ACCESS_KEY_ID=... CLOUDFLARE_R2_MEDIA_SECRET_ACCESS_KEY=... CLOUDFLARE_R2_MEDIA_ENDPOINT=...
PYTHONPATH=.ci python3 -m rediacc_ci.deploy.sync_media_from_r2                  # restore everything
PYTHONPATH=.ci python3 -m rediacc_ci.deploy.sync_media_from_r2 --dry-run        # preview only
PYTHONPATH=.ci python3 -m rediacc_ci.deploy.sync_media_from_r2 --tutorials-only
# (no solutions leg: `astro dev` plays the growth originals when private/growth is present, else the CDN)
```

Once the media directories are removed from git (see §6), this is the way to populate a local working copy — needed for pipeline development / offline work / local ffmpeg operations (`--tutorials-only`; solution videos play from the growth originals under `astro dev`, else from the CDN), and for the tutorial-audio cache specifically (`--audio-only`, always needed — see §9). **Not** needed for normal `npm run dev` browsing of tutorial/solution
pages, since the site fetches videos straight from `media.rediacc.com` over the network once the URL builders point at the CDN, the same way a real visitor's browser does.

## 8. Verification

```bash
aws s3 ls s3://media/ --endpoint-url https://fa51e4a18d553c30e1633288e9733d04.r2.cloudflarestorage.com
aws s3 sync --dryrun packages/www/public/assets/tutorials/video/ s3://media/tutorials/video/ \
  --endpoint-url https://fa51e4a18d553c30e1633288e9733d04.r2.cloudflarestorage.com
```
A clean dry-run (no pending uploads) confirms R2 has every current local byte.

## 9. Tutorial-audio cache (`tutorials/audio/`) — not CDN-served

`packages/www/public/assets/tutorials/audio/` holds per-narration-step `.mp3` files synthesized by `private/generative/src/tutorial_tts/cli.py`. The engine behind it is **VoxCPM2**, which clones the narrator from the approved per-locale reference WAV; Qwen3-TTS is the LEGACY engine, still selectable via `MEDIA_TTS_ENGINE` and still installed in the image, but it is not what a plain run
uses. This document said "Qwen3-TTS" flatly until 2026-09-06, which mattered more than a name: the two engines have different voice identity, so a reader budgeting a regeneration against the wrong one budgets the wrong thing. `.ci/media/tts/generative-pyproject.toml` records which is which, and `.ci/media/tts/Dockerfile` installs both.

Unlike `tutorials/video/` and `videos/solutions/`, this is **not** a runtime-served asset — nothing in the browser player ever fetches a `.mp3`. `generate-tutorial-video.ts` / `scripts/lib/ffmpeg-video.ts` mux these files into the final tutorial `.mp4` at build time, then they're done; the mp4 already has audio embedded.

It's synced to the same `media` bucket under `tutorials/audio/` purely as a **build-time cache** — regenerating narration costs real TTS GPU/electricity, so losing the local copy on a fresh checkout shouldn't mean paying that cost again. It is not covered by the Cache Rule in §5 (no reason to CDN-cache something nothing fetches over HTTP) and is only reachable via the
S3 API (`rediacc_ci.deploy.sync_media_to_r2` / `rediacc_ci.deploy.sync_media_from_r2 --audio-only`), never via `media.rediacc.com`.

Restore/upload for this cache is wired into the tutorial pipeline directly. `www_tutorial_audio_restore` and `www_tutorial_audio_upload` are defined in `.ci/media/r2.sh`, and `.ci/media/tutorials.sh` calls them from `www_tutorials_generate` and `www_tutorials_video`. Both are best-effort, so local iteration without `R2_MEDIA_*` set still works, just without the cache (narration
gets re-synthesized instead of restored).

**They are no longer in `run.sh`, and that is the correction this paragraph carries.** W10 moved the whole media surface into `.ci/media/`; `run.sh`'s `www` and `provision` arms now `exec .ci/media/media-entry.sh`, and a reader sent to `run.sh` for these two functions finds neither. `www_tutorials_media`, in `.ci/media/tutorials.sh`, deliberately calls NEITHER: it invokes
`tutorial_tts.cli` directly, so it never restores published audio over fresh local narration and never publishes. (No line number here on purpose. A line number is a citation that rots on the next edit, and this file has already paid for one dead SHA.) `private/generative/src/tutorial_tts/cli.py`'s own cache-hit check (`absolute_audio.exists()`) is unchanged; it just benefits from
the file already being present locally by the time it runs.

```bash
export CLOUDFLARE_R2_MEDIA_ACCESS_KEY_ID=... CLOUDFLARE_R2_MEDIA_SECRET_ACCESS_KEY=... CLOUDFLARE_R2_MEDIA_ENDPOINT=...
PYTHONPATH=.ci python3 -m rediacc_ci.deploy.sync_media_to_r2 --audio-only     # backup
PYTHONPATH=.ci python3 -m rediacc_ci.deploy.sync_media_from_r2 --audio-only   # restore
```

## 10. Public data bucket (`rediacc-public-data`)

`rediacc-public-data` is a third bucket, separate from `media` and the releases bucket, for objects that are public by design and are fetched by software rather than by a page: demo data archives, signed detector model bundles and the report PDF fonts. It was created by hand on 2026-11-06 (plan `PLAN-health-checks-local.md`, S1 and O2) and is served at `https://data.rediacc.com`. Cloudflare housekeeping keeps it by name (`KEEP_NAMES` in `.ci/rediacc_ci/housekeeping/cf_retire.py`).

| | |
|---|---|
| **Bucket** | `rediacc-public-data`, EEUR, default jurisdiction |
| **Domain** | `data.rediacc.com` on the `rediacc.com` zone, connected as in section 2 |
| **Cache Rule** | `(http.host eq "data.rediacc.com")`, `set_cache_settings` with origin TTL respected for edge and browser, created as in section 5 |
| **CORS** | rule `public-data-read`: `GET` and `HEAD` from `*`, set as in section 5b |
| **bws profile** | `public-data`, holding `R2_PUBLIC_DATA_ACCESS_KEY_ID` and `R2_PUBLIC_DATA_SECRET_ACCESS_KEY` |

The Cache Rule respects the origin TTL, so each object carries its own `Cache-Control` from upload time: `public, max-age=31536000, immutable` for content-addressed or versioned objects, and `public, max-age=60` for the mutable channel pointers under `models/channels/`. The CORS rule is open for the same reason as in section 5b: every object is already fetchable by anyone without credentials.

The `public-data` token is bucket-scoped (Object Read & Write on `rediacc-public-data` only). A signed list request against `rediacc-public-data` answered 200 and one against `rediacc-www-media` answered 403 when it was minted. Commands that need it run under `bws_env exec --profile public-data -- <command>`. No workflow uploads to this bucket, and `.ci/config/bws-unrequested.json` records the two key names as bound only by that profile.

### Prefixes

| Prefix | Content | Written by |
|---|---|---|
| `stackexchange/` | The StackExchange archives behind the `demo-stackoverflow` repository, with `SHA256SUMS` | A one-off upload from hostinger under the `public-data` profile; no scripted job exists |
| `models/` | Detector model bundles: `objects/<sha256>`, `manifests/<version>.json` and `channels/edge.json` and `stable.json`, each manifest and pointer with a detached `.sig` | `renet models pack` builds the objects and the unsigned manifest, `private/renet/cmd/modelsign` signs the manifest and the pointers with the offline model key, and `rediacc_ci.ops.publish_models` is the upload job named in `PLAN-forensics-detection.md` D11 |
| `fonts/` | Noto Sans subsets that the incident report PDF embeds for non-Latin scripts, each pinned by sha256 in `private/account/src/services/pdf/report-font-pins.ts`, with their licenses | A hand upload, as `font/ttf` with `Cache-Control: public, max-age=31536000, immutable`; `private/account/scripts/fonts/README.md` has the steps |

Readers of the prefixes: renet fetches `models/` from `https://data.rediacc.com/models/` (`DefaultOrigin` in `private/renet/pkg/models/source_http.go`) and verifies the manifest signature before installing a bundle. The account server fetches `fonts/` through `REPORT_FONT_BASE_URL` and refuses a file whose hash differs from its pin; a server image carries the same files in `REPORT_FONT_DIR`, downloaded and checked when it is built (`private/account/scripts/fetch-report-fonts.ts`).

The upload jobs are the part still moving, so the state is read live rather than from this section:

```bash
ls .ci/rediacc_ci/ops | grep -i models
bws_env exec --profile public-data -- true
DATA_HOST=data.rediacc.com
curl -sI "https://$DATA_HOST/models/channels/stable.json" | grep -iE "http/|cache-control"
```

## 11. Private Windows image bucket (`windows-ci-images`)

`windows-ci-images` holds the Windows lane's bake inputs and golden image (plan `PLAN-windows-lane.md` D12). It is PRIVATE: it carries the Windows 11 Enterprise Evaluation ISO, the pinned virtio-win ISO and an installed image whose registry holds the autologon password in clear text. It is never `rediacc-public-data`, which is public by policy (section 10), and `rediacc_ci.ops.windows_image` refuses that bucket by name before any request. The name sits outside the `rediacc-<x>` form Cloudflare housekeeping retires, so no keep-list entry is needed.

| | |
|---|---|
| **Bucket** | `windows-ci-images`, created by hand (box WL20); no custom domain, no public access, no Cache Rule, no CORS |
| **Record** | `.ci/config/windows-image.json`: the bucket, `warn_days`, the `rebake` command, and `inputs` and `image` (each `null` until its first upload) with their sha256 values |
| **bws profile** | `windows-image`, holding `R2_WINDOWS_IMAGE_ACCESS_KEY_ID`, `R2_WINDOWS_IMAGE_SECRET_ACCESS_KEY` and `WINDOWS_IMAGE_ADMIN_PASSWORD` once WL20 mints them |

The token is bucket-scoped (Object Read & Write on `windows-ci-images` only), minted through `cf_auth` like the public-data token. No workflow binds it: a GitHub secret on a public repository would hand the image to any workflow run.

### Layout

| Key | Content |
|---|---|
| `inputs/win11-eval/<sha256>.iso` | The evaluation ISO, refused by `upload-inputs` unless its ISO 9660 label is an evaluation one (`<edition>_<arch>FREE_<lang>_DV<n>`) |
| `inputs/virtio-win/<sha256>.iso` | The virtio-win ISO the bake loads drivers from |
| `images/win11/<build>-<installed date>/golden.tar.zst` | The golden qcow2, OVMF VARS, swtpm state and `rediacc-image.json`, packed by `pack` |

### Commands

```bash
P() { PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile windows-image -- env PYTHONPATH=.ci python3 -m rediacc_ci.ops.windows_image "$@"; }
P probe                                  # 200 on the bucket, 403 on rediacc-public-data, anonymous GET refused
P upload-inputs <eval.iso> <virtio-win.iso>
P fetch --inputs                         # into $RENET_DATA_DIR/images/{win11-eval,virtio-win}.iso; WINDOWS_ISO / VIRTIO_ISO skip a download
P fetch                                  # the golden image into $RENET_DATA_DIR/images/win11-golden/
P rebake                                 # fetch --inputs, renet ops windows bake, pack, publish
```

Every verb takes `--dry-run`, which prints the commands and touches neither the network, the bucket nor the record. Each download is verified against the record's sha256 and deleted on a mismatch. `check:ci-windows-image-expiry` reads the record's `image.expires_at` (nothing to check while `image` is `null`) and goes red `warn_days` before the evaluation period ends, printing the `rebake` command.
