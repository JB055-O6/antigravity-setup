# Local measurements: where tokens went in Claude Code sessions (project antigravity-setup)

Scripts (all in /tmp/claude-0/-home-user-antigravity-setup/5b430f7e-0f7b-55c5-8d67-00dd071d0571/scratchpad/research/): `usage.py` (tokens, cost, per session), `ctx.py` (request size, misses, first requests), `att.py` (attachments). Run: `python3 usage.py`, `python3 ctx.py`, `python3 att.py`. Source for every number below is local transcripts under /root/.claude/projects/-home-user-antigravity-setup/ (17 main + 194 subagent jsonl) and spike files in scratchpad out2-0/out2-1/run2-*.json. Local measurement, no web URLs; "Source" = the script named.

Method: assistant lines deduped by message.id (3647 duplicate lines dropped, usage identical in all dups); `<synthetic>` lines dropped. 3856 unique requests (933 main, 2923 subagent). Cost = list price from the task brief; cache write 5m = 1.25x input, 1h = 2x input, from `usage.cache_creation.ephemeral_{5m,1h}`. Input $/M: Opus 4, Sonnet 2, Haiku 0.1. The big session 5b430f7e was still live (Dec 4), so counts drift by a few requests between runs.

## Token totals, cost and cost share by token type, by model, main vs subagent

### Takeaway
Total priced cost is $328.03 (list-price equivalent), 99.7% of it in one session (5b430f7e). Cache read is the largest line (39.6%), then output (23.1%), cache write (37.3%: 22.9% 5m + 14.4% 1h); uncached input is under 0.01%. Subagents cost 1.84x the main loop ($212.40 vs $115.63). One model, claude-fable-5-2, has no price in the brief and is excluded from dollars.

### Cited Findings
- Models seen: opus-5-5 3129 req, sonnet-5-5 363, haiku-5-5 216, fable-5-2 148 (unpriced) — `usage.py` ("== all")
- ALL (priced): Opus in 6,622 / write5m 13,389,043 / write1h 5,895,392 / read 633,467,728 / out 3,604,016 -> $312.91 (in $0.03, w5m $66.95, w1h $47.16, read $126.69, out $72.08). Sonnet in 750 / w5m 3,180,095 / read 30,745,023 / out 348,208 -> $14.51. Haiku in 440 / w5m 2,808,859 / read 15,453,140 / out 220,309 -> $0.62 — `usage.py`
- Shares of priced total $328.03: uncached input 0.0%, cache write 5m 22.9%, cache write 1h 14.4%, cache read 39.6%, output 23.1% — `usage.py`
- MAIN loop (priced) $115.63: Opus in 1,940 / w1h 5,895,392 / read 272,406,904 / out 698,840. Shares: w1h 40.8%, read 47.1%, output 12.1%, input 0.0% — `usage.py` "== main"
- SUBAGENTS (priced) $212.40: Opus $197.28 (2314 req; w5m 13.39M tok $66.95, read 361.1M $72.21, out 2.91M $58.10), Sonnet $14.51 (363 req), Haiku $0.62 (216 req). Shares: w5m 35.4%, read 35.5%, output 29.0%, input 0.0% — `usage.py` "== sub"
- Main loop writes the cache with 1h TTL only (w5m = 0); subagents write 5m TTL only (w1h = 0) — `usage.py`
- Fable-5-2 (unpriced): main 118 req (in 286, w1h 1,442,891, read 41,120,344, out 436,195); sub 30 req (w5m 311,396, read 1,618,570, out 57,996). If priced at Opus rates (assumption, not given): about $31.5 extra — computed by hand from these totals
- Per session: 5b430f7e main 894 req $113.93, sub 2,913 req $212.29. The other 16 sessions are tiny (2-3 requests main, $0.08-0.21 each; 4 had 2-3 sub requests) — `usage.py` per-session block
- Thinking is inside output_tokens: `output_tokens_details.thinking_tokens` = 2,022,171 of 3,604,016 Opus output (56%); Haiku 120,710/220,309; Sonnet 67,514/348,208 — `usage.py` (th column)
- Output share of cost: 23.1% overall; main 12.1%, subagents 29.0% — `usage.py`

### Inferences
- Cost is driven by re-reading a huge context every request (read + write = 76.9%), not by uncached input (about 0).
- Subagents cost more than the main loop because their cache is 5m TTL and they generate more output (2.9M Opus out tokens vs 0.7M in main).

### Gaps
- Fable-5-2 price not provided; cost excluded. `cost-state` lines (totalCostUSD) exist in transcripts but were not reconciled against these list-price sums.
- No per-request tool/skill attribution of tokens; usage has only totals.

## Request size, count, cache misses

### Takeaway
In the big main session the median request carries 334,216 total context tokens (p90 589,772, max 748,824). Subagent requests median 124,466 (p90 274,871). Cache misses are rare in main (3 of 893, all after gaps >1h or a model switch) but cost 1.61M write tokens; subagent misses follow 5m-1h gaps.

### Cited Findings
- Total context per request = input + cache_creation + cache_read. Big main (894 req): median 334,216, p90 589,772, max 748,824. Subagents (2,926 req): median 124,466, p90 274,871, max 411,338. 16 small sessions' main (39 req): median 26,153, p90 27,092 — `ctx.py`
- Requests per session: 5b430f7e = 894 main + 2,913 sub; the others 2-3 main each. Median requests per subagent run = 4, max 152 — `ctx.py`, `usage.py`
- Miss definition used: not the first request of a file, total >20k tokens, cache_read <10% of total. Main (5b430f7e): 3 misses of 893 = 1.61M write tokens (of 7.16M total writes, 22.5%): 2 after gap >1h (1.19M tok), 1 at a model switch (0.42M). Subagents: 17 misses of 2,752 = 4.30M write tokens (of 19.75M, 21.8%): 9 after gap >1h (1.98M), 8 after gap 5m-1h (2.32M) — `ctx.py`
- Gap vs cache in main: gaps <60s n=694 avg cache_write 2,131, 0% miss; 60-300s n=127 avg write 3,639, 0% miss; 300-3600s n=57 avg write 4,215, 0% miss (1h TTL held); >3600s n=15 avg write 330,464, 20% miss — `ctx.py`
- Compaction: 4 `compact_boundary` system lines and 4 compact-summary user lines in the main session; 4 requests where context dropped >40% versus the previous one — `ctx.py` and an inline count of system subtypes (stop_hook_summary 180, informational 171, local_command 8, compact_boundary 4). Not tied one-to-one to misses.

### Inferences
- With 1h TTL, main loop stays warm through 5-60 min gaps; subagents on 5m TTL pay a rewrite after gaps of 5m-1h (8 such events, 2.3M tokens).
- A miss on a ~300k+ context writes the whole context once (Opus 1h write = $0.80 per 100k tokens at 2x$4/M), so one >1h idle costs more than dozens of normal turns.

### Gaps
- Miss causes are limited to gap/model switch; a miss with no gap and no switch did not occur, so other causes (cache breakpoint changes) not tested. Compaction not individually matched to misses.

## Fixed per-request overhead and biggest injected pieces

### Takeaway
First request of the 16 small sessions is 24,508-26,303 total tokens (cache write 9.0k-12.3k, rest read). Subagent first request is about 60k-67k tokens median (Fable 60,291; Opus 63,606; Haiku 66,913; Sonnet 66,463). The biggest injected pieces are the skill listing (23.5k chars) and agent listing (10.2k chars).

### Cited Findings
- First request, 17 main files: total 24,508-26,303 (16 files) and 78,920 (5b430f7e, fable, resumed with 58,871 read); cache write on first request 9,036-12,267 for small files — `ctx.py`
- First request of 194 subagents: Opus n=66 median 63,606 p90 67,234 (min 8,803, max 67,986), cache-read in first median 50,650, write median 12,883; Haiku n=50 median 66,913, read 0, write median 64,931; Sonnet n=47 median 66,463, read 0, write median 27,948; Fable n=11 all 60,291 (read 50,650, write 9,639) — `ctx.py`. A cold-model subagent (Haiku/Sonnet) writes about its full 65k prefix at 1.25x; an Opus one mostly reads a shared prefix.
- Spike injected attachments, chars (run out2-0, same list in out2-1): skill_listing 23,495; agent_listing_delta 10,249; hook_success (SessionStart, 2 hooks) 2,893 + 7,012; hook_additional_context SessionStart 3,443; SessionStart event 3,405; environment 2,383; deferred_tools_delta 2,077; session_context 610; remote_session_change 673; model 126. Subagent: skill_listing 23,495 again, hook_additional_context 2,898, SubagentStart 2,859, environment 2,383, deferred_tools_delta 1,892. Sum per run: 90,847 chars each — read from scratchpad/out2-{0,1}/*.json (Python inline loop, `len` field)
- Attachment lines across all transcripts (chars of the JSON, `att.py`): skill_listing n=189 avg 23,960 max 26,744 (4.53M chars total); deferred_tools_delta n=218 avg 6,259; mcp_instructions_delta n=168 avg 4,324; task_reminder n=185 avg 3,473; hook_success SessionStart:startup n=49 avg 9,560 max 14,707; SubagentStart hook n=92 avg 3,319; agent_listing_delta n=26 avg 7,441 max 10,848; environment n=266 avg 378. `prompt_snapshot` lines (n=410, 41.8M chars, avg 101,988) are a local snapshot of the prompt, probably not an extra injection; not counted as context.

### Inferences
- Skill listing is about 23.5k chars = roughly 6-8k tokens re-read every request and again in each subagent; hooks plus agent listing add about 3-5k tokens more. Calibration: 3.0 chars per token from the spike (below), so the 90.8k chars is about 30k tokens, matching the ~25k first-request totals only roughly (no tool schemas included in chars).

### Gaps
- System prompt and tool schemas are not in the transcripts as text, so their size is only visible as the residual in first-request totals. Attachment length is not tokenized; chars-to-tokens uses the spike ratio only.

## Spike: do ponytail/ADHD hook texts cost tokens

### Takeaway
Dropping the hook texts (run 1: 12,803 chars dropped: two SessionStart hook_success 2,893 + 7,012 and SubagentStart hook_additional_context 2,898) cut total cache-creation tokens by 4,296 (14.7%) and cost by 9.1%. One run each, no repeats.

### Cited Findings
- run2-0 (hooks kept): total_cost_usd $0.033567; Haiku in 4, out 271, read 78,353, write 18,575 ($0.004634); Sonnet in 2, out 4, read 20,831, write 10,722 ($0.028932) — scratchpad/run2-0.json
- run2-1 (hooks dropped): total_cost_usd $0.030524; Haiku out 310, read 74,951, write 15,222 ($0.003949); Sonnet read 20,831, write 9,779 ($0.026575) — scratchpad/run2-1.json
- Delta: cache write -3,353 (Haiku) and -943 (Sonnet) = -4,296 tokens; read -3,402 (Haiku); cost -$0.003043 (-9.1%). 4,296 tokens for 12,803 chars = 2.98 chars/token

### Inferences
- About 4.3k tokens of hook text is re-read from cache on every request after the first write; at 334k median context that is about 1.3% of a request in the big session.

### Gaps
- n=1 per arm; output length differs (271 vs 310) so noise exists; only a toy 2-turn task. Which model took which hook share was not traced.

## Subagents vs main loop, first-request size, output share

### Takeaway
Subagents: 2,923 requests, $212.40 priced (64.8% of priced cost) vs main 933 requests, $115.63; Opus does 93% of subagent cost. Each subagent starts at about 60-67k tokens. Output is 23.1% of cost overall (12.1% main, 29.0% subagent), 56% of it thinking tokens for Opus.

### Cited Findings
- Subagent/main cost ratio 212.40/115.63 = 1.84 — `usage.py`
- Subagent request counts by model: Opus 2,314, Sonnet 363, Haiku 216, Fable 30; per-run median 4 requests, max 152 — `usage.py`, `ctx.py`
- Subagent first request 60k-67k tokens (see section above) versus main context median 334k; mean subagent request 124k — `ctx.py`
- Output tokens: Opus 3,604,016, Sonnet 348,208, Haiku 220,309, Fable 494,191; Opus output cost $72.08 of $312.91 — `usage.py`

### Inferences
- Reducing context (per-request tokens) matters more than reducing output: reads+writes are 76.9% of cost vs output 23.1%.

### Gaps
- Benchmark notes (LEDGER.md, REPORT.md) only skimmed for context (setups A0, A-F, company mods); no numbers taken from them.
