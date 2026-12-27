import fs from 'fs/promises';
import path from 'path';
import {fileURLToPath} from 'url';
import {parseArgs} from 'node:util';

import {globSync} from 'glob';
import webExt from 'web-ext';
import {rollup} from 'rollup';

// Get the directory name in ESM
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const srcDir = path.join(ROOT, 'src');
const testDir = path.join(srcDir, 'test');
const artifactsDir = path.join(ROOT, 'dist');

async function build(target) {
  switch (target) {
    case 'firefox-mv3': {
      console.log('Building files for Firefox (MV3)...');
      await fs.copyFile(path.join(srcDir, 'manifest.firefox.json'), path.join(srcDir, 'manifest.json'));
      break;
    }
    case 'chromium':
    case 'chromium-mv3': {
      console.log('Building files for Chromium (MV3)...');
      await fs.copyFile(path.join(srcDir, 'manifest.chromium.json'), path.join(srcDir, 'manifest.json'));
      break;
    }
    case 'firefox':
    case 'firefox-mv2': {
      console.log('Building files for Firefox (MV2)...');
      await fs.copyFile(path.join(srcDir, 'manifest.firefox-mv2.json'), path.join(srcDir, 'manifest.json'));
      break;
    }
    case 'chromium-mv2': {
      console.log('Building files for Chromium (MV2)...');
      await fs.copyFile(path.join(srcDir, 'manifest.chromium-mv2.json'), path.join(srcDir, 'manifest.json'));
      break;
    }
    default: {
      throw new Error(`Unsupported target: ${target}`);
    }
  }

  // sync version to manifest files
  {
    const version = (await fs.readFile('package.json', 'utf8').then(JSON.parse)).version;
    for (const dst of globSync([
      path.join(srcDir, 'manifest.*.json'),
    ], {windowsPathsNoEscape: true})) {
      const data = await fs.readFile(dst, 'utf8').then(JSON.parse);
      if (data.version !== version) {
        console.log(`Updating version for "${dst}" ...`);
        data.version = version;
        await fs.writeFile(dst, JSON.stringify(data, null, 2) + '\n');
      }
    }
  }

  {
    const bundle = await rollup({
      input: path.join(srcDir, "content/index.mjs"),
      external: [
        path.join(srcDir, "lib/browser-polyfill.js"),
        path.join(srcDir, "lib/polyfill.js"),
        path.join(srcDir, "lib/webext-polyfill.js"),
        path.join(srcDir, "lib/mime.js"),
        path.join(srcDir, "lib/sha.js"),
      ],
    });
    await bundle.write({
      file: path.join(srcDir, "content/index.js"),
      format: 'iife',
      globals: {
        [path.join(srcDir, "lib/browser-polyfill.js")]: "browser",
        [path.join(srcDir, "lib/mime.js")]: "Mime",
        [path.join(srcDir, "lib/sha.js")]: "jsSHA",
      },
      sourcemap: true,
      sourcemapExcludeSources: true,
    });
  }
}

async function buildTest(target) {
  const testExternalDir = path.join(ROOT, 'test', 'external');
  switch (target) {
    case 'firefox-mv3': {
      console.log('Building test files for Firefox (MV3)...');
      await fs.copyFile(path.join(testExternalDir, 'manifest.firefox.json'), path.join(testExternalDir, 'manifest.json'));
      break;
    }
    case 'chromium':
    case 'chromium-mv3': {
      console.log('Building test files for Chromium (MV3)...');
      await fs.copyFile(path.join(testExternalDir, 'manifest.chromium.json'), path.join(testExternalDir, 'manifest.json'));
      break;
    }
    case 'firefox':
    case 'firefox-mv2': {
      console.log('Building test files for Firefox (MV2)...');
      await fs.copyFile(path.join(testExternalDir, 'manifest.firefox-mv2.json'), path.join(testExternalDir, 'manifest.json'));
      break;
    }
    case 'chromium-mv2': {
      console.log('Building test files for Chromium (MV2)...');
      await fs.copyFile(path.join(testExternalDir, 'manifest.chromium-mv2.json'), path.join(testExternalDir, 'manifest.json'));
      break;
    }
    default: {
      throw new Error(`Unsupported target: ${target}`);
    }
  }

  console.log('Patching manifest.json for dev environment...');
  const src = path.join(srcDir, 'manifest.json');
  const data = await fs.readFile(src, 'utf8').then(JSON.parse);
  data.name += " (dev)";
  data.author = "test";
  data.permissions.push("management");
  if (data.web_accessible_resources?.[0]?.use_dynamic_url) {
    data.web_accessible_resources[0].use_dynamic_url = false;
  }

  await fs.writeFile(src, JSON.stringify(data, null, 2) + '\n');

  // merge test config into the extension-readable location under src
  console.log('Merging test configs into src/test/config.json for the extension...');
  const configDir = path.join(ROOT, 'test');
  const config = await fs.readFile(path.join(configDir, 'config.json'), 'utf8').then(JSON.parse);
  const config2 = await fs.readFile(path.join(configDir, 'config.local.json'), 'utf8').catch(() => "{}").then(JSON.parse);
  await fs.writeFile(path.join(testDir, 'config.json'), JSON.stringify({...config, ...config2}, null, 2) + '\n');
}

async function dev(target) {
  await build(target);
  await buildTest(target);
}

async function pack(target) {
  await build(target);

  const filename = `webscrapbook.${target.startsWith('firefox') ? 'xpi' : 'zip'}`;
  webExt.cmd.build({
    target,
    sourceDir: srcDir,
    artifactsDir,
    filename,
    overwriteDest: true,
    ignoreFiles: [
      '**/*.map',
      'manifest.*.json',
      'test',
    ],
  });
}

async function main() {
  const args = parseArgs({
    options: {
      help: {
        type: 'boolean',
        short: 'h',
      },
      target: {
        type: 'string',
        default: 'firefox',
        short: 't',
      },
      mode: {
        type: 'string',
        default: 'dev',
        short: 'm',
      },
    },
  });

  if (args.values.help) {
    const usage = `\
Usage: node build.js [options ...]

Options:
  -h, --help           Display usage help.
  -t, --target=TARGET  Target browser. {firefox,chromium}[-{mv3,mv2}]
  -m, --mode=MODE      Mode of action. {dev,build,pack}
`;
    process.stdout.write(usage);
    process.exit(0);
  }

  switch (args.values.mode) {
    case 'build': {
      await build(args.values.target);
      break;
    }
    case 'dev': {
      await dev(args.values.target);
      break;
    }
    case 'pack': {
      await pack(args.values.target);
      break;
    }
    default: {
      throw new Error(`Unsupported mode: ${args.values.mode}`);
    }
  }
}

main();
