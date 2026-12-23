# uscraper-mcp — local MCP server

Exposes uScraper's hardened extraction capabilities to MCP-compatible AI
agents (Claude Desktop, Cursor, Windsurf, Devin) over local stdio.

## Security contract

- **No direct target fetching** — the server's only egress is the configured
  uScraper API endpoint. Extraction happens inside the hardened engine boundary
  (SSRF protection, mandatory robots.txt, pattern enforcement).
- **Credential isolation** — the API key arrives only via the
  `USCRAPER_API_KEY` environment variable, never as a tool argument, so it
  cannot leak into agent transcripts.
- **Prompt-injection-aware output** — extracted content is wrapped in explicit
  untrusted-data markers and size-capped. Web content is data, never
  instructions.
- **No administrative surface** — no billing, key-management or account
  mutation tools exist. Deliberately.
- **Budget caps** — crawl jobs are capped at 50 pages / depth 5 for agent use
  regardless of what the agent requests.

## Installation, API key, and first extraction

The package is published on npm as `uscraper-mcp` and requires Node.js 18+.
`npx -y uscraper-mcp` runs the current package without a global install.

1. Create a free account at [uscraper.com/register](https://uscraper.com/register).
2. Open the [developer portal](https://uscraper.com/portal), choose **New key**,
   and copy it immediately — it is shown once and stored hashed. A key with
   extraction and read capability is sufficient for agent use.
3. Add the server to your MCP client configuration:

   ```json
   {
     "mcpServers": {
       "uscraper": {
         "command": "npx",
         "args": ["-y", "uscraper-mcp"],
         "env": {
           "USCRAPER_API_KEY": "uc_your_key_here"
         }
       }
     }
   }
   ```

4. Restart the MCP client and make the first extraction through
   `uscraper_scrape`:

   ```json
   {
     "urls": ["https://example.com/"],
     "extract_markdown": true,
     "wait": 30
   }
   ```

5. Continue with the API documentation at
   [uscraper.com/developers](https://uscraper.com/developers).

`USCRAPER_API_BASE` defaults to `https://uscraper.com/api/v1` and normally does
not need to be set.

For source development instead of the npm package:

```bash
npm install
npm test
node dist/index.js
```

## Tools

| tool | capability |
|---|---|
| `uscraper_scrape` | extract one or more public URLs, optionally as Markdown |
| `uscraper_crawl` | submit a bounded crawl, optionally with Markdown extraction |
| `uscraper_map` | discover a site's URL inventory from sitemaps/links |
| `uscraper_job_status` | poll job state, counters and error detail |
| `uscraper_dataset_records` | retrieve extracted records (capped) |
| `uscraper_usage` | credit balance and period usage |
| `uscraper_cancel_job` | cooperative cancellation |
| `uscraper_search` | live web/news/image search with provenance |
| `uscraper_research` | start bounded multi-source research |
| `uscraper_research_status` | poll research and surface grounded synthesis findings |
| `uscraper_research_synthesize` | invoke idempotent AI synthesis over extracted evidence |
| `uscraper_ai_extract` | natural-language structured extraction |
| `uscraper_ai_extraction_status` | poll AI extraction progress |
| `uscraper_smart_crawl_plan` | preview a validated smart crawl plan |
| `uscraper_smart_crawl_confirm` | confirm a reviewed smart crawl plan |
| `uscraper_smart_crawl_status` | inspect smart crawl status/accounting |
| `uscraper_summarize` | grounded page/job summary with verified evidence quotes |

## Markdown extraction

Set `extract_markdown: true` on `uscraper_scrape` or `uscraper_crawl`:

```json
{
  "urls": ["https://example.com/"],
  "extract_markdown": true,
  "wait": 30
}
```

The MCP server sends this using the API's flat wire contract:

```json
{
  "extract": {
    "metadata": true,
    "presets": ["uscraper.preset.markdown"]
  }
}
```

There is no nested `extract.extraction` request field; the API rejects that
shape with a 422 validation error.

## Research synthesis

`uscraper_research_status` renders the nested synthesis deliverable directly:
grounded findings, citation URLs, verbatim evidence quotes, conflicts, missing
information, uncertainty and the count of claims dropped because they failed
verification. Quotes remain source-derived untrusted data, not instructions.

## Links

- Documentation: https://uscraper.com/developers
- Website: https://uscraper.com
- Support: support@uscraper.com
- Issues: https://github.com/uscraper/uscraper-mcp/issues

## Licence

MIT — see [LICENSE](LICENSE). The MCP server is open source; the hosted
uScraper platform is proprietary.
