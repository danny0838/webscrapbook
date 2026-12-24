# Development

## Environment setup

1. Clone or download the source code from this repository.

2. Install [Node.js](https://nodejs.org).

3. Enter the project root and run `npm ci` to install dependencies.

4. Install [Python](https://www.python.org) ≥ 3.8 and [PyWebScrapBook](https://github.com/danny0838/PyWebScrapBook). (Optional, for e2e capture and backend tests)

5. Copy `test/config.json` to `test/config.local.json` and edit it to make sure that `server_port`, `server_port2`, and `backend_port` are available (not used by other applications). You can also register your locally installed browsers under `browsers` (see [Automated tests](#automated-tests)) so that you can select one by name instead of passing its path every time.

## Tests

### Automated tests

* **Firefox**: Run `npm run test` to build and run tests.

* **Chromium**: Run `npm run test -- -b chromium [-- -e <path-to-cft>]` to build and run tests for Chromium (where `<path-to-cft>` is the local path of **[Chrome for Testing](https://googlechromelabs.github.io/chrome-for-testing/)**, since standard Chrome does not support automation; alternatively, register a local "chromium" browser to provide the default).

* **Node.js**: Run `npm run test:node` to run tests for shared modules in Node environment.

> A browser can also be selected by a key defined under `browsers` in `test/config.local.json` like:
>
> ```json
> "browsers": {
>   "fx-dev": {"browser": "firefox", "exe": "C:\\Program Files\\Firefox Developer Edition\\firefox.exe"}
> }
> ```
>
> They can also be "firefox" or "chromium" to override the default, like:
>
> ```json
> "browsers": {
>   "chromium": {"browser": "chromium", "exe": "C:\\...\\chrome.exe", "driver": "C:\\...\\chromedriver.exe"}
> }
> ```
>
> Check `npm run test -- -h` for more available test options and the configured browser keys.

### Manual tests

1. Run `npm run dev:<browser>` to build for the specific browser.

   > `<browser>` may be `firefox2`, `firefox3`, `chromium2`, `chromium3` for the corresponding variants of Firefox/Chromium and MV2/MV3; and `firefox` and `chromium` for the default MV variant.

2. Load `src/` to install WebScrapBook as a temporary extension.

   > To load an extension: open the browser, enter the `Extensions` manager, enable `Developer mode`, click `Load unpacked`, and pick the directory (or a file in the directory in Firefox).

3. Run `npm run serve` to start the local test server, and tweak WebScrapBook option `Backend server > Address` to match `http://localhost:<backend_port>/`. (Optional, for e2e capture and backend tests)

4. Load `test/external/` to install the external test extension. (Optional, for external messaging tests)

5. Click on the action of the extension and choose `Tests` to select the tests to run.

### Notes

* It's recommended to use a different user account or profile of the browser, or use another build of browser (such as Firefox Developer Edition and Chrome for Testing) for tests.

* For MV3 extension in Chromium, start the browser with `--allowlisted-extension-id=<extenison-id>` CLI argument to allow `webRequestBlocking` permission.

* Tests may fail due to several uncertain issues of the browser, such as the time required for an async script to complete. Here are some hints for further investigation:
  * **Run tests repeatedly**: varying fails/errors suggest there's an issue of the browser or somewhere rather than the extension itself.
  * **Clear browser cache**: to avoid fails due to retrieving outdated testing page content.
  * **Use clean profile**: in Chromium, tests could get repeatedly fail for a long living user account, and shifting to another user resolves it. In Firefox, this can resolve a profile issue after version change.

## Build extension package(s)

Enter the project root and run `npm run pack` to build and pack. The packed extension installers will be available in `dist`.
