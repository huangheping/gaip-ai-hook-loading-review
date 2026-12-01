(function () {
  'use strict';
  if (window.__GAIP_AI_HOOK__) return;
  var instances = new WeakMap();
  var recommendations = new WeakMap();
  var activeRecommendation = null;
  var recommendationSequence = 0;
  var loadingTipIntervalMs = 2000;
  var loadingShimmerRepeatMs = [5000, 11000];
  var loadingTipMessages = [
    '点选推荐问题后，可以快速问AI～',
    '从这里提问，我能带上你正在看的内容',
    '可以在同一对话里继续追问哦～',
    '也可以在 AI 对话里输入自己的问题',
    '我可能知道你想问的～'
  ];
  var loadingTips = loadingTipMessages.map(function (message) { return 'Tips: “' + message + '”'; });
  var typedLoadingTips = loadingTipMessages.concat('也可以请 AI 用更简单的话解释');
  var loadingTipTypingMs = 800;
  var loadingTipFadeMs = 150;
  var own = Object.prototype.hasOwnProperty;
  function buttonNode(node) {
    if (!node || node.nodeType !== 1 || node.tagName.toLowerCase() !== 'button') throw new TypeError('AI hook requires a native button');
    return node;
  }
  function value(options, name) { return own.call(options, name); }
  function validVariant(variant) {
    if (variant !== 'button' && variant !== 'text') throw new TypeError('AI hook variant must be button or text');
    return variant;
  }
  function validSize(size) {
    if (size !== 'default' && size !== 'small') throw new TypeError('AI hook size must be default or small');
    return size;
  }
  function validPresentation(presentation) {
    if (presentation !== 'default' && presentation !== 'hover-reveal') throw new TypeError('AI hook presentation must be default or hover-reveal');
    return presentation;
  }
  function validRevealTarget(target) {
    if (target != null && (target.nodeType !== 1 || typeof target.addEventListener !== 'function')) throw new TypeError('AI hook revealTarget must be an Element');
    return target;
  }
  function normalize(previous, options) {
    options = options || {};
    var result = Object.assign({}, previous);
    if (value(options, 'variant')) result.variant = validVariant(options.variant);
    if (value(options, 'size')) result.size = validSize(options.size);
    if (value(options, 'presentation')) result.presentation = validPresentation(options.presentation);
    if (value(options, 'revealTarget')) result.revealTarget = validRevealTarget(options.revealTarget);
    if (result.presentation === 'hover-reveal' && (result.variant !== 'text' || !result.revealTarget)) {
      throw new TypeError('AI hook hover-reveal requires variant text and a revealTarget Element');
    }
    if (result.variant === 'text') result.size = 'default';
    if (value(options, 'onPress')) {
      if (options.onPress != null && typeof options.onPress !== 'function') throw new TypeError('AI hook onPress must be a function');
      result.onPress = options.onPress;
    }
    return result;
  }
  function write(handle, name, next) {
    var button = handle.button;
    if (!handle.owned.has(name)) handle.owned.set(name, {before: button.getAttribute(name), current: null});
    var text = next == null ? null : String(next);
    if (text == null) button.removeAttribute(name); else button.setAttribute(name, text);
    handle.owned.get(name).current = text;
    if (name === 'aria-expanded' || name === 'disabled' || name === 'aria-disabled' || name === 'hidden') syncButtonReveal(button);
  }
  function restoreAttribute(handle, name) {
    var entry = handle.owned.get(name);
    if (!entry) return;
    if (handle.button.getAttribute(name) === entry.current) {
      if (entry.before == null) handle.button.removeAttribute(name); else handle.button.setAttribute(name, entry.before);
    }
    handle.owned.delete(name);
  }
  function syncButtonReveal(button) {
    var handle = instances.get(button);
    if (handle && handle.reveal) handle.reveal.sync();
  }
  function stopReveal(handle) {
    if (!handle.reveal) return;
    handle.reveal.dispose(); handle.reveal = null;
    restoreAttribute(handle, 'data-gaip-ai-hook-revealed');
    restoreAttribute(handle, 'data-gaip-ai-hook-presentation');
  }
  function updateReveal(handle) {
    var options = handle.options;
    if (handle.reveal && (options.presentation !== 'hover-reveal' || handle.reveal.target !== options.revealTarget)) stopReveal(handle);
    if (options.presentation !== 'hover-reveal') return;
    if (handle.reveal) { handle.reveal.sync(); return; }
    var button = handle.button, target = options.revealTarget;
    var hovered = new Set();
    function contains(node) { return !!node && (button.contains(node) || target.contains(node)); }
    function available() {
      if (button.matches(':disabled') || button.getAttribute('aria-disabled') === 'true') return false;
      var ancestor = button;
      while (ancestor) {
        if (ancestor.hidden || ancestor.hasAttribute('inert') || ancestor.getAttribute('aria-hidden') === 'true' ||
            (ancestor.tagName.toLowerCase() === 'dialog' && !ancestor.open)) return false;
        var style = window.getComputedStyle(ancestor);
        if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false;
        ancestor = ancestor.parentElement;
      }
      return true;
    }
    function sync() {
      if (handle.reveal !== reveal) return;
      var shown = available() && (hovered.size > 0 || contains(document.activeElement) || button.getAttribute('aria-expanded') === 'true');
      var next = shown ? 'true' : 'false';
      if (button.getAttribute('data-gaip-ai-hook-revealed') !== next) write(handle, 'data-gaip-ai-hook-revealed', next);
    }
    function enter(event) { if (event.pointerType !== 'touch') { hovered.add(event.currentTarget); sync(); } }
    function leave(event) { hovered.delete(event.currentTarget); sync(); }
    function focusOut() {
      // Focus is updated after focusout. The ownership check ignores a disposed/replaced binding.
      Promise.resolve().then(sync);
    }
    var scopes = target.contains(button) || target === button ? [target] : [target, button];
    scopes.forEach(function (scope) {
      scope.addEventListener('pointerenter', enter); scope.addEventListener('pointerleave', leave);
      scope.addEventListener('focusin', sync); scope.addEventListener('focusout', focusOut);
    });
    var observer = new MutationObserver(sync);
    var observed = {attributes:true, attributeFilter:['disabled','aria-disabled','aria-expanded','hidden','aria-hidden','inert','open','style','class']};
    observer.observe(target, Object.assign({subtree:true,childList:true}, observed));
    if (!target.contains(button)) observer.observe(button, observed);
    var ancestor = target.parentElement;
    while (ancestor) { observer.observe(ancestor, observed); ancestor = ancestor.parentElement; }
    var reveal = {target:target, sync:sync, dispose:function () {
      observer.disconnect();
      scopes.forEach(function (scope) {
        scope.removeEventListener('pointerenter', enter); scope.removeEventListener('pointerleave', leave);
        scope.removeEventListener('focusin', sync); scope.removeEventListener('focusout', focusOut);
      });
    }};
    handle.reveal = reveal;
    write(handle, 'data-gaip-ai-hook-presentation', 'hover-reveal'); sync();
  }
  function inspect(button) {
    var handle = instances.get(button);
    if (!handle) return null;
    return {
      variant: handle.options.variant,
      size: handle.options.variant === 'text' ? 'default' : handle.options.size,
      presentation: handle.options.presentation,
      revealTarget: handle.options.revealTarget,
      revealed: !!handle.reveal && button.getAttribute('data-gaip-ai-hook-revealed') === 'true',
      label: handle.created ? handle.label.textContent : button.textContent.trim(),
      disabled: button.disabled || button.matches(':disabled') || button.getAttribute('aria-disabled') === 'true',
      expanded: button.getAttribute('aria-expanded') === 'true',
      ariaLabel: button.getAttribute('aria-label'),
      title: button.getAttribute('title'),
      enhanced: !handle.created
    };
  }
  function update(button, options) {
    buttonNode(button);
    var handle = instances.get(button);
    if (!handle) return enhance(button, options);
    options = options || {};
    var next = normalize(handle.options, options);
    handle.options = next;
    write(handle, 'data-gaip-ai-hook-variant', next.variant);
    write(handle, 'data-gaip-ai-hook-size', next.size);
    if (value(options, 'disabled')) write(handle, 'disabled', options.disabled ? '' : null);
    if (value(options, 'expanded')) write(handle, 'aria-expanded', options.expanded == null ? null : !!options.expanded);
    if (value(options, 'ariaLabel')) write(handle, 'aria-label', options.ariaLabel == null ? null : String(options.ariaLabel));
    if (value(options, 'title')) write(handle, 'title', options.title == null ? null : String(options.title));
    // The host owns enhanced children. A React render may replace their text at any time.
    if (handle.created && value(options, 'label')) handle.label.textContent = options.label == null ? '' : String(options.label);
    updateReveal(handle);
    return button;
  }
  function enhance(button, options) {
    buttonNode(button);
    if (instances.has(button)) return update(button, options);
    options = options || {};
    var normalized = normalize({variant:'button',size:'default',presentation:'default',revealTarget:null,onPress:null}, options);
    var handle = {button:button, options:normalized, created:false, label:null, owned:new Map(), hadClass:button.classList.contains('gaip-ai-hook')};
    function onClick(event) {
      if (button.matches(':disabled') || button.getAttribute('aria-disabled') === 'true' || button.hidden) {
        event.preventDefault(); event.stopImmediatePropagation(); return;
      }
      if (handle.options.onPress) handle.options.onPress(event, button, inspect(button));
    }
    handle.onClick = onClick;
    instances.set(button, handle);
    button.classList.add('gaip-ai-hook');
    button.addEventListener('click', onClick, true);
    return update(button, options);
  }
  function create(options) {
    options = options || {};
    // Validate before allocating or mutating a consumer node.
    normalize({variant:'button',size:'default',presentation:'default',revealTarget:null,onPress:null}, options);
    var button = document.createElement('button'); button.type = 'button';
    var icon = document.createElement('span'); icon.className = 'gaip-ai-hook__icon'; icon.setAttribute('aria-hidden', 'true');
    var label = document.createElement('span'); label.className = 'gaip-ai-hook__label';
    label.textContent = value(options, 'label') ? String(options.label == null ? '' : options.label) : '问 AI';
    button.append(icon, label);
    enhance(button, options);
    var handle = instances.get(button); handle.created = true; handle.label = label;
    return button;
  }
  function destroy(button) {
    var recommendation = recommendations.get(button);
    if (recommendation) recommendation.controller.destroy();
    var handle = instances.get(button);
    if (!handle) return;
    stopReveal(handle);
    button.removeEventListener('click', handle.onClick, true);
    if (!handle.hadClass) button.classList.remove('gaip-ai-hook');
    handle.owned.forEach(function (entry, name) {
      // Preserve a value changed after enhancement by the business owner.
      if (button.getAttribute(name) !== entry.current) return;
      if (entry.before == null) button.removeAttribute(name); else button.setAttribute(name, entry.before);
    });
    instances.delete(button);
  }
  function recommendationOptions(previous, options) {
    var next = Object.assign({}, previous, options || {});
    if (typeof next.getContent !== 'function') throw new TypeError('AI hook getContent must be a function');
    if (typeof next.onSelect !== 'function') throw new TypeError('AI hook onSelect must be a function');
    if (next.onClose != null && typeof next.onClose !== 'function') throw new TypeError('AI hook onClose must be a function');
    if (Array.isArray(next.loadingNewsTitles)) {
      next.loadingNewsTitles = next.loadingNewsTitles
        .filter(function (title) { return typeof title === 'string' && title.trim(); })
        .map(function (title) { return title.trim(); });
    }
    if (next.minLoadingMs === undefined) next.minLoadingMs = 0;
    if (typeof next.minLoadingMs !== 'number' || !Number.isFinite(next.minLoadingMs) || next.minLoadingMs < 0) {
      throw new TypeError('AI hook minLoadingMs must be a non-negative finite number');
    }
    return next;
  }
  function recommendationContent(content) {
    if (!content || typeof content.title !== 'string' || !content.title.trim() || !Array.isArray(content.questions) ||
        content.questions.length < 1 || content.questions.length > 5 ||
        content.questions.some(function (question) { return typeof question !== 'string' || !question.trim(); })) return null;
    return {title:content.title.trim(), questions:content.questions.map(function (question) { return question.trim(); })};
  }
  function node(tag, className, text) {
    var result = document.createElement(tag);
    if (className) result.className = className;
    if (text != null) result.textContent = text;
    return result;
  }
  function createLoadingArtwork(artwork) {
    if (!artwork || typeof artwork.stillSrc !== 'string' || !artwork.stillSrc.trim()) return null;
    var picture = node('picture', 'gaip-ai-hook-popover__cat-artwork');
    picture.setAttribute('aria-hidden', 'true');
    var animated = typeof artwork.animatedSrc === 'string' && artwork.animatedSrc.trim();
    if (animated) {
      var still = node('source');
      still.media = '(prefers-reduced-motion: reduce)';
      still.srcset = artwork.stillSrc;
      picture.appendChild(still);
    }
    var image = node('img');
    image.alt = '';
    image.addEventListener('error', function () { picture.hidden = true; }, {once:true});
    picture.appendChild(image);
    image.src = animated || artwork.stillSrc;
    return picture;
  }
  function recommendationArrow(id) {
    // Same geometry, transform and gradient as the Agent welcome suggest-arrow.svg.
    var ns = 'http://www.w3.org/2000/svg';
    function svgNode(tag, attributes) {
      var element = document.createElementNS(ns, tag);
      Object.keys(attributes).forEach(function (name) { element.setAttribute(name, attributes[name]); });
      return element;
    }
    var svg = svgNode('svg', {viewBox:'0 0 16 16', width:'16', height:'16', 'aria-hidden':'true', focusable:'false'});
    svg.classList.add('gaip-ai-hook-popover__arrow');
    var defs = svgNode('defs', {});
    var gradient = svgNode('linearGradient', {id:id, x1:'100%', y1:'50%', x2:'-36.8471954%', y2:'50%'});
    gradient.append(svgNode('stop', {'stop-color':'#FBB08E', offset:'0%'}), svgNode('stop', {'stop-color':'#004B75', offset:'100%'}));
    defs.appendChild(gradient);
    var arrow = svgNode('polygon', {fill:'url(#' + id + ')', transform:'translate(8, 8) rotate(-45) translate(-8, -8)',
      points:'8.51605905 2.60808418 13.9217927 7.99566219 8.52553905 13.3919158 7.71239664 12.5787734 11.723706 8.56746407 2.07820732 8.56748723 2.07820732 7.42376768 11.723706 7.42345891 7.70419134 3.41683871'});
    svg.append(defs, arrow);
    return svg;
  }
  function stopRecommendationExpansion(entry) {
    if (!entry.expansion) return;
    entry.expansion.cancel();
    entry.expansion = null;
  }
  function positionRecommendation(entry, button, waiting) {
    stopRecommendationExpansion(entry);
    var rect = button.getBoundingClientRect();
    var viewport = entry.viewport;
    var frame = viewport.getBoundingClientRect();
    var margin = 12;
    var leftLimit = Math.max(0, -frame.left) + margin;
    var topLimit = Math.max(0, -frame.top) + margin;
    var right = Math.min(frame.width || window.innerWidth, window.innerWidth - frame.left) - margin;
    var bottom = Math.min(frame.height || window.innerHeight, window.innerHeight - frame.top) - margin;
    var panel = entry.panel;
    var width = Math.min(entry.maxWidth, Math.max(0, right - leftLimit));
    panel.style.width = width + 'px';

    // Keep the card at its intrinsic height; only the viewport scrolls when the full card cannot fit.
    var height = panel.getBoundingClientRect().height;
    var maxTop = bottom - height;
    var overflow = maxTop < topLimit;
    var wasOverflow = viewport.hasAttribute('data-overflow');
    viewport.toggleAttribute('data-overflow', overflow);
    if (overflow && viewport.clientWidth > 0) {
      right = Math.min(right, viewport.clientWidth - margin);
      width = Math.min(width, Math.max(0, right - leftLimit));
      panel.style.width = width + 'px';
    }

    var top = topLimit;
    if (overflow) {
      // Keep the visible opening position when the result needs to scroll as a whole.
      var previousTop = waiting ? waiting.top - frame.top : wasOverflow ? parseFloat(panel.style.top) : topLimit;
      top = Math.min(Math.max(topLimit, previousTop), Math.max(topLimit, bottom - 48));
    } else {
      var below = rect.bottom + 8 - frame.top;
      var above = rect.top - height - 8 - frame.top;
      var preferAbove = entry.preferAbove === true;
      top = preferAbove ? above : below;
      if (waiting) top = (preferAbove ? waiting.bottom - height : waiting.top) - frame.top;
      if (!waiting && entry.preferAbove === null && (below < topLimit || below > maxTop) &&
          above >= topLimit && above <= maxTop) {
        preferAbove = true;
        top = above;
      }
      // Once open, results expand from the same edge and only shift to fit the viewport.
      top = Math.min(Math.max(topLimit, top), maxTop);
      entry.preferAbove = preferAbove;
    }
    panel.style.left = Math.min(Math.max(leftLimit, rect.left - frame.left), Math.max(leftLimit, right - width)) + 'px';
    panel.style.top = top + 'px';
  }
  function animateRecommendationExpansion(entry, waiting) {
    var panel = entry.panel;
    if (!waiting || entry.viewport.hasAttribute('data-overflow') || typeof panel.animate !== 'function' ||
        (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    var ready = panel.getBoundingClientRect();
    var moved = Math.abs(ready.top - waiting.top) > .5;
    if (!moved && (!entry.expandLoadingPanel || ready.height <= waiting.height)) return;
    var origin = entry.viewport.getBoundingClientRect().top;
    entry.expansion = panel.animate([
      {height:waiting.height + 'px', top:(waiting.top - origin) + 'px'},
      {height:ready.height + 'px', top:(ready.top - origin) + 'px'}
    ], {duration:180, easing:'ease-out'});
    entry.expansion.onfinish = function () { entry.expansion = null; };
  }
  function attach(button, options) {
    buttonNode(button);
    var existing = recommendations.get(button);
    if (existing) return existing.controller.update(options);
    var settings = recommendationOptions({}, options);
    var handle = {button:button, options:settings, entry:null, destroyed:false, owned:new Map()};
    var failureMessage = '暂未发送，请稍后重试。';
    var loadingMessage = '正在加载推荐问题…';
    var loadFailureMessage = '推荐问题加载失败，请关闭后重试。';
    function ownAttribute(name, value) { write(handle, name, value); }
    function unavailable() {
      if (handle.destroyed || button.matches(':disabled') || button.getAttribute('aria-disabled') === 'true' || !button.isConnected) return true;
      var ancestor = button;
      while (ancestor) {
        if (ancestor.hidden || ancestor.hasAttribute('inert') || ancestor.getAttribute('aria-hidden') === 'true' ||
            (ancestor.tagName.toLowerCase() === 'dialog' && !ancestor.open)) return true;
        var style = window.getComputedStyle(ancestor);
        if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return true;
        ancestor = ancestor.parentElement;
      }
      return false;
    }
    function inspectRecommendation() {
      var entry = handle.entry;
      return {open:!!entry, loading:!!(entry && entry.loading), pending:!!(entry && entry.pending), error:entry ? entry.error : '',
        title:entry && entry.content ? entry.content.title : null, questions:entry && entry.content ? entry.content.questions.slice() : []};
    }
    function stopLoadingFeedback(entry) {
      window.clearTimeout(entry.loadingTimer);
      window.clearTimeout(entry.tipTimer);
      entry.shimmerTimers.forEach(function (timer) { window.clearTimeout(timer); });
      entry.shimmerTimers.length = 0;
      if (entry.loadingOrb) {
        entry.loadingOrb.destroy();
        entry.loadingOrb = null;
      }
      if (entry.loadingArtwork) {
        entry.loadingArtwork.remove();
        entry.loadingArtwork = null;
      }
    }
    function close(restoreFocus) {
      var entry = handle.entry;
      if (!entry) return false;
      handle.entry = null;
      entry.closed = true;
      stopRecommendationExpansion(entry);
      stopLoadingFeedback(entry);
      document.removeEventListener('pointerdown', entry.onOutside, true);
      document.removeEventListener('keydown', entry.onKeyDown, true);
      document.removeEventListener('scroll', entry.onMove, true);
      window.removeEventListener('resize', entry.onMove);
      entry.observer.disconnect();
      if (entry.hostDialog) entry.hostDialog.removeEventListener('close', entry.onHostClose);
      if (entry.topLayer) { try { entry.viewport.hidePopover(); } catch (_) {} }
      entry.viewport.remove();
      ownAttribute('aria-expanded', 'false');
      ownAttribute('aria-controls', null);
      if (activeRecommendation === handle) activeRecommendation = null;
      if (restoreFocus && !unavailable()) button.focus({preventScroll:true});
      if (handle.options.onClose) {
        // Consumer notification must never retain a closed panel or prevent disposal.
        try { handle.options.onClose(); } catch (_) {}
      }
      return true;
    }
    function select(entry, text) {
      if (entry.closed || entry.loading || entry.pending) return;
      entry.pending = true; entry.error = '';
      entry.panel.setAttribute('aria-busy', 'true');
      entry.status.textContent = '正在发送…'; entry.status.hidden = false;
      entry.status.removeAttribute('data-state');
      // Preserve keyboard focus while sending; the pending guard above blocks repeat activation.
      entry.buttons.forEach(function (question) { question.setAttribute('aria-disabled', 'true'); });
      positionRecommendation(entry, button);
      Promise.resolve().then(function () {
        if (entry.closed) return null;
        return handle.options.onSelect(text);
      }).then(function (result) {
        if (entry.closed) return;
        if (result && result.ok === true) { close(false); return; }
        entry.error = result && typeof result.message === 'string' && result.message.trim() ? result.message : failureMessage;
      }).catch(function () {
        if (!entry.closed) entry.error = failureMessage;
      }).finally(function () {
        if (entry.closed) return;
        entry.pending = false; entry.panel.removeAttribute('aria-busy');
        entry.buttons.forEach(function (question) { question.removeAttribute('aria-disabled'); });
        entry.status.textContent = entry.error;
        entry.status.hidden = !entry.error;
        if (entry.error) entry.status.setAttribute('data-state', 'error');
        positionRecommendation(entry, button);
      });
    }
    function open() {
      if (unavailable()) return false;
      if (handle.entry) return true;
      if (activeRecommendation) activeRecommendation.controller.close(false);
      var rawContent, content, asynchronous;
      try {
        rawContent = handle.options.getContent();
        asynchronous = !!rawContent && typeof rawContent.then === 'function';
        if (!asynchronous) content = recommendationContent(rawContent);
      } catch (_) { return false; }
      // Preserve the immediate synchronous contract unless a loading interval was requested.
      if (!asynchronous && !content) return false;
      var presentation = handle.options.loadingPresentation;
      var useAgent = presentation === 'agent';
      var useCat = presentation === 'cat';
      var useQuestionRow = useCat && handle.options.loadingStatusAppearance === 'question-row';
      var newsTitles = handle.options.loadingNewsTitles;
      var useNews = useQuestionRow && handle.options.showLoadingTips !== false &&
        Array.isArray(newsTitles) && newsTitles.length > 0;
      var useTypingTips = useQuestionRow && (useNews || handle.options.loadingTipsPresentation === 'typing');
      var typedMessages = useNews ? newsTitles : typedLoadingTips;
      var useFeedback = useAgent || useCat || presentation === 'progress';
      var minLoadingMs = useFeedback ? 0 : handle.options.minLoadingMs;
      var loading = asynchronous || minLoadingMs > 0;
      var viewport = node('div', 'gaip-ai-hook-popover-viewport');
      var panel = node('section', 'gaip-ai-hook-popover');
      viewport.appendChild(panel);
      var id = 'gaip-ai-hook-popover-' + (++recommendationSequence);
      var heading = node('h3', 'gaip-ai-hook-popover__title');
      var list = node('div', 'gaip-ai-hook-popover__questions');
      var status = node('p', 'gaip-ai-hook-popover__status');
      var closeButton = node('button', 'gaip-ai-hook-popover__close', '×');
      var loadingFeedback = useFeedback && loading ? node('div', 'gaip-ai-hook-popover__loading-feedback') : null;
      var tipWindow = loadingFeedback && handle.options.showLoadingTips !== false
        ? node('div', 'gaip-ai-hook-popover__loading-tips') : null;
      var entry = {viewport:viewport, panel:panel, content:null, buttons:[], status:status, loading:loading, loadingTimer:null, tipTimer:null,
        shimmerTimers:[], loadingOrb:null, loadingArtwork:null, pending:false, error:'', closed:false, topLayer:false, preferAbove:null,
        maxWidth:useTypingTips ? 448 : 352, expandLoadingPanel:handle.options.expandLoadingPanel === true, expansion:null};
      panel.id = id; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'false');
      panel.setAttribute('aria-labelledby', id + '-title');
      heading.id = id + '-title';
      closeButton.type = 'button'; closeButton.setAttribute('aria-label', '关闭推荐问题');
      status.hidden = true; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite'); status.setAttribute('aria-atomic', 'true');
      panel.append(heading, closeButton, list, status);
      var orbCanvas = null, loadingStatusRow = null;
      if (loadingFeedback) {
        panel.setAttribute('data-loading-presentation', presentation);
        if (useAgent || useCat) {
          loadingStatusRow = node('div', 'gaip-ai-hook-popover__loading-status-row');
          loadingFeedback.appendChild(loadingStatusRow);
          if (useAgent) {
            orbCanvas = node('canvas', 'gaip-ai-hook-popover__agent-dots');
            orbCanvas.setAttribute('aria-hidden', 'true');
            loadingStatusRow.appendChild(orbCanvas);
          }
        } else {
          var track = node('div', 'gaip-ai-hook-popover__progress');
          track.setAttribute('aria-hidden', 'true');
          loadingFeedback.appendChild(track);
        }
        if (tipWindow) {
          tipWindow.setAttribute('aria-live', 'off');
          if (useTypingTips) {
            if (!useNews) panel.setAttribute('data-loading-tips-presentation', 'typing');
            tipWindow.classList.add('gaip-ai-hook-popover__loading-tips--typing');
          }
          loadingFeedback.appendChild(tipWindow);
        }
      }
      function mountLoadingOrb() {
        if (!orbCanvas || entry.closed) return;
        var orbs = window.__GAIP_THINKING_ORBS__;
        orbCanvas.hidden = false;
        entry.loadingOrb = orbs ? orbs.mount(orbCanvas, {
          variant:'planning',
          onUnavailable:function () { orbCanvas.hidden = true; }
        }) : null;
        if (!entry.loadingOrb) orbCanvas.hidden = true;
      }
      function playStatusShimmer() {
        if (entry.closed || !entry.loading ||
            (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)').matches)) return;
        status.classList.add('is-shimmering');
      }
      function stopStatusShimmer() {
        status.classList.remove('is-shimmering');
      }
      function finishLoadingState() {
        stopLoadingFeedback(entry);
        stopStatusShimmer();
        if (useQuestionRow) status.classList.remove('gaip-ai-hook-popover__status--question-row');
        entry.loading = false;
        panel.removeAttribute('aria-busy'); panel.removeAttribute('data-loading');
        if (useNews) panel.removeAttribute('data-loading-tips-presentation');
        list.removeAttribute('aria-busy');
        heading.removeAttribute('aria-label');
        if (loadingFeedback) {
          loadingFeedback.remove();
          panel.appendChild(status);
        }
      }
      function showQuestions(nextContent, restoreQuestionFocus) {
        if (entry.closed || (handle.entry && handle.entry !== entry)) return;
        var hadPanelFocus = panel.contains(document.activeElement);
        var waiting = loadingFeedback && !viewport.hasAttribute('data-overflow') ? panel.getBoundingClientRect() : null;
        finishLoadingState();
        entry.content = nextContent;
        heading.textContent = nextContent.title; heading.title = nextContent.title;
        list.replaceChildren();
        nextContent.questions.forEach(function (text, index) {
          var question = node('button', 'gaip-ai-hook-popover__question');
          question.type = 'button';
          var icon = node('span', 'gaip-ai-hook-popover__icon');
          icon.setAttribute('aria-hidden', 'true');
          question.append(icon, node('span', 'gaip-ai-hook-popover__question-label', text), recommendationArrow(id + '-arrow-' + index));
          question.addEventListener('click', function (event) { event.stopPropagation(); select(entry, text); });
          entry.buttons.push(question); list.appendChild(question);
        });
        status.textContent = ''; status.hidden = true; status.removeAttribute('data-state');
        if (loadingFeedback) list.classList.add('is-entering');
        if (handle.entry === entry) {
          positionRecommendation(entry, button, waiting);
          animateRecommendationExpansion(entry, waiting);
          if (restoreQuestionFocus && hadPanelFocus) entry.buttons[0].focus({preventScroll:true});
        }
      }
      function showLoadError() {
        if (entry.closed || handle.entry !== entry) return;
        finishLoadingState();
        entry.error = loadingFeedback ? '推荐问题暂时加载失败。' : loadFailureMessage;
        list.replaceChildren();
        status.textContent = entry.error; status.hidden = false; status.setAttribute('data-state', 'error');
        if (loadingFeedback) {
          var retry = node('button', 'gaip-ai-hook-popover__retry', '重试');
          retry.type = 'button';
          retry.addEventListener('click', function (event) {
            event.stopPropagation();
            if (entry.closed || entry.loading || unavailable()) return;
            retry.remove();
            showLoading();
            closeButton.focus({preventScroll:true});
            positionRecommendation(entry, button);
            mountLoadingOrb();
            Promise.resolve().then(function () {
              if (entry.closed) return null;
              return handle.options.getContent();
            }).then(function (value) {
              if (entry.closed) return;
              var nextContent = recommendationContent(value);
              if (nextContent) showQuestions(nextContent, true);
              else showLoadError();
            }).catch(showLoadError);
          });
          panel.appendChild(retry);
        } else heading.textContent = '推荐问题';
        positionRecommendation(entry, button);
      }
      function startTypingTips() {
        var label = node('span', 'gaip-ai-hook-popover__loading-tip-label', useNews ? 'News: ' : 'Tips:');
        var body = node('span', 'gaip-ai-hook-popover__loading-tip-typed');
        var accessible = node('span', 'gaip-ai-hook-popover__loading-tip-accessible');
        body.setAttribute('aria-hidden', 'true');
        tipWindow.replaceChildren(label, body, accessible);
        if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          body.textContent = accessible.textContent = typedMessages[0];
          return;
        }
        var tipIndex = 0;
        var startsAt = window.performance.now();
        var rotates = typedMessages.length > 1 && handle.options.rotateLoadingTips !== false;
        function schedule(callback, deadline) {
          entry.tipTimer = window.setTimeout(callback, Math.max(0, Math.ceil(deadline - window.performance.now())));
        }
        function showTip() {
          // Keep the cadence when backgrounding or slow frames delay a timer.
          if (rotates) {
            var missed = Math.floor((window.performance.now() - startsAt) / loadingTipIntervalMs);
            if (missed > 0) {
              startsAt += missed * loadingTipIntervalMs;
              tipIndex = (tipIndex + missed) % typedMessages.length;
            }
          }
          var message = typedMessages[tipIndex];
          var characters = Array.from(message);
          body.classList.remove('is-fading');
          accessible.textContent = message;

          function typeCharacter() {
            var elapsed = Math.max(0, window.performance.now() - startsAt);
            var position = Math.min(characters.length, Math.floor(characters.length * elapsed / loadingTipTypingMs));
            body.textContent = characters.slice(0, position).join('');
            if (position < characters.length) {
              var next = Math.ceil(loadingTipTypingMs * (position + 1) / characters.length);
              schedule(typeCharacter, startsAt + next);
              return;
            }
            if (rotates) schedule(fadeTip, startsAt + loadingTipIntervalMs - loadingTipFadeMs);
          }
          function fadeTip() {
            body.classList.add('is-fading');
            tipIndex = (tipIndex + 1) % typedMessages.length;
            startsAt += loadingTipIntervalMs;
            schedule(showTip, startsAt);
          }
          typeCharacter();
        }
        showTip();
      }
      function startTips() {
        if (useTypingTips) {
          startTypingTips();
          return;
        }
        var tipIndex = 0;
        var currentTip = node('span', 'gaip-ai-hook-popover__loading-tip', loadingTips[tipIndex]);
        tipWindow.replaceChildren(currentTip);
        if (handle.options.rotateLoadingTips === false) return;
        function advanceTip() {
          tipIndex = (tipIndex + 1) % loadingTips.length;
          var nextTip = node('span', 'gaip-ai-hook-popover__loading-tip is-entering', loadingTips[tipIndex]);
          currentTip.className = 'gaip-ai-hook-popover__loading-tip is-leaving';
          currentTip.setAttribute('aria-hidden', 'true');
          tipWindow.replaceChildren(currentTip, nextTip);
          currentTip = nextTip;
          entry.tipTimer = window.setTimeout(advanceTip, loadingTipIntervalMs);
        }
        entry.tipTimer = window.setTimeout(advanceTip, loadingTipIntervalMs);
      }
      function showLoading() {
        entry.loading = true;
        entry.error = '';
        panel.setAttribute('data-loading', 'true');
        if (useNews) panel.setAttribute('data-loading-tips-presentation', 'news');
        if (loadingFeedback) {
          list.setAttribute('aria-busy', 'true');
          var loadingTitle = handle.options.loadingTitle;
          heading.textContent = typeof loadingTitle === 'string' && loadingTitle.trim() ? loadingTitle.trim() : '推荐问题';
          heading.title = heading.textContent;
          if (loadingStatusRow) loadingStatusRow.appendChild(status);
          else loadingFeedback.prepend(status);
          if (useCat) {
            entry.loadingArtwork = createLoadingArtwork(handle.options.loadingArtwork);
            if (entry.loadingArtwork) loadingStatusRow.prepend(entry.loadingArtwork);
          }
          panel.appendChild(loadingFeedback);
          if (tipWindow) startTips();
        } else {
          panel.setAttribute('aria-busy', 'true');
          heading.setAttribute('aria-label', loadingMessage);
          var titleSkeleton = node('span', 'gaip-ai-hook-popover__skeleton gaip-ai-hook-popover__skeleton-title');
          titleSkeleton.setAttribute('aria-hidden', 'true'); heading.appendChild(titleSkeleton);
          for (var skeletonIndex = 0; skeletonIndex < 3; skeletonIndex += 1) {
            var skeleton = node('div', 'gaip-ai-hook-popover__skeleton-row');
            skeleton.setAttribute('aria-hidden', 'true');
            skeleton.appendChild(node('span', 'gaip-ai-hook-popover__skeleton gaip-ai-hook-popover__skeleton-line'));
            list.appendChild(skeleton);
          }
        }
        if (useCat) {
          if (useQuestionRow) status.classList.add('gaip-ai-hook-popover__status--question-row');
          var sparkle = node('span', 'gaip-ai-hook-popover__icon');
          sparkle.setAttribute('aria-hidden', 'true');
          var catStatusText = node('span', 'gaip-ai-hook-popover__cat-status-text');
          catStatusText.append(
            node('span', 'gaip-ai-hook-popover__cat-status-prefix', '正在准备'),
            node('span', 'gaip-ai-hook-popover__cat-status-suffix', useNews ? '推荐问题…' : '推荐问题')
          );
          status.replaceChildren(sparkle, catStatusText);
        } else status.textContent = loadingFeedback ? '还在准备推荐问题' : loadingMessage;
        status.hidden = false; status.setAttribute('data-state', 'loading');
      }
      if (loading) {
        showLoading();
        if (useAgent) {
          status.addEventListener('animationend', stopStatusShimmer);
          status.addEventListener('animationcancel', stopStatusShimmer);
          playStatusShimmer();
          entry.shimmerTimers = loadingShimmerRepeatMs.map(function (delay) {
            return window.setTimeout(playStatusShimmer, delay);
          });
        }
      } else showQuestions(content, false);
      entry.topLayer = typeof viewport.showPopover === 'function';
      if (entry.topLayer) viewport.setAttribute('popover', 'manual');
      (button.closest('dialog') || document.body).appendChild(viewport);
      if (entry.topLayer) {
        try { viewport.showPopover(); }
        catch (_) { entry.topLayer = false; viewport.removeAttribute('popover'); }
      }
      handle.entry = entry; activeRecommendation = handle;
      ownAttribute('aria-haspopup', 'dialog'); ownAttribute('aria-expanded', 'true'); ownAttribute('aria-controls', id);
      entry.onOutside = function (event) {
        if (event.target !== viewport && !panel.contains(event.target) && !button.contains(event.target)) close(true);
      };
      entry.onKeyDown = function (event) {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); }
      };
      entry.onMove = function (event) {
        if (unavailable()) { close(false); return; }
        if (event.target === viewport) return;
        entry.preferAbove = null;
        positionRecommendation(entry, button);
      };
      entry.observer = new MutationObserver(function (changes) {
        var relevant = changes.some(function (change) {
          return change.type === 'childList' || change.target === button || change.target.contains(button);
        });
        if (relevant && unavailable()) close(false);
      });
      entry.hostDialog = button.closest('dialog');
      entry.onHostClose = function () { close(false); };
      if (entry.hostDialog) entry.hostDialog.addEventListener('close', entry.onHostClose);
      closeButton.addEventListener('click', function (event) { event.stopPropagation(); close(true); });
      document.addEventListener('pointerdown', entry.onOutside, true);
      document.addEventListener('keydown', entry.onKeyDown, true);
      document.addEventListener('scroll', entry.onMove, true); window.addEventListener('resize', entry.onMove);
      entry.observer.observe(document.body, {childList:true, subtree:true, attributes:true, attributeFilter:['disabled','aria-disabled','hidden','aria-hidden','inert','open','style','class']});
      positionRecommendation(entry, button);
      if (loading) {
        closeButton.focus({preventScroll:true});
        mountLoadingOrb();
        var delaySatisfied = minLoadingMs === 0;
        var resolvedContent = content || null;
        function finishLoading() {
          if (entry.closed || handle.entry !== entry || !delaySatisfied || !resolvedContent) return;
          showQuestions(resolvedContent, true);
        }
        if (!delaySatisfied) entry.loadingTimer = window.setTimeout(function () {
          entry.loadingTimer = null; delaySatisfied = true; finishLoading();
        }, minLoadingMs);
        if (asynchronous) Promise.resolve(rawContent).then(function (value) {
          if (entry.closed || handle.entry !== entry) return;
          resolvedContent = recommendationContent(value);
          if (!resolvedContent) { showLoadError(); return; }
          finishLoading();
        }).catch(showLoadError);
        finishLoading();
      } else entry.buttons[0].focus({preventScroll:true});
      return true;
    }
    function toggle() { return handle.entry ? close(true) : open(); }
    function onClick(event) { event.preventDefault(); event.stopPropagation(); if (!unavailable()) toggle(); }
    var controller = {
      open:open, toggle:toggle, close:close,
      update:function (next) {
        if (!handle.destroyed) {
          var updated = recommendationOptions(handle.options, next);
          // A visible question list and its selection callback must share one context snapshot.
          close(false);
          handle.options = updated;
        }
        return controller;
      },
      inspect:inspectRecommendation,
      destroy:function () {
        if (handle.destroyed) return;
        handle.destroyed = true;
        try { close(false); }
        finally {
          button.removeEventListener('click', onClick);
          handle.owned.forEach(function (entry, name) {
            if (button.getAttribute(name) !== entry.current) return;
            if (entry.before == null) button.removeAttribute(name); else button.setAttribute(name, entry.before);
          });
          recommendations.delete(button);
          syncButtonReveal(button);
        }
      }
    };
    handle.controller = controller;
    recommendations.set(button, handle); button.addEventListener('click', onClick);
    return controller;
  }
  window.__GAIP_AI_HOOK__ = {create:create, enhance:enhance, update:update, destroy:destroy, inspect:inspect, attach:attach};
}());
