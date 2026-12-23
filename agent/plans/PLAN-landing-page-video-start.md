# PLAN: a landing-page video starts the moment a visitor asks for it, with a play target that reads as one

Status: approved -- operator decision relayed on 2026-12-21 by the landing-page-video-pipeline session (cyber), which works this plan in lease d778be9d-1776; the lead (d778be9d) filed it on that relay and holds no ASKED minute of its own
Depends-On: no-dep -- site-only change on the published thirteen-language videos (61630ba0f3); no video re-render
Priority: P2 -- the landing-page video is the first thing a visitor plays, and today its start reads as broken (a small button, then a wait with no sign)
Concurrency: parallel -- rides lease d778be9d-1776 beside the dev-video and home hero changes; the four site files below are owned by this plan inside that lease
Owns: agent/plans/PLAN-landing-page-video-start.md, packages/www/src/scripts/video-theater.ts, packages/www/src/styles/video-theater.css, packages/www/src/styles/solution-video.css, packages/www/src/components/solution-pages/SPSolutionVideo.astro, packages/www/src/scripts/__tests__/video-theater.test.ts
Live-Proof: bench -- the www surface; the poster and the theater hold are checked on the bench-deployed site after the local browser runs (box VS5)
Owner: d778be9d
Updated: 2026-12-21
First-Seen: 2026-12-21

## Context

The solution and landing pages show a poster with a small play button in the bottom-right corner, and the first play opens the theater only once the video is ready, so a slow network shows nothing for seconds. The operator decided the shape below; the hold length is picked after a cold-load comparison (box VS4).

## Rulings

- R1: the play button stays bottom-right (a centred button covers poster headlines); it grows to 64 px on desktop with a "Watch the video" label pill, and the whole poster is the hit target; hover and focus show a soft scrim with a centred glyph.
- R2: on first play the theater opens at once; playback starts at max(ready, click + 1.5 s), shown by a ring on a centred play button meaning "starts by itself in a moment"; click, Space or Enter skips the hold, Escape closes; re-opening resumes at once; reduced motion keeps the hold without the animation; iOS Safari skips the hold rather than start muted.
- R3: a review aid `?lead=0|1500|2500` sets the hold so the operator compares cold loads and picks the lead.
- R4: site-only: video-theater.ts, video-theater.css, solution-video.css and SPSolutionVideo.astro; no video re-render.

## Boxes

### Phase 1: the poster and the theater start

Wire: none -- the poster and theater code is live in the site build that ships it; no flag or route switches it on

- [ ] VS1 [writer] Poster target (R1): the 64 px desktop button with the "Watch the video" pill, the whole poster as the hit target, the hover and focus scrim with a centred glyph, the button kept bottom-right. Files: SPSolutionVideo.astro, solution-video.css. Accept: the www vitest files touching the poster and `npm run check:ci-source-rules` with no finding in these files, rc 0.
  (noted 2026-12-22) The button sits at the top left since d5a49ed5a2, because at the bottom right it covered the caption in the picture. No ruling covers the move, so the step stays open until the operator chooses.
- [x] VS2 [writer] Instant theater with the hold (R2): the theater opens on the first click, playback starts at max(ready, click + lead), the ring on the centred play button, skip on click, Space or Enter, Escape closes, resume at once on re-open, reduced motion without animation, iOS Safari without the hold. Files: video-theater.ts, video-theater.css, the new __tests__/video-theater.test.ts. Accept: `npx vitest run src/scripts/__tests__/video-theater.test.ts` from packages/www rc 0, with a test per rule (hold, skip keys, Escape, resume, reduced motion, iOS path).
  (corrected ASKED:2026-12-21T11:54Z) Safari holds too, with the unlock: "yes, try the unlock trick and serve it on the LAN". Still open: a test of the hold decision itself.
    (ticked) 2026-12-23T01:36:12Z by d778be9d: landed commit:dfd842355e: a test per rule: hold (packages/www/src/scripts/__tests__/video-theater.test.ts:31), skip keys (:182), Escape (:88), resume (:99), reduced motion (:172), the iPhone and iPad path with the unlock as corrected (:276, :312); vitest run src/scripts/__tests__/video-theater.test.ts rc=0 on 2026-12-23
- [x] VS3 [writer] Review aid (R3): `?lead=0|1500|2500` overrides the hold length, any other value keeps the default. Files: video-theater.ts and its test. Accept: the same vitest file rc 0, with a test for each value and an invalid one.
  (corrected 2026-12-22, lead) A number outside the range is limited to 0 to 3000 ms instead of falling back to the default, so a mistyped value never looks like a parameter without effect; text that is no number keeps the default.
    (ticked) 2026-12-22T21:50:48Z by d778be9d: landed commit:5bedf09119, under the correction of 2026-12-22 (a number out of range is limited): packages/www/src/scripts/__tests__/video-theater.test.ts:199 covers 0, 1500, 2500 and invalid values; vitest run src/scripts/__tests__/video-theater.test.ts rc=0
- [ ] VS4 [lead] The operator compares the three leads on a cold load and the chosen value becomes the default; the review aid stays or goes as the operator says. Accept: the chosen lead recorded here with the operator's answer.
- [ ] VS5 [live] Validation: audio plays after the hold in Chromium and Firefox on the local site and on the bench-deployed site, and the operator checks a real iPhone (no muted start). Accept: the browser runs recorded here with their dates, and the operator's iPhone result.
- [ ] LP-bench [live] The plan's bench live proof: the poster and the theater hold of VS1 to VS3 are served by the bench www Worker deployed from the branch.
  Accept: live-proof bench www-smoke
  Needs: bench-deploy
  Depends on: VS1, VS2, VS3.
