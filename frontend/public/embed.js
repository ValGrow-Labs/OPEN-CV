/*!
 * Glove Size Finder embed, version 1.
 *
 *   <script src="https://ocv.valgrowlabs.com/embed.js"></script>
 *   <button id="find-size">Find my glove size</button>
 *   <script>
 *     document.getElementById("find-size").onclick = function () {
 *       GloveSizeFinder.open({
 *         onResult: function (result) { console.log(result.size, result.fingers); },
 *         onClose: function () {}
 *       });
 *     };
 *   </script>
 *
 * The scan opens over the page in a frame (or, with mode: "popup", in a new window). When a scan is accepted the page
 * receives the result: numbers only, never a picture. Only websites registered on the server (GLOVESIZE_EMBED_ORIGINS)
 * can show the scan or receive its result. Full guide: docs/EMBED.md.
 */
(function () {
  "use strict";
  if (window.GloveSizeFinder) return;

  var script = document.currentScript;
  var DEFAULT_BASE = script && script.src ? new URL(script.src).origin : "";
  var active = null;

  function originOf(url) {
    try {
      return new URL(url).origin;
    } catch (e) {
      return "";
    }
  }

  function el(tag, style, attrs) {
    var node = document.createElement(tag);
    if (style) node.setAttribute("style", style);
    for (var k in attrs || {}) node.setAttribute(k, attrs[k]);
    return node;
  }

  /**
   * Open the scan. options:
   *   onResult(result)  called when a scan is accepted (again after a rescan: the last one counts)
   *   onClose()         called once when the scan is closed, by the shopper or by "Use this result"
   *   onReady()         called when the scan has loaded
   *   onError(error)    called if the scan cannot be opened (a blocked popup)
   *   mode              "overlay" (default) or "popup"
   *   baseUrl           the scan's address, if not the address this script was loaded from
   * Returns { close() }.
   */
  function open(options) {
    options = options || {};
    if (active) active.close();
    var base = originOf(options.baseUrl || "") || DEFAULT_BASE;
    var url = base + "/?embed=1&origin=" + encodeURIComponent(window.location.origin);
    var mode = options.mode === "popup" ? "popup" : "overlay";
    var target = null;
    var overlay = null;
    var popupTimer = null;
    var prevOverflow = "";
    var closed = false;

    function call(name, value) {
      try {
        if (typeof options[name] === "function") options[name](value);
      } catch (e) {
        setTimeout(function () {
          throw e;
        });
      }
    }

    function onMessage(e) {
      if (e.origin !== base || !e.data || e.data.source !== "glovesize") return;
      if (target && e.source !== target) return;
      if (e.data.type === "glovesize:result") call("onResult", e.data.result);
      else if (e.data.type === "glovesize:ready") call("onReady");
      else if (e.data.type === "glovesize:close") handle.close();
    }

    function onKey(e) {
      if (e.key === "Escape") handle.close();
    }

    var handle = {
      close: function () {
        if (closed) return;
        closed = true;
        window.removeEventListener("message", onMessage);
        document.removeEventListener("keydown", onKey);
        if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
        if (overlay) document.documentElement.style.overflow = prevOverflow;
        if (popupTimer) clearInterval(popupTimer);
        if (mode === "popup" && target && !target.closed) target.close();
        if (active === handle) active = null;
        call("onClose");
      },
    };

    window.addEventListener("message", onMessage);

    if (mode === "popup") {
      target = window.open(url, "glovesize-finder", "width=430,height=900");
      if (!target) {
        window.removeEventListener("message", onMessage);
        closed = true;
        call("onError", new Error("The popup was blocked. Call GloveSizeFinder.open from a click handler."));
        return handle;
      }
      popupTimer = setInterval(function () {
        if (target.closed) handle.close();
      }, 500);
    } else {
      overlay = el(
        "div",
        "position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;" +
          "background:rgba(5,8,15,0.72);",
        { role: "dialog", "aria-modal": "true", "aria-label": "Glove size finder" },
      );
      var narrow = window.innerWidth < 480;
      var frame = el(
        "div",
        "position:relative;display:flex;flex-direction:column;width:min(440px,100vw);height:min(900px,100vh);" +
          "height:min(900px,100dvh);border-radius:" + (narrow ? "0" : "18px") + ";overflow:hidden;background:#05080f;" +
          "box-shadow:0 20px 60px rgba(0,0,0,0.5);",
      );
      // A slim bar above the scan with its own close button, so it never covers the scan's buttons.
      var bar = el(
        "div",
        "flex:0 0 44px;display:flex;align-items:center;justify-content:space-between;padding:0 6px 0 16px;" +
          "background:#0a1222;color:#e8eefc;font:600 14px/1 system-ui,-apple-system,'Segoe UI',sans-serif;" +
          "border-bottom:1px solid rgba(140,190,255,0.18);",
      );
      var label = el("span");
      label.textContent = "Glove size finder";
      var close = el(
        "button",
        "width:36px;height:36px;border:0;border-radius:18px;background:transparent;color:#e8eefc;" +
          "font:400 24px/1 system-ui,sans-serif;cursor:pointer;",
        { type: "button", "aria-label": "Close glove size finder" },
      );
      close.textContent = "\u00d7";
      close.onclick = handle.close;
      bar.appendChild(label);
      bar.appendChild(close);
      var iframe = el("iframe", "flex:1 1 auto;border:0;width:100%;min-height:0;display:block;", {
        src: url,
        title: "Glove size finder",
        allow: "camera; fullscreen; screen-wake-lock",
      });
      frame.appendChild(bar);
      frame.appendChild(iframe);
      overlay.appendChild(frame);
      overlay.addEventListener("click", function (e) {
        if (e.target === overlay) handle.close();
      });
      prevOverflow = document.documentElement.style.overflow;
      document.documentElement.style.overflow = "hidden";
      document.body.appendChild(overlay);
      document.addEventListener("keydown", onKey);
      target = iframe.contentWindow;
      close.focus();
    }

    active = handle;
    return handle;
  }

  window.GloveSizeFinder = { open: open, version: 1 };
})();
