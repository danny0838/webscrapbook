/******************************************************************************
 * Script for view.html
 *****************************************************************************/

import * as utils from "../utils/common.mjs";
import {IdbCache} from "../utils/cache.mjs";
import {Viewer} from "./viewer.mjs";

utils.loadLanguages(document);

const urlObj = new URL(document.URL);

const viewerData = {
  id: urlObj.searchParams.get('id'),
  dir: urlObj.searchParams.get('d'),
  indexFile: urlObj.searchParams.get('p'),
};

const viewer = new Viewer();

async function init() {
  await utils.loadOptions();

  const defaultTitle = document.querySelector('title').textContent;
  const iframe = document.getElementById('viewer');
  const faviconElem = document.querySelector('link[rel~="icon"]');

  const urlSearch = "";
  const urlHash = location.hash;

  const frameRegisterLinkLoader = function (frame) {
    // a[target], area[target], or first base[target]
    const getTarget = (elem) => {
      let target = elem.target;
      if (!target) {
        const baseElem = elem.ownerDocument.querySelector('base[target]');
        if (baseElem) {
          target = baseElem.target;
        }
      }
      if (!target || target === '_self') {
        target = elem.ownerDocument.defaultView;
      } else if (target === '_parent') {
        target = elem.ownerDocument.defaultView.frames.parent;
      } else if (target === '_top') {
        target = elem.ownerDocument.defaultView.frames.top;
      } else if (target === '_blank') {
        target = '';
      } else {
        target = elem.ownerDocument.defaultView.frames[target] || target;
      }
      if (target === window) {
        target = iframe.contentWindow;
      }
      return target;
    };

    const frameOnLoad = (frame) => {
      let frameDoc;
      try {
        frameDoc = frame.contentDocument;
        if (!frameDoc) { throw new Error("content document not accessible"); }
      } catch (ex) {
        if (frame === iframe) {
          document.title = defaultTitle;
        }
        return;
      }

      if (frameDoc.documentElement.hasAttribute(viewer.metaRefreshIdentifier)) {
        const anchor = frameDoc.querySelector("a");
        const url = anchor.href;
        (frame === iframe ? document : frameDoc).location.replace(url);
        return;
      }

      if (frame === iframe) {
        document.title = frameDoc.title;

        // "rel" is matched case-insensitively
        // The "~=" selector checks for "icon" separated by space,
        // not including "-icon" or "_icon".
        const elem = frameDoc.querySelector('link[rel~="icon"][href]');
        if (elem) {
          faviconElem.href = elem.href;
        } else {
          faviconElem.removeAttribute('href');
        }
      }

      frame.contentWindow.addEventListener("click", async (e) => {
        // ignore non-left click
        if (e.button !== 0) { return; }

        // ignore click with modifier
        if (e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) { return; }

        // e.target won't work if clicking on a descendant node of an anchor
        const elem = e.target.closest('a[href], area[href]');
        if (!elem) { return; }

        if (elem.hasAttribute('download')) { return; }

        const target = getTarget(elem);
        const url = elem.href;
        if (target === iframe.contentWindow) {
          if (url.startsWith("blob:")) {
            // in-zip file link
            const [main, search, hash] = utils.splitUrl(url);
            const inZipPath = viewer.blobUrlToInZipPath.get(main);
            if (!inZipPath) { return; }

            e.preventDefault();
            e.stopPropagation();

            const urlObj = new URL(document.URL);
            if (inZipPath !== urlObj.searchParams.get('p')) {
              urlObj.searchParams.set('p', inZipPath);
              urlObj.hash = hash;
              document.location.assign(urlObj.href);
            } else {
              frameDoc.location.assign(url);
              urlObj.hash = hash;
              history.replaceState({}, null, urlObj.href);
            }
          } else if (utils.isUrlAbsolute(url)) {
            // external link
            e.preventDefault();
            e.stopPropagation();
            document.location.assign(url);
          } else {
            // a relative link targeting a non-existed file in the zip, e.g. 'nonexist.html'
            // in Chromium, url.href is ''
            // in Firefox, url.href is raw 'nonexist.html'
            e.preventDefault();
            e.stopPropagation();
            document.location.assign('about:blank');
          }
        } else if (typeof target !== 'string') {
          const [main, search, hash] = utils.splitUrl(url);
          const inZipPath = viewer.blobUrlToInZipPath.get(main);
          if (!inZipPath) { return; }
          if (viewer.rewrittenBlobUrl.has(main)) { return; }

          e.preventDefault();
          e.stopPropagation();

          const f = viewer.inZipFiles.get(inZipPath);
          if (["text/html", "application/xhtml+xml"].includes(f.file.type)) {
            const fetchedUrl = await viewer.fetchPage({
              inZipPath,
              url,
              recurseChain: [],
            });

            const rewrittenUrl = fetchedUrl || "about:blank";
            elem.href = rewrittenUrl;
            target.location = rewrittenUrl;
          }
        }
      }, false);

      for (const elem of frameDoc.querySelectorAll('frame, iframe')) {
        frameRegisterLinkLoader(elem);
      }
    };

    frame.addEventListener("load", (e) => {
      frameOnLoad(e.target);
    });

    frameOnLoad(frame);
  };

  const onViewerFrameLoad = (e) => {
    iframe.setAttribute("data-loaded", "true");
    iframe.removeEventListener("load", onViewerFrameLoad);
  };

  frameRegisterLinkLoader(iframe);
  iframe.addEventListener("load", onViewerFrameLoad);

  try {
    const id = viewerData.id;
    const key = {table: "pageCache", id};
    const dir = viewerData.dir;
    const indexFile = viewerData.indexFile || "index.html";

    /* load zip content from previous cache */
    const entries = Object.entries(await IdbCache.getAll({includes: key}));

    if (!entries.length) {
      throw new Error(`Archive '${id}' does not exist or has been cleared.`);
    }

    for (const [info, file] of entries) {
      const path = JSON.parse(info).path;

      // exclude directories
      if (file.type === "inode/directory") { continue; }

      // filter by directory prefix
      if (dir && !path.startsWith(dir + '/')) { continue; }

      viewer.addFile(path, file);
    }

    /* show the page */
    const fetchedUrl = await viewer.fetchPage({
      inZipPath: indexFile,
      url: urlSearch + urlHash,
      recurseChain: [],
    });

    if (!fetchedUrl) {
      throw new Error(`Specified file '${indexFile}' not found.`);
    }

    // remove iframe temporarily to avoid generating a history entry
    {
      const p = iframe.parentNode, n = iframe.nextSibling;
      iframe.remove();
      iframe.src = fetchedUrl;
      p.insertBefore(iframe, n);
    }
  } catch (ex) {
    console.error(ex);
    alert(`Unable to view: ${ex.message}`);
  }
}

init();
