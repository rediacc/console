# R2 Release Distribution Setup

## 1. R2 Bucket

- **Bucket name:** `releases`
- **Region:** ENAM
- **Created:** 2026-02-24

## 2. Custom Domain

Domain: `releases.rediacc.com`

Dashboard steps:
1. Go to R2 → `releases` → Settings
2. Under **Custom Domains**, click **Add**
3. Enter `releases.rediacc.com`, click **Continue**
4. Confirm the CNAME record, click **Connect Domain**
5. Wait for status to change from "Initializing" to "Active"

## 3. R2 API Token (S3-compatible)

Dashboard steps:
1. Go to R2 → **Manage R2 API Tokens** → **Create API Token**
2. Token name: `ci-releases-rw`
3. Permissions: **Object Read & Write**
4. Specify bucket: `releases`
5. TTL: No expiration (or set a long TTL)
6. Click **Create API Token**

Record the following values:

```
CLOUDFLARE_R2_ACCESS_KEY_ID=
CLOUDFLARE_R2_SECRET_ACCESS_KEY=
CLOUDFLARE_R2_ENDPOINT=https://fa51e4a18d553c30e1633288e9733d04.r2.cloudflarestorage.com
```

## 4. GitHub Org Secrets

After creating the R2 API token, set these secrets:

```bash
gh secret set CLOUDFLARE_R2_ACCESS_KEY_ID --org rediacc --body "<access-key-id>"
gh secret set CLOUDFLARE_R2_SECRET_ACCESS_KEY --org rediacc --body "<secret-access-key>"
gh secret set CLOUDFLARE_R2_ENDPOINT --org rediacc --body "https://fa51e4a18d553c30e1633288e9733d04.r2.cloudflarestorage.com"
```

## 5. Cloudflare Cache Rule (critical)

The `rediacc.com` zone has `cache_level: aggressive` and `browser_cache_ttl: 14400` (4 h), which causes CF to OVERRIDE origin `Cache-Control: no-cache` with `max-age=14400` on GET responses for binary content served from this R2 custom domain. That is fine for `www.rediacc.com` (HTML served by Workers), but on `releases.rediacc.com` it broke package-manager signature checks: apt /
apk / pacman fetched a fresh APKINDEX / InRelease referencing one sha256, then got the previous release's cached body with a different sha256, and aborted with `BAD signature` / `File has unexpected size`.

A zone-level Cache Rule forces BYPASS for every request to `releases.rediacc.com`, so origin `Cache-Control` passes through unmodified and CF never caches the body. R2 is colocated with CF POPs, so bypassing the edge cache has negligible latency impact.

| | |
|---|---|
| **Zone** | `rediacc.com` (ID `9e802649c143c9cefd811d8fd671d31c`) |
| **Phase** | `http_request_cache_settings` |
| **Expression** | `(http.host eq "releases.rediacc.com")` |
| **Action** | `set_cache_settings` with `cache: false` |

Recreate via API (use `CLOUDFLARE_API_TOKEN` with Zone:Cache Purge + Zone:Cache Rules, or the legacy `CF_GLOBAL_API_KEY`+`CF_EMAIL` global key):

```bash
ZONE=9e802649c143c9cefd811d8fd671d31c
curl -sS -X PUT \
  "https://api.cloudflare.com/client/v4/zones/$ZONE/rulesets/phases/http_request_cache_settings/entrypoint" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -H "Content-Type: application/json" \
  --data '{
    "rules": [{
      "description": "Bypass cache for releases.rediacc.com",
      "expression": "(http.host eq \"releases.rediacc.com\")",
      "action": "set_cache_settings",
      "action_parameters": { "cache": false },
      "enabled": true
    }]
  }'
```

Verify both HEAD and GET return `cf-cache-status: DYNAMIC` + the origin's `Cache-Control: no-cache`, and that `content-length` matches between HEAD and GET (pre-rule, they differed by a few bytes on `.pkg.tar.zst`):

```bash
for m in HEAD GET; do
  echo "== $m =="
  curl -sI -X $m "https://releases.rediacc.com/apk/edge/x86_64/APKINDEX.tar.gz" \
    | grep -iE "content-length|cache-control|cf-cache-status"
done
```

If the rule is ever removed or disabled, `Validate Install Methods` on CI will fail with `BAD signature` on apk and `Maximum file size exceeded` on pacman within ~1 release cycle.

## 5b. Closed places (EU export law)

Downloads of the software are refused in Russia, Belarus and North Korea with HTTP 451 and a short text. The website Worker does it for the install scripts and for `/cli/` of a preview (`workers/www/src/closed-places.ts`). `releases.rediacc.com` is storage without a Worker, so a rule of the zone does it there: `closedPlaces` in `.ci/config/cf-waf-rules.json`. `third-party-src/` stays open, because it is open source that everybody with a binary may ask for. We use `variant` `redirect` only:

| `variant` | Plan | Uses | What a client gets |
|---|---|---|---|
| `redirect` (set) | any | 1 of 10 redirect rules | 302 to `/closed-country` of the website, which answers 451 with the text |
| `block-451` (not set) | Pro or higher | 1 of 20 custom rules | 451 with the text, without a second request |

**Do not use `block`**, the plain rule of Cloudflare that answers with its own 403 page. Nothing tells that 403 from another one, so `rdc` and the install scripts could only say that the download failed, and the person would never learn that the law closes the country. `apply_cf_waf_rules` refuses the value, and a test keeps the file at `redirect`.

The rate limit for free licenses in the same file uses the one rate rule of a free zone: 20 requests in 10 seconds, blocked for 10 seconds. Its full numbers (10 minutes, 1 hour) need a Business plan; Pro counts for 1 minute at most. The counter in the database is the real bound on every plan.

To switch it on or to change it:

1. Deploy the website Worker first, or the redirect leads to a page that is missing.
2. Switch the public `r2.dev` address of the `releases` bucket off. A rule covers the custom domain only.
3. Show the plan, then apply it. The same command also applies the rate limit. The token needs `Zone WAF: Edit` for the product zone and `Single Redirect: Edit` for the apex zone (`Zone WAF: Edit` there for `block-451`).

```bash
PYTHONPATH=.ci python3 -m rediacc_ci.ops.apply_cf_waf_rules --dry-run
PYTHONPATH=.ci python3 -m rediacc_ci.ops.apply_cf_waf_rules
```

4. Check from an open country that `https://releases.rediacc.com/cli/stable/latest.json` still answers 200, and that `https://www.rediacc.com/closed-country` answers 451. After a change of `variant`, delete the rule of the old one.

The list of countries is `packages/shared/src/legal/closed-places.ts`. A test keeps the rule, the Worker and the list equal.

## 6. Bitwarden Secret for the Zone ID

The zone id is the `CLOUDFLARE_ZONE_ID` secret in the Bitwarden `release` project (it left GitHub Actions variables on 2026-09-24), and every consuming job fetches it through `./.github/actions/bws-secrets`. To change it, from the console root (the value travels in the environment and on the writer's stdin, never on argv, which `bws secret edit --value` would put it on):

```bash
CLOUDFLARE_ZONE_ID="9e802649c143c9cefd811d8fd671d31c" \
  PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env store-from-env CLOUDFLARE_ZONE_ID
```

`store-from-env` edits the existing entry and reads it back, printing `CLOUDFLARE_ZONE_ID MATCH` on success.

Used by `rediacc_ci.deploy.cf_purge_urls` (belt-and-suspenders cache purge after every upload in cd-stage / cd-v2 / promote-stable / ci.yml Validate Promotion). With the Cache Rule active the purge is a no-op, but kept so that if someone disables the Cache Rule we still evict stale entries.

## 7. Verification

After setup, verify with:

```bash
AWS_ACCESS_KEY_ID=<key> \
AWS_SECRET_ACCESS_KEY=<secret> \
aws s3 ls s3://releases/ \
  --endpoint-url https://fa51e4a18d553c30e1633288e9733d04.r2.cloudflarestorage.com
```
