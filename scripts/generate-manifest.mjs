#!/usr/bin/env node
/**
 * generate-manifest.mjs — Generate UPDATE_MANIFEST.json for all kit files.
 *
 * Fields per entry:
 *   hash    — SHA-256 of the working-tree bytes (integrity verifier for applyFile)
 *   blobSha — canonical git blob SHA-1 (the value GitHub tree API exposes),
 *             taken from the git index so update-checker's findChanged()
 *             compares equal types. Untracked files fall back to a
 *             locally computed blob SHA-1 over LF-normalized bytes.
 *   size    — working-tree size in bytes
 *
 * Usage: node scripts/generate-manifest.mjs
 * Output: source/UPDATE_MANIFEST.json
 */

import { readdir, readFile, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join, relative } from "node:path";
import { createHash } from "node:crypto";

const execFileAsync = promisify(execFile);
const ROOT = join(import.meta.dirname, "..");
const OUTPUT = join(ROOT, "source", "UPDATE_MANIFEST.json");
const VERSION_FILE = join(ROOT, "source", "VERSION");

// Directories to include (mirrors update-checker's KIT_PREFIXES)
const INCLUDE_DIRS = ["source", "scripts"];

// Root-level files to include
const ROOT_FILES = ["setup.bat", "setup.sh"];

// Files/patterns to exclude
const EXCLUDE = [
  "node_modules",
  ".git",
  "UPDATE_MANIFEST.json",
  "*.log",
  ".DS_Store",
  "Thumbs.db",
];

// Canonical git blob SHA-1: sha1("blob <len>\0" + content)
function gitBlobSHA1(content) {
  const header = Buffer.from(`blob ${content.length}\0`, "utf8");
  return createHash("sha1").update(header).update(content).digest("hex");
}

// Read the git index: path -> blob SHA-1 as committed (exact, no line-ending math)
async function readGitIndex() {
  const index = new Map();
  try {
    const { stdout } = await execFileAsync(
      "git",
      ["ls-files", "--stage", "-z"],
      { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 },
    );
    for (const entry of stdout.split("\0")) {
      if (!entry) continue;
      // Format: "<mode> <sha1> <stage>\t<path>"
      const tabIndex = entry.indexOf("\t");
      if (tabIndex === -1) continue;
      const header = entry.slice(0, tabIndex);
      const sha = header.split(" ")[1];
      const filePath = entry.slice(tabIndex + 1).replace(/\\/g, "/");
      index.set(filePath, sha);
    }
  } catch {
    // git unavailable — every file falls back to local computation
  }
  return index;
}

// Local fallback for untracked files: LF-normalized blob SHA-1
function localBlobSHA1(content) {
  const normalized = Buffer.from(content.toString("utf8").replace(/\r\n/g, "\n"), "utf8");
  return gitBlobSHA1(normalized);
}

async function walk(dir, base) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const full = join(dir, entry.name);
    const rel = relative(base, full).replace(/\\/g, "/");

    // Skip excluded
    if (EXCLUDE.some((ex) => entry.name === ex || rel.includes(ex))) continue;

    if (entry.isDirectory()) {
      files.push(...(await walk(full, base)));
    } else if (entry.isFile()) {
      const content = await readFile(full);
      const relPath = relative(ROOT, full).replace(/\\/g, "/");
      files.push({ path: relPath, content });
    }
  }
  return files;
}

async function main() {
  const version = (await readFile(VERSION_FILE, "utf-8")).trim();
  console.log(`Generating manifest for v${version}...`);

  const gitIndex = await readGitIndex();
  const allFiles = [];
  for (const dir of INCLUDE_DIRS) {
    const dirPath = join(ROOT, dir);
    try {
      allFiles.push(...(await walk(dirPath, ROOT)));
    } catch (e) {
      if (e.code !== "ENOENT") console.error(`Error scanning ${dir}: ${e.message}`);
    }
  }

  for (const name of ROOT_FILES) {
    try {
      const content = await readFile(join(ROOT, name));
      allFiles.push({ path: name, content, relPath: name });
    } catch {}
  }

  const fallbackUsed = allFiles.filter((f) => !gitIndex.has(f.path)).length;
  if (fallbackUsed > 0) {
    console.warn(
      `Warning: ${fallbackUsed} untracked file(s) — blobSha computed locally; ` +
      "commit and regenerate for exact GitHub tree parity.",
    );
  }

  const manifest = {
    version,
    generated: new Date().toISOString(),
    fileCount: allFiles.length,
    files: {},
  };

  for (const { path, content } of allFiles) {
    const hash = createHash("sha256").update(content).digest("hex");
    const blobSha = gitIndex.get(path) ?? localBlobSHA1(content);
    manifest.files[path] = { hash, blobSha, size: content.length };
  }

  await writeFile(OUTPUT, JSON.stringify(manifest, null, 2) + "\n");
  console.log(`Written ${allFiles.length} files to ${OUTPUT}`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
