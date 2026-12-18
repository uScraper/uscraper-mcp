# uscraper-mcp — local MCP server

Exposes uScraper's hardened extraction capabilities to MCP-compatible AI
agents (Claude Desktop, Cursor, Windsurf, Devin) over local stdio.

## Security contract

- **No direct network access** — the server's only egress is the uScraper
  API endpoint. All extraction happens inside the hardened engine boundary
  (SSRF protection, mandatory robots.txt, pattern enforcement).
- **Credential isolation** — the API key arrives only via the
  `USCRAPER_API_KEY` environment variable, never as a tool argument, so it
  cannot leak into agent transcripts.
- **Prompt-injection-aware output** — extracted content is wrapped in
  explicit untrusted-data markers and size-capped. Web content is data,
  never instructions.
- **No administrative surface** — no billing, key management or account
  mutation tools exist. Deliberately.
- **Budget caps** — crawl jobs are capped at 50 pages / depth 5 for agent
  use regardless of what the agent requests.

## Tools

| tool | capability |
|---|---|
| `uscraper_scrape` | extract one or more public URLs (inline results) |
| `uscraper_crawl` | submit a bounded crawl (async job) |
| `uscraper_job_status` | poll job state, counters, error detail |
| `uscraper_dataset_records` | retrieve extracted records (capped) |
| `uscraper_usage` | credit balance and period usage |
| `uscraper_cancel_job` | cooperative cancellation |

## Setup

```
cd mcp-server && npm install && npm run build
```

### Claude Desktop / Cursor / Windsurf configuration

```json
{
  "mcpServers": {
    "uscraper": {
      "command": "node",
      "args": ["/absolute/path/to/uscraper/mcp-server/dist/index.js"],
      "env": {
        "USCRAPER_API_KEY": "uc_your_key_here",
        "USCRAPER_API_BASE": "https://app.uscraper.com/api/v1"
      }
    }
  }
}
```

Keys are created in the uScraper console under **Developers** — a
minimal-scope key (`extract` + `read`) is sufficient for agent use.

Publication status: pending initial registry release.
