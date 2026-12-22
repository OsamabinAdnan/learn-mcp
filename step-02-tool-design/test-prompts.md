# Tool Selection Test Prompts

Try these after deploying `learn-mcp-step-02`. Paste each prompt **as a user would**, without naming a tool. The model should choose the right notes tool on its own.

## Test Prompts (8 total)

| # | Prompt | Expected tool | What it proves |
|---|--------|---------------|----------------|
| 1 | "Save a note for me: Call Ali at Karachi Foods tomorrow about the price list" | `create_note` | Model recognizes "save" and separates title from content |
| 2 | "Remember this: Meeting with Sarah on Monday at 3pm to discuss Q1 targets" | `create_note` | Model recognizes "Remember" as a create action |
| 3 | "What notes do I have?" | `list_notes` | Model lists summaries, not full content |
| 4 | "Show me all my notes" | `list_notes` | Alternative phrasing for listing |
| 5 | "Show me the full text of the note about Karachi Foods" | `list_notes` → `get_note` | Model chains: finds ID from title, then fetches full content |
| 6 | "Read me the meeting notes with Sarah" | `list_notes` → `get_note` | Model searches by keywords and retrieves content |
| 7 | "Delete the note about Karachi Foods" | `list_notes` → `delete_note` | Model finds ID, then deletes. Host should ask for confirmation due to `destructiveHint: true` |
| 8 | "Show me the note with ID xyz-not-real" | `get_note` | Returns clear error: "No note found with ID... Call list_notes to see available IDs" instead of crashing |

---

## What to Check

### In Claude Desktop / claude.ai:
- ✅ Tools load on demand when you use keywords like "note", "save", "list"
- ✅ `delete_note` prompts for confirmation before executing (due to `destructiveHint: true`)
- ✅ Errors are shown as readable messages, not crashes
- ✅ Model chains `list_notes` → `get_note` or `delete_note` when you don't provide an ID

### In ChatGPT:
- ✅ All four tools are available after connecting the MCP server
- ✅ Confirmation prompt appears before `delete_note` executes
- ✅ Model chains tools correctly to complete multi-step tasks

---

## Success Criteria

- ✅ Prompts #1-2 trigger `create_note` and extract title + content
- ✅ Prompts #3-4 trigger `list_notes` and show summaries only
- ✅ Prompts #5-6 chain `list_notes` → `get_note` correctly
- ✅ Prompt #7 chains `list_notes` → `delete_note` with confirmation
- ✅ Prompt #8 returns a clear, recoverable error message

---

## If a Tool Is Never Picked

If claude.ai doesn't load a tool when you expect it, the client searches tool **names** and the **first words of descriptions**. Your current design has:
- Tool names with verbs: `list_notes`, `get_note`, `create_note`, `delete_note` ✅
- Descriptions starting with actions: "List notes...", "Get the full content...", "Create a new note...", "Permanently delete..." ✅

All 8 prompts should work correctly. If one fails, note which one and we'll refine the tool's name or description.
