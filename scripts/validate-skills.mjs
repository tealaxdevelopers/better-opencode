import fs from "node:fs/promises";
import path from "node:path";

const skillsDir = "source/skills";
const dirs = await fs.readdir(skillsDir, { withFileTypes: true });
const nameRegex = /^[a-z0-9]+(-[a-z0-9]+)*$/;
let issues = [];

for (const d of dirs) {
  if (!d.isDirectory()) continue;
  const dirName = d.name;
  const skillFile = path.join(skillsDir, dirName, "SKILL.md");
  let content;
  try {
    content = await fs.readFile(skillFile, "utf8");
  } catch (e) {
    issues.push(`${dirName}: missing SKILL.md`);
    continue;
  }
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) {
    issues.push(`${dirName}: no frontmatter`);
    continue;
  }
  let name = "";
  let desc = "";
  for (const line of match[1].split(/\r?\n/)) {
    if (line.startsWith("name:")) {
      name = line.slice(5).trim().replace(/^['"]|['"]$/g, "");
    }
    if (line.startsWith("description:")) {
      desc = line.slice(12).trim().replace(/^['"]|['"]$/g, "");
    }
  }
  if (!name) {
    issues.push(`${dirName}: missing name`);
  } else {
    if (name !== dirName) {
      issues.push(`${dirName}: name mismatch (folder='${dirName}', name='${name}')`);
    }
    if (!nameRegex.test(name)) {
      issues.push(`${dirName}: invalid name format: '${name}'`);
    }
    if (name.length > 64) {
      issues.push(`${dirName}: name exceeds 64 chars (${name.length})`);
    }
  }
  if (!desc) {
    issues.push(`${dirName}: missing description`);
  } else if (desc.length > 1024) {
    issues.push(`${dirName}: description exceeds 1024 chars (${desc.length})`);
  }
}

console.log("Skill check issues count:", issues.length);
if (issues.length) {
  console.log(issues.join("\n"));
}
