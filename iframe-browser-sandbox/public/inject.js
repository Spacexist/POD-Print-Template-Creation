(function() {
    // Get the target origin passed by server.js
    const script = document.currentScript;
    const targetOrigin = script ? script.getAttribute('data-target-origin') : window.location.origin;

    // Helper: Forward console logs to parent shell
    function forwardLog(msg, type = 'iframe-info') {
        if (window.parent && typeof window.parent.handleProxyConsoleLog === 'function') {
            window.parent.handleProxyConsoleLog(msg, type);
        } else {
            window.parent.postMessage({
                type: 'CONSOLE_LOG',
                text: msg,
                logType: type
            }, '*');
        }
    }

    // Intercept standard console.log
    const originalLog = console.log;
    console.log = function(...args) {
        const text = args.map(a => typeof a === 'object' ? JSON.stringify(a) : a).join(' ');
        originalLog.apply(console, args);
        forwardLog(text, 'iframe-console');
    };

    // Helper: converts any relative/absolute URL to proxy-safe URL
    function toProxyUrl(url) {
        if (!url) return url;
        if (url.startsWith('data:') || url.startsWith('javascript:') || url.startsWith('/proxy') || url.startsWith('http://localhost') || url.startsWith('https://localhost')) {
            return url;
        }
        try {
            const absoluteUrl = new URL(url, targetOrigin).href;
            return `/proxy-resource?url=${encodeURIComponent(absoluteUrl)}`;
        } catch (e) {
            return url;
        }
    }

    // Helper: Extracts the actual target URL from a proxied URL, or resolves it against targetOrigin
    function extractTargetUrl(href) {
        if (!href) return '';
        try {
            const urlObj = new URL(href, window.location.origin);
            if (urlObj.pathname === '/proxy' || urlObj.pathname === '/proxy-resource') {
                const nestedUrl = urlObj.searchParams.get('url');
                if (nestedUrl) return nestedUrl;
            }
        } catch (e) {}
        
        try {
            return new URL(href, targetOrigin).href;
        } catch (e) {
            return href;
        }
    }

    // 1. Monkeypatch Fetch API to support 5-stage logging
    if (window.fetch) {
        const originalFetch = window.fetch;
        window.fetch = function(input, init) {
            let url = typeof input === 'string' ? input : (input instanceof Request ? input.url : '');
            let rawUrl = url;
            try {
                rawUrl = new URL(url, targetOrigin).href;
            } catch (e) {}

            // Log Stage 1: Request initiated
            if (window.parent && typeof window.parent.handleProxyStageLog === 'function') {
                window.parent.handleProxyStageLog(1, `[1. request代理] (Fetch) 发起数据请求: ${rawUrl}`);
            }

            const proxyUrl = toProxyUrl(url);
            if (typeof input === 'string') {
                input = proxyUrl;
            } else if (input instanceof Request) {
                input = new Request(proxyUrl, input);
            }

            return originalFetch(input, init).then(response => {
                const hasStage2 = response.headers.get('X-Proxy-Stage-2');
                const stage2Info = response.headers.get('X-Proxy-Stage-2-Info') || '数据包已解析';

                if (window.parent && typeof window.parent.handleProxyStageLog === 'function') {
                    if (hasStage2) {
                        window.parent.handleProxyStageLog(2, `[2. 代理完成解析] (Fetch) ${stage2Info}`);
                        window.parent.handleProxyStageLog(3, `[3. 代理发送] (Fetch) 代理完成重写并下发`);
                    }
                    window.parent.handleProxyStageLog(4, `[4. 收到response] (Fetch) 收到数据响应 (Status: ${response.status})`);
                    
                    // Log Stage 5 after the call finishes resolving
                    setTimeout(() => {
                        window.parent.handleProxyStageLog(5, `[5. 渲染iframe] (Fetch) 页面数据渲染就绪: ${rawUrl}`);
                    }, 0);
                }
                return response;
            });
        };
    }

    // 2. Monkeypatch XMLHttpRequest to support 5-stage logging
    const originalOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function(method, url, ...args) {
        this._rawUrl = url;
        try {
            this._rawUrl = new URL(url, targetOrigin).href;
        } catch (e) {}
        this._method = method;
        return originalOpen.call(this, method, toProxyUrl(url), ...args);
    };

    const originalSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function(body) {
        const rawUrl = this._rawUrl || 'unknown';
        const method = this._method || 'GET';

        // Log Stage 1
        if (window.parent && typeof window.parent.handleProxyStageLog === 'function') {
            window.parent.handleProxyStageLog(1, `[1. request代理] (XHR) 发起 ${method} 请求: ${rawUrl}`);
        }

        this.addEventListener('readystatechange', () => {
            if (this.readyState === 4) { // Completed
                try {
                    const hasStage2 = this.getResponseHeader('X-Proxy-Stage-2');
                    const stage2Info = this.getResponseHeader('X-Proxy-Stage-2-Info') || '数据已载入';

                    if (window.parent && typeof window.parent.handleProxyStageLog === 'function') {
                        if (hasStage2) {
                            window.parent.handleProxyStageLog(2, `[2. 代理完成解析] (XHR) ${stage2Info}`);
                            window.parent.handleProxyStageLog(3, `[3. 代理发送] (XHR) 响应中转完毕`);
                        }
                        window.parent.handleProxyStageLog(4, `[4. 收到response] (XHR) 接收到状态: ${this.status}`);
                        
                        setTimeout(() => {
                            window.parent.handleProxyStageLog(5, `[5. 渲染iframe] (XHR) 写入 DOM 刷新就绪: ${rawUrl}`);
                        }, 0);
                    }
                } catch (e) {}
            }
        });

        return originalSend.call(this, body);
    };

    // 3. Intercept window.open
    const originalOpenWindow = window.open;
    window.open = function(url, target, features) {
        try {
            const absoluteUrl = extractTargetUrl(url);
            forwardLog(`[Window Open] Intercepted window.open request to: ${absoluteUrl}`, 'iframe-nav');
            
            // Notify parent window to navigate
            if (window.parent && typeof window.parent.handleProxyNavigate === 'function') {
                window.parent.handleProxyNavigate(absoluteUrl);
            } else {
                window.parent.postMessage({
                    type: 'NAVIGATE',
                    url: absoluteUrl
                }, '*');
            }
            return null; // Prevent opening a new tab/window
        } catch (e) {
            return originalOpenWindow.call(window, url, target, features);
        }
    };

    // 4. Intercept clicks on links
    document.addEventListener('click', function(e) {
        const anchor = e.target.closest('a');
        if (anchor) {
            const href = anchor.getAttribute('href');
            if (href && !href.startsWith('javascript:') && !href.startsWith('#')) {
                e.preventDefault();
                try {
                    const absoluteUrl = extractTargetUrl(href);
                    forwardLog(`[Link Click] Intercepted anchor click: ${href} -> Target: ${absoluteUrl}`, 'iframe-nav');
                    if (window.parent && typeof window.parent.handleProxyNavigate === 'function') {
                        window.parent.handleProxyNavigate(absoluteUrl);
                    } else {
                        window.parent.postMessage({
                            type: 'NAVIGATE',
                            url: absoluteUrl
                        }, '*');
                    }
                } catch (err) {
                    console.error('Click interception error:', err);
                }
            }
        }
    }, true); // Use capturing phase to run before target listeners

    // 5. Intercept SPA history changes to synchronize parent address bar smoothly without forcing reloads
    const originalPushState = history.pushState;
    history.pushState = function(stateObj, title, url) {
        if (url) {
            try {
                const absoluteUrl = extractTargetUrl(url);
                forwardLog(`[History PushState] Intercepted SPA URL change: ${url} -> ${absoluteUrl}`, 'iframe-nav');
                
                // Expose synchronization to the parent without reloading the iframe
                if (window.parent && typeof window.parent.handleProxyAddressSync === 'function') {
                    window.parent.handleProxyAddressSync(absoluteUrl);
                }
                
                // Let the browser update its internal history normally
                originalPushState.call(history, stateObj, title, url);
            } catch (e) {
                originalPushState.call(history, stateObj, title, url);
            }
        } else {
            originalPushState.call(history, stateObj, title, url);
        }
    };

    const originalReplaceState = history.replaceState;
    history.replaceState = function(stateObj, title, url) {
        if (url) {
            try {
                const absoluteUrl = extractTargetUrl(url);
                const currentAbsolute = extractTargetUrl(window.location.href);
                if (absoluteUrl !== currentAbsolute && !absoluteUrl.includes('/complete/search')) {
                    forwardLog(`[History ReplaceState] Intercepted SPA URL change: ${url} -> ${absoluteUrl}`, 'iframe-nav');
                    
                    if (window.parent && typeof window.parent.handleProxyAddressSync === 'function') {
                        window.parent.handleProxyAddressSync(absoluteUrl);
                    }
                }
                originalReplaceState.call(history, stateObj, title, url);
            } catch (e) {
                originalReplaceState.call(history, stateObj, title, url);
            }
        } else {
            originalReplaceState.call(history, stateObj, title, url);
        }
    };

    // 6. Listen to static element load completions to trigger Stage 5 logs for CSS/JS/Images
    document.addEventListener('load', function(e) {
        const target = e.target;
        if (target && (target.tagName === 'IMG' || target.tagName === 'LINK' || target.tagName === 'SCRIPT')) {
            const url = target.src || target.href;
            if (url && url.includes('/proxy-resource')) {
                const targetUrl = extractTargetUrl(url);
                if (window.parent && typeof window.parent.handleProxyStageLog === 'function') {
                    window.parent.handleProxyStageLog(5, `[5. 渲染iframe] 静态资源载入并渲染完成: ${targetUrl}`);
                }
            }
        }
    }, true); // Capture phase

    // Send Stage 4 Log for initial HTML loading
    if (window.parent && typeof window.parent.handleProxyStageLog === 'function') {
        window.parent.handleProxyStageLog(4, `[4. 收到response] iframe 已收到 HTML 响应，注入脚本已就绪并在 origin 下运行: ${targetOrigin}`);
    } else {
        window.parent.postMessage({
            type: 'STAGE_LOG',
            stage: 4,
            text: `[4. 收到response] iframe 已收到 HTML 响应，注入脚本已就绪并在 origin 下运行: ${targetOrigin}`
        }, '*');
    }
})();
