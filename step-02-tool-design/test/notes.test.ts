/**
 * Notes tool tests - exercises the four tools through the Worker's /mcp endpoint.
 *
 * Covers good tool design: precise schemas, structured output, annotations,
 * and recoverable error messages.
 */

import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vite-plus/test";

type Tool = {
	name: string;
	description?: string;
	inputSchema?: Record<string, unknown>;
	outputSchema?: Record<string, unknown>;
	annotations?: Record<string, unknown>;
};

type ToolResult = {
	content: Array<{ type: string; text?: string }>;
	structuredContent?: Record<string, unknown>;
	isError?: boolean;
};

type RpcResponse = {
	result?: {
		tools?: Tool[];
		[key: string]: unknown;
	};
	error?: { code: number; message: string };
};

async function rpc(
	method: string,
	params: Record<string, unknown> = {}
): Promise<RpcResponse> {
	const response = await exports.default.fetch("https://example.com/mcp", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Accept: "application/json, text/event-stream",
		},
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: `test-${Math.random()}`,
			method,
			params,
		}),
	});

	const text = await response.text();
	if (text.startsWith("event:") || text.startsWith("data:")) {
		const dataLine = text
			.split("\n")
			.find((line) => line.startsWith("data: "));
		if (dataLine) return JSON.parse(dataLine.slice("data: ".length));
	}
	return JSON.parse(text);
}

async function listTools(): Promise<Tool[]> {
	const response = await rpc("tools/list");
	expect(response.error).toBeUndefined();
	return (response.result?.tools ?? []) as Tool[];
}

async function callTool(
	name: string,
	args: Record<string, unknown>
): Promise<ToolResult> {
	const response = await rpc("tools/call", { name, arguments: args });
	expect(response.error).toBeUndefined();
	return response.result as unknown as ToolResult;
}

describe("notes tool definitions", () => {
	it("advertises the four notes tools with descriptions and schemas", async () => {
		const tools = await listTools();
		expect(tools.map((tool) => tool.name).sort()).toEqual([
			"create_note",
			"delete_note",
			"get_note",
			"list_notes",
		]);

		for (const tool of tools) {
			expect(tool.description?.length).toBeGreaterThan(20);
			expect(tool.inputSchema).toMatchObject({ type: "object" });
			expect(tool.outputSchema).toMatchObject({ type: "object" });
		}

		const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool]));
		const propertiesOf = (tool: Tool) =>
			(tool.inputSchema as {
				properties?: Record<string, Record<string, unknown>>;
				required?: string[];
			}) ?? {};

		const listSchema = propertiesOf(byName.list_notes!);
		expect(Object.keys(listSchema.properties ?? {}).sort()).toEqual([
			"cursor",
			"limit",
		]);
		expect(listSchema.properties?.limit).toMatchObject({
			type: "integer",
			minimum: 1,
			maximum: 50,
		});
		expect(listSchema.required ?? []).toEqual([]);

		expect(propertiesOf(byName.get_note!).required).toEqual(["id"]);
		expect(propertiesOf(byName.create_note!).required).toEqual([
			"title",
			"content",
		]);
		expect(propertiesOf(byName.delete_note!).required).toEqual(["id"]);
	});

	it("marks read tools read-only and delete_note destructive", async () => {
		const tools = await listTools();
		const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool]));

		for (const name of ["list_notes", "get_note"]) {
			expect(byName[name]!.annotations).toMatchObject({
				readOnlyHint: true,
				destructiveHint: false,
			});
		}

		expect(byName.create_note!.annotations).toMatchObject({
			readOnlyHint: false,
			destructiveHint: false,
		});
		expect(byName.delete_note!.annotations).toMatchObject({
			readOnlyHint: false,
			destructiveHint: true,
		});
	});
});

describe("notes tool behaviour", () => {
	it("creates, reads, lists and deletes a note", async () => {
		const unique = crypto.randomUUID();
		const title = `Karachi Foods follow-up ${unique}`;
		const content = "Call Ali at Karachi Foods; he wants a price list on Friday.";

		const created = await callTool("create_note", { title, content });
		expect(created.isError).toBeFalsy();
		const note = created.structuredContent?.note as {
			id: string;
			title: string;
			content: string;
			createdAt: string;
		};
		expect(note.title).toBe(title);
		expect(note.content).toBe(content);
		expect(typeof note.id).toBe("string");
		expect(Number.isNaN(Date.parse(note.createdAt))).toBe(false);
		expect(created.content[0]?.text).toContain(note.id);

		const fetched = await callTool("get_note", { id: note.id });
		expect(fetched.isError).toBeFalsy();
		expect(fetched.structuredContent?.note).toEqual(note);
		expect(fetched.content[0]?.text).toContain(content);

		const listed = await callTool("list_notes", { limit: 50 });
		expect(listed.isError).toBeFalsy();
		const structured = listed.structuredContent as {
			notes: Array<Record<string, unknown>>;
			nextCursor: string | null;
		};
		expect(Array.isArray(structured.notes)).toBe(true);
		const summary = structured.notes.find((item) => item.id === note.id);
		expect(summary).toMatchObject({
			id: note.id,
			title,
			createdAt: note.createdAt,
		});
		// list_notes returns summaries, not full note content.
		expect(summary).not.toHaveProperty("content");
		expect(structured.nextCursor === null || typeof structured.nextCursor === "string").toBe(true);

		const deleted = await callTool("delete_note", { id: note.id });
		expect(deleted.isError).toBeFalsy();
		expect(deleted.structuredContent).toEqual({
			deleted: { id: note.id, title },
		});

		const afterDelete = await callTool("get_note", { id: note.id });
		expect(afterDelete.isError).toBe(true);
		expect(afterDelete.content[0]?.text).toContain("No note found");
	});

	it("returns a recoverable error for an unknown note ID", async () => {
		const id = `missing-${crypto.randomUUID()}`;

		const fetched = await callTool("get_note", { id });
		expect(fetched.isError).toBe(true);
		expect(fetched.content[0]?.text).toContain(id);
		expect(fetched.content[0]?.text).toContain("list_notes");

		const deleted = await callTool("delete_note", { id });
		expect(deleted.isError).toBe(true);
		expect(deleted.content[0]?.text).toContain("list_notes");
	});

	it("rejects invalid inputs before the handler runs", async () => {
		const emptyTitle = await callTool("create_note", {
			title: "",
			content: "some content",
		});
		expect(emptyTitle.isError).toBe(true);
		expect(emptyTitle.content[0]?.text).toContain("Input validation error");

		const badId = await callTool("get_note", { id: "../other-key" });
		expect(badId.isError).toBe(true);
		expect(badId.content[0]?.text).toContain("Input validation error");

		const tooLong = await callTool("create_note", {
			title: "x".repeat(201),
			content: "some content",
		});
		expect(tooLong.isError).toBe(true);
	});
});
