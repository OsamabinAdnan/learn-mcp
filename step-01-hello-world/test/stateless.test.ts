/**
 * Statelessness Test - Proves the server never mixes data between concurrent requests
 *
 * This test sends 20 concurrent MCP tools/call requests with different names
 * and verifies that each response contains exactly the right name.
 *
 * This proves the factory pattern works correctly: each request gets its own
 * fresh McpServer instance, so no request state is ever shared.
 *
 * What would break without the factory pattern:
 * If the McpServer were created once at module level instead of per-request,
 * concurrent requests would share the same server instance and could mix up
 * their data (e.g., User10 might get User3's greeting).
 */

import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vite-plus/test";

describe("Stateless MCP Server", () => {
	it("handles 20 concurrent greet requests without mixing names", async () => {
		// Create 20 different names
		const names = Array.from({ length: 20 }, (_, i) => `User${i + 1}`);

		// Send all 20 requests concurrently
		const requests = names.map((name) => {
			const mcpRequest = {
				jsonrpc: "2.0",
				id: `req-${name}`,
				method: "tools/call",
				params: {
					name: "greet",
					arguments: { name },
				},
			};

			return exports.default
				.fetch("https://example.com/mcp", {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"Accept": "application/json, text/event-stream",
					},
					body: JSON.stringify(mcpRequest),
				})
				.then(async (response) => {
					const text = await response.text();
					// Parse SSE format if needed
					if (text.startsWith("event:")) {
						// Extract JSON from SSE format
						const dataMatch = text.match(/data: (.+)/);
						if (dataMatch) {
							return JSON.parse(dataMatch[1]);
						}
					}
					// Otherwise parse as JSON
					return JSON.parse(text);
				})
				.then((json: any) => ({
					requestedName: name,
					response: json,
				}));
		});

		// Wait for all requests to complete
		const results = await Promise.all(requests);

		// Verify each response has the correct name
		for (const { requestedName, response } of results) {
			// Debug: log any errors
			if (response.error) {
				console.error("MCP Error:", response.error);
			}

			// Check the response structure
			expect(response).toHaveProperty("result");
			expect(response.result).toHaveProperty("content");
			expect(Array.isArray(response.result.content)).toBe(true);
			expect(response.result.content.length).toBeGreaterThan(0);

			// Extract the greeting text
			const greeting = response.result.content[0].text;

			// Verify the greeting is EXACTLY what we expect for this name
			// This proves no mixing: each response has its own name, not someone else's
			expect(greeting).toBe(`Hello, ${requestedName}! Welcome to the MCP server.`);
		}
	});
});
