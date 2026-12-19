# Step 00: Readiness Check - Notes

**Completed:** December 18, 2026

This step verifies I have the seven skills every later step assumes before building the MCP server.

## Tool versions

Checked in PowerShell 7.7.1 on my computer (Windows).

| Tool | Version | Needed |
| --- | --- | --- |
| Node.js (`node --version`) | v26.15.1 | 24.22.1 or later ✅ |
| npm (`npm --version`) | 11.21.3 | present ✅ |
| Git (`git --version`) | git version 2.55.0.windows.3 | present ✅ |
| Cloudflare CLI (`npx cf --version`) | 1.2.0 | present ✅ |
| Wrangler (`npx wrangler --version`) | 4.176.0 | present ✅ |

**All tools verified and ready.**

## The seven checks

Fill in "Passed?" with Yes/No, and "What I read" with book sections studied (or "None needed" if passed on first try).

| Check | Passed? | What I read |
| --- | --- | --- |
| 1. Git and GitHub | Yes | Nothing, passed on first try |
| 2. The terminal | Yes | Nothing, passed on first try |
| 3. Reading TypeScript | Yes | Learned about Zod validation (safeParse, schema rules like .int() and .positive()) to understand how input validation catches errors before API calls | 
| 4. HTTP, JSON and APIs | Yes | Nothing, passed on first try |
| 5. SQL basics | Yes | Learned SQL execution order (FROM → JOIN → WHERE → GROUP BY → SELECT), how WHERE filters before grouping, JOIN connects tables via foreign keys, and SUM aggregates grouped rows |
| 6. Keeping secrets safe | Yes | Researched how .dev.vars stores local secrets (kept out by .gitignore), production secrets use cf workers secrets update, and leaked keys must be rotated first (revoke old, create new) before cleaning Git history |
| 7. Working with Claude in a Claude project | Yes | Using Claude Desktop free tier - I work in project chats (not threads, which need Pro), verified skills work and Claude accesses my local folder but won't commit/push |

## Reflection

**What I learned:**

I gained understanding of Zod validation for input checking, SQL execution order (FROM → JOIN → WHERE → GROUP BY → SELECT is different from how it's written), and secrets management (local .dev.vars vs production cf workers secrets). I also learned the difference between Claude Desktop free tier (project chats) and paid features (threads and parallel sessions).

**What was hard and how I got past it:**

SQL was the most challenging check because I didn't know the language. I asked for an explanation of the query step by step, learned why SELECT appears first but executes last, and then worked through the filtering and grouping logic to answer correctly.

**What I will learn next on my own:**

I want to explore SQL more deeply to understand database design and complex queries.
