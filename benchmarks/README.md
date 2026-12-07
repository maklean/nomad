## Benchmarks

This covers the benchmarks between three of nomad's concurrency models:
- [Thread-per-connection (TPC) + no file cache](https://github.com/maklean/nomad/tree/thread-per-connection) (reads files from disk)
- [I/O Completion Ports + no cache](https://github.com/maklean/nomad/tree/iocp-no-cache) (reads files from disk)
- [I/O Completion Ports + cache](https://github.com/maklean/nomad/tree/main) (reads files from in-memory cache)

**Notes:**
- They were all separately load tested using [k6](https://k6.io/) with the `k6_load_test.js` script, and built using `gcc -O2`.
    - The load testing script tests at different levels of concurrent users (1, 10, 50, 200, 500, 1000). Each level runs for
    15s with a graceful stop of 5s for any in-flight requests (the pause between levels is at the very least the graceful
    stop to prevent overlapping levels).
- My (crappy) machine specs are:
    - CPU: i7-4770 3.40 GHz
    - GPU: GTX 960 4 GB
    - RAM: 16 GB DDR3
- I ran the load tests across all three models twice. The tables show the average of both runs.
- I used Claude to create every summary table here from k6's output on both test runs.
- As the following results will show, 500 concurrent connections seems to be an extremely cursed number.

### Average Response Time

Time from sending a request to receiving a response (`http_req_duration`).

| Concurrent Connections | TPC | IOCP | IOCP + cache | IOCP vs TPC | Cache vs no cache | Overall |
|---:|---:|---:|---:|---:|---:|---:|
| 1 | 0.64 ms | 0.45 ms | 0.21 ms | −29% | −54% | −68% |
| 10 | 2.18 ms | 1.18 ms | 0.90 ms | −46% | −24% | −59% |
| 50 | 1.29 ms | 0.66 ms | 0.42 ms | −49% | −36% | −68% |
| 200 | 1.32 ms | 0.67 ms | 0.41 ms | −50% | −39% | −69% |
| 500 | 1.48 ms | 0.73 ms | 0.79 ms | −51% | +8% | −47% |
| 1,000 | 1.73 ms | 1.23 ms | 0.74 ms | −29% | −40% | −57% |

### p99 Response Time

99th percentile of response times.

| Concurrent Connections | TPC | IOCP | IOCP + cache |
|---:|---:|---:|---:|
| 1 | 0.98 ms | 1.02 ms | 1.01 ms |
| 10 | 5.01 ms | 4.06 ms | 4.32 ms |
| 50 | 3.08 ms | 2.00 ms | 1.66 ms |
| 200 | 3.44 ms | 2.00 ms | 1.60 ms |
| 500 | 6.66 ms | 2.12 ms | 17.30 ms |
| 1,000 | 10.70 ms | 14.41 ms | 3.46 ms |

> I can't figure out why IOCP + cache has horrible p99 response times at 500 concurrent users specifically. It happened in both test runs (test 1: `19.61 ms`, test 2: `14.99 ms`), yet the same build was fine at 1,000 concurrent users (test 1: `1.99 ms`, test 2: `4.93 ms`). IOCP's `14.41ms` at 1,000 concurrent users is from a single bad run (test 1: `2.33 ms`, test 2: `26.49 ms`).

### Throughput (req/s)

The number of requests per second.

| Concurrent Connections | TPC | IOCP | IOCP + cache |
|---:|---:|---:|---:|
| 1 | 330 req/s | 328 req/s | 366 req/s |
| 10 | 1,756 req/s | 1,947 req/s | 1,879 req/s |
| 50 | 1,725 req/s | 1,962 req/s | 1,964 req/s |
| 200 | 1,723 req/s | 1,946 req/s | 1,986 req/s |
| 500 | 1,720 req/s | 1,942 req/s | 1,928 req/s |
| 1,000 | 1,708 req/s | 1,870 req/s | 1,972 req/s |

> Once again, weird they have more or less the same throughput across all levels and yet different response times. Claude's guess is that there's missing time going into opening TCP connections on Windows.

### Summary

- **IOCP (no cache) vs. thread-per-connection (no cache):** **~50%** lower average response time from 10 to 500 concurrent connections.
- **In-memory file caching:** adding a file cache to IOCP lowered average response time by **~24-40%** (except at 500 connections for some reason, see comment above)
- **Combined (IOCP + cache vs thread-per-connection):** IOCP + caching has **~57-69%** lower average response time than thread-per-connection at every level except 500 connections.