# Tool Design Comparison: Why Precision Matters

The model never reads your code. It sees **only** what you put in the tool's name, description, input schema, and annotations. This file compares a deliberately bad `notes` tool in [`src/bad-tool.ts`](src/bad-tool.ts) (never registered) with the four well-designed tools in [`src/index.ts`](src/index.ts).

## What the Model Sees

### Bad Design: `notes`
```typescript
Name: "notes"
Description: (none)
Input: { action: string, data?: string }
Output: (no schema)
Annotations: (none)
```

### Good Design: Four Separate Tools
```typescript
1. Name: "list_notes"
   Description: "List notes as short summaries (ID, title, creation time), newest first..."
   Input: { limit?: number (1-50, default 20), cursor?: string }
   Output: { notes: Array<{id, title, createdAt}>, nextCursor: string | null }
   Annotations: readOnlyHint: true, destructiveHint: false

2. Name: "get_note"
   Description: "Get the full content of one note by its ID..."
   Input: { id: string (regex: /^[a-zA-Z0-9_-]+$/) }
   Output: { note: {id, title, content, createdAt} }
   Annotations: readOnlyHint: true, destructiveHint: false

3. Name: "create_note"
   Description: "Create a new note with a title and content..."
   Input: { title: string (1-200 chars), content: string (1-10000 chars) }
   Output: { note: {id, title, content, createdAt} }
   Annotations: readOnlyHint: false, destructiveHint: false

4. Name: "delete_note"
   Description: "Permanently delete one note by its ID. This cannot be undone..."
   Input: { id: string (regex: /^[a-zA-Z0-9_-]+$/) }
   Output: { deleted: {id, title} }
   Annotations: readOnlyHint: false, destructiveHint: true
```

## Real-World Interaction Examples

### Example 1: Creating a Note

**User says:** *"Save a note: Call Sarah at 3pm"*

#### With Bad Tool
```
1. Model searches loaded tools for "save" or "note"
   → claude.ai's tool search may not load "notes" (too generic)
   → If loaded, model sees no description of what "action" values exist

2. Model guesses:
   notes(action: "create", data: "Call Sarah at 3pm")
   
3. Server receives one string with no structure
   → Creates: {"id": "abc", "data": "Call Sarah at 3pm", "createdAt": "..."}
   → No separate title field
   
4. Response: {"status":"OK","id":"abc"}
   → Model tells user: "I saved your note with ID abc"
   → But there's no title, so listing notes later shows gibberish
```

#### With Good Tools
```
1. Model searches for "save" or "note"
   → "create_note" matches (verb + noun in user's words)
   → Description says: "Create a new note with a title and content"

2. Model sees required fields: title (1-200), content (1-10000)
   → Separates title from content automatically
   
3. Call:
   create_note(title: "Call Sarah", content: "Call Sarah at 3pm")
   
4. Zod validates: ✅ title length OK, ✅ content length OK

5. Response: 
   Text: "Created note 'Call Sarah' with ID: abc"
   Structured: {"note": {"id":"abc","title":"Call Sarah",...}}
   
6. Model tells user: "I saved your note 'Call Sarah'"
```

---

### Example 2: Deleting a Note

**User says:** *"Delete the note about Sarah"*

#### With Bad Tool
```
1. Model calls list first (guesses action: "list")
   → Response: ["note:abc", "note:def", "note:xyz"]
   → Raw KV keys, no titles
   → Model has to call get for each key to find "Sarah"

2. Model guesses action values: "remove"? "delete"? "erase"?
   → Tries: notes(action: "delete", data: "abc")
   → No destructiveHint, so host doesn't ask user for confirmation

3. If model typed "remove" instead:
   → Response: {"error":"ERR_INVALID_ACTION"}
   → Model tries again: "erase"? "del"?
   
4. Eventually succeeds: {"status":"DELETED"}
   → User never confirmed (no annotation)
```

#### With Good Tools
```
1. Model calls list_notes()
   → Response includes titles:
   Text: "Found 3 notes:
          - **Call Sarah** (ID: abc)
          - **Meeting notes** (ID: def)
          - **Project plan** (ID: xyz)"
   Structured: {"notes": [{id:"abc", title:"Call Sarah",...}], ...}

2. Model identifies ID from title: "abc"

3. Model sees delete_note has destructiveHint: true
   → Claude/ChatGPT asks user: "Delete 'Call Sarah'? This cannot be undone."
   → User confirms

4. Call: delete_note(id: "abc")
   → Response: "Deleted note 'Call Sarah' (ID: abc)"
```

---

### Example 3: Invalid Input

**User says:** *"Get note with a really long ID that someone pasted from somewhere: `abc123...` (500 characters)"*

#### With Bad Tool
```
1. Call: notes(action: "get", data: "abc123...×500")
   → Zod accepts any string (no max length)
   → KV lookup with 500-char key
   
2. Response: {"error":"ERR_404"}
   → Model tells user: "The server couldn't find that note"
   → No hint that the ID format is wrong
   
3. Model tries variations, all fail
```

#### With Good Tools
```
1. Call: get_note(id: "abc123...×500")
   → Zod rejects: max 100 characters
   
2. Zod error message:
   "String must contain at most 100 character(s)"
   
3. Model sees the constraint and tells user:
   "That ID is too long. Note IDs are shown by list_notes."
```

---

## Side-by-Side Comparison

| Aspect | Bad: `notes` | Good: `list_notes`, `get_note`, `create_note`, `delete_note` |
|--------|-------------|--------------------------------------------------------------|
| **Discoverability** | Generic "notes" may not appear in claude.ai tool search for "save", "create", "show my notes" | Verb+noun matches user vocabulary: "list", "create", "delete" |
| **Model's understanding** | No description = model guesses what `action` values exist | Each description starts with what it does, when to use it, and what to call first |
| **Separation of concerns** | One tool doing four jobs, same schema for read and delete | One tool per job, each with its own schema and annotations |
| **Input validation** | `action: string` accepts typos ("remove", "erase") that fail later with cryptic codes | Enum constraints mean impossible to call wrong action; typos caught by Zod before handler runs |
| **Field constraints** | `data: string` accepts 100KB of text, no structure | Title 1-200 chars, content 1-10K, limit 1-50, ID regex, all validated before handler |
| **Early failure** | Bad input reaches handler, produces runtime error | Zod validation fails fast with clear message: "String must contain at most 100 character(s)" |
| **Error messages** | `{"error":"ERR_404"}` or `{"error":"ERR_SYSTEM"}` | "No note found with ID 'xyz'. Call list_notes to see the available note IDs." |
| **Error recovery** | Model tells user "server is down" and stops | Model reads guidance, calls list_notes, shows user what's available |
| **Safety annotations** | None → host can't warn before deletion | `destructiveHint: true` on delete_note → Claude/ChatGPT ask user to confirm |
| **Output format** | Raw JSON as text: `["note:abc","note:def"]` | Human-readable text + structured content: `{notes: [{id,title,createdAt}], nextCursor}` |
| **Pagination** | Returns all KV keys at once (could be 10,000 keys) | Returns 20 summaries by default, with cursor for next page |
| **Context usage** | List dumps full content of every note | List returns ID + title only; call get_note for full content |
| **Widgets (Step 9)** | No `structuredContent` → widget can't parse prose | `structuredContent` with schema → widget reads IDs and dates reliably |
| **Tokens per task** | List→Get×N→Delete = 5-7 turns | List→Delete = 2-3 turns |

---

## Why Good Design Gets Called Correctly More Often

### 1. **Search finds the right tool**
Claude.ai loads tools on demand by searching names and descriptions. When a user says "show my notes", the word "list" in `list_notes` and "List notes as short summaries" in its description make it rank higher than a generic "notes" tool with no description.

### 2. **Mistakes are impossible, not just unlikely**
With the bad tool, the model has to guess `action` values. It might try "remove", "erase", "del", "destroy"—all valid strings, all wrong. With `delete_note` as a separate tool, there's no string to guess: the tool exists or it doesn't.

### 3. **Errors explain what to do next**
- Bad: `{"error":"ERR_404"}` → model tells user "the server failed"
- Good: `"No note found with ID 'xyz'. Call list_notes to see the available note IDs."` → model calls list_notes, shows user what's available, asks which one to delete

### 4. **The host protects the user**
Annotations tell the host (Claude/ChatGPT) what a tool does **before** calling it:
- `readOnlyHint: true` → no confirmation needed
- `destructiveHint: true` → host asks user to confirm

One generic `notes` tool doing both reads and deletes can't have both annotations. Separate tools can.

### 5. **Constraints are enforced by the type system**
The bad tool's `data: string` accepts anything, and validation happens at runtime—if at all. The good tools use Zod schemas that:
- Reject invalid input before the handler runs
- Generate TypeScript types (compile-time safety)
- Generate JSON Schema (the model sees the constraints)

### 6. **Responses stay small**
- Bad `list`: returns every KV key, could be 10,000 keys × 50 bytes = 500KB
- Good `list_notes`: returns 20 summaries (no content) + cursor = ~2KB

Smaller responses mean more context for the model to reason with.

### 7. **Structured content means no parsing**
When a widget (step 9) or another tool needs note IDs, it reads them from `structuredContent.notes[0].id`. With the bad tool's JSON string response, it would have to parse prose, which fails when note content itself contains quotes or brackets.

---

## The Principle

**Tool design is prompt engineering for tools.** The model reads your tool name, description, and schema the way it reads a system prompt. Vague names, missing descriptions, and loose schemas are like telling the model "guess what I mean"—and it will guess wrong, then spend tokens recovering.

Precise names (`create_note`, not `notes`), clear descriptions ("List notes as short summaries... Call get_note for full content"), tight schemas (enums, length limits, regex), and correct annotations (`destructiveHint` on deletes) are how you **architect the model's behavior** without changing the model itself.

Good tool design means the model can find the right tool, understand what it does, catch mistakes early, and get responses it can act on. The code in `src/index.ts` succeeds because it respects what the model sees: not your implementation, but your interface.
