# Index benchmark — local SQL Edge

## Environment and method

- Engine: Microsoft Azure SQL Edge Developer 15.0.2000.1574, ARM64.
- Rows: 100,000 online orders, 100,000 invoices, and 100,000 reviews.
- Date window: 2023-12-23 inclusive through 2024-12-23 exclusive. `index.sql` now derives an independent rolling one-year window from each table's latest row.
- Workload: the most frequently occurring customer or branch in that window; identical predicates before and after the covering index.
- Measurements: five consecutive runs per query with `STATISTICS IO/TIME`; medians are reported below. Actual execution plans were captured before and after.
- Logical reads were stable across all five runs. The local cache was warm; elapsed times are coarse and are reported only as supporting observations.

## Results

| Workload | Logical reads before → after | Reduction | Median CPU ms before → after | Median elapsed ms before → after | Plan change |
|---|---:|---:|---:|---:|---|
| Orders by customer and date | 1,570 → 3 | 99.8% | 11 → <1 | 11 → <1 | Clustered scan + sort → covering index seek |
| Invoice revenue by branch and date | 1,113 → 45 | 96.0% | 14 → 4 | 14 → 4 | Clustered scan + hash aggregate → covering index seek + stream aggregate |
| Reviews by customer and date | 2,253 → 3 | 99.9% | 12 → <1 | 11 → <1 | Clustered scan + sort → covering index seek |

`<1 ms` reflects SQL Server's millisecond-rounded `STATISTICS TIME` output, not a claim of zero execution cost. The reliable result in this small benchmark is the reduction in logical reads and the operator change in the captured plan.

## Captured plans

- `plans/orders_by_customer_date.before.sqlplan`
- `plans/orders_by_customer_date.after.sqlplan`
- `plans/revenue_by_branch_date.before.sqlplan`
- `plans/revenue_by_branch_date.after.sqlplan`
- `plans/reviews_by_customer_date.before.sqlplan`
- `plans/reviews_by_customer_date.after.sqlplan`
- `plans/summary.json` contains the raw five-run observations and engine metadata.

These are measured results for the local ARM64 SQL Edge development engine. They support the index choices for this dataset, but do not establish production latency or replace a repeat run on the deployment edition of SQL Server with its own workload and execution plans.
