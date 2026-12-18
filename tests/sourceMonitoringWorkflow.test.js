/** @jest-environment node */
import {readFileSync} from "node:fs";
const workflow=readFileSync(".github/workflows/source-monitoring.yml","utf8");
const [disabled,monitor]=workflow.split("\n  monitor:");
test("monitoring is scheduled and manually dispatchable only behind main and explicit opt-in",()=>{
 expect(workflow).toContain("cron: '17 6,18 * * *'");
 expect(workflow).toContain("workflow_dispatch:");
 expect(workflow).not.toMatch(/\n {2}(push|pull_request|pull_request_target|workflow_run):/);
 for(const job of [disabled,monitor]){
  expect(job).toContain("github.repository == 'SachinKainth/greater-london-markets-events-calendar'");
  expect(job).toContain("github.ref == 'refs/heads/main'");
 }
 expect(disabled).toContain("vars.SOURCE_MONITORING_ENABLED != 'true'");
 expect(monitor).toContain("vars.SOURCE_MONITORING_ENABLED == 'true'");
 expect(disabled).not.toContain("secrets.");
 expect(disabled).not.toContain("actions/checkout");
});
test("scheduled execution is bounded and does not cancel another monitoring run",()=>{
 expect(workflow).toContain("group: source-monitoring-pilot");
 expect(workflow).toContain("cancel-in-progress: false");
 expect(monitor).toContain("timeout-minutes: 20");
 expect(disabled).toContain("permissions: {}");
 expect(monitor).toContain("contents: read");
 expect(monitor).not.toMatch(/:\s+write\s*$/m);
 expect(monitor).toContain("ref: ${{ github.sha }}");
 expect(monitor).toContain("persist-credentials: false");
 expect(monitor).toContain("npm ci --ignore-scripts --no-audit --no-fund");
});
test("only the protected execution step receives dedicated monitoring secrets",()=>{
 const [setup,run]=monitor.split("- name: Run protected monitoring operation");
 expect(setup).not.toContain("secrets.");
 const secretNames=[...run.matchAll(/secrets\.([A-Z_]+)/g)].map(m=>m[1]).sort();
 expect(secretNames).toEqual(["SOURCE_MONITORING_EMAIL_FROM","SOURCE_MONITORING_EMAIL_TO","SOURCE_MONITORING_PUBLICATION_TOKEN","SOURCE_MONITORING_RESEND_TOKEN","SOURCE_MONITORING_STORAGE_TOKEN"]);
 expect(run).toContain("run: node scripts/evidence/run-source-monitoring.js");
 expect(workflow).not.toMatch(/continue-on-error|CUTOVER_|GITHUB_TOKEN:/);
});
