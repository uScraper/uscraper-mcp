# Changelog

## 0.2.2

### Added

- `extract_markdown` on `uscraper_scrape` and `uscraper_crawl`. The server
  serializes it with the production flat wire shape
  `extract.presets: ["uscraper.preset.markdown"]`.
- `uscraper_research_status` now cleanly surfaces the nested synthesis
  deliverable: grounded findings, citation URLs, verbatim evidence quotes,
  conflicts, missing information, uncertainty and dropped-ungrounded-claim
  count. Extraction state and dataset references are also rendered.
- Package metadata now carries `mcpName: "com.uscraper/mcp"` for the official
  MCP registry ownership proof.

### Corrected

- `serverInfo.version` and the API `User-Agent` read the package version at
  runtime instead of drifting behind published package versions.
- The test suite now exercises real JSON-RPC/stdin-out behavior against a
  deterministic mock API, including exact markdown wire shapes, nested
  synthesis surfacing, hostile-input rejection and credential isolation.
- README installation/configuration reflects the published npm package and
  correct default API base URL.
- Package metadata now uses the official brand identity — author/maintainer
  `uScraper <support@uscraper.com>`, homepage `https://uscraper.com`, and
  accurate discovery keywords. README onboarding links installation, API-key
  creation in the developer portal, first extraction, and documentation.

### Compatibility

This is a corrective, backward-compatible release. Markdown support and the
research-status synthesis rendering are additive. The MCP server already sends
the flat `extract.presets` shape; the nested `extract.extraction` shape was
never a functioning server contract (it was silently meaningless before and is
now explicitly rejected with 422), so no working integration could have
depended on it.

## 0.2.1

- Corrected npm package metadata and publication settings.

## 0.2.0

Initial public release.

- Local stdio MCP server for extraction, crawling, research and datasets
- Credential isolation through `USCRAPER_API_KEY`
- Untrusted-content wrapping and defensive agent budget caps
