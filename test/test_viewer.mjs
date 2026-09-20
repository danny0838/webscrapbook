import {By, until} from "selenium-webdriver";
import assert from "assert/strict";

import {MochaQuery as $} from "../src/test/lib/mocha-query.mjs";
import {POLL_INTERVAL, context as testContext, modifyOptions} from "./browser-runner.js";

if (!testContext) {
  throw new Error("test context not initialized");
}

const {driver, extensionUrl, config, grep, reporter} = testContext;
const $it = $(it);

const driverCapabilies = await driver.getCapabilities();

// SHA-256 hex digest of a resource's bytes. Works both in Node and, via
// `new Function`, inside the browser page. Reused across viewer tests to
// confirm a rewritten blob resolves to the original file's content.
async function fetchDigestHex(url) {
  const ab = await fetch(url).then(r => r.arrayBuffer());
  const hash = await crypto.subtle.digest("SHA-256", ab);
  return Array.prototype.map.call(
    new Uint8Array(hash),
    b => b.toString(16).padStart(2, "0"),
  ).join('');
}

describe('Automated viewer tests', function () {
  this.timeout(30000);
  this.slow(10000);
  this.retries(2);

  const port = config.server_port;
  const portStr = (port === 80) ? '' : `:${port}`;
  const localhost = `http://localhost${portStr}`;

  const port2 = config.server_port2;
  const portStr2 = (port2 === 80) ? '' : `:${port2}`;
  const localhost2 = `http://localhost${portStr2}`;

  async function resetTabs() {
    const [handle] = await driver.getAllWindowHandles();
    await driver.switchTo().window(handle);
    await driver.get(`${extensionUrl}test/utils.html`);
    await driver.executeScript(async () => {
      // clear other tabs
      const {id: tabId} = await browser.tabs.getCurrent();
      const tabIds = (await browser.tabs.query({}))
        .filter(t => t.id !== tabId)
        .map(t => t.id);
      await browser.tabs.remove(tabIds);

      // clear downloads
      const downloads = await browser.downloads.search({});
      await Promise.all(downloads.map(({id, state}) => {
        return (state === "complete") ?
          browser.downloads.removeFile(id) :
          browser.downloads.cancel(id);
      }));
      await browser.downloads.erase({});
    });
  }

  before('Initialize driver', async function () {
    await driver.get(localhost);
  });

  beforeEach(resetTabs);

  after(resetTabs);

  function isLoadPage(url) {
    try {
      const u = typeof url === 'string' ? new URL(url) : url;
      return u.protocol.includes("-extension:") && u.pathname === "/viewer/load.html";
    } catch (ex) {
      // invalid URL
      return false;
    }
  }

  function isViewPage(url) {
    try {
      const u = typeof url === 'string' ? new URL(url) : url;
      return u.protocol.includes("-extension:") && u.pathname === "/viewer/view.html";
    } catch (ex) {
      // invalid URL
      return false;
    }
  }

  context('basic', function () {
    async function assertConformingArchive({archiveUrl, resourceImageUrl, expectedParams}) {
      await driver.get(archiveUrl);
      await driver.wait(async () => isViewPage(await driver.getCurrentUrl()), 5000);
      const iframe = await driver.wait(until.elementLocated(By.css('iframe[data-loaded="true"]')), 5000);

      const params = new URL(await driver.getCurrentUrl()).searchParams;
      for (const [key, value] of Object.entries(expectedParams)) {
        assert.strictEqual(params.get(key), value, `URL search param "${key}" not matched`);
      }

      await driver.switchTo().frame(iframe);
      const imgHash = await driver.executeScript(async (fnStr) => {
        const fetchDigestHex = new Function(`return ${fnStr}`)();
        const url = (document.contentType === "image/svg+xml") ?
          document.querySelector('image').href.baseVal :
          document.querySelector('img').src;
        return await fetchDigestHex(url);
      }, fetchDigestHex);
      assert.deepEqual(imgHash, await fetchDigestHex(resourceImageUrl));
    }

    async function assertNonConformingArchive({archiveUrl, errorMsgPatterns}) {
      await driver.get(archiveUrl);
      await driver.wait(async () => isLoadPage(await driver.getCurrentUrl()), 5000);
      const elems = await driver.wait(until.elementsLocated(By.css('span.error')), 5000);
      assert.ok(elems.length > 0);
      if (errorMsgPatterns) {
        const texts = await Promise.all(elems.map(x => x.getText()));
        for (const pattern of errorMsgPatterns) {
          assert.ok(texts.find(x => pattern.test(x)), `Matching error message not found: ${pattern}`);
        }
      }
    }

    context('HTZ', function () {
      it('should view a conforming HTZ archive', async function () {
        await assertConformingArchive({
          archiveUrl: `${localhost}/viewer_validate/htz_good.py`,
          resourceImageUrl: `${localhost}/viewer_validate/htz_good/red.bmp`,
          expectedParams: {"p": "index.html"},
        });
      });

      it('should not view a non-conforming HTZ archive', async function () {
        await assertNonConformingArchive({
          archiveUrl: `${localhost}/viewer_validate/htz_bad_1_no_index.py`,
          errorMsgPatterns: [/No available page found/],
        });
      });
    });

    context('MAFF', function () {
      it('should view a conforming MAFF archive (elementary HTML)', async function () {
        await assertConformingArchive({
          archiveUrl: `${localhost}/viewer_validate/maff_elementary_html.py`,
          resourceImageUrl: `${localhost}/viewer_validate/maff_elementary_html/1269184827724_474/index_files/test-image.png`,
          expectedParams: {
            "p": "1269184827724_474/index.html",
            "d": "1269184827724_474",
          },
        });
      });

      it('should view a conforming MAFF archive (elementary XHTML)', async function () {
        await assertConformingArchive({
          archiveUrl: `${localhost}/viewer_validate/maff_elementary_xhtml.py`,
          resourceImageUrl: `${localhost}/viewer_validate/maff_elementary_xhtml/1269184839791_914/index_files/test-image.png`,
          expectedParams: {
            "p": "1269184839791_914/index.xhtml",
            "d": "1269184839791_914",
          },
        });
      });

      it('should view a conforming MAFF archive (elementary PNG)', async function () {
        await assertConformingArchive({
          archiveUrl: `${localhost}/viewer_validate/maff_elementary_png.py`,
          resourceImageUrl: `${localhost}/viewer_validate/maff_elementary_png/1269184832034_375/index.png`,
          expectedParams: {
            "p": "1269184832034_375/index.png",
            "d": "1269184832034_375",
          },
        });
      });

      it('should view a conforming MAFF archive (elementary SVG)', async function () {
        await assertConformingArchive({
          archiveUrl: `${localhost}/viewer_validate/maff_elementary_svg.py`,
          resourceImageUrl: `${localhost}/viewer_validate/maff_elementary_svg/1269184836529_277/index_files/test-image.png`,
          expectedParams: {
            "p": "1269184836529_277/index.svg",
            "d": "1269184836529_277",
          },
        });
      });

      it('should view a conforming MAFF archive (basic HTML)', async function () {
        await assertConformingArchive({
          archiveUrl: `${localhost}/viewer_validate/maff_basic_html.py`,
          resourceImageUrl: `${localhost}/viewer_validate/maff_basic_html/1269184802698_598/index_files/test-image.png`,
          expectedParams: {
            "p": "1269184802698_598/index.html",
            "d": "1269184802698_598",
          },
        });
      });

      it('should view a conforming MAFF archive (basic XHTML)', async function () {
        await assertConformingArchive({
          archiveUrl: `${localhost}/viewer_validate/maff_basic_xhtml.py`,
          resourceImageUrl: `${localhost}/viewer_validate/maff_basic_xhtml/1269184815484_901/index_files/test-image.png`,
          expectedParams: {
            "p": "1269184815484_901/index.xhtml",
            "d": "1269184815484_901",
          },
        });
      });

      it('should view a conforming MAFF archive (basic PNG)', async function () {
        await assertConformingArchive({
          archiveUrl: `${localhost}/viewer_validate/maff_basic_png.py`,
          resourceImageUrl: `${localhost}/viewer_validate/maff_basic_png/1269184807448_171/index.png`,
          expectedParams: {
            "p": "1269184807448_171/index.png",
            "d": "1269184807448_171",
          },
        });
      });

      it('should view a conforming MAFF archive (basic SVG)', async function () {
        await assertConformingArchive({
          archiveUrl: `${localhost}/viewer_validate/maff_basic_svg.py`,
          resourceImageUrl: `${localhost}/viewer_validate/maff_basic_svg/1269184811769_549/index_files/test-image.png`,
          expectedParams: {
            "p": "1269184811769_549/index.svg",
            "d": "1269184811769_549",
          },
        });
      });

      it('should not view a non-conforming MAFF archive (empty)', async function () {
        await assertNonConformingArchive({
          archiveUrl: `${localhost}/viewer_validate/maff_bad_1_empty.maff`,
          errorMsgPatterns: [/No available page found/],
        });
      });

      it('should not view a non-conforming MAFF archive (no directory)', async function () {
        await assertNonConformingArchive({
          archiveUrl: `${localhost}/viewer_validate/maff_bad_2_no_dir.py`,
          errorMsgPatterns: [/No available page found/],
        });
      });

      it('should not view a non-conforming MAFF archive (RDF malformed)', async function () {
        await assertNonConformingArchive({
          archiveUrl: `${localhost}/viewer_validate/maff_bad_3_dir_rdf_malformed.py`,
          errorMsgPatterns: [/Unable to get index file in directory: '20170627151254191\/'/, /No available page found/],
        });
      });

      it('should not view a non-conforming MAFF archive (RDF has no index element)', async function () {
        await assertNonConformingArchive({
          archiveUrl: `${localhost}/viewer_validate/maff_bad_4_dir_rdf_no_index.py`,
          errorMsgPatterns: [/Unable to get index file in directory: '20171225171812833\/'/, /No available page found/],
        });
      });

      it('should not view a non-conforming MAFF archive (RDF defines nonexist index file)', async function () {
        await assertNonConformingArchive({
          archiveUrl: `${localhost}/viewer_validate/maff_bad_5_dir_rdf_to_nonexist_index.py`,
          errorMsgPatterns: [/Unable to get index file in directory: '20171225171812833\/'/, /No available page found/],
        });
      });

      it('should not view a non-conforming MAFF archive (RDF defines invalid index file)', async function () {
        await assertNonConformingArchive({
          archiveUrl: `${localhost}/viewer_validate/maff_bad_6_dir_rdf_to_invalid_index.py`,
          errorMsgPatterns: [/Unable to get index file in directory: '20171225171812833\/'/, /No available page found/],
        });
      });

      it('should not view a non-conforming MAFF archive (no index file)', async function () {
        await assertNonConformingArchive({
          archiveUrl: `${localhost}/viewer_validate/maff_bad_7_dir_no_index.py`,
          errorMsgPatterns: [/Unable to get index file in directory: '20171225171812833\/'/, /No available page found/],
        });
      });

      it('should view a multi-page MAFF archive in tabs', async function () {
        await driver.get(`${localhost}/viewer_basic/maff_multi.py`);
        await driver.wait(async () => isViewPage(await driver.getCurrentUrl()), 5000);

        const tabs = await driver.executeScript(async () => {
          return (await browser.tabs.query({})).map(tab => {
            const {id, index, url} = tab;
            return {id, index, url};
          });
        });

        try {
          assert.strictEqual(tabs.length, 3);
          const tabUrlObjs = tabs.map(tab => new URL(tab.url));
          assert.ok(tabUrlObjs.every(u => isViewPage(u)));
          const params = tabUrlObjs.map(u => {
            const pp = u.searchParams;
            return {d: pp.get('d'), p: pp.get('p')};
          }).sort((a, b) => a.d.localeCompare(b.d) || a.p.localeCompare(b.p));
          assert.deepEqual(params, [
            {d: '20171225172746364', p: '20171225172746364/index.html'},
            {d: '20171225172746512', p: '20171225172746512/index.png'},
            {d: '20171225172746808', p: '20171225172746808/index.html'},
          ]);
        } finally {
          await driver.executeScript(
            (ids) => browser.tabs.remove(ids),
            tabs.filter(tab => tab.index !== 0).map(tab => tab.id),
          );
        }
      });
    });

    context('resources handling', function () {
      it('should show title and favicon in the tab', async function () {
        await driver.get(`${localhost}/viewer_basic/resources.py`);
        await driver.wait(async () => isViewPage(await driver.getCurrentUrl()), 5000);
        const iframe = await driver.wait(until.elementLocated(By.css('iframe[data-loaded="true"]')), 5000);

        const title = await driver.executeScript(() => document.title);
        const imgHash = await driver.executeScript(async (fnStr) => {
          const fetchDigestHex = new Function(`return ${fnStr}`)();
          const url = document.querySelector('link[rel~="icon"]').href;
          return await fetchDigestHex(url);
        }, fetchDigestHex);
        assert.strictEqual(title, '中文標題𠀀');
        assert.deepEqual(imgHash, await fetchDigestHex(`${localhost}/viewer_basic/resources/favicon.bmp`));

        await driver.switchTo().frame(iframe);
        const frameCharset = await driver.executeScript(() => document.characterSet);
        const frameTitle = await driver.executeScript(() => document.title);
        const frameContent = await driver.executeScript(() => document.querySelector('p').textContent);
        assert.strictEqual(frameCharset, 'UTF-8');
        assert.strictEqual(frameTitle, '中文標題𠀀');
        assert.strictEqual(frameContent, '中文文本𠀀');
      });

      it('should show title and favicon in the tab for a linked page', async function () {
        await driver.get(`${localhost}/viewer_basic/resources_link.py`);
        await driver.wait(async () => isViewPage(await driver.getCurrentUrl()), 5000);
        const iframe = await driver.wait(until.elementLocated(By.css('iframe[data-loaded="true"]')), 5000);

        await driver.switchTo().frame(iframe);
        await driver.executeScript(() => document.querySelector('a').click());
        await driver.switchTo().defaultContent();
        await driver.sleep(1500);

        const title = await driver.executeScript(() => document.title);
        const imgHash = await driver.executeScript(async (fnStr) => {
          const fetchDigestHex = new Function(`return ${fnStr}`)();
          const url = document.querySelector('link[rel~="icon"]').href;
          return await fetchDigestHex(url);
        }, fetchDigestHex);
        assert.strictEqual(title, '中文标题𠀀');
        assert.deepEqual(imgHash, await fetchDigestHex(`${localhost}/viewer_basic/resources_link/icon.bmp`));

        await driver.switchTo().frame(await driver.findElement(By.css('iframe')));
        const frameCharset = await driver.executeScript(() => document.characterSet);
        const frameTitle = await driver.executeScript(() => document.title);
        const frameContent = await driver.executeScript(() => document.querySelector('p').textContent);
        assert.strictEqual(frameCharset, 'UTF-8');
        assert.strictEqual(frameTitle, '中文标题𠀀');
        assert.strictEqual(frameContent, '简体中文文本𠀀');
      });
    });

    context('frames handling', function () {
      it('should view HTZ/MAFF archives embedded in frames', async function () {
        await driver.get(`${localhost}/viewer_archive_in_frame/frame.html`);
        const frames = await driver.wait(until.elementsLocated(By.css('iframe')), 5000);
        assert.strictEqual(frames.length, 2);

        const titles = ["Example HTZ page", "Example MAFF page"];
        const redBmps = [
          `${localhost}/viewer_archive_in_frame/htz/red.bmp`,
          `${localhost}/viewer_archive_in_frame/maff/20171225172746364/red.bmp`,
        ];

        for (let i = 0; i < frames.length; i++) {
          const frame = frames[i];
          // The archive is shown either by the viewer running in the frame, or by a
          // stub page with a link to the viewer loader.
          const res = await driver.wait(async () => {
            await driver.switchTo().frame(frame);
            try {
              if (!(await driver.executeScript(() => document.readyState === 'complete'))) {
                return null;
              }

              if (await driver.executeScript(() => document.location.protocol) === 'data:') {
                const href = await driver.executeScript(() => document.querySelector('a[href]')?.href);
                return {kind: "link", href};
              }

              const iframe = await driver.wait(until.elementLocated(By.css('iframe[data-loaded="true"]')), 10000);
              await driver.switchTo().frame(iframe);
              const embedded = await driver.executeScript(async () => {
                const title = document.title;
                const text = document.querySelector('p').textContent.trim();
                const imgSrc = document.querySelector('img').getAttribute('src');
                return {title, text, imgSrc};
              });
              return embedded ? {kind: "embedded", ...embedded} : null;
            } finally {
              await driver.switchTo().defaultContent();
            }
          }, 15000, "the frame should embed the archive content or show a link to the viewer");

          switch (res.kind) {
            case 'link': {
              assert.ok(isLoadPage(res.href), "frame should show a viewer loader link");
              break;
            }
            case 'embedded': {
              assert.strictEqual(res.title, titles[i]);
              assert.strictEqual(res.text, '中文 𠀀 にほんご');
              await driver.switchTo().frame(frame);
              try {
                const imgHash = await driver.executeScript(async ([src, fnStr]) => {
                  const fetchDigestHex = new Function(`return ${fnStr}`)();
                  return await fetchDigestHex(src);
                }, [res.imgSrc, fetchDigestHex]);
                assert.strictEqual(imgHash, await fetchDigestHex(redBmps[i]));
              } finally {
                await driver.switchTo().defaultContent();
              }
              break;
            }
            default: {
              throw new Error(`Unknown resource type: ${res.kind}`);
            }
          }
        }
      });
    });

    context('links handling', function () {
      it('should ensure links and back/forward button work', async function () {
        await driver.get(`${localhost}/viewer_interlink/interlink.py`);
        await driver.wait(async () => isViewPage(await driver.getCurrentUrl()), 5000);
        var iframe = await driver.wait(until.elementLocated(By.css('iframe[data-loaded="true"]')), 5000);
        await driver.switchTo().frame(iframe);

        var anchors = await driver.findElements(By.css('a'));
        await anchors[0].click();
        await driver.sleep(1000);
        var result = await driver.executeScript(() => {
          var {innerWidth, innerHeight} = window;
          var {top, right, left, bottom} = document.querySelector('#abc').getBoundingClientRect();
          return {innerWidth, innerHeight, top, right, left, bottom};
        });
        assert.ok(0 <= result.top && result.top < result.innerHeight, "element `#abc` is not visible");

        await driver.navigate().back();
        await driver.sleep(1000);
        await driver.switchTo().defaultContent();
        await driver.switchTo().frame(await driver.findElement(By.css('iframe')));
        var result = await driver.executeScript(() => {
          var {innerWidth, innerHeight} = window;
          var {top, right, left, bottom} = document.querySelector('a').getBoundingClientRect();
          return {innerWidth, innerHeight, top, right, left, bottom};
        });
        assert.ok(0 <= result.top && result.top < result.innerHeight, "element `a` is not visible");

        var anchors = await driver.findElements(By.css('a'));
        await anchors[1].click();
        await driver.switchTo().defaultContent();
        await driver.sleep(1000);
        var u = new URL(await driver.getCurrentUrl());
        assert.strictEqual(u.searchParams.get('p'), 'linked.html');
        await driver.switchTo().frame(await driver.findElement(By.css('iframe')));
        var result = await driver.executeScript(() => {
          var {innerWidth, innerHeight} = window;
          var {top, right, left, bottom} = document.querySelector('#def').getBoundingClientRect();
          return {innerWidth, innerHeight, top, right, left, bottom};
        });
        assert.ok(0 <= result.top && result.top < result.innerHeight, "element `#def` is not visible");

        var anchor = await driver.findElement(By.css('#def a'));
        await anchor.click();
        await driver.switchTo().defaultContent();
        await driver.sleep(1000);
        var u = new URL(await driver.getCurrentUrl());
        assert.strictEqual(u.searchParams.get('p'), 'index.html');
        await driver.switchTo().frame(await driver.findElement(By.css('iframe')));
        var result = await driver.executeScript(() => {
          var {innerWidth, innerHeight} = window;
          var {top, right, left, bottom} = document.querySelector('a[name="def"]').getBoundingClientRect();
          return {innerWidth, innerHeight, top, right, left, bottom};
        });
        assert.ok(0 <= result.top && result.top < result.innerHeight, 'element `a[name="def"]` is not visible');

        await driver.switchTo().defaultContent();
        await driver.navigate().back();
        await driver.sleep(1000);
        var u = new URL(await driver.getCurrentUrl());
        assert.strictEqual(u.searchParams.get('p'), 'linked.html');

        await driver.switchTo().defaultContent();
        await driver.navigate().back();
        await driver.sleep(1000);
        var u = new URL(await driver.getCurrentUrl());
        assert.strictEqual(u.searchParams.get('p'), 'index.html');

        await driver.switchTo().frame(await driver.findElement(By.css('iframe')));
        var anchors = await driver.findElements(By.css('a'));
        await anchors[2].click();
        await driver.switchTo().defaultContent();
        await driver.sleep(1000);
        var u = new URL(await driver.getCurrentUrl());
        assert.strictEqual(u.searchParams.get('p'), 'text.txt');
        await driver.switchTo().frame(await driver.findElement(By.css('iframe')));
        var text = await driver.executeScript(() => document.body.textContent.trim());
        assert.strictEqual(text, 'Text file content.');

        await driver.switchTo().defaultContent();
        await driver.navigate().back();
        await driver.sleep(1000);
        var u = new URL(await driver.getCurrentUrl());
        assert.strictEqual(u.searchParams.get('p'), 'index.html');

        await driver.switchTo().frame(await driver.findElement(By.css('iframe')));
        var anchors = await driver.findElements(By.css('a'));
        await anchors[3].click();
        await driver.switchTo().defaultContent();
        await driver.sleep(1000);
        var u = new URL(await driver.getCurrentUrl());
        assert.strictEqual(u.searchParams.get('p'), 'index.html');
        await driver.get(`${extensionUrl}test/utils.html`);
        var download = await driver.wait(() => driver.executeScript(async () => {
          var downloads = await browser.downloads.search({});
          var [download] = downloads.filter(d => d.state === "complete");
          return download;
        }), 5000);
        assert.strictEqual(download.mime, "text/plain");
        assert.ok(download.filename.match(/[/\\]text-download\.txt$/));
        assert.strictEqual(download.fileSize, 18);

        await driver.switchTo().defaultContent();
        await driver.navigate().back();
        await driver.sleep(1000);
        var u = new URL(await driver.getCurrentUrl());
        assert.strictEqual(u.searchParams.get('p'), 'index.html');

        await driver.switchTo().frame(await driver.findElement(By.css('iframe')));
        var anchors = await driver.findElements(By.css('a'));
        await anchors[4].click();
        await driver.switchTo().defaultContent();
        await driver.wait(until.urlIs('https://example.com/?id=abc#def'), 5000);
      });

      it('should target the correct frame for links', async function () {
        await driver.get(`${localhost}/viewer_interlink_frame/interlink_frame.py`);
        await driver.wait(async () => isViewPage(await driver.getCurrentUrl()), 5000);
        var iframe = await driver.wait(until.elementLocated(By.css('iframe[data-loaded="true"]')), 5000);
        await driver.switchTo().frame(iframe);

        var anchor = await driver.findElement(By.css('a'));
        await anchor.click();
        await driver.sleep(1000);
        await driver.switchTo().frame(await driver.findElement(By.css('iframe[name="nav"]')));
        var p = await driver.findElement(By.css('p'));
        assert.strictEqual(await p.getText(), 'Linked page');

        await driver.navigate().back();
        await driver.sleep(1000);
        await driver.switchTo().defaultContent();
        await driver.switchTo().frame(await driver.findElement(By.css('iframe')));
        await driver.switchTo().frame(await driver.findElement(By.css('iframe[name="nav"]')));
        var p = await driver.findElement(By.css('p'));
        assert.strictEqual(await p.getText(), 'linked (_self)');

        var anchors = await driver.findElements(By.css('a'));
        await anchors[0].click();
        await driver.sleep(1000);
        await driver.switchTo().defaultContent();
        await driver.switchTo().frame(await driver.findElement(By.css('iframe')));
        await driver.switchTo().frame(await driver.findElement(By.css('iframe[name="nav"]')));
        var p = await driver.findElement(By.css('p'));
        assert.strictEqual(await p.getText(), 'Linked page');

        await driver.navigate().back();
        await driver.sleep(1000);
        await driver.switchTo().defaultContent();
        await driver.switchTo().frame(await driver.findElement(By.css('iframe')));
        await driver.switchTo().frame(await driver.findElement(By.css('iframe[name="nav"]')));
        var p = await driver.findElement(By.css('p'));
        assert.strictEqual(await p.getText(), 'linked (_self)');

        var anchors = await driver.findElements(By.css('a'));
        await anchors[1].click();
        await driver.sleep(1000);
        await driver.switchTo().defaultContent();
        await driver.switchTo().frame(await driver.findElement(By.css('iframe')));
        var p = await driver.findElement(By.css('p'));
        assert.strictEqual(await p.getText(), 'Linked page');

        await driver.switchTo().defaultContent();
        await driver.navigate().back();
        await driver.sleep(1000);
        await driver.switchTo().frame(await driver.findElement(By.css('iframe')));
        await driver.switchTo().frame(await driver.findElement(By.css('iframe[name="nav"]')));
        var p = await driver.findElement(By.css('p'));
        assert.strictEqual(await p.getText(), 'linked (_self)');

        var anchors = await driver.findElements(By.css('a'));
        await anchors[2].click();
        await driver.sleep(1000);
        await driver.switchTo().defaultContent();
        await driver.switchTo().frame(await driver.findElement(By.css('iframe')));
        var p = await driver.findElement(By.css('p'));
        assert.strictEqual(await p.getText(), 'Linked page');

        await driver.switchTo().defaultContent();
        await driver.navigate().back();
        await driver.sleep(1000);
        await driver.switchTo().frame(await driver.findElement(By.css('iframe')));
        await driver.switchTo().frame(await driver.findElement(By.css('iframe[name="nav"]')));
        var p = await driver.findElement(By.css('p'));
        assert.strictEqual(await p.getText(), 'linked (_self)');

        var anchors = await driver.findElements(By.css('a'));
        await anchors[3].click();
        await anchors[3].click();
        await driver.sleep(1500);
        var handles = await driver.getAllWindowHandles();
        assert.ok(handles.length, 3);

        await driver.switchTo().window(handles[2]);
        var p = await driver.findElement(By.css('p'));
        assert.strictEqual(await p.getText(), 'Linked page');
        await driver.close();

        await driver.switchTo().window(handles[1]);
        var p = await driver.findElement(By.css('p'));
        assert.strictEqual(await p.getText(), 'Linked page');
        await driver.close();

        await driver.switchTo().window(handles[0]);
        await driver.switchTo().defaultContent();
        await driver.switchTo().frame(await driver.findElement(By.css('iframe')));
        await driver.switchTo().frame(await driver.findElement(By.css('iframe[name="nav"]')));

        var anchors = await driver.findElements(By.css('a'));
        await anchors[4].click();
        await driver.sleep(1000);
        var handles = await driver.getAllWindowHandles();
        assert.ok(handles.length, 2);
        await driver.switchTo().window(handles[1]);
        var p1 = await driver.findElement(By.css('p'));
        assert.strictEqual(await p1.getText(), 'Linked page');

        await driver.switchTo().window(handles[0]);
        await driver.switchTo().defaultContent();
        await driver.switchTo().frame(await driver.findElement(By.css('iframe')));
        await driver.switchTo().frame(await driver.findElement(By.css('iframe[name="nav"]')));

        var anchors = await driver.findElements(By.css('a'));
        await anchors[5].click();
        await driver.sleep(1000);
        var handles = await driver.getAllWindowHandles();
        assert.ok(handles.length, 2);
        await driver.switchTo().window(handles[1]);
        var p1 = await driver.findElement(By.css('p'));
        assert.strictEqual(await p1.getText(), 'Linked page 2');
        await driver.close();

        await driver.switchTo().window(handles[0]);
        await driver.switchTo().defaultContent();
        await driver.switchTo().frame(await driver.findElement(By.css('iframe')));
        await driver.switchTo().frame(await driver.findElement(By.css('iframe[name="nav2"]')));

        var anchor = await driver.findElement(By.css('a'));
        await anchor.click();
        await driver.sleep(1000);
        await driver.switchTo().defaultContent();
        await driver.switchTo().frame(await driver.findElement(By.css('iframe')));
        var p = await driver.findElement(By.css('p'));
        assert.strictEqual(await p.getText(), 'Linked page');

        await driver.switchTo().defaultContent();
        await driver.navigate().back();
        await driver.sleep(1000);
        await driver.switchTo().frame(await driver.findElement(By.css('iframe')));
        await driver.switchTo().frame(await driver.findElement(By.css('iframe[name="nav2"]')));
        var p = await driver.findElement(By.css('p'));
        assert.strictEqual(await p.getText(), 'linked (_parent)');

        await driver.switchTo().defaultContent();
        await driver.switchTo().frame(await driver.findElement(By.css('iframe')));
        await driver.switchTo().frame(await driver.findElement(By.css('iframe[name="nav3"]')));
        var anchor = await driver.findElement(By.css('a'));
        await anchor.click();
        await driver.sleep(2000);
        await driver.switchTo().defaultContent();
        await driver.switchTo().frame(await driver.findElement(By.css('iframe')));
        await driver.switchTo().frame(await driver.findElement(By.css('iframe[name="nav3"]')));
        assert.strictEqual(await driver.executeScript(() => location.href), "https://example.com/linked.html");
      });

      it('should block form submission', async function () {
        await driver.get(`${localhost}/viewer_interlink_frame_form/interlink_frame_form.py`);
        await driver.wait(async () => isViewPage(await driver.getCurrentUrl()), 5000);
        var iframe = await driver.wait(until.elementLocated(By.css('iframe[data-loaded="true"]')), 5000);

        const frameUrls = new Map();
        frameUrls.set('.', await driver.getCurrentUrl());
        await driver.switchTo().frame(iframe);
        frameUrls.set('./.', await driver.getCurrentUrl());
        for (const name of ["nav", "nav2", "nav3"]) {
          await driver.switchTo().frame(await driver.findElement(By.css(`iframe[name="${name}"]`)));
          frameUrls.set(`././${name}`, await driver.getCurrentUrl());
          await driver.switchTo().parentFrame();
        }

        var input = await driver.findElement(By.css('form input'));
        await input.click();

        await driver.switchTo().frame(await driver.findElement(By.css('iframe[name="nav"]')));
        for (const input of await driver.findElements(By.css('form input'))) {
          await input.click();
        }
        await driver.switchTo().parentFrame();

        await driver.switchTo().frame(await driver.findElement(By.css('iframe[name="nav2"]')));
        for (const input of await driver.findElements(By.css('form input'))) {
          await input.click();
        }
        await driver.switchTo().parentFrame();

        await driver.switchTo().frame(await driver.findElement(By.css('iframe[name="nav3"]')));
        for (const input of await driver.findElements(By.css('form input'))) {
          await input.click();
        }
        await driver.switchTo().parentFrame();

        await driver.switchTo().defaultContent();
        assert.strictEqual(await driver.getCurrentUrl(), frameUrls.get('.'));
        await driver.switchTo().frame(iframe);
        assert.strictEqual(await driver.getCurrentUrl(), frameUrls.get('./.'));
        for (const name of ["nav", "nav2", "nav3"]) {
          await driver.switchTo().frame(await driver.findElement(By.css(`iframe[name="${name}"]`)));
          assert.strictEqual(await driver.getCurrentUrl(), frameUrls.get(`././${name}`));
          await driver.switchTo().parentFrame();
        }
      });
    });

    context('meta refresh handling', function () {
      it('should rewrite internal meta refresh target doc', async function () {
        await driver.get(`${localhost}/viewer_metaRefresh/metaRefresh.py`);
        await driver.wait(async () => isViewPage(await driver.getCurrentUrl()), 5000);
        const iframe = await driver.wait(until.elementLocated(By.css('iframe[data-loaded="true"]')), 5000);
        await driver.switchTo().frame(iframe);

        await driver.executeScript(async () => {
          const text = document.body.textContent.trim();
          if (text !== "I'll refresh to refresh.html?id=123#456") {
            throw new Error(`unexpected page content: ${text}`);
          }

          const metaContent = document.querySelector('meta[http-equiv="refresh"]')?.getAttribute('content');
          const metaContentText = await fetch(metaContent.match(/;\s*URL=\s*(.*)\s*$/i)?.[1]).then(r => r.text());
          const metaContentDoc = new DOMParser().parseFromString(metaContentText, 'text/html');

          const metaContent2 = metaContentDoc.querySelector('meta[http-equiv="refresh"]')?.getAttribute('content');
          const metaContent2Text = await fetch(metaContent2.match(/;\s*URL=\s*(.*)\s*$/i)?.[1]).then(r => r.text());
          const metaContent2Doc = new DOMParser().parseFromString(metaContent2Text, 'text/html');
          const metaContent2AnchorHref = metaContent2Doc.querySelector('a[href]')?.getAttribute('href');
          if (metaContent2AnchorHref !== "http://example.com/?id=123#456") {
            throw new Error(`unexpected last anchor href: ${metaContent2AnchorHref}`);
          }
        });

        // Meta refresh is blocked in the sandboxed frame for modern browsers, so it should not navigate.
        await driver.sleep(1500);
        assert.ok(isViewPage(await driver.getCurrentUrl()), "viewer page should not navigate away on meta refresh");
      });
    });

    context('CSS handling', function () {
      $it.xfailIf(
        driverCapabilies.get('browserName') === 'firefox' && driverCapabilies.get('browserVersion').match(/^\d+\b/) >= 146,
        '@import URLs never load if they have been parsed in another document (bug 2108035)',
      )('should rewrite URLs in CSS', async function () {
        await driver.get(`${localhost}/viewer_css_rules//viewer_css_rules.py`);
        await driver.wait(async () => isViewPage(await driver.getCurrentUrl()), 5000);
        const iframe = await driver.wait(until.elementLocated(By.css('iframe[data-loaded="true"]')), 5000);
        await driver.switchTo().frame(iframe);

        await driver.wait(() => driver.executeScript(() => {
          return getComputedStyle(document.getElementById('import_chain4')).color === 'rgb(0, 128, 0)' &&
            getComputedStyle(document.getElementById('subdir_import_background3')).backgroundImage !== 'none';
        }), 10000, 'linked and imported stylesheets should be applied');

        await driver.executeScript(async ([prefix, fnStr]) => {
          const fetchDigestHex = new Function(`return ${fnStr}`)();
          const digestCache = new Map();
          const digest = async (u) => {
            if (!digestCache.has(u)) {
              digestCache.set(u, await fetchDigestHex(u));
            }
            return digestCache.get(u);
          };
          const stripUrl = (v) => {
            const m = v && v.match(/url\((?:"([^"]*)"|'([^']*)'|([^)]*))\)/);
            return m ? (m[1] || m[2] || m[3]) : null;
          };
          const fontFaceSrc = (family) => {
            const find = (rules) => {
              for (const rule of rules) {
                if (rule.type === 5 && rule.style.getPropertyValue('font-family') === family) {
                  return stripUrl(rule.style.getPropertyValue('src'));
                }
                const inner = rule.styleSheet?.cssRules || rule.cssRules;
                if (inner) {
                  try {
                    const found = find(inner);
                    if (found) { return found; }
                  } catch { /* cross-origin sheet */ }
                }
              }
              return null;
            };
            for (const sheet of document.styleSheets) {
              let rules;
              try { rules = sheet.cssRules; } catch { continue; }
              const found = find(rules);
              if (found) { return found; }
            }
            return null;
          };

          const dataUriPng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADIAAAAyCAIAAACRXR/mAAACb0lEQVRYhc1Xy4rCMBRN7RQFRyi4cD8gCBV8rFz068WFK6ugUBDcu3AQdJgRqc4izm1MY3LzqONZxSSSw32c3uONkwt5PVSe/2Q7minvoGjF/cyaTI71aijcH3T2sFbTivvZ9rzQYjbqnvCX4S9JGsIfPUxtxf1sMvfxD+yuq6YXTZdVLWaDzj5JQ7oWRCvuZ+1o9ig88lNCyHRZNeBECAFOYlrb86IV9LbnBfAgTHlxp4+YSU4xKRbQoq+2gh79SdMHSeRODYAJ5FtxazL3CRmuRSX1tzNcG5PCQVHyXA3hC98Sd0kEEiwbWkZsMQmvuUUeLapP79lH8VK91vj6ORT3j/6mFfTKCGEercncbwW9JA2TNKzXGrA4+hvKgN2kCxtO8n68SyK8wT5Gm45tPeE1APfJEz5PJVfCTFby0InFhT1G3ZNEKWQqX2QwmftKlUdCyAkirVZ5rVNLwHChVnnu42Ov8hi4nyCcoMTplB3rdFHKGEjBDipCSARCTYvKLDKJWnMp14ys4KGSiOQ06Oyny6pZ7trRrOlFwAxV8njIRVKOdjQDgXBMyxX+wSdigKWF8ZwOgaWF8ZwYIIUmp2XvOTGckBJ4K3knnhPJDCM3t2g58ZxCEmZOOE+ivecswtgJY0veTCSNnbDAvjqEsRN+nsprOeGyVN7SCZcSLXsnrBctZD/aO+EbLSeek2PGLYiOE9ZLovE4peuE9ZIo95xCNmZO2EEnPhouiIUTLncMNHbCzx6a9SYIgI3ndAielo3nVAI/BlZ0X5J4TiXwTtg7fH8maag7ZAKnphftritJM5rBGycXV57TIV7Uvv4CRmfzewv67tIAAAAASUVORK5CYII=";

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('inline_bg1')).backgroundImage);
            if (await digest(url) !== await digest(`${prefix}/bg.png`)) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #inline_bg1: ${ex.message}`, {cause: ex});
          }

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('inline_bg2')).backgroundImage);
            if (await digest(url) !== await digest(`${prefix}/bg.png`)) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #inline_bg2: ${ex.message}`, {cause: ex});
          }

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('inline_bg3')).backgroundImage);
            if (await digest(url) !== await digest(`${prefix}/bg.png`)) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #inline_bg3: ${ex.message}`, {cause: ex});
          }

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('inline_bg4')).backgroundImage);
            if (await digest(url) !== await digest(`${prefix}/dir/background.png`)) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #inline_bg4: ${ex.message}`, {cause: ex});
          }

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('internal_bg1')).backgroundImage);
            if (await digest(url) !== await digest(`${prefix}/bg.png`)) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #internal_bg1: ${ex.message}`, {cause: ex});
          }

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('internal_bg2')).backgroundImage);
            if (await digest(url) !== await digest(`${prefix}/bg.png`)) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #internal_bg2: ${ex.message}`, {cause: ex});
          }

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('internal_bg3')).backgroundImage);
            if (await digest(url) !== await digest(`${prefix}/bg.png`)) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #internal_bg3: ${ex.message}`, {cause: ex});
          }

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('link_bg1')).backgroundImage);
            if (await digest(url) !== await digest(`${prefix}/bg.png`)) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #link_bg1: ${ex.message}`, {cause: ex});
          }

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('link_bg2')).backgroundImage);
            if (await digest(url) !== await digest(`${prefix}/bg.png`)) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #link_bg2: ${ex.message}`, {cause: ex});
          }

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('link_bg3')).backgroundImage);
            if (await digest(url) !== await digest(`${prefix}/bg.png`)) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #link_bg3: ${ex.message}`, {cause: ex});
          }

          try {
            // Browsers may parse the bad url() in different ways.
            const url = getComputedStyle(document.getElementById('inline_bg_bad1')).backgroundImage;
            if (!['url("bg.png);")', 'url("")', 'url("about:invalid")'].includes(url)) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #inline_bg_bad1: ${ex.message}`, {cause: ex});
          }

          try {
            const url = getComputedStyle(document.getElementById('inline_bg_bad2')).backgroundImage;
            if (!['url("bg.png);")', 'url("")', 'url("about:invalid")'].includes(url)) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #inline_bg_bad2: ${ex.message}`, {cause: ex});
          }

          try {
            const color = getComputedStyle(document.getElementById('datauri1')).color;
            if (color !== 'rgb(255, 0, 0)') {
              throw new Error(`unexpected color: ${color}`);
            }
          } catch (ex) {
            throw new Error(`error for #datauri1: ${ex.message}`, {cause: ex});
          }

          try {
            const color = getComputedStyle(document.getElementById('datauri2')).color;
            if (color !== 'rgb(255, 0, 0)') {
              throw new Error(`unexpected color: ${color}`);
            }
          } catch (ex) {
            throw new Error(`error for #datauri2: ${ex.message}`, {cause: ex});
          }

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('datauri3')).backgroundImage);
            if (await digest(url) !== await digest(dataUriPng)) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #datauri3: ${ex.message}`, {cause: ex});
          }

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('datauri4')).backgroundImage);
            if (await digest(url) !== await digest(dataUriPng)) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #datauri4: ${ex.message}`, {cause: ex});
          }

          try {
            const src = fontFaceSrc('myFont1');
            if (await digest(src) !== await digest(`${prefix}/myFont.woff`)) {
              throw new Error(`unexpected src: ${src}`);
            }
          } catch (ex) {
            throw new Error(`error for @font-face myFont1: ${ex.message}`, {cause: ex});
          }

          try {
            const src = fontFaceSrc('myFont2');
            if (await digest(src) !== await digest(`${prefix}/myFont.woff`)) {
              throw new Error(`unexpected src: ${src}`);
            }
          } catch (ex) {
            throw new Error(`error for @font-face myFont2: ${ex.message}`, {cause: ex});
          }

          try {
            const src = fontFaceSrc('myFont3');
            if (await digest(src) !== await digest(`${prefix}/myFont.woff`)) {
              throw new Error(`unexpected src: ${src}`);
            }
          } catch (ex) {
            throw new Error(`error for @font-face myFont3: ${ex.message}`, {cause: ex});
          }

          try {
            const src = fontFaceSrc('myFont4');
            if (await digest(src) !== await digest(`${prefix}/myFont.woff`)) {
              throw new Error(`unexpected src: ${src}`);
            }
          } catch (ex) {
            throw new Error(`error for @font-face myFont4: ${ex.message}`, {cause: ex});
          }

          try {
            const src = fontFaceSrc('myFont5');
            if (await digest(src) !== await digest(`${prefix}/myFont.woff`)) {
              throw new Error(`unexpected src: ${src}`);
            }
          } catch (ex) {
            throw new Error(`error for @font-face myFont5: ${ex.message}`, {cause: ex});
          }

          try {
            const src = fontFaceSrc('myFont6');
            if (await digest(src) !== await digest(`${prefix}/myFont.woff`)) {
              throw new Error(`unexpected src: ${src}`);
            }
          } catch (ex) {
            throw new Error(`error for @font-face myFont6: ${ex.message}`, {cause: ex});
          }

          try {
            const src = fontFaceSrc('neverused');
            if (await digest(src) !== await digest(`${prefix}/neverused.woff`)) {
              throw new Error(`unexpected src: ${src}`);
            }
          } catch (ex) {
            throw new Error(`error for @font-face neverused: ${ex.message}`, {cause: ex});
          }

          try {
            const color = getComputedStyle(document.getElementById('import_style1')).color;
            if (color !== 'rgb(255, 0, 0)') {
              throw new Error(`unexpected color: ${color}`);
            }
          } catch (ex) {
            throw new Error(`error for #import_style1: ${ex.message}`, {cause: ex});
          }

          try {
            const color = getComputedStyle(document.getElementById('import_style2')).color;
            if (color !== 'rgb(255, 0, 0)') {
              throw new Error(`unexpected color: ${color}`);
            }
          } catch (ex) {
            throw new Error(`error for #import_style2: ${ex.message}`, {cause: ex});
          }

          try {
            const color = getComputedStyle(document.getElementById('import_style3')).color;
            if (color !== 'rgb(255, 0, 0)') {
              throw new Error(`unexpected color: ${color}`);
            }
          } catch (ex) {
            throw new Error(`error for #import_style3: ${ex.message}`, {cause: ex});
          }

          try {
            const color = getComputedStyle(document.getElementById('import_style4')).color;
            if (color !== 'rgb(255, 0, 0)') {
              throw new Error(`unexpected color: ${color}`);
            }
          } catch (ex) {
            throw new Error(`error for #import_style4: ${ex.message}`, {cause: ex});
          }

          try {
            const color = getComputedStyle(document.getElementById('import_style5')).color;
            if (color !== 'rgb(255, 0, 0)') {
              throw new Error(`unexpected color: ${color}`);
            }
          } catch (ex) {
            throw new Error(`error for #import_style5: ${ex.message}`, {cause: ex});
          }

          try {
            const color = getComputedStyle(document.getElementById('import_link1')).color;
            if (color !== 'rgb(255, 0, 0)') {
              throw new Error(`unexpected color: ${color}`);
            }
          } catch (ex) {
            throw new Error(`error for #import_link1: ${ex.message}`, {cause: ex});
          }

          try {
            const color = getComputedStyle(document.getElementById('import_link2')).color;
            if (color !== 'rgb(255, 0, 0)') {
              throw new Error(`unexpected color: ${color}`);
            }
          } catch (ex) {
            throw new Error(`error for #import_link2: ${ex.message}`, {cause: ex});
          }

          try {
            const color = getComputedStyle(document.getElementById('import_link3')).color;
            if (color !== 'rgb(255, 0, 0)') {
              throw new Error(`unexpected color: ${color}`);
            }
          } catch (ex) {
            throw new Error(`error for #import_link3: ${ex.message}`, {cause: ex});
          }

          try {
            const color = getComputedStyle(document.getElementById('import_link4')).color;
            if (color !== 'rgb(255, 0, 0)') {
              throw new Error(`unexpected color: ${color}`);
            }
          } catch (ex) {
            throw new Error(`error for #import_link4: ${ex.message}`, {cause: ex});
          }

          try {
            const color = getComputedStyle(document.getElementById('import_link5')).color;
            if (color !== 'rgb(255, 0, 0)') {
              throw new Error(`unexpected color: ${color}`);
            }
          } catch (ex) {
            throw new Error(`error for #import_link5: ${ex.message}`, {cause: ex});
          }

          try {
            const src = fontFaceSrc('myFontSubdirLink1');
            if (await digest(src) !== await digest(`${prefix}/subdir/mp.ttf`)) {
              throw new Error(`unexpected src: ${src}`);
            }
          } catch (ex) {
            throw new Error(`error for @font-face myFontSubdirLink1: ${ex.message}`, {cause: ex});
          }

          try {
            const src = fontFaceSrc('myFontSubdirLink2');
            if (await digest(src) !== await digest(`${prefix}/myFont.woff`)) {
              throw new Error(`unexpected src: ${src}`);
            }
          } catch (ex) {
            throw new Error(`error for @font-face myFontSubdirLink2: ${ex.message}`, {cause: ex});
          }

          try {
            const src = fontFaceSrc('myFontSubdirLink3');
            if (await digest(src) !== await digest(`${prefix}/subdir/mp.ttf`)) {
              throw new Error(`unexpected src: ${src}`);
            }
          } catch (ex) {
            throw new Error(`error for @font-face myFontSubdirLink3: ${ex.message}`, {cause: ex});
          }

          try {
            const src = fontFaceSrc('myFontSubdirImport1');
            if (await digest(src) !== await digest(`${prefix}/subdir/mp.ttf`)) {
              throw new Error(`unexpected src: ${src}`);
            }
          } catch (ex) {
            throw new Error(`error for @font-face myFontSubdirImport1: ${ex.message}`, {cause: ex});
          }

          try {
            const src = fontFaceSrc('myFontSubdirImport2');
            if (await digest(src) !== await digest(`${prefix}/myFont.woff`)) {
              throw new Error(`unexpected src: ${src}`);
            }
          } catch (ex) {
            throw new Error(`error for @font-face myFontSubdirImport2: ${ex.message}`, {cause: ex});
          }

          try {
            const src = fontFaceSrc('myFontSubdirImport3');
            if (await digest(src) !== await digest(`${prefix}/subdir/mp.ttf`)) {
              throw new Error(`unexpected src: ${src}`);
            }
          } catch (ex) {
            throw new Error(`error for @font-face myFontSubdirImport3: ${ex.message}`, {cause: ex});
          }

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('subdir_link_background1')).backgroundImage);
            if (await digest(url) !== await digest(`${prefix}/subdir/bg.gif`)) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #subdir_link_background1: ${ex.message}`, {cause: ex});
          }

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('subdir_link_background2')).backgroundImage);
            if (await digest(url) !== await digest(`${prefix}/bg.png`)) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #subdir_link_background2: ${ex.message}`, {cause: ex});
          }

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('subdir_link_background3')).backgroundImage);
            if (await digest(url) !== await digest(`${prefix}/subdir/bg.gif`)) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #subdir_link_background3: ${ex.message}`, {cause: ex});
          }

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('subdir_import_background1')).backgroundImage);
            if (await digest(url) !== await digest(`${prefix}/subdir/bg.gif`)) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #subdir_import_background1: ${ex.message}`, {cause: ex});
          }

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('subdir_import_background2')).backgroundImage);
            if (await digest(url) !== await digest(`${prefix}/bg.png`)) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #subdir_import_background2: ${ex.message}`, {cause: ex});
          }

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('subdir_import_background3')).backgroundImage);
            if (await digest(url) !== await digest(`${prefix}/subdir/bg.gif`)) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #subdir_import_background3: ${ex.message}`, {cause: ex});
          }

          try {
            const color = getComputedStyle(document.getElementById('import_chain1')).color;
            if (color !== 'rgb(255, 0, 0)') {
              throw new Error(`unexpected color: ${color}`);
            }
          } catch (ex) {
            throw new Error(`error for #import_chain1: ${ex.message}`, {cause: ex});
          }

          try {
            const color = getComputedStyle(document.getElementById('import_chain2')).color;
            if (color !== 'rgb(255, 165, 0)') {
              throw new Error(`unexpected color: ${color}`);
            }
          } catch (ex) {
            throw new Error(`error for #import_chain2: ${ex.message}`, {cause: ex});
          }

          try {
            const color = getComputedStyle(document.getElementById('import_chain3')).color;
            if (color !== 'rgb(255, 255, 0)') {
              throw new Error(`unexpected color: ${color}`);
            }
          } catch (ex) {
            throw new Error(`error for #import_chain3: ${ex.message}`, {cause: ex});
          }

          try {
            const color = getComputedStyle(document.getElementById('import_chain4')).color;
            if (color !== 'rgb(0, 128, 0)') {
              throw new Error(`unexpected color: ${color}`);
            }
          } catch (ex) {
            throw new Error(`error for #import_chain4: ${ex.message}`, {cause: ex});
          }

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('subdir_link_media_background1')).backgroundImage);
            if (await digest(url) !== await digest(`${prefix}/bg.png`)) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #subdir_link_media_background1: ${ex.message}`, {cause: ex});
          }

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('subdir_link_media_background2')).backgroundImage);
            if (url !== null) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #subdir_link_media_background2: ${ex.message}`, {cause: ex});
          }

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('subdir_link_media_background3')).backgroundImage);
            if (await digest(url) !== await digest(`${prefix}/bg.png`)) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #subdir_link_media_background3: ${ex.message}`, {cause: ex});
          }

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('subdir_link_media_background4')).backgroundImage);
            if (url !== null) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #subdir_link_media_background4: ${ex.message}`, {cause: ex});
          }

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('subdir_import_media_background1')).backgroundImage);
            if (await digest(url) !== await digest(`${prefix}/bg.png`)) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #subdir_import_media_background1: ${ex.message}`, {cause: ex});
          }

          try {
            const url = stripUrl(getComputedStyle(document.getElementById('subdir_import_media_background2')).backgroundImage);
            if (url !== null) {
              throw new Error(`unexpected background: ${url}`);
            }
          } catch (ex) {
            throw new Error(`error for #subdir_import_media_background2: ${ex.message}`, {cause: ex});
          }

          try {
            const content = getComputedStyle(document.querySelector('#charset1 b'), '::after').content;
            if (content !== '"\u4e2d\u6587"') {
              throw new Error(`unexpected content: ${content}`);
            }
          } catch (ex) {
            throw new Error(`error for #charset1: ${ex.message}`, {cause: ex});
          }

          try {
            // Scripting is disabled in the sandboxed frame, so the <style> in
            // <noscript> (color: red) is active and overrides the lime one.
            const color = getComputedStyle(document.getElementById('noscript1')).color;
            if (color !== 'rgb(255, 0, 0)') {
              throw new Error(`unexpected color: ${color}`);
            }
          } catch (ex) {
            throw new Error(`error for #noscript1: ${ex.message}`, {cause: ex});
          }

          try {
            const style = document.getElementById('unsupported1').getAttribute('style');
            if (!(style.includes('-evernote-color') && style.includes('red'))) {
              throw new Error(`unexpected style: ${style}`);
            }
          } catch (ex) {
            throw new Error(`error for #unsupported1: ${ex.message}`, {cause: ex});
          }

          try {
            const keyframeUrl = (() => {
              for (const sheet of document.styleSheets) {
                let rules;
                try { rules = sheet.cssRules; } catch { continue; }
                for (const rule of rules) {
                  if (rule instanceof CSSKeyframesRule && rule.name === 'spin') {
                    for (const step of rule.cssRules) {
                      const value = step.style.getPropertyValue('background-image');
                      if (value) { return stripUrl(value); }
                    }
                  }
                }
              }
              return null;
            })();
            if (await digest(keyframeUrl) !== await digest(`${prefix}/anime.png`)) {
              throw new Error(`unexpected background: ${keyframeUrl}`);
            }
          } catch (ex) {
            throw new Error(`error for @keyframes spin: ${ex.message}`, {cause: ex});
          }
        }, [`${localhost}/viewer_css_rules/viewer_css_rules`, fetchDigestHex]);
      });
    });

    context('content security policy handling', function () {
      it('should block scripts in an archive', async function () {
        await driver.get(`${localhost}/viewer_csp/viewer_csp.py`);
        await driver.wait(async () => isViewPage(await driver.getCurrentUrl()), 5000);
        const iframe = await driver.wait(until.elementLocated(By.css('iframe[data-loaded="true"]')), 5000);

        // The captured page runs inline/internal/external scripts that each call
        // alert(); if any ran, an open alert would block this command.
        await driver.sleep(500);
        await driver.switchTo().frame(iframe);
        const text = await driver.executeScript(() => document.body.textContent.trim());
        await driver.switchTo().defaultContent();
        assert.strictEqual(text, 'No JavaScript alert should show in this window.');
      });

      it('should neutralize unsafe embedded media in an archive', async function () {
        await driver.get(`${localhost}/viewer_csp/viewer_csp2.py`);
        await driver.wait(async () => isViewPage(await driver.getCurrentUrl()), 5000);
        const iframe = await driver.wait(until.elementLocated(By.css('iframe[data-loaded="true"]')), 5000);
        await driver.switchTo().frame(iframe);

        const mediaList = await driver.executeScript(() => {
          return Array.prototype.map.call(document.querySelectorAll('body > p'), (p) => ({
            iframeSrc: p.querySelector('iframe')?.getAttribute('src'),
            embedSrc: p.querySelector('embed')?.getAttribute('src'),
            objectData: p.querySelector('object')?.getAttribute('data'),
            appletArchive: p.querySelector('applet')?.getAttribute('archive'),
          }));
        });
        await driver.switchTo().defaultContent();

        let media = mediaList[0];
        assert.ok(media.iframeSrc && media.iframeSrc !== 'blob:');
        assert.strictEqual(media.embedSrc, 'blob:');
        assert.strictEqual(media.objectData, 'blob:');

        media = mediaList[1];
        assert.strictEqual(media.iframeSrc, `${localhost2}/viewer-csp/viewer-csp2/frame.html`);
        assert.strictEqual(media.embedSrc, `${localhost2}/viewer-csp/viewer-csp2/frame.html`);
        assert.strictEqual(media.objectData, `${localhost2}/viewer-csp/viewer-csp2/frame.html`);

        media = mediaList[2];
        assert.ok(media.iframeSrc && media.iframeSrc !== 'blob:');
        assert.strictEqual(media.embedSrc, 'blob:');
        assert.strictEqual(media.objectData, 'blob:');

        media = mediaList[3];
        assert.strictEqual(media.iframeSrc, `${localhost2}/viewer-csp/viewer-csp2/image.svg`);
        assert.strictEqual(media.embedSrc, `${localhost2}/viewer-csp/viewer-csp2/image.svg`);
        assert.strictEqual(media.objectData, `${localhost2}/viewer-csp/viewer-csp2/image.svg`);

        media = mediaList[4];
        assert.strictEqual(media.embedSrc, 'blob:');
        assert.strictEqual(media.objectData, 'blob:');
        assert.strictEqual(media.appletArchive, 'blob:');

        media = mediaList[5];
        assert.strictEqual(media.embedSrc, `${localhost2}/viewer-csp/viewer-csp2/helloworld.swf`);
        assert.strictEqual(media.objectData, `${localhost2}/viewer-csp/viewer-csp2/helloworld.swf`);
        assert.strictEqual(media.appletArchive, `${localhost2}/viewer-csp/viewer-csp2/DynamicTreeDemo.jar`);
      });
    });
  });

  context('options["viewer.viewAttachments"] handling', function () {
    const attachmentUrl = `${localhost}/viewer_attachment/attachment.py`;

    let origPageLoad;

    before(async function () {
      ({pageLoad: origPageLoad} = await driver.manage().getTimeouts());
      await driver.manage().setTimeouts({pageLoad: 3000});
    });

    after(async function () {
      await driver.manage().setTimeouts({pageLoad: origPageLoad});
    });

    afterEach(async function () {
      await modifyOptions({driver, extensionUrl, options: {
        "viewer.viewAttachments": false,
      }});
    });

    it('should not view attachment HTZ/MAFF when options["viewer.viewAttachments"] is falsy', async function () {
      await driver.get("about:blank");
      const origUrl = await driver.getCurrentUrl();

      // In some browser (e.g., Firefox) the driver hangs forever when visiting
      // an attachment since there is no page load.  Guard with a short page
      // load timeout (see before hook) and catch the error.
      await driver.get(attachmentUrl).catch(() => {});

      assert.strictEqual(await driver.getCurrentUrl(), origUrl);
    });

    it('should view attachment HTZ/MAFF when options["viewer.viewAttachments"] is truthy', async function () {
      await modifyOptions({driver, extensionUrl, options: {
        "viewer.viewAttachments": true,
      }});

      await driver.get("about:blank");

      // In some browser (e.g., Firefox) the driver hangs forever when visiting
      // an attachment since there is no page load.  Guard with a short page
      // load timeout (see before hook) and catch the error.
      await driver.get(attachmentUrl).catch(() => {});

      await driver.wait(async () => isViewPage(await driver.getCurrentUrl()), 5000);
    });
  });
});
