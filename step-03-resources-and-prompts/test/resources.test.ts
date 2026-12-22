/**
 * Tests for MCP resources (note://{id})
 * Verifies that notes are exposed as resources via resources/list and resources/read
 */

import { describe, it, expect, beforeEach } from "vitest";
import { env } from "cloudflare:test";
import { createMcpHandler } from "agents/mcp/server";
import { McpServer } from "@modelcontextprotocol/server";
import { registerNoteResources } from "../src/resources.js";
import {
	NoteSchema,
	type Note,
	noteIdSchema,
} from "../src/schemas.js";

/** Module-level handler reference */
let mcpHandler: any = null;

/** Factory function that creates a fresh McpServer for each request */
function createServer(ctx: any) {
	const server = new McpServer({
		name: "learn-mcp-step-03",
		version: "1.0.0",
	});

	const { NOTES } = env;

	// Register note resources
	registerNoteResources(server, NOTES);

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

describe("note://{id} resources", () => {
	beforeEach(async () => {
		// Clear all notes before each test
		const listed = await env.NOTES.list({ prefix: "note:" });
		for (const key of listed.keys) {
			await env.NOTES.delete(key.name);
		}
	});

	it("lists notes as resources via resources/list", async () => {
		// Create two notes
		const note1: Note = {
			id: "test-note-1",
			title: "First Note",
			content: "Content of first note",
			createdAt: new Date("2026-01-01T10:00:00Z").toISOString(),
		};
		const note2: Note = {
			id: "test-note-2",
			title: "Second Note",
			content: "Content of second note",
			createdAt: new Date("2026-01-02T10:00:00Z").toISOString(),
		};

		await env.NOTES.put(`note:${note1.id}`, JSON.stringify(note1));
		await env.NOTES.put(`note:${note2.id}`, JSON.stringify(note2));

		// List resources
		const result = await callMcp("resources/list", {
			uri: "note://",
		});

		expect(result.error).toBeUndefined();
		expect(result.result.resources).toBeDefined();
		expect(result.result.resources).toHaveLength(2);

		// Should be sorted newest first
		expect(result.result.resources[0].uri).toBe("note://test-note-2");
		expect(result.result.resources[0].name).toBe("Second Note");
		expect(result.result.resources[0].mimeType).toBe("text/plain");

		expect(result.result.resources[1].uri).toBe("note://test-note-1");
		expect(result.result.resources[1].name).toBe("First Note");
	});

	it("reads a note via resources/read", async () => {
		// Create a note
		const note: Note = {
			id: "test-note-read",
			title: "Test Read Note",
			content: "This is the content to read",
			createdAt: new Date("2026-01-01T10:00:00Z").toISOString(),
		};

		await env.NOTES.put(`note:${note.id}`, JSON.stringify(note));

		// Read the resource
		const result = await callMcp("resources/read", {
			uri: "note://test-note-read",
		});

		expect(result.error).toBeUndefined();
		expect(result.result.contents).toBeDefined();
		expect(result.result.contents).toHaveLength(1);

		const content = result.result.contents[0];
		expect(content.uri).toBe("note://test-note-read");
		expect(content.mimeType).toBe("text/plain");
		expect(content.text).toContain("Test Read Note");
		expect(content.text).toContain("This is the content to read");
		expect(content.text).toContain("Created: 2026-01-01T10:00:00.000Z");
	});

	it("returns empty list when no notes exist", async () => {
		const result = await callMcp("resources/list", {
			uri: "note://",
		});

		expect(result.error).toBeUndefined();
		expect(result.result.resources).toBeDefined();
		expect(result.result.resources).toHaveLength(0);
	});

	it("returns error when reading non-existent note", async () => {
		const result = await callMcp("resources/read", {
			uri: "note://non-existent-id",
		});

		// Should return an error
		expect(result.error).toBeDefined();
		expect(result.error.message).toContain("Note not found");
	});
});
