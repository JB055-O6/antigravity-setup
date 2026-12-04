# Claude API token billing mechanics (as Claude Code uses them) - state as of 2026-12-04

Source key: PRICE = https://platform.claude.com/docs/en/about-claude/pricing ; CACHE = https://platform.claude.com/docs/en/build-with-claude/prompt-caching ; EFFORT = https://platform.claude.com/docs/en/build-with-claude/effort ; THINK = https://platform.claude.com/docs/en/build-with-claude/thinking ; FAST = https://platform.claude.com/docs/en/build-with-claude/fast-mode ; COST = https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence (only first ~100K of 196K chars read) ; SKILL = local bundled claude-api skill 2.1.336 (shared/models.md, prompt-caching.md, cost-optimization.md, model-migration.md). All fetched 2026-12-04.

## 1. Per-model prices (input, output, cache write 5m/1h, cache read)

### Takeaway
Output costs 5x input on every current model. Cache read is 0.1x input on most models but 0.05x on Opus 5.5 / Sonnet 5.5 and 0.025x on Fable 5.2/5.1. Only Haiku 5.5 has prompt-length price tiers; all other 4.6+ models bill the full 1M window at flat rates.

### Cited Findings
USD per million tokens (MTok). Table copied from [PRICE](https://platform.claude.com/docs/en/about-claude/pricing):

| Model | Input | 5m write | 1h write | Cache read | Output | Batch in/out |
|---|---|---|---|---|---|---|
| Fable 5.2 (Mythos 5.2 same) | 8 | 10 | 16 | 0.20 (0.025x) | 40 | 4 / 20 |
| Fable 5.1 | 10 | 12.50 | 20 | 0.25 (0.025x) | 50 | 5 / 25 |
| Fable 5 (older) | 10 | 12.50 | 20 | 1.00 | 50 | 5 / 25 |
| Opus 5.5 | 4 | 5 | 8 | 0.20 (0.05x) | 20 | 2 / 10 |
| Opus 5 | 5 | 6.25 | 10 | 0.50 | 25 | 2.50 / 12.50 |
| Opus 4.8 / 4.7 / 4.6 / 4.5 | 5 | 6.25 | 10 | 0.50 | 25 | 2.50 / 12.50 |
| Opus 4.1 / Opus 4 (retired, API) | 15 | 18.75 | 30 | 1.50 | 75 | 7.50 / 37.50 |
| Sonnet 5.5 | 2 | 2.50 | 4 | 0.10 (0.05x) | 10 | 1 / 5 |
| Sonnet 5 | 2 | 2.50 | 4 | 0.20 | 10 | 1 / 5 |
| Sonnet 4.6 | 3 | 3.75 | 6 | 0.30 | 15 | 1.50 / 7.50 |
| Sonnet 4.5 / Sonnet 4 (retired on API) | 3 | 3.75 | 6 | 0.30 | 15 | 1.50 / 7.50 |
| Haiku 5.5, prompt <=100K | 0.10 | 0.125 | 0.20 | 0.01 | 0.50 | 0.05 / 0.25 |
| Haiku 5.5, prompt >100K | 0.50 | 0.625 | 1.00 | 0.05 | 2.50 | 0.25 / 1.25 |
| Haiku 4.5 | 1 | 1.25 | 2 | 0.10 | 5 | 0.50 / 2.50 |

- Cache multipliers: 5-minute write 1.25x input, 1-hour write 2x input, read 0.1x "on most models"; exceptions 0.025x (Fable/Mythos 5.2 and 5.1) and 0.05x (Opus 5.5, Sonnet 5.5) — [PRICE](https://platform.claude.com/docs/en/about-claude/pricing), [CACHE](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
- Break-even: 5m TTL pays off after 1 cache read; 1h TTL after 2 reads (at the 0.1x read rate; the docs state it generically) — [PRICE](https://platform.claude.com/docs/en/about-claude/pricing)
- Long context: Claude 4.6+ models (except Haiku 5.5) include the full 1M window at standard price; "a 900k-token request is billed at the same per-token rate as a 9k-token request." — [PRICE](https://platform.claude.com/docs/en/about-claude/pricing)
- Haiku 5.5 tier rule: tier is chosen per request by total prompt length, counting cache reads and cache writes; a request over 100K pays higher prices even if mostly cache hits; earlier requests keep their own prices. Over 100K every token costs 5x — [PRICE](https://platform.claude.com/docs/en/about-claude/pricing), [COST](https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence)
- Price movements: Sonnet 5 $2/$10 was introductory, made permanent; the planned Sept 1 2026 rise to $3/$15 "will not occur" — [PRICE](https://platform.claude.com/docs/en/about-claude/pricing). Opus 5 -> 5.5 cut $5/$25 -> $4/$20 and cache read 0.50 -> 0.20; Fable 5.1 -> 5.2 cut $10/$50 -> $8/$40 — [SKILL models.md](file:///tmp/claude-0/bundled-skills/2.1.336/bbdf483a08edca2b3813f5c0b3239536/claude-api/shared/models.md)
- Model status: Opus 4.5 deprecated (retires Jan 22 2027); Sonnet 4.5 retired Nov 30 2026; Opus 4.1 and Opus 4 / Sonnet 4 retired in 2026 (still on Bedrock/Google-managed). Opus 4.6/4.7/4.8, Sonnet 4.6, Haiku 4.5 still active — [SKILL models.md](file:///tmp/claude-0/bundled-skills/2.1.336/bbdf483a08edca2b3813f5c0b3239536/claude-api/shared/models.md)
- Other multipliers: US-only inference (`inference_geo: "us"`) is 1.1x on all token categories for Claude 4.6+ — [PRICE](https://platform.claude.com/docs/en/about-claude/pricing). Batch = 50% off input and output; stacks with cache multipliers — [PRICE](https://platform.claude.com/docs/en/about-claude/pricing). Batch not available for Managed Agents sessions — [SKILL cost-optimization.md]
- Fixed per-request tool overhead (input tokens when any tool defined): Opus 5.5 / Sonnet 5.5 / Haiku 5.5 286; Opus 4.7 675; Opus 4.6 and Sonnet 4.6 497; bash tool +325 tokens (4.7+) or +244 (4.6-); text editor +974 (4.7+) or +745 — [PRICE](https://platform.claude.com/docs/en/about-claude/pricing)
- Web search $10 per 1,000 searches plus tokens; web fetch no extra fee — [PRICE](https://platform.claude.com/docs/en/about-claude/pricing)

### Inferences
- Worked cost of one 100K-token cache-read turn: Opus 5.5 $0.02, Sonnet 5.5 $0.01, Fable 5.2 $0.02, Opus 4.6-4.8 $0.05, Sonnet 4.6 $0.03, Haiku 5.5 $0.001 (<=100K). Same 100K as a fresh uncached input: Opus 5.5 $0.40, Fable 5.2 $0.80. (Arithmetic from table.)
- Cache write cost vs read cost ratio (write 1.25x / read): 12.5x Haiku 5.5, 25x Opus/Sonnet 5.5, 50x Fable 5.x. COST page states the same ratios; so cache misses hurt most on Fable.
- A Claude Code session stuck at >100K tokens on Haiku 5.5 reprices every request at 5x, cache reads included.

### Gaps
- Fable 5.2 / Opus 5.5 / Sonnet 5.5 have no tiered long-context price per PRICE page, but the fast-mode text mentions "requests over 200k input tokens" generically; no surcharge found.
- Did not verify claude.com/pricing (consumer-facing page) separately.

## 2. How prompt caching works and what breaks it

### Takeaway
Caching is exact prefix matching in order tools -> system -> messages, up to 4 breakpoints, 5-min TTL refreshed free on each hit. Any byte change at or before a breakpoint invalidates that prefix and everything after it; the costliest silent breakers are tool-list edits, system prompt edits (timestamps), model switch, effort/thinking changes, and fast/standard speed switching.

### Cited Findings
- Render order: `tools`, `system`, then `messages`; each level builds on the previous — [CACHE](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
- Max 4 cache breakpoints; automatic caching (top-level `cache_control`) uses one slot; 4 explicit + automatic = 400 error — [CACHE](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
- Cache writes occur only at breakpoints; 20-block lookback per breakpoint (runs of consecutive tool_use blocks count as one position, same for tool_result runs on Claude API) — [CACHE](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
- Minimum cacheable prefix: 512 tokens (Fable 5.2/5.1/5, Mythos, Opus 5.5, Opus 5, Sonnet 5.5, Haiku 5.5); 1,024 (Opus 4.8, Sonnet 5, Sonnet 4.6, Opus 4.1/4, Sonnet 4); 2,048 (Opus 4.7, Mythos Preview); 4,096 (Opus 4.6, Opus 4.5, Haiku 4.5). Shorter prompts silently not cached, no error — [CACHE](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
- TTL: default 5 minutes, refreshed at no cost on each use; lifetime measured from the START of the request that writes/reads, so generation time counts. 1 hour via `"ttl": "1h"` — [CACHE](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
- Invalidation table (check = preserved, x = invalidated), from [CACHE](https://platform.claude.com/docs/en/build-with-claude/prompt-caching):
  - Tool definitions changed: tools x, system x, messages x (whole cache)
  - Web search or citations toggle: tools kept, system x, messages x
  - Speed `fast` <-> standard: tools kept, system x, messages x
  - `tool_choice` change, images added/removed: tools kept, system kept, messages x
  - `thinking` params: messages always x; tools/system model-specific
  - `effort` change: messages can be x; tools/system model-specific; setting effort explicitly to model default = omitting it, no invalidation
  - Dropped thinking block: messages cache changes from that block onward
- Model switch: caches are model-scoped; no escape hatch ("Keep the main loop on one model and spawn a subagent for cheaper sub-tasks") — [SKILL prompt-caching.md](file:///tmp/claude-0/bundled-skills/2.1.336/bbdf483a08edca2b3813f5c0b3239536/claude-api/shared/prompt-caching.md). Subagent starts a fresh prefix with no cache shared with parent — [SKILL cost-optimization.md]
- Thinking blocks: cannot carry `cache_control` directly but are cached with assistant turns and count as input tokens when read from cache. On Opus 4.5+, Sonnet 4.6+, Haiku 5.5, and all Fable/Mythos, prior thinking is preserved so a non-tool-result user message keeps the cache; on other models it strips prior thinking and truncates the cache — [CACHE](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
- Cache-preserving alternatives (beta headers vary): mid-conversation `role: "system"` message instead of editing `system` (no header); `tool_addition`/`tool_removal` blocks (header `mid-conversation-tool-changes-2026-07-01` or `inline-tools-2026-09-15`); per-message effort via system message with `output_config` (header `mid-conversation-output-config-2026-07-01`; Fable 5.2/5.1, Opus 5.5, Opus 5, Sonnet 5.5, Haiku 5.5 with thinking on) — [SKILL prompt-caching.md](file:///tmp/claude-0/bundled-skills/2.1.336/bbdf483a08edca2b3813f5c0b3239536/claude-api/shared/prompt-caching.md), [EFFORT](https://platform.claude.com/docs/en/build-with-claude/effort)
- Task budget changed mid-task also invalidates cache (budget value is part of rendered prompt); `remaining` decremented per request does too — [Task budgets](https://platform.claude.com/docs/en/build-with-claude/task-budgets)
- Measured miss costs (Opus/Sonnet-class, COST page): system prompt edit up to $1.26, top-level effort change up to $1.02, same change made as a mid-conversation message up to $0.026 (25-50x / 20-40x cheaper). A 25-token status line at the front of system made each request rewrite the whole conversation. Single write from mismatched TTL: $0.80 at 100K tokens on Opus 5.5 vs $0.02 for a cache-reading turn — [COST](https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence)
- Healthy loop: median agent loop reads 84% of input from cache, top 10% read >=94%; "below about 80%, look for something breaking the cache"; deep in a task under 1% of input at full price — [COST](https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence)
- Caching value: cost without caching vs with: Opus 5.5 SWE-bench Pro 3.3x, Sonnet 5.5 3.1x, Haiku 5.5 Managed Agents 1.7x, Sonnet 5.5 triage agent 7.3x; DeepResearch Fable 5.1 $40.58 -> $5.64, Sonnet 5.5 $5.13 -> $1.05 per task — [COST](https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence)
- Usage fields: `total_input = cache_read_input_tokens + cache_creation_input_tokens + input_tokens`; `input_tokens` is only the uncached tail after the last breakpoint; `cache_creation` object splits 5m/1h writes — [CACHE](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
- TTL choice (COST page measurements): turns seconds apart, 5m default cost ~19% less than 1h on Sonnet 5.5 and 15-18% less on Opus 5.5; break-even about 1 turn in 30 hitting a gap >5 min; at 1-in-10 the 5m setting cost 54% more. For Fable 5.2, a `max_tokens: 0` keep-alive re-send (cache-read price only) beat 1h by 4.5-19%; for Opus 5.5 8-13% less, Sonnet 5.5 8-16% less — [COST](https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence)
- Concurrency: cache entry available only after the first response begins; parallel identical requests can all miss (SKILL prompt-caching.md "Concurrent-request timing"; not read in detail).

### Inferences
- For Claude Code, the principal silent breakers map to: edited CLAUDE.md/system text, MCP server connect/disconnect (tool list change = full invalidation), `/model` switch (new model = cold cache), effort change mid-session, fast-mode toggle, thinking toggle. Claude Code specifics belong to the other researcher; the mapping is my inference from the API table.
- Idle >5 min between turns (user thinking time) expires the 5m entry; the next turn re-pays the full write for the whole conversation (1.25x input) instead of the read rate.

### Gaps
- Exact per-model "model-specific" cells for thinking/effort tools+system invalidation were not shown in the fetched CACHE text.
- CACHE page was truncated at 100K of 155K chars; later sections (concurrent timing, pre-warming) not read from the official page.

## 3. Thinking tokens and effort

### Takeaway
Thinking tokens are billed as output tokens at the full output rate, even when omitted/summarized and not returned. Effort scales all output (thinking, tool calls, text) and is the main spend control; lowering it cuts cost per task by large factors on measured benchmarks, at a few points of accuracy.

### Cited Findings
- "the tokens Claude spends reasoning are billed as output tokens, even when the thinking text isn't returned to you, and they count toward `max_tokens`" — [THINK](https://platform.claude.com/docs/en/build-with-claude/thinking)
- `display: "omitted"` (default on Fable 5.x, Opus 5/5.5, Sonnet 5/5.5 and others) "reduces latency, not cost"; with summarized thinking you are charged for full thinking tokens, not the summary, so billed output differs from visible tokens — [THINK](https://platform.claude.com/docs/en/build-with-claude/thinking)
- Prior-turn thinking on models that keep all turns is billed as input (and cached/read like other history); current-turn thinking is billed as output — [THINK](https://platform.claude.com/docs/en/build-with-claude/thinking)
- Thinking can't be disabled on Opus 5.5 (400 at every effort level), Fable 5.x (always on), Sonnet 5.5 (`disabled` 400s; use `thinking:{type:"between_tools"}` at low/medium/high), Haiku 5.5 (`disabled` OK at high or below, 400 at xhigh/max) — [EFFORT](https://platform.claude.com/docs/en/build-with-claude/effort), [SKILL models.md]
- Effort levels low / medium / high / xhigh / max; defaults: medium on Opus 5.5 and Haiku 5.5; high on Fable 5.2, Sonnet 5.5, Opus 5, Opus 4.x, Sonnet 4.6; xhigh available on Fable, Opus 5/5.5/4.7/4.8, Sonnet 5/5.5, Haiku 5.5 (not Opus 4.6 / Sonnet 4.6) — [EFFORT](https://platform.claude.com/docs/en/build-with-claude/effort)
- Effort affects "all tokens in the response": text, tool calls and arguments, thinking. Lower effort = fewer, combined, terser tool calls and no preamble; higher = more tool calls, plans, longer summaries — [EFFORT](https://platform.claude.com/docs/en/build-with-claude/effort)
- Effort is a behavioral signal, not a strict token budget — [EFFORT](https://platform.claude.com/docs/en/build-with-claude/effort)
- Effort doc says `low` is for "simpler tasks that need the best speed and lowest costs, such as subagents" — [EFFORT](https://platform.claude.com/docs/en/build-with-claude/effort) (this is the only subagent-effort statement found; it is a table description, not a dedicated subagent guide)
- Measured, Opus 5.5 SWE-bench Pro: low 87.4% / $0.11 per task; medium (default) 92.8% / $0.21; high 95.3% / $0.29; xhigh 96.7% / $0.74 (single run). COST page elsewhere lists medium as $0.22 per solved task (internal discrepancy) — [COST](https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence)
- Measured, Fable 5.2 DeepResearch: low 54.5% $1.49; medium 55.0% $2.16; high 57.7% $4.82 — [COST]
- Sonnet 5.5 medium vs high: ~7 points lower on internal coding (62.7% vs 77.8%) for ~59% of cost per task — [COST]
- Re-run failures: run at low/medium, re-run only failures at high: ~97% at ~$0.17 (low->high) / ~$0.24 (medium->high) vs 95.3% at $0.29 all-high; ~40% less — [COST]
- Subagent model mix: Opus 5.5 orchestrator + Sonnet 5.5 subagents ~1/3 cheaper, same score on defect search; Haiku 5.5 subagents under Opus 5.5 medium coding: cost per attempt -32%, pass rate -~4 points; orchestrator pays off only with bulk parallel work; when the task is one dependent chain the coordinator model alone at lower effort did better — [COST], [SKILL cost-optimization.md]
- `max_tokens`: set 64,000 for agentic work (128,000 Sonnet 5.5 coding); a 16,384 cap ended 25% (Opus 5.5) / 85% (Fable 5.2) of runs early. Cost per solved task did not improve with the tight cap. Thinking counts toward the cap — [COST], [EFFORT]
- Changing top-level effort mid-session can invalidate the cache; per-message effort preserves it (see section 2). Hold effort constant per session on models without per-message effort — [EFFORT](https://platform.claude.com/docs/en/build-with-claude/effort)
- Anthropic's effort advice per model: Opus 5.5 start medium; Sonnet 5.5 start medium for well-specified agentic tasks, high for harder; Haiku 5.5 start medium; Fable 5.2 start high, max "costs more than xhigh, often for only a small gain"; Opus 4.7/4.8 start xhigh for coding — [EFFORT]

### Inferences
- Because output is 5x input and thinking is billed as output, high-effort long-thinking turns can make output the dominant line even though input volume is far larger in a cached agent loop.
- Docs give no explicit "main loop vs subagent" effort rule beyond the `low`-for-subagents table line and the cost-page orchestration results.

### Gaps
- No official number for how many thinking tokens each effort level produces (effort is explicitly not a budget).
- Not verified: thinking-steering-and-cost page (https://platform.claude.com/docs/en/build-with-claude/thinking-steering-and-cost) was not fetched.

## 4. Context management: context editing, compaction, task budgets

### Takeaway
These manage the window, not the bill. Context editing and client rewriting break the cache and can cost more than they save; server-side compaction saved ~32% on a long measured run and nothing on a short one; task budgets are advisory pacing, not a cap.

### Cited Findings
- Context editing: server-side; clearing invalidates the cached prefix and "You'll incur cache write costs each time content is cleared." Default trigger 100,000 input tokens; default keep 3 tool uses; `clear_at_least` skips the clear unless it removes enough to be worth the cache break. Thinking-block clearing breaks the cache at the clear point; kept thinking preserves it. Page does not say cleared tokens reduce billed input — [Context editing](https://platform.claude.com/docs/en/build-with-claude/context-editing)
- Measured (earlier model): context editing "adds 73% on the short run"; "compaction saves 32% and pruning 39% on the long"; on a 20-issue run levers saved little or nothing and context editing raised cost — [COST](https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence)
- Compaction: server-side summary replaces older turns; two forms (on demand, beta header `compact-2026-09-04`, preferred; at a token threshold). Summarization is a separate billed call, visible in `usage.iterations`; a custom `instructions` string replaces the default summary prompt — [Compaction](https://platform.claude.com/docs/en/build-with-claude/compaction), [SKILL cost-optimization.md]
- Compaction trigger: 90,000 trigger cost 70% less per request than the default 150,000 with 10,000-token turns (measured) — [COST]
- Task budgets (beta header `task-budgets-2026-03-13`): advisory total for the whole agentic loop (thinking + tool calls + results + output); minimum `total` 20,000 (400 below); counts only new content, not resent history; supported on Fable 5.2/5.1/5, Opus 5.5/5/4.8/4.7, Sonnet 5.5, Haiku 5.5; NOT Sonnet 5, Opus 4.6, Sonnet 4.6, Haiku 4.5; "not supported on Claude Code or Cowork surfaces"; too-small budget can cause refusal-like behavior; set once, since changing it invalidates cache; `max_tokens` remains the hard cap — [Task budgets](https://platform.claude.com/docs/en/build-with-claude/task-budgets)
- Message threads: not covered here (SKILL shared/message-threads.md not read; compaction on demand "not available with threads" per compaction overview) — [Compaction](https://platform.claude.com/docs/en/build-with-claude/compaction)
- Tool search (`defer_loading`) kept a 502-tool run at $0.56 vs $1.02 loaded up-front; 20% from deferring a GitHub MCP toolset; pays once schemas pass ~10K tokens — [COST], [SKILL cost-optimization.md]
- Programmatic tool calling: 24% fewer input tokens on agentic search benchmarks — [COST]
- Agent-loop cost grows roughly with the square of turn count because the whole growing context is resent each turn; caching reprices but does not stop the resend — [SKILL cost-optimization.md §2.1]

### Inferences
- A trimming action that rewrites earlier turns is only worth it when it removes enough tokens to pay the one-time cache write (1.25x input on removed-then-rewritten prefix), which `clear_at_least` encodes.

### Gaps
- Message-thread billing not researched. Compaction page details (usage.iterations shape, cache_control on compaction block) not read at section level.

## 5. Tokenizer differences

### Takeaway
Claude 4.7 and later (incl. all 5.x) use a newer tokenizer producing about 30% more tokens for the same text; Opus 4.6, Sonnet 4.6, Haiku 4.5 and older use the old one. Per-token price cuts partly offset this.

### Cited Findings
- "Claude 4.7 and later models ... use a newer tokenizer ... approximately 30% more tokens for the same text. The exact increase depends on the content and workload shape." Sonnet 4.6 and earlier use the previous tokenizer — [PRICE](https://platform.claude.com/docs/en/about-claude/pricing)
- Migration guide range: 1.0x-1.35x as many tokens coming from Opus 4.6, Sonnet 4.6, Haiku 4.5 or older — [SKILL model-migration.md line 1392]
- Same tokenizer across Opus 4.7, 4.8, 5, 5.5; Sonnet 5, 5.5; Haiku 5.5 ("about 30% more than Haiku 4.5"); Fable 5.x (Fable 5.1 same as Opus 4.8) — [SKILL models.md / model-migration.md]
- Token counts, context-window budgets and `max_tokens` from old models must be re-baselined with the `count_tokens` endpoint per model — [SKILL model-migration.md], [PRICE](https://platform.claude.com/docs/en/about-claude/pricing)

### Inferences
- Sonnet 4.6 -> Sonnet 5.5: price falls $3/$15 -> $2/$10 (-33%) but tokens rise ~30%; net per-text input cost about -13% (0.67 x 1.3). Opus 4.6 -> 5.5: $5 -> $4 (-20%) x 1.3 = roughly +4% per text input, but cache read falls $0.50 -> $0.20 (-60%) x 1.3 = -48%. (Arithmetic; real counts vary by content.) COST page reports Sonnet 4.6 -> 5 as "16% less per solved task" measured.

### Gaps
- No per-content-type tokenizer table (code vs prose) found.

## 6. Batch and fast mode

### Takeaway
Batch halves every token price (cache reads/writes too) but is async and single-shot, so it does not fit an interactive Claude Code loop. Fast mode doubles token prices for up to 2.5x output speed, on only four models, and toggling it breaks the cache.

### Cited Findings
- Batch: 50% off input and output; results within 24h; stacks with cache and residency multipliers; not for Managed Agents — [PRICE](https://platform.claude.com/docs/en/about-claude/pricing), [SKILL cost-optimization.md §2.5]
- Fast mode: up to 2.5x output tokens/second, not time-to-first-token; supported Fable 5.2, Mythos 5.2, Opus 5.5 (GA), Opus 5 (research preview, beta header `fast-mode-2026-02-01`) — [FAST](https://platform.claude.com/docs/en/build-with-claude/fast-mode)
- Fast prices per MTok (input/output): Fable 5.2 16/80; Opus 5.5 8/40; Opus 5 10/50 — exactly 2x standard; applies across the full context, cache multipliers stack on top (fast Opus 5.5 read = $8 x 0.05 = $0.40) — [FAST](https://platform.claude.com/docs/en/build-with-claude/fast-mode), [PRICE](https://platform.claude.com/docs/en/about-claude/pricing)
- Fast mode not available with Batch or Priority Tier; falling back fast -> standard "results in a prompt cache miss. Requests at different speeds do not share cached prefixes" — [FAST](https://platform.claude.com/docs/en/build-with-claude/fast-mode)
- Fast mode has its own rate limit; 429 retried by SDK twice by default — [FAST]
- Fast mode not offered for Sonnet 5.5, Haiku 5.5, Opus 4.x — [FAST] (supportedModels list)

### Inferences
- Fast mode on a 100K-token Opus 5.5 conversation costs $0.04 per read turn vs $0.02 standard (arithmetic), and the first fast request after a standard one pays a full re-write at 2x base x 1.25.

### Gaps
- Batch + fast stacking is excluded; no combined price exists.

## Source conflicts / flags
- COST page lists Opus 5.5 medium at $0.21 (effort table) and $0.22 (model table) per task; minor internal discrepancy.
- SKILL models.md header says Fable 5.2 default effort `high`; EFFORT page agrees. Opus 5.5 default `medium` (differs from Opus 5 and earlier `high`); a session with no explicit effort runs one level lower on 5.5 than on Opus 5.
- All figures are Anthropic-reported and directional ("Anthropic-internal"); benchmarks were run on specific tasks, re-measure on your own workload.
- Not read: COST page chars 100K-196K; CACHE page chars 100K-155K; context-editing last 2K chars.
