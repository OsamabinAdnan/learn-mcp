/**
 * Resource registration for the notes MCP server.
 * This module handles exposing notes as MCP resources with the note://{id} template.
 */

import { McpServer, ResourceTemplate } from "@modelcontextprotocol/server";
import { z } from "zod";
import { NoteSchema } from "./schemas.js";

/**
 * Register the note://{id} resource template with the MCP server.
 * This allows clients to list and read notes as resources.
 *
 * @param server - The MCP server instance
 * @param NOTES - The KV namespace for notes storage
 */
export function registerNoteResources(
	server: McpServer,
	NOTES: KVNamespace
): void {
	/**
	 * Resource template: note://{id}
	 * This single registration handles:
	 * - Listing all notes (via the list callback)
	 * - Reading any note by its URI (via the read callback)
	 */
	server.registerResource(
		"note",
		new ResourceTemplate("note://{id}", {
			list: async (ctx: any) => {
				try {
					const cursor = ctx.cursor as string | undefined;
					const limit = 20;
					const listed = await NOTES.list({
						prefix: "note:",
						limit,
						...(cursor ? { cursor } : {}),
					});

					const resources = [];
					for (const key of listed.keys) {
						const noteJson = await NOTES.get(key.name);
						if (!noteJson) continue;
						try {
							const note = NoteSchema.parse(JSON.parse(noteJson));
							resources.push({
								uri: `note://${note.id}`,
								name: note.title,
								description: `Created ${note.createdAt}`,
								mimeType: "text/plain" as const,
							});
						} catch {
							console.warn(`Skipping unreadable note at ${key.name}`);
						}
					}

					// Sort newest first
					resources.sort((a, b) => {
						const aTime = new Date(a.description.replace("Created ", "")).getTime();
						const bTime = new Date(b.description.replace("Created ", "")).getTime();
						return bTime - aTime;
					});

					return {
						resources,
						nextCursor: !listed.list_complete && "cursor" in listed ? listed.cursor : undefined,
					};
				} catch (error) {
					console.error("Error listing resources:", error);
					return { resources: [] };
				}
			},
		}),
		{
			description: "Read a note by its ID",
			mimeType: "text/plain",
		},
		async (uri: any, variables: any, ctx: any) => {
			try {
				// variables.id comes from the {id} in the template
				const id = variables.id as string;
				const noteJson = await NOTES.get(`note:${id}`);

				if (!noteJson) {
					throw new Error(`Note not found: ${id}`);
				}

				const note = NoteSchema.parse(JSON.parse(noteJson));

				return {
					contents: [
						{
							uri,
							mimeType: "text/plain" as const,
							text: `${note.title}\n\nCreated: ${note.createdAt}\n\n${note.content}`,
						},
					],
				};
			} catch (error) {
				console.error("Error reading resource:", error);
				throw error;
			}
		}
	);
}
