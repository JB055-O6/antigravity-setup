# Claude Code token-saving levers and evidence (as of Dec 2026)

Evidence tags: [OFFICIAL] Anthropic docs (guidance, mostly unquantified); [MEAS-IND] measured by a third party; [MEAS-AUTH] measured by the tool's author; [CLAIM] marketing/blog claim; [ANEC] anecdote. Versions: docs read mention Claude Code v2.1.3xx, models Opus/Sonnet/Haiku 5.5, Fable 5.x. Anything tied to Opus 4.x / Sonnet 4.x / pre-v2.1.2xx is flagged STALE-RISK.

## 1. Context hygiene (CLAUDE.md, /clear, /compact, file reads, ignore patterns)

### Takeaway
Official guidance is consistent: /clear between unrelated tasks, keep CLAUDE.md under ~200 lines, move workflow detail into skills, compact at natural breaks with a focus instruction. None of it is quantified by Anthropic beyond one illustrative token table. The strongest mechanical reason: every request re-sends the whole conversation, so stale context is paid on every later turn (at cache-read rate).

### Cited Findings
- /clear between unrelated tasks; "stale context wastes tokens on every subsequent message"; /rename then /clear, /resume to return. [OFFICIAL] — [Costs](https://code.claude.com/docs/en/costs)
- Keep CLAUDE.md under 200 lines; move workflow-specific instructions (PR review, migrations) to skills, which load on demand. [OFFICIAL] — [Costs](https://code.claude.com/docs/en/costs)
- /usage now gives recommendations such as "Trim ~/code/api/CLAUDE.md · 49k tokens per request"; press f to apply some (v2.1.305+). [OFFICIAL] — [Costs](https://code.claude.com/docs/en/costs)
- Custom compaction: `/compact Focus on ...` or a "Compact instructions" section in CLAUDE.md. [OFFICIAL] — [Costs](https://code.claude.com/docs/en/costs)
- /compact is itself a large request: it re-sends the history plus a summarize instruction. Cheap while cache is warm (reads prefix from cache); most expensive after idle past TTL because history is reprocessed uncached. Compact at natural breaks, not mid-task auto-compact. [OFFICIAL] — [Prompt caching](https://code.claude.com/docs/en/prompt-caching)
- /rewind truncates to an already-cached prefix, so it is cache-friendly, unlike compaction. [OFFICIAL] — [Prompt caching](https://code.claude.com/docs/en/prompt-caching)
- /clear costs nothing; /usage session totals reset on /clear (v2.1.211+; earlier they kept accumulating). [OFFICIAL] — [Costs](https://code.claude.com/docs/en/costs)
- After compaction: root CLAUDE.md, auto memory re-injected; up to 5 recently read files re-read (files >5,000 tokens come back as path only); invoked skill bodies re-injected, capped 5,000 tokens each / 25,000 total. Path-scoped rules and nested CLAUDE.md are summarized away. [OFFICIAL] — [Context window](https://code.claude.com/docs/en/context-window)
- Example startup load (illustrative, not measured): system prompt 4,200; project CLAUDE.md 1,800; skill descriptions 450; MCP tool names 120. Example session 22,225 tokens pre-compact, 17,095 after. [OFFICIAL, illustrative] — [Context window](https://code.claude.com/docs/en/context-window)
- /autocompact <tokens> sets when auto-compaction fires; 1M-context models exist (Fable, Sonnet 5+, Haiku 5.5, Opus 4.6+). Bigger window means bigger per-turn re-read, so a larger window is a cost lever only if you actually clear. [OFFICIAL] — [Context window](https://code.claude.com/docs/en/context-window)
- Idle compaction and session recap consume tokens while idle; idleCompaction=false (v2.1.290+) and recap can be turned off. [OFFICIAL] — [Costs](https://code.claude.com/docs/en/costs), [Prompt caching](https://code.claude.com/docs/en/prompt-caching)
- Specific prompts ("add validation to login in auth.ts") beat vague ("improve codebase") which triggers broad scanning; plan mode (Shift+Tab) before big work to avoid rework; give verification targets; Escape + /rewind to course-correct early. [OFFICIAL] — [Costs](https://code.claude.com/docs/en/costs)
- Code-intelligence (LSP) plugins replace grep + multi-file reads with go-to-definition, and report type errors after edits. [OFFICIAL, unquantified] — [Costs](https://code.claude.com/docs/en/costs)
- Hidden background spenders in long sessions: scheduled tasks/loops firing on idle sessions, background-command check-ins, goal check-ins (capped at 3 per goal since v2.1.246; CLAUDE_CODE_GOAL_CHECKIN_MINUTES=0 disables), cross-session messages. [OFFICIAL] — [Costs](https://code.claude.com/docs/en/costs)

### Inferences
- Biggest hygiene wins are structural (clear between tasks, short CLAUDE.md, no idle loops) because input re-read dominates cost; but no source gives a measured % for any of them. Treat "save X%" claims for these as unsupported.
- Reading by line range / avoiding re-reads: official docs give no explicit number; the compaction table shows files over 5,000 tokens are not even re-injected, a hint that large whole-file reads are what to avoid. (My inference.)

### Gaps
- No measured before/after for CLAUDE.md trimming or /clear discipline from any independent source found.
- No official doc found for a .claudeignore; permissions deny rules (Read(...)) are the supported mechanism in my knowledge, not verified in this research. Not searched; treat as unverified.
- Official best-practices page (code.claude.com/docs/en/best-practices) not fetched.

## 2. Tool and MCP bloat, tool search, skills

### Takeaway
MCP tool definitions are deferred by default now (tool search), so only names enter context; this removed most of the old "many MCP servers = 50k+ tokens" problem on supported models. CLI tools (gh, aws) are still lighter than MCP. Skills use progressive disclosure (short description always loaded, body on demand), but every skill description costs tokens each turn.

### Cited Findings
- Official: MCP tool definitions are deferred by default; only tool names + server instructions in context; prefer CLI tools (gh, aws, gcloud, sentry-cli); disable unused servers via /mcp; /context shows what consumes space. [OFFICIAL] — [Costs](https://code.claude.com/docs/en/costs)
- Tool search unavailable on Google Agent Platform models earlier than Opus 4.5/Sonnet 4.5/Haiku 4.5, and Azure-hosted Foundry deployments that reject it; ENABLE_TOOL_SEARCH=false disables. [OFFICIAL] — [Prompt caching](https://code.claude.com/docs/en/prompt-caching), [MCP](https://code.claude.com/docs/en/mcp)
- Reported savings: VentureBeat cites Anthropic internal testing ~134k to ~5k tokens (85%); [CLAIM, secondhand of Anthropic testing] — [VentureBeat](https://venturebeat.com/orchestration/claude-code-just-got-updated-with-one-of-the-most-requested-user-features)
- Towards AI measurement: 5 MCP servers / 65 tools, first request 27,184 to 9,722 tokens (-64%), full-task reduction 46%. [MEAS-IND, single setup, blog] — [Towards AI](https://pub.towardsai.net/claude-code-tool-search-nearly-halves-your-context-bill-a14defdf42f3)
- Tool search overhead itself about 500 tokens at session start (one blog). [ANEC] — via search summary of dev.to posts, e.g. [DEV](https://dev.to/gentic_news/how-claude-codes-tool-search-saves-90-of-your-context-window-1j1f)
- Cache impact: with tool search active, connecting/removing servers or adding a bare-tool deny rule mid-session does NOT invalidate the cache (tool list frozen from first request). Without tool search, adding/removing a tool definition invalidates the entire cache. Plugin skills/commands/agents/hooks never invalidate; plugin MCP servers follow MCP rules. [OFFICIAL] — [Prompt caching](https://code.claude.com/docs/en/prompt-caching)
- Skills: invoking a skill appends its instructions as a user message (cache-safe); a skill `model:` override that differs from the session is a model switch (cache miss for that turn). Skill descriptions are always loaded (example 450 tokens). [OFFICIAL] — [Prompt caching](https://code.claude.com/docs/en/prompt-caching), [Context window](https://code.claude.com/docs/en/context-window)
- Preprocessing hook example: grep ERROR from a 10,000-line log, "tens of thousands of tokens to hundreds"; PreToolUse hook rewriting `npm test`/`pytest`/`go test` to `| tail -n 100`. [OFFICIAL, illustrative] — [Costs](https://code.claude.com/docs/en/costs)

### Inferences
- With deferral on, the marginal cost of an extra MCP server is small (names only); remaining cost is tool-search round trips and instruction text. Pre-2026 advice to "run 2-3 MCP servers max" is STALE-RISK on modern models/CLI, still valid where tool search is off.
- Many skills with long descriptions still tax every turn; skill-doctor-style pruning of descriptions is reasonable but unmeasured.

### Gaps
- Tool-search threshold/mechanics (the "10% of window" figure appears only in secondary blogs); /mcp page sections not fully read (188k chars, read first 100k only).
- No measured cost-per-skill-description figure.

## 3. Model and effort routing

### Takeaway
Official: Sonnet for most coding, Opus for hard architecture/multi-step reasoning, Haiku for simple subagents; lower effort for simple tasks. Strongest cost mechanism is effort/thinking (output tokens), but changing model mid-session costs a cache rebuild. All quality-per-task evidence found is from Anthropic's own testing, none independent.

### Cited Findings
- Sonnet handles most coding and costs less; reserve Opus for architecture/multi-step reasoning; `model: haiku` for simple subagents. [OFFICIAL] — [Costs](https://code.claude.com/docs/en/costs)
- Default model is Opus 5.5 on most plans/providers (Sonnet 5.5 on Foundry); "unexpectedly high spend ... Opus left as default" is a named cause. [OFFICIAL] — [Model config](https://code.claude.com/docs/en/model-config), [Costs](https://code.claude.com/docs/en/costs)
- Effort defaults: medium for Fable 5.2/Opus 5.5/Sonnet 5.5/Haiku 5.5; high for Opus 5, Sonnet 5, Opus 4.8, Opus/Sonnet 4.6; xhigh for Opus 4.7. Guidance: low = quick/reviewed/small; medium = clear-scope daily work; high = bug fixes/edge cases; xhigh = deeper at higher cost; max = hard autonomous problems, "diminishing returns and overthinking, test before using broadly". [OFFICIAL] — [Model config](https://code.claude.com/docs/en/model-config)
- Anthropic says Opus 5.5 at medium reportedly matches or exceeds Opus 5 at high on coding/knowledge-work evals; higher effort tests more edge cases and verifies more. [OFFICIAL, author-measured, not independently verified] — [Model config](https://code.claude.com/docs/en/model-config)
- Thinking is on by default and billed as output; cannot be turned off on Opus 5.5, Sonnet 5.5, Haiku 5.5, Fable; MAX_THINKING_TOKENS only affects fixed-budget models; adaptive models ignore it, use /effort. [OFFICIAL] — [Costs](https://code.claude.com/docs/en/costs)
- opusplan: Opus in plan mode, Sonnet in execution. BUT each plan-mode toggle is a model switch = fresh cache. [OFFICIAL] — [Prompt caching](https://code.claude.com/docs/en/prompt-caching), [Model config](https://code.claude.com/docs/en/model-config)
- Model switch: each model has its own cache; /model next request reads entire history uncached; Claude Code asks for confirmation only while cache is warm. Effort changes keep the cache on Fable 5.1+, Opus 5.5, Sonnet 5.5, Haiku 5.5 (API key or subscription); on Bedrock/Agent Platform/gateway or older models effort change also invalidates (before v2.1.260 Fable 5.1 also invalidated). [OFFICIAL] — [Prompt caching](https://code.claude.com/docs/en/prompt-caching)
- Fast mode has its own cache; turn it on at session start. [OFFICIAL] — [Prompt caching](https://code.claude.com/docs/en/prompt-caching)
- Subagents inheriting the session model use the model at spawn time: switching to Opus then delegating runs subagents on Opus; set `model` in subagent definition to pin cheaper. Session effort only applies to subagents on the same model. [OFFICIAL] — [Model config](https://code.claude.com/docs/en/model-config)
- JetBrains paired A/B (SkillsBench, Claude Code 2.1.201, claude-sonnet-5, low and high effort) is a design for testing skills at both effort levels; reported effects below. [MEAS-IND] — [JetBrains](https://blog.jetbrains.com/ai/2026/07/rtk-claude-code-token-savings/) (fetch returned 403; figures via search summaries)

### Inferences
- Cheapest safe routing: Sonnet/medium default; Haiku for read-only exploration subagents; Opus or higher effort only for planning and hard debugging; set at session start, do not flip mid-task. opusplan's benefit is offset by cache rebuilds at each toggle on long contexts (my inference; no measurement found).
- Older advice such as "use MAX_THINKING_TOKENS=8000" or "Opus 4.x default xhigh" is STALE-RISK on 5.x models.

### Gaps
- No independent per-task-type quality benchmark for Opus vs Sonnet vs Haiku inside Claude Code; no measured effort-level token deltas. Model-config page last 42k chars unread.

## 4. Subagents

### Takeaway
Subagents save main-context tokens for verbose, read-heavy work (only a summary returns), but each starts a separate conversation with its own system prompt/tools and cold cache, with a 5-minute TTL bucket. Net cost saving is not guaranteed; fan-out and agent teams multiply cost. Quantitative claims (3-7x) are weakly sourced.

### Cited Findings
- Delegate tests, docs fetch, log processing to subagents; verbose output stays in the subagent, summary returns; subagent requests still draw on your usage; pick smaller model. [OFFICIAL] — [Costs](https://code.claude.com/docs/en/costs)
- Context-window illustration: subagent used 9,890 tokens in its own window; only 420-token summary returned to main. [OFFICIAL, illustrative] — [Context window](https://code.claude.com/docs/en/context-window)
- Subagent's first request does not read the parent's cache; own system prompt and tool set; TTL 5 min even on subscription unless subagentPromptCacheTtl / CLAUDE_CODE_SUBAGENT_PROMPT_CACHE_TTL set (v2.1.242+). Forks inherit parent prefix and DO read the parent cache; resumed subagents can reuse cache; workflow fan-outs hold all but first agent up to 5 s so they share a cached prefix. [OFFICIAL] — [Prompt caching](https://code.claude.com/docs/en/prompt-caching)
- Agent teams: ~7x tokens vs standard session when teammates run plan mode; token use roughly proportional to team size; use Sonnet teammates; keep small; shut down idle ones. [OFFICIAL] — [Costs](https://code.claude.com/docs/en/costs)
- Measured billing data: 23,747 turns over 34 days; subagent turn $0.082 vs main-loop $0.250, because subagents carried 3.5x less context and 13x less output; the "4-6x subagent tax" applies to fan-out where each agent reloads big shared context. [MEAS-IND, one author's own billing; not verified directly] — [daily.dev summary](https://daily.dev/posts/the-subagent-tax-measured-23-747-turns-of-real-billing-data-fbixu1ehv)
- Orchestrator overhead essay — [Martin Fowler: The Orchestrator's Tax](https://martinfowler.com/articles/orchestrator-tax.html) (found in search; not fetched; treat as opinion/analysis). Other guides quote 3-7x, secondhand. [CLAIM/ANEC] — [MindStudio](https://www.mindstudio.ai/blog/claude-code-subagents-cost-tokens)
- Return-value size matters; walls of text from a subagent defeat isolation (guide, unverified). [ANEC] — same search results.

### Inferences
- Use subagents for one-shot, output-heavy, read-only work with a small return contract; avoid parallel fan-out of agents that each need the same large context; pin cheap model.
- "Each starts with a full system prompt + tool list + skill listing": the cold first request is confirmed by official cache doc (own prefix). Exact size of that startup tax not found (a DEV post claims ~50k tokens/turn, unverified, not fetched: [DEV](https://dev.to/jungjaehoon/why-claude-code-subagents-waste-50k-tokens-per-turn-and-how-to-fix-it-41ma)).

### Gaps
- No official measure of subagent startup tokens; the 7x agent-team figure is only for plan-mode teammates.

## 5. Output-side and third-party savers (caveman, ponytail, rtk, graphify, code-search indexes)

### Takeaway
Independent end-to-end measurements show far smaller savings than headline claims. Terse-output skills: about 8.5% output tokens, ~10% cost at best, no quality loss measured. rtk: near zero or slightly positive cost change in independent runs despite 80-90% "tokens saved" counters. Graph/index tools: author-measured only, narrow corpora. Output is a small share of a cached agent bill.

### Cited Findings
Caveman (terse output skill)
- JetBrains paired A/B, 86 tasks: ~8.5% fewer output tokens vs advertised 65%, ~10% cost at absolute best, outcomes statistically indistinguishable (p=0.82); forced activation so it is a ceiling. [MEAS-IND] — [JetBrains](https://blog.jetbrains.com/ai/2026/07/speak-to-ai-agents-like-cavemen-tosave-tokens/) (403 on fetch; numbers corroborated in author's own doc below and in [Botmonster](https://botmonster.com/coding/caveman-ai-skill-token-savings-jetbrains-benchmark/) title)
- Author's own HONEST-NUMBERS: vs "Answer concisely." control, output reduction caveman 3%, ultracave 35%, megacave 9% (median n=10, claude-opus-5-5, single runs, output length only); input reduction 0%; added input cost NOT measured (~1-1.5k tokens/turn per another summary); /caveman-compress on memory files -33.2% input across 5 fixtures (no quality claim); net-loss reports: #145 terse Q&A, #550 Cursor run 4.3M vs 1M tokens (not reproducible); third parties: LemonCrow output -44.1% but total cost +0.06%; edubraqd 662 sessions, bill within +/-0.2%. [MEAS-AUTH, candid] — [HONEST-NUMBERS](https://raw.githubusercontent.com/JuliusBrussee/caveman/main/docs/HONEST-NUMBERS.md)
- Third-party table: caveman output -19% (Dasein), -13.6% (THOL), -8.5% (JetBrains). [MEAS-IND, aggregated] — [Bruniaux tracker](https://cc.bruniaux.com/token-savings/)
- Vendor/blog: ~65% average on 4 prompts (range 22-87%), Better Stack -45% on 10 prompts: prose-heavy, small. [MEAS-AUTH/blog] — via search result ([Better Stack](https://betterstack.com/community/guides/ai/caveman-llm/), [Tessl](https://tessl.io/registry/juliusbrussee/caveman/files))

rtk (Rust Token Killer; shell-output compressor via Bash hook)
- Author claim 60-90% per command; typical 30-min session ~150k to ~45k (70%). [CLAIM] — [rtk-ai/rtk](https://github.com/rtk-ai/rtk), [DEV](https://dev.to/max_quimby/cut-claude-code-token-costs-60-90-with-rtk-hands-on-guide-42op)
- Quesma, Terminal-Bench 2.1, 5 runs per task each arm, 1,740 attempts, RTK 0.45.0, Claude Code 2.1.220: Fable 5.0 cost $731 to $698 (-5%), pass 84% to 83%; DeepSeek V4 Pro cost $51 to $54 (+5%), pass 71% to 69%; per-task-equal weighting Fable +1% (CI includes 0), DeepSeek +17%; rtk's own `rtk gain` claimed 89%; counter is bytes/4 vs whole-file baselines; terminal output only ~7% of Fable input; rtk rewrote only 31% of Claude Code's terminal calls; cache reads 94% of input but 30% of bill; Fable's savings came mostly from one task; a unsupported `find` flag caused 339 errors (~9x cost) fixed in 0.46.0. [MEAS-IND, large, one benchmark] — [Sam Codeman writeup of Quesma](https://www.samcodeman.com/writing/rtk-token-savings-ai-coding-cost-benchmark)
- JetBrains SkillsBench paired A/B: median paired cost delta about +0.1% (p=0.99), with a +7.6% cost rise at low effort in one secondary summary; quality indistinguishable; rtk counter reported 96.2M tokens "saved"; built-in Read/Grep bypass the Bash hook (rtk can touch ~20% of tool bytes per one summary). [MEAS-IND; secondhand via search summary] — [JetBrains](https://blog.jetbrains.com/ai/2026/07/rtk-claude-code-token-savings/), [daily.dev](https://daily.dev/posts/rtk-claude-code-token-savings-a-skill-trial-benchmark-9wsdnffl8)
- Other third-party: Dasein +13%, THOL +7.1%, Tura +7.2% cost; maintainers' SkillsBench rerun -4.8%. [MEAS-IND/AUTH mix] — [Bruniaux tracker](https://cc.bruniaux.com/token-savings/) (page author contributed early to rtk and disclosed it)

Other tools
- Headroom: claims 20% fewer tokens; Dasein +44%, THOL +52.8%. Context Mode: 98% is bytes kept out of context, not tokens/$; Stet.sh +72% then +33%. [MEAS-IND] — [Bruniaux tracker](https://cc.bruniaux.com/token-savings/). NOTE: "headroom" here is the third-party tool in that table; the headroom skill in this environment is a different read-by-range convention, unmeasured.
- Graphify: 71.5x token reduction (about 123k vs 1.7k per query) is self-reported on one 52-file mixed corpus (3 GPT repos, 5 papers, 4 diagrams); code benchmark is six questions on ERPNext (~1M lines); no standalone harness; value on a 6-file corpus is structure, not compression. [MEAS-AUTH, narrow; critical write-up] — [GoPenAI critique](https://blog.gopenai.com/the-71-5x-token-cut-is-measured-on-52-files-the-code-benchmark-is-six-questions-32fc44807837), [Pantheon analysis](https://pantheon-org.github.io/agentic-context/analysis/graphify/)
- CodeGraph (different tool): 7 repos, headless Claude Opus: avg -57% tokens, -35% cost; another write-up says -88% tool calls, -62% tokens (sources disagree). [MEAS-AUTH] — [Medium](https://medium.com/kd-agentic/codegraph-the-open-source-knowledge-graph-that-makes-ai-coding-tools-dramatically-cheaper-190f8b89f8a7)
- Ponytail (minimal-diff style): no independent benchmark found; the plugin's own /ponytail-gain skill claims benchmarked savings, not inspected. [no evidence gathered]
- Official LSP/code-intelligence plugins: unquantified. [OFFICIAL] — [Costs](https://code.claude.com/docs/en/costs)

### Inferences
- Rule of thumb from independent data: tools that attack a small slice of the bill (output text ~, Bash output ~7-30% of input) cannot move total cost much; cache reads are 94-98% of input tokens but only ~26-30% of bill, output and cache writes dominate dollars.
- Tool-reported "tokens saved" counters are unreliable (bytes/4 vs worst-case baseline). Only provider-billed totals on identical tasks count.
- Injected-instruction overhead (~1-1.5k tokens/turn for caveman) is cached after the first turn, so cost is small in dollars, but gains are also small; the real risks are retries, more turns and error loops.
- Graph/index tools plausibly help on large unfamiliar repos (fewer exploratory reads) but evidence is author-run only; the official LSP route is the supported cheap alternative.

### Gaps
- JetBrains posts returned 403; I rely on search summaries and the caveman author's doc, which quotes JetBrains consistently (8.5%, 86 tasks, p=0.82). Exact rtk JetBrains numbers by effort level unconfirmed.
- No benchmark for ponytail or for headroom-style range reading in this environment; no independent graphify/CodeGraph replication.

## 6. Hooks and plugins that trim output

### Takeaway
Official docs endorse PreToolUse hooks that trim noisy command output (tail -n 100, grep ERROR). The rtk results show the risks: only Bash is covered (Read/Grep bypass), unsupported rewrites can create error loops, and savings counters mislead.

### Cited Findings
- Official hook example rewrites `npm test|pytest|go test` to `| tail -n 100`; verify with /hooks and `--debug-file`. [OFFICIAL] — [Costs](https://code.claude.com/docs/en/costs)
- Hook-added context is summarized at compaction; SessionStart hooks matching `compact` can re-inject. [OFFICIAL] — [Context window](https://code.claude.com/docs/en/context-window)
- Failure modes: rtk `find` flag not supported -> 339 consecutive errors, ~9x cost (fixed 0.46.0); more turns (+18% on DeepSeek) offset smaller turns (-7% input). [MEAS-IND] — [Sam Codeman/Quesma](https://www.samcodeman.com/writing/rtk-token-savings-ai-coding-cost-benchmark)
- A tail-N filter can hide the failure cause early in output and cause re-runs (my inference; not measured).

### Inferences
- Narrow, command-specific, reversible hooks (tests, logs, builds) are low risk; blanket proxies that rewrite arbitrary commands carry correctness and error-loop risk.

### Gaps
- No measured data on official-style tail/grep hooks' net savings or re-run rate.

## 7. Prompt-cache-friendly habits

### Takeaway
Well documented officially and the most reliable lever. Keep prefix stable; choose model, effort, fast mode up front; compact at natural breaks; mind TTL (5 min vs 1 h depends on billing).

### Cited Findings
- Cache keyed on exact prefix; order: system prompt + tools, then CLAUDE.md/memory, then conversation. Any change to an earlier layer recomputes everything after. [OFFICIAL] — [Prompt caching](https://code.claude.com/docs/en/prompt-caching)
- Invalidators: model switch, effort change (older models), fast mode toggle, MCP/tool-definition changes when not deferred, plugin MCP changes, bare-tool deny rule without tool search, compaction, many images (oldest batch dropped -> one slow turn per batch), Claude Code upgrade. [OFFICIAL] — same page
- Cache-safe: editing repo files, editing CLAUDE.md mid-session (not reloaded until /clear, /compact or restart), permission mode changes, output style switching (v2.1.251+), skills, /recap, /rewind, spawning subagent. [OFFICIAL] — same page
- TTL: 1 h for main conversation only on a subscription within plan usage; 5 min for API key, cloud provider, usage-credit overage and for all subagent/compaction requests. Set promptCacheTtl=1h (API users) or CLAUDE_CODE_PROMPT_CACHE_TTL (v2.1.242+); 1 h costs a higher write rate, wasteful for short bursts. [OFFICIAL] — same page
- Cache scope: per machine and directory (memory paths and cwd in prefix); parallel sessions in same directory can share. [OFFICIAL] — same page
- Monitor: /usage "Prompt cache (main)" line (v2.1.251+, likely-cause text v2.1.260+); statusline prompt_cache fields. [OFFICIAL] — [Costs](https://code.claude.com/docs/en/costs)
- LLM gateways that strip cache_control make the whole history bill uncached every turn. [OFFICIAL] — [Prompt caching](https://code.claude.com/docs/en/prompt-caching)
- Design rationale blog from Anthropic: "Prompt caching is everything" — [claude.com blog](https://claude.com/blog/lessons-from-building-claude-code-prompt-caching-is-everything) (linked from docs; not fetched).

### Inferences
- Backfiring tactics: switching Opus/Sonnet mid-session or toggling opusplan on a big context; adding/removing MCP servers on models without tool search; compacting after a long idle (cold cache, full reprocess); resuming days-old sessions then compacting; sprinkling fast mode on/off; pasting many screenshots; running a loop or scheduled task on an idle large session.
- Effort switching is now cheap on 5.x models but not on Bedrock/gateway paths.

### Gaps
- No measured $ impact of a cache miss across typical sessions beyond the doc's qualitative statements.

## 8. Benchmarks and case studies with real numbers (index)

### Takeaway
Only a handful of independent end-to-end measurements exist; all show smaller savings than vendor claims.

### Cited Findings
- Quesma/Terminal-Bench rtk: -5% (Fable) / +5% (DeepSeek) cost. [MEAS-IND] — [Sam Codeman](https://www.samcodeman.com/writing/rtk-token-savings-ai-coding-cost-benchmark)
- JetBrains caveman: -8.5% output, ~10% cost ceiling, 86 tasks. [MEAS-IND] — see section 5.
- Towards AI tool search: -64% first request, -46% task. [MEAS-IND, single setup] — [link](https://pub.towardsai.net/claude-code-tool-search-nearly-halves-your-context-bill-a14defdf42f3)
- Subagent billing study: $0.082 vs $0.250 per turn. [MEAS-IND, n=1 author] — [daily.dev](https://daily.dev/posts/the-subagent-tax-measured-23-747-turns-of-real-billing-data-fbixu1ehv)
- Official enterprise averages (not a lever result): ~$13 per developer per active day, $150-250/month, 90% under $30 per active day. [OFFICIAL] — [Costs](https://code.claude.com/docs/en/costs)
- Tracker of 43 tools, 8 public benchmarks, 15 arXiv preprints: [Bruniaux](https://cc.bruniaux.com/token-savings/); other roundup: [lqtiendev](https://lqtiendev.com/posts/claude-code-token-saving-tools/) (not fetched).

### Gaps
- No independent benchmark of CLAUDE.md size, /clear cadence, or skills-vs-CLAUDE.md. No benchmark of opusplan vs single model.

## Ranked catalogue (for report writer; ranking is my judgement from the above)

| # | Lever | Mechanism | Saving and evidence | Quality risk | Setup |
|---|-------|-----------|--------------------|--------------|-------|
| 1 | Keep prefix stable: pick model/effort once, no mid-task switches, compact at breaks | Avoid full uncached re-reads | Qualitative [OFFICIAL]; /usage cache line lets you measure | None | None |
| 2 | /clear between tasks; no idle loops/check-ins | Stops re-reading stale history each turn | Qualitative [OFFICIAL] | Lose context (use /rename,/resume) | None |
| 3 | Default to Sonnet/medium; Opus or high/xhigh only when needed; Haiku subagents | Cuts output/thinking tokens and per-token price | Qualitative [OFFICIAL]; Anthropic's own claim Opus 5.5 medium >= Opus 5 high | Hard tasks degrade at low effort; max overthinks | Low |
| 4 | Tool search on (default), disable unused MCP, prefer CLI over MCP | Fewer tool defs in context | -64% first req, -46% task [MEAS-IND, one setup]; ~85% [Anthropic internal via VentureBeat] | None found | Low |
| 5 | Short CLAUDE.md (<200 lines), workflow detail into skills | Smaller always-on prefix | Unquantified [OFFICIAL] | Missing rules if over-trimmed | Low |
| 6 | Specific prompts, plan mode, verification targets, early rewind | Less exploration and rework | Unquantified [OFFICIAL] | Positive | Low |
| 7 | Subagents for verbose read-only work with small returns, cheap model | Context isolation | Per-turn $0.082 vs $0.250 [MEAS-IND n=1]; teams ~7x [OFFICIAL] | Lossy summaries | Medium |
| 8 | Narrow output-trimming hooks (tail/grep on tests, logs) | Cuts big tool results | "tens of thousands to hundreds" [OFFICIAL, illustrative] | Hides failure cause, re-runs | Medium |
| 9 | LSP/code-intelligence plugins | Fewer exploratory reads | Unquantified [OFFICIAL] | Low | Low |
| 10 | Code graphs/indexes (graphify, CodeGraph) | Fewer exploratory reads | 71.5x [MEAS-AUTH narrow]; -57% tokens/-35% cost [MEAS-AUTH]; no independent replication | Stale index, wrong answers | Medium |
| 11 | Terse-output skills (caveman) | Shorter prose output | ~8.5% output, <=~10% cost [MEAS-IND]; net ~0 in several tests | None measured | Low |
| 12 | Bash-output proxies (rtk) | Compress shell output | -5% to +13% cost in independent tests; counters say 80-90% | Error loops, hidden output | Low-medium |
| 13 | Other proxies (headroom tool, context-mode) | Compress context | Independent: +33% to +72% cost | Unknown | Medium |

Backfires (documented): mid-session model/effort/fast-mode switching; opusplan toggling; non-deferred MCP changes; compacting a cold cache; gateways that drop cache_control; agent-team fan-out; rtk-style rewrites causing retries; trusting tool "tokens saved" counters.
