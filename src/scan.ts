import { readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

export class ProjectsDirNotFoundError extends Error {
  constructor(readonly path: string) {
    super(`No Claude Code transcripts found: ${path} does not exist. Use --dir to point at your Claude config directory.`);
    this.name = "ProjectsDirNotFoundError";
  }
}

export function resolveProjectsDir(dir?: string): string {
  return join(dir ?? process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude"), "projects");
}

/** Claude Code names project folders after the cwd with `\ / : .` replaced by `-`. Drive-letter case varies. */
export function slugify(path: string): string {
  return path.replace(/[\\/:.]/g, "-").toLowerCase();
}

export interface Transcripts {
  files: string[];
  /** Project folders that could not be listed. */
  unreadable: number;
}

/** Lists session and subagent transcripts, optionally limited to recent files and matching projects. */
export async function findTranscripts(
  projectsDir: string,
  opts: { since?: Date; project?: string } = {},
): Promise<Transcripts> {
  let projects;
  try {
    projects = await readdir(projectsDir, { withFileTypes: true });
  } catch {
    throw new ProjectsDirNotFoundError(projectsDir);
  }
  const wanted = opts.project ? slugify(opts.project) : undefined;
  const sinceMs = opts.since?.getTime();
  const files: string[] = [];
  let unreadable = 0;
  for (const project of projects) {
    if (!project.isDirectory()) continue;
    if (wanted && !project.name.toLowerCase().includes(wanted)) continue;
    const root = join(projectsDir, project.name);
    let entries;
    try {
      entries = await readdir(root, { recursive: true });
    } catch {
      unreadable++;
      continue;
    }
    for (const relative of entries) {
      if (!relative.endsWith(".jsonl")) continue;
      const file = join(root, relative);
      if (sinceMs !== undefined) {
        // A file that cannot be inspected (deleted meanwhile, dangling link) is kept,
        // so reading it fails and it is counted instead of aborting the whole scan.
        const mtimeMs = await stat(file).then(
          (s) => s.mtimeMs,
          () => undefined,
        );
        if (mtimeMs !== undefined && mtimeMs < sinceMs) continue;
      }
      files.push(file);
    }
  }
  return { files: files.sort(), unreadable };
}
