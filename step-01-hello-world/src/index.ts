/**
 * Step 01 MCP Server - A minimal remote MCP server on Cloudflare Workers
 *
 * This Worker serves the MCP protocol at /mcp using Streamable HTTP.
 * It implements two tools: greet (takes a name) and get_time (takes an optional timezone).
 *
 * Architecture:
 * - The MCP handler is created once at module level
 * - For each request, the handler calls a factory function that creates a fresh McpServer
 * - This stateless design ensures no request data is ever shared between requests
 */

import { createMcpHandler } from "agents/mcp/server";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

/**
 * Factory function that creates a fresh McpServer for each request.
 * This ensures no state is shared between requests.
 */
function createServer() {
	const server = new McpServer({
		name: "learn-mcp-step-01",
		version: "1.0.0",
	});

	// Register the greet tool
	server.registerTool(
		"greet",
		{
			description: "Greet a person by name with a friendly message.",
			inputSchema: z.object({
				name: z.string().describe("The name of the person to greet"),
			}),
		},
		async ({ name }) => {
			const greeting = `Hello, ${name}! Welcome to the MCP server.`;
			return {
				content: [
					{
						type: "text" as const,
						text: greeting,
					},
				],
			};
		}
	);

	// Register the get_time tool
	server.registerTool(
		"get_time",
		{
			description:
				"Get the current time, optionally in a specific IANA timezone (e.g., 'America/New_York', 'Asia/Karachi', 'Europe/London').",
			inputSchema: z.object({
				timezone: z
					.string()
					.optional()
					.describe("IANA timezone name (optional, defaults to UTC)"),
			}),
		},
		async ({ timezone }) => {
			const tz = timezone || "UTC";
			let currentTime: string;

			try {
				const now = new Date();
				currentTime = now.toLocaleString("en-US", {
					timeZone: tz,
					dateStyle: "full",
					timeStyle: "long",
				});
			} catch (error) {
				return {
					content: [
						{
							type: "text" as const,
							text: `Error: Invalid timezone "${tz}". Please provide a valid IANA timezone name.`,
						},
					],
					isError: true,
				};
			}

			return {
				content: [
					{
						type: "text" as const,
						text: `Current time in ${tz}: ${currentTime}`,
					},
				],
			};
		}
	);

	return server;
}

/**
 * MCP Handler created once at module level.
 * It calls the factory function for each request.
 */
const handler = createMcpHandler(createServer);

/**
 * Worker fetch handler.
 * All requests are passed to the MCP handler.
 */
export default {
	fetch(request, env, ctx) {
		return handler(request, env, ctx);
	},
} satisfies ExportedHandler;
