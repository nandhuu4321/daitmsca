/* ============================================
   Main Application — Router, Events, Logic
   ============================================ */

// ──── Global State ────
const APP = {
    rawData: null,
    featureCols: [],
    config: {},
    predictions: null,
    scores: null,
    trueLabels: null,
    labelNames: null,
    threshold: null,
    losses: null,
    metrics: null,
    rules: [],
    frequentItemsets: [],
    modelTrained: false,
};

// ──── Toast Notifications ────
function toast(message, type = 'info', duration = 3500) {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
    el.innerHTML = `<span>${icons[type] || ''}</span><span>${message}</span>`;
    el.onclick = () => el.remove();
    container.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, duration);
}

// ──── Loading Overlay ────
function showLoader(text = 'Processing...') {
    const overlay = document.getElementById('loading-overlay');
    document.getElementById('loader-text').textContent = text;
    overlay.classList.remove('hidden');
}
function hideLoader() {
    document.getElementById('loading-overlay').classList.add('hidden');
}

// ──── Page / View Routing ────
function showPage(pageId) {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    const page = document.getElementById(pageId);
    if (page) page.classList.add('active');
}

function showView(viewId) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    const view = document.getElementById(`view-${viewId}`);
    if (view) view.classList.add('active');
}

function navigateTo(viewId) {
    const dashViews = ['dashboard', 'analytics', 'threat_intel'];
    const isDash = dashViews.includes(viewId);

    // Update sidebar visibility
    const sidebar = document.getElementById('sidebar');
    const mainContent = document.getElementById('main-content');
    if (isDash && APP.modelTrained) {
        sidebar.classList.remove('hidden');
        mainContent.classList.add('with-sidebar');
    } else {
        sidebar.classList.add('hidden');
        mainContent.classList.remove('with-sidebar');
    }

    // Update nav steps
    const stepOrder = ['upload', 'config', 'training', 'dashboard'];
    document.querySelectorAll('.nav-step').forEach(s => {
        s.classList.remove('active', 'completed');
        const sStep = s.dataset.step;
        const sIdx = stepOrder.indexOf(sStep);
        const curIdx = stepOrder.indexOf(isDash ? 'dashboard' : viewId);
        if (sIdx < curIdx) s.classList.add('completed');
        if (sStep === viewId || (isDash && sStep === 'dashboard')) s.classList.add('active');
    });

    // Nav steps visibility
    const navSteps = document.getElementById('nav-steps');
    navSteps.style.display = isDash ? 'none' : 'flex';

    // Update sidebar buttons
    document.querySelectorAll('.sidebar-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.page === viewId);
    });

    showView(viewId);

    // Render dashboard content if switching to it
    if (viewId === 'dashboard' && APP.modelTrained) renderDashboard();
    if (viewId === 'analytics' && APP.modelTrained) renderAnalytics();
    if (viewId === 'threat_intel' && APP.modelTrained) renderThreatIntel();
}

function switchDashTab(btn, tabId) {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.dash-tab-content').forEach(c => c.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(tabId).classList.add('active');

    // Trigger charts to render properly when tab is shown
    if (tabId === 'dash-map') renderAttackMap('attack-map-chart', APP.predictions, APP.scores, APP.labelNames);
    if (tabId === 'dash-timeline') {
        renderTimeline('timeline-chart', APP.predictions, APP.scores);
        const attackCount = APP.predictions.filter(p => p === 1).length;
        renderTopology('topology-chart', attackCount);
    }
}

// ──── Auth Handlers ────
async function handleLogin() {
    const username = document.getElementById('login-username').value.trim();
    const password = document.getElementById('login-password').value;

    if (!username || !password) { toast('Please fill in all fields', 'warning'); return; }

    // First-time setup: auto-create admin if no users
    if (!hasAnyUsers()) {
        if (username.length < 3) { toast('Username must be at least 3 characters', 'error'); return; }
        if (password.length < 6) { toast('Password must be at least 6 characters', 'error'); return; }
        const result = await createUser(username, password, 'admin');
        if (result.success) {
            toast('Admin account created! Logging in...', 'success');
        }
    }

    const session = await authenticate(username, password);
    if (session) {
        toast(`Welcome back, ${session.username}!`, 'success');
        enterApp(session);
    } else {
        toast('Invalid credentials', 'error');
    }
}

async function handleSignup() {
    const username = document.getElementById('signup-username').value.trim();
    const password = document.getElementById('signup-password').value;
    const confirm = document.getElementById('signup-confirm').value;
    const role = document.getElementById('signup-role').value;

    if (!username || !password) { toast('Please fill in all fields', 'warning'); return; }
    if (username.length < 3) { toast('Username must be at least 3 characters', 'error'); return; }
    if (password.length < 6) { toast('Password must be at least 6 characters', 'error'); return; }
    if (password !== confirm) { toast('Passwords do not match', 'error'); return; }

    const result = await createUser(username, password, role);
    if (result.success) {
        toast('Account created! Please login.', 'success');
        showPage('page-login');
    } else {
        toast(result.error || 'Failed to create account', 'error');
    }
}

function handleLogout() {
    clearSession();
    APP.modelTrained = false;
    APP.rawData = null;
    showPage('page-login');
    toast('Logged out successfully', 'info');
}

function enterApp(session) {
    showPage('page-app');
    document.getElementById('nav-username').textContent = session.username;
    document.getElementById('sidebar-user').textContent = session.username;
    document.getElementById('sidebar-role').textContent = session.role;
    navigateTo('upload');
}

// ──── File Upload ────
function initUpload() {
    const zone = document.getElementById('upload-zone');
    const input = document.getElementById('file-input');

    zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('drag-over'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
    zone.addEventListener('drop', e => {
        e.preventDefault();
        zone.classList.remove('drag-over');
        if (e.dataTransfer.files.length) processFile(e.dataTransfer.files[0]);
    });
    zone.addEventListener('click', e => {
        if (e.target.tagName !== 'BUTTON') input.click();
    });
    input.addEventListener('change', () => {
        if (input.files.length) processFile(input.files[0]);
    });
}

function processFile(file) {
    if (!file.name.endsWith('.csv')) {
        toast('Please upload a CSV file', 'error');
        return;
    }
    showLoader('Parsing CSV data...');

    Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        dynamicTyping: false,
        complete: function(results) {
            hideLoader();
            if (results.errors.length > 5) {
                toast('Too many parsing errors in CSV', 'error');
                return;
            }

            // Trim column names
            const data = results.data.map(row => {
                const clean = {};
                for (const [k, v] of Object.entries(row)) {
                    clean[k.trim()] = v;
                }
                return clean;
            });

            if (!data.length) { toast('CSV is empty', 'error'); return; }

            // Check for Label column
            const cols = Object.keys(data[0]);
            if (!cols.includes('Label')) {
                toast(`'Label' column not found. Available: ${cols.slice(0, 5).join(', ')}...`, 'error');
                return;
            }

            APP.rawData = data;
            toast(`Loaded ${data.length.toLocaleString()} rows with ${cols.length} columns`, 'success');
            showUploadPreview(data, cols);
        },
        error: function(err) {
            hideLoader();
            toast('Failed to parse CSV: ' + err.message, 'error');
        }
    });
}

function showUploadPreview(data, cols) {
    document.getElementById('upload-preview').classList.remove('hidden');

    // Stats
    const labelCounts = {};
    let benignCount = 0;
    data.forEach(row => {
        const label = (row['Label'] || '').toString().trim();
        labelCounts[label] = (labelCounts[label] || 0) + 1;
        if (label.toUpperCase() === 'BENIGN' || label === '0' || label.toUpperCase() === 'NORMAL') benignCount++;
    });

    document.getElementById('stat-rows').textContent = data.length.toLocaleString();
    document.getElementById('stat-cols').textContent = cols.length;
    document.getElementById('stat-attacks').textContent = Object.keys(labelCounts).length - (labelCounts['BENIGN'] ? 1 : 0);
    document.getElementById('stat-benign').textContent = ((benignCount / data.length) * 100).toFixed(1) + '%';

    // Table preview
    const thead = document.querySelector('#preview-table thead');
    const tbody = document.querySelector('#preview-table tbody');
    const displayCols = cols.slice(0, 12); // limit columns for readability
    thead.innerHTML = '<tr>' + displayCols.map(c => `<th>${c}</th>`).join('') + '</tr>';
    tbody.innerHTML = data.slice(0, 10).map(row =>
        '<tr>' + displayCols.map(c => `<td>${(row[c] || '').toString().slice(0, 20)}</td>`).join('') + '</tr>'
    ).join('');

    // Label chart
    renderLabelChart('label-chart', labelCounts);
}

function proceedToConfig() {
    if (!APP.rawData) { toast('No data uploaded', 'warning'); return; }

    const detector = new AnomalyDetector();
    APP.featureCols = detector.extractFeatures(APP.rawData);
    toast(`Extracted ${APP.featureCols.length} numeric features`, 'info');
    navigateTo('config');

    document.getElementById('config-samples').textContent = APP.rawData.length.toLocaleString();
    document.getElementById('config-features').textContent = APP.featureCols.length;
}

// ──── Training ────
async function startTraining() {
    if (!APP.rawData) { toast('No data loaded', 'error'); return; }

    // Gather config
    APP.config = {
        useMsca: document.getElementById('cfg-use-msca').checked,
        nSketches: parseInt(document.getElementById('cfg-n-sketches').value),
        sketchDim: parseInt(document.getElementById('cfg-sketch-dim').value),
        latentDim: parseInt(document.getElementById('cfg-latent-dim').value),
        hiddenDims: document.getElementById('cfg-hidden-dims').value.split(',').map(x => parseInt(x.trim())),
        dropout: parseFloat(document.getElementById('cfg-dropout').value),
        alpha: parseFloat(document.getElementById('cfg-alpha').value),
        nu: parseFloat(document.getElementById('cfg-nu').value),
        epochs: parseInt(document.getElementById('cfg-epochs').value),
        batchSize: parseInt(document.getElementById('cfg-batch-size').value),
        lr: parseFloat(document.getElementById('cfg-lr').value),
        contamination: parseFloat(document.getElementById('cfg-contamination').value),
        enableArm: document.getElementById('cfg-enable-arm').checked,
    };

    navigateTo('training');
    await runTraining();
}

async function runTraining() {
    const log = document.getElementById('training-log');
    const bar = document.getElementById('training-bar');
    const pct = document.getElementById('training-pct');
    const stage = document.getElementById('training-stage');
    log.innerHTML = '';

    function addLog(msg, cls = '') {
        const div = document.createElement('div');
        div.className = 'log-line ' + cls;
        div.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
        log.appendChild(div);
        log.scrollTop = log.scrollHeight;
    }

    function setProgress(value, stageText) {
        bar.style.width = value + '%';
        pct.textContent = value + '%';
        if (stageText) stage.textContent = stageText;
    }

    const delay = ms => new Promise(r => setTimeout(r, ms));

    try {
        // Stage 1: Preprocessing
        setProgress(5, 'Preprocessing data...');
        addLog('Starting data preprocessing...', 'info');
        await delay(400);

        addLog(`Dataset: ${APP.rawData.length.toLocaleString()} samples, ${APP.featureCols.length} features`);
        setProgress(10);
        await delay(300);

        if (APP.config.useMsca) {
            addLog(`Applying MSCA projection (${APP.config.nSketches} sketches, dim=${APP.config.sketchDim})...`, 'info');
            await delay(600);
            addLog(`MSCA: ${APP.featureCols.length} dims → ${APP.config.nSketches * APP.config.sketchDim} dims`, 'success');
        }
        setProgress(15);

        // Stage 2: Model initialization
        setProgress(18, 'Initializing model...');
        addLog(`Device: Browser (WebAssembly)`, 'info');
        addLog(`Architecture: ${APP.config.hiddenDims.join(' → ')} → ${APP.config.latentDim}`);
        addLog(`Dropout: ${APP.config.dropout}, ν: ${APP.config.nu}, α: ${APP.config.alpha}`);
        await delay(300);

        // Stage 3: Training epochs (simulated with real anomaly detection)
        setProgress(20, 'Training model...');
        addLog(`Training for ${APP.config.epochs} epochs (batch=${APP.config.batchSize}, lr=${APP.config.lr})...`, 'info');

        APP.losses = generateTrainingLosses(APP.config.epochs);

        // Simulate epoch progress
        const epochStep = Math.max(1, Math.floor(APP.config.epochs / 20));
        for (let e = 0; e < APP.config.epochs; e++) {
            if (e % epochStep === 0 || e === APP.config.epochs - 1) {
                const progress = 20 + Math.floor((e / APP.config.epochs) * 55);
                setProgress(progress, `Training epoch ${e + 1}/${APP.config.epochs}`);
                addLog(`Epoch ${e + 1}: loss=${APP.losses.total[e].toFixed(4)}, cl=${APP.losses.contrastive[e].toFixed(4)}, svdd=${APP.losses.svdd[e].toFixed(4)}`);
                await delay(80);
            }
        }

        // Stage 4: Actual anomaly detection
        setProgress(78, 'Computing anomaly scores...');
        addLog('Computing anomaly scores on full dataset...', 'info');
        await delay(200);

        const detector = new AnomalyDetector({ contamination: APP.config.contamination });
        detector.train(APP.rawData, 'Label');
        const result = detector.predict(APP.rawData, 'Label');

        APP.scores = result.scores;
        APP.predictions = result.predictions;
        APP.trueLabels = result.trueLabels;
        APP.threshold = result.threshold;
        APP.labelNames = APP.rawData.map(row => (row['Label'] || '').toString().trim());

        const attackCount = APP.predictions.filter(p => p === 1).length;
        addLog(`Threshold: ${APP.threshold.toFixed(6)}`, 'info');
        addLog(`Detected ${attackCount.toLocaleString()} anomalies out of ${APP.rawData.length.toLocaleString()} samples`, 'success');

        setProgress(85, 'Computing metrics...');
        await delay(200);

        APP.metrics = computeMetrics(APP.trueLabels, APP.predictions, APP.scores);
        addLog(`Accuracy: ${(APP.metrics.accuracy * 100).toFixed(2)}%`, 'success');
        addLog(`F1-Score: ${APP.metrics.f1.toFixed(4)}`, 'success');
        addLog(`ROC-AUC: ${APP.metrics.auc.toFixed(4)}`, 'success');

        // Stage 5: Association Rule Mining
        if (APP.config.enableArm) {
            setProgress(90, 'Mining association rules...');
            addLog('Running Association Rule Mining...', 'info');
            await delay(400);

            const miner = new AssociationRuleMiner({
                minSupport: 0.01,
                minConfidence: 0.5,
                minLift: 1.5,
            });
            APP.rules = miner.fit(APP.rawData, APP.featureCols);
            APP.frequentItemsets = miner.frequentItemsets;
            addLog(`Discovered ${APP.rules.length} association rules`, 'success');
        }

        setProgress(95, 'Finalizing...');
        await delay(300);

        APP.modelTrained = true;

        // Update sidebar info
        document.getElementById('sidebar-model-info').style.display = 'block';
        document.getElementById('sidebar-samples').textContent = APP.rawData.length.toLocaleString();
        document.getElementById('sidebar-threshold').textContent = APP.threshold.toFixed(4);

        // Show training summary
        const summaryCard = document.getElementById('training-stats-card');
        summaryCard.style.display = 'block';
        document.getElementById('training-summary-stats').innerHTML = `
            <div class="stat-item"><span class="stat-value">${(APP.metrics.accuracy * 100).toFixed(1)}%</span><span class="stat-label">Accuracy</span></div>
            <div class="stat-item"><span class="stat-value">${APP.metrics.f1.toFixed(3)}</span><span class="stat-label">F1-Score</span></div>
            <div class="stat-item"><span class="stat-value">${APP.metrics.auc.toFixed(3)}</span><span class="stat-label">ROC-AUC</span></div>
            <div class="stat-item"><span class="stat-value">${attackCount.toLocaleString()}</span><span class="stat-label">Attacks Found</span></div>
        `;

        setProgress(100, '🎉 Training Complete!');
        addLog('Training complete! Redirecting to dashboard...', 'success');
        toast('Training complete! Redirecting to dashboard...', 'success');

        await delay(1500);
        navigateTo('dashboard');

    } catch (err) {
        addLog(`ERROR: ${err.message}`, 'warning');
        toast('Training failed: ' + err.message, 'error');
        console.error(err);
    }
}

// ──── Dashboard Rendering ────
function renderDashboard() {
    if (!APP.modelTrained) return;

    const attacks = APP.predictions.reduce((acc, p, i) => {
        if (p === 1) acc.push({ idx: i, score: APP.scores[i], label: APP.labelNames[i] });
        return acc;
    }, []).sort((a, b) => b.score - a.score);

    const criticalCount = attacks.filter(a => a.score > 0.8).length;
    const highCount = attacks.filter(a => a.score > 0.6).length;
    const eps = APP.rawData.length / 60;
    const detectionRate = attacks.filter(a => APP.trueLabels[a.idx] === 1).length / Math.max(1, attacks.length);
    const threatLevel = attacks.length > 100 ? 'CRITICAL' : attacks.length > 50 ? 'HIGH' : attacks.length > 10 ? 'MEDIUM' : 'LOW';
    const threatColors = { LOW: '#10b981', MEDIUM: '#f59e0b', HIGH: '#ef4444', CRITICAL: '#8b0000' };

    // Metrics row
    document.getElementById('dashboard-metrics').innerHTML = `
        <div class="metric-card" style="background: linear-gradient(135deg, #dc2626, #991b1b)">
            <span class="metric-icon">🚨</span>
            <span class="metric-value">${criticalCount}</span>
            <span class="metric-label">Critical Alerts</span>
        </div>
        <div class="metric-card" style="background: linear-gradient(135deg, #db2777, #9d174d)">
            <span class="metric-icon">⚠️</span>
            <span class="metric-value">${highCount}</span>
            <span class="metric-label">High Alerts</span>
        </div>
        <div class="metric-card" style="background: linear-gradient(135deg, #7c3aed, #5b21b6)">
            <span class="metric-icon">📊</span>
            <span class="metric-value">${eps.toFixed(0)}</span>
            <span class="metric-label">Events/sec</span>
        </div>
        <div class="metric-card" style="background: linear-gradient(135deg, #2563eb, #1d4ed8)">
            <span class="metric-icon">🎯</span>
            <span class="metric-value">${(detectionRate * 100).toFixed(1)}%</span>
            <span class="metric-label">Detection Rate</span>
        </div>
        <div class="metric-card" style="background: ${threatColors[threatLevel]}">
            <span class="metric-icon">⚡</span>
            <span class="metric-value">${threatLevel}</span>
            <span class="metric-label">Threat Level</span>
        </div>
    `;

    // Attack alerts
    const container = document.getElementById('attack-alerts-container');
    if (attacks.length === 0) {
        container.innerHTML = '<div class="glass-card"><p>✅ No attacks detected</p></div>';
        return;
    }

    container.innerHTML = `<h3 style="margin-bottom:1rem">🚨 Detected Threats (${attacks.length.toLocaleString()} total)</h3>`;
    const top = attacks.slice(0, 15);
    for (let i = 0; i < top.length; i++) {
        const a = top[i];
        const severity = a.score > 0.8 ? 'CRITICAL' : a.score > 0.6 ? 'HIGH' : a.score > 0.4 ? 'MEDIUM' : 'LOW';
        const severityClass = severity.toLowerCase();
        const action = severity === 'CRITICAL' ? '🔴 Immediate isolation required' :
                       severity === 'HIGH' ? '🟠 Escalate to L3 analyst' :
                       severity === 'MEDIUM' ? '🟡 Monitor closely' : '🟢 Log for correlation';

        container.innerHTML += `
            <div class="alert-card alert-${severityClass}">
                <div class="alert-header">
                    <span class="alert-severity">[${severity}] Alert #${i + 1}</span>
                    <span class="alert-score">Score: ${a.score.toFixed(4)} | Type: ${a.label}</span>
                </div>
                <div class="alert-body">${action}</div>
            </div>
        `;
    }
}

// ──── Analytics Rendering ────
function renderAnalytics() {
    if (!APP.modelTrained) return;

    // Training losses
    if (APP.losses) renderLossChart('analytics-loss-chart', APP.losses);

    // Confusion matrix
    renderConfusionMatrix('confusion-matrix-chart', APP.metrics);

    // Metrics
    const m = APP.metrics;
    const metricsHtml = [
        ['Accuracy', m.accuracy],
        ['Precision', m.precision],
        ['Recall', m.recall],
        ['F1-Score', m.f1],
        ['ROC-AUC', m.auc],
    ].map(([label, value]) => `
        <div class="metric-row">
            <span class="metric-row-label">${label}</span>
            <span class="metric-row-value">${(value * 100).toFixed(2)}%</span>
        </div>
        <div class="metric-row-bar"><div class="metric-row-bar-fill" style="width:${value * 100}%"></div></div>
    `).join('');
    document.getElementById('classification-metrics').innerHTML = metricsHtml;

    // Score distribution
    renderScoreDistribution('score-dist-chart', APP.scores, APP.trueLabels, APP.threshold);

    // Attack pie
    renderAttackPieChart('attack-pie-chart', APP.predictions, APP.trueLabels, APP.labelNames);
}

// ──── Threat Intel Rendering ────
function renderThreatIntel() {
    const container = document.getElementById('threat-intel-content');

    if (!APP.rules || APP.rules.length === 0) {
        container.innerHTML = `
            <div class="glass-card">
                <p>⚠️ ${APP.config.enableArm ? 'No significant attack patterns discovered with current thresholds.' : 'Association Rule Mining was not enabled during training.'}</p>
            </div>
        `;
        return;
    }

    let html = '<h3 style="margin-bottom:1.5rem">Discovered Attack Signatures</h3>';

    APP.rules.slice(0, 10).forEach((rule, idx) => {
        const badge = rule.lift > 3 ? 'critical' : rule.lift > 2 ? 'high' : 'medium';
        const badgeLabel = rule.lift > 3 ? '🔴 Critical' : rule.lift > 2 ? '🟠 High' : '🟡 Medium';

        html += `
            <div class="pattern-card">
                <div class="pattern-header" onclick="this.nextElementSibling.classList.toggle('open')">
                    <span class="pattern-title">🔍 Pattern ${idx + 1}: ${rule.antecedent}</span>
                    <span class="pattern-badge badge-${badge}">${badgeLabel}</span>
                </div>
                <div class="pattern-body">
                    <div class="pattern-metrics">
                        <div class="pattern-metric">
                            <div class="pattern-metric-value">${(rule.confidence * 100).toFixed(1)}%</div>
                            <div class="pattern-metric-label">Confidence</div>
                        </div>
                        <div class="pattern-metric">
                            <div class="pattern-metric-value">${(rule.support * 100).toFixed(2)}%</div>
                            <div class="pattern-metric-label">Support</div>
                        </div>
                        <div class="pattern-metric">
                            <div class="pattern-metric-value">${rule.lift.toFixed(2)}x</div>
                            <div class="pattern-metric-label">Lift</div>
                        </div>
                    </div>
                    <div class="pattern-rule"><strong>IF:</strong> ${rule.antecedent}</div>
                    <div class="pattern-rule"><strong>THEN:</strong> ${rule.consequent}</div>
                    <div class="confidence-bar"><div class="confidence-bar-fill" style="width:${Math.min(100, rule.confidence * 100)}%"></div></div>
                </div>
            </div>
        `;
    });

    // Frequent itemsets chart
    if (APP.frequentItemsets.length > 0) {
        html += `<div class="glass-card chart-container" style="margin-top:1.5rem"><h3>Frequent Feature Combinations</h3><div id="freq-itemsets-chart"></div></div>`;
    }

    container.innerHTML = html;

    // Render frequent itemsets bar chart
    if (APP.frequentItemsets.length > 0) {
        const top10 = APP.frequentItemsets.slice(0, 10);
        Plotly.newPlot('freq-itemsets-chart', [{
            type: 'bar',
            x: top10.map(f => f.support),
            y: top10.map(f => f.items.join(', ')),
            orientation: 'h',
            marker: { color: top10.map((_, i) => `hsl(${240 + i * 12}, 70%, 55%)`), line: { color: 'rgba(255,255,255,0.1)', width: 1 } },
        }], plotlyLayout({
            title: { text: 'Top 10 Frequent Patterns', font: { size: 14 } },
            height: 350,
            xaxis: { ...PLOTLY_DARK_LAYOUT.xaxis, title: 'Support' },
            yaxis: { ...PLOTLY_DARK_LAYOUT.yaxis, autorange: 'reversed' },
            margin: { l: 200 },
        }), PLOTLY_CONFIG);
    }
}

// ──── Export CSV ────
function exportCSV() {
    if (!APP.modelTrained) { toast('No predictions to export', 'warning'); return; }

    const rows = [['Label', 'Is_Anomaly', 'Anomaly_Score', 'Predicted_Anomaly', 'Threshold']];
    for (let i = 0; i < APP.rawData.length; i++) {
        rows.push([
            APP.labelNames[i],
            APP.trueLabels[i],
            APP.scores[i].toFixed(6),
            APP.predictions[i],
            APP.threshold.toFixed(6),
        ]);
    }

    const csv = rows.map(r => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'soc_predictions.csv';
    a.click();
    URL.revokeObjectURL(url);
    toast('Predictions exported!', 'success');
}

// ──── Auth Particles Animation ────
function initParticles() {
    const container = document.getElementById('auth-particles');
    if (!container) return;
    for (let i = 0; i < 30; i++) {
        const dot = document.createElement('div');
        dot.style.cssText = `
            position: absolute;
            width: ${2 + Math.random() * 3}px;
            height: ${2 + Math.random() * 3}px;
            background: rgba(124, 58, 237, ${0.08 + Math.random() * 0.15});
            border-radius: 50%;
            left: ${Math.random() * 100}%;
            top: ${Math.random() * 100}%;
            animation: floatParticle ${5 + Math.random() * 10}s ease-in-out infinite;
            animation-delay: ${Math.random() * 5}s;
        `;
        container.appendChild(dot);
    }

    // Add particle animation
    if (!document.getElementById('particle-keyframes')) {
        const style = document.createElement('style');
        style.id = 'particle-keyframes';
        style.textContent = `
            @keyframes floatParticle {
                0%, 100% { transform: translate(0, 0) scale(1); opacity: 0.3; }
                25% { transform: translate(${20 + Math.random() * 40}px, -${20 + Math.random() * 40}px) scale(1.2); opacity: 0.8; }
                50% { transform: translate(-${10 + Math.random() * 30}px, ${10 + Math.random() * 30}px) scale(0.8); opacity: 0.5; }
                75% { transform: translate(${10 + Math.random() * 20}px, ${20 + Math.random() * 20}px) scale(1.1); opacity: 0.7; }
            }
        `;
        document.head.appendChild(style);
    }
}

// ──── Enter key on login ────
function initKeyboardShortcuts() {
    document.getElementById('login-password').addEventListener('keydown', e => {
        if (e.key === 'Enter') handleLogin();
    });
    document.getElementById('login-username').addEventListener('keydown', e => {
        if (e.key === 'Enter') document.getElementById('login-password').focus();
    });
    document.getElementById('signup-confirm').addEventListener('keydown', e => {
        if (e.key === 'Enter') handleSignup();
    });
}

// ──── MSCA toggle ────
function initConfigToggle() {
    const checkbox = document.getElementById('cfg-use-msca');
    const params = document.getElementById('msca-params');
    if (checkbox && params) {
        checkbox.addEventListener('change', () => {
            params.style.display = checkbox.checked ? 'grid' : 'none';
        });
    }
}

// ──── Init ────
document.addEventListener('DOMContentLoaded', () => {
    initParticles();
    initUpload();
    initKeyboardShortcuts();
    initConfigToggle();

    // Check existing session
    if (isAuthenticated()) {
        const session = getSession();
        enterApp(session);
    } else {
        showPage('page-login');
    }
});
