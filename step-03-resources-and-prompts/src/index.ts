/**
 * Step 03 MCP Server - Resources and Prompts: The Other Two MCP Primitives
 *
 * This Worker serves the MCP protocol at /mcp using Streamable HTTP.
 * It implements four tools for managing notes stored in Workers KV:
 * - list_notes: List notes as short summaries (read-only)
 * - get_note: Get one note's full content by ID (read-only)
 * - create_note: Create a new note (write)
 * - delete_note: Permanently delete a note (destructive)
 *
 * Plus resources and prompts:
 * - Each note is exposed as a resource at note://{id}
 * - A prompt "summarize_notes" with an optional tag argument
 *
 * Architecture:
 * - The MCP handler is created once at module level.
 * - For each request, the handler calls a factory that creates a fresh McpServer.
 * - Notes live in Workers KV (the NOTES binding), never in the Worker's memory.
 *
 * Why KV instead of memory?
 * Cloudflare runs many copies of your Worker across its network, and any copy
 * may answer the next request. A module-level Map would give each copy its own
 * private memory, so a note created on one copy would be missing on another.
 * Workers KV is shared by every copy. It is eventually consistent (a write can
 * take up to a minute to reach other locations), which is fine for notes.
 */

import { createMcpHandler } from "agents/mcp/server";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { env } from "cloudflare:workers";
import { registerNoteResources } from "./resources.js";
import { registerNotePrompts } from "./prompts.js";
import {
	NoteSchema,
	type Note,
	NoteSummarySchema,
	noteIdSchema,
	ListNotesOutputSchema,
} from "./schemas.js";

const GetNoteOutputSchema = z.object({ note: NoteSchema });
const CreateNoteOutputSchema = z.object({ note: NoteSchema });
const DeleteNoteOutputSchema = z.object({
	deleted: z.object({
		id: z.string(),
		title: z.string(),
	}),
});

const READ_ONLY = {
	readOnlyHint: true,
	destructiveHint: false,
	idempotentHint: true,
	openWorldHint: false,
} as const;

const WRITE = {
	readOnlyHint: false,
	destructiveHint: false,
	idempotentHint: false,
	openWorldHint: false,
} as const;

const DESTRUCTIVE = {
	readOnlyHint: false,
	destructiveHint: true,
	idempotentHint: true,
	openWorldHint: false,
} as const;

/** A recoverable tool error: the model can read it and decide what to do next. */
function toolError(text: string) {
	return {
		isError: true as const,
		content: [{ type: "text" as const, text }],
	};
}

/** Module-level handler reference, set after createMcpHandler returns */
let mcpHandler: any = null;

/**
 * Factory function that creates a fresh McpServer for each request.
 */
function createServer(ctx: any) {
	const server = new McpServer({
		name: "learn-mcp-step-03",
		version: "1.0.0",
	});

	const { NOTES } = env;

	/** Helper to notify clients that the resource list has changed */
	const notifyResourcesChanged = () => {
		// Notify via the handler's notify object, not ctx
		if (mcpHandler?.notify?.resourcesChanged) {
			mcpHandler.notify.resourcesChanged();
		}
	};

	server.registerTool(
		"list_notes",
		{
			title: "List notes",
			description:
				"List notes as short summaries (ID, title, creation time), newest first. Does not return note content: call get_note with an ID to read a note's full text. Returns a nextCursor when more notes exist.",
			inputSchema: z.object({
				limit: z
					.number()
					.int()
					.min(1)
					.max(50)
					.optional()
					.default(20)
					.describe("Maximum number of notes to return in one page (1-50, default 20)"),
				cursor: z
					.string()
					.min(1)
					.max(512)
					.optional()
					.describe("Cursor from a previous list_notes call to fetch the next page"),
			}),
			outputSchema: ListNotesOutputSchema,
			annotations: READ_ONLY,
		},
		async ({ limit = 20, cursor }) => {
			try {
				const listed = await NOTES.list({
					prefix: "note:",
					limit,
					...(cursor ? { cursor } : {}),
				});

				const notes: Array<z.infer<typeof NoteSummarySchema>> = [];
				for (const key of listed.keys) {
					const noteJson = await NOTES.get(key.name);
					if (!noteJson) continue;
					try {
						const note = NoteSchema.parse(JSON.parse(noteJson));
						notes.push({
							id: note.id,
							title: note.title,
							createdAt: note.createdAt,
						});
					} catch {
						// One unreadable value should not hide the other notes.
						console.warn(`Skipping unreadable note value at ${key.name}`);
					}
				}

				notes.sort(
					(a, b) =>
						new Date(b.createdAt).getTime() -
						new Date(a.createdAt).getTime()
				);

				const nextCursor =
					!listed.list_complete && "cursor" in listed
						? listed.cursor
						: undefined;

				const text =
					notes.length === 0
						? "No notes found. Call create_note to add your first note."
						: `Found ${notes.length} note${notes.length === 1 ? "" : "s"}:\n\n${notes
								.map(
									(note) =>
										`- **${note.title}** (ID: ${note.id})\n  Created: ${note.createdAt}`
								)
								.join("\n")}${
								nextCursor
									? `\n\nMore notes available. Call list_notes with cursor "${nextCursor}" for the next page.`
									: ""
							}`;

				return {
					content: [{ type: "text" as const, text }],
					structuredContent: { notes, nextCursor },
				};
			} catch (error) {
				return toolError(
					`Could not list notes: ${error instanceof Error ? error.message : "unknown error"}. Try again; if it keeps failing, tell the user the notes store is unavailable.`
				);
			}
		}
	);

	server.registerTool(
		"get_note",
		{
			title: "Get note",
			description:
				"Get the full content of one note by its ID, including title, content and creation time. Call list_notes first if you do not know the note's ID.",
			inputSchema: z.object({
				id: noteIdSchema,
			}),
			outputSchema: GetNoteOutputSchema,
			annotations: READ_ONLY,
		},
		async ({ id }) => {
			try {
				const noteJson = await NOTES.get(`note:${id}`);

				if (!noteJson) {
					return toolError(
						`No note found with ID "${id}". Call list_notes to see the available note IDs.`
					);
				}

				const note = NoteSchema.parse(JSON.parse(noteJson));

				return {
					content: [
						{
							type: "text" as const,
							text: `**${note.title}**\n\nID: ${note.id}\nCreated: ${note.createdAt}\n\n${note.content}`,
						},
					],
					structuredContent: { note },
				};
			} catch (error) {
				return toolError(
					`Could not get note "${id}": ${error instanceof Error ? error.message : "unknown error"}. Try list_notes to refresh the available IDs.`
				);
			}
		}
	);

	server.registerTool(
		"create_note",
		{
			title: "Create note",
			description:
				"Create a new note with a title and content. Returns the new note including its ID. Use this for adding a note, not for editing an existing one.",
			inputSchema: z.object({
				title: z
					.string()
					.min(1)
					.max(200)
					.describe("The title of the note (1-200 characters)"),
				content: z
					.string()
					.min(1)
					.max(10000)
					.describe("The full text of the note (1-10000 characters)"),
			}),
			outputSchema: CreateNoteOutputSchema,
			annotations: WRITE,
		},
		async ({ title, content }) => {
			try {
				const id = crypto.randomUUID();
				const createdAt = new Date().toISOString();
				const note: Note = { id, title, content, createdAt };

				await NOTES.put(`note:${id}`, JSON.stringify(note));

				// Notify subscribed clients that the resource list has changed
				notifyResourcesChanged();

				return {
					content: [
						{
							type: "text" as const,
							text: `Created note "${title}" with ID: ${id}`,
						},
					],
					structuredContent: { note },
				};
			} catch (error) {
				return toolError(
					`Could not create note "${title}": ${error instanceof Error ? error.message : "unknown error"}. Try again.`
				);
			}
		}
	);

	server.registerTool(
		"delete_note",
		{
			title: "Delete note",
			description:
				"Permanently delete one note by its ID. This cannot be undone, so confirm with the user before calling it. Call list_notes first if you do not know the note's ID.",
			inputSchema: z.object({
				id: noteIdSchema,
			}),
			outputSchema: DeleteNoteOutputSchema,
			annotations: DESTRUCTIVE,
		},
		async ({ id }) => {
			try {
				const key = `note:${id}`;
				const noteJson = await NOTES.get(key);

				if (!noteJson) {
					return toolError(
						`No note found with ID "${id}". Call list_notes to see the available note IDs.`
					);
				}

				const note = NoteSchema.parse(JSON.parse(noteJson));
				await NOTES.delete(key);

				// Notify subscribed clients that the resource list has changed
				notifyResourcesChanged();

				return {
					content: [
						{
							type: "text" as const,
							text: `Deleted note "${note.title}" (ID: ${id})`,
						},
					],
					structuredContent: { deleted: { id, title: note.title } },
				};
			} catch (error) {
				return toolError(
					`Could not delete note "${id}": ${error instanceof Error ? error.message : "unknown error"}. Try list_notes to confirm the ID.`
				);
			}
		}
	);

	// --- Resources: Notes as browsable, attachable context ---

	// Register note resources (note://{id} template)
	registerNoteResources(server, NOTES);

	// --- Prompts: Ready-made message templates ---

	// Register prompts (summarize_notes with optional tag)
	registerNotePrompts(server);

	return server;
}

/** MCP handler created once at module level; it calls the factory for each request. */
mcpHandler = createMcpHandler(createServer, {
	onerror: (error) => {
		console.error("MCP handler error:", error);
	},
});
const handler = mcpHandler;

/** Worker fetch handler. All requests are passed to the MCP handler. */
export default {
	fetch(request, env, ctx) {
		return handler(request, env, ctx);
	},
} satisfies ExportedHandler;
