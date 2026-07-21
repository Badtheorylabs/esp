# ESP Launch Video — Playbook (from fact-checked research)

Findings below survived 3-vote adversarial verification. Marked **[solid]** (well-sourced,
often code/primary-backed) vs **[folklore]** (repeated by marketing blogs, NOT in primary sources —
do not rely on).

## What actually goes viral (verified examples)

- **[solid] Short, no-talking, show-don't-tell screen recording wins.** Blender-MCP (Siddharth
  Ahuja / @sidahuj, 2025): a **23-second**, sped-up, **zero-narration** clip — "short and straight
  to the point, letting everyone see the outcome for themselves" — went viral. This is the indie
  gold format.
- **[solid] Unbroken / continuous = the strongest proof-of-real.** Figure AI livestreamed robots
  sorting packages **continuously for 24h → 81h → 200h** (extended live from a planned 8h). "An
  unbroken feed surfaces failures; continuous operation is hard to fake at length." The *live
  unedited format itself* was the proof, not the (shifting) package number.
- **[solid] Minimal founder face-time, product early.** Shortcut (Fundamental Research Labs): 2-min
  demo, founder on screen **~15s** then straight into the product, 50%+ walkthrough, "no frills" →
  4.1M impressions. A **"comment for early-access invite"** CTA drove the engagement.
- **[solid] Cautionary: over-editing/cherry-picking gets debunked.** Devin ("world's first
  autonomous AI software engineer") went huge on an end-to-end "hard task" wow-reveal — but the
  edited/misrepresented Upwork demo was publicly debunked (Internet of Bugs) and became a
  reputation hit. The *structure* works; faking it backfires.
- **[solid] Cautionary: risky live keynote demos fail publicly.** Meta Connect 2025 live AI
  cooking demo looped the same wrong response and died on stage → "disastrous" coverage. Don't bet
  the launch on a fragile live take.
- **[solid] "AI-generated" virals are still crafted.** Sora's "Air Head" = many clips assembled +
  heavy post + VFX + original music. Craft matters even when the tech is the star.

## Distribution on X (verified)

- **[solid] Native video >> linked video.** External links get suppressed and generate zero
  video-watch signals → far less reach. **Upload the video natively; put links in a REPLY,** not the
  main post. (Exact % is [folklore] and X softened link penalties ~Oct 2025 — but native-first is safe.)
- **[solid] Out-of-network reach needs second-degree social proof** (SimClusters community
  clustering is real). Getting a few well-connected AI-builder accounts to quote-tweet matters more
  than raw "velocity."
- **[folklore] "First 30–60 min engagement velocity determines distribution"** — NOT in X's
  open-source code. Repeated by SEO blogs citing each other. Don't build strategy on it.
- **[solid] Length:** keep it short (code hint: under ~2:20). "Under 60s = most boost" is
  [folklore], but short clips do get mechanically higher completion. Aim ~20–45s for the hero clip.
- **Structure:** native video + a follow-up **technical thread** (how it works) + a **CTA reply**
  (try it / early access / repo link).

## Production techniques we can execute in code (verified pattern)

An open-source Playwright demo-recorder (v1.7.0, Nov 2025) ships exactly the motion primitives that
make screen demos feel premium **without manual editing** — we already use Playwright, so we
replicate these in our own recorder:
- `clickAnimated` — animated cursor glide + click
- `typeAnimated` — character-by-character typing
- `highlight` — element red-border / glow
- `zoomHighlight` — zoom-to-element emphasis
- `scrollToElement` — smooth scroll
Output MP4/GIF. Multi-format proof (video + screenshots + logs) is the industry norm (Cursor bundles
all three with PRs) — so ship the clip AND a "try it yourself" page + open POC.

## THE ESP RECIPE (what to build)

Pivot from "keynote promo" → **raw proof-of-real demo**, because ESP's entire claim ("a blind model
uses a computer, no pixels") lives or dies on *believability*.

1. **Format:** ~25–40s, **no narration**, **one unbroken take**, screen-recorded, slick cursor +
   typing + highlight motion. Show-don't-tell.
2. **The wow, made legible:** split the frame — real app on one side, and **the ONLY thing the model
   receives** (the text skeleton stream) on the other, updating live. The magic is seeing it act
   correctly with *no screenshot ever sent*.
3. **Proof-of-real framing** (this is the whole game for a skeptical X):
   - Show the text-only input stream explicitly ("this is everything the model sees — no image").
   - One continuous take, no cuts (cuts = "what are you hiding?").
   - **Let people try it**: open-source the POC + host the live interactive page.
4. **Hook tweet (first 3s of the clip must carry it):** the impossible-sounding claim, stated flat.
   e.g. *"This AI is blind. No screenshots. No pixels. Watch it use an app anyway."*
5. **Distribution:** native upload → technical thread on skeleton+probe+delta → link to try-it in a
   reply. Line up 2–3 AI-builder accounts to quote-tweet.

Anti-patterns to avoid: corporate/keynote gloss (reads as promo), over-editing (debunk risk),
fragile live keynote demos, external link in the main post.
