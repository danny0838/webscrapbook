/******************************************************************************
 * Class of the document rewriter for the viewer.
 *****************************************************************************/

import {NS_HTML, NS_SVG, NS_XLINK, NS_MATHML} from "../utils/common.mjs";
import * as utils from "../utils/common.mjs";
import {BaseDocumentRewriter} from "../utils/doc-handler.mjs";

/**
 * Rewrites the URLs of a document viewing the files in a ZIP archive, with
 * the data and fetching methods provided by a Viewer instance.
 */
class ViewerDocumentRewriter extends BaseDocumentRewriter {
  /**
   * @param {Document} doc - The document to rewrite.
   * @param {Object} options
   * @param {Object} options.viewer - The Viewer instance handling the ZIP
   *   archive.
   * @param {string} options.inZipPath - The in-zip path of the file of the
   *   document.
   * @param {Array} options.recurseChain - The chain of the recursively
   *   referenced pages.
   */
  async run(doc, {viewer, inZipPath, recurseChain}) {
    Object.assign(this, {
      doc, viewer, inZipPath, recurseChain,
      refUrl: doc.baseURI.startsWith('blob:' + viewer.extensionBase) ?
          viewer.inZipPathToUrl(inZipPath) :
          doc.baseURI,
      tasks: [],
    });

    return await this._run();
  }

  async _run() {
    const rootNode = this.initRootNode();

    // inspect all nodes (and register async tasks)
    this.rewriteRecursively(rootNode, this.rewriteNode);

    this.initHeadNode();

    // wait for async tasks to complete
    await Promise.all(this.tasks);
  }

  /**
   * @param {Object} [options]
   * @param {Document} [options.doc]
   * @return {Element} The root node of the document.
   */
  initRootNode({
    doc = this.doc,
  } = {}) {
    return doc.documentElement;
  }

  /**
   * Insert the reset CSS and the forced charset meta into the head node for
   * an HTML (or XHTML) document.
   *
   * @param {Object} [options]
   * @param {Document} [options.doc]
   */
  initHeadNode({
    doc = this.doc,
  } = {}) {
    if (!["text/html", "application/xhtml+xml"].includes(doc.contentType)) { return; }

    const head = doc.querySelector("head");

    // Reset CSS for Chromium
    const elem = doc.createElement("link");
    elem.rel = "stylesheet";
    elem.href = this.viewer.resetCssUrl;
    head.insertBefore(elem, head.firstChild);

    // Force UTF-8
    const metaElem = doc.createElement("meta");
    metaElem.setAttribute("charset", "UTF-8");
    head.insertBefore(metaElem, head.firstChild);
  }

  /**
   * Call the callback on the element and all its descendants.
   *
   * The callback should return a falsy value if the elem is removed from DOM.
   *
   * @param {Element} elem
   * @param {Function} callback
   * @return {*} The result of the callback for the element.
   */
  rewriteRecursively(elem, callback) {
    const result = callback.call(this, elem);

    // skip processing children if elem is removed from DOM
    if (result) {
      let child = elem.firstElementChild, next;
      while (child) {
        // record next child in prior so that we don't get a problem if child
        // is removed in this run
        next = child.nextElementSibling;

        this.rewriteRecursively(child, callback);

        child = next;
      }
    }
    return result;
  }

  /**
   * @param {string} url
   * @param {string} [refUrlOverwrite]
   * @return {string} The rewritten URL.
   */
  rewriteUrl(url, refUrlOverwrite) {
    return this.viewer.parseUrl(url, refUrlOverwrite || this.refUrl).url;
  }

  /**
   * @param {Element} elem
   * @return {Element}
   */
  rewriteNode(elem) {
    this[`_handle_{${elem.namespaceURI}}`]?.(elem);
    return elem;
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}meta`](elem) {
    const {viewer, refUrl, recurseChain, tasks} = this;

    if (!elem.matches('meta[http-equiv="refresh"][content]')) { return; }

    const metaRefresh = utils.parseMetaRefresh(elem.getAttribute("content"));
    if (!metaRefresh.url) { return; }

    const info = viewer.parseUrl(metaRefresh.url, refUrl);
    const [sourcePage] = utils.splitUrlByAnchor(refUrl);
    const [targetPage, targetPageHash] = utils.splitUrlByAnchor(info.virtualUrl || info.url);
    if (targetPage !== sourcePage) {
      if (recurseChain.includes(targetPage)) {
        // console.warn("Resource '" + sourcePage + "' has a circular reference to '" + targetPage + "'.");
        elem.setAttribute("content", metaRefresh.time + "; url=about:blank");
        return;
      }
      if (info.inZip) {
        tasks[tasks.length] =
        viewer.fetchPage({
          inZipPath: info.inZipPath,
          url: info.url,
          recurseChain: [...recurseChain, refUrl],
        }).then((fetchedUrl) => {
          const url = fetchedUrl || info.url;
          elem.setAttribute("content", metaRefresh.time + ";url=" + url);
          return url;
        });
      } else {
        const content = `<!DOCTYPE html>
<html ${viewer.metaRefreshIdentifier}="1">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
</head>
<body>
Redirecting to: <a href="${utils.escapeHtml(info.url)}">${utils.escapeHtml(info.url, true)}</a>
</body>
</html>
`;
        const url = URL.createObjectURL(new Blob([content], {type: "text/html"})) + targetPageHash;
        elem.setAttribute("content", metaRefresh.time + "; url=" + url);
      }
    } else {
      elem.setAttribute("content", metaRefresh.time + (targetPageHash ? "; url=" + targetPageHash : ""));
    }

    // An open graph URL does not acknowledge <base> and should always use an absolute URL,
    // and thus we simply skip meta[property="og:*"].
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}link`](elem) {
    const {viewer, refUrl, tasks} = this;

    if (!elem.hasAttribute("href")) { return; }

    if (elem.matches('[rel~="stylesheet"]')) {
      const info = viewer.parseUrl(elem.getAttribute("href"), refUrl);
      tasks[tasks.length] =
      viewer.fetchFile({
        inZipPath: info.inZipPath,
        rewriteFunc: viewer.processCssFile,
        recurseChain: [refUrl],
      }).then((fetchedUrl) => {
        const url = fetchedUrl || info.url;
        elem.setAttribute("href", url);
        return url;
      });
    } else {
      elem.setAttribute("href", this.rewriteUrl(elem.getAttribute("href")));
    }
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}style`](elem) {
    const {viewer, refUrl, recurseChain, tasks} = this;

    tasks[tasks.length] =
    viewer.processCssText(elem.textContent, refUrl, recurseChain).then((response) => {
      elem.textContent = response;
      return response;
    });
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}script`](elem) {
    if (!elem.hasAttribute("src")) { return; }

    elem.setAttribute("src", this.rewriteUrl(elem.getAttribute("src"), this.refUrl));

    // In Chromium, "blob:" is still allowed even if it's not set in the
    // content_security_policy, and thus offensive scripts could run.
    // Replace the src with a dummy URL so that scripts are never loaded.
    if (elem.src.startsWith('blob:')) {
      elem.setAttribute("src", "blob:");
    }
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}body`](elem) {
    return this[`_handle_{${NS_HTML}}td`](elem);
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}table`](elem) {
    return this[`_handle_{${NS_HTML}}td`](elem);
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}tr`](elem) {
    return this[`_handle_{${NS_HTML}}td`](elem);
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}th`](elem) {
    return this[`_handle_{${NS_HTML}}td`](elem);
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}td`](elem) {
    // deprecated: background attribute (deprecated since HTML5)
    if (elem.hasAttribute("background")) {
      elem.setAttribute("background", this.rewriteUrl(elem.getAttribute("background"), this.refUrl));
    }
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}frame`](elem) {
    return this[`_handle_{${NS_HTML}}iframe`](elem);
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}iframe`](elem) {
    const {viewer, refUrl, recurseChain, tasks} = this;

    if (!elem.hasAttribute("src")) { return; }

    const frameRecurseChain = [...recurseChain, refUrl];
    const info = viewer.parseUrl(elem.getAttribute("src"), refUrl);
    if (info.inZip) {
      const targetUrl = viewer.inZipPathToUrl(info.inZipPath);
      if (frameRecurseChain.includes(targetUrl)) {
        // console.warn("Resource '" + refUrl + "' has a circular reference to '" + targetUrl + "'.");
        elem.setAttribute("src", "about:blank");
        return;
      }
    }

    tasks[tasks.length] =
    viewer.fetchPage({
      inZipPath: info.inZipPath,
      url: info.url,
      recurseChain: frameRecurseChain,
    }).then((fetchedUrl) => {
      const url = fetchedUrl || info.url;
      elem.setAttribute("src", url);
      return url;
    });
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}a`](elem) {
    const {viewer, refUrl, inZipPath} = this;

    if (!elem.hasAttribute("href")) { return; }

    const info = viewer.parseUrl(elem.getAttribute("href"), refUrl);
    if (info.inZip) {
      if (info.inZipPath !== inZipPath) {
        elem.setAttribute("href", info.url);
      } else {
        // link to self
        elem.setAttribute("href", info.hash || "#");
      }
    } else {
      // link target is not in the zip
      elem.setAttribute("href", info.url);
    }
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}area`](elem) {
    return this[`_handle_{${NS_HTML}}a`](elem);
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}img`](elem) {
    const {refUrl} = this;

    if (elem.hasAttribute("src")) {
      elem.setAttribute("src", this.rewriteUrl(elem.getAttribute("src"), refUrl));
    }
    if (elem.hasAttribute("srcset")) {
      elem.setAttribute("srcset",
        utils.rewriteSrcset(elem.getAttribute("srcset"), (url) => {
          return this.rewriteUrl(url, refUrl);
        }),
      );
    }
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}audio`](elem) {
    if (elem.hasAttribute("src")) {
      elem.setAttribute("src", this.rewriteUrl(elem.getAttribute("src"), this.refUrl));
    }
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}video`](elem) {
    const {refUrl} = this;

    if (elem.hasAttribute("src")) {
      elem.setAttribute("src", this.rewriteUrl(elem.getAttribute("src"), refUrl));
    }
    if (elem.hasAttribute("poster")) {
      elem.setAttribute("poster", this.rewriteUrl(elem.getAttribute("poster"), refUrl));
    }
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}source`](elem) {
    const {refUrl} = this;

    if (elem.hasAttribute("src")) {
      elem.setAttribute("src", this.rewriteUrl(elem.getAttribute("src"), refUrl));
    }
    if (elem.hasAttribute("srcset")) {
      elem.setAttribute("srcset",
        utils.rewriteSrcset(elem.getAttribute("srcset"), (url) => {
          return this.rewriteUrl(url, refUrl);
        }),
      );
    }
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}track`](elem) {
    if (elem.hasAttribute("src")) {
      elem.setAttribute("src", this.rewriteUrl(elem.getAttribute("src"), this.refUrl));
    }
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}embed`](elem) {
    if (!elem.hasAttribute("src")) { return; }

    elem.setAttribute("src", this.rewriteUrl(elem.getAttribute("src"), this.refUrl));

    // In Chromium, "blob:" is still allowed even if it's not set in the
    // content_security_policy, and thus offensive scripts could run.
    // Replace the src with a dummy URL so that scripts are never loaded.
    if (elem.src.startsWith('blob:')) {
      elem.setAttribute("src", "blob:");
    }
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}object`](elem) {
    if (!elem.hasAttribute("data")) { return; }

    elem.setAttribute("data", this.rewriteUrl(elem.getAttribute("data"), this.refUrl));

    // In Chromium, "blob:" is still allowed even if it's not set in the
    // content_security_policy, and thus offensive scripts could run.
    // Replace the src with a dummy URL so that scripts are never loaded.
    if (elem.data.startsWith('blob:')) {
      elem.setAttribute("data", "blob:");
    }
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}applet`](elem) {
    if (elem.hasAttribute("code")) {
      elem.setAttribute("code", this.rewriteUrl(elem.getAttribute("code"), this.refUrl));

      // In Chromium, "blob:" is still allowed even if it's not set in the
      // content_security_policy, and thus offensive scripts could run.
      // Replace the src with a dummy URL so that scripts are never loaded.
      if (elem.getAttribute("code").startsWith('blob:')) {
        elem.setAttribute("code", "blob:");
      }
    }

    if (elem.hasAttribute("archive")) {
      elem.setAttribute("archive", this.rewriteUrl(elem.getAttribute("archive"), this.refUrl));

      // In Chromium, "blob:" is still allowed even if it's not set in the
      // content_security_policy, and thus offensive scripts could run.
      // Replace the src with a dummy URL so that scripts are never loaded.
      if (elem.getAttribute("archive").startsWith('blob:')) {
        elem.setAttribute("archive", "blob:");
      }
    }
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}form`](elem) {
    if (elem.hasAttribute("action")) {
      elem.setAttribute("action", this.rewriteUrl(elem.getAttribute("action"), this.refUrl));
    }
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}input`](elem) {
    switch (elem.type.toLowerCase()) {
      // images: input
      case "image":
        if (elem.hasAttribute("src")) {
          elem.setAttribute("src", this.rewriteUrl(elem.getAttribute("src"), this.refUrl));
        }
        break;
    }
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_HTML}}`](elem) {
    this[`_handle_{${NS_HTML}}${elem.localName}`]?.(elem);

    if (elem.hasAttribute("style")) {
      const {viewer, refUrl, recurseChain, tasks} = this;
      tasks[tasks.length] =
      viewer.processCssText(elem.getAttribute("style"), refUrl, recurseChain).then((response) => {
        elem.setAttribute("style", response);
        return response;
      });
    }
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_SVG}}`](elem) {
    this[`_handle_{${NS_SVG}}${elem.localName}`]?.(elem);
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_SVG}}a`](elem) {
    this.rewriteSvgHref(elem);
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_SVG}}use`](elem) {
    this.rewriteSvgHref(elem);
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_SVG}}image`](elem) {
    this.rewriteSvgHref(elem);
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_SVG}}feImage`](elem) {
    this[`_handle_{${NS_SVG}}image`](elem);
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_SVG}}textPath`](elem) {
    this[`_handle_{${NS_SVG}}use`](elem);
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_SVG}}linearGradient`](elem) {
    this[`_handle_{${NS_SVG}}use`](elem);
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_SVG}}radialGradient`](elem) {
    this[`_handle_{${NS_SVG}}use`](elem);
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_SVG}}mpath`](elem) {
    this[`_handle_{${NS_SVG}}use`](elem);
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_SVG}}pattern`](elem) {
    this[`_handle_{${NS_SVG}}use`](elem);
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_SVG}}animate`](elem) {
    this[`_handle_{${NS_SVG}}use`](elem);
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_SVG}}animateMotion`](elem) {
    this[`_handle_{${NS_SVG}}use`](elem);
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_SVG}}animateTransform`](elem) {
    this[`_handle_{${NS_SVG}}use`](elem);
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_SVG}}set`](elem) {
    this[`_handle_{${NS_SVG}}use`](elem);
  }

  /**
   * Rewrite the "href" and "xlink:href" URL attributes of an SVG element,
   * resolved against the reference URL.
   *
   * @param {Element} elem
   */
  rewriteSvgHref(elem) {
    const {viewer, inZipPath, refUrl} = this;

    // "href" (null namespace, SVG 2) and "xlink:href" (XLink namespace,
    // legacy). Read and write via the namespace so that any prefix bound to
    // XLink (not only the literal "xlink:") is handled.
    for (const ns of [null, NS_XLINK]) {
      if (!elem.hasAttributeNS(ns, "href")) { continue; }

      const info = viewer.parseUrl(elem.getAttributeNS(ns, "href"), refUrl);
      let url;
      if (info.inZip) {
        if (info.inZipPath !== inZipPath) {
          url = info.url;
        } else {
          // link to self
          url = info.hash || "#";
        }
      } else {
        // link target is not in the zip
        url = info.url;
      }
      elem.setAttributeNS(ns, ns === null ? "href" : "xlink:href", url);
    }
  }

  /**
   * @param {Element} elem
   */
  [`_handle_{${NS_MATHML}}`](elem) {
    const {viewer, inZipPath, refUrl} = this;

    if (elem.hasAttribute("href")) {
      const info = viewer.parseUrl(elem.getAttribute("href"), refUrl);
      if (info.inZip) {
        if (info.inZipPath !== inZipPath) {
          elem.setAttribute("href", info.url);
        } else {
          // link to self
          elem.setAttribute("href", info.hash || "#");
        }
      } else {
        // link target is not in the zip
        elem.setAttribute("href", info.url);
      }
    }
  }
}

export {
  ViewerDocumentRewriter,
};
