# Claude Code product token spend and Pro usage limits (as of 2026-12-04, Claude Code ~2.1.33x)

Note: pages were read through a summarizing fetch tool (WebFetch); some pages were truncated (noted as gaps). All sources official unless marked community.

## 1. What a Claude Code request contains

### Takeaway
Every request re-sends the whole prefix (system prompt + tool definitions, CLAUDE.md/auto memory/unscoped rules, all prior messages and tool results) plus the new message; prompt caching makes the unchanged prefix cheap but it is still re-read each request. MCP tool bodies are deferred by default, so only names and server instructions are always present.

### Cited Findings
- Each message = new API request; Claude Code re-sends full context: system prompt, project context, every prior message and tool result, new message. Cache order: (1) system prompt incl. core instructions + tool definitions, (2) project context = CLAUDE.md, auto memory, unscoped rules, (3) conversation. — [Prompt caching](https://code.claude.com/docs/en/prompt-caching)
- Before you type, context holds: system prompt, auto memory (MEMORY.md), environment info, MCP tool names, skill descriptions, user + project CLAUDE.md; optionally output style, --append-system-prompt text, AGENTS.md. Illustrative example sizes (not real): system prompt 4,200 tok; MEMORY.md 680; env 280; MCP names 120; skill descriptions 450; user CLAUDE.md 320; project CLAUDE.md 1,800. — [Context window](https://code.claude.com/docs/en/context-window)
- Path-scoped rules (`paths:` frontmatter) and nested CLAUDE.md load on demand into message history when a matching file is read/edited; PostToolUse hook output is added to context after each edit. — [Context window](https://code.claude.com/docs/en/context-window)
- MCP tool definitions are deferred by default (tool search); only tool names and server instructions load at session start; no fixed per-server tool cap. — [MCP](https://code.claude.com/docs/en/mcp), [Costs](https://code.claude.com/docs/en/costs)
- Tool-search mode via `ENABLE_TOOL_SEARCH`: default on; `auto` loads tools upfront while definitions total <10% of context window, `auto:N` sets threshold, `false` disables. Tool search needs Opus 4/Sonnet 4/Haiku 4.5+; earlier models load all MCP tools upfront. — [MCP](https://code.claude.com/docs/en/mcp)
- MCP description limits: server instructions and non-deferred tool descriptions capped at 4,096 chars; description of a tool loaded via tool search 16,384 chars (before v2.1.296 the short cap was 2,048). Override: `CLAUDE_CODE_MAX_MCP_DESCRIPTION_LENGTH`. — [MCP](https://code.claude.com/docs/en/mcp)
- Skills: description (+when_to_use) listed in context each turn, truncated at 1,536 chars each; body loads only on invoke and then stays in the conversation; `disable-model-invocation: true` removes the description from context. SKILL.md advice: under 500 lines. — [Skills](https://code.claude.com/docs/en/skills)
- Skill listing is rebuilt and re-injected after compaction (v2.1.304+); invoked skill bodies re-injected capped 5,000 tokens each, 25,000 total. After compaction Claude Code re-reads up to 5 recently touched files (>5,000 tokens come back as path reference only). — [Context window](https://code.claude.com/docs/en/context-window)
- Hook/skill/plan-mode/output-style changes are appended as conversation messages so they keep the cached prefix intact; editing CLAUDE.md mid-session does not change the loaded copy until /clear, /compact or restart. — [Prompt caching](https://code.claude.com/docs/en/prompt-caching)
- Output of tool results: `BASH_MAX_OUTPUT_LENGTH` default 30000 chars (max 150000); `CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS` default 25,000; MCP output default max 25,000 tokens (`MAX_MCP_OUTPUT_TOKENS`), warning at 10,000, results >50,000 chars saved to file unless tool sets `anthropic/maxResultSizeChars`. — [Env vars](https://code.claude.com/docs/en/env-vars), [MCP](https://code.claude.com/docs/en/mcp)
- /usage "Plan usage breakdown" attributes recent usage to skills, subagents, plugins, MCP servers and gives recommendations (e.g. "Trim CLAUDE.md · 49k tokens per request"); `f` applies fixes (v2.1.305+). — [Costs](https://code.claude.com/docs/en/costs)
- Background token use: session recap, idle compaction, prompt suggestions (mostly cache reads; skipped near limit), scheduled/`/loop` tasks, background command check-ins, cross-session messages, goal check-ins (`CLAUDE_CODE_GOAL_CHECKIN_MINUTES=0` turns off) each send full context. — [Costs](https://code.claude.com/docs/en/costs)

### Inferences
- Constant per-request overhead = system prompt + built-in tool defs + CLAUDE.md + memory + skill descriptions + MCP names; trimming these cuts cost on every request (and on every subagent that loads CLAUDE.md).

### Gaps
- Actual token size of the real system prompt and built-in tool definitions: docs give only illustrative 4,200 tok; not found as an authoritative number. Use `/context`.
- Total skill-listing budget variable/size, SessionStart/UserPromptSubmit hook injection limits, and system-reminder specifics: not retrieved (page sections truncated). Local reference.md grep was not completed.

## 2. Subagents

### Takeaway
Each subagent starts a fresh context (own prompt, task message, CLAUDE.md, git status), makes its own requests against the same plan limits, and first request does not read the parent's cache. Verbose work is cheaper for the main context, not free for limits.

### Cited Findings
- Non-fork subagent starts with: agent's markdown body + env details (NOT the Claude Code system prompt), the delegation prompt, full CLAUDE.md hierarchy (except Explore/Plan/web-fetch; `omitClaudeMd: true` skips), git status snapshot (Explore/Plan skip; `includeGitInstructions`), only preloaded `skills` (up to 32), sibling roster if it has SendMessage. Not inherited: history, output style, auto memory. Tools: inherits built-in and MCP, narrowed by `tools`/`disallowedTools`. — [Subagents](https://code.claude.com/docs/en/sub-agents)
- Built-ins: Explore (read-only; model = parent's, but on Anthropic subscriptions/Console/ANTHROPIC_BASE_URL it runs on `opus` alias), Plan (parent's model), general-purpose (parent's), statusline-setup (Sonnet), claude-code-guide (Haiku), web-fetch (Haiku). A user/project agent named `Explore` with `model: haiku` overrides it. `CLAUDE_CODE_DISABLE_EXPLORE_PLAN_AGENTS` disables them. — [Subagents](https://code.claude.com/docs/en/sub-agents), [Env vars](https://code.claude.com/docs/en/env-vars)
- Model precedence: Agent-call `model` param > definition `model` (or inherit) > `CLAUDE_CODE_SUBAGENT_MODEL` > main model. `CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1` forces one model; alone `CLAUDE_CODE_SUBAGENT_MODEL` does not change Explore/Plan. — [Subagents](https://code.claude.com/docs/en/sub-agents)
- Subagent requests count toward the same usage limits; descriptions of non-built-in agents warn at >15,000 tokens combined; subagent output returns to main context. — [Subagents](https://code.claude.com/docs/en/sub-agents), [Costs](https://code.claude.com/docs/en/costs)
- Subagent first request misses parent cache (different prefix); subagents get 5-min TTL on subscription unless `CLAUDE_CODE_SUBAGENT_PROMPT_CACHE_TTL=1h`/`subagentPromptCacheTtl`; a fork inherits parent prefix and reads parent's cache. — [Prompt caching](https://code.claude.com/docs/en/prompt-caching)
- Example: subagent used 9,890 tokens in its own window while only ~420 summary tokens returned to main. Agent teams ~7x tokens of a standard session (plan mode teammates); `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1` enables. — [Context window](https://code.claude.com/docs/en/context-window), [Costs](https://code.claude.com/docs/en/costs)
- Limits: `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` (default >=20), `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH` (3). — [Env vars](https://code.claude.com/docs/en/env-vars)

### Inferences
- Subagent wins when output is large and only a summary matters; loses on small tasks (fixed startup cost + cold cache + CLAUDE.md reload). Explore defaulting to Opus on subscriptions can burn Pro allowance faster than expected; override with a Haiku `Explore` agent.

### Gaps
- Whether a subagent receives the main session's skill listing: page says unspecified; it can still call Skill tool for unlisted skills.
- Exact tool-definition token cost of a subagent start: not documented.

## 3. Commands, features, settings and env vars

### Takeaway
Key levers: /usage (not /cost), /context, /compact, /clear, /model, effort, /autocompact, plan mode, deferral of MCP, hooks, CLAUDE.md trimming.

### Cited Findings
- `/usage` shows Session block (token/cost estimate; API-oriented, not billing for subscribers), plan usage bars, attribution and recommendations; `/context` shows live per-category breakdown. `/cost` is not named in the current costs page (its content is now in /usage) — [Costs](https://code.claude.com/docs/en/costs), [Context window](https://code.claude.com/docs/en/context-window). (Treat "/cost removed/merged" as inference; not stated explicitly.)
- /clear resets session totals (since v2.1.211) and avoids stale-context cost; `/compact [focus]` summarises (request itself is large; cheap if cache warm, costly after idle past TTL); CLAUDE.md "Compact instructions" section customizes compaction. — [Costs](https://code.claude.com/docs/en/costs), [Prompt caching](https://code.claude.com/docs/en/prompt-caching)
- Auto-compact: `/autocompact <size>` (>=100k; `auto` default), `--autocompact`, `autoCompactWindow` setting, `CLAUDE_CODE_AUTO_COMPACT_WINDOW`, `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`, `CLAUDE_CODE_MAX_CONTEXT_TOKENS`, `DISABLE_COMPACT`. On native-1M models the `auto` window is 400K (compaction at ~367K); full 1M via `/autocompact 1M` (~967K). Sonnet/Opus 4.6 without extended context compact at 200K; `CLAUDE_CODE_DISABLE_1M_CONTEXT=1` holds to 200K. — [Model config](https://code.claude.com/docs/en/model-config), [Env vars](https://code.claude.com/docs/en/env-vars)
- Idle compaction: `idleCompaction` setting (v2.1.290+), `CLAUDE_CODE_IDLE_COMPACT_MIN_TOKENS` default 200000. — [Prompt caching](https://code.claude.com/docs/en/prompt-caching), [Env vars](https://code.claude.com/docs/en/env-vars)
- Model aliases: default, best (=opus), fable, sonnet, opus, haiku, [1m] variants, opusplan (Opus in plan mode, Sonnet for execution; `opusplan[1m]` v2.1.265+). Each plan-mode toggle under opusplan = model switch = cold cache. — [Model config](https://code.claude.com/docs/en/model-config), [Prompt caching](https://code.claude.com/docs/en/prompt-caching)
- Aliases resolve (Anthropic API): opus -> Opus 5.5, sonnet -> Sonnet 5.5, haiku -> Haiku 5.5. Pro `default` is Opus 5.5 (before v2.1.280 Pro defaulted to Sonnet 5). — [Model config](https://code.claude.com/docs/en/model-config)
- Effort: low/medium/high/xhigh/max; default `medium` for Opus 5.5, Sonnet 5.5, Haiku 5.5, Fable 5.2; `/effort`, `--effort`, `CLAUDE_CODE_EFFORT_LEVEL`, `effortLevel` setting (max not persistable). Changing effort keeps cache on Opus 5.5/Sonnet 5.5/Haiku 5.5 (API key or subscription). — [Model config](https://code.claude.com/docs/en/model-config), [Prompt caching](https://code.claude.com/docs/en/prompt-caching)
- Thinking: on by default; cannot be disabled on Opus 5.5/Sonnet 5.5/Haiku 5.5/Fable. `MAX_THINKING_TOKENS` only for fixed-budget models; `CLAUDE_CODE_DISABLE_THINKING=1`; adaptive models ignore nonzero budgets (use effort). — [Costs](https://code.claude.com/docs/en/costs), [Env vars](https://code.claude.com/docs/en/env-vars)
- Output cap: `CLAUDE_CODE_MAX_OUTPUT_TOKENS`; turns: `CLAUDE_CODE_MAX_TURNS`; retries `CLAUDE_CODE_MAX_RETRIES` (10). — [Env vars](https://code.claude.com/docs/en/env-vars)
- Feature switches reducing context/background calls: `CLAUDE_CODE_DISABLE_CLAUDE_MDS`, `CLAUDE_CODE_DISABLE_AUTO_MEMORY`, `CLAUDE_CODE_DISABLE_BUNDLED_SKILLS`, `CLAUDE_CODE_DISABLE_CRON`, `CLAUDE_CODE_DISABLE_FAST_MODE`, `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS`, `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`, `CLAUDE_CODE_DISABLE_ATTACHMENTS`, `CLAUDE_CODE_DISABLE_EXPLORE_PLAN_AGENTS`. Haiku (`ANTHROPIC_DEFAULT_HAIKU_MODEL`) is also used for background functionality. — [Env vars](https://code.claude.com/docs/en/env-vars), [Model config](https://code.claude.com/docs/en/model-config)
- Prompt caching controls: `DISABLE_PROMPT_CACHING[_HAIKU|_SONNET|_OPUS|_FABLE]`, `CLAUDE_CODE_PROMPT_CACHE_TTL`, `CLAUDE_CODE_SUBAGENT_PROMPT_CACHE_TTL` (v2.1.242+), `ENABLE_PROMPT_CACHING_1H`, `FORCE_PROMPT_CACHING_5M`. Default TTL: 1h for main conversation on subscription within plan usage; 5 min for everything else and for API/credits. — [Prompt caching](https://code.claude.com/docs/en/prompt-caching)
- Cache invalidators: model switch, effort change (most models), fast mode toggle, MCP add/remove when not deferred, plugin MCP, denying a whole tool (when not deferred), compaction, many images, Claude Code upgrade. Cache-safe: file edits, CLAUDE.md edits, permission mode, output style (v2.1.251+), skills, /recap, /rewind. — [Prompt caching](https://code.claude.com/docs/en/prompt-caching)
- Plan mode (Shift+Tab) avoids re-work; `/rewind` restores; hooks can pre-filter output (PreToolUse example trimming tests to last 100 lines); code-intelligence plugins reduce file reads; keep CLAUDE.md under 200 lines, move workflows to skills. — [Costs](https://code.claude.com/docs/en/costs)
- Fast mode/memory/output-styles detail: only cache behavior retrieved (see above); fast mode billed at fast-mode rates, may draw usage credits (see Costs link "fast mode spend").

### Inferences
- Setting `CLAUDE_CODE_SUBAGENT_MODEL=haiku` + `_FORCE=1` and a Haiku Explore agent is the documented subagent cost lever.

### Gaps
- Dedicated pages for output styles, memory, fast mode, hooks, settings-reference not fetched (call budget). CHANGELOG not fetched. `/cost` status unconfirmed.

## 4. Pro plan limits

### Takeaway
Pro has a 5-hour session limit (starts at first message) and a weekly limit shared across claude.ai, Claude Code and Desktop. Model choice, effort and conversation length affect consumption, but Anthropic publishes no per-model multiplier for Pro.

### Cited Findings
- Session limit resets 5 hours after first message; weekly limit resets weekly (reset time fixed to account); usage across claude.ai, Claude Code, Desktop shares one limit; factors: conversation length/complexity, features, model, effort. Anthropic may adjust limits. — [Usage and length limits](https://support.claude.com/en/articles/11647753-how-do-usage-and-length-limits-work)
- Pro: Claude and Claude Code share limits, IDE usage counts; "Usage limit reached · wrapping up" lets Claude Code finish a step, once per weekly period on Pro, counts to weekly. — [Claude Code with Pro/Max](https://support.claude.com/en/articles/11145838-using-claude-code-with-your-pro-or-max-plan), [Interactive mode](https://code.claude.com/docs/en/interactive-mode)
- Session and weekly limits are shared across all models; switching model cannot restore access. Separate "Opus limit"/"Sonnet limit" messages apply per model family and switching to another family keeps you working. — [Costs](https://code.claude.com/docs/en/costs) (paraphrasing "When a developer asks about a limit"); [Errors](https://code.claude.com/docs/en/errors)
- Context re-read cost: Claude Code re-reads full history each request at cached rate, so a one-line question in a long session still draws on the plan; first message after cache lifetime reprocesses everything. — [Costs](https://code.claude.com/docs/en/costs)
- Help center: usage factors include message length, attachment size, conversation length, tool use, model, effort, artifacts, multi-step tasks; reused project content counts less when cached, first message after a long break counts cached content in full again. Tips: batch, be specific, send complete content, track in Settings > Usage, turn off thinking/connectors when not needed. — [Usage limit best practices](https://support.claude.com/en/articles/9797557-usage-limit-best-practices), [Usage and length limits](https://support.claude.com/en/articles/11647753-how-do-usage-and-length-limits-work)
- Options at limit: usage credits (`/usage-credits`), upgrade to Max, API credits, wait; v2.1.234+ can wait and auto-continue after reset (`/rate-limit-options`, `autoContinueAtUsageLimit`). — [Costs](https://code.claude.com/docs/en/costs), [Interactive mode](https://code.claude.com/docs/en/interactive-mode)
- Pro model access: `default` = Opus 5.5 on Pro; Fable not default, may bill to usage credits; Opus/Sonnet 4.6 1M requires usage credits on Pro. — [Model config](https://code.claude.com/docs/en/model-config)
- A web search snippet says Anthropic doubled Claude Code's five-hour limits for Pro/Max/Team (~50 days before today); not verified on the page itself — [Anthropic news](https://www.anthropic.com/news/higher-limits-spacex) (snippet only; unverified).

### Inferences
- Because Pro default is Opus 5.5, switching routine work to Sonnet/Haiku is the main available lever; docs say model matters but give no ratio. Cache reads: docs say cached rate is billed lower and help center says cached project content "counts less"; whether cache reads count at all toward plan limits is not stated precisely.

### Gaps
- Per-model consumption ratios (Opus vs Sonnet vs Haiku) for Pro: not published in sources retrieved.
- Whether cache read tokens are counted/at what weight toward subscription limits: not stated.
- Exact Pro session/weekly size: not published. Errors page limit section (655K chars) only partly read. Peak-hour effects: not mentioned in sources.

## 5. Monitoring tools

### Takeaway
Official: /usage, /context, status line, /insights, OpenTelemetry; community: ccusage.

### Cited Findings
- Status line can show context and cost (`prompt_cache` and `current_usage` fields); `/usage` "Prompt cache (main)" line (v2.1.251+); `/insights` HTML report (`~/.claude/usage-data/report.html`); settings > Usage on claude.ai for bars; OpenTelemetry for orgs; Team/Enterprise analytics. — [Costs](https://code.claude.com/docs/en/costs), [Prompt caching](https://code.claude.com/docs/en/prompt-caching)
- `/usage` figures are local estimates from session history on this machine at list price; other devices/claude.ai not included. — [Costs](https://code.claude.com/docs/en/costs)
- ccusage (community): `npx ccusage` with daily/weekly/monthly/session/blocks (5-hour windows)/statusline; reads local logs; shows tokens with cache create/read split and USD cost using LiteLLM pricing; README does not say how cost relates to subscription. — [ccusage](https://github.com/ryoppippi/ccusage) (community)

### Inferences
- ccusage dollar figures are API-equivalent, not plan-limit percentage.

### Gaps
- Other community tools not researched.
