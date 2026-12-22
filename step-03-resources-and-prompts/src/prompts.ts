/**
 * MCP Prompts for the notes server
 */

import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

/**
 * Register all prompts for the notes server
 */
export function registerNotePrompts(server: McpServer): void {
	// Prompt: summarize_notes
	// A ready-made message template for summarizing notes, optionally filtered by tag
	server.registerPrompt(
		"summarize_notes",
		{
			description:
				"Generate a summary of your notes, optionally filtered by a tag. The model will use the notes tools and resources to gather the notes and write a grouped summary with next actions.",
			argsSchema: z.object({
				tag: z
					.string()
					.optional()
					.describe(
						"Optional tag to filter notes (searches in title and content). Leave empty to summarize all notes."
					),
			}),
		},
		async (args: { tag?: string }) => {
			const tag = args.tag;

			// Build the user message that tells the model what to do
			let userMessage = `Please summarize my notes`;

			if (tag) {
				userMessage += ` that are related to "${tag}"`;
			}

			userMessage += `.

To complete this task:

1. **Gather the notes:** Use the \`list_notes\` tool to find all notes. If the user has attached any note:// resources to this conversation, use those as well.${tag ? ` You are looking for notes related to "${tag}".` : ""}

2. **Read the full content:** For each note, either:
   - Use the \`get_note\` tool to fetch its full content, OR
   - Read any attached note:// resources directly
${tag ? `   - As you read, filter for notes whose title or content relates to "${tag}"` : ""}

3. **Write a summary:** Group the notes by topic or customer, include:
   - The main points from each note
   - When each note was created
   - Any action items or next steps mentioned
   - Overall patterns or insights across the notes

4. **Suggest next actions:** Based on the notes, recommend what should be done next.

Format your response as a clear, actionable summary that a manager could use in a team meeting.`;

			return {
				messages: [
					{
						role: "user",
						content: {
							type: "text",
							text: userMessage,
						},
					},
				],
			};
		}
	);
}
