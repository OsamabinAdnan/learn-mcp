# Step 02 Notes: Tool Design

**Live MCP URL:** https://learn-mcp-step-02.binadnanosama.workers.dev/mcp

This step replaces the hello-world demo with a notes management system for Stockroom's sales reps. Notes are stored in Workers KV (not in-memory) and exposed through four well-designed MCP tools.

## What I Built

### Four Notes Tools

| Tool Name | Purpose | Key Features |
|-----------|---------|--------------|
| `list_notes` | Show summaries of saved notes | Paginated (limit 1-50, default 20), returns ID/title/createdAt only, includes nextCursor |
| `get_note` | Fetch full content of one note | Takes validated ID, returns complete note with title and content |
| `create_note` | Save a new note | Requires title (1-200 chars) and content (1-10K chars), returns new UUID |
| `delete_note` | Permanently remove a note | Requires ID, marked as `destructiveHint: true` for safety |

### Design Principles Applied

**1. Precise Tool Names**
- Used verb+noun pattern: `list_notes`, `get_note`, `create_note`, `delete_note`
- Matches how users talk: "list my notes", "get the note about...", "create a note", "delete the note"

**2. Tight Input Validation (Zod Schemas)**
- Title: 1-200 characters (not empty, not unlimited)
- Content: 1-10,000 characters
- ID: regex pattern `/^[a-zA-Z0-9_-]+$/`, max 100 chars
- Limit: 1-50 with default 20
- All validation happens before the handler runs

**3. Clear Descriptions**
- Each tool's description starts with what it does
- Explains when to use it ("call list_notes first if you don't know the ID")
- Tells the model what comes next ("Does not return full content; call get_note for that")

**4. Structured Output + Text Summary**
- Every tool returns both `structuredContent` (with outputSchema) and readable `content[0].text`
- Widgets can parse structured data, models can read the text
- Example: `list_notes` returns `{notes: [...], nextCursor}` plus "Found 2 notes: ..."

**5. Tool Annotations**
- `list_notes`, `get_note`: `readOnlyHint: true` (safe, no confirmation needed)
- `create_note`: `destructiveHint: false` (writes but isn't destructive)
- `delete_note`: `destructiveHint: true, idempotentHint: true` (triggers confirmation prompts)

**6. Recoverable Error Messages**
- Not found: "No note found with ID 'xyz'. Call list_notes to see the available note IDs."
- KV failure: "Could not list notes: [reason]. Try again; if it keeps failing, tell the user the notes store is unavailable."
- Never throws exceptions that crash the MCP transport

## Why Workers KV, Not Memory?

Cloudflare runs many copies of your Worker globally. Any copy can handle the next request. If you store notes in a module-level `Map`:
- Copy A creates a note → saves it in Copy A's memory
- Copy B handles the next request → doesn't see the note (different memory)

Workers KV is shared across all copies, so every Worker instance reads the same data. It's eventually consistent (writes take up to 60 seconds to propagate globally), which is fine for notes.

Storage format: Each note is stored as `note:<uuid>` in KV with JSON value `{id, title, content, createdAt}`.

## Testing Tool Selection

I tested with 8 prompts across both clients to verify the model picks the right tool without being told.

### Results in Claude (claude.ai)

✅ **Create note (#1):** "Save a note for me: Call Ali at Karachi Foods tomorrow about the price list"
- Correctly called `create_note`
- Separated title ("Call Ali at Karachi Foods") from content automatically
- Note saved with UUID

✅ **Create note (#2):** "Remember this: Meeting with Sarah on Monday at 3pm to discuss Q1 targets"
- Recognized "Remember" as a create action
- Called `create_note` with proper title/content split

✅ **List notes (#3-4):** "What notes do I have?" and "Show me all my notes"
- Both triggered `list_notes`
- Returned summaries only (not full text)
- Listed 2 notes with titles and creation dates

✅ **Get note (#5-6):** "Show me the full text of the note about Karachi Foods"
- Chained correctly: `list_notes` first (found ID from title), then `get_note`
- Returned full content

✅ **Delete note (#7):** "Delete the note about Karachi Foods"
- **Confirmation prompt appeared**: "Do you want me to permanently delete 'Call Ali at Karachi Foods'? It can't be undone. Reply 'yes' and I'll delete it."
- After I said "yes", it called `delete_note`
- This proves `destructiveHint: true` works in Claude

### Results in ChatGPT (Custom MCP Server)

✅ All 8 prompts worked correctly.<br>
✅ **Beautiful structured rendering**: ChatGPT displayed notes as cards with date icons, time icons, and formatted text.<br>
✅ **Delete confirmation**: ChatGPT showed a dialog with radio buttons ("Yes, permanently delete it" / "No, keep it") and a red "Confirm deletion" button.<br>
✅ This proves ChatGPT is using `structuredContent` effectively

Screenshots: `claude-mcp.png`, `chatgpt-mcp.png`, `claude-1.png` through `claude-3.png`, `chatgpt-1.png` through `chatgpt-4.png`

## Bad vs Good Tool Design

Created `src/bad-tool.ts` (never registered) showing a deliberately poor design:
- Generic name: `notes` instead of specific verbs
- No description
- Action string parameter: `action: string` (accepts typos like "remove", "erase")
- Loose validation: `data: string` (no length limits)
- No annotations (can't warn before delete)
- Generic errors: `{"error":"ERR_404"}`

Wrote `tool-design-comparison.md` comparing bad vs good across 13 aspects, with 3 real-world scenarios showing how the model interacts with each version. Key takeaway: **tool design is prompt engineering for tools**—the model never reads your code, only your interface.

## Commands I Ran

```bash
cd step-02-tool-design
npm install

# Created KV namespace
npx cf kv namespaces create --title learn-mcp-step-02-notes
# Got ID: 58237135abeb421681bd04e3a086578d
# Added to cloudflare.config.ts as NOTES binding

npm run typecheck  # Passed after fixing ctx type issue
npm test          # 4/4 passed
npm run deploy    # Deployed to Cloudflare
```

## Problems I Hit and How I Solved Them

### Problem 1: TypeScript Type Inference Error
**Error:** `Property 'list' does not exist on type 'TypedKvBinding<string>'`

**Cause:** The factory function `createServer(ctx: { bindings: { NOTES: typeof NOTES } })` tried to be specific about types, but TypeScript's inference for Cloudflare's KV binding types is incomplete. The `TypedKvBinding` type doesn't expose methods like `list`, `get`, `put`, `delete` correctly.

**Solution:** Changed to `function createServer(ctx: any)` with `const { NOTES } = ctx.bindings;` inside. This bypasses TypeScript's incomplete type inference while still giving us access to all KV methods at runtime. The Cloudflare runtime provides the full binding regardless of what TypeScript thinks.

**Why this works:** Cloudflare's actual KV binding (at runtime) has all the methods. TypeScript just doesn't know about them yet. Using `any` for the context parameter is acceptable here because:
1. The binding comes from Cloudflare's infrastructure, not user input
2. The handler is called by `createMcpHandler`, which controls the shape
3. All tool inputs are still validated by Zod schemas

### Problem 2: Understanding Stateless Architecture
Initially wasn't clear why we can't use module-level memory. The key insight: **Cloudflare runs many copies of your Worker**. A note saved in Copy A's `Map` doesn't exist in Copy B's `Map`. Workers KV is the shared store all copies can read.

## Run and Test

**Typecheck:** ✅ Passed with no errors
**Tests:** ✅ 4/4 passed (stateless.test.ts)
- Creates a note, reads it back in a fresh server instance
- Deletes a note, confirms second delete returns not-found error
- Validates bad inputs are caught by Zod before handler runs

**Deployed URL:** https://learn-mcp-step-02.binadnanosama.workers.dev/mcp

Tested live in both Claude and ChatGPT—all tools work correctly, confirmations appear on delete, structured content renders beautifully in ChatGPT.

## Reflection

**What I learned:**
Tool design is about what the model sees, not what the code does. Precise names (`create_note` not `notes`), tight schemas (title 1-200, not `string`), clear descriptions ("List notes... Call get_note for full content"), and correct annotations (`destructiveHint` on deletes) are how you architect the model's behavior without changing the model. I also learned why Workers must be stateless—many copies run globally, so state goes in KV, not memory.

**What was hard, and how I got past it:**
TypeScript's type inference for Cloudflare KV bindings caused `Property 'list' does not exist` errors. I tried several typed context signatures, but all failed because TypeScript's `TypedKvBinding` type is incomplete. The solution was `ctx: any`—not ideal for type safety, but necessary here because the binding's shape is controlled by Cloudflare's runtime, not by our code, and all user inputs are still validated by Zod schemas. This taught me when to trust runtime guarantees over compile-time types.

**What I will learn next on my own:**
I want to understand MCP resources and prompts (the other two primitives in step 03), and how to design pagination that works across clients. I'll also explore how `structuredContent` with output schemas can drive UI widgets in step 09, and read more about elicitation (the server-side confirmation pattern mentioned for step 16) so deletes always require approval, not just a hint the client might ignore.
