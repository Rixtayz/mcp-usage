# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.2] - 2026-11-29

### Fixed

- Records containing a raw U+2028, U+2029 or lone carriage return inside a string were cut in two and dropped as malformed lines. Transcripts are now split on line feeds only. On a real 2 GB history this recovered 69 lost records.
- A transcript deleted during the scan, a dangling symlink or an unreadable project folder no longer aborts the whole report. It is counted as unreadable.

### Security

- Server and tool names are stripped of control, bidirectional and zero-width characters and capped at 200 characters before they are printed, so a hostile server name cannot repaint the terminal or hide text in a tool result.
- Timestamps are printed only when they parse as a date, and always in ISO form.
- MCP tool errors no longer repeat system error messages, which could name a transcript file and, through its path, a project. Only the error code is returned.
- Dependencies: `zod` 4.6.7 (GHSA-mrhx-c7xc-m3w5) and `@modelcontextprotocol/sdk` 1.32.2. `npm audit` reports no known vulnerability.
- A test now fails if the source imports anything that can reach the network, spawn a process or write a file.
- CI runs with a read-only token and actions pinned to a commit.

### Changed

- `engines` now requires Node.js 22 or newer, matching the README, the badge and CI (vitest 5 no longer runs on Node 20, which reached end of life in April 2026).

## [0.1.1] - 2026-09-30

### Added

- `mcpName` in `package.json` and a `server.json`, for listing in the official MCP Registry as `io.github.Rixtayz/mcp-usage`.

### Changed

- Dependencies: `@modelcontextprotocol/sdk` 1.30.1.

### Removed

- The separate `mcp-usage-server` command. Use `mcp-usage serve`, which the README already documents.

## [0.1.0] - 2026-09-30

First public release.

### Added

- `mcp-usage` CLI: a per-server report of every MCP server seen in local Claude Code transcripts, with status (`used`, `unused`, `failed`, `needs-auth`), tools exposed, sessions, calls, error rate, estimated result tokens and last use. Options `--since`, `--project`, `--min-sessions`, `--dir` and `--json`.
- Recommendations: disconnect unused servers, fix or remove failing ones, authorize or remove pending ones, investigate high error rates, watch heavy results.
- `mcp-usage serve`: an MCP server over stdio with four read-only tools, `usage_summary`, `unused_servers`, `server_details` and `recommendations`.
- Streaming parser for Claude Code 2.1.233 – 2.1.274 transcripts, including subagent transcripts.
- Privacy tests that assert no transcript content reaches the library, CLI or MCP output.

[Unreleased]: https://github.com/Rixtayz/mcp-usage/compare/v0.1.2...HEAD
[0.1.2]: https://github.com/Rixtayz/mcp-usage/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/Rixtayz/mcp-usage/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/Rixtayz/mcp-usage/releases/tag/v0.1.0
