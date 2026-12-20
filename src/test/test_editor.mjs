import {
  MochaQuery as $, assert,
  createDomFixture,
} from "./unittest.mjs";
import sinon from "./lib/sinon-esm.js";
import {NS_SVG} from "../utils/common.mjs";

const $describe = $(describe);

describe('editor/content.mjs', function () {
  // The editor content script cannot be imported under Node (its module body
  // references window/MutationObserver at load time), so it is loaded lazily
  // inside the browser-only suite below.
  let editor;

  const fixtures = [];

  function addFixture(html) {
    const elem = createDomFixture(html);
    document.body.appendChild(elem);
    fixtures.push(elem);
    return elem;
  }

  function selectNode(node) {
    const sel = document.getSelection();
    sel.removeAllRanges();
    const range = document.createRange();
    range.selectNode(node);
    sel.addRange(range);
  }

  function selectText(node, startOffset, endOffset) {
    const sel = document.getSelection();
    sel.removeAllRanges();
    const range = document.createRange();
    range.setStart(node, startOffset);
    range.setEnd(node, endOffset);
    sel.addRange(range);
  }

  function selectContents(node) {
    const sel = document.getSelection();
    sel.removeAllRanges();
    const range = document.createRange();
    range.selectNodeContents(node);
    sel.addRange(range);
  }

  function findComment(substr) {
    const iterator = document.createNodeIterator(
      document.body, NodeFilter.SHOW_COMMENT,
    );
    let node;
    while ((node = iterator.nextNode())) {
      if (node.data.includes(substr)) { return node; }
    }
    return null;
  }

  $describe.skipIf($.noBrowser)('behavior', function () {
    before(async function () {
      ({editor} = await import('../editor/content.mjs'));
    });

    afterEach(function () {
      document.getSelection().removeAllRanges();
      document.designMode = 'off';
      editor?.htmlEditor?.toggle?.({willActive: false});
      editor?.domEraser?.toggle?.({willActive: false});
      if (editor?.mutationHandler) {
        // disconnect the observer, clear history, and re-enable for the next
        // test so each test starts from a clean, enabled restore state
        editor.mutationHandler.toggle({willActive: false});
        editor.mutationHandler.toggle({willActive: true});
      }
      for (const elem of fixtures.splice(0)) {
        elem.remove();
      }
      for (const elem of document.querySelectorAll('[data-scrapbook-elem="sticky"]')) {
        elem.remove();
      }
      sinon.restore();
    });

    describe('linemarker (lineMarkerInternal)', function () {
      it('should wrap the selected text in the given tag name with attributes', function () {
        addFixture('<p id="lm-1">Hello world</p>');
        selectText(document.querySelector('#lm-1').firstChild, 0, 5);

        editor.lineMarkerInternal({
          tagName: 'scrapbook-linemarker',
          attrs: {
            'data-scrapbook-id': '20200101000000',
            'data-scrapbook-elem': 'linemarker',
            'style': 'background-color: rgb(255, 255, 0);',
          },
        });

        const marker = document.querySelector('#lm-1 scrapbook-linemarker');
        assert.ok(marker, 'a linemarker element should be created');
        assert.strictEqual(marker.textContent, 'Hello');
        assert.strictEqual(marker.getAttribute('data-scrapbook-elem'), 'linemarker');
        assert.strictEqual(marker.getAttribute('style'), 'background-color: rgb(255, 255, 0);');
        assert.ok(marker.classList.contains('first'));
        assert.ok(marker.classList.contains('last'));
        assert.strictEqual(document.querySelector('#lm-1').textContent, 'Hello world');
      });

      it('should create multiple markers sharing the same ID for a selection spanning nodes', function () {
        addFixture('<p id="lm-4">Hello <b>bold</b> world</p>');
        selectContents(document.getElementById('lm-4'));

        editor.lineMarkerInternal({
          tagName: 'scrapbook-linemarker',
          attrs: {
            'data-scrapbook-id': '20200101000001',
            'data-scrapbook-elem': 'linemarker',
            'style': 'background-color: rgb(255, 255, 0);',
          },
        });

        const markers = document.querySelectorAll('#lm-4 scrapbook-linemarker');
        assert.ok(markers.length > 1, `expected multiple markers, got ${markers.length}`);
        const ids = new Set(Array.from(markers, (m) => m.getAttribute('data-scrapbook-id')));
        assert.strictEqual(ids.size, 1, 'all markers should share the same ID');
        assert.strictEqual(ids.values().next().value, '20200101000001');
      });

      it('should not mark a whitespace-only selection', function () {
        addFixture('<p id="lm-2">Hello   world</p>');
        const textNode = document.querySelector('#lm-2').firstChild;
        // select the run of spaces only
        selectText(textNode, 5, 8);

        editor.lineMarkerInternal({
          tagName: 'scrapbook-linemarker',
          attrs: {'data-scrapbook-elem': 'linemarker'},
        });

        assert.strictEqual(document.querySelector('#lm-2 scrapbook-linemarker'), null);
      });

      it('should remove the linemarker on removeAllEditsInternal', function () {
        addFixture('<p id="lm-3">Hello world</p>');
        selectText(document.querySelector('#lm-3').firstChild, 0, 5);
        editor.lineMarkerInternal({
          tagName: 'scrapbook-linemarker',
          attrs: {'data-scrapbook-elem': 'linemarker'},
        });
        assert.ok(document.querySelector('#lm-3 scrapbook-linemarker'));

        editor.removeAllEditsInternal();

        assert.strictEqual(document.querySelector('#lm-3 scrapbook-linemarker'), null);
        assert.strictEqual(document.querySelector('#lm-3').textContent, 'Hello world');
      });
    });

    describe('sticky note (annotator.createSticky)', function () {
      it('should create a rich-text sticky note', function () {
        editor.annotator.createSticky({richText: true, refNode: false});

        const sticky = document.querySelector('[data-scrapbook-elem="sticky"]');
        assert.ok(sticky, 'a sticky note should be created');
        assert.ok(sticky.getAttribute('data-scrapbook-id'));
        assert.ok(sticky.classList.contains('styled'));
        assert.strictEqual(sticky.classList.contains('plaintext'), false,
          'a rich-text sticky should not have the plaintext class');
      });

      it('should create a plain-text sticky note', function () {
        editor.annotator.createSticky({richText: false, refNode: false});

        const sticky = document.querySelector('[data-scrapbook-elem="sticky"]');
        assert.ok(sticky, 'a sticky note should be created');
        assert.ok(sticky.classList.contains('styled'));
        assert.ok(sticky.classList.contains('plaintext'),
          'a plain-text sticky should have the plaintext class');
      });

      it('deleteSticky should remove the sticky note', function () {
        editor.annotator.createSticky({richText: true, refNode: false});
        const stickies = document.querySelectorAll('[data-scrapbook-elem="sticky"]');
        const sticky = stickies[stickies.length - 1];
        assert.ok(sticky);

        editor.annotator.deleteSticky(sticky);

        assert.strictEqual(sticky.isConnected, false);
      });
    });

    describe('eraser', function () {
      it('eraseSelectorInternal should replace the matched element with a comment', function () {
        addFixture('<div id="er-1"><span id="er-1a">x</span></div>');

        editor.eraseSelectorInternal('#er-1a');

        assert.strictEqual(document.getElementById('er-1a'), null, 'element removed');
        assert.ok(findComment('er-1a'), 'a scrapbook-remove comment should exist');
      });

      it('should keep non-erasable elements', function () {
        addFixture('<div id="er-2"><body>ignored</body></div>');

        // body matches NON_ERASABLE_ELEMENTS and should be skipped
        editor.eraseSelectorInternal('body');

        assert.ok(document.getElementById('er-2'), 'fixture container retained');
      });

      it('eraseXpathInternal should replace the matched element with a comment', function () {
        addFixture('<div id="er-3"><p id="er-3a">y</p></div>');

        editor.eraseXpathInternal('//p[@id="er-3a"]');

        assert.strictEqual(document.getElementById('er-3a'), null);
        assert.ok(findComment('er-3a'));
      });

      it('eraseNodesInternal should erase the selected element', function () {
        addFixture('<div id="er-4"><em id="er-4a">z</em></div>');
        selectNode(document.getElementById('er-4a'));

        editor.eraseNodesInternal();

        assert.strictEqual(document.getElementById('er-4a'), null);
        assert.ok(findComment('er-4a'));
      });

      it('uneraseAllNodesInternal should restore erased comments', function () {
        addFixture('<div id="er-5"><span id="er-5a">x</span></div>');
        editor.eraseSelectorInternal('#er-5a');
        assert.strictEqual(document.getElementById('er-5a'), null);

        editor.uneraseAllNodesInternal();

        assert.ok(document.getElementById('er-5a'), 'element restored');
      });

      it('uneraseNodesInternal should restore only the selected erased node', function () {
        addFixture('<div id="er-7"><span id="er-7a">x</span><span id="er-7b">y</span></div>');
        editor.eraseSelectorInternal('#er-7a, #er-7b');
        assert.strictEqual(document.getElementById('er-7a'), null);
        assert.strictEqual(document.getElementById('er-7b'), null);

        const comment = findComment('er-7a');
        assert.ok(comment, 'a scrapbook-remove comment should exist for er-7a');
        selectNode(comment);

        editor.uneraseNodesInternal();

        assert.ok(document.getElementById('er-7a'), 'the selected node should be restored');
        assert.strictEqual(document.getElementById('er-7b'), null,
          'the unselected node should stay erased');
      });

      it('deleteErasedInternal should drop the erased comments', function () {
        addFixture('<div id="er-6"><span id="er-6a">x</span></div>');
        editor.eraseSelectorInternal('#er-6a');
        assert.ok(findComment('er-6a'));

        editor.deleteErasedInternal();

        assert.strictEqual(findComment('er-6a'), null, 'comment removed');
        assert.strictEqual(document.getElementById('er-6a'), null);
      });
    });

    describe('dom eraser', function () {
      it('toggle should set the active flag', function () {
        editor.domEraser.toggle({willActive: true});
        assert.strictEqual(editor.domEraser.active, true);

        editor.domEraser.toggle({willActive: false});
        assert.strictEqual(editor.domEraser.active, false);
      });

      it('adjustTarget should keep a plain element as the target', function () {
        const elem = addFixture('<div id="de-1">x</div>');
        assert.strictEqual(editor.domEraser.adjustTarget(elem), elem);
      });

      it('adjustTarget should group an SVG child under its svg root', function () {
        addFixture('<svg id="de-2" xmlns="' + NS_SVG + '"><rect id="de-2a" width="10" height="10"/></svg>');
        const rect = document.getElementById('de-2a');

        const target = editor.domEraser.adjustTarget(rect);

        assert.strictEqual(target, document.getElementById('de-2'));
      });

      it('adjustTarget should pass a falsy argument through', function () {
        assert.strictEqual(editor.domEraser.adjustTarget(null), null);
      });
    });

    describe('html editor', function () {
      it('toggle should switch document.designMode', async function () {
        await editor.htmlEditor.toggle({willActive: true});
        assert.strictEqual(editor.htmlEditor.active, true);
        assert.strictEqual(document.designMode, 'on');

        await editor.htmlEditor.toggle({willActive: false});
        assert.strictEqual(editor.htmlEditor.active, false);
        assert.strictEqual(document.designMode, 'off');
      });

      it('_strong should wrap the selection in a bold element', function () {
        document.designMode = 'on';
        addFixture('<p id="he-1">Hello</p>');
        selectText(document.querySelector('#he-1').firstChild, 0, 5);

        editor.htmlEditor._strong();

        const html = document.querySelector('#he-1').innerHTML;
        assert.match(html, /<(b|strong)[\s>]/i, `expected bold markup, got: ${html}`);
      });

      it('_em should wrap the selection in an italic element', function () {
        document.designMode = 'on';
        addFixture('<p id="he-2">Hello</p>');
        selectText(document.querySelector('#he-2').firstChild, 0, 5);

        editor.htmlEditor._em();

        const html = document.querySelector('#he-2').innerHTML;
        assert.match(html, /<(i|em)[\s>]/i, `expected italic markup, got: ${html}`);
      });
    });

    describe('undo', function () {
      it('undoInternal should revert a recorded edit', function () {
        addFixture('<p id="un-1">Hello world</p>');
        selectContents(document.getElementById('un-1'));

        editor.lineMarkerInternal({
          tagName: 'scrapbook-linemarker',
          attrs: {'data-scrapbook-elem': 'linemarker'},
        });
        assert.ok(document.querySelector('#un-1 scrapbook-linemarker'), 'marker added');
        assert.ok(editor.mutationHandler.history.length > 0, 'history recorded');

        editor.undoInternal();

        assert.strictEqual(document.querySelector('#un-1 scrapbook-linemarker'), null,
          'marker should be reverted');
        assert.strictEqual(document.getElementById('un-1').textContent, 'Hello world');
      });

      it('disabling the mutation handler should clear history and stop recording', function () {
        addFixture('<p id="un-2">Hello world</p>');
        selectContents(document.getElementById('un-2'));
        editor.lineMarkerInternal({
          tagName: 'scrapbook-linemarker',
          attrs: {'data-scrapbook-elem': 'linemarker'},
        });
        assert.ok(editor.mutationHandler.history.length > 0);

        editor.mutationHandler.toggle({willActive: false});
        assert.strictEqual(editor.mutationHandler.active, false);
        assert.strictEqual(editor.mutationHandler.history.length, 0, 'history cleared');

        // an edit while disabled is not recorded and undo is a no-op
        selectContents(document.getElementById('un-2'));
        editor.addHistory();
        assert.strictEqual(editor.mutationHandler.history.length, 0, 'not recorded while disabled');

        editor.mutationHandler.toggle({willActive: true});
        assert.strictEqual(editor.mutationHandler.active, true, 're-enabled');
      });
    });
  });
});
