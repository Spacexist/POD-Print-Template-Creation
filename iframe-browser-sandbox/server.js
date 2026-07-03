const express = require('express');
const axios = require('axios');
const cheerio = require('cheerio');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Host public folder for static client shell files
app.use(express.static(path.join(__dirname, 'public')));

// Helper to check if a URL is valid
function isValidUrl(string) {
    try {
        new URL(string);
        return true;
    } catch (_) {
        return false;
    }
}

// 1. Page proxy route: Fetches HTML, rewrites URLs, injects control script, and strips frame security
app.get('/proxy', async (req, res) => {
    const targetUrl = req.query.url;
    if (!targetUrl) {
        return res.status(400).send('Missing "url" query parameter');
    }
    if (!isValidUrl(targetUrl)) {
        return res.status(400).send('Invalid URL format');
    }

    console.log(`[Proxy Server] >>> GET /proxy?url=${targetUrl}`);

    try {
        const response = await axios.get(targetUrl, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
                'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'
            },
            responseType: 'text',
            timeout: 10000
        });

        // Parse HTML using Cheerio
        const $ = cheerio.load(response.data);
        const originUrl = new URL(targetUrl);

        let aCount = 0;
        let formCount = 0;
        let linkCount = 0;
        let scriptCount = 0;
        let imgCount = 0;

        // Rewrite <a> tags to go through the proxy
        $('a').each((i, el) => {
            const href = $(el).attr('href');
            if (href && !href.startsWith('javascript:') && !href.startsWith('#')) {
                try {
                    const absoluteUrl = new URL(href, targetUrl).href;
                    $(el).attr('href', `/proxy?url=${encodeURIComponent(absoluteUrl)}`);
                    aCount++;
                } catch (e) {
                    // Fail silently for invalid URLs
                }
            }
        });

        // Rewrite <form> targets to go through the proxy
        $('form').each((i, el) => {
            const action = $(el).attr('action');
            if (action) {
                try {
                    const absoluteUrl = new URL(action, targetUrl).href;
                    $(el).attr('action', `/proxy?url=${encodeURIComponent(absoluteUrl)}`);
                    formCount++;
                } catch (e) {}
            }
        });

        // Rewrite <link> stylesheet tags to go through the resource proxy
        $('link').each((i, el) => {
            const href = $(el).attr('href');
            const rel = $(el).attr('rel') || '';
            if (href && (rel.includes('stylesheet') || rel.includes('icon') || rel.includes('preload') || rel.includes('prefetch'))) {
                try {
                    const absoluteUrl = new URL(href, targetUrl).href;
                    $(el).attr('href', `/proxy-resource?url=${encodeURIComponent(absoluteUrl)}`);
                    linkCount++;
                } catch (e) {}
            }
        });

        // Rewrite <script> source tags to go through the resource proxy
        $('script').each((i, el) => {
            const src = $(el).attr('src');
            if (src) {
                try {
                    const absoluteUrl = new URL(src, targetUrl).href;
                    $(el).attr('src', `/proxy-resource?url=${encodeURIComponent(absoluteUrl)}`);
                    scriptCount++;
                } catch (e) {}
            }
        });

        // Rewrite <img> source tags to go through the resource proxy
        $('img').each((i, el) => {
            const src = $(el).attr('src');
            if (src) {
                try {
                    const absoluteUrl = new URL(src, targetUrl).href;
                    $(el).attr('src', `/proxy-resource?url=${encodeURIComponent(absoluteUrl)}`);
                    imgCount++;
                } catch (e) {}
            }
        });

        // Inject inject.js and stage reporting scripts into the head
        const stage2Script = `<script>if(window.parent && window.parent.handleProxyStageLog){window.parent.handleProxyStageLog(2, '[2. 代理完成解析] 页面结构解析重写完成 (已重写：\${aCount}链接, \${formCount}表单, \${linkCount}样式, \${scriptCount}脚本, \${imgCount}图片)');}</script>`;
        const stage3Script = `<script>if(window.parent && window.parent.handleProxyStageLog){window.parent.handleProxyStageLog(3, '[3. 代理发送] 成功剥离 CSP & X-Frame-Options 响应头，完成数据发送');}</script>`;
        const injectScript = `<script src="/inject.js" data-target-origin="${originUrl.origin}"></script>`;
        
        const scriptsToInject = stage2Script + stage3Script + injectScript;
        if ($('head').length > 0) {
            $('head').prepend(scriptsToInject);
        } else {
            $('html').prepend(scriptsToInject);
        }

        console.log(`[Proxy Server] <<< Page Processed: ${targetUrl} | Rewrote: [Links: ${aCount}] [Forms: ${formCount}] [Styles: ${linkCount}] [Scripts: ${scriptCount}] [Images: ${imgCount}]`);

        // Strip security headers from response
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.send($.html());

    } catch (err) {
        console.error('[Proxy Server] Page Fetch Error:', err.message);
        res.status(500).send(`<h2>Proxy Error</h2><p>${err.message}</p>`);
    }
});

// 2. Resource/API proxy route: Streams/processes assets and APIs, handles HTML/CSS URL correction and sets CORS
app.all('/proxy-resource', async (req, res) => {
    const resourceUrl = req.query.url;
    if (!resourceUrl) {
        return res.status(400).send('Missing "url" parameter');
    }
    if (!isValidUrl(resourceUrl)) {
        return res.status(400).send('Invalid URL format');
    }

    try {
        const parsedUrl = new URL(resourceUrl);
        
        // Form headers, overriding host and referer to bypass hotlink protections
        const forwardHeaders = {
            'User-Agent': req.headers['user-agent'] || 'Mozilla/5.0',
            'Accept': req.headers['accept'] || '*/*',
            'Accept-Language': req.headers['accept-language'] || 'zh-CN,zh;q=0.9',
            'Host': parsedUrl.host,
            'Referer': parsedUrl.origin // Bypass basic hotlink protection
        };

        if (req.headers['content-type']) {
            forwardHeaders['Content-Type'] = req.headers['content-type'];
        }

        const response = await axios({
            method: req.method,
            url: resourceUrl,
            headers: forwardHeaders,
            data: req.method !== 'GET' ? req.body : undefined,
            responseType: 'arraybuffer', // Get as buffer so we can modify HTML/CSS if needed
            timeout: 15000,
            validateStatus: () => true // Allow non-200 statuses to be streamed back
        });

        const contentType = response.headers['content-type'] || '';
        let responseData = response.data;
        let rewriteLog = '';

        if (response.status === 200 && responseData && responseData.length > 0) {
            if (contentType.includes('text/html')) {
                let html = responseData.toString('utf8');
                const $ = cheerio.load(html);
                
                let aCount = 0, formCount = 0, linkCount = 0, scriptCount = 0, imgCount = 0;

                $('a').each((i, el) => {
                    const href = $(el).attr('href');
                    if (href && !href.startsWith('javascript:') && !href.startsWith('#')) {
                        try {
                            const absoluteUrl = new URL(href, resourceUrl).href;
                            $(el).attr('href', `/proxy?url=${encodeURIComponent(absoluteUrl)}`);
                            aCount++;
                        } catch (e) {}
                    }
                });

                $('form').each((i, el) => {
                    const action = $(el).attr('action');
                    if (action) {
                        try {
                            const absoluteUrl = new URL(action, resourceUrl).href;
                            $(el).attr('action', `/proxy?url=${encodeURIComponent(absoluteUrl)}`);
                            formCount++;
                        } catch (e) {}
                    }
                });

                $('link').each((i, el) => {
                    const href = $(el).attr('href');
                    const rel = $(el).attr('rel') || '';
                    if (href && (rel.includes('stylesheet') || rel.includes('icon') || rel.includes('preload') || rel.includes('prefetch'))) {
                        try {
                            const absoluteUrl = new URL(href, resourceUrl).href;
                            $(el).attr('href', `/proxy-resource?url=${encodeURIComponent(absoluteUrl)}`);
                            linkCount++;
                        } catch (e) {}
                    }
                });

                $('script').each((i, el) => {
                    const src = $(el).attr('src');
                    if (src) {
                        try {
                            const absoluteUrl = new URL(src, resourceUrl).href;
                            $(el).attr('src', `/proxy-resource?url=${encodeURIComponent(absoluteUrl)}`);
                            scriptCount++;
                        } catch (e) {}
                    }
                });

                $('img').each((i, el) => {
                    const src = $(el).attr('src');
                    if (src) {
                        try {
                            const absoluteUrl = new URL(src, resourceUrl).href;
                            $(el).attr('src', `/proxy-resource?url=${encodeURIComponent(absoluteUrl)}`);
                            imgCount++;
                        } catch (e) {}
                    }
                });

                responseData = Buffer.from($.html(), 'utf8');
                rewriteLog = `[HTML Rewrite: ${aCount} L, ${formCount} F, ${linkCount} C, ${scriptCount} S, ${imgCount} I]`;
                res.setHeader('X-Proxy-Stage-2-Info', `HTML Fragment processed: ${rewriteLog}`);
            } else if (contentType.includes('text/css')) {
                let css = responseData.toString('utf8');
                let cssCount = 0;
                
                css = css.replace(/url\((['"]?)(.*?)\1\)/g, (match, quote, url) => {
                    if (url.startsWith('data:') || url.startsWith('javascript:') || url.startsWith('/proxy') || url.startsWith('http://localhost') || url.startsWith('https://localhost')) {
                        return match;
                    }
                    try {
                        const absoluteUrl = new URL(url, resourceUrl).href;
                        cssCount++;
                        return `url(${quote}/proxy-resource?url=${encodeURIComponent(absoluteUrl)}${quote})`;
                    } catch (e) {
                        return match;
                    }
                });

                responseData = Buffer.from(css, 'utf8');
                rewriteLog = `[CSS Rewrite: ${cssCount} URLs]`;
                res.setHeader('X-Proxy-Stage-2-Info', `CSS File processed: ${rewriteLog}`);
            }
        }

        // Set response stages headers for client to capture
        res.setHeader('X-Proxy-Stage-2', 'resolved');
        res.setHeader('X-Proxy-Stage-3', 'sent');

        // Log the resource proxying action
        console.log(`[Proxy Server] Resource: ${resourceUrl} | Method: ${req.method} | Status: ${response.status} | Content-Type: ${contentType} ${rewriteLog}`);

        // Set response headers
        res.setHeader('Content-Type', contentType);
        res.setHeader('Content-Length', responseData.length);

        // Enable CORS and expose custom headers to browser scripts
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, DELETE, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', '*');
        res.setHeader('Access-Control-Expose-Headers', '*');
        
        res.status(response.status);
        res.send(responseData);

    } catch (err) {
        console.error(`[Proxy Server] Resource Fetch Error for [${resourceUrl}]:`, err.message);
        res.status(500).send(err.message);
    }
});

// Start Express server
app.listen(PORT, () => {
    console.log(`===================================================`);
    console.log(`   Sandbox Browser Proxy running on port ${PORT}`);
    console.log(`   Open http://localhost:${PORT} in your browser`);
    console.log(`===================================================`);
});
