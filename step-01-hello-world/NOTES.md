# Step 01 notes: Hello World MCP server

**Live MCP URL:** https://learn-mcp-step-01.binadnanosama.workers.dev/mcp

A minimal remote MCP server for Stockroom on Cloudflare Workers, with two read-only tools:

- `greet`: takes a required `name` string and returns a friendly greeting message.
- `get_time`: takes an optional IANA `timezone` (for example `Asia/Karachi`, `America/New_York`) and returns the current time formatted with full date and time details. Without a timezone it defaults to UTC. Invalid timezones return a clear error message.

## How it works

- `src/index.ts` creates the MCP handler **once at module level** using Cloudflare's stateless `createMcpHandler` (from `agents/mcp/server`) with MCP SDK v2 (`@modelcontextprotocol/server@2.4.0`).
- For **every request**, the handler calls the `createServer()` factory function that builds a brand-new `McpServer` instance and registers the tools.
- Nothing about a request is kept in memory between calls, so concurrent requests never share state and any Worker instance can handle any request.

## Run, test and deploy

Run these commands from inside `step-01-hello-world/`:

```bash
npm install          # install dependencies
npm run typecheck    # cf workers types && tsc (type-check only)
npm run dev          # local server at http://localhost:5173/mcp
npm test             # Vitest in Workers runtime
npm run deploy       # deploy to Cloudflare as learn-mcp-step-01
```

**First deploy requires authentication:**

```bash
npx cf auth login    # authenticate with Cloudflare (opens browser)
npm run deploy       # then deploy
```

You also need a workers.dev subdomain registered in your Cloudflare account (see Problems section below if the deploy fails with a subdomain error).

## Tests

**Test 1: `test/index.test.ts`**
- Verifies that non-MCP paths (like `/` or `/health`) return 404
- Proves the Worker only serves the MCP protocol at `/mcp`

**Test 2: `test/stateless.test.ts`**
- Sends 20 concurrent `tools/call` requests to `greet` with different names (User1 through User20)
- Verifies that each response contains exactly its own name, proving no cross-request data leakage

**Test result:** 2 passed (2) - Test Files: 2 passed, Tests: 2 passed

**Why statelessness matters:** Right now these tools keep no state, but from step 4 onward each request carries authentication data (who is signed in). If the McpServer were created once at module level instead of per-request, concurrent requests could share the same server instance and one user might see another user's data. The factory pattern makes this impossible by design.

## Testing in clients

**Claude (claude.ai):**
- Added as a custom connector under **Customize → Connectors**
- Name: `learn-mcp-step-01`
- URL: `https://learn-mcp-step-01.binadnanosama.workers.dev/mcp`
- Authentication: **No sign-in**
- Test queries:
  1. "Use learn mcp server step 01, Greet me by name. My name is Osama" - Claude called `greet` with `name: "Osama"` and returned the greeting successfully.
  2. "Tell me the time of Karachi" - Claude called `get_time` with `timezone: "Asia/Karachi"` and displayed the current time.
- Screenshot: `claude.png` and `claude-mcp.png` for chat and connector respectively.

**ChatGPT (custom MCP server):**
- Added in ChatGPT settings under custom MCP servers
- Name: `learn-mcp-step-01`
- URL: `https://learn-mcp-step-01.binadnanosama.workers.dev/mcp`
- Authentication: None
- Test queries:
  1. "Use learn mcp server step 01, Greet me by name. My name is Osama" - ChatGPT called `greet` with `name: "Osama"` and returned the greeting.
  2. "Tell me the time of Karachi" - ChatGPT called `get_time` with `timezone: "Asia/Karachi"` and displayed the formatted time.
- Screenshot: `chatgpt.png` and `chatgpt-mcp.png` for chat and connector respectively.

## Problems I hit and how I solved them

**First deploy failed: "You need to register a workers.dev subdomain"**
- The error message gave a dashboard link that returned 404
- **Solution:** Opened the main Cloudflare dashboard at Workers & Pages and found the subdomain was already registered as `binadnanosama.workers.dev` under Account details. The deploy worked after that discovery.

**MCP Inspector port confusion**
- Initially wrote notes saying the local server runs at `localhost:8787` (from other tutorials)
- **Reality:** `npm run dev` actually started the server at `localhost:5173` (Vite's default port)
- **Solution:** Updated notes with actual URLs after running the commands myself and checking the terminal output.

## Secrets

This step has no secrets. `.dev.vars.example` is an empty placeholder file. A real `.dev.vars` file would stay local because `.gitignore` blocks it from being committed.

---

## Reflection

**What I learned:**
Building my first remote MCP server showed me how the Model Context Protocol works: tools are defined with clear descriptions and Zod schemas, the stateless factory pattern keeps requests isolated, and one deployed Worker serves both Claude and ChatGPT at the same `/mcp` endpoint.

**What was hard and how I got past it:**
The first deploy failed with a subdomain error that pointed to a 404 page. I explored the dashboard and found my subdomain was already registered. I also documented the wrong local port (8787 from tutorials) until I actually ran the commands and saw it uses 5173. Lesson learned: verify by doing, not by assuming.

**What I will learn next on my own:**
I want to dig into the MCP Inspector's internals—what JSON-RPC messages flow back and forth—and read about how Cloudflare Workers' isolate model lets one instance handle many concurrent requests without interference. Understanding the platform will help me build better tools.
