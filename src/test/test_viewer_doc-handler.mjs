import {
  MochaQuery as $, assert,
  createDocFixture,
} from "./unittest.mjs";
import {NS_HTML, NS_SVG, NS_XLINK, NS_MATHML} from "../utils/common.mjs";
import sinon from "./lib/sinon-esm.js";
import {Viewer} from "../viewer/viewer.mjs";
import {ViewerDocumentRewriter} from "../viewer/doc-handler.mjs";

const $describe = $(describe);

const VIRTUAL_BASE = "https://example.org/!/";
const RESET_CSS_URL = "https://example.org/core/reset.css";
const EXTENSION_BASE = (typeof browser !== "undefined") ? browser.runtime.getURL("") : "https://example.org/";

describe('viewer/doc-handler.mjs', function () {
  $describe.skipIf($.noBrowser)('ViewerDocumentRewriter', function () {
    function createViewer() {
      return new Viewer({
        virtualBase: VIRTUAL_BASE,
        extensionBase: EXTENSION_BASE,
        resetCssUrl: RESET_CSS_URL,
        files: new Map([
          ["img/a.png", new Blob(["x"], {type: "image/png"})],
          ["sub/page.html", new Blob(["<html><head><title>Page</title></head><body></body></html>"], {type: "text/html"})],
        ]),
      });
    }

    describe('#rewriteRecursively()', function () {
      it('should visit all elements with the per-element namespace', function () {
        const rewriter = new ViewerDocumentRewriter();
        const doc = createDocFixture({
          name: "html",
          children: [
            {name: "body", children: [
              {name: "div", id: "a", children: [{name: "span", id: "b"}]},
              {name: "svg", id: "s", ns: NS_SVG, children: [
                {name: "image", id: "i", ns: NS_SVG},
              ]},
            ]},
          ],
        });
        const visited = [];
        rewriter.rewriteRecursively(doc.documentElement, function (elem) {
          visited.push(`${elem.id || elem.nodeName}:${elem.namespaceURI === NS_SVG ? "svg" : "html"}`);
          return elem;
        });
        assert.ok(visited.includes("a:html"));
        assert.ok(visited.includes("b:html"));
        assert.ok(visited.includes("s:svg"));
        assert.ok(visited.includes("i:svg"));
      });

      it('should skip children when the callback returns a falsy value', function () {
        const rewriter = new ViewerDocumentRewriter();
        const doc = createDocFixture({
          name: "body",
          children: [{name: "div", id: "a", children: [{name: "span", id: "b"}]}],
        });
        const visited = [];
        rewriter.rewriteRecursively(doc.documentElement, function (elem) {
          visited.push(elem.id || elem.nodeName);
          return elem.id === "a" ? null : elem;
        });
        assert.ok(visited.includes("a"));
        assert.ok(!visited.includes("b"));
      });
    });

    describe('#run()', function () {
      let viewer;

      beforeEach(function () {
        viewer = createViewer();
      });

      it('should rewrite the document in place and return the rewriter', async function () {
        const doc = createDocFixture({
          name: "body",
          children: [{name: "a", attrs: {href: `${VIRTUAL_BASE}img/a.png`}}],
        });
        const rewriter = await ViewerDocumentRewriter.run(doc, {viewer, inZipPath: "index.html", recurseChain: []});
        assert.ok(rewriter instanceof ViewerDocumentRewriter);
        assert.strictEqual(rewriter.doc, doc);
        assert.strictEqual(doc.querySelector("a").getAttribute("href"), viewer.inZipFiles.get("img/a.png").url);
      });

      it('should reset the document head', async function () {
        const doc = createDocFixture();
        await ViewerDocumentRewriter.run(doc, {viewer, inZipPath: "index.html", recurseChain: []});
        assert.strictEqual(doc.head.firstChild.tagName, "META");
        assert.strictEqual(doc.head.firstChild.getAttribute("charset"), "UTF-8");
        assert.strictEqual(doc.head.children[1].getAttribute("rel"), "stylesheet");
        assert.strictEqual(doc.head.children[1].getAttribute("href"), RESET_CSS_URL);
      });

      it('should wait for the registered async tasks to complete', async function () {
        const doc = createDocFixture({
          name: "body",
          children: [{name: "iframe", attrs: {src: `${VIRTUAL_BASE}sub/page.html`}}],
        });
        await ViewerDocumentRewriter.run(doc, {viewer, inZipPath: "index.html", recurseChain: []});
        assert.ok(doc.querySelector("iframe").getAttribute("src").startsWith("blob:"));
      });

      it('should dispatch rewriting by the element namespace (anchor inside an SVG subtree)', async function () {
        const doc = createDocFixture({
          name: "svg", ns: NS_SVG,
          children: [{name: "a", attrs: {href: `${VIRTUAL_BASE}img/a.png`}, text: "x"}],
        });
        await ViewerDocumentRewriter.run(doc, {viewer, inZipPath: "index.html", recurseChain: []});
        assert.equal(doc.querySelector("a").getAttribute("href"), viewer.inZipFiles.get("img/a.png").url);
      });

      it('should not reset the head of an SVG document', async function () {
        const doc = createDocFixture({
          type: "svg",
          name: "svg", ns: NS_SVG, children: [
            {name: "image", ns: NS_SVG, attrs: {href: `${VIRTUAL_BASE}img/a.png`}},
          ],
        });
        await ViewerDocumentRewriter.run(doc, {viewer, inZipPath: "a.svg", recurseChain: []});
        assert.strictEqual(doc.querySelector("image").getAttribute("href"), viewer.inZipFiles.get("img/a.png").url);
        assert.strictEqual(doc.querySelectorAll("meta").length, 0);
      });
    });

    describe('#rewriteNode()', function () {
      let viewer;

      beforeEach(function () {
        viewer = createViewer();
      });

      const pngUrl = () => viewer.inZipFiles.get("img/a.png").url;

      /**
       * Run the rewriter on an HTML document whose body contains the given
       * child node(s), and return the document.
       */
      async function rewrite(children, {inZipPath = "index.html", recurseChain = []} = {}) {
        const doc = createDocFixture({name: "body", children: [children].flat()});
        await ViewerDocumentRewriter.run(doc, {viewer, inZipPath, recurseChain});
        return doc;
      }

      /**
       * Run the rewriter on a standalone SVG document whose root contains the
       * given child node(s), and return the document.
       */
      async function rewriteSvg(children, {inZipPath = "a.svg", recurseChain = []} = {}) {
        const doc = createDocFixture({type: "svg", name: "svg", ns: NS_SVG, children: [children].flat()});
        await ViewerDocumentRewriter.run(doc, {viewer, inZipPath, recurseChain});
        return doc;
      }

      context('for <a>', function () {
        it('should rewrite an in-zip link to the file URL', async function () {
          const doc = await rewrite({name: "a", id: "t", attrs: {href: `${VIRTUAL_BASE}img/a.png`}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("href"), pngUrl());
        });

        it('should rewrite an external link to the absolute URL', async function () {
          const doc = await rewrite({name: "a", id: "t", attrs: {href: "https://external.example/x"}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("href"), "https://external.example/x");
        });

        it('should keep the hash of a self link', async function () {
          const doc = await rewrite(
            {name: "a", id: "t", attrs: {href: `${VIRTUAL_BASE}sub/page.html#frag`}},
            {inZipPath: "sub/page.html"},
          );
          assert.strictEqual(doc.querySelector("#t").getAttribute("href"), "#frag");
        });

        it('should set a self link without a hash to "#"', async function () {
          const doc = await rewrite(
            {name: "a", id: "t", attrs: {href: `${VIRTUAL_BASE}sub/page.html`}},
            {inZipPath: "sub/page.html"},
          );
          assert.strictEqual(doc.querySelector("#t").getAttribute("href"), "#");
        });

        it('should leave an anchor without href untouched', async function () {
          const doc = await rewrite({name: "a", id: "t"});
          assert.strictEqual(doc.querySelector("#t").getAttribute("href"), null);
        });
      });

      context('for <area>', function () {
        it('should rewrite an in-zip link to the file URL', async function () {
          const doc = await rewrite({name: "area", id: "t", attrs: {href: `${VIRTUAL_BASE}img/a.png`}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("href"), pngUrl());
        });
      });

      context('for <img>', function () {
        it('should rewrite `src` to the file URL', async function () {
          const doc = await rewrite({name: "img", id: "t", attrs: {src: `${VIRTUAL_BASE}img/a.png`}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("src"), pngUrl());
        });

        it('should rewrite an external `src` to the absolute URL', async function () {
          const doc = await rewrite({name: "img", id: "t", attrs: {src: "https://external.example/a.png"}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("src"), "https://external.example/a.png");
        });

        it('should rewrite each candidate of `srcset`', async function () {
          const doc = await rewrite({name: "img", id: "t", attrs: {srcset: `${VIRTUAL_BASE}img/a.png 2x`}});
          const srcset = doc.querySelector("#t").getAttribute("srcset");
          assert.ok(srcset.startsWith(pngUrl()));
          assert.ok(srcset.endsWith(" 2x"));
        });

        it('should leave an image without src untouched', async function () {
          const doc = await rewrite({name: "img", id: "t"});
          assert.strictEqual(doc.querySelector("#t").getAttribute("src"), null);
        });
      });

      context('for <audio>', function () {
        it('should rewrite `src` to the file URL', async function () {
          const doc = await rewrite({name: "audio", id: "t", attrs: {src: `${VIRTUAL_BASE}img/a.png`}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("src"), pngUrl());
        });
      });

      context('for <video>', function () {
        it('should rewrite `src` and `poster` to the file URL', async function () {
          const doc = await rewrite({
            name: "video", id: "t",
            attrs: {src: `${VIRTUAL_BASE}img/a.png`, poster: `${VIRTUAL_BASE}img/a.png`},
          });
          const elem = doc.querySelector("#t");
          assert.strictEqual(elem.getAttribute("src"), pngUrl());
          assert.strictEqual(elem.getAttribute("poster"), pngUrl());
        });
      });

      context('for <source>', function () {
        it('should rewrite `src` and `srcset`', async function () {
          const doc = await rewrite({
            name: "source", id: "t",
            attrs: {src: `${VIRTUAL_BASE}img/a.png`, srcset: `${VIRTUAL_BASE}img/a.png 1x`},
          });
          const elem = doc.querySelector("#t");
          assert.strictEqual(elem.getAttribute("src"), pngUrl());
          assert.ok(elem.getAttribute("srcset").startsWith(pngUrl()));
        });
      });

      context('for <track>', function () {
        it('should rewrite `src` to the file URL', async function () {
          const doc = await rewrite({name: "track", id: "t", attrs: {src: `${VIRTUAL_BASE}img/a.png`}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("src"), pngUrl());
        });
      });

      context('for <embed>', function () {
        it('should replace an in-zip `src` with a dummy URL', async function () {
          const doc = await rewrite({name: "embed", id: "t", attrs: {src: `${VIRTUAL_BASE}img/a.png`}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("src"), "blob:");
        });

        it('should keep an external `src`', async function () {
          const doc = await rewrite({name: "embed", id: "t", attrs: {src: "https://external.example/a.swf"}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("src"), "https://external.example/a.swf");
        });
      });

      context('for <object>', function () {
        it('should replace an in-zip `data` with a dummy URL', async function () {
          const doc = await rewrite({name: "object", id: "t", attrs: {data: `${VIRTUAL_BASE}img/a.png`}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("data"), "blob:");
        });

        it('should keep an external `data`', async function () {
          const doc = await rewrite({name: "object", id: "t", attrs: {data: "https://external.example/a.pdf"}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("data"), "https://external.example/a.pdf");
        });
      });

      context('for <applet>', function () {
        it('should replace in-zip `code` and `archive` with dummy URLs', async function () {
          const doc = await rewrite({
            name: "applet", id: "t",
            attrs: {code: `${VIRTUAL_BASE}img/a.png`, archive: `${VIRTUAL_BASE}img/a.png`},
          });
          const elem = doc.querySelector("#t");
          assert.strictEqual(elem.getAttribute("code"), "blob:");
          assert.strictEqual(elem.getAttribute("archive"), "blob:");
        });
      });

      context('for <form>', function () {
        it('should rewrite `action` to the file URL', async function () {
          const doc = await rewrite({name: "form", id: "t", attrs: {action: `${VIRTUAL_BASE}img/a.png`}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("action"), pngUrl());
        });
      });

      context('for <input>', function () {
        it('should rewrite `src` for type="image"', async function () {
          const doc = await rewrite({name: "input", id: "t", attrs: {type: "image", src: `${VIRTUAL_BASE}img/a.png`}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("src"), pngUrl());
        });

        it('should not rewrite `src` for a non-image type', async function () {
          const doc = await rewrite({name: "input", id: "t", attrs: {type: "text", src: `${VIRTUAL_BASE}img/a.png`}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("src"), `${VIRTUAL_BASE}img/a.png`);
        });
      });

      context('for the deprecated `background` attribute', function () {
        it('should rewrite `background` on a table element', async function () {
          const doc = await rewrite({
            name: "table", id: "t", attrs: {background: `${VIRTUAL_BASE}img/a.png`},
            children: [{name: "tr", children: [{name: "td", attrs: {background: `${VIRTUAL_BASE}img/a.png`}}]}],
          });
          assert.strictEqual(doc.querySelector("table").getAttribute("background"), pngUrl());
          assert.strictEqual(doc.querySelector("td").getAttribute("background"), pngUrl());
        });
      });

      context('for <link>', function () {
        it('should fetch and rewrite a stylesheet', async function () {
          const doc = await rewrite({name: "link", id: "t", attrs: {rel: "stylesheet", href: `${VIRTUAL_BASE}img/a.png`}});
          assert.ok(doc.querySelector("#t").getAttribute("href").startsWith("blob:"));
        });

        it('should rewrite a non-stylesheet href to the file URL', async function () {
          const doc = await rewrite({name: "link", id: "t", attrs: {rel: "icon", href: `${VIRTUAL_BASE}img/a.png`}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("href"), pngUrl());
        });

        it('should leave a link without href untouched', async function () {
          const doc = await rewrite({name: "link", id: "t", attrs: {rel: "stylesheet"}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("href"), null);
        });
      });

      context('for <script>', function () {
        it('should replace an in-zip `src` with a dummy URL', async function () {
          const doc = await rewrite({name: "script", id: "t", attrs: {src: `${VIRTUAL_BASE}img/a.png`}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("src"), "blob:");
        });

        it('should keep an external `src`', async function () {
          const doc = await rewrite({name: "script", id: "t", attrs: {src: "https://external.example/a.js"}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("src"), "https://external.example/a.js");
        });

        it('should leave an inline script untouched', async function () {
          const doc = await rewrite({name: "script", id: "t", value: "var x = 1;"});
          assert.strictEqual(doc.querySelector("#t").getAttribute("src"), null);
        });
      });

      context('for <style>', function () {
        it('should rewrite the URLs in the CSS text', async function () {
          const doc = await rewrite({name: "style", id: "t", value: `body { background: url(${VIRTUAL_BASE}img/a.png); }`});
          assert.ok(doc.querySelector("#t").textContent.includes(pngUrl()));
        });
      });

      context('for the `style` attribute', function () {
        it('should rewrite the URLs in the style attribute', async function () {
          const doc = await rewrite({name: "div", id: "t", attrs: {style: `background: url(${VIRTUAL_BASE}img/a.png)`}});
          assert.ok(doc.querySelector("#t").getAttribute("style").includes(pngUrl()));
        });
      });

      context('for <meta>', function () {
        const REFRESH = {"http-equiv": "refresh"};

        it('should fetch and rewrite an in-zip meta refresh', async function () {
          const doc = await rewrite({name: "meta", id: "t", attrs: {...REFRESH, content: `0; url=${VIRTUAL_BASE}sub/page.html`}});
          assert.match(doc.querySelector("#t").getAttribute("content"), /^0;url=blob:/);
        });

        it('should wrap an external meta refresh in a redirect page', async function () {
          const doc = await rewrite({name: "meta", id: "t", attrs: {...REFRESH, content: "0; url=https://external.example/x"}});
          assert.match(doc.querySelector("#t").getAttribute("content"), /^0; url=blob:/);
        });

        it('should reduce a self meta refresh to its hash', async function () {
          const doc = await rewrite({name: "meta", id: "t", attrs: {...REFRESH, content: "0; url=#frag"}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("content"), "0; url=#frag");
        });

        it('should break a circular meta refresh to about:blank', async function () {
          const doc = await rewrite(
            {name: "meta", id: "t", attrs: {...REFRESH, content: `0; url=${VIRTUAL_BASE}sub/page.html`}},
            {recurseChain: [viewer.inZipPathToUrl("sub/page.html")]},
          );
          assert.strictEqual(doc.querySelector("#t").getAttribute("content"), "0; url=about:blank");
        });

        it('should leave a meta refresh without a URL untouched', async function () {
          const doc = await rewrite({name: "meta", id: "t", attrs: {...REFRESH, content: "0"}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("content"), "0");
        });

        it('should skip an open graph meta', async function () {
          const doc = await rewrite({name: "meta", id: "t", attrs: {property: "og:image", content: `${VIRTUAL_BASE}img/a.png`}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("content"), `${VIRTUAL_BASE}img/a.png`);
        });
      });

      context('for <iframe>', function () {
        afterEach(function () {
          sinon.restore();
        });

        it('should set the src to the URL resolved by `fetchPage`', async function () {
          const stub = sinon.stub(viewer, "fetchPage").resolves("blob:rewritten-frame");
          const doc = await rewrite({name: "iframe", id: "t", attrs: {src: `${VIRTUAL_BASE}sub/page.html`}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("src"), "blob:rewritten-frame");
          sinon.assert.calledOnce(stub);
          sinon.assert.calledWithMatch(stub, {inZipPath: "sub/page.html"});
        });

        it('should pass the current page URL through the `recurseChain` to `fetchPage`', async function () {
          const stub = sinon.stub(viewer, "fetchPage").resolves("blob:rewritten-frame");
          const doc = await rewrite(
            {name: "iframe", id: "t", attrs: {src: `${VIRTUAL_BASE}sub/page.html`}},
            {recurseChain: [`${VIRTUAL_BASE}root.html`]},
          );
          const [params] = stub.firstCall.args;
          assert.strictEqual(params.recurseChain[0], `${VIRTUAL_BASE}root.html`);
          assert.strictEqual(params.recurseChain[params.recurseChain.length - 1], doc.baseURI);
        });

        it('should fall back to the file URL when `fetchPage` resolves nothing', async function () {
          sinon.stub(viewer, "fetchPage").resolves(null);
          const doc = await rewrite({name: "iframe", id: "t", attrs: {src: `${VIRTUAL_BASE}sub/page.html`}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("src"), viewer.inZipFiles.get("sub/page.html").url);
        });

        it('should break a circular in-zip src to about:blank without fetching', async function () {
          const stub = sinon.stub(viewer, "fetchPage").resolves("blob:rewritten-frame");
          const doc = await rewrite(
            {name: "iframe", id: "t", attrs: {src: `${VIRTUAL_BASE}sub/page.html`}},
            {recurseChain: [viewer.inZipPathToUrl("sub/page.html")]},
          );
          assert.strictEqual(doc.querySelector("#t").getAttribute("src"), "about:blank");
          sinon.assert.notCalled(stub);
        });
      });

      context('for <svg:*>', function () {
        it('should rewrite an in-zip href', async function () {
          const doc = await rewriteSvg({name: "image", ns: NS_SVG, id: "t", attrs: {href: `${VIRTUAL_BASE}img/a.png`}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("href"), pngUrl());
        });

        it('should rewrite an in-zip xlink:href', async function () {
          const doc = await rewriteSvg({name: "use", ns: NS_SVG, id: "t", attrs: [["xlink:href", `${VIRTUAL_BASE}img/a.png`, NS_XLINK]]});
          assert.strictEqual(doc.querySelector("#t").getAttributeNS(NS_XLINK, "href"), pngUrl());
        });

        it('should rewrite an in-zip xlink:href bound to a non-"xlink" prefix', async function () {
          const doc = await rewriteSvg({name: "use", ns: NS_SVG, id: "t", attrs: [["x:href", `${VIRTUAL_BASE}img/a.png`, NS_XLINK]]});
          assert.strictEqual(doc.querySelector("#t").getAttributeNS(NS_XLINK, "href"), pngUrl());
        });

        it('should reduce a self xlink:href to its hash', async function () {
          const doc = await rewriteSvg(
            {name: "use", ns: NS_SVG, id: "t", attrs: [["xlink:href", `${VIRTUAL_BASE}img/a.png#frag`, NS_XLINK]]},
            {inZipPath: "img/a.png"},
          );
          assert.strictEqual(doc.querySelector("#t").getAttributeNS(NS_XLINK, "href"), "#frag");
        });

        it('should reduce a self href to its hash', async function () {
          const doc = await rewriteSvg(
            {name: "a", ns: NS_SVG, id: "t", attrs: {href: `${VIRTUAL_BASE}img/a.png#frag`}},
            {inZipPath: "img/a.png"},
          );
          assert.strictEqual(doc.querySelector("#t").getAttribute("href"), "#frag");
        });

        it('should rewrite an external href to the absolute URL', async function () {
          const doc = await rewriteSvg({name: "image", ns: NS_SVG, id: "t", attrs: {href: "https://external.example/a.png"}});
          assert.strictEqual(doc.querySelector("#t").getAttribute("href"), "https://external.example/a.png");
        });

        it('should rewrite the reference of a use-like element (textPath)', async function () {
          const doc = await rewriteSvg(
            {name: "textPath", ns: NS_SVG, id: "t", attrs: [["xlink:href", `${VIRTUAL_BASE}sub/page.html`, NS_XLINK]]},
          );
          assert.strictEqual(doc.querySelector("#t").getAttributeNS(NS_XLINK, "href"),
            viewer.inZipFiles.get("sub/page.html").url);
        });

        it('should leave the href of a non-reference element (filter) untouched', async function () {
          const doc = await rewriteSvg({name: "filter", ns: NS_SVG, id: "t", attrs: [["xlink:href", `${VIRTUAL_BASE}img/a.png`, NS_XLINK]]});
          assert.strictEqual(doc.querySelector("#t").getAttributeNS(NS_XLINK, "href"), `${VIRTUAL_BASE}img/a.png`);
        });
      });

      context('for <math:*>', function () {
        it('should rewrite an in-zip href', async function () {
          const doc = await rewrite({
            name: "math", ns: NS_MATHML,
            children: [{name: "a", ns: NS_MATHML, id: "t", attrs: {href: `${VIRTUAL_BASE}img/a.png`}}],
          });
          assert.strictEqual(doc.querySelector("#t").getAttribute("href"), pngUrl());
        });

        it('should reduce a self href to its hash', async function () {
          const doc = await rewrite(
            {
              name: "math", ns: NS_MATHML,
              children: [{name: "a", ns: NS_MATHML, id: "t", attrs: {href: `${VIRTUAL_BASE}sub/page.html#frag`}}],
            },
            {inZipPath: "sub/page.html"},
          );
          assert.strictEqual(doc.querySelector("#t").getAttribute("href"), "#frag");
        });
      });

      context('namespaceURI-based tag handling', function () {
        it('should treat an <svg> inheriting the XHTML namespace as HTML', async function () {
          // A parsed HTML file always places <svg> in the SVG namespace, so the
          // realistic case of a "svg" element outside it is an XHTML document
          // whose <svg> has no xmlns mapped to SVG and inherits the XHTML
          // default (HTML) namespace. It and its children must go through the
          // HTML handlers; legacy nodeName-based switching would switch the
          // whole subtree to the SVG branch, which does not rewrite an img src.
          const doc = createDocFixture({
            type: "xhtml",
            code: `<!DOCTYPE html><html xmlns="${NS_HTML}"><head></head><body><svg id="s"><img id="t" src="${VIRTUAL_BASE}img/a.png"/></svg></body></html>`,
          });
          await ViewerDocumentRewriter.run(doc, {viewer, inZipPath: "index.xhtml", recurseChain: []});
          assert.strictEqual(doc.querySelector("#s").namespaceURI, NS_HTML);
          assert.strictEqual(doc.querySelector("#t").getAttribute("src"), pngUrl());
        });
      });
    });
  });
});
