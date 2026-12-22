/**
 * Basic Worker test - verifies that non-MCP paths return 404
 *
 * This test confirms that the Worker only serves the MCP protocol at /mcp,
 * and all other paths return 404 as expected.
 */

import { exports } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";

it("returns 404 for non-MCP paths (MCP server only serves /mcp)", async () => {
	const response = await exports.default.fetch("https://example.com/");
	expect(response.status).toBe(404);
});
