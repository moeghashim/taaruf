# Workbench ribbon cleanup

Preserves the deployed admin Inter Tight typography (13px desktop, 14px at widths ≤768px), existing ribbon padding/gaps and selected-review 16px padding. Selectors use the existing event-filter palette, 44px height, 8px inset and 6px radius; status and selection labels align above controls. Removes redundant selection instructions, requester/target summary and negative reciprocal message. Selected profile panels, stages, actions and positive mutual badges remain intact. No lifecycle, backend, schema, configuration or data change.

## Predeployment verification

Run `npx playwright test --config playwright.workbench7340.config.ts`. The configuration starts a local synthetic server; tests block external traffic and intercept all API requests. Shared setup blocks all WebSockets before navigation in every case and verifies interception and closure of local and external socket probes. Outputs and screenshots resolve inside the checkout at `test-results/workbench7340`. Tests cover six widths (320–1440), independent filters and selections, requester/target panels, mutual badges, guarded actions, empty/error states and incumbent typography. Also run `npm test`, `npx tsc --noEmit` and scoped ESLint. These checks do not assert that undeployed code is already on production.

## Mandatory post-deployment verification

Only after normal review, DCO and CI gates and authorized frontend release: confirm both www.1plus1match.com and taaruf.vercel.app resolve to the approved deployment. Verify desktop/mobile rendering with synthetic intercepted responses, retained controls/panels/mutual badges and absence of the three redundant lines. Never capture real applicant data or send real mutations. Record actual results separately; do not describe local checks as production verification.
