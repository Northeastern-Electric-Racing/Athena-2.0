import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export const WORKSPACE_PATH = path.join(import.meta.dirname, "agent");

const NOTES_DIR = path.join(WORKSPACE_PATH, "notes");
const INSTRUCTION_FILES = ["CLAUDE.md", "CLAUDE.local.md", ".claude/CLAUDE.md", ".claude/rules/**"];

// Claude Code also loads instruction files from every folder above the one it runs in, which would
// give the bot the instructions meant for agents working on this repo.
export const INSTRUCTIONS_ABOVE_WORKSPACE = foldersAbove(WORKSPACE_PATH).flatMap((folder) =>
  INSTRUCTION_FILES.map((file) => path.join(folder, file)),
);

function foldersAbove(folder: string): string[] {
  const parent = path.dirname(folder);
  return parent === folder ? [] : [parent, ...foldersAbove(parent)];
}
const MEMORY_INDEX = path.join(WORKSPACE_PATH, "MEMORY.md");

export async function prepareWorkspace() {
  await mkdir(NOTES_DIR, { recursive: true });
  await createIfMissing(MEMORY_INDEX, "# Memory index\n");
}

async function createIfMissing(filePath: string, content: string) {
  try {
    await writeFile(filePath, content, { flag: "wx" });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
  }
}
