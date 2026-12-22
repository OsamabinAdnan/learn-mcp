/**
 * Statelessness test - proves concurrent requests never share a server instance
 * or mix up their data.
 *
 * It sends 20 concurrent create_note calls with different titles. Each call runs
 * against its own McpServer (from the factory) and stores its note in Workers KV.
 * Every response must describe exactly the note that request asked for.
 */

import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vite-plus/test";

type JsonRpcResponse = {
	result?: {
		content: Array<{ type: string; text?: string }>;
		structuredContent?: unknown;
		isError?: boolean;
	};
	error?: unknown;
};

async function mcpRequest(
	method: string,
	params: Record<string, unknown>
): Promise<JsonRpcResponse> {
	const response = await exports.default.fetch("https://example.com/mcp", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Accept: "application/json, text/event-stream",
		},
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: `req-${method}-${Math.random()}`,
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

describe("Stateless MCP server", () => {
	it("handles 20 concurrent create_note calls without mixing responses", async () => {
		const titles = Array.from(
			{ length: 20 },
			(_, i) => `Concurrent note ${i + 1}`
		);

		const results = await Promise.all(
			titles.map(async (title) => {
				const response = await mcpRequest("tools/call", {
					name: "create_note",
					arguments: { title, content: `Body for ${title}` },
				});
				return { title, response };
			})
		);

		const ids = new Set<string>();
		for (const { title, response } of results) {
			expect(response.error).toBeUndefined();
			expect(response.result).toBeDefined();
			expect(response.result?.isError).toBeFalsy();

			const structured = response.result?.structuredContent as
				| { note?: { id?: string; title?: string; content?: string } }
				| undefined;
			expect(structured?.note?.title).toBe(title);
			expect(structured?.note?.content).toBe(`Body for ${title}`);
			expect(typeof structured?.note?.id).toBe("string");
			ids.add(structured!.note!.id!);

			expect(response.result?.content[0]?.text).toContain(title);
		}

		// Every request got a distinct note ID.
		expect(ids.size).toBe(titles.length);
	});
});
