import http from "k6/http";

// server address
const SERVER_ADDRESS = "http://127.0.0.1:3000";

// server name
const NAME = "server";

// levels of concurrent users
const LEVELS = [1, 10, 50, 200, 500, 1000];

// how long each level runs (in seconds)
const DURATION_PER_LEVEL = 15;

// time to wait for reqs. to finish executing before stopping the entire level (in seconds)
const GRACEFUL_STOP = 5;

// pause between levels (in seconds)
const PAUSE = GRACEFUL_STOP; // should be at the very least the graceful stop to prevent overlapping levels

// request timeout (in seconds)
const REQUEST_TIMEOUT = 5;

const scenarios = {};
const thresholds = {};

LEVELS.forEach((vus, i) => {
    const vus_scenario = `c${vus}`;

    scenarios[vus_scenario] = {
        executor: "constant-vus",
        vus: vus,
        duration: `${DURATION_PER_LEVEL}s`,
        startTime: `${i * (DURATION_PER_LEVEL + PAUSE)}s`,
        gracefulStop: `${GRACEFUL_STOP}s`,
    };

    // NOTE: this is a workaround to make k6 show per-level results
    thresholds[`http_reqs{scenario:${vus_scenario}}`] = ["count>=0"];
    thresholds[`http_req_duration{scenario:${vus_scenario}}`] = ["avg>=0"];
    thresholds[`http_req_failed{scenario:${vus_scenario}}`] = ["rate>=0"];
});

export const options = {
    scenarios,
    thresholds,
    noConnectionReuse: true, // didn't implement persistent connections...
    discardResponseBodies: true,
    summaryTrendStats: ['avg', 'med', 'p(99)']
};

export default function () {
   http.get(SERVER_ADDRESS, { timeout: `${REQUEST_TIMEOUT}s`});
}

// pretty-debugging stuff (claude wrote this)
export function handleSummary(data) {
    const rows = LEVELS.map((vus) => {
        const s = `c${vus}`;
        const count = val(data, `http_reqs{scenario:${s}}`, 'count');
        const failRate = val(data, `http_req_failed{scenario:${s}}`, 'rate');
        return {
            server: NAME,
            conns: vus,
            rps: Math.round((count * (1 - failRate)) / DURATION_PER_LEVEL),
            avg_ms: +val(data, `http_req_duration{scenario:${s}}`, 'avg').toFixed(2),
            p50_ms: +val(data, `http_req_duration{scenario:${s}}`, 'med').toFixed(2),
            p99_ms: +val(data, `http_req_duration{scenario:${s}}`, 'p(99)').toFixed(2),
            failed: Math.round(count * failRate),
        };
    });

    const pad = (x, n) => String(x).padStart(n);
    let out = `\n${NAME}\n  conns      req/s     avg ms     p50 ms     p99 ms   failed\n`;
    for (const r of rows) {
        out += `${pad(r.conns, 7)}${pad(r.rps, 11)}${pad(r.avg_ms, 11)}${pad(r.p50_ms, 11)}${pad(r.p99_ms, 11)}${pad(r.failed, 9)}\n`;
    }

    return {
        stdout: out + '\n',
        [`results-${NAME}.json`]: JSON.stringify(rows, null, 2),
    };
}

function val(data, metric, key) {
    const m = data.metrics[metric];
    return m && m.values[key] !== undefined ? m.values[key] : 0;
}