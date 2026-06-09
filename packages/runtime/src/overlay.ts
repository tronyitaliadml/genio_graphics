/**
 * Overlay script injected into the sandbox iframe's srcdoc.
 *
 * Two responsibilities:
 *  1. Element selection (mouseover outline + click → ELEMENT_SELECTED postMessage).
 *  2. Error reporting (window.onerror + unhandledrejection → IFRAME_ERROR postMessage).
 *
 * Defence in depth (C11): generated HTML may attach its own click handlers,
 * call `removeEventListener`, or freeze prototypes. We use `capture: true` so
 * we run before bubble-phase user handlers, AND we re-attach the listeners
 * every 200ms via `setInterval` in case user code stripped them. Re-attach is
 * idempotent because addEventListener with the same fn+capture is a no-op
 * when already attached.
 *
 * Bundled as a string at build time; do NOT import from anywhere except
 * the runtime's iframe HTML builder.
 */

export const OVERLAY_SCRIPT = `(function() {
  'use strict';
  var hovered = null;
  var pinned = null;
  var warned = Object.create(null);
  function warnOnce(key, err) {
    if (warned[key]) return;
    warned[key] = true;
    try { console.warn('[overlay] ' + key, err); } catch (_) { /* noop */ }
  }
  var currentMode = 'default';

  var watchedSelectors = [];
  var rectsFrameHandle = 0;
  var resizeHandles = [];
  var resizeState = null;
  var editHistory = [];

  function resolveSelector(sel) {
    if (!sel || typeof sel !== 'string') return null;
    try {
      var c = sel.charAt(0);
      if (c === '#' || c === '[' || c === '.') return document.querySelector(sel);
      if (c === '/') {
        var res = document.evaluate(sel, document, null, 9, null);
        return res && res.singleNodeValue ? res.singleNodeValue : null;
      }
      return document.querySelector(sel);
    } catch (_) { return null; }
  }

  function measureAndPostRects() {
    rectsFrameHandle = 0;
    if (!watchedSelectors.length) return;
    var entries = [];
    for (var i = 0; i < watchedSelectors.length; i++) {
      var sel = watchedSelectors[i];
      var el = resolveSelector(sel);
      if (!el || !el.getBoundingClientRect) continue;
      var r = el.getBoundingClientRect();
      entries.push({
        selector: sel,
        rect: { top: r.top, left: r.left, width: r.width, height: r.height }
      });
    }
    if (!entries.length) return;
    try {
      window.parent.postMessage({
        __codesign: true,
        type: 'ELEMENT_RECTS',
        entries: entries
      }, '*');
    } catch (err) { warnOnce('postMessage ELEMENT_RECTS failed', err); }
  }

  function scheduleRectsBroadcast() {
    updateResizeHandles();
    if (rectsFrameHandle) return;
    try {
      rectsFrameHandle = window.requestAnimationFrame(measureAndPostRects);
    } catch (_) {
      measureAndPostRects();
    }
  }

  var HOVER_OUTLINE = '2px solid #c96442';
  var PINNED_OUTLINE = '2.5px solid #b5441a';

  function clearHover() {
    // Don't clear if this element is pinned — pinned takes precedence.
    if (hovered && hovered !== pinned) {
      try { hovered.style.outline = ''; } catch (_) {}
    }
    hovered = null;
  }

  function clearPinned() {
    if (pinned) {
      try { pinned.style.outline = ''; } catch (_) {}
    }
    pinned = null;
    clearResizeHandles();
  }


  function cssEscape(value) {
    if (window.CSS && typeof window.CSS.escape === 'function') return window.CSS.escape(value);
    return String(value).replace(/[^a-zA-Z0-9_-]/g, function(ch) { return '\\\\' + ch; });
  }

  function selectorForElement(el) {
    if (el.dataset && el.dataset.codesignId) return '[data-codesign-id="' + cssEscape(el.dataset.codesignId) + '"]';
    if (el.id) return '#' + cssEscape(el.id);
    var parts = [];
    while (el && el.nodeType === 1 && el !== document.body && el !== document.documentElement) {
      var idx = 1;
      var sib = el.previousElementSibling;
      while (sib) { if (sib.tagName === el.tagName) idx++; sib = sib.previousElementSibling; }
      parts.unshift(el.tagName.toLowerCase() + ':nth-of-type(' + idx + ')');
      el = el.parentElement;
    }
    return parts.length ? 'body > ' + parts.join(' > ') : 'body';
  }

  function px(value) {
    var n = Number(value);
    if (!isFinite(n)) n = 0;
    return Math.round(n * 10) / 10 + 'px';
  }

  function numericStyle(el, prop, fallback) {
    var raw = '';
    try { raw = el.style[prop] || window.getComputedStyle(el)[prop]; } catch (_) {}
    var parsed = parseFloat(raw);
    return isFinite(parsed) ? parsed : fallback;
  }

  function safeComputedStyle(el) {
    try {
      if (window.getComputedStyle) return window.getComputedStyle(el);
    } catch (_) {}
    return {};
  }

  function visualStyleFor(el) {
    var computed = safeComputedStyle(el);
    return {
      position: el.style.position || (computed.position === 'static' ? 'relative' : computed.position),
      left: el.style.left || '0px',
      top: el.style.top || '0px',
      width: el.style.width || '',
      height: el.style.height || '',
      fontSize: el.style.fontSize || '',
      fontFamily: el.style.fontFamily || '',
      fontWeight: el.style.fontWeight || '',
      color: el.style.color || '',
      backgroundColor: el.style.backgroundColor || '',
      letterSpacing: el.style.letterSpacing || '',
      textShadow: el.style.textShadow || '',
      boxShadow: el.style.boxShadow || '',
      textStroke: el.style.webkitTextStroke || '',
      zIndex: el.style.zIndex || ''
    };
  }

  function snapshotVisualStyleFor(el) {
    var style = visualStyleFor(el);
    try { style.textStroke = el.style.webkitTextStroke || ''; } catch (_) { style.textStroke = ''; }
    try { style.textContent = el.textContent || ''; } catch (_) { style.textContent = ''; }
    return style;
  }

  function pushUndoStyle(selector, style) {
    if (!selector || !style) return;
    editHistory.push({ selector: selector, style: style });
    if (editHistory.length > 80) editHistory.shift();
  }

  function pushUndo(el, selector) {
    if (!el) return;
    pushUndoStyle(selector || selectorForElement(el), snapshotVisualStyleFor(el));
  }

  function computedVisualStyleFor(el) {
    var computed = safeComputedStyle(el);
    return {
      position: computed.position || '',
      left: computed.left || '',
      top: computed.top || '',
      width: computed.width || '',
      height: computed.height || '',
      fontSize: computed.fontSize || '',
      fontFamily: computed.fontFamily || '',
      fontWeight: computed.fontWeight || '',
      color: computed.color || '',
      backgroundColor: computed.backgroundColor || '',
      letterSpacing: computed.letterSpacing || '',
      textShadow: computed.textShadow || '',
      boxShadow: computed.boxShadow || '',
      textStroke: computed.webkitTextStroke || '',
      zIndex: computed.zIndex || ''
    };
  }

  function applyVisualStyle(el, style) {
    if (!el || !style || typeof style !== 'object') return;
    var allowed = ['position', 'left', 'top', 'width', 'height', 'fontSize', 'fontFamily', 'fontWeight', 'color', 'backgroundColor', 'letterSpacing', 'textShadow', 'boxShadow', 'zIndex'];
    for (var i = 0; i < allowed.length; i++) {
      var key = allowed[i];
      if (typeof style[key] !== 'string') continue;
      try { el.style[key] = style[key]; } catch (_) {}
    }
    if (typeof style.textStroke === 'string') {
      try { el.style.webkitTextStroke = style.textStroke; } catch (_) {}
    }
    if (typeof style.textContent === 'string') {
      try { el.textContent = style.textContent; } catch (_) {}
    }
  }

  function postVisualEdit(el, selector, commit, overrideStyle) {
    if (!el) return;
    var rect = el.getBoundingClientRect();
    try {
      window.parent.postMessage({
        __codesign: true,
        type: 'VISUAL_EDIT_CHANGED',
        selector: selector,
        style: overrideStyle && typeof overrideStyle === 'object' ? overrideStyle : visualStyleFor(el),
        commit: commit === true,
        rect: { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
      }, '*');
    } catch (err) { warnOnce('postMessage VISUAL_EDIT_CHANGED failed', err); }
  }

  function nudgePinned(delta, commit) {
    if (!pinned) return;
    var selector = selectorForElement(pinned);
    var computed = window.getComputedStyle(pinned);
    if (commit === true) pushUndo(pinned, selector);
    if (computed.position === 'static' && !pinned.style.position) pinned.style.position = 'relative';
    if (typeof delta.dx === 'number') pinned.style.left = px(numericStyle(pinned, 'left', 0) + delta.dx);
    if (typeof delta.dy === 'number') pinned.style.top = px(numericStyle(pinned, 'top', 0) + delta.dy);
    if (typeof delta.dw === 'number') pinned.style.width = px(Math.max(1, numericStyle(pinned, 'width', pinned.getBoundingClientRect().width) + delta.dw));
    if (typeof delta.dh === 'number') pinned.style.height = px(Math.max(1, numericStyle(pinned, 'height', pinned.getBoundingClientRect().height) + delta.dh));
    if (typeof delta.dFont === 'number') pinned.style.fontSize = px(Math.max(1, numericStyle(pinned, 'fontSize', 16) + delta.dFont));
    if (typeof delta.dz === 'number') pinned.style.zIndex = String(Math.round(numericStyle(pinned, 'zIndex', 0) + delta.dz));
    postVisualEdit(pinned, selector, commit);
  }

  function onMouseOver(e) {
    if (currentMode !== 'comment' && currentMode !== 'edit') return;
    if (e.target && e.target.getAttribute && e.target.getAttribute('data-codesign-resize-handle')) return;
    // Don't override pinned outline on hover-in of a different element.
    if (hovered && hovered !== pinned) {
      try { hovered.style.outline = ''; } catch (_) {}
    }
    hovered = e.target;
    if (hovered && hovered !== pinned) {
      try { hovered.style.outline = HOVER_OUTLINE; } catch (_) {}
    }
  }
  function onMouseOut() {
    if (currentMode !== 'comment' && currentMode !== 'edit') return;
    clearHover();
  }
  var dragState = null;
  function clearResizeHandles() {
    for (var i = 0; i < resizeHandles.length; i++) {
      try { resizeHandles[i].remove(); } catch (_) {}
    }
    resizeHandles = [];
  }
  function updateResizeHandles() {
    if (!pinned || !resizeHandles.length) return;
    var rect = pinned.getBoundingClientRect();
    var points = {
      nw: { x: rect.left, y: rect.top, cursor: 'nwse-resize' },
      ne: { x: rect.right, y: rect.top, cursor: 'nesw-resize' },
      sw: { x: rect.left, y: rect.bottom, cursor: 'nesw-resize' },
      se: { x: rect.right, y: rect.bottom, cursor: 'nwse-resize' }
    };
    for (var i = 0; i < resizeHandles.length; i++) {
      var handle = resizeHandles[i];
      var pos = points[handle.getAttribute('data-codesign-resize-handle')];
      if (!pos) continue;
      handle.style.left = px(pos.x - 5);
      handle.style.top = px(pos.y - 5);
      handle.style.cursor = pos.cursor;
    }
  }
  function showResizeHandles() {
    clearResizeHandles();
    if (currentMode !== 'edit' || !pinned) return;
    ['nw', 'ne', 'sw', 'se'].forEach(function(corner) {
      var handle = document.createElement('div');
      handle.setAttribute('data-codesign-resize-handle', corner);
      handle.style.position = 'fixed';
      handle.style.width = '10px';
      handle.style.height = '10px';
      handle.style.border = '2px solid #b5441a';
      handle.style.background = '#fff';
      handle.style.borderRadius = '999px';
      handle.style.zIndex = '2147483647';
      handle.style.pointerEvents = 'auto';
      document.body.appendChild(handle);
      resizeHandles.push(handle);
    });
    updateResizeHandles();
  }
  function pinAndNotify(el) {
    if (!el || !el.getBoundingClientRect) return null;
    if (pinned && pinned !== el) {
      try { pinned.style.outline = ''; } catch (_) {}
    }
    pinned = el;
    try { el.style.outline = PINNED_OUTLINE; } catch (_) {}
    showResizeHandles();
    var rect = el.getBoundingClientRect();
    var selector = selectorForElement(el);
    if (watchedSelectors.indexOf(selector) === -1) watchedSelectors.push(selector);
    var parentHtml = '';
    try {
      if (el.parentElement && el.parentElement.outerHTML) {
        parentHtml = String(el.parentElement.outerHTML).slice(0, 600);
      }
    } catch (_) { /* parent inaccessible - leave blank */ }
    try {
      window.parent.postMessage({
        __codesign: true,
        type: 'ELEMENT_SELECTED',
        selector: selector,
        tag: el.tagName.toLowerCase(),
        outerHTML: (el.outerHTML || '').slice(0, 800),
        parentOuterHTML: parentHtml,
        visualStyle: computedVisualStyleFor(el),
        rect: { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
      }, '*');
    } catch (err) { console.warn('[overlay] postMessage ELEMENT_SELECTED failed:', err); }
    return { el: el, selector: selector };
  }
  function onMouseDown(e) {
    if (currentMode !== 'edit') return;
    var resizeHandle = e.target && e.target.getAttribute ? e.target.getAttribute('data-codesign-resize-handle') : null;
    if (resizeHandle && pinned) {
      e.preventDefault();
      e.stopPropagation();
      var resizeComputed = window.getComputedStyle(pinned);
      if (resizeComputed.position === 'static' && !pinned.style.position) pinned.style.position = 'relative';
      resizeState = {
        el: pinned,
        selector: selectorForElement(pinned),
        handle: resizeHandle,
        startX: e.clientX,
        startY: e.clientY,
        width: pinned.getBoundingClientRect().width,
        height: pinned.getBoundingClientRect().height,
        left: numericStyle(pinned, 'left', 0),
        top: numericStyle(pinned, 'top', 0),
        initialStyle: snapshotVisualStyleFor(pinned),
        moved: false
      };
      return;
    }
    var target = (pinned && pinned.contains && pinned.contains(e.target)) ? pinned : e.target;
    var pinnedInfo = pinAndNotify(target);
    if (!pinnedInfo) return;
    e.preventDefault();
    e.stopPropagation();
    var computed = window.getComputedStyle(pinnedInfo.el);
    if (computed.position === 'static' && !pinnedInfo.el.style.position) pinnedInfo.el.style.position = 'relative';
    dragState = {
      el: pinnedInfo.el,
      selector: pinnedInfo.selector,
      startX: e.clientX,
      startY: e.clientY,
      left: numericStyle(pinnedInfo.el, 'left', 0),
      top: numericStyle(pinnedInfo.el, 'top', 0),
      initialStyle: snapshotVisualStyleFor(pinnedInfo.el),
      moved: false
    };
  }
  function onMouseMove(e) {
    if (resizeState) {
      e.preventDefault();
      var rx = e.clientX - resizeState.startX;
      var ry = e.clientY - resizeState.startY;
      var nextWidth = resizeState.width;
      var nextHeight = resizeState.height;
      var nextLeft = resizeState.left;
      var nextTop = resizeState.top;
      if (resizeState.handle.indexOf('e') >= 0) nextWidth = resizeState.width + rx;
      if (resizeState.handle.indexOf('s') >= 0) nextHeight = resizeState.height + ry;
      if (resizeState.handle.indexOf('w') >= 0) { nextWidth = resizeState.width - rx; nextLeft = resizeState.left + rx; }
      if (resizeState.handle.indexOf('n') >= 0) { nextHeight = resizeState.height - ry; nextTop = resizeState.top + ry; }
      resizeState.el.style.width = px(Math.max(1, nextWidth));
      resizeState.el.style.height = px(Math.max(1, nextHeight));
      resizeState.el.style.left = px(nextLeft);
      resizeState.el.style.top = px(nextTop);
      resizeState.moved = true;
      updateResizeHandles();
      return;
    }
    if (!dragState) return;
    e.preventDefault();
    var el = dragState.el;
    if (window.getComputedStyle(el).position === 'static' && !el.style.position) el.style.position = 'relative';
    var dx = e.clientX - dragState.startX;
    var dy = e.clientY - dragState.startY;
    if (Math.abs(dx) > 0 || Math.abs(dy) > 0) dragState.moved = true;
    el.style.left = px(dragState.left + dx);
    el.style.top = px(dragState.top + dy);
    updateResizeHandles();
  }
  function onMouseUp(e) {
    if (resizeState) {
      e.preventDefault();
      var resize = resizeState;
      resizeState = null;
      updateResizeHandles();
      if (resize.moved) {
        pushUndoStyle(resize.selector, resize.initialStyle);
        postVisualEdit(resize.el, resize.selector, true);
      }
      return;
    }
    if (!dragState) return;
    e.preventDefault();
    var state = dragState;
    dragState = null;
    updateResizeHandles();
    if (state.moved) {
      pushUndoStyle(state.selector, state.initialStyle);
      postVisualEdit(state.el, state.selector, true);
    }
  }
  function onKeyDown(e) {
    if (currentMode !== 'edit' || !pinned) return;
    var step = e.shiftKey ? 10 : 1;
    if (e.key === 'ArrowLeft') { e.preventDefault(); nudgePinned({ dx: -step }, true); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); nudgePinned({ dx: step }, true); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); nudgePinned({ dy: -step }, true); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); nudgePinned({ dy: step }, true); }
  }
  function onClick(e) {
    if (e.target && e.target.getAttribute && e.target.getAttribute('data-codesign-resize-handle')) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (currentMode === 'comment' || currentMode === 'edit') {
      e.preventDefault();
      e.stopPropagation();
      var el = e.target;
      pinAndNotify(el);
      return;
      // Pin the clicked element — its outline will persist until parent
      // sends CLEAR_PIN (bubble closed).
      if (pinned && pinned !== el) {
        try { pinned.style.outline = ''; } catch (_) {}
      }
      pinned = el;
      try { el.style.outline = PINNED_OUTLINE; } catch (_) {}
      var rect = el.getBoundingClientRect();
      var selector = selectorForElement(el);
      // Auto-watch the freshly-pinned element so scroll/resize immediately
      // keep its rect live, without waiting for a parent→iframe round-trip.
      if (watchedSelectors.indexOf(selector) === -1) watchedSelectors.push(selector);
      var parentHtml = '';
      try {
        if (el.parentElement && el.parentElement.outerHTML) {
          parentHtml = String(el.parentElement.outerHTML).slice(0, 600);
        }
      } catch (_) { /* parent inaccessible — leave blank */ }
      try {
        window.parent.postMessage({
          __codesign: true,
          type: 'ELEMENT_SELECTED',
          selector: selector,
          tag: el.tagName.toLowerCase(),
          outerHTML: (el.outerHTML || '').slice(0, 800),
          parentOuterHTML: parentHtml,
          rect: { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
        }, '*');
      } catch (err) { console.warn('[overlay] postMessage ELEMENT_SELECTED failed:', err); }
      return;
    }
    // Default mode: block ALL navigating links — the sandbox iframe has no
    // routing and any real navigation (including hash jumps to non-existent
    // ids) would blank the preview. Agent should use React view-state for
    // multi-page designs; see agent.ts AGENTIC_TOOL_GUIDANCE.
    var anchor = e.target;
    while (anchor && anchor.tagName !== 'A') anchor = anchor.parentElement;
    if (anchor && (anchor.href || anchor.getAttribute('href'))) {
      var href = anchor.getAttribute('href') || '';
      // Allow hash-jump ONLY when it resolves to an existing element on page.
      if (href.charAt(0) === '#' && href.length > 1) {
        var id = href.slice(1);
        var target = null;
        try { target = document.getElementById(id); } catch (_) {}
        if (target) return; // let the browser scroll
      }
      e.preventDefault();
      e.stopPropagation();
    }
  }
  function onParentMessage(ev) {
    // Trust boundary: control messages must originate from the embedding
    // window. Untrusted in-iframe scripts can synthesise MessageEvent-shaped
    // calls into this handler (or, via window.postMessage(self,...), bounce
    // events off the iframe itself); both paths are rejected here so any
    // future control type added to the switch is structurally protected.
    if (!ev || ev.source !== window.parent) return;
    var data = ev.data;
    if (!data || data.__codesign !== true) return;
    if (data.type === 'SET_MODE') {
      var next = data.mode === 'comment' || data.mode === 'edit' ? data.mode : 'default';
      if (next === currentMode) return;
      currentMode = next;
      if (currentMode === 'default') {
        clearHover();
        clearPinned();
      } else if (currentMode !== 'edit') {
        clearResizeHandles();
      }
      return;
    }
    if (data.type === 'VISUAL_EDIT_NUDGE') {
      if (currentMode !== 'edit') return;
      nudgePinned(data.delta || {}, true);
      return;
    }
    if (data.type === 'APPLY_VISUAL_STYLE') {
      var target = resolveSelector(data.selector);
      if (!target) return;
      pinned = target;
      if (data.commit === true) pushUndo(target, data.selector);
      applyVisualStyle(target, data.style);
      postVisualEdit(target, data.selector, data.commit === true, data.style);
      return;
    }
    if (data.type === 'VISUAL_EDIT_UNDO') {
      var entry = editHistory.pop();
      if (!entry) return;
      var undoTarget = resolveSelector(entry.selector);
      if (!undoTarget) return;
      pinned = undoTarget;
      applyVisualStyle(undoTarget, entry.style);
      postVisualEdit(undoTarget, entry.selector, true, entry.style);
      return;
    }
    if (data.type === 'CLEAR_PIN') {
      clearPinned();
      return;
    }
    if (data.type === 'WATCH_SELECTORS') {
      var list = data.selectors;
      if (!Array.isArray(list)) return;
      var dedup = [];
      var seen = Object.create(null);
      for (var i = 0; i < list.length; i++) {
        var sel = list[i];
        if (typeof sel !== 'string' || seen[sel]) continue;
        seen[sel] = true;
        dedup.push(sel);
      }
      watchedSelectors = dedup;
      scheduleRectsBroadcast();
      return;
    }
  }
  function onError(ev) {
    try {
      window.parent.postMessage({
        __codesign: true,
        type: 'IFRAME_ERROR',
        kind: 'error',
        message: (ev && ev.message) ? String(ev.message) : 'Unknown iframe error',
        source: ev && ev.filename ? String(ev.filename) : undefined,
        lineno: ev && typeof ev.lineno === 'number' ? ev.lineno : undefined,
        colno: ev && typeof ev.colno === 'number' ? ev.colno : undefined,
        stack: ev && ev.error && ev.error.stack ? String(ev.error.stack) : undefined,
        timestamp: Date.now()
      }, '*');
    } catch (err) { console.warn('[overlay] postMessage IFRAME_ERROR (error) failed:', err); }
  }
  function onRejection(ev) {
    try {
      var reason = ev && ev.reason;
      var msg = (reason && reason.message) ? String(reason.message) : String(reason);
      window.parent.postMessage({
        __codesign: true,
        type: 'IFRAME_ERROR',
        kind: 'unhandledrejection',
        message: msg,
        stack: (reason && reason.stack) ? String(reason.stack) : undefined,
        timestamp: Date.now()
      }, '*');
    } catch (err) { console.warn('[overlay] postMessage IFRAME_ERROR (unhandledrejection) failed:', err); }
  }

  // Install + reinstall every 200ms. User code may call removeEventListener
  // or replace document.addEventListener; re-attaching is the cheapest defence.
  // addEventListener with the same fn+capture is a no-op when already present.
  var installs = [
    { evt: 'mouseover', fn: onMouseOver },
    { evt: 'mouseout', fn: onMouseOut },
    { evt: 'mousedown', fn: onMouseDown },
    { evt: 'mousemove', fn: onMouseMove },
    { evt: 'mouseup', fn: onMouseUp },
    { evt: 'keydown', fn: onKeyDown },
    { evt: 'click', fn: onClick },
    { evt: 'submit', fn: function(e) { e.preventDefault(); } }
  ];
  function reattach() {
    for (var i = 0; i < installs.length; i++) {
      var spec = installs[i];
      try { document.removeEventListener(spec.evt, spec.fn, true); } catch (err) { warnOnce('removeEventListener failed for ' + spec.evt, err); }
      try { document.addEventListener(spec.evt, spec.fn, true); } catch (err) { warnOnce('addEventListener failed for ' + spec.evt, err); }
    }
    if (!window.__cs_err) {
      try { window.addEventListener('error', onError, true); window.__cs_err = true; } catch (err) { warnOnce('attach window error listener failed', err); }
    }
    if (!window.__cs_rej) {
      try { window.addEventListener('unhandledrejection', onRejection, true); window.__cs_rej = true; } catch (err) { warnOnce('attach unhandledrejection listener failed', err); }
    }
    if (!window.__cs_msg) {
      try { window.addEventListener('message', onParentMessage, false); window.__cs_msg = true; } catch (_) {}
    }
    if (!window.__cs_scroll) {
      try {
        // capture=true so scrolls on inner overflow containers also bubble in here
        window.addEventListener('scroll', scheduleRectsBroadcast, true);
        window.addEventListener('resize', scheduleRectsBroadcast, false);
        window.__cs_scroll = true;
      } catch (err) { warnOnce('attach scroll/resize listener failed', err); }
    }
  }
  reattach();
  try {
    try { clearInterval(window.__cs_reattach_interval); } catch (_) {}
    window.__cs_reattach_interval = setInterval(reattach, 200);
    if (!window.__cs_reattach_unload) {
      window.__cs_reattach_unload = true;
      var stopReattach = function() {
        try { clearInterval(window.__cs_reattach_interval); } catch (_) {}
        window.__cs_reattach_interval = 0;
      };
      try { window.addEventListener('pagehide', stopReattach, false); } catch (_) {}
      try { window.addEventListener('beforeunload', stopReattach, false); } catch (_) {}
    }
  } catch (err) { try { console.warn('[overlay] setInterval reattach failed:', err); } catch (_) {} }

  // Neutralize programmatic navigation — generated code may call
  // window.location = '/foo', location.assign('/x'), or window.open(...)
  // in button onclick handlers. None of those routes exist in the sandbox and
  // they'd all blank the preview. We no-op them once, idempotently.
  try {
    if (!window.__cs_navguard) {
      window.__cs_navguard = true;
      var nopNav = function() { /* navigation suppressed in preview sandbox */ };
      try { window.open = function() { return null; }; } catch (_) {}
      try {
        var loc = window.location;
        try { loc.assign = nopNav; } catch (_) {}
        try { loc.replace = nopNav; } catch (_) {}
        try { loc.reload = nopNav; } catch (_) {}
      } catch (_) {}
    }
  } catch (err) { try { console.warn('[overlay] navguard install failed:', err); } catch (_) {} }
})();`;

export interface OverlayMessage {
  __codesign: true;
  type: 'ELEMENT_SELECTED';
  selector: string;
  tag: string;
  outerHTML: string;
  /** Optional v2 enrichment — parent element's outerHTML, truncated to 600
   *  chars. Older overlays may omit this; consumers must treat it as optional. */
  parentOuterHTML?: string;
  visualStyle?: Record<string, string>;
  rect: { top: number; left: number; width: number; height: number };
}

export function isOverlayMessage(data: unknown): data is OverlayMessage {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as { __codesign?: boolean }).__codesign === true &&
    (data as { type?: string }).type === 'ELEMENT_SELECTED'
  );
}

export interface ElementRectsMessage {
  __codesign: true;
  type: 'ELEMENT_RECTS';
  entries: Array<{
    selector: string;
    rect: { top: number; left: number; width: number; height: number };
  }>;
}

export interface VisualEditChangedMessage {
  __codesign: true;
  type: 'VISUAL_EDIT_CHANGED';
  selector: string;
  style: {
    position?: string;
    left?: string;
    top?: string;
    width?: string;
    height?: string;
    fontSize?: string;
    fontFamily?: string;
    fontWeight?: string;
    color?: string;
    backgroundColor?: string;
    letterSpacing?: string;
    textShadow?: string;
    boxShadow?: string;
    textStroke?: string;
    zIndex?: string;
    textContent?: string;
  };
  commit: boolean;
  rect: { top: number; left: number; width: number; height: number };
}

export function isVisualEditChangedMessage(data: unknown): data is VisualEditChangedMessage {
  if (typeof data !== 'object' || data === null) return false;
  const d = data as {
    __codesign?: unknown;
    type?: unknown;
    selector?: unknown;
    style?: unknown;
    commit?: unknown;
    rect?: unknown;
  };
  if (d.__codesign !== true || d.type !== 'VISUAL_EDIT_CHANGED') return false;
  if (typeof d.selector !== 'string' || d.selector.length === 0) return false;
  if (typeof d.style !== 'object' || d.style === null) return false;
  if (typeof d.commit !== 'boolean') return false;
  const r = d.rect as { top?: unknown; left?: unknown; width?: unknown; height?: unknown };
  return (
    typeof r === 'object' &&
    r !== null &&
    typeof r.top === 'number' &&
    typeof r.left === 'number' &&
    typeof r.width === 'number' &&
    typeof r.height === 'number'
  );
}

/** Hard ceiling on entries per ELEMENT_RECTS message. The iframe runs LLM
 *  HTML; even though our overlay is trusted, untrusted in-iframe code can
 *  synthesise a matching envelope. Cap worst-case memory growth in the
 *  parent's liveRects store. Chosen generously — a design with 256 tracked
 *  pins is already beyond any realistic review session. */
export const MAX_ELEMENT_RECTS_ENTRIES = 256;

export function isElementRectsMessage(data: unknown): data is ElementRectsMessage {
  if (typeof data !== 'object' || data === null) return false;
  const d = data as { __codesign?: boolean; type?: string; entries?: unknown };
  if (d.__codesign !== true || d.type !== 'ELEMENT_RECTS') return false;
  if (!Array.isArray(d.entries)) return false;
  if (d.entries.length > MAX_ELEMENT_RECTS_ENTRIES) return false;
  for (const e of d.entries) {
    if (typeof e !== 'object' || e === null) return false;
    const entry = e as { selector?: unknown; rect?: unknown };
    if (typeof entry.selector !== 'string') return false;
    const r = entry.rect as { top?: unknown; left?: unknown; width?: unknown; height?: unknown };
    if (
      typeof r !== 'object' ||
      r === null ||
      typeof r.top !== 'number' ||
      typeof r.left !== 'number' ||
      typeof r.width !== 'number' ||
      typeof r.height !== 'number'
    ) {
      return false;
    }
  }
  return true;
}
