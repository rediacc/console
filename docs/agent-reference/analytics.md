# Website analytics (Plausible)

Plausible CE runs in the `marketing` repo on hostinger and serves `plausible.rediacc.com`. Site id 3 is `rediacc.com`. Only the production marketing host loads the script (`isAnalyticsHost`, `packages/www/src/utils/marketing-host.ts`). The portal carries no analytics script; account creation and everything after it is measured on the server (agent/plans/PLAN-funnel-metrics.md).

## Conversion

The live funnel is the free licence and the contact form. Stripe checkout is disabled, so no checkout, trial or purchase goal exists.

| Goal | Role | Fired by |
|---|---|---|
| `region_selected` | conversion | `RegionPickerModal.tsx`: the visitor leaves www for a regional portal |
| `contact_submit` | conversion | `utils/contact-submit.ts`: a contact form was accepted |
| `account_link_click` | step | `BaseLayout.astro`: an `/account/` link opened the region picker |
| `contact_form_start` | step | `ContactForm.tsx`, `ContactModal.tsx` |
| `newsletter_signup`, `lead_magnet_submit`, `calculator_email_submit`, `partner_apply_submit` | lead | not counted as conversions |

**Conversion rate** = unique visitors with at least one `region_selected` or `contact_submit`, divided by unique visitors, both inside the segment "Conversion traffic (bots, docs and blog excluded)" and over the same period. In the dashboard: apply the segment, then filter Goal is `region_selected` or `contact_submit`.

## Segments

- **Real traffic (bots excluded)** (id 1): country is not CN or SG, source is not aocr.org, browser version is not 146.0.
- **Conversion traffic (bots, docs and blog excluded)** (id 2): the three filters of segment 1, plus page does not contain `/docs` or `/blog`. Plausible applies one segment at a time, so segment 2 carries a copy of segment 1's filters; a change to one is made in both.

The segment filters on the page path, which is correct for every period. Events sent by a build that contains af28439373 also carry a `section` property (`docs`, `blog`, `home`, `marketing`); production sends none until a release contains that commit. It serves breakdowns, not the segment.

The www-to-portal join is a ratio between two systems (Plausible `region_selected` against server-side `account_created` per day), not a per-visitor path.

## Changing goals or segments

Goals and segments live in the `plausible-db` Postgres container (`goals`, `segments`, `site_id = 3`). Dump both tables before a change and read them back after it. A goal is a view over stored events: deleting one loses no data, and re-adding it brings its history back.
