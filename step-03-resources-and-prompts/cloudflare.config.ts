import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "learn-mcp-step-03",
		compatibilityDate: "2026-12-22",
		entrypoint,
		env: {
			// KV namespace for storing notes (shared by every copy of the Worker)
			NOTES: bindings.kv({ id: "bcaa283576be45b4b0d37b9954d8b286" }),
		},
		observability: {
			enabled: true,
			logs: { enabled: true },
			traces: { enabled: true, headSamplingRate: 0.05 },
			issues: { enabled: true },
		},
	},
});
