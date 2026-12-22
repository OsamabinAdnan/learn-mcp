# Step 03 notes: Resources and prompts

**Live MCP URL:** https://learn-mcp-step-03.binadnanosama.workers.dev/mcp

In step 02, I built four tools for managing notes. Now Stockroom wants two more capabilities: sales reps should be able to attach specific notes directly to their conversations, and managers need a quick way to request note summaries. This step adds the other two MCP primitives—resources and prompts—so notes can be accessed three different ways depending on who's in control.

## Understanding the three MCP primitives

MCP gives us three ways to expose functionality, each with a different controller:

| Primitive | Control | Implementation in my server |
| --- | --- | --- |
| **Tool** | Model chooses when to call it | `list_notes`, `get_note`, `create_note`, `delete_note` |
| **Resource** | User or app chooses what to attach | Each note available at `note://{id}` |
| **Prompt** | User selects from a menu | `summarize_notes` with optional `tag` filter |

## Files

```
step-03-resources-and-prompts/
├── src/
│   ├── index.ts              # Worker, per-request server factory, four notes tools,
│   │                         # module-level handler reference for notifications
│   ├── schemas.ts            # Centralized Zod schemas with TypeScript types and
│   │                         # JSON Schema for validation
│   ├── resources.ts          # note://{id} resource template: list callback (newest first)
│   │                         # and read callback (formatted note text)
│   └── prompts.ts            # summarize_notes prompt: returns user message template
│                             # with optional tag argument
├── test/
│   ├── resources.test.ts     # Resource tests: list, read, empty list, "not found" (4 tests)
│   ├── prompts.test.ts       # Prompt tests: list, get with/without tag, errors (4 tests)
│   ├── notes.test.ts         # Tool tests from step 02 (5 tests)
│   ├── index.test.ts         # Handler tests (1 test)
│   └── stateless.test.ts     # Concurrent request tests (1 test)
├── claude-1.png              # Claude.ai: Creating 3 notes with MCP server
├── claude-2.png              # Claude.ai: Listing notes in table, 3 notes with IDs
├── claude-3.png              # Claude.ai: Deleting note, 2 remaining
├── chatgpt-1.png             # ChatGPT: Creating 3 notes with success indicator
├── chatgpt-2.png             # ChatGPT: Listing 3 notes with MCP operation code block
├── chatgpt-3.png             # ChatGPT: Deleting note, 2 notes remain
├── claude-mcp.png            # Claude.ai: Plugin connection overview with permissions
├── chatgpt-mcp.png           # ChatGPT: Plugin details page
├── mcp-inspector-server-1.png    # MCP Inspector: Server connection
├── mcp-inspector-tools-2.png     # MCP Inspector: Tools tab with badges
├── mcp-inspector-prompts-3.png   # MCP Inspector: Prompts tab with message template
└── mcp-inspector-resources-4.png # MCP Inspector: Resources tab with note://{id}
```

## Setup and Build

```bash
cd step-03-resources-and-prompts
npm install

# Created KV namespace for step 03
npx cf kv namespaces create --title learn-mcp-step-03-notes
# Got ID and added to cloudflare.config.ts as NOTES binding

npm run typecheck  # Passed
npm test          # 15/15 passed
npm run deploy    # Deployed to https://learn-mcp-step-03.binadnanosama.workers.dev/mcp
```

All 15 tests pass. The notes live in their own KV namespace, `learn-mcp-step-03-notes`, so step 02 keeps its notes while it is graded.

## What was added

- **Resource template `note://{id}`.** `resources/list` returns all notes sorted newest first, each with its `note://{id}` URI, title as the name, creation date as the description, and `text/plain` MIME type. `resources/read` returns the note's full text formatted as "Title\n\nCreated: ...\n\nContent". A missing note returns a proper error instead of crashing.

- **List-changed notifications.** `create_note` and `delete_note` call the handler's notify controls (`notify.resourcesChanged()`), so clients with an open `subscriptions/listen` stream are told the resource list changed and can refresh.

- **Prompt `summarize_notes`.** A ready-made message template with an optional `tag` argument. When a user picks it, the prompt returns a user message instructing the model to: (1) gather notes using `list_notes` tool and any attached `note://` resources, (2) read full content with `get_note` or attached resources, (3) filter for notes related to the tag after reading them, and (4) write a summary grouped by topic/customer with action items. The prompt does no work itself—it's just a message template for the model.

- **Code refactoring.** Separated concerns into modules: `src/schemas.ts` holds all Zod schemas, `src/resources.ts` registers the resource template, `src/prompts.ts` registers the prompt, and `src/index.ts` ties them together with the tools.

- **Schema portability fix.** Changed `nextCursor` from `.nullable()` to `.optional()` to avoid the "type is an array" warning in MCP Inspector. Returns `undefined` instead of `null` when no more pages exist. Result: 0 errors, 0 warnings.

## Why the list-changed notification only reaches clients with open subscriptions/listen streams

MCP notifications work as **push messages over Server-Sent Events (SSE)**, not as stored messages you can retrieve later. The server calls `handler.notify.resourcesChanged()` after creating or deleting a note. This sends `notifications/resources/list_changed` to every client that has a `subscriptions/listen` stream open **right now** on this same handler.

Since the server rebuilds itself fresh for every request, notifications can only travel through connections that are already open—specifically, through a `subscriptions/listen` stream that a client opened on this running Worker copy. If a client connects to a different Worker copy, or isn't listening when the change happens, it won't get that notification. This works fine because clients can always call `resources/list` to see the current state, so notifications are optimization hints rather than critical messages.

### Watching the notification arrive (curl)

Start `npm run dev`, then in **Git Bash Terminal 1**, open a subscription stream and leave it running:

```bash
curl -N \
  -H "Content-Type: application/json" \
  -H "Accept: text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"subscriptions/listen"}' \
  http://localhost:5173/mcp
```

The connection stays open. In **Git Bash Terminal 2**, create a note while Terminal 1 is still running:

```bash
curl -X POST http://localhost:5173/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"create_note","arguments":{"title":"Test Notification","content":"This should trigger a notification"}}}'
```

**Terminal 1 immediately shows** the `notifications/resources/list_changed` message, proving the notification reached the active listener. Press Ctrl+C in Terminal 1 to stop it. If you close Terminal 1 first and then create a note, the notification goes nowhere (no active listener), demonstrating that notifications are ephemeral.

## Why MCP prompts are rarely used today, and how skills over MCP differ

Prompts are still in the MCP spec and not deprecated, but few servers ship them today. The modern way to provide reusable procedures is **skills served over MCP** (step 10).

### The problems with prompts

| Issue | Why it matters |
| --- | --- |
| **User must find and pick them** | Each client shows prompts differently (a "/" menu, a "+" menu, or not at all), so many users never discover them |
| **Only a starting message** | A prompt can't load additional instructions later in the conversation when the model actually needs them |
| **Uneven client support** | Some clients don't show prompts at all, so a procedure shipped only as a prompt may not reach some users |
| **Static templates** | Prompts are just pre-written messages with arguments, with no logic or dynamic behavior |

### How a skill over MCP is different

A **skill served over MCP** (step 10) is a folder of instructions published as a `skill://` resource that the model can read when it needs them:

| | Prompt | Skill over MCP |
| --- | --- | --- |
| **Who picks it** | The user, from a menu | The model, when the task needs it (or the user can explicitly request it) |
| **When it loads** | Once, at the start, as a message | On demand, at any point in the conversation, and only the parts needed |
| **How it loads** | Pre-written message template | Dynamic instructions read through `resources/read` |
| **Across clients** | Depends on each client's prompt menu UI | Works through standard `resources/read`, which every resource-capable client supports |

The `summarize_notes` prompt in this step is a simple message template. In step 10, the same functionality should become a skill that the model loads automatically when asked to summarize notes and works consistently across Claude, ChatGPT, and other clients.

## Tool, resource or prompt? A review of every feature

| Feature | Primitive | Who controls it | Why this is the right primitive |
| --- | --- | --- | --- |
| `list_notes` | **Tool** | Model | The model needs to autonomously browse and filter notes during its work. Supports pagination with cursor. |
| `get_note` | **Tool** | Model | The model chooses which specific note to read in the middle of a task, based on the note ID it learned from listing or context. |
| `create_note` | **Tool** | Model | **Side effect:** Creates data. Anything that modifies state must be a tool so the model can decide when to execute it. |
| `delete_note` | **Tool** | Model | **Destructive side effect:** Permanently removes data. Must be a tool with `destructiveHint: true` so clients can warn users. |
| `note://{id}` | **Resource** | User/App | Read-only reference data the user explicitly chooses to attach to the conversation. The app shows browsable notes; the user picks which ones to include. |
| `summarize_notes` | **Prompt** | User | A repeated request the user initiates from a menu. Returns a message template that instructs the model how to gather and summarize notes. In step 10 this should become a skill. |

**Why keep both `get_note` tool and `note://` resource:**
- The tool works in **every client** (all clients support tools)
- The resource gives the user **explicit control** over what the model sees
- Client support for resources varies, so the tool is a universal fallback

**Suggested moves:** Move the summary procedure into a skill in step 10. Keep both the tool and resource for reading notes, as they serve different purposes and ensure maximum compatibility.

## Testing in each client

Tested on 2026-12-22.

### MCP Inspector (local testing at http://localhost:5173/mcp)

All three primitives work correctly:

- **Tools** (`mcp-inspector-tools-2.png`): All four tools listed. The `list_notes` tool shows READ-ONLY and IDEMPOTENT badges. Schema validation: **0 errors, 0 warnings** after the portability fix.

- **Resources** (`mcp-inspector-resources-4.png`): The `note` template listed under Templates (1) with URI pattern `note://{id}`. You enter an ID to read that note's text.

- **Prompts** (`mcp-inspector-prompts-3.png`): The `summarize_notes` prompt works with optional `tag` argument. With `tag: "customer"` it returns a message telling the model to list notes, read them, filter for "customer", and write a summary.

- **Connection** (`mcp-inspector-server-1.png`): Connected to `learn-mcp-server-step-03` via Streamable HTTP, MCP protocol 2025-11-25. Right panel shows successful message exchanges.

### ChatGPT

Connected through ChatGPT Plugins (developer mode) to the deployed server.

**Tools:** ✅ Work perfectly

- `chatgpt-1.png`: Created 3 notes successfully with green success indicators
- `chatgpt-2.png`: Listed 3 notes in a table, showing "MCP operation performed" with the tool call
- `chatgpt-3.png`: Deleted Islamabad Traders note, 2 notes remain
- `chatgpt-mcp.png`: Plugin details showing developer info and version

**Resources:** ⚠️ Partial support

You can type a `note://` URI manually and ChatGPT reads it without calling `get_note`. But there's no UI to browse which notes exist—you have to know the ID already.

**Prompts:** ❌ Not accessible

No `/` menu. When I asked to run `summarize_notes`, ChatGPT treated it as plain English and called tools manually instead. It said: "The summarize_notes prompt itself is not exposed."

### Claude.ai web

Connected through a Claude project.

**Tools:** ✅ Work correctly

- `claude-1.png`: Created 3 notes, shows "Used learn-mcp-step-03" dropdown with tool calls
- `claude-2.png`: Listed notes in a table, then fetched one note's full details
- `claude-3.png`: Deleted a note, then listed the 2 remaining ones
- `claude-mcp.png`: Connection page showing connector URL and tool permissions (get_note/list_notes read-only, create_note/delete_note write)

**Resources:** ❌ Not shown

Claude said the server doesn't support resources, but that's wrong—curl verification (shown earlier) proves they work. The client just doesn't show them yet.

**Prompts:** ❌ Not shown

Same issue: the server has the prompt, but Claude.ai web doesn't offer a prompt menu.

### Client support summary (December 2026)

| Client | Tools | Resources | Prompts | Notes |
| --- | --- | --- | --- | --- |
| **MCP Inspector** | ✅ Full | ✅ Full | ✅ Full | Baseline verification - everything works |
| **ChatGPT** | ✅ Full | ⚠️ Partial | ❌ None | Can read `note://` URIs if typed manually; no browse UI; no prompt menu |
| **Claude.ai web** | ✅ Full | ❌ Not shown | ❌ Not shown | Server works; client UI not rolled out yet |

**What this means:** Tools work everywhere. Resources and prompts are newer, so not every client shows them yet. The MCP spec says "Clients MAY implement any subset of features," so this is expected. The server is correct—it's just client adoption catching up.

## Reflection

**What I learned:** The three MCP primitives aren't just technical distinctions—they're about control. Tools give the model autonomy to call operations when needed. Resources give users explicit control over what context to attach. Prompts provide ready-made starting points for repeated requests. The biggest surprise was learning that server implementation being correct doesn't guarantee features show up in every client—and that's intentional. MCP lets clients choose which features to support, making tools the universal primitive and resources/prompts optional enhancements.

**What was hard and how I got past it:** The schema portability warning was confusing because `.nullable()` is valid Zod and tests passed. I tried `.union()` and `.or()` without success before finding the solution: use `.optional()` and return `undefined`. The bigger challenge was understanding that Claude.ai saying "doesn't support resources" wasn't my bug. Direct curl verification proved the server works correctly—this is just a client UI limitation that's documented as expected behavior in the MCP spec.

**What I will learn next on my own:** I want to understand why skills over MCP have largely replaced prompts. The comparison shows skills are model-loaded rather than user-initiated, but I need to see the technical mechanism—how does the model discover and load a skill at the right moment? Before step 10, I'll read the MCP skills documentation and look at real-world skill implementations to understand this pattern in production.
