import fs from "fs/promises";
import path from "path";
import {tmpdir} from "os";
import {fileURLToPath} from "url";
import {parseArgs} from "util";
import {spawn, execFileSync} from "child_process";

import Mocha from "mocha";
import {Builder, By, until} from "selenium-webdriver";
import chrome from "selenium-webdriver/chrome.js";
import firefox from "selenium-webdriver/firefox.js";
import {getBinaryPaths} from "selenium-webdriver/common/driverFinder.js";

const currentFile = fileURLToPath(import.meta.url);
const rootDir = path.dirname(currentFile);
const srcDir = path.resolve(rootDir, path.join("..", "src"));
const srcDirExternal = path.resolve(rootDir, "external");

const POLL_INTERVAL = 300;

let context = null;

async function launchDriver({profileDirectory, browserName, exePath, headless, incognito, manifest}) {
  if (browserName === "chromium") {
    const options = new chrome.Options();
    if (exePath) { options.setBinaryPath(exePath); }
    if (headless) { options.addArguments("--headless=new"); }
    options.addArguments(`--user-data-dir=${profileDirectory}`);
    options.addArguments(`--load-extension=${srcDir},${srcDirExternal}`);
    options.addArguments("--log-level=3");
    options.addArguments("--no-first-run");
    options.addArguments("--disable-backgrounding-occluded-windows");
    options.addArguments("--disable-background-timer-throttling");
    options.addArguments("--disable-background-networking");
    options.addArguments("--disable-default-apps");
    options.setUserPreferences({
      "download.default_directory": path.join(profileDirectory, "downloads"),
      "download.prompt_for_download": false,
      "download.directory_upgrade": true,
    });

    // CLI argument to allow MV2 extension (for Chromium < 150)
    if (manifest.manifest_version === 2) {
      options.addArguments("--disable-features=ExtensionManifestV2Unsupported,ExtensionManifestV2Disabled");
    }

    return {
      driver: await new Builder()
        .forBrowser("chrome")
        .setChromeOptions(options)
        .build(),
      options,
    };
  }

  if (browserName === "firefox") {
    const options = new firefox.Options();
    if (exePath) { options.setBinary(exePath); }
    if (headless) { options.addArguments("-headless"); }
    if (incognito) { options.addArguments("-private-window"); }
    options.addArguments("-profile", profileDirectory);

    // disable auto update
    options.setPreference("app.update.auto", false);
    options.setPreference("app.update.enabled", false);
    options.setPreference("app.update.silent", false);
    options.setPreference("app.update.mode", 0);
    options.setPreference("app.update.service.enabled", false);
    options.setPreference("app.update.background.interval", 0);
    options.setPreference("browser.download.dir", path.join(profileDirectory, "downloads"));
    options.setPreference("browser.download.folderList", 2);
    options.setPreference("browser.download.useDownloadDir", true);
    options.setPreference("browser.helperApps.neverAsk.saveToDisk", "text/plain, application/x-maff");

    // disable the default-browser/pin check dialog and the first-run
    // about:welcome tab, which both appear on fresh test profiles
    options.setPreference("browser.shell.checkDefaultBrowser", false);
    options.setPreference("browser.shell.setDefaultGuidanceNotifications", false);
    options.setPreference("browser.aboutwelcome.enabled", false);

    const version = (() => {
      const {browserPath} = getBinaryPaths(options);
      const output = execFileSync(browserPath, ["--version"], {encoding: "utf8"});
      const match = output.match(/\b(\d+)\./);
      if (!match) {
        throw new Error(`Unable to detect Firefox version: ${output}`);
      }
      return Number(match[1]);
    })();

    const service = new firefox.ServiceBuilder();
    if (version >= 159) {
      service.setEnvironment({...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1"});
    } else if (version >= 138) {
      service.addArguments("--allow-system-access");
    }

    return {
      driver: await new Builder()
        .forBrowser("firefox")
        .setFirefoxService(service)
        .setFirefoxOptions(options)
        .build(),
      options,
    };
  }

  throw new Error(`Unsupported browser: ${browserName}`);
}

async function loadExtensions({driver, browserName, incognito, manifest, options}) {
  if (browserName === "chromium") {
    const {extensionId, extensionUrl, extensionIdExt} = await (async () => {
      const timeout = 8000;
      const startTime = Date.now();
      let extensionId, extensionUrl, extensionIdExt;
      while (Date.now() - startTime < timeout) {
        const result = await driver.sendAndGetDevToolsCommand("Target.getTargets", {});
        const targets = result.targetInfos.filter(t => (
          ["service_worker", "background_page"].includes(t.type) &&
          t.url.startsWith("chrome-extension://")
        ));
        for (const target of targets) {
          const u = new URL(target.url);
          if (target.title === "WebScrapBook External Test" || u.pathname === "/background.js") {
            extensionIdExt = u.host;
          } else {
            extensionId = u.host;
            extensionUrl = `${u.protocol}//${u.host}/`;
          }
        }
        if (extensionId && extensionIdExt) {
          return {extensionId, extensionUrl, extensionIdExt};
        }
        await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL));
      }
      throw new Error("Unable to find the installed extensions.");
    })();

    // grant permission for incognito
    if (incognito) {
      const toggleIncognito = async (extensionId) => {
        await driver.get(`chrome://extensions/?id=${extensionId}`);
        const doToggle = (click = false) => driver.executeScript((click) => {
          try {
            const manager = document.querySelector('extensions-manager');
            const detailView = manager.shadowRoot.querySelector('extensions-detail-view');
            const incognitoItem = detailView.shadowRoot.querySelector('#allow-incognito');
            const toggle = incognitoItem.shadowRoot.querySelector('cr-toggle');
            const state = toggle.checked;
            if (click && state === false) {
              toggle.click();
              return true;
            }
            return state;
          } catch {
            return null;
          }
        }, click);
        await driver.wait(() => doToggle(true), 10000);
        await driver.wait(doToggle, 10000);
      };
      await toggleIncognito(extensionId);
      await toggleIncognito(extensionIdExt);
    }

    // restart the driver with tweaked arguments
    if (manifest.manifest_version === 3 || incognito) {
      await driver.quit();

      // add CLI argument to allow webRequestBlocking permission in MV3
      if (manifest.manifest_version === 3) {
        options.addArguments(`--allowlisted-extension-id=${extensionId}`);
      }

      if (incognito) {
        options.addArguments("--incognito");
      }

      driver = await new Builder()
        .forBrowser("chrome")
        .setChromeOptions(options)
        .build();
    }

    return {driver, extensionId, extensionUrl};
  }

  if (browserName === "firefox") {
    const capabilities = await driver.getCapabilities();
    const version = Number(capabilities.get("browserVersion").match(/^\d+/)[0]);

    const extensionId = await driver.installAddon(srcDir, true);
    const extensionIdExt = await driver.installAddon(srcDirExternal, true);

    await driver.setContext("chrome");
    const extensionUrl = await driver.executeScript((extId) => {
      // eslint-disable-next-line
      return WebExtensionPolicy.getByID(extId).getURL("");
    }, extensionId);
    await driver.setContext("content");

    // grant permission for incognito
    if (incognito) {
      await driver.get("about:addons");

      // for older browser (e.g., Firefox 79)
      const mime = await driver.executeScript(() => document.contentType);
      if (mime !== "text/html") {
        throw new Error('Unable to tweak add-ons for incognito for this browser.');
      }

      const tab = await driver.wait(
        until.elementLocated(By.css('button[role="tab"][name="extension"], moz-page-nav-button[view="extension"]')),
        5000,
      );
      const toggleIncognito = async (extensionId) => {
        tab.click();
        const cardAnchor = await driver.wait(
          until.elementLocated(By.css(`[addon-id="${extensionId}"] h3 a`)),
          5000,
        );
        await driver.executeScript(e => e.click(), cardAnchor);
        const incRadio = await driver.wait(
          until.elementLocated(By.css(`[addon-id="${extensionId}"] input[name="private-browsing"][value="1"]`)),
          5000,
        );
        incRadio.click();
      };
      await toggleIncognito(extensionId);
      await toggleIncognito(extensionIdExt);
      await driver.sleep(1000);
    }

    // grant host permission for MV3 extension in older Firefox
    if (manifest.manifest_version === 3 && version < 127) {
      await driver.get("about:addons");
      const tab = await driver.wait(
        until.elementLocated(By.css('button[role="tab"][name="extension"]')),
        5000,
      );
      tab.click();
      const cardAnchor = await driver.wait(
        until.elementLocated(By.css(`[addon-id="${extensionId}"] h3 a`)),
        5000,
      );
      await driver.executeScript(e => e.click(), cardAnchor);
      const permBtn = await driver.wait(
        until.elementLocated(By.css(`[addon-id="${extensionId}"] [name="permissions"]`)),
        5000,
      );
      permBtn.click();
      const permInput = await driver.wait(
        until.elementLocated(By.css(`[addon-id="${extensionId}"] [permission-all-sites]`)),
        5000,
      );
      await driver.executeScript(e => e.click(), permInput);
    }

    return {driver, extensionId, extensionUrl};
  }

  throw new Error(`Unsupported browser: ${browserName}`);
}

async function modifyOptions({driver, extensionUrl, options}) {
  await driver.get(`${extensionUrl}test/utils.html`);
  await driver.wait(() => driver.executeScript(() => !!globalThis.utils), 10000,
    "Extension utils are not available on the loaded page.");
  await driver.executeScript((opts) => globalThis.utils.setOptions(opts), options);
}

async function runTestSuite({browserName, exePath, headless, incognito, grep, resources, dryRun, reporter, keepOpen}) {
  const manifest = await fs.readFile(path.join(srcDir, "manifest.json"), "utf8").then(JSON.parse);

  const profileDirectory = await fs.mkdtemp(path.join(tmpdir(), "webscrapbook-tests-"));

  let serverController = null;
  let driver = null;
  let failed = false;

  try {
    console.debug("Starting fixture server ...");
    serverController = new AbortController();
    // Ignore the child's stdio; otherwise the server will block when the
    // default pipe buffer fills.
    const child = spawn("python", [path.join(rootDir, 'server.py')], {stdio: "ignore", signal: serverController.signal});
    child.once('error', (ex) => {
      if (ex.code === 'ABORT_ERR') { return; }
      console.error('Process error:', ex);
    });

    console.debug("Launching browser with profile: %s", profileDirectory);
    const {driver: newDriver, options} = await launchDriver({profileDirectory, browserName, exePath, headless, incognito, manifest});
    driver = newDriver;

    const {driver: updatedDriver, extensionId, extensionUrl} = await loadExtensions({driver, browserName, incognito, manifest, options});
    driver = updatedDriver;

    // load config: base is required, local is optional
    const config = await fs.readFile(path.join(rootDir, "config.json"), "utf8").then(JSON.parse);
    const config2 = await fs.readFile(path.join(rootDir, "config.local.json"), "utf8").catch(() => "{}").then(JSON.parse);
    Object.assign(config, config2);

    // set options
    const port = config.backend_port;
    const portStr = (port === 80) ? "" : `:${port}`;
    const serverUrl = `http://localhost${portStr}/`;
    await modifyOptions({driver, extensionUrl, options: {
      "server.url": serverUrl,
    }});

    // run tests
    context = {driver, extensionUrl, config, grep, resources, browserHeadless: headless, reporter};
    const mocha = new Mocha({
      grep,
      reporter,
      dryRun,
      timeout: 60000,
      slow: 10000,
    });
    mocha.addFile(path.resolve(rootDir, "./test_browser.mjs"));
    mocha.addFile(path.resolve(rootDir, "./test_viewer.mjs"));
    mocha.addFile(path.resolve(rootDir, "./test_editor.mjs"));
    mocha.addFile(path.resolve(rootDir, "./test_largefile.mjs"));

    await mocha.loadFilesAsync();
    const failures = await new Promise((resolve) => mocha.run(resolve));
    failed = failures > 0;
  } catch (ex) {
    console.error(ex);
    failed = true;
  } finally {
    if (driver) {
      if (keepOpen) {
        console.debug("Waiting for browser shutdown ...");
        while (true) {
          try {
            await driver.getAllWindowHandles();
          } catch {
            break;
          }
          await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL));
        }
      } else {
        console.debug("Shutting down browser ...");
        try {
          await driver.quit();
        } catch (ex) {
          console.error("Unable to shut down browser cleanly:", ex);
        }
      }
    }

    if (serverController) {
      console.debug("Shutting down fixture server ...");
      try {
        serverController.abort();
      } catch (ex) {
        console.error("Unable to shut down server:", ex);
      }
    }

    console.debug("Removing profile directory ...");
    await fs.rm(profileDirectory, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 500,
    });
  }

  return failed;
}

function isMain() {
  const entryFile = process.argv[1];
  if (!entryFile) { return false; }
  return currentFile === path.resolve(entryFile);
}

async function main() {
  const args = parseArgs({
    options: {
      "help": {
        type: "boolean",
        short: "h",
      },
      "browser": {
        type: "string",
        default: "firefox",
        short: "b",
      },
      "exe-path": {
        type: "string",
        short: "e",
      },
      "headless": {
        type: "boolean",
      },
      "incognito": {
        type: "boolean",
      },
      "keep": {
        type: "boolean",
      },
      "grep": {
        type: "string",
        default: "",
        short: "g",
      },
      "use": {
        type: "string",
        default: "",
        short: "u",
      },
      "dry-run": {
        type: "boolean",
      },
      "verbose": {
        type: "boolean",
        short: "v",
      },
    },
  });

  if (args.values.help) {
    const usage = `\
Usage: node test/browser-runner.js [options ...]

Options:
  -h, --help             Display usage help.
  -b, --browser BROWSER  The browser to test. {firefox,chromium}
  -e, --exe-path PATH    The browser executable path.
  --headless             Launch the browser headlessly.
  --incognito            Launch the browser in incognito (private) mode.
  --keep                 Keep the browser open after tests done.
  -g, --grep PATTERN     The matching regex pattern for tests to run.
  -u, --use              Special resources available for tests. {largefile}
  --dry-run              Report tests without executing them
  -v, --verbose          Show verbose output.
`;
    process.stdout.write(usage);
    process.exit(0);
  }

  const failed = await runTestSuite({
    browserName: args.values["browser"],
    exePath: args.values["exe-path"],
    headless: args.values["headless"],
    incognito: args.values["incognito"],
    keepOpen: args.values["keep"] && !args.values["headless"],
    grep: args.values["grep"],
    resources: args.values["use"].split(/[,\s]+/),
    dryRun: args.values["dry-run"],
    reporter: args.values["verbose"] ? "spec" : "dot",
  });

  if (failed) {
    process.exitCode = 1;
  }
}

if (isMain()) {
  main();
}

export {
  POLL_INTERVAL,
  context,
  modifyOptions,
};
