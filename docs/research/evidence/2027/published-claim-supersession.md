# Published claim supersession contract (2027)

Related: #871, #48, #895. This is an audit/history capability, not authority to change a calendar event or infer cancellation.

The active inventory remains the exact output of the resolver. Each current claim is independently checked against evidence. The existing `retirements` mechanism remains restricted to demonstrably non-operative exclusions and is unchanged.

For a reviewed editorial change that removes a previously published exact key, retain its full original check (including its value, status, source observations, scope, explicit dates where applicable, and review history) in the published-verification batches. Add a `supersessions` entry with the original `productionId`, `scope`, `field`, `value`, a valid `reviewedOn`, nonempty `reason`, and one of:

- `changed-value`: provide `successor` containing the exact same identity/scope/field and replacement value. The successor must be reviewed separately and can itself be superseded in a later change.
- `removed-scope`: the identity has no active claims in that scope. Do not provide a successor.
- `removed-field`: the scope remains but the field no longer has an active claim. Do not provide a successor. This permits a deliberate, documented removal of an operative exclusion, without incorrectly classifying it as non-operative.

The audit rejects duplicates, active keys marked historical, dangling/cyclic links, backwards review dates, missing original or current successor reviews, mismatched identity/scope/field, invalid historical explicit dates and attempts to remove a scope/field that remains active. Original observations and metadata remain subject to validation. An inconclusive successor remains outstanding; the historic status is never carried forward automatically.

The JSON audit reports `supersededClaims` separately from `retiredExclusions`; both are accessible through the published event/source history and claim export. Neither contributes to current satisfaction totals. The contract protects records retained in the evidence batches; it cannot detect deliberate deletion of both a historical check and its supersession record without comparing Git history. Review changes against the previous published inventory and retain all prior keys and decisions.

Synthetic tests cover changed hours, narrowing a month exclusion, removed explicit scope, removed operative field, chained successors and negative cases. No actual market schedule is changed by this foundation PR. Individual editorial corrections must be separately reviewed with corresponding regression tests, index synchronization where relevant and CI.
