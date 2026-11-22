/**
 * Test catalog behind CI/CD runs and Test Insights: one profile per pipeline
 * that runs tests, the known flaky tests and the tests that fail for real.
 * Runs pick their failing tests from here, so a failed run, its log and the
 * flaky-test record all name the same test.
 */

import type { JobKind } from "./cicd-types"

export interface TestProfile {
  pipelineId: string
  repoId: string
  /** Unit suite. */
  suite: string
  framework: string
  tests: number
  /** Integration or end-to-end suite, when the pipeline has one. */
  integrationSuite?: string
  integrationFramework?: string
  integrationTests?: number
  /** Line coverage 30 days ago and today; runs interpolate between them. */
  coverageFrom: number
  coverageTo: number
  coverageThreshold: number
}

export const testProfiles: TestProfile[] = [
  {
    pipelineId: "pl-support-triage-ci",
    repoId: "repo-support-triage",
    suite: "unit",
    framework: "pytest",
    tests: 842,
    coverageFrom: 84.1,
    coverageTo: 86.4,
    coverageThreshold: 80,
  },
  {
    pipelineId: "pl-it-helpdesk-ci",
    repoId: "repo-it-helpdesk",
    suite: "unit",
    framework: "pytest",
    tests: 1126,
    coverageFrom: 79.8,
    coverageTo: 78.3,
    coverageThreshold: 80,
  },
  {
    pipelineId: "pl-ops-analyst-ci",
    repoId: "repo-ops-analyst",
    suite: "unit",
    framework: "pytest",
    tests: 614,
    coverageFrom: 88.2,
    coverageTo: 89.0,
    coverageThreshold: 85,
  },
  {
    pipelineId: "pl-change-risk-ci",
    repoId: "repo-change-risk",
    suite: "unit",
    framework: "pytest",
    tests: 508,
    coverageFrom: 90.6,
    coverageTo: 91.9,
    coverageThreshold: 85,
  },
  {
    pipelineId: "pl-policy-answers-ci",
    repoId: "repo-policy-answers",
    suite: "unit",
    framework: "pytest",
    tests: 437,
    coverageFrom: 81.5,
    coverageTo: 83.7,
    coverageThreshold: 80,
  },
  {
    pipelineId: "pl-agent-runtime-ci",
    repoId: "repo-agent-runtime",
    suite: "unit",
    framework: "go test",
    tests: 1418,
    integrationSuite: "integration",
    integrationFramework: "go test",
    integrationTests: 96,
    coverageFrom: 76.9,
    coverageTo: 78.8,
    coverageThreshold: 75,
  },
  {
    pipelineId: "pl-portal-web-ci",
    repoId: "repo-portal-web",
    suite: "unit",
    framework: "Vitest",
    tests: 2143,
    integrationSuite: "e2e",
    integrationFramework: "Playwright",
    integrationTests: 184,
    coverageFrom: 72.4,
    coverageTo: 71.2,
    coverageThreshold: 70,
  },
  {
    pipelineId: "pl-payments-svc-ci",
    repoId: "repo-payments-svc",
    suite: "unit",
    framework: "JUnit 5",
    tests: 1877,
    integrationSuite: "integration",
    integrationFramework: "Testcontainers",
    integrationTests: 212,
    coverageFrom: 87.3,
    coverageTo: 88.1,
    coverageThreshold: 85,
  },
]

export function getTestProfile(pipelineId: string) {
  return testProfiles.find((p) => p.pipelineId === pipelineId)
}

export interface CatalogTest {
  name: string
  suite: string
  file: string
  pipelineId: string
  /** Job kind that runs it: unit tests or the integration suite. */
  jobKind: Extract<JobKind, "test" | "integration">
  error: string
}

export interface FlakyTestSeed extends CatalogTest {
  id: string
  flakeRatePct: number
  quarantined: boolean
  ownerId: string
  avgDurationMs: number
  /** Days since the flake was first recorded. */
  firstSeenDays: number
}

export const flakyTestSeeds: FlakyTestSeed[] = [
  {
    id: "tst-0001",
    name: "test_router_falls_back_when_primary_times_out",
    suite: "unit",
    file: "tests/routing/test_fallback.py",
    pipelineId: "pl-support-triage-ci",
    jobKind: "test",
    error:
      "AssertionError: expected fallback model 'anthropic/claude-haiku-5.5', got 'anthropic/claude-sonnet-5.5'\n  elapsed 2.03s exceeded primary timeout 2.00s only after the assertion ran",
    flakeRatePct: 11.4,
    quarantined: false,
    ownerId: "u-002",
    avgDurationMs: 2140,
    firstSeenDays: 46,
  },
  {
    id: "tst-0002",
    name: "test_stream_cancellation_releases_tool_lease",
    suite: "unit",
    file: "tests/tools/test_leases.py",
    pipelineId: "pl-support-triage-ci",
    jobKind: "test",
    error:
      "asyncio.TimeoutError: lease 'crm.lookup' still held 500ms after cancellation",
    flakeRatePct: 4.2,
    quarantined: false,
    ownerId: "u-014",
    avgDurationMs: 860,
    firstSeenDays: 19,
  },
  {
    id: "tst-0003",
    name: "test_password_reset_flow_end_to_end",
    suite: "unit",
    file: "tests/flows/test_password_reset.py",
    pipelineId: "pl-it-helpdesk-ci",
    jobKind: "test",
    error:
      "httpx.ReadTimeout: mock identity provider did not answer within 5.0s\n  tests/flows/test_password_reset.py:88: in test_password_reset_flow_end_to_end",
    flakeRatePct: 17.8,
    quarantined: true,
    ownerId: "u-020",
    avgDurationMs: 5320,
    firstSeenDays: 71,
  },
  {
    id: "tst-0004",
    name: "test_ticket_dedup_under_concurrent_updates",
    suite: "unit",
    file: "tests/tickets/test_dedup.py",
    pipelineId: "pl-it-helpdesk-ci",
    jobKind: "test",
    error:
      "AssertionError: assert 2 == 1\n  duplicate incident drafts created by racing workers",
    flakeRatePct: 8.9,
    quarantined: false,
    ownerId: "u-020",
    avgDurationMs: 1470,
    firstSeenDays: 33,
  },
  {
    id: "tst-0005",
    name: "test_knowledge_citation_order_is_stable",
    suite: "unit",
    file: "tests/retrieval/test_citations.py",
    pipelineId: "pl-it-helpdesk-ci",
    jobKind: "test",
    error:
      "AssertionError: citation order differs: ['KB0010231', 'KB0010207'] != ['KB0010207', 'KB0010231']",
    flakeRatePct: 3.1,
    quarantined: false,
    ownerId: "u-002",
    avgDurationMs: 410,
    firstSeenDays: 12,
  },
  {
    id: "tst-0006",
    name: "test_sql_guard_blocks_cross_tenant_join",
    suite: "unit",
    file: "tests/semantic/test_sql_guard.py",
    pipelineId: "pl-ops-analyst-ci",
    jobKind: "test",
    error:
      "sqlglot.errors.ParseError: Invalid expression / Unexpected token. Line 1, Col: 212 (generated SQL varies with sampling seed)",
    flakeRatePct: 5.6,
    quarantined: false,
    ownerId: "u-001",
    avgDurationMs: 930,
    firstSeenDays: 27,
  },
  {
    id: "tst-0007",
    name: "test_risk_score_is_deterministic_for_same_change",
    suite: "unit",
    file: "tests/scoring/test_determinism.py",
    pipelineId: "pl-change-risk-ci",
    jobKind: "test",
    error:
      "AssertionError: risk score drifted between runs: 0.62 != 0.64 (tolerance 0.01)",
    flakeRatePct: 6.7,
    quarantined: false,
    ownerId: "u-004",
    avgDurationMs: 3110,
    firstSeenDays: 54,
  },
  {
    id: "tst-0008",
    name: "test_retriever_respects_document_acl",
    suite: "unit",
    file: "tests/retrieval/test_acl.py",
    pipelineId: "pl-policy-answers-ci",
    jobKind: "test",
    error:
      "AssertionError: restricted document 'hr-comp-bands-2026' returned for role 'employee' (index refresh raced the query)",
    flakeRatePct: 2.4,
    quarantined: false,
    ownerId: "u-007",
    avgDurationMs: 1240,
    firstSeenDays: 9,
  },
  {
    id: "tst-0009",
    name: "TestGateway_ToolCallBackpressure",
    suite: "integration",
    file: "test/gateway/backpressure_test.go",
    pipelineId: "pl-agent-runtime-ci",
    jobKind: "integration",
    error:
      "backpressure_test.go:141: expected 429 after 64 in-flight calls, got 200\n    --- FAIL: TestGateway_ToolCallBackpressure (12.41s)",
    flakeRatePct: 13.2,
    quarantined: false,
    ownerId: "u-010",
    avgDurationMs: 12400,
    firstSeenDays: 38,
  },
  {
    id: "tst-0010",
    name: "TestTracer_FlushOnShutdown",
    suite: "unit",
    file: "internal/tracing/exporter_test.go",
    pipelineId: "pl-agent-runtime-ci",
    jobKind: "test",
    error:
      "exporter_test.go:77: 3 spans dropped on shutdown; WARNING: DATA RACE in (*batcher).flush",
    flakeRatePct: 7.3,
    quarantined: false,
    ownerId: "u-018",
    avgDurationMs: 640,
    firstSeenDays: 22,
  },
  {
    id: "tst-0011",
    name: "TestRouter_FailoverPreservesIdempotencyKey",
    suite: "integration",
    file: "test/router/failover_test.go",
    pipelineId: "pl-agent-runtime-ci",
    jobKind: "integration",
    error:
      "failover_test.go:203: duplicate completion recorded for idempotency key 9f2c…; provider stub restarted mid-request",
    flakeRatePct: 3.8,
    quarantined: true,
    ownerId: "u-010",
    avgDurationMs: 8900,
    firstSeenDays: 63,
  },
  {
    id: "tst-0012",
    name: "checkout › applies saved payment method after SSO redirect",
    suite: "e2e",
    file: "e2e/checkout/saved-payment.spec.ts",
    pipelineId: "pl-portal-web-ci",
    jobKind: "integration",
    error:
      "TimeoutError: locator.click: Timeout 15000ms exceeded.\n  waiting for getByRole('button', { name: 'Pay now' })\n    at e2e/checkout/saved-payment.spec.ts:41:52",
    flakeRatePct: 21.6,
    quarantined: false,
    ownerId: "u-014",
    avgDurationMs: 18700,
    firstSeenDays: 15,
  },
  {
    id: "tst-0013",
    name: "assistant › streams helpdesk answer into the side panel",
    suite: "e2e",
    file: "e2e/assistant/stream.spec.ts",
    pipelineId: "pl-portal-web-ci",
    jobKind: "integration",
    error:
      'Error: expect(locator).toContainText(expected) failed\n  Expected substring: "reset link"\n  Received: "" (stream opened after the assertion timeout)',
    flakeRatePct: 9.4,
    quarantined: false,
    ownerId: "u-017",
    avgDurationMs: 11200,
    firstSeenDays: 29,
  },
  {
    id: "tst-0014",
    name: "useApprovals › refetches when the tab regains focus",
    suite: "unit",
    file: "src/hooks/use-approvals.test.ts",
    pipelineId: "pl-portal-web-ci",
    jobKind: "test",
    error:
      "AssertionError: expected fetch to have been called 2 times, but got 1 time (fake timers advanced before the focus event)",
    flakeRatePct: 4.9,
    quarantined: false,
    ownerId: "u-017",
    avgDurationMs: 310,
    firstSeenDays: 41,
  },
  {
    id: "tst-0015",
    name: "RetryHandlerIT.retriesIdempotentCaptureAfterGatewayTimeout",
    suite: "integration",
    file: "src/integrationTest/kotlin/payments/RetryHandlerIT.kt",
    pipelineId: "pl-payments-svc-ci",
    jobKind: "integration",
    error:
      "org.opentest4j.AssertionFailedError: expected: <CAPTURED> but was: <PENDING>\n\tat payments.RetryHandlerIT.retriesIdempotentCaptureAfterGatewayTimeout(RetryHandlerIT.kt:112)\n  Caused by: java.net.SocketTimeoutException: Read timed out (wiremock latency fixture 3000ms)",
    flakeRatePct: 15.7,
    quarantined: false,
    ownerId: "u-011",
    avgDurationMs: 9600,
    firstSeenDays: 24,
  },
  {
    id: "tst-0016",
    name: "LedgerRepositoryIT.concurrentPostingsKeepBalanceConsistent",
    suite: "integration",
    file: "src/integrationTest/kotlin/ledger/LedgerRepositoryIT.kt",
    pipelineId: "pl-payments-svc-ci",
    jobKind: "integration",
    error:
      "org.postgresql.util.PSQLException: ERROR: deadlock detected\n  Detail: Process 412 waits for ShareLock on transaction 9912; blocked by process 409.",
    flakeRatePct: 6.1,
    quarantined: false,
    ownerId: "u-006",
    avgDurationMs: 7300,
    firstSeenDays: 58,
  },
  {
    id: "tst-0017",
    name: "WebhookSignatureTest.rejectsReplayedEventOutsideTolerance",
    suite: "unit",
    file: "src/test/kotlin/webhooks/WebhookSignatureTest.kt",
    pipelineId: "pl-payments-svc-ci",
    jobKind: "test",
    error:
      "org.opentest4j.AssertionFailedError: expected: <REJECTED> but was: <ACCEPTED> (clock skew of 301s is inside tolerance when the test crosses a second boundary)",
    flakeRatePct: 2.9,
    quarantined: false,
    ownerId: "u-011",
    avgDurationMs: 180,
    firstSeenDays: 17,
  },
]

/** Tests that break because the change is wrong, not because they are flaky. */
export const regressionTests: CatalogTest[] = [
  {
    name: "test_priority_mapping_for_vip_requesters",
    suite: "unit",
    file: "tests/triage/test_priority.py",
    pipelineId: "pl-support-triage-ci",
    jobKind: "test",
    error:
      "AssertionError: assert 'P3' == 'P2'\n  VIP requester should raise priority by one level\n  tests/triage/test_priority.py:57: AssertionError",
  },
  {
    name: "test_draft_reply_never_includes_internal_notes",
    suite: "unit",
    file: "tests/drafting/test_redaction.py",
    pipelineId: "pl-support-triage-ci",
    jobKind: "test",
    error:
      "AssertionError: internal note leaked into customer draft: '[internal] refund already approved by finance'",
  },
  {
    name: "test_access_request_requires_manager_approval",
    suite: "unit",
    file: "tests/flows/test_access_request.py",
    pipelineId: "pl-it-helpdesk-ci",
    jobKind: "test",
    error:
      "AssertionError: tool 'iam.grant_access' called without approval step\n  expected call order ['approvals.request', 'iam.grant_access']",
  },
  {
    name: "test_metric_resolution_uses_verified_definitions_only",
    suite: "unit",
    file: "tests/semantic/test_resolution.py",
    pipelineId: "pl-ops-analyst-ci",
    jobKind: "test",
    error:
      "KeyError: 'mttr_hours'\n  semantic layer returned draft entity sem-mttr-draft instead of the verified one",
  },
  {
    name: "test_emergency_change_is_always_high_risk",
    suite: "unit",
    file: "tests/scoring/test_rules.py",
    pipelineId: "pl-change-risk-ci",
    jobKind: "test",
    error:
      "AssertionError: assert 'Moderate' == 'High'\n  emergency changes must never score below High",
  },
  {
    name: "test_answer_cites_only_published_articles",
    suite: "unit",
    file: "tests/answers/test_citations.py",
    pipelineId: "pl-policy-answers-ci",
    jobKind: "test",
    error:
      "AssertionError: answer cited retired article KB0010188\n  expected citations ⊆ published set",
  },
  {
    name: "TestGuardrailHook_BlocksBeforeToolDispatch",
    suite: "unit",
    file: "internal/guardrails/hook_test.go",
    pipelineId: "pl-agent-runtime-ci",
    jobKind: "test",
    error:
      "hook_test.go:96: tool dispatched before guardrail verdict\n    got order [dispatch verdict], want [verdict dispatch]\n--- FAIL: TestGuardrailHook_BlocksBeforeToolDispatch (0.04s)",
  },
  {
    name: "TestGateway_MCPSessionResume",
    suite: "integration",
    file: "test/gateway/mcp_resume_test.go",
    pipelineId: "pl-agent-runtime-ci",
    jobKind: "integration",
    error:
      "mcp_resume_test.go:58: session resumed with stale capability set: missing 'tools/list_changed'",
  },
  {
    name: "ApprovalCard › disables approve for the requester",
    suite: "unit",
    file: "src/components/approval-card.test.tsx",
    pipelineId: "pl-portal-web-ci",
    jobKind: "test",
    error:
      'Error: expect(element).toBeDisabled()\n  Received element is not disabled:\n    <button data-slot="button">Approve</button>',
  },
  {
    name: "catalog › orders a laptop with a cost-centre override",
    suite: "e2e",
    file: "e2e/catalog/order-laptop.spec.ts",
    pipelineId: "pl-portal-web-ci",
    jobKind: "integration",
    error:
      'Error: expect(page).toHaveURL(expected) failed\n  Expected pattern: /\\/requests\\/REQ\\d+/\n  Received string:  "https://staging.portal.agentops.dev/catalog/checkout?error=cost_centre"',
  },
  {
    name: "RefundServiceTest.partialRefundCannotExceedCapturedAmount",
    suite: "unit",
    file: "src/test/kotlin/refunds/RefundServiceTest.kt",
    pipelineId: "pl-payments-svc-ci",
    jobKind: "test",
    error:
      "org.opentest4j.AssertionFailedError: Expected payments.RefundExceedsCaptureException to be thrown, but nothing was thrown.\n\tat payments.refunds.RefundServiceTest.partialRefundCannotExceedCapturedAmount(RefundServiceTest.kt:84)",
  },
  {
    name: "SettlementBatchIT.closesBatchAtCutoffInMerchantTimezone",
    suite: "integration",
    file: "src/integrationTest/kotlin/settlement/SettlementBatchIT.kt",
    pipelineId: "pl-payments-svc-ci",
    jobKind: "integration",
    error:
      "org.opentest4j.AssertionFailedError: expected: <2026-11-04T23:00Z> but was: <2026-11-05T00:00Z>\n\tat payments.settlement.SettlementBatchIT.closesBatchAtCutoffInMerchantTimezone(SettlementBatchIT.kt:66)",
  },
]
