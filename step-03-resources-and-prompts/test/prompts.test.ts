/**
 * Tests for MCP prompts (summarize_notes)
 * Verifies that the prompt returns the correct message template
 */

import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";
import { createMcpHandler } from "agents/mcp/server";
import { McpServer } from "@modelcontextprotocol/server";
import { registerNotePrompts } from "../src/prompts.js";

/** Module-level handler reference */
let mcpHandler: any = null;

/** Factory function that creates a fresh McpServer for each request */
function createServer(ctx: any) {
	const server = new McpServer({
		name: "learn-mcp-step-03",
		version: "1.0.0",
	});

	// Register note prompts
	registerNotePrompts(server);

	return server;
}

/** MCP handler created once at module level */
mcpHandler = createMcpHandler(createServer, {
	onerror: (error) => {
		console.error("MCP handler error:", error);
	},
});
const handler = mcpHandler;

/** Helper to call the MCP handler */
async function callMcp(method: string, params?: any) {
	const request = new Request("http://localhost/mcp", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Accept: "application/json, text/event-stream",
			Host: "localhost",
		},
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: 1,
			method,
			params,
		}),
	});

	const response = await handler(request, env, {});
	const text = await response.text();

	// Handle SSE format response
	if (text.startsWith("event:") || text.startsWith("data:")) {
		const dataLine = text
			.split("\n")
			.find((line: string) => line.startsWith("data: "));
		if (dataLine) return JSON.parse(dataLine.slice("data: ".length));
	}

	return JSON.parse(text);
}

describe("summarize_notes prompt", () => {
	it("lists the prompt via prompts/list", async () => {
		const result = await callMcp("prompts/list");

		expect(result.error).toBeUndefined();
		expect(result.result.prompts).toBeDefined();
		expect(result.result.prompts).toHaveLength(1);

		const prompt = result.result.prompts[0];
		expect(prompt.name).toBe("summarize_notes");
		expect(prompt.description).toContain("summary of your notes");
	});

	it("gets the prompt without arguments (all notes)", async () => {
		const result = await callMcp("prompts/get", {
			name: "summarize_notes",
			arguments: {},
		});

		expect(result.error).toBeUndefined();
		expect(result.result.messages).toBeDefined();
		expect(result.result.messages).toHaveLength(1);

		const message = result.result.messages[0];
		expect(message.role).toBe("user");
		expect(message.content.type).toBe("text");
		expect(message.content.text).toContain("Please summarize my notes");
		expect(message.content.text).toContain("list_notes");
		expect(message.content.text).toContain("get_note");
		expect(message.content.text).not.toContain('related to "');
	});

	it("gets the prompt with a tag argument", async () => {
		const result = await callMcp("prompts/get", {
			name: "summarize_notes",
			arguments: {
				tag: "customer-call",
			},
		});

		expect(result.error).toBeUndefined();
		expect(result.result.messages).toBeDefined();
		expect(result.result.messages).toHaveLength(1);

		const message = result.result.messages[0];
		expect(message.role).toBe("user");
		expect(message.content.type).toBe("text");
		expect(message.content.text).toContain("Please summarize my notes");
		expect(message.content.text).toContain('related to "customer-call"');
		expect(message.content.text).toContain("list_notes");
		expect(message.content.text).toContain("get_note");
		expect(message.content.text).toContain("note:// resources");
		// The prompt should instruct filtering after reading, not passing tag to list_notes
		expect(message.content.text).toContain("filter for notes");
	});

	it("returns error for non-existent prompt", async () => {
		const result = await callMcp("prompts/get", {
			name: "non_existent_prompt",
			arguments: {},
		});

		expect(result.error).toBeDefined();
		expect(result.error.message).toContain("not found");
	});
});
