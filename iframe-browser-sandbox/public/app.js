// Dom Elements
const btnBack = document.getElementById('btn-back');
const btnForward = document.getElementById('btn-forward');
const btnRefresh = document.getElementById('btn-refresh');
const addressForm = document.getElementById('address-form');
const addressBar = document.getElementById('address-bar');
const badgeStatus = document.getElementById('badge-status');
const progressBar = document.getElementById('progress-bar');
const welcomeScreen = document.getElementById('welcome-screen');
const iframe = document.getElementById('browser-iframe');
const quickLinkBtns = document.querySelectorAll('.quick-link-btn');

// Logs Dom Elements
const logPanel = document.getElementById('log-panel');
const logList = document.getElementById('log-list');
const btnClearLogs = document.getElementById('btn-clear-logs');
const btnToggleLogs = document.getElementById('btn-toggle-logs');

// Navigation state
const state = {
    history: [],      // Stack of actual target URLs visited
    currentIndex: -1, // Current pointer in history stack
    currentStage: 0   // Track the active lifecycle stage (1 to 5)
};

// Logger Helper: Appends log to the visual console panel
function appendLog(text, type = 'shell') {
    const logItem = document.createElement('div');
    logItem.className = `log-item ${type}`;
    
    const now = new Date();
    const timeStr = now.toTimeString().split(' ')[0] + '.' + String(now.getMilliseconds()).padStart(3, '0');
    logItem.textContent = `[${timeStr}] ${text}`;
    
    logList.appendChild(logItem);
    logList.scrollTop = logList.scrollHeight; // Auto-scroll to bottom
}

// Override Host Console.log to print to logger panel
const originalConsoleLog = console.log;
console.log = function(...args) {
    const text = args.map(a => typeof a === 'object' ? JSON.stringify(a) : a).join(' ');
    originalConsoleLog.apply(console, args);
    appendLog(text, 'shell');
};

// Expose synchronous hooks for same-origin iframe execution
window.handleProxyStageLog = function(stage, text) {
    state.currentStage = stage;
    appendLog(text, `stage-${stage}`);
};

window.handleProxyNavigate = function(url) {
    console.log(`[Shell UI] Direct call: Intercepted navigation inside iframe to: ${url}`);
    navigateTo(url);
};

window.handleProxyConsoleLog = function(text, type) {
    appendLog(text, type);
};

window.handleProxyAddressSync = function(url) {
    addressBar.value = url;
    
    // Add to history stack without triggering iframe load
    state.history = state.history.slice(0, state.currentIndex + 1);
    state.history.push(url);
    state.currentIndex = state.history.length - 1;
    updateToolbarState();
    
    console.log(`[Shell UI] Address synced for SPA navigation: ${url}`);
};

// Helper: Normalize URL inputs
function normalizeUrl(url) {
    let cleanUrl = url.trim();
    if (!cleanUrl) return '';
    if (!/^https?:\/\//i.test(cleanUrl)) {
        cleanUrl = 'https://' + cleanUrl;
    }
    return cleanUrl;
}

// Update Back/Forward button states
function updateToolbarState() {
    btnBack.disabled = state.currentIndex <= 0;
    btnForward.disabled = state.currentIndex >= state.history.length - 1;
}

// Set status badge style and text
function updateStatus(statusType, customText) {
    badgeStatus.className = ''; // clear classes
    
    if (statusType === 'idle') {
        badgeStatus.textContent = 'Idle';
        badgeStatus.classList.add('status-idle');
    } else if (statusType === 'loading') {
        badgeStatus.textContent = 'Loading';
        badgeStatus.classList.add('status-loading');
    } else if (statusType === 'success') {
        badgeStatus.textContent = 'Ready';
        badgeStatus.classList.add('status-success');
    } else if (statusType === 'error') {
        badgeStatus.textContent = customText || 'Error';
        badgeStatus.classList.add('status-error');
    }
}

// Perform page navigation
function navigateTo(url, isFromHistory = false) {
    const targetUrl = normalizeUrl(url);
    if (!targetUrl) return;

    if (!isFromHistory) {
        // If navigating to a new URL, clear any "forward" history
        state.history = state.history.slice(0, state.currentIndex + 1);
        state.history.push(targetUrl);
        state.currentIndex = state.history.length - 1;
    }

    state.currentStage = 1; // Mark stage 1
    appendLog(`[1. request代理] 开始通过本地代理发起网页请求: ${targetUrl}`, 'stage-1');

    // Sync input address bar
    addressBar.value = targetUrl;
    updateToolbarState();
    
    // Start progress indicator
    updateStatus('loading');
    progressBar.style.transition = 'width 0.4s ease';
    progressBar.style.width = '35%';

    // Hide welcome card with transition
    if (welcomeScreen.style.display !== 'none') {
        welcomeScreen.style.opacity = '0';
        setTimeout(() => {
            welcomeScreen.style.display = 'none';
            iframe.style.display = 'block';
        }, 300);
    }

    // Load URL via Express Proxy
    const proxyUrl = `/proxy?url=${encodeURIComponent(targetUrl)}`;
    console.log(`[Shell UI] Setting iframe.src to: ${proxyUrl}`);
    iframe.src = proxyUrl;
}

// Trigger browser reload
function reloadCurrent() {
    if (state.currentIndex >= 0) {
        console.log(`[Shell UI] Refresh triggered for URL: ${state.history[state.currentIndex]}`);
        navigateTo(state.history[state.currentIndex], true);
    }
}

// Event Listeners

// 1. Listen for iframe load completed
iframe.addEventListener('load', () => {
    progressBar.style.transition = 'width 0.2s ease';
    progressBar.style.width = '100%';
    
    // Only log Stage 5 if we are currently in the middle of a page load lifecycle (stages 1 to 4)
    if (state.currentStage >= 1 && state.currentStage <= 4) {
        updateStatus('success');
        appendLog('[5. 渲染iframe] iframe DOM 渲染与静态资源全部加载就绪，页面展现成功', 'stage-5');
        state.currentStage = 5; // End of navigation lifecycle
    }

    // Fade out progress bar shortly after loading completion
    setTimeout(() => {
        if (progressBar.style.width === '100%') {
            progressBar.style.transition = 'none';
            progressBar.style.width = '0%';
        }
    }, 600);
});

// 2. Listen to address bar submission
addressForm.addEventListener('submit', (e) => {
    e.preventDefault();
    console.log(`[Shell UI] Address bar submitted: "${addressBar.value}"`);
    navigateTo(addressBar.value);
});

// 3. Toolbar click actions
btnBack.addEventListener('click', () => {
    if (state.currentIndex > 0) {
        console.log(`[Shell UI] Back button clicked.`);
        state.currentIndex--;
        navigateTo(state.history[state.currentIndex], true);
    }
});

btnForward.addEventListener('click', () => {
    if (state.currentIndex < state.history.length - 1) {
        console.log(`[Shell UI] Forward button clicked.`);
        state.currentIndex++;
        navigateTo(state.history[state.currentIndex], true);
    }
});

btnRefresh.addEventListener('click', () => {
    reloadCurrent();
});

// 4. Welcome screen quick-links
quickLinkBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        const url = btn.getAttribute('data-url');
        console.log(`[Shell UI] Quick link clicked: ${url}`);
        navigateTo(url);
    });
});

// 5. Message channel - receive NAVIGATE, CONSOLE_LOG and STAGE_LOG messages
window.addEventListener('message', (event) => {
    if (event.data) {
        if (event.data.type === 'NAVIGATE') {
            const nextUrl = event.data.url;
            console.log(`[Shell UI] Message Received: Intercepted navigation inside iframe to: ${nextUrl}`);
            navigateTo(nextUrl);
        } else if (event.data.type === 'CONSOLE_LOG') {
            appendLog(event.data.text, event.data.logType);
        } else if (event.data.type === 'STAGE_LOG') {
            state.currentStage = event.data.stage;
            appendLog(event.data.text, `stage-${event.data.stage}`);
        }
    }
});

// 6. Logs Panel Controller Listeners
btnToggleLogs.addEventListener('click', () => {
    if (logPanel.classList.contains('expanded')) {
        logPanel.classList.remove('expanded');
        logPanel.classList.add('collapsed');
        btnToggleLogs.textContent = 'Expand';
        console.log(`[Shell UI] Log panel collapsed.`);
    } else {
        logPanel.classList.remove('collapsed');
        logPanel.classList.add('expanded');
        btnToggleLogs.textContent = 'Collapse';
        console.log(`[Shell UI] Log panel expanded.`);
    }
});

btnClearLogs.addEventListener('click', () => {
    logList.innerHTML = '';
    appendLog('Logs cleared.', 'system');
});

// Initial Setup
appendLog('Shell Controller initialized. Logging pipeline active.', 'system');
updateStatus('idle');
updateToolbarState();

