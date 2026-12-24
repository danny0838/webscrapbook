/******************************************************************************
 * Combined entry point that runs the dev build and then the browser tests.
 * Selection options are handled here; everything after `--` is passed to the
 * test runner unchanged.
 *****************************************************************************/

import path from "path";
import {fileURLToPath} from "url";
import {parseArgs} from "util";
import {spawnSync} from "child_process";

const currentFile = fileURLToPath(import.meta.url);
const rootDir = path.dirname(currentFile);

const usage = `\
Usage: npm run test [-- [-b BROWSER] [-m N] [--no-build] [-- [options ...]]]

Runs the dev build and then the browser tests in one command.

  -b, --browser BROWSER  Browser family for the build target. {firefox,chromium}
                         (default: firefox)
  -m, --mv N             Manifest version for the build target. {2,3}
                         (default: the browser's own default target)
      --no-build         Skip the dev build. (default: build first)
  -h, --help             Show this help.

Options after "--" are passed to the test runner unchanged,
e.g., npm run test -- -b chromium -- -e <chrome-exe> --headless
(see "node test/browser-runner.js -h").
`;

function splitOnDoubleDash(argv) {
  const index = argv.indexOf("--");
  if (index === -1) {
    return {own: argv, passthrough: []};
  }
  return {own: argv.slice(0, index), passthrough: argv.slice(index + 1)};
}

function main() {
  const {own, passthrough} = splitOnDoubleDash(process.argv.slice(2));

  let args;
  try {
    args = parseArgs({
      args: own,
      options: {
        "browser": {type: "string", default: "firefox", short: "b"},
        "mv": {type: "string", short: "m"},
        "no-build": {type: "boolean"},
        "help": {type: "boolean", short: "h"},
      },
    });
  } catch (ex) {
    console.error(`${ex.message}`);
    console.error("Test runner options must be passed after `--`.");
    process.exitCode = 1;
    return;
  }

  if (args.values.help) {
    process.stdout.write(usage);
    return;
  }

  const mv = args.values.mv;
  if (mv != null && mv !== "2" && mv !== "3") {
    console.error(`Unsupported --mv: ${mv} (expected 2 or 3).`);
    process.exitCode = 1;
    return;
  }

  if (!args.values["no-build"]) {
    const target = mv ? `${args.values.browser}-mv${mv}` : args.values.browser;
    console.log(`Running dev build for "${target}" ...`);
    const buildResult = spawnSync(process.execPath, [path.join(rootDir, "..", "tools", "build.js"), "-t", target, "-m", "dev"], {stdio: "inherit"});
    if (buildResult.status !== 0) {
      process.exitCode = buildResult.status || 1;
      return;
    }
  }

  const test = spawnSync(process.execPath, [path.join(rootDir, "browser-runner.js"), "--browser", args.values.browser, ...passthrough], {stdio: "inherit"});
  if (test.status !== 0) {
    process.exitCode = test.status || 1;
  }
}

main();
