/* ============================================
   Charts Module — Plotly.js visualizations
   ============================================ */

const PLOTLY_DARK_LAYOUT = {
    paper_bgcolor: 'rgba(255,255,255,0)',
    plot_bgcolor: 'rgba(255,255,255,0)',
    font: { family: 'Inter, sans-serif', color: '#475569', size: 12 },
    margin: { t: 40, r: 20, b: 40, l: 50 },
    xaxis: { gridcolor: 'rgba(148,163,184,0.15)', zerolinecolor: 'rgba(148,163,184,0.15)' },
    yaxis: { gridcolor: 'rgba(148,163,184,0.15)', zerolinecolor: 'rgba(148,163,184,0.15)' },
    colorway: ['#7c3aed', '#3b82f6', '#0891b2', '#059669', '#d97706', '#dc2626', '#ec4899'],
};

const PLOTLY_CONFIG = { responsive: true, displayModeBar: false };

function plotlyLayout(overrides = {}) {
    return { ...PLOTLY_DARK_LAYOUT, ...overrides };
}

/* ---------- Label Distribution Bar Chart ---------- */
function renderLabelChart(containerId, labelCounts) {
    const labels = Object.keys(labelCounts);
    const values = Object.values(labelCounts);
    const colors = labels.map((_, i) => {
        const palette = ['#8b5cf6', '#3b82f6', '#06b6d4', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#a855f7'];
        return palette[i % palette.length];
    });

    Plotly.newPlot(containerId, [{
        type: 'bar',
        x: labels,
        y: values,
        marker: { color: colors, line: { color: 'rgba(255,255,255,0.1)', width: 1 } },
        text: values.map(v => v.toLocaleString()),
        textposition: 'outside',
        textfont: { color: '#475569', size: 11 },
    }], plotlyLayout({
        title: { text: 'Label Distribution', font: { size: 14 } },
        height: 300,
        xaxis: { ...PLOTLY_DARK_LAYOUT.xaxis, tickangle: -30 },
    }), PLOTLY_CONFIG);
}

/* ---------- Training Loss Chart ---------- */
function renderLossChart(containerId, losses) {
    const epochs = losses.total.map((_, i) => i + 1);
    Plotly.newPlot(containerId, [
        { x: epochs, y: losses.total, name: 'Total Loss', mode: 'lines', line: { color: '#8b5cf6', width: 2.5 } },
        { x: epochs, y: losses.contrastive, name: 'Contrastive', mode: 'lines', line: { color: '#3b82f6', width: 1.5, dash: 'dot' } },
        { x: epochs, y: losses.svdd, name: 'SVDD', mode: 'lines', line: { color: '#06b6d4', width: 1.5, dash: 'dot' } },
    ], plotlyLayout({
        title: { text: 'CLAD + Deep SVDD Training Losses', font: { size: 14 } },
        height: 350,
        xaxis: { ...PLOTLY_DARK_LAYOUT.xaxis, title: 'Epoch' },
        yaxis: { ...PLOTLY_DARK_LAYOUT.yaxis, title: 'Loss' },
        legend: { orientation: 'h', y: -0.2 },
    }), PLOTLY_CONFIG);
}

/* ---------- Confusion Matrix ---------- */
function renderConfusionMatrix(containerId, metrics) {
    const z = [[metrics.tn, metrics.fp], [metrics.fn, metrics.tp]];
    const text = z.map(row => row.map(v => v.toLocaleString()));

    Plotly.newPlot(containerId, [{
        type: 'heatmap',
        z: z,
        x: ['Benign (Pred)', 'Attack (Pred)'],
        y: ['Benign (True)', 'Attack (True)'],
        text: text,
        texttemplate: '%{text}',
        textfont: { size: 18, color: '#1e293b' },
        colorscale: [[0, '#f1f5f9'], [1, '#7c3aed']],
        showscale: false,
        hoverongaps: false,
    }], plotlyLayout({
        title: { text: 'Confusion Matrix', font: { size: 14 } },
        height: 320,
        xaxis: { ...PLOTLY_DARK_LAYOUT.xaxis, side: 'bottom' },
        yaxis: { ...PLOTLY_DARK_LAYOUT.yaxis, autorange: 'reversed' },
    }), PLOTLY_CONFIG);
}

/* ---------- Score Distribution ---------- */
function renderScoreDistribution(containerId, scores, trueLabels, threshold) {
    const benignScores = scores.filter((_, i) => trueLabels[i] === 0);
    const attackScores = scores.filter((_, i) => trueLabels[i] === 1);

    Plotly.newPlot(containerId, [
        {
            x: benignScores, name: 'Benign', type: 'histogram',
            marker: { color: 'rgba(59,130,246,0.5)', line: { color: '#3b82f6', width: 1 } },
            opacity: 0.7, nbinsx: 50,
        },
        {
            x: attackScores, name: 'Attack', type: 'histogram',
            marker: { color: 'rgba(239,68,68,0.5)', line: { color: '#ef4444', width: 1 } },
            opacity: 0.7, nbinsx: 50,
        },
    ], plotlyLayout({
        title: { text: 'Anomaly Score Distribution', font: { size: 14 } },
        height: 350,
        barmode: 'overlay',
        xaxis: { ...PLOTLY_DARK_LAYOUT.xaxis, title: 'Anomaly Score' },
        yaxis: { ...PLOTLY_DARK_LAYOUT.yaxis, title: 'Count' },
        shapes: [{
            type: 'line', x0: threshold, x1: threshold, y0: 0, y1: 1,
            yref: 'paper', line: { color: '#f59e0b', width: 2, dash: 'dash' },
        }],
        annotations: [{
            x: threshold, y: 1, yref: 'paper',
            text: `Threshold: ${threshold.toFixed(4)}`,
            showarrow: true, arrowhead: 2, ax: 50, ay: -30,
            font: { color: '#f59e0b', size: 11 },
        }],
        legend: { orientation: 'h', y: -0.15 },
    }), PLOTLY_CONFIG);
}

/* ---------- Attack Pie Chart ---------- */
function renderAttackPieChart(containerId, predictions, trueLabels, labelNames) {
    const attackTypes = {};
    for (let i = 0; i < predictions.length; i++) {
        if (predictions[i] === 1) {
            const name = labelNames[i] || 'Unknown';
            attackTypes[name] = (attackTypes[name] || 0) + 1;
        }
    }
    const labels = Object.keys(attackTypes);
    const values = Object.values(attackTypes);

    Plotly.newPlot(containerId, [{
        type: 'pie',
        labels: labels,
        values: values,
        hole: 0.45,
        textinfo: 'label+percent',
        textfont: { size: 11, color: '#1e293b' },
        marker: {
            colors: ['#8b5cf6', '#3b82f6', '#06b6d4', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#a855f7'],
            line: { color: '#ffffff', width: 2 },
        },
    }], plotlyLayout({
        title: { text: 'Detected Attack Types', font: { size: 14 } },
        height: 380,
        showlegend: true,
        legend: { font: { size: 10 } },
    }), PLOTLY_CONFIG);
}

/* ---------- Attack Map ---------- */
function renderAttackMap(containerId, predictions, scores, labelNames) {
    const lats = [], lons = [], sizes = [], colors = [], hoverTexts = [];
    for (let i = 0; i < predictions.length; i++) {
        if (predictions[i] === 1) {
            const seed = (i * 7 + 13) % 10000;
            lats.push(-60 + (seed % 130));
            lons.push(-180 + ((seed * 3) % 360));
            sizes.push(Math.max(4, scores[i] * 15));
            colors.push(scores[i]);
            hoverTexts.push(`Type: ${labelNames[i] || 'Unknown'}<br>Score: ${scores[i].toFixed(4)}`);
        }
    }

    Plotly.newPlot(containerId, [{
        type: 'scattergeo',
        lat: lats.slice(0, 500), // limit for perf
        lon: lons.slice(0, 500),
        marker: {
            size: sizes.slice(0, 500),
            color: colors.slice(0, 500),
            colorscale: 'Reds',
            showscale: true,
            colorbar: { title: 'Score', titlefont: { color: '#475569' }, tickfont: { color: '#475569' } },
            line: { width: 0.5, color: 'rgba(255,255,255,0.3)' },
        },
        text: hoverTexts.slice(0, 500),
        hoverinfo: 'text',
    }], plotlyLayout({
        title: { text: '🌍 Global Attack Distribution', font: { size: 14 } },
        height: 500,
        geo: {
            bgcolor: 'rgba(0,0,0,0)',
            showland: true, landcolor: '#e2e8f0',
            showocean: true, oceancolor: '#f0f9ff',
            showcountries: true, countrycolor: '#cbd5e1',
            showcoastlines: true, coastlinecolor: '#cbd5e1',
            projection: { type: 'natural earth' },
            showframe: false,
        },
    }), PLOTLY_CONFIG);
}

/* ---------- Attack Timeline ---------- */
function renderTimeline(containerId, predictions, scores) {
    // Generate minute-bucketed timeline
    const now = Date.now();
    const buckets = {};
    const displayed = predictions.length;
    for (let i = 0; i < displayed; i++) {
        if (predictions[i] === 1) {
            const ts = new Date(now - (displayed - i) * 60000);
            const key = ts.toISOString().slice(0, 16);
            buckets[key] = (buckets[key] || 0) + 1;
        }
    }
    const times = Object.keys(buckets).sort();
    const counts = times.map(t => buckets[t]);

    Plotly.newPlot(containerId, [{
        x: times, y: counts, mode: 'lines+markers',
        name: 'Detected Attacks',
        line: { color: '#ef4444', width: 2 },
        fill: 'tozeroy', fillcolor: 'rgba(239,68,68,0.15)',
        marker: { size: 4 },
    }], plotlyLayout({
        title: { text: '📈 Attack Frequency Timeline', font: { size: 14 } },
        height: 380,
        xaxis: { ...PLOTLY_DARK_LAYOUT.xaxis, title: 'Time' },
        yaxis: { ...PLOTLY_DARK_LAYOUT.yaxis, title: 'Attack Count' },
    }), PLOTLY_CONFIG);
}

/* ---------- Network Topology ---------- */
function renderTopology(containerId, attackCount) {
    const nodes = ['Firewall', 'DMZ', 'Web Server', 'DB Server', 'WS-1', 'WS-2', 'IoT'];
    const xPos = [0, 1, 2, 2, 3, 3, 1];
    const yPos = [1, 1, 2, 0, 2, 0, 2];
    const edges = [[0,1],[1,2],[1,3],[1,4],[1,5],[1,6]];

    const nodeColors = nodes.map((_, i) => {
        const seed = Math.sin(i * 12.9898) * 43758.5453;
        const threat = Math.min(1.0, (seed - Math.floor(seed)) * attackCount / 100);
        return threat > 0.7 ? '#ef4444' : threat > 0.3 ? '#f59e0b' : '#10b981';
    });

    const traces = [];
    for (const [a, b] of edges) {
        traces.push({
            x: [xPos[a], xPos[b]], y: [yPos[a], yPos[b]],
            mode: 'lines', line: { color: '#cbd5e1', width: 2 },
            hoverinfo: 'none', showlegend: false,
        });
    }
    traces.push({
        x: xPos, y: yPos, mode: 'markers+text',
        marker: { size: 35, color: nodeColors, line: { width: 2, color: '#ffffff' } },
        text: nodes, textposition: 'top center', textfont: { size: 10, color: '#475569' },
        hoverinfo: 'text', showlegend: false,
    });

    Plotly.newPlot(containerId, traces, plotlyLayout({
        title: { text: '🏢 Network Topology Status', font: { size: 14 } },
        height: 420, showlegend: false,
        xaxis: { ...PLOTLY_DARK_LAYOUT.xaxis, showgrid: false, zeroline: false, showticklabels: false },
        yaxis: { ...PLOTLY_DARK_LAYOUT.yaxis, showgrid: false, zeroline: false, showticklabels: false },
    }), PLOTLY_CONFIG);
}
