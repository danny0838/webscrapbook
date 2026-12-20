import assert from "assert/strict";

import {context as testContext} from "./browser-runner.js";

if (!testContext) {
  throw new Error("test context not initialized");
}

const {driver, extensionUrl, config} = testContext;

describe('Automated editor tests', function () {
  this.timeout(60000);
  this.slow(15000);

  const port = config.server_port;
  const portStr = (port === 80) ? '' : `:${port}`;
  const localhost = `http://localhost${portStr}`;
  const fixtureUrl = `${localhost}/editor_basic/index.html`;

  async function resetTabs() {
    const [handle] = await driver.getAllWindowHandles();
    await driver.switchTo().window(handle);
    await driver.get(`${extensionUrl}test/utils.html`);
    await driver.executeScript(async () => {
      const {id: tabId} = await browser.tabs.getCurrent();
      const tabIds = (await browser.tabs.query({}))
        .filter(t => t.id !== tabId)
        .map(t => t.id);
      await browser.tabs.remove(tabIds);
    });
  }

  before(async function () {
    await driver.get(localhost);
  });

  beforeEach(resetTabs);

  after(resetTabs);

  // Run a named probe in the given frame(s) of the editor (fixture) tab and
  // return its result. The probe table lives inside the injected callback
  // because the function's source (not its closure) runs in the page; per-probe
  // data arrives via `args`. browser.scripting.executeScript works on both MV2
  // (via the polyfill) and MV3.
  async function runProbe(tabId, frameIds, probe, args) {
    return await driver.executeScript(async (id, fids, probeName, a) => {
      const probes = {
        active: () =>
          document.documentElement.hasAttribute('data-scrapbook-toolbar-active'),
        toolbar: () => !!document.querySelector('scrapbook-toolbar'),
        hasSelector: (s) => !!document.querySelector(s),
        hasId: (s) => !!document.getElementById(s),
        designMode: () => document.designMode,
        selectText: (s) => {
          const el = document.getElementById(s);
          if (!el) { return 0; }
          const range = document.createRange();
          range.selectNodeContents(el);
          const sel = document.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
          return sel.rangeCount;
        },
        selectNode: (s) => {
          const el = document.getElementById(s);
          if (!el) { return 0; }
          const range = document.createRange();
          range.selectNode(el);
          const sel = document.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
          return sel.rangeCount;
        },
        selectComment: (s) => {
          const iterator = document.createNodeIterator(document.body, NodeFilter.SHOW_COMMENT);
          let node;
          while ((node = iterator.nextNode())) {
            if (node.data.includes(s)) {
              const range = document.createRange();
              range.selectNode(node);
              const sel = document.getSelection();
              sel.removeAllRanges();
              sel.addRange(range);
              return 1;
            }
          }
          return 0;
        },
        hoverClick: (s) => {
          const el = document.getElementById(s);
          if (!el) { return false; }
          el.dispatchEvent(new MouseEvent('mouseover', {bubbles: true}));
          el.dispatchEvent(new MouseEvent('click', {bubbles: true}));
          return true;
        },
        stubPrompt: (v) => {
          window.prompt = () => v;
          return true;
        },
      };

      const [{result}] = await browser.scripting.executeScript({
        target: {tabId: id, frameIds: fids},
        func: probes[probeName],
        args: a,
      });
      return result;
    }, tabId, frameIds, probe, args);
  }

  // Run a probe in the editor (fixture) tab's top frame.
  function evalInTab(tabId, probe, args = []) {
    return runProbe(tabId, [0], probe, args);
  }

  // Run a probe in a specific frame (e.g. an iframe) of the editor tab.
  function evalInFrame(tabId, frameId, probe, args = []) {
    return runProbe(tabId, [frameId], probe, args);
  }

  // Invoke an editor command through the same message path used by the
  // toolbar/sidebar. Defaults to the top frame; pass a frameId to target a
  // subframe (e.g. an iframe's content).
  async function invoke(tabId, cmd, args = [], frameId = 0) {
    return await driver.executeScript(async (id, command, a, fid) => {
      return await globalThis.utils.invokeContentScript({tabId: id, cmd: command, args: a, frameId: fid});
    }, tabId, cmd, args, frameId);
  }

  async function openEditor() {
    const tabId = await driver.executeScript(async (url) => {
      return (await browser.tabs.create({url, active: true})).id;
    }, fixtureUrl);

    // Check URL since a just-created tab can briefly report status "complete"
    // while it is still on its initial blank document.
    await driver.wait(() => driver.executeScript(async (id, targetUrl) => {
      const tab = await browser.tabs.get(id);
      return tab.status === "complete" && tab.url === targetUrl;
    }, tabId, fixtureUrl), 10000, "the fixture page should finish loading");

    // Force-activate the editor on this non-backend page. editTab injects the
    // content script and then messages it to init; on a freshly created tab the
    // message can occasionally race ahead of the content script's listener
    // ("Receiving end does not exist"), so retry until the toolbar is active.
    await driver.wait(async () => {
      try {
        await driver.executeScript(async (id) => {
          await globalThis.utils.editTab({tabId: id, willActive: true, force: true});
        }, tabId);
      } catch (ex) {
        if (!/Receiving end does not exist|Could not establish connection/.test(ex.message)) {
          throw ex;
        }
      }
      return await evalInTab(tabId, 'active');
    }, 10000, "the editor toolbar should become active");

    return tabId;
  }

  // Return the frameId of the fixture page's first child frame (the iframe).
  async function getIframeId(tabId) {
    return await driver.wait(async () => {
      const frames = await driver.executeScript(async (id) =>
        await browser.webNavigation.getAllFrames({tabId: id}),
      tabId);
      // Skip the iframe's initial about:blank document so injection waits
      // for the real frame document to be committed.
      const child = frames.find((f) =>
        f.parentFrameId === 0 && !f.url.startsWith('about:'));
      return child ? child.frameId : false;
    }, 10000, "the fixture page should contain an iframe");
  }

  // Open the editor and additionally init it inside the iframe, returning both
  // the tabId and the iframe's frameId. editTab injects the content script into
  // the frame on demand, so this makes the iframe content editable regardless of
  // whether it was loaded when the top frame was initialized.
  async function openEditorInFrame() {
    const tabId = await openEditor();
    const frameId = await getIframeId(tabId);
    await driver.executeScript(async (id, fid) => {
      await globalThis.utils.editTab({tabId: id, frameId: fid, willActive: true, force: true});
    }, tabId, frameId);
    return {tabId, frameId};
  }

  // Emulate "the user just focused this frame and then pressed a button on the
  // top-frame toolbar": the frame records a recent window blur time, and the top
  // frame records a window focus time within 50ms of it plus a direct toolbar
  // click. That is exactly the state editor.getFocusedFrameId() inspects to pick
  // the command target. Seeding it here avoids the <50ms cross-window timing
  // flakiness of driving real focus in headless while still exercising the real
  // routing decision and background relay.
  async function focusFrame(tabId, frameId) {
    const now = Date.now();
    await driver.executeScript(async (id, fid, t) => {
      await browser.scripting.executeScript({
        target: {tabId: id, frameIds: [fid]},
        func: (ms) => { globalThis.editor.lastWindowBlurTime = ms; },
        args: [t],
      });
    }, tabId, frameId, now);
    await driver.executeScript(async (id, t) => {
      await browser.scripting.executeScript({
        target: {tabId: id, frameIds: [0]},
        func: (ms) => {
          globalThis.editor.lastWindowFocusTime = ms;
          globalThis.editor.directToolbarClick = true;
        },
        args: [t],
      });
    }, tabId, now);
  }

  context('activation', function () {
    it('should inject the toolbar and mark the document active', async function () {
      const tabId = await openEditor();
      assert.strictEqual(
        await evalInTab(tabId, 'toolbar'),
        true, "the toolbar element should be present",
      );
      assert.strictEqual(
        await evalInTab(tabId, 'active'),
        true, "the document should be marked active",
      );
    });
  });

  context('linemarker', function () {
    it('should wrap the current selection in a linemarker element', async function () {
      const tabId = await openEditor();
      await evalInTab(tabId, 'selectText', ['para']);

      await invoke(tabId, 'editor.lineMarker', ['background-color: yellow;']);

      assert.strictEqual(
        await evalInTab(tabId, 'hasSelector', ['[data-scrapbook-elem="linemarker"]']),
        true, "a linemarker should wrap the selection",
      );
    });
  });

  context('sticky note', function () {
    it('should create a rich-text sticky note', async function () {
      const tabId = await openEditor();

      await invoke(tabId, 'editor.createSticky', [true, false]);

      assert.strictEqual(
        await evalInTab(tabId, 'hasSelector', ['[data-scrapbook-elem="sticky"]:not(.plaintext)']),
        true, "a rich-text sticky note should be added",
      );
      assert.strictEqual(
        await evalInTab(tabId, 'hasSelector', ['[data-scrapbook-elem="sticky"].plaintext']),
        false, "a rich-text sticky should not be plaintext",
      );
    });

    it('should create a plain-text sticky note', async function () {
      const tabId = await openEditor();

      await invoke(tabId, 'editor.createSticky', [false, false]);

      assert.strictEqual(
        await evalInTab(tabId, 'hasSelector', ['[data-scrapbook-elem="sticky"].plaintext']),
        true, "a plain-text sticky note should be added",
      );
    });
  });

  context('eraser', function () {
    it('should erase and restore the matched element', async function () {
      const tabId = await openEditor();

      await evalInTab(tabId, 'stubPrompt', ['#erasable']);
      await invoke(tabId, 'editor.eraseSelector');
      assert.strictEqual(
        await evalInTab(tabId, 'hasId', ['erasable']),
        false, "the element should be erased",
      );

      await invoke(tabId, 'editor.uneraseAllNodes');
      assert.strictEqual(
        await evalInTab(tabId, 'hasId', ['erasable']),
        true, "the element should be restored",
      );
    });

    it('uneraseNodes should restore only the selected erased element', async function () {
      const tabId = await openEditor();

      await evalInTab(tabId, 'stubPrompt', ['#erasable, #de-target']);
      await invoke(tabId, 'editor.eraseSelector');
      assert.strictEqual(
        await evalInTab(tabId, 'hasId', ['erasable']),
        false, "erasable should be erased",
      );
      assert.strictEqual(
        await evalInTab(tabId, 'hasId', ['de-target']),
        false, "de-target should be erased",
      );

      // select only the comment that replaced #erasable, then unerase
      await evalInTab(tabId, 'selectComment', ['id="erasable"']);
      await invoke(tabId, 'editor.uneraseNodes');

      assert.strictEqual(
        await evalInTab(tabId, 'hasId', ['erasable']),
        true, "the selected element should be restored",
      );
      assert.strictEqual(
        await evalInTab(tabId, 'hasId', ['de-target']),
        false, "the unselected element should stay erased",
      );
    });
  });

  context('dom eraser', function () {
    it('should erase the element under a simulated hover and click', async function () {
      const tabId = await openEditor();

      await invoke(tabId, 'editor.toggleDomEraser', [true]);

      await evalInTab(tabId, 'hoverClick', ['de-target']);

      await driver.wait(async () =>
        (await evalInTab(tabId, 'hasId', ['de-target'])) === false,
      5000, "the clicked target should be erased");
    });
  });

  context('html editor', function () {
    it('should toggle design mode on the page', async function () {
      const tabId = await openEditor();
      assert.strictEqual(await evalInTab(tabId, 'designMode'), 'off');

      await invoke(tabId, 'editor.toggleHtmlEditor', [true]);
      assert.strictEqual(await evalInTab(tabId, 'designMode'), 'on',
        "designMode should be enabled");

      await invoke(tabId, 'editor.toggleHtmlEditor', [false]);
      assert.strictEqual(await evalInTab(tabId, 'designMode'), 'off',
        "designMode should be disabled");
    });
  });

  context('undo', function () {
    it('should revert an edit and honor the enable/disable toggle', async function () {
      const tabId = await openEditor();
      // ensure the restore feature is enabled (idempotent)
      await invoke(tabId, 'editor.toggleMutationHandler', [true]);

      // an edit, then undo, reverts it
      await evalInTab(tabId, 'selectText', ['para']);
      await invoke(tabId, 'editor.lineMarker', ['background-color: yellow;']);
      assert.strictEqual(
        await evalInTab(tabId, 'hasSelector', ['[data-scrapbook-elem="linemarker"]']),
        true, "the marker should be added",
      );

      await invoke(tabId, 'editor.undo');
      assert.strictEqual(
        await evalInTab(tabId, 'hasSelector', ['[data-scrapbook-elem="linemarker"]']),
        false, "undo should revert the marker",
      );

      // disable restore: a new edit cannot be undone
      await invoke(tabId, 'editor.toggleMutationHandler', [false]);
      await evalInTab(tabId, 'selectText', ['title']);
      await invoke(tabId, 'editor.lineMarker', ['background-color: yellow;']);
      assert.strictEqual(
        await evalInTab(tabId, 'hasSelector', ['[data-scrapbook-elem="linemarker"]']),
        true, "the marker should be added while disabled",
      );

      await invoke(tabId, 'editor.undo');
      assert.strictEqual(
        await evalInTab(tabId, 'hasSelector', ['[data-scrapbook-elem="linemarker"]']),
        true, "undo should be a no-op while disabled",
      );

      // re-enable
      await invoke(tabId, 'editor.toggleMutationHandler', [true]);
    });
  });

  context('iframe', function () {
    // Real usage: the user focuses an iframe and clicks a button on the top-frame
    // toolbar; the top frame must locate the focused frame (getFocusedFrameId) and
    // relay the command to it through the background. These tests drive the
    // top-frame *router* commands (sent to the top frame, no explicit frameId)
    // after seeding the focus state, and assert the effect lands in the iframe
    // rather than the top frame.
    //
    // The eraseSelector/eraseXpath routers read the selector via prompt(); a real
    // dialog is not automatable headless, so prompt is stubbed in the top frame
    // (that is where the dialog appears). The command is still routed to the
    // focused frame exactly as a real toolbar click would be.

    it('should locate the focused iframe as the command target', async function () {
      const {tabId, frameId} = await openEditorInFrame();
      await focusFrame(tabId, frameId);

      assert.strictEqual(
        await invoke(tabId, 'editor.getFocusedFrameId'),
        frameId, "the top frame should resolve the focused iframe",
      );
    });

    it('linemarker (router) should apply to the focused iframe', async function () {
      const {tabId, frameId} = await openEditorInFrame();
      await evalInFrame(tabId, frameId, 'selectText', ['frame-para']);
      await focusFrame(tabId, frameId);

      await invoke(tabId, 'editor.lineMarker', ['background-color: yellow;']);

      assert.strictEqual(
        await evalInFrame(tabId, frameId, 'hasSelector', ['[data-scrapbook-elem="linemarker"]']),
        true, "a linemarker should be added inside the iframe",
      );
      assert.strictEqual(
        await evalInTab(tabId, 'hasSelector', ['[data-scrapbook-elem="linemarker"]']),
        false, "the top frame should stay untouched",
      );
    });

    it('sticky note (router) should be created inside the focused iframe', async function () {
      const {tabId, frameId} = await openEditorInFrame();
      await focusFrame(tabId, frameId);

      await invoke(tabId, 'editor.createSticky', [true, false]);

      assert.strictEqual(
        await evalInFrame(tabId, frameId, 'hasSelector', ['[data-scrapbook-elem="sticky"]']),
        true, "a sticky note should be added inside the iframe",
      );
      assert.strictEqual(
        await evalInTab(tabId, 'hasSelector', ['[data-scrapbook-elem="sticky"]']),
        false, "the top frame should get no sticky note",
      );
    });

    it('eraseSelector (router) should erase an element in the focused iframe', async function () {
      const {tabId, frameId} = await openEditorInFrame();
      await evalInTab(tabId, 'stubPrompt', ['#frame-erasable']);
      await focusFrame(tabId, frameId);

      await invoke(tabId, 'editor.eraseSelector');

      assert.strictEqual(
        await evalInFrame(tabId, frameId, 'hasId', ['frame-erasable']),
        false, "the iframe element should be erased",
      );
      assert.strictEqual(
        await evalInTab(tabId, 'hasId', ['erasable']),
        true, "the top frame element should stay untouched",
      );
    });

    it('eraseXpath (router) should erase an element in the focused iframe', async function () {
      const {tabId, frameId} = await openEditorInFrame();
      await evalInTab(tabId, 'stubPrompt', ['//p[@id="frame-xpath"]']);
      await focusFrame(tabId, frameId);

      await invoke(tabId, 'editor.eraseXpath');

      assert.strictEqual(
        await evalInFrame(tabId, frameId, 'hasId', ['frame-xpath']),
        false, "the iframe element should be erased",
      );
    });

    it('uneraseAllNodes (router) should restore an erased element in the focused iframe', async function () {
      const {tabId, frameId} = await openEditorInFrame();
      await evalInTab(tabId, 'stubPrompt', ['#frame-erasable']);
      await focusFrame(tabId, frameId);
      await invoke(tabId, 'editor.eraseSelector');
      assert.strictEqual(
        await evalInFrame(tabId, frameId, 'hasId', ['frame-erasable']),
        false, "the iframe element should be erased",
      );

      await focusFrame(tabId, frameId);
      await invoke(tabId, 'editor.uneraseAllNodes');

      assert.strictEqual(
        await evalInFrame(tabId, frameId, 'hasId', ['frame-erasable']),
        true, "the iframe element should be restored",
      );
    });

    it('uneraseNodes (router) should restore only the selected erased element in the focused iframe', async function () {
      const {tabId, frameId} = await openEditorInFrame();

      await evalInTab(tabId, 'stubPrompt', ['#frame-erasable, #frame-xpath']);
      await focusFrame(tabId, frameId);
      await invoke(tabId, 'editor.eraseSelector');
      assert.strictEqual(
        await evalInFrame(tabId, frameId, 'hasId', ['frame-erasable']),
        false, "frame-erasable should be erased",
      );
      assert.strictEqual(
        await evalInFrame(tabId, frameId, 'hasId', ['frame-xpath']),
        false, "frame-xpath should be erased",
      );

      // select only the comment that replaced #frame-erasable, then unerase
      await evalInFrame(tabId, frameId, 'selectComment', ['id="frame-erasable"']);
      await focusFrame(tabId, frameId);
      await invoke(tabId, 'editor.uneraseNodes');

      assert.strictEqual(
        await evalInFrame(tabId, frameId, 'hasId', ['frame-erasable']),
        true, "the selected element should be restored",
      );
      assert.strictEqual(
        await evalInFrame(tabId, frameId, 'hasId', ['frame-xpath']),
        false, "the unselected element should stay erased",
      );
    });

    it('undo (router) should revert an edit in the focused iframe', async function () {
      const {tabId, frameId} = await openEditorInFrame();
      await evalInFrame(tabId, frameId, 'selectText', ['frame-para']);
      await focusFrame(tabId, frameId);
      await invoke(tabId, 'editor.lineMarker', ['background-color: yellow;']);
      assert.strictEqual(
        await evalInFrame(tabId, frameId, 'hasSelector', ['[data-scrapbook-elem="linemarker"]']),
        true, "the marker should be added inside the iframe",
      );

      await focusFrame(tabId, frameId);
      await invoke(tabId, 'editor.undo');

      assert.strictEqual(
        await evalInFrame(tabId, frameId, 'hasSelector', ['[data-scrapbook-elem="linemarker"]']),
        false, "undo routed from the top frame should revert the iframe marker",
      );
    });
  });
});
