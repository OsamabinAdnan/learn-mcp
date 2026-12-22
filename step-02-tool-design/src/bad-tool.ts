/**
 * BAD TOOL DESIGN - FOR COMPARISON ONLY
 *
 * This file demonstrates poor tool design. It is NEVER registered on the server.
 * Compare this with the four well-designed tools in index.ts to understand why
 * precise names, tight schemas, and clear descriptions matter.
 *
 * Problems with this design:
 * - One vague name instead of four specific verbs
 * - Action string instead of separate tools
 * - No input validation (string accepts anything)
 * - No descriptions or annotations
 * - Generic error codes instead of helpful messages
 * - No structured content
 */

import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { env } from "cloudflare:workers";

export function registerBadTool(server: McpServer) {
	const { NOTES } = env;

	server.registerTool(
		"notes",
		{
			// No title
			// No description - the model has to guess what actions exist
			inputSchema: z.object({
				action: z.string(), // No enum - any typo is accepted
				data: z.string().optional(), // Everything as one string
			}),
			// No outputSchema
			// No annotations - the host can't tell this deletes data
		},
		async ({ action, data }) => {
			try {
				if (action === "list") {
					// Returns ALL KV keys as raw JSON, no pagination
					const listed = await NOTES.list({ prefix: "note:" });
					const allKeys = listed.keys.map((k) => k.name);
					return {
						content: [
							{ type: "text" as const, text: JSON.stringify(allKeys) },
						],
					};
				}

				if (action === "get") {
					// No validation - what if data is undefined or malformed?
					const noteJson = await NOTES.get(`note:${data}`);
					if (!noteJson) {
						// Generic error code - no guidance
						return {
							content: [{ type: "text" as const, text: '{"error":"ERR_404"}' }],
						};
					}
					// Raw JSON dump, no formatting
					return {
						content: [{ type: "text" as const, text: noteJson }],
					};
				}

				if (action === "create") {
					// data is one string - how to separate title and content?
					// Model has to guess the format: "title|content"? JSON string?
					const id = crypto.randomUUID();
					const createdAt = new Date().toISOString();

					// Assumes data is in some format, no validation
					await NOTES.put(
						`note:${id}`,
						JSON.stringify({
							id,
							data, // Just dumps whatever string was sent
							createdAt,
						})
					);

					return {
						content: [
							{ type: "text" as const, text: `{"status":"OK","id":"${id}"}` },
						],
					};
				}

				if (action === "delete") {
					// Permanent deletion with no destructiveHint
					const key = `note:${data}`;
					const exists = await NOTES.get(key);
					if (!exists) {
						return {
							content: [{ type: "text" as const, text: '{"error":"ERR_404"}' }],
						};
					}
					await NOTES.delete(key);
					return {
						content: [{ type: "text" as const, text: '{"status":"DELETED"}' }],
					};
				}

				// Typo in action? No validation caught it
				return {
					content: [
						{ type: "text" as const, text: '{"error":"ERR_INVALID_ACTION"}' },
					],
				};
			} catch (error) {
				// Generic error, no recovery guidance
				return {
					content: [{ type: "text" as const, text: '{"error":"ERR_SYSTEM"}' }],
				};
			}
		}
	);
}
