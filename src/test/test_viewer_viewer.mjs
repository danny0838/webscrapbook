import {
  MochaQuery as $, assert,
  INVALID_URL_SAMPLES,
  createDocFixture,
} from "./unittest.mjs";
import {NS_SVG, NS_XLINK, fetchDoc, fetchText, readFileAsDocument} from "../utils/common.mjs";
import {Viewer} from "../viewer/viewer.mjs";

const $describe = $(describe);

const VIRTUAL_BASE = "https://example.org/!/";
const RESET_CSS_URL = "https://example.org/core/reset.css";
const EXTENSION_BASE = (typeof browser !== "undefined") ? browser.runtime.getURL("") : "https://example.org/";

function createViewer(files = new Map()) {
  return new Viewer({
    virtualBase: VIRTUAL_BASE,
    extensionBase: EXTENSION_BASE,
    resetCssUrl: RESET_CSS_URL,
    files,
  });
}

$describe.skipIf($.noBrowser)('viewer/viewer.mjs', function () {
  describe('Viewer', function () {
    describe('#addFile()', function () {
      it('should register the file with a generated object URL', function () {
        const file = new Blob(["<html></html>"], {type: "text/html"});
        const viewer = createViewer();
        const url = viewer.addFile("index.html", file);
        assert.strictEqual(viewer.inZipFiles.get("index.html").file, file);
        assert.strictEqual(viewer.inZipFiles.get("index.html").url, url);
        assert.strictEqual(viewer.blobUrlToInZipPath.get(url), "index.html");
      });
    });

    describe('#inZipPathToUrl()', function () {
      let viewer;

      beforeEach(function () {
        viewer = createViewer();
      });

      it('should convert an empty path to the virtual base', function () {
        assert.strictEqual(viewer.inZipPathToUrl(""), VIRTUAL_BASE);
      });

      it('should convert a normal path', function () {
        assert.strictEqual(viewer.inZipPathToUrl("sub/img.png"), VIRTUAL_BASE + "sub/img.png");
      });

      it('should encode special characters in each path segment', function () {
        assert.strictEqual(
          viewer.inZipPathToUrl("a b/c?d#e.png"),
          VIRTUAL_BASE + "a%20b/c%3Fd%23e.png",
        );
      });
    });

    describe('#parseUrl()', function () {
      let viewer;

      beforeEach(function () {
        viewer = createViewer(new Map([
          ["index.html", new Blob(["<html><head><title>Index</title></head><body></body></html>"], {type: "text/html"})],
          ["a b/c.png", new Blob(["x"], {type: "image/png"})],
        ]));
      });

      it('should return an absolute URL for an external URL', function () {
        const info = viewer.parseUrl("https://example.com/x.png");
        assert.strictEqual(info.url, "https://example.com/x.png");
        assert.strictEqual(info.inZip, false);
      });

      it('should resolve a relative URL against the reference URL', function () {
        const info = viewer.parseUrl("img/a.png", "https://example.com/sub/index.html");
        assert.strictEqual(info.url, "https://example.com/sub/img/a.png");
        assert.strictEqual(info.inZip, false);
      });

      it('should return the original URL for a relative link to a non-exist file in the zip', function () {
        const info = viewer.parseUrl("img/a.png", VIRTUAL_BASE + "sub/index.html");
        assert.strictEqual(info.url, "img/a.png");
        assert.strictEqual(info.inZip, false);
      });

      it('should resolve a relative link to an existing file in the zip', function () {
        const info = viewer.parseUrl("../index.html", VIRTUAL_BASE + "sub/page.html");
        assert.strictEqual(info.inZip, true);
        assert.strictEqual(info.inZipPath, "index.html");
        assert.strictEqual(info.url, viewer.inZipFiles.get("index.html").url);
      });

      it('should return the original URL if it is invalid', function () {
        for (const url of INVALID_URL_SAMPLES) {
          const info = viewer.parseUrl(url);
          assert.strictEqual(info.url, url);
          assert.strictEqual(info.inZip, false);
        }
      });

      it('should return the object URL for a file in the zip', function () {
        const url = viewer.inZipFiles.get("index.html").url;
        const info = viewer.parseUrl(VIRTUAL_BASE + "index.html");
        assert.strictEqual(info.url, url);
        assert.strictEqual(info.inZip, true);
        assert.strictEqual(info.inZipPath, "index.html");
        assert.strictEqual(info.mime, "text/html");
        assert.strictEqual(info.virtualUrl, VIRTUAL_BASE + "index.html");
      });

      it('should handle a query and hash of a file in the zip', function () {
        const url = viewer.inZipFiles.get("index.html").url;
        const info = viewer.parseUrl(VIRTUAL_BASE + "index.html?a=1#frag");
        assert.strictEqual(info.url, url + "#frag"); // blob URL with a search is invalid
        assert.strictEqual(info.search, "?a=1");
        assert.strictEqual(info.hash, "#frag");
        assert.strictEqual(info.virtualUrl, VIRTUAL_BASE + "index.html#frag");
      });

      it('should return the original URL for a non-exist file in the zip', function () {
        const info = viewer.parseUrl(VIRTUAL_BASE + "missing.png");
        assert.strictEqual(info.url, VIRTUAL_BASE + "missing.png");
        assert.strictEqual(info.inZip, false);
      });

      it('should decode the in-zip path of a percent-encoded URL', function () {
        const info = viewer.parseUrl(VIRTUAL_BASE + "a%20b/c.png");
        assert.strictEqual(info.inZip, true);
        assert.strictEqual(info.inZipPath, "a b/c.png");
      });
    });

    describe('#fetchFile()', function () {
      let viewer;

      beforeEach(function () {
        viewer = createViewer(new Map([
          ["index.html", new Blob(["<html></html>"], {type: "text/html"})],
        ]));
      });

      it('should return the stored object URL of an existing file', async function () {
        const url = await viewer.fetchFile({inZipPath: "index.html", recurseChain: []});
        assert.strictEqual(url, viewer.inZipFiles.get("index.html").url);
      });

      it('should return null for a non-exist file', async function () {
        const url = await viewer.fetchFile({inZipPath: "missing.html", recurseChain: []});
        assert.strictEqual(url, null);
      });

      it('should apply the rewrite function and record the rewritten URL', async function () {
        let funcParams = null;
        const blob = new Blob(["rewritten"], {type: "text/html"});
        const rewriteFunc = async (params) => {
          funcParams = params;
          return blob;
        };
        const url = await viewer.fetchFile({inZipPath: "index.html", rewriteFunc, recurseChain: ["ref"]});

        assert.strictEqual(funcParams.data, viewer.inZipFiles.get("index.html").file);
        assert.strictEqual(funcParams.charset, null);
        assert.strictEqual(funcParams.url, VIRTUAL_BASE + "index.html");
        assert.deepEqual(funcParams.recurseChain, ["ref"]);

        assert.notEqual(url, viewer.inZipFiles.get("index.html").url);
        assert.strictEqual(await fetchText(url), "rewritten");
        assert.strictEqual(viewer.blobUrlToInZipPath.get(url), "index.html");
        assert.ok(viewer.rewrittenBlobUrl.has(url));
      });
    });

    describe('#fetchPage()', function () {
      function createFixture() {
        return new Map([
          ["index.html", new Blob([`<!DOCTYPE html>
<html><head><title>Index</title>
<meta http-equiv="refresh" content="3; url=sub/refresh.html">
<meta http-equiv="refresh" content="1; url=index.html#frag">
<link rel="stylesheet" href="style.css">
<script src="app.js"></script>
</head>
<body background="bg.bmp">
<a href="sub/page.html">page</a>
<a href="index.html#frag">self-frag</a>
<a href="#top">top</a>
<a href="https://example.com/ext">ext</a>
<a href="missing.html">missing</a>
<a href="img/a.png">img</a>
<img src="img/a.png" srcset="img/b.png 2x">
<iframe src="sub/frame.html"></iframe>
<form action="sub/page.html"><input type="image" src="img/a.png"></form>
<embed src="x.swf"></embed>
<object data="y.swf"></object>
<audio src="a.mp3"></audio>
<video src="v.mp4" poster="img/b.png"></video>
<track src="t.vtt">
<div style="background:url(img/c.png)">x</div>
<math href="img/a.png"><mtext>m</mtext></math>
</body></html>`], {type: "text/html"})],
          ["style.css", new Blob([`@import url(sub/more.css);
body { background: url(img/a.png); }
@font-face { src: url(font.woff); }`], {type: "text/css"})],
          ["sub/more.css", new Blob([`div { background: url(../img/d.png); }`], {type: "text/css"})],
          ["sub/page.html", new Blob(["<html><head><title>Page</title></head><body><p>page</p></body></html>"], {type: "text/html"})],
          ["sub/frame.html", new Blob(["<html><head><title>Frame</title></head><body><a href=\"deep.html\">deep</a></body></html>"], {type: "text/html"})],
          ["sub/deep.html", new Blob(["<html><head><title>Deep</title></head><body></body></html>"], {type: "text/html"})],
          ["sub/refresh.html", new Blob(["<html><head><title>Refresh</title></head><body><a href=\"page.html\">page</a></body></html>"], {type: "text/html"})],
        ]);
      }

      const OCTET_FILES = ["app.js", "bg.bmp", "img/a.png", "img/b.png", "img/c.png", "img/d.png", "font.woff", "x.swf", "y.swf", "a.mp3", "v.mp4", "t.vtt"];

      let viewer, files;

      beforeEach(function () {
        files = createFixture();
        for (const path of OCTET_FILES) {
          files.set(path, new Blob(["data"], {type: "application/octet-stream"}));
        }
        viewer = createViewer(files);
      });

      it('should return the rewritten page URL with the hash', async function () {
        const fetchedUrl = await viewer.fetchPage({inZipPath: "index.html", url: "?q=1#frag", recurseChain: []});
        const main = fetchedUrl.split(/[#?]/)[0];
        assert.ok(main.startsWith("blob:"));
        assert.ok(fetchedUrl.endsWith("#frag"));
        assert.ok(viewer.rewrittenBlobUrl.has(main));
      });

      it('should return a wrapped URL of a non-document file', async function () {
        const fetchedUrl = await viewer.fetchPage({inZipPath: "img/a.png", url: "", recurseChain: []});
        assert.ok(fetchedUrl.startsWith("blob:"));
        assert.ok(viewer.rewrittenBlobUrl.has(fetchedUrl));
        assert.strictEqual(viewer.blobUrlToInZipPath.get(fetchedUrl), "img/a.png");
        assert.strictEqual(await fetchText(fetchedUrl), "data");
      });

      it('should return null for a non-exist file', async function () {
        const fetchedUrl = await viewer.fetchPage({inZipPath: "missing.html", url: "", recurseChain: []});
        assert.strictEqual(fetchedUrl, null);
      });

      it('should reset the document head', async function () {
        const fetchedUrl = await viewer.fetchPage({inZipPath: "index.html", url: "", recurseChain: []});
        const doc = await fetchDoc(fetchedUrl);
        assert.strictEqual(doc.head.firstChild.tagName, "META");
        assert.strictEqual(doc.head.firstChild.getAttribute("charset"), "UTF-8");
        assert.strictEqual(doc.head.children[1].getAttribute("rel"), "stylesheet");
        assert.strictEqual(doc.head.children[1].getAttribute("href"), RESET_CSS_URL);
      });

      it('should rewrite anchor hrefs', async function () {
        const fetchedUrl = await viewer.fetchPage({inZipPath: "index.html", url: "", recurseChain: []});
        const doc = await fetchDoc(fetchedUrl);
        const [page, selfFrag, top, ext, missing, img] = doc.querySelectorAll("a");
        assert.strictEqual(page.getAttribute("href"), viewer.inZipFiles.get("sub/page.html").url);
        assert.strictEqual(selfFrag.getAttribute("href"), "#frag");
        assert.strictEqual(top.getAttribute("href"), "#top");
        assert.strictEqual(ext.getAttribute("href"), "https://example.com/ext");
        assert.strictEqual(missing.getAttribute("href"), "missing.html");
        assert.strictEqual(img.getAttribute("href"), viewer.inZipFiles.get("img/a.png").url);
      });

      it('should rewrite media and deprecated attribute URLs', async function () {
        const fetchedUrl = await viewer.fetchPage({inZipPath: "index.html", url: "", recurseChain: []});
        const doc = await fetchDoc(fetchedUrl);
        assert.strictEqual(doc.querySelector("body").getAttribute("background"), viewer.inZipFiles.get("bg.bmp").url);
        assert.strictEqual(doc.querySelector("img").getAttribute("src"), viewer.inZipFiles.get("img/a.png").url);
        assert.strictEqual(doc.querySelector("img").getAttribute("srcset"), viewer.inZipFiles.get("img/b.png").url + " 2x");
        assert.strictEqual(doc.querySelector("form").getAttribute("action"), viewer.inZipFiles.get("sub/page.html").url);
        assert.strictEqual(doc.querySelector("input").getAttribute("src"), viewer.inZipFiles.get("img/a.png").url);
        assert.strictEqual(doc.querySelector("audio").getAttribute("src"), viewer.inZipFiles.get("a.mp3").url);
        assert.strictEqual(doc.querySelector("video").getAttribute("src"), viewer.inZipFiles.get("v.mp4").url);
        assert.strictEqual(doc.querySelector("video").getAttribute("poster"), viewer.inZipFiles.get("img/b.png").url);
        assert.strictEqual(doc.querySelector("track").getAttribute("src"), viewer.inZipFiles.get("t.vtt").url);
        assert.strictEqual(doc.querySelector("math").getAttribute("href"), viewer.inZipFiles.get("img/a.png").url);
      });

      it('should replace the script/embed/object src with a dummy blob URL', async function () {
        const fetchedUrl = await viewer.fetchPage({inZipPath: "index.html", url: "", recurseChain: []});
        const doc = await fetchDoc(fetchedUrl);
        assert.strictEqual(doc.querySelector("script").getAttribute("src"), "blob:");
        assert.strictEqual(doc.querySelector("embed").getAttribute("src"), "blob:");
        assert.strictEqual(doc.querySelector("object").getAttribute("data"), "blob:");
      });

      it('should rewrite the inline style attribute', async function () {
        const fetchedUrl = await viewer.fetchPage({inZipPath: "index.html", url: "", recurseChain: []});
        const doc = await fetchDoc(fetchedUrl);
        const style = doc.querySelector("div[style]").getAttribute("style");
        assert.ok(style.includes(viewer.inZipFiles.get("img/c.png").url));
      });

      it('should rewrite the iframe recursively', async function () {
        const fetchedUrl = await viewer.fetchPage({inZipPath: "index.html", url: "", recurseChain: []});
        const doc = await fetchDoc(fetchedUrl);
        const src = doc.querySelector("iframe").getAttribute("src");
        assert.ok(src.startsWith("blob:"));
        const frameDoc = await fetchDoc(src);
        assert.strictEqual(frameDoc.querySelector("a").getAttribute("href"), viewer.inZipFiles.get("sub/deep.html").url);
      });

      it('should avoid a circular reference in an iframe', async function () {
        viewer.addFile("self_frame.html", new Blob(['<html><head><title>Self</title></head><body><iframe src="self_frame.html"></iframe></body></html>'], {type: "text/html"}));
        const fetchedUrl = await viewer.fetchPage({inZipPath: "self_frame.html", url: "", recurseChain: []});
        const doc = await fetchDoc(fetchedUrl);
        assert.strictEqual(doc.querySelector("iframe").getAttribute("src"), "about:blank");
      });

      it('should rewrite a linked CSS file with imports and font URLs', async function () {
        const fetchedUrl = await viewer.fetchPage({inZipPath: "index.html", url: "", recurseChain: []});
        const doc = await fetchDoc(fetchedUrl);
        const links = doc.querySelectorAll('link[rel="stylesheet"]');
        const cssUrl = links[links.length - 1].getAttribute("href");
        const cssText = await fetchText(cssUrl);
        assert.ok(cssText.includes(viewer.inZipFiles.get("img/a.png").url));
        assert.ok(cssText.includes(viewer.inZipFiles.get("font.woff").url));

        const match = cssText.match(/@import\s+url\((['"])(blob:[^'"]+)\1\)/);
        assert.ok(match, `import URL not found in: ${cssText}`);
        const importUrl = match[2];
        let moreText;
        try {
          moreText = await fetchText(importUrl);
        } catch (ex) {
          throw new Error(`Unable to fetch import URL "${importUrl}": ${ex.message}`);
        }
        assert.ok(moreText.includes(viewer.inZipFiles.get("img/d.png").url));
      });

      it('should rewrite meta refresh targets', async function () {
        const fetchedUrl = await viewer.fetchPage({inZipPath: "index.html", url: "", recurseChain: []});
        const doc = await fetchDoc(fetchedUrl);
        const [refresh, self] = doc.querySelectorAll('meta[http-equiv="refresh"]');

        assert.strictEqual(self.getAttribute("content"), "1; url=#frag");

        const content = refresh.getAttribute("content");
        assert.ok(content.startsWith("3;url="));
        const refreshDoc = await fetchDoc(content.slice("3;url=".length));
        assert.strictEqual(refreshDoc.querySelector("a").getAttribute("href"), viewer.inZipFiles.get("sub/page.html").url);
      });

      it('should rewrite an external meta refresh target with a redirect page', async function () {
        viewer.addFile("refresh_ext.html", new Blob(['<html><head><title>Ext</title><meta http-equiv="refresh" content="5; url=https://example.org/x"></head><body></body></html>'], {type: "text/html"}));
        const fetchedUrl = await viewer.fetchPage({inZipPath: "refresh_ext.html", url: "", recurseChain: []});
        const doc = await fetchDoc(fetchedUrl);
        const content = doc.querySelector('meta[http-equiv="refresh"]').getAttribute("content");
        assert.ok(content.startsWith("5; url=blob:"));
        const redirectText = await fetchText(content.slice("5; url=".length));
        assert.ok(redirectText.includes(`href="https://example.org/x"`));
        assert.ok(redirectText.includes(viewer.metaRefreshIdentifier));
      });

      it('should stop a circular meta refresh reference', async function () {
        viewer.addFile("refresh1.html", new Blob(['<html><head><title>1</title><meta http-equiv="refresh" content="0; url=refresh2.html"></head><body></body></html>'], {type: "text/html"}));
        viewer.addFile("refresh2.html", new Blob(['<html><head><title>2</title><meta http-equiv="refresh" content="0; url=refresh1.html"></head><body></body></html>'], {type: "text/html"}));
        const fetchedUrl = await viewer.fetchPage({inZipPath: "refresh1.html", url: "", recurseChain: []});
        const doc = await fetchDoc(fetchedUrl);
        const content = doc.querySelector('meta[http-equiv="refresh"]').getAttribute("content");
        assert.ok(content.startsWith("0;url="));
        const doc2 = await fetchDoc(content.slice("0;url=".length));
        assert.strictEqual(doc2.querySelector('meta[http-equiv="refresh"]').getAttribute("content"), "0; url=about:blank");
      });
    });

    describe('#parseDocument()', function () {
      it('should rewrite href and xlink:href in an SVG document', async function () {
        const viewer = createViewer(new Map([
          ["img/a.png", new Blob(["x"], {type: "image/png"})],
          ["img/b.png", new Blob(["x"], {type: "image/png"})],
          ["self.svg", new Blob(["<svg></svg>"], {type: "image/svg+xml"})],
        ]));
        const doc = createDocFixture({
          type: "svg",
          name: "svg", ns: NS_SVG, children: [
            {name: "image", ns: NS_SVG, attrs: [
              ["href", VIRTUAL_BASE + "img/a.png"],
              ["xlink:href", VIRTUAL_BASE + "img/b.png", NS_XLINK],
            ]},
            {name: "a", ns: NS_SVG, attrs: {href: VIRTUAL_BASE + "self.svg"}},
          ],
        });
        const blob = await viewer.parseDocument({doc, inZipPath: "self.svg", recurseChain: []});
        assert.strictEqual(blob.type, "image/svg+xml");
        const svgDoc = await readFileAsDocument(blob);
        assert.strictEqual(svgDoc.querySelector("image").getAttribute("href"), viewer.inZipFiles.get("img/a.png").url);
        assert.strictEqual(svgDoc.querySelector("image").getAttribute("xlink:href"), viewer.inZipFiles.get("img/b.png").url);
        assert.strictEqual(svgDoc.querySelector("a").getAttribute("href"), "#"); // link to self
      });

      it('should keep a non-HTML document as-is without head reset', async function () {
        const viewer = createViewer();
        const doc = createDocFixture({
          type: "svg",
          name: "svg", ns: NS_SVG, children: [
            {name: "circle", ns: NS_SVG, attrs: {r: "1"}},
          ],
        });
        const blob = await viewer.parseDocument({doc, inZipPath: "a.svg", recurseChain: []});
        const svgDoc = await readFileAsDocument(blob);
        const circle = svgDoc.querySelector("circle");
        assert.strictEqual(circle.getAttribute("r"), "1");
        assert.notOk(svgDoc.querySelector("meta"));
        assert.notOk(svgDoc.querySelector('link[rel~="stylesheet"]'));
      });
    });
  });
});
