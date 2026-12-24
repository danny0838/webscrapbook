/******************************************************************************
 * Combined entry point that runs the dev build and then the browser tests.
 * Selection options, including a browser key resolved from the test config,
 * are handled here; everything after `--` is passed to the runner unchanged.
 *****************************************************************************/

import fs from "fs";
import path from "path";
import {fileURLToPath} from "url";
import {parseArgs} from "util";
import {spawnSync} from "child_process";

const currentFile = fileURLToPath(import.meta.url);
const rootDir = path.dirname(currentFile);

function buildUsage(browsers) {
  const keys = Object.keys(browsers).join(", ") || "(none configured)";
  return `\
Usage: npm run test [-- [-b KEY] [-m N] [--no-build] [-- [options ...]]]

Runs the dev build and then the browser tests in one command.

  -b, --browser KEY      A browser family {firefox,chromium} or a key under
                         "browsers" in test/config(.local).json (listed at the
                         bottom). An entry supplies its browser family,
                         exe-path, and/or driver. Values can be overridden by
                         passing their runner equivalents after "--".
                         (default: firefox)
  -m, --mv N             Manifest version for the build target. {2,3}
                         (default: the browser's own default target)
      --no-build         Skip the dev build. (default: build first)
  -h, --help             Show this help.

A config "browsers" entry looks like:
  "fx-123": {"browser": "firefox", "exe": ".../firefox.exe", "driver": "..."}

Options after "--" are passed to the test runner unchanged,
e.g., npm run test -- -b fx-123 -- --headless
(see "node test/browser-runner.js -h").

Configured browser keys:
  ${keys}
`;
}

function splitOnDoubleDash(argv) {
  const index = argv.indexOf("--");
  if (index === -1) {
    return {own: argv, passthrough: []};
  }
  return {own: argv.slice(0, index), passthrough: argv.slice(index + 1)};
}

function loadBrowsers() {
  const read = (name) => {
    let data;
    try {
      data = fs.readFileSync(path.join(rootDir, name), "utf8");
    } catch {
      return {};
    }
    return JSON.parse(data);
  };
  return {...read("config.json"), ...read("config.local.json")}.browsers || {};
}

function driverDir(driver) {
  // PATH entries are directories; accept either the driver file or its folder.
  try {
    return fs.statSync(driver).isDirectory() ? driver : path.dirname(driver);
  } catch {
    return driver;
  }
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
    process.stdout.write(buildUsage(loadBrowsers()));
    return;
  }

  const mv = args.values.mv;
  if (mv != null && mv !== "2" && mv !== "3") {
    console.error(`Unsupported --mv: ${mv} (expected 2 or 3).`);
    process.exitCode = 1;
    return;
  }

  const entry = loadBrowsers()[args.values.browser];
  const browser = entry ? entry.browser : args.values.browser;

  const runnerArgs = ["--browser", browser];
  if (entry && entry.exe) {
    runnerArgs.push("--exe-path", entry.exe);
  }
  runnerArgs.push(...passthrough);

  if (!args.values["no-build"]) {
    const target = mv ? `${browser}-mv${mv}` : browser;
    console.log(`Running dev build for "${target}" ...`);
    const buildResult = spawnSync(process.execPath, [path.join(rootDir, "..", "tools", "build.js"), "-t", target, "-m", "dev"], {stdio: "inherit"});
    if (buildResult.status !== 0) {
      process.exitCode = buildResult.status || 1;
      return;
    }
  }

  const opts = {stdio: "inherit"};
  if (entry && entry.driver) {
    const dir = driverDir(entry.driver);
    opts.env = {...process.env, PATH: `${dir}${path.delimiter}${process.env.PATH}`};
  }

  const test = spawnSync(process.execPath, [path.join(rootDir, "browser-runner.js"), ...runnerArgs], opts);
  if (test.status !== 0) {
    process.exitCode = test.status || 1;
  }
}

main();
