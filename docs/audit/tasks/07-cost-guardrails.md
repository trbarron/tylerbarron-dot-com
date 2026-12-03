# 07 — Confirm budget-alert delivery

On 12 November, AWS limited API traffic to 50 requests per second with a burst of 100. The USD 5 monthly budget sends alerts at 80% and 100% of actual spend and at 100% of forecast spend. Spending can continue after an alert. Keep the current settings. Observed Lambda concurrency reached 56, above the proposed cap of 20.

## Remaining check

With AWS read access, inspect the existing budget's notification subscribers without
printing private addresses. Confirm with the owner that the destination is current
and that budget notifications reach them. Do not create another budget, change the
amount or tune concurrency as part of this task. If delivery needs repair, report
the concrete problem before changing subscriptions.

## Done when

The owner confirms the budget destination and delivery, or explicitly accepts leaving
that check undone. Record the outcome in `docs/deployment.md` and the audit index.
