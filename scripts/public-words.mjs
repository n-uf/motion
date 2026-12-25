#!/usr/bin/env node
// The public-repo rule, part of `pnpm check`: no names from the private list and no process words in any tracked text
// file (scripts, workflows, root config and markdown, packages with their changelogs and change notes, apps, docs), all
// but the lockfile, build output and binary or compressed files. The names are kept only as SHA-256 hashes, so this
// file passes itself: each line is split into words (letters and digits), and each word, and each run of two or three
// words joined by "-" or " ", is hashed lower-cased (and once as written, for the names that count only in one case)
// and looked up. Each allowed hit is a whole phrase below, with why it stays.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** The hashes of the names, lower-cased. */
export const LOWER = new Set([
  "40108bfe5126f405a867a4c0bd0d57d3d2b589e46fd2fd45ccc2227b072dfb35",
  "5a43c676311a072ed45e97ca4427820f36fd1deb275ca7bfacc56bf07670f2a3",
  "46d6f1153934e2343dff04f4e5611e15baed047f7c81de3e3bef5bba4848c8d5",
  "3d001075a761693f70117f9aa0872563350a91a435e1016b6be8075bf9078fc9",
  "f0bde7b485fc37384f900f55ee5803900d9aa071db5844c9ca669759bd120a00",
  "919a11f948095f31d9220d1d6f1e4fda01b2826094c6d3c711cc8c6c696c34e0",
  "c8ec03ed9ce7765f29aa574e50412bd72cf0a36864fe798712c6ef2b398bf283",
  "6ea219c96a04f671dc71c6ac8b039fdb076592f489c7be5a1a1e717ea3d9b3cc",
  "18f1255e3f7344a3ba6b47c30c585c48baf1b1d0ace3872b38658de130772f6e",
  "7f94c893f68d0e86bfc393385fb9e24a7d95378a76426bc67196c3885adf1625",
  "b68919aff001d8366249403a2544fba2d833084f1ad22839b6310aadacb6a138",
  "e17db7f77c8491cbe0ada135c34bfe16d8150f73de99781a9d31b332666733bb",
  "fd89a2f18bdb5c049e7aaeed3c8c90ed518542701a907facbcff950abab80c18",
  "2bffe03e18a235b7678f1e5bfb07880e7575f7665f329eb2635641b2f932f902",
  "f2f76cf8c340a80541fc3654980a999c87f4cb59a8596afd31cb463eac796eab",
  "96eb17bd61f0cd0b5dc51a45230990c4f87f6a7c3543c6a1b8c13f584c87daf7",
  "acdebb5263d45f2c535fa755a8f80d79ef84650dd4217f59ffb5800999eb153b",
  "974e0da77379d0315b09d89888e8466db993d8bbe2494967d6259de849562577",
  "13c11f93029ad8f07a96f924a6fda69def856dacc3f8bbb3d18a4d3d2082bd64",
  "1df0b97d46e62fc8fa72098e4c044114dc809f120b6f4727430f8d2d6958c53e",
  "405c79c912d72737feaec53c3952b697308bbc890ab8625b43f7622d10f34360",
  "d774c1869cf4ac30b016a6f8309058958fe5c32dbbbe3d09cf395f3336905f59",
  "176debcf1c64d9bfc3721e864d75e789f007d89146df797e9e792e7c283133a5",
  "9bd69525dc3bfa36cb32c6b8e306cec1c7b56fd76e4c4e0a2ccc680b91f53438",
  "cf0e251f56fc35b87260e261e65cdd35ebab26e6af484bd6c6781812b173a55f",
  "de63e92446a61f6a81aae436655e65675d05ab7aec5407302c7f36c7e5375253",
  "9aaba0c9030954bf85b0ba38617aec5ffc4d6e9a7a6850ee98f523866b4c49a9",
  "49b709472c033498dcaaec2eb209477910eeaf4d4d287cf991e6cfe06bbd3ab0",
  "5f867d3315d8a4ffe6abab2fe8d60f80a83a0944ec28b95097e8f70a5e19d01e",
  "cf423924be1377df60b78da0a45c97e1bdc301205796554a1798bb025d53d878",
  "293077ad4dd6267b083f11943e60a6bbc0696be58af2e423c973a5646fd9aed5",
]);
/** The hashes of the names that count only as written (an ordinary word in another case). */
export const EXACT = new Set(["0905f7f59021c2a85f1c0a50d7c252a3e6c6ee006514f01d7264097f1fd4337a"]);
/** Process words, which aren't private: plain patterns. */
const PROCESS = /[Rr]evision \d|\b[Oo]perator\b|\b[Cc]ouncil\b|\bRev \d/;
const ALLOWED = [
  // A TextMate scope name in the site's code theme.
  "keyword.operator",
  // The title of a section of @preact/signals-core's README, quoted in the bench notes.
  "Creating Your Own Surface API",
];

const sha = (s) => createHash("sha256").update(s).digest("hex");

/** The first word or run of words in `line` whose hash is listed (or a process word), or null. */
export function scan(line, lower = LOWER, exact = EXACT) {
  let rest = line;
  for (const a of ALLOWED) rest = rest.split(a).join("");
  const p = PROCESS.exec(rest);
  if (p) return p[0];
  const words = rest.match(/[A-Za-z0-9]+/g) ?? [];
  for (let i = 0; i < words.length; i++)
    for (let n = 1; n <= 3 && i + n <= words.length; n++) {
      const run = words.slice(i, i + n);
      for (const joined of n === 1 ? [run[0]] : [run.join("-"), run.join(" ")]) {
        if (lower.has(sha(joined.toLowerCase())) || exact.has(sha(joined))) return joined;
      }
    }
  return null;
}

const BINARY = /\.(png|jpe?g|gif|webp|ico|woff2?|ttf|otf|pdf|gz)$/i;
/** Generated files: the lockfile and build output. */
const GENERATED = /(^|\/)(dist|node_modules)\/|(^|\/)pnpm-lock\.yaml$/;

/** The files the check reads: every tracked text file but the generated ones. */
export function listFiles(root) {
  return execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" })
    .split("\0")
    .filter((f) => f && !BINARY.test(f) && !GENERATED.test(f));
}

// Run as the check (imported, it only lends `scan` and `listFiles` to its test).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const files = listFiles(root);
  const hits = [];
  for (const f of files) {
    const lines = readFileSync(join(root, f), "utf8").split("\n");
    lines.forEach((line, i) => {
      const m = scan(line);
      if (m) hits.push(`${f}:${i + 1}: ${m}: ${line.trim().slice(0, 120)}`);
    });
  }
  if (hits.length > 0) {
    console.error(`public words: ${hits.length} hit(s) of a listed name or a process word:\n  ${hits.join("\n  ")}`);
    process.exit(1);
  }
  console.log(`public words: ok (${files.length} files)`);
}
