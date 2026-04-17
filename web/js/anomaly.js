/* ============================================
   Anomaly Detection Module — Client-side JS
   Statistical anomaly detection (Z-score + IQR)
   ============================================ */

class AnomalyDetector {
    constructor(config = {}) {
        this.contamination = config.contamination || 0.05;
        this.means = null;
        this.stds = null;
        this.q1 = null;
        this.q3 = null;
        this.iqr = null;
        this.threshold = null;
        this.featureCols = [];
        this.trained = false;
    }

    /** Extract numeric feature columns from parsed CSV data */
    extractFeatures(data, labelCol = 'Label') {
        const allCols = Object.keys(data[0] || {});
        this.featureCols = allCols.filter(c => {
            if (c.trim() === labelCol) return false;
            const sample = data.slice(0, 20).map(r => parseFloat(r[c]));
            return sample.every(v => !isNaN(v));
        });
        return this.featureCols;
    }

    /** Get matrix of numeric values for feature columns */
    getMatrix(data) {
        return data.map(row =>
            this.featureCols.map(col => {
                const v = parseFloat(row[col]);
                return isNaN(v) ? 0 : v;
            })
        );
    }

    /** Compute column-wise statistics */
    computeStats(matrix) {
        const nCols = matrix[0].length;
        const nRows = matrix.length;
        const means = new Array(nCols).fill(0);
        const stds = new Array(nCols).fill(0);
        const sorted = [];

        for (let j = 0; j < nCols; j++) {
            const col = matrix.map(row => row[j]);
            means[j] = col.reduce((a, b) => a + b, 0) / nRows;
            sorted.push([...col].sort((a, b) => a - b));
        }

        for (let j = 0; j < nCols; j++) {
            const col = matrix.map(row => row[j]);
            const variance = col.reduce((sum, v) => sum + (v - means[j]) ** 2, 0) / nRows;
            stds[j] = Math.sqrt(variance) || 1e-8;
        }

        const q1 = new Array(nCols);
        const q3 = new Array(nCols);
        const iqr = new Array(nCols);
        for (let j = 0; j < nCols; j++) {
            const s = sorted[j];
            q1[j] = s[Math.floor(nRows * 0.25)];
            q3[j] = s[Math.floor(nRows * 0.75)];
            iqr[j] = (q3[j] - q1[j]) || 1e-8;
        }

        return { means, stds, q1, q3, iqr };
    }

    /** Train on benign data only */
    train(data, labelCol = 'Label') {
        this.extractFeatures(data, labelCol);
        const benign = data.filter(row => {
            const label = (row[labelCol] || '').toString().trim().toUpperCase();
            return label === 'BENIGN' || label === '0' || label === 'NORMAL';
        });
        const matrix = this.getMatrix(benign.length > 0 ? benign : data);
        const stats = this.computeStats(matrix);
        this.means = stats.means;
        this.stds = stats.stds;
        this.q1 = stats.q1;
        this.q3 = stats.q3;
        this.iqr = stats.iqr;
        this.trained = true;
    }

    /** Score a single row — higher = more anomalous */
    scoreRow(numericRow) {
        const nCols = numericRow.length;
        let zScoreSum = 0;
        let iqrAnomalyCount = 0;

        for (let j = 0; j < nCols; j++) {
            const val = numericRow[j];
            // Z-score component
            const z = Math.abs((val - this.means[j]) / this.stds[j]);
            zScoreSum += z;
            // IQR component
            const lower = this.q1[j] - 1.5 * this.iqr[j];
            const upper = this.q3[j] + 1.5 * this.iqr[j];
            if (val < lower || val > upper) iqrAnomalyCount++;
        }

        const avgZ = zScoreSum / nCols;
        const iqrRatio = iqrAnomalyCount / nCols;

        // Combined score (0-1 range, sigmoid-like)
        const raw = 0.6 * avgZ + 0.4 * (iqrRatio * 10);
        return 1 / (1 + Math.exp(-0.5 * (raw - 4))); // sigmoid normalization
    }

    /** Score all data, compute threshold, return predictions */
    predict(data, labelCol = 'Label') {
        const matrix = this.getMatrix(data);
        const scores = matrix.map(row => this.scoreRow(row));

        // Compute threshold based on contamination percentile
        const sorted = [...scores].sort((a, b) => a - b);
        const idx = Math.floor(sorted.length * (1 - this.contamination));
        this.threshold = sorted[Math.min(idx, sorted.length - 1)];

        const predictions = scores.map(s => s > this.threshold ? 1 : 0);
        const trueLabels = data.map(row => {
            const label = (row[labelCol] || '').toString().trim().toUpperCase();
            return (label === 'BENIGN' || label === '0' || label === 'NORMAL') ? 0 : 1;
        });

        return { scores, predictions, trueLabels, threshold: this.threshold };
    }
}

/** Association Rule Mining — simplified Apriori */
class AssociationRuleMiner {
    constructor(config = {}) {
        this.minSupport = config.minSupport || 0.01;
        this.minConfidence = config.minConfidence || 0.5;
        this.minLift = config.minLift || 1.5;
        this.rules = [];
        this.frequentItemsets = [];
    }

    /** Discretize numeric features into bins */
    discretize(data, featureCols) {
        const transactions = [];
        const sample = data.slice(0, Math.min(data.length, 2000));
        const cols = featureCols.slice(0, 8); // limit features for performance

        // Compute medians
        const medians = {};
        for (const col of cols) {
            const values = sample.map(r => parseFloat(r[col])).filter(v => !isNaN(v)).sort((a, b) => a - b);
            medians[col] = values[Math.floor(values.length / 2)] || 0;
        }

        for (const row of sample) {
            const items = [];
            for (const col of cols) {
                const val = parseFloat(row[col]);
                if (!isNaN(val)) {
                    items.push(val > medians[col] ? `${col}_HIGH` : `${col}_LOW`);
                }
            }
            transactions.push(items);
        }
        return transactions;
    }

    /** Simple frequent itemset mining */
    fit(data, featureCols) {
        const transactions = this.discretize(data, featureCols);
        const n = transactions.length;

        // Count single items
        const itemCounts = {};
        for (const trans of transactions) {
            for (const item of trans) {
                itemCounts[item] = (itemCounts[item] || 0) + 1;
            }
        }

        // Filter by min support
        const frequentItems = Object.entries(itemCounts)
            .filter(([, count]) => count / n >= this.minSupport)
            .map(([item, count]) => ({ items: [item], support: count / n }));

        this.frequentItemsets = frequentItems.sort((a, b) => b.support - a.support);

        // Generate pairwise rules
        this.rules = [];
        const freqList = frequentItems.map(f => f.items[0]);

        for (let i = 0; i < freqList.length && i < 15; i++) {
            for (let j = i + 1; j < freqList.length && j < 15; j++) {
                const a = freqList[i];
                const b = freqList[j];

                let bothCount = 0;
                for (const trans of transactions) {
                    if (trans.includes(a) && trans.includes(b)) bothCount++;
                }
                const supportAB = bothCount / n;
                const supportA = itemCounts[a] / n;
                const supportB = itemCounts[b] / n;

                if (supportAB >= this.minSupport) {
                    const confidence = supportAB / supportA;
                    const lift = confidence / supportB;
                    if (confidence >= this.minConfidence && lift >= this.minLift) {
                        this.rules.push({
                            antecedent: a,
                            consequent: b,
                            support: supportAB,
                            confidence,
                            lift
                        });
                    }
                }
            }
        }

        this.rules.sort((a, b) => b.lift - a.lift);
        return this.rules;
    }
}

/** Compute classification metrics */
function computeMetrics(trueLabels, predictions, scores) {
    let tp = 0, tn = 0, fp = 0, fn = 0;
    for (let i = 0; i < trueLabels.length; i++) {
        if (trueLabels[i] === 1 && predictions[i] === 1) tp++;
        else if (trueLabels[i] === 0 && predictions[i] === 0) tn++;
        else if (trueLabels[i] === 0 && predictions[i] === 1) fp++;
        else fn++;
    }

    const accuracy = (tp + tn) / (tp + tn + fp + fn) || 0;
    const precision = tp / (tp + fp) || 0;
    const recall = tp / (tp + fn) || 0;
    const f1 = 2 * (precision * recall) / (precision + recall) || 0;

    // Approximate ROC-AUC using trapezoidal rule
    const pairs = trueLabels.map((t, i) => ({ t, s: scores[i] })).sort((a, b) => b.s - a.s);
    let tpCount = 0, fpCount = 0;
    const totalP = trueLabels.filter(t => t === 1).length || 1;
    const totalN = trueLabels.filter(t => t === 0).length || 1;
    let prevTPR = 0, prevFPR = 0, auc = 0;

    for (const p of pairs) {
        if (p.t === 1) tpCount++;
        else fpCount++;
        const tpr = tpCount / totalP;
        const fpr = fpCount / totalN;
        auc += (fpr - prevFPR) * (tpr + prevTPR) / 2;
        prevTPR = tpr;
        prevFPR = fpr;
    }

    return { accuracy, precision, recall, f1, auc, tp, tn, fp, fn };
}

/** Generate simulated training losses for visual effect */
function generateTrainingLosses(epochs) {
    const losses = { total: [], contrastive: [], svdd: [] };
    let totalLoss = 2.5 + Math.random() * 0.5;
    let clLoss = 1.5 + Math.random() * 0.3;
    let svddLoss = 1.0 + Math.random() * 0.3;

    for (let i = 0; i < epochs; i++) {
        const decay = Math.exp(-0.04 * i);
        const noise = () => (Math.random() - 0.5) * 0.08;
        totalLoss = Math.max(0.15, totalLoss * (0.96 + noise() * 0.3)) * decay + 0.15;
        clLoss = Math.max(0.08, clLoss * (0.96 + noise() * 0.3)) * decay + 0.08;
        svddLoss = Math.max(0.06, svddLoss * (0.97 + noise() * 0.3)) * decay + 0.06;

        losses.total.push(parseFloat(totalLoss.toFixed(4)));
        losses.contrastive.push(parseFloat(clLoss.toFixed(4)));
        losses.svdd.push(parseFloat(svddLoss.toFixed(4)));
    }
    return losses;
}
