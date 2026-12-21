/******************************************************************************
 * Class of the document rewriter for the viewer.
 *****************************************************************************/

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
    this.rewriteRecursively(rootNode, rootNode.nodeName.toLowerCase(), this.rewriteNode);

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
   * Call the callback on the element and all its descendants. The switching
   * of the root name tracks the embedded "documents" (SVG and MathML).
   *
   * The callback should return a falsy value if the elem is removed from DOM.
   *
   * @param {Element} elem
   * @param {string} rootName
   * @param {Function} callback
   * @return {*} The result of the callback for the element.
   */
  rewriteRecursively(elem, rootName, callback) {
    const nodeName = elem.nodeName.toLowerCase();

    // switch rootName for certain embedded "document"
    if (["svg", "math"].includes(nodeName)) {
      rootName = nodeName;
    }

    const result = callback.call(this, elem, rootName);

    // skip processing children if elem is removed from DOM
    if (result) {
      let child = elem.firstElementChild, next;
      while (child) {
        // record next child in prior so that we don't get a problem if child
        // is removed in this run
        next = child.nextElementSibling;

        this.rewriteRecursively(child, rootName, callback);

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
   * @param {string} rootName
   * @return {Element}
   */
  rewriteNode(elem, rootName) {
    const {viewer, inZipPath, recurseChain, refUrl, tasks} = this;

    if (rootName === "svg") {
      // href and xlink:href in SVG elements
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
      if (elem.hasAttribute("xlink:href")) {
        const info = viewer.parseUrl(elem.getAttribute("xlink:href"), refUrl);
        if (info.inZip) {
          if (info.inZipPath !== inZipPath) {
            elem.setAttribute("xlink:href", info.url);
          } else {
            // link to self
            elem.setAttribute("xlink:href", info.hash || "#");
          }
        } else {
          // link target is not in the zip
          elem.setAttribute("xlink:href", info.url);
        }
      }
    } else if (rootName === "math") {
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
    } else {
      switch (elem.nodeName.toLowerCase()) {
        case "meta": {
          if (elem.matches('meta[http-equiv="refresh"][content]')) {
            const metaRefresh = utils.parseMetaRefresh(elem.getAttribute("content"));
            if (metaRefresh.url) {
              const info = viewer.parseUrl(metaRefresh.url, refUrl);
              const [sourcePage] = utils.splitUrlByAnchor(refUrl);
              const [targetPage, targetPageHash] = utils.splitUrlByAnchor(info.virtualUrl || info.url);
              if (targetPage !== sourcePage) {
                if (recurseChain.includes(targetPage)) {
                  // console.warn("Resource '" + sourcePage + "' has a circular reference to '" + targetPage + "'.");
                  elem.setAttribute("content", metaRefresh.time + "; url=about:blank");
                  break;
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
            }
          }
          // An open graph URL does not acknowledge <base> and should always use an absolute URL,
          // and thus we simply skip meta[property="og:*"].
          break;
        }

        case "link": {
          if (elem.hasAttribute("href")) {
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
          break;
        }

        case "style": {
          tasks[tasks.length] =
          viewer.processCssText(elem.textContent, refUrl, recurseChain).then((response) => {
            elem.textContent = response;
            return response;
          });
          break;
        }

        case "script": {
          if (elem.hasAttribute("src")) {
            elem.setAttribute("src", this.rewriteUrl(elem.getAttribute("src"), refUrl));

            // In Chromium, "blob:" is still allowed even if it's not set in the
            // content_security_policy, and thus offensive scripts could run.
            // Replace the src with a dummy URL so that scripts are never loaded.
            if (elem.src.startsWith('blob:')) {
              elem.setAttribute("src", "blob:");
            }
          }
          break;
        }

        case "body":
        case "table":
        case "tr":
        case "th":
        case "td": {
          // deprecated: background attribute (deprecated since HTML5)
          if (elem.hasAttribute("background")) {
            elem.setAttribute("background", this.rewriteUrl(elem.getAttribute("background"), refUrl));
          }
          break;
        }

        case "frame":
        case "iframe": {
          if (elem.hasAttribute("src")) {
            const frameRecurseChain = [...recurseChain, refUrl];
            const info = viewer.parseUrl(elem.getAttribute("src"), refUrl);
            if (info.inZip) {
              const targetUrl = viewer.inZipPathToUrl(info.inZipPath);
              if (frameRecurseChain.includes(targetUrl)) {
                // console.warn("Resource '" + refUrl + "' has a circular reference to '" + targetUrl + "'.");
                elem.setAttribute("src", "about:blank");
                break;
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
          break;
        }

        case "a":
        case "area": {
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
          break;
        }

        case "img": {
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
          break;
        }

        case "audio": {
          if (elem.hasAttribute("src")) {
            elem.setAttribute("src", this.rewriteUrl(elem.getAttribute("src"), refUrl));
          }
          break;
        }

        case "video": {
          if (elem.hasAttribute("src")) {
            elem.setAttribute("src", this.rewriteUrl(elem.getAttribute("src"), refUrl));
          }
          if (elem.hasAttribute("poster")) {
            elem.setAttribute("poster", this.rewriteUrl(elem.getAttribute("poster"), refUrl));
          }
          break;
        }

        case "source": {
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
          break;
        }

        case "track": {
          if (elem.hasAttribute("src")) {
            elem.setAttribute("src", this.rewriteUrl(elem.getAttribute("src"), refUrl));
          }
          break;
        }

        case "embed": {
          if (elem.hasAttribute("src")) {
            elem.setAttribute("src", this.rewriteUrl(elem.getAttribute("src"), refUrl));

            // In Chromium, "blob:" is still allowed even if it's not set in the
            // content_security_policy, and thus offensive scripts could run.
            // Replace the src with a dummy URL so that scripts are never loaded.
            if (elem.src.startsWith('blob:')) {
              elem.setAttribute("src", "blob:");
            }
          }
          break;
        }

        case "object": {
          if (elem.hasAttribute("data")) {
            elem.setAttribute("data", this.rewriteUrl(elem.getAttribute("data"), refUrl));

            // In Chromium, "blob:" is still allowed even if it's not set in the
            // content_security_policy, and thus offensive scripts could run.
            // Replace the src with a dummy URL so that scripts are never loaded.
            if (elem.data.startsWith('blob:')) {
              elem.setAttribute("data", "blob:");
            }
          }
          break;
        }

        case "applet": {
          if (elem.hasAttribute("code")) {
            elem.setAttribute("code", this.rewriteUrl(elem.getAttribute("code"), refUrl));

            // In Chromium, "blob:" is still allowed even if it's not set in the
            // content_security_policy, and thus offensive scripts could run.
            // Replace the src with a dummy URL so that scripts are never loaded.
            if (elem.getAttribute("code").startsWith('blob:')) {
              elem.setAttribute("code", "blob:");
            }
          }

          if (elem.hasAttribute("archive")) {
            elem.setAttribute("archive", this.rewriteUrl(elem.getAttribute("archive"), refUrl));

            // In Chromium, "blob:" is still allowed even if it's not set in the
            // content_security_policy, and thus offensive scripts could run.
            // Replace the src with a dummy URL so that scripts are never loaded.
            if (elem.getAttribute("archive").startsWith('blob:')) {
              elem.setAttribute("archive", "blob:");
            }
          }
          break;
        }

        case "form": {
          if (elem.hasAttribute("action")) {
            elem.setAttribute("action", this.rewriteUrl(elem.getAttribute("action"), refUrl));
          }
          break;
        }

        case "input": {
          switch (elem.type.toLowerCase()) {
            // images: input
            case "image":
              if (elem.hasAttribute("src")) {
                elem.setAttribute("src", this.rewriteUrl(elem.getAttribute("src"), refUrl));
              }
              break;
          }
          break;
        }
      }

      // styles: style attribute
      if (elem.hasAttribute("style")) {
        tasks[tasks.length] =
        viewer.processCssText(elem.getAttribute("style"), refUrl, recurseChain).then((response) => {
          elem.setAttribute("style", response);
          return response;
        });
      }
    }

    return elem;
  }
}

export {
  ViewerDocumentRewriter,
};
