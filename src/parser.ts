import { createReadStream } from "node:fs";
import { basename } from "node:path";
import { cleanName, parseToolName } from "./names.js";
import type { Event } from "./types.js";

/** Lines containing none of these cannot produce an event; skip JSON.parse for them. */
const MARKERS = ['"tool_use"', '"tool_result"', '"deferred_tools_delta"', '"mcp_instructions_delta"'];

export interface ParseContext {
  /** Used when a record carries no `sessionId`. */
  fallbackSessionId: string;
  /** Ids of MCP calls seen so far in this file that have no result yet. */
  pendingCalls: Set<string>;
}

type Obj = Record<string, unknown>;

const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);
const str = (x: unknown): string | undefined => (typeof x === "string" && x !== "" ? x : undefined);
/** A server or tool name, made safe to print. */
const name = (x: unknown): string | undefined => (typeof x === "string" ? str(cleanName(x)) : undefined);
const names = (x: unknown): string[] =>
  Array.isArray(x)
    ? x.flatMap((v) => {
        const n = name(v);
        return n === undefined ? [] : [n];
      })
    : [];

/** Only a real date may pass: the value is printed, so it must not carry arbitrary text. */
function isoTimestamp(x: unknown): string | undefined {
  const ms = typeof x === "string" ? Date.parse(x) : Number.NaN;
  return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
}

function contentBytes(content: unknown): number {
  if (typeof content === "string") return Buffer.byteLength(content);
  if (!Array.isArray(content)) return 0;
  let total = 0;
  for (const block of content) {
    if (isObj(block) && block.type === "text" && typeof block.text === "string") {
      total += Buffer.byteLength(block.text);
    }
  }
  return total;
}

function parseMessage(rec: Obj, sessionId: string, timestamp: string | undefined, ctx: ParseContext): Event[] {
  const content = isObj(rec.message) ? rec.message.content : undefined;
  if (!Array.isArray(content)) return [];
  const events: Event[] = [];
  for (const block of content) {
    if (!isObj(block)) continue;
    if (rec.type === "assistant" && block.type === "tool_use") {
      const id = str(block.id);
      const toolName = name(block.name);
      const parsed = toolName ? parseToolName(toolName) : null;
      if (!id || !parsed) continue;
      ctx.pendingCalls.add(id);
      events.push({ kind: "call", sessionId, timestamp, toolUseId: id, ...parsed });
    } else if (rec.type === "user" && block.type === "tool_result") {
      const id = str(block.tool_use_id);
      if (!id || !ctx.pendingCalls.delete(id)) continue;
      events.push({
        kind: "result",
        sessionId,
        toolUseId: id,
        isError: block.is_error === true,
        bytes: contentBytes(block.content),
      });
    }
  }
  return events;
}

function parseAttachment(att: Obj, sessionId: string, timestamp: string | undefined): Event[] {
  if (att.type === "mcp_instructions_delta") {
    const canonicalIds = names(att.addedNames);
    return canonicalIds.length > 0 ? [{ kind: "roster", sessionId, canonicalIds }] : [];
  }
  if (att.type !== "deferred_tools_delta") return [];
  const events: Event[] = [];
  const added = names(att.addedNames).filter((n) => parseToolName(n) !== null);
  if (added.length > 0) events.push({ kind: "availability", sessionId, timestamp, added });
  const failed = Array.isArray(att.failedMcpServers)
    ? names(att.failedMcpServers.map((f) => (isObj(f) ? f.name : undefined)))
    : [];
  const needsAuth = names(att.needsAuthMcpServers);
  if (failed.length > 0 || needsAuth.length > 0) {
    events.push({ kind: "health", sessionId, timestamp, failed, needsAuth });
  }
  return events;
}

/** Returns the events in one transcript line, or `null` if the line is malformed JSON. */
export function parseLine(line: string, ctx: ParseContext): Event[] | null {
  if (!MARKERS.some((m) => line.includes(m))) return [];
  let rec: unknown;
  try {
    rec = JSON.parse(line);
  } catch {
    return null;
  }
  if (!isObj(rec)) return [];
  const sessionId = str(rec.sessionId) ?? ctx.fallbackSessionId;
  const timestamp = isoTimestamp(rec.timestamp);
  if (rec.type === "assistant" || rec.type === "user") return parseMessage(rec, sessionId, timestamp, ctx);
  if (rec.type === "attachment" && isObj(rec.attachment)) {
    return parseAttachment(rec.attachment, sessionId, timestamp);
  }
  return [];
}

/**
 * Calls `onLine` for every `\n`-terminated line of a file, without loading it whole.
 * `node:readline` is not used on purpose: it also breaks lines on U+2028, U+2029
 * and a lone CR, which JSON allows unescaped inside strings, so a record holding
 * one would be cut in two.
 */
async function forEachLine(path: string, onLine: (line: string) => void): Promise<void> {
  let pending: string[] = [];
  for await (const chunk of createReadStream(path, { encoding: "utf8" }) as AsyncIterable<string>) {
    let start = 0;
    for (let end = chunk.indexOf("\n"); end !== -1; end = chunk.indexOf("\n", start)) {
      pending.push(chunk.slice(start, end));
      onLine(pending.length === 1 ? (pending[0] ?? "") : pending.join(""));
      pending = [];
      start = end + 1;
    }
    if (start < chunk.length) pending.push(chunk.slice(start));
  }
  if (pending.length > 0) onLine(pending.join(""));
}

/** Streams one transcript file line by line. */
export async function parseFile(path: string, sink: (e: Event) => void): Promise<{ linesSkipped: number }> {
  const ctx: ParseContext = { fallbackSessionId: basename(path, ".jsonl"), pendingCalls: new Set() };
  let linesSkipped = 0;
  await forEachLine(path, (line) => {
    const events = parseLine(line, ctx);
    if (events === null) linesSkipped++;
    else for (const e of events) sink(e);
  });
  return { linesSkipped };
}
