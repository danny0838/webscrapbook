/******************************************************************************
 * Class of the main viewer.
 *****************************************************************************/

import * as utils from "../utils/common.mjs";
import {ViewerDocumentRewriter} from "./doc-handler.mjs";

/**
 * A URL fetcher that handles URLs in CSS text with unique placeholder tokens.
 */
class ComplexUrlFetcher {
  /**
   * @param {Viewer} viewer
   * @param {string} [refUrl]
   * @param {Array} [recurseChain]
   */
  constructor(viewer, refUrl, recurseChain = []) {
    this.viewer = viewer;
    this.urlHash = {};
    this.urlRewrittenCount = 0;
    this.recurseChain = [...recurseChain];
    if (refUrl) {
      // if a refUrl is specified, record the recurse chain
      // for future check of circular referencing
      this.recurseChain.push(utils.splitUrlByAnchor(refUrl)[0]);
    }
  }

  getUrlHash(url, rewriteFunc) {
    const key = utils.getUuid();
    this.urlHash[key] = {
      url,
      newUrl: null,
      rewriteFunc,
    };
    return "urn:scrapbook:url:" + key;
  }

  async startFetches() {
    const tasks = Object.keys(this.urlHash).map(async (key) => {
      const sourceUrl = this.recurseChain[this.recurseChain.length - 1];
      const info = this.viewer.parseUrl(this.urlHash[key].url, sourceUrl);

      if (info.inZip) {
        const targetUrl = this.viewer.inZipPathToUrl(info.inZipPath);
        if (this.recurseChain.includes(utils.splitUrlByAnchor(targetUrl)[0])) {
          // console.warn("Resource '" + sourceUrl + "' has a circular reference to '" + targetPage + "'.");
          return "about:blank";
        }
      }

      const response = (await this.viewer.fetchFile({
        inZipPath: info.inZipPath,
        rewriteFunc: this.urlHash[key].rewriteFunc,
        url: this.viewer.inZipPathToUrl(info.inZipPath),
        recurseChain: this.recurseChain,
      })) || info.url;

      this.urlHash[key].newUrl = response;
      return response;
    });
    return Promise.all(tasks);
  }

  finalRewrite(text) {
    return text.replace(/urn:scrapbook:url:([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})/g, (match, key) => {
      if (this.urlHash[key]) { return this.urlHash[key].newUrl; }
      // This could happen when a web page really contains a content text in our format.
      // We return the original text for keys not defineded in the map to prevent a bad replace
      // since it's nearly impossible for them to hit on the hash keys we are using.
      return match;
    });
  }
}

/**
 * Viewer of the files in a ZIP archive.
 *
 * The ZIP data (a map of in-zip file path to Blob) should be provided by the
 * caller, either via the constructor or by addFile().
 */
class Viewer {
  metaRefreshIdentifier = "data-scrapbook-meta-refresh-" + utils.dateToId();

  /**
   * @typedef {Object} inZipFileEntry
   * @property {Blob} file
   * @property {string} url - The object URL of the file.
   */

  /**
   * @type {Map<string~inZipPath, inZipFileEntry>}
   */
  inZipFiles = new Map();

  /**
   * @type {Map<string~blobUrl, string~inZipPath>}
   */
  blobUrlToInZipPath = new Map();

  /**
   * @type {Set<string~blobUrl>}
   */
  rewrittenBlobUrl = new Set();

  /**
   * @param {Object} [params]
   * @param {string} [params.virtualBase] - The base URL of the virtual URLs
   *   of the files in the ZIP archive. Defaults to the viewer virtual path
   *   of the extension.
   * @param {string} [params.extensionBase] - The base URL of the extension.
   * @param {string} [params.resetCssUrl] - The URL of the CSS file used to
   *   reset the styles of the viewing HTML documents.
   * @param {Map<string~inZipPath, Blob>} [params.files] - The files in the
   *   ZIP archive, keyed by the in-zip file path.
   */
  constructor({virtualBase, extensionBase, resetCssUrl, files} = {}) {
    this.virtualBase = virtualBase ?? browser.runtime.getURL("viewer/!/");
    this.extensionBase = extensionBase ?? browser.runtime.getURL("");
    this.resetCssUrl = resetCssUrl ?? browser.runtime.getURL("core/reset.css");

    if (files) {
      for (const [inZipPath, file] of files) {
        this.addFile(inZipPath, file);
      }
    }
  }

  /**
   * Add a file of the ZIP archive to the viewer.
   *
   * @param {string} inZipPath
   * @param {Blob} file
   * @return {string} The object URL of the file.
   */
  addFile(inZipPath, file) {
    const url = URL.createObjectURL(file);
    this.inZipFiles.set(inZipPath, {file, url});
    this.blobUrlToInZipPath.set(url, inZipPath);
    return url;
  }

  inZipPathToUrl(inZipPath) {
    return this.virtualBase + (inZipPath || "").split("/").map(x => encodeURIComponent(x)).join("/");
  }

  parseUrl(url, refUrl) {
    let absoluteUrl;
    try {
      absoluteUrl = new URL(url, refUrl || undefined);
    } catch (ex) {
      // url cannot be resolved, return original (invalid)
      return {url, inZip: false};
    }

    if (absoluteUrl.href.startsWith(this.virtualBase)) {
      const search = absoluteUrl.search;
      const hash = absoluteUrl.hash;
      absoluteUrl.search = "";
      absoluteUrl.hash = "";

      let inZipPath = absoluteUrl.href.slice(this.virtualBase.length);
      inZipPath = inZipPath.split("/").map(x => utils.decodeURIComponent(x)).join("/");

      const f = this.inZipFiles.get(inZipPath);
      if (f) {
        // url targets a file in zip, return its blob URL
        return {
          url: f.url + hash, // blob URL with a search is invalid
          virtualUrl: absoluteUrl.href + hash,
          inZip: true,
          inZipPath,
          mime: f.file.type,
          search,
          hash,
        };
      } else {
        // url targets a non-exist file in zip, return original (invalid)
        return {url, inZip: false};
      }
    }
    // url target not in zip, return absolute URL
    return {url: absoluteUrl.href, inZip: false};
  }

  /**
   * @callback fetchFileRewriteFunc
   * @param {Object} params
   * @param {Blob} params.data
   * @param {string} params.charset
   * @param {string} params.url
   * @return {Promise<Object>}
   */

  /**
   * @param {Object} params
   * @param {string} params.inZipPath
   * @param {fetchFileRewriteFunc} [params.rewriteFunc]
   * @param {Array} params.recurseChain
   * @return {Promise<string>} The object URL of the file.
   */
  async fetchFile({inZipPath, rewriteFunc, recurseChain}) {
    const f = this.inZipFiles.get(inZipPath);
    if (f) {
      if (rewriteFunc) {
        const rewrittenFile = await rewriteFunc({
          data: f.file,
          charset: null,
          url: this.inZipPathToUrl(inZipPath),
          recurseChain,
        });
        const u = URL.createObjectURL(rewrittenFile);
        this.blobUrlToInZipPath.set(u, inZipPath);
        this.rewrittenBlobUrl.add(u);
        return u;
      }
      return f.url;
    }
    return null;
  }

  /**
   * @param {Object} params
   * @param {string} params.inZipPath
   * @param {string} params.url
   * @param {Array} params.recurseChain
   * @return {Promise<string>} The URL of the page.
   */
  async fetchPage({inZipPath, url, recurseChain}) {
    let searchAndHash = "";
    if (url) {
      const [base, search, hash] = utils.splitUrl(url);
      searchAndHash = hash; // blob URL with a search is invalid
    }
    const fetchedUrl = await this.fetchFile({
      inZipPath: inZipPath,
      rewriteFunc: async ({data, charset, recurseChain}) => {
        if (["text/html", "application/xhtml+xml", "image/svg+xml"].includes(data.type)) {
          try {
            const doc = await utils.readFileAsDocument(data);
            if (!doc) { throw new Error("document cannot be loaded"); }
            return await this.parseDocument({
              doc,
              inZipPath,
              recurseChain,
            });
          } catch (ex) {
            return data;
          }
        }
        return data;
      },
      recurseChain,
    });
    return fetchedUrl ? fetchedUrl + searchAndHash : fetchedUrl;
  }

  /**
   * @param {Object} params
   * @param {Document} params.doc
   * @param {string} params.inZipPath
   * @param {Array} params.recurseChain
   * @return {Promise<Blob>}
   */
  async parseDocument({doc, inZipPath, recurseChain}) {
    const rewriter = await ViewerDocumentRewriter.run(doc, {
      viewer: this,
      inZipPath,
      recurseChain,
    });
    const content = utils.documentToString(rewriter.doc);
    return new Blob([content], {type: rewriter.doc.contentType});
  }

  /**
   * @param {Object} params
   * @param {Blob} params.data
   * @param {string} params.charset
   * @param {string} params.url
   * @param {Array} params.recurseChain
   * @return {Promise<Blob|string>}
   */
  processCssFile = async ({data, charset, url, recurseChain}) => {
    return await utils.rewriteCssFile(data, charset, async (text) => {
      return await this.processCssText(text, url, recurseChain);
    });
  };

  /**
   * @param {string} cssText
   * @param {string} refUrl
   * @param {Array} recurseChain
   * @return {Promise<string>}
   */
  async processCssText(cssText, refUrl, recurseChain) {
    const fetcher = new ComplexUrlFetcher(this, refUrl, recurseChain);

    const rewritten = utils.rewriteCssText(cssText, {
      rewriteImportUrl: (url) => {
        return {url: fetcher.getUrlHash(url, this.processCssFile)};
      },
      rewriteFontFaceUrl: (url) => {
        return {url: fetcher.getUrlHash(url)};
      },
      rewriteBackgroundUrl: (url) => {
        return {url: fetcher.getUrlHash(url)};
      },
    });

    await fetcher.startFetches();
    return fetcher.finalRewrite(rewritten);
  }
}

export {
  ComplexUrlFetcher,
  Viewer,
};
