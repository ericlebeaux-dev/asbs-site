# Weekly executive report template

Generate the filled copy from the private dashboard or `GET /api/reports/weekly` after signing in. Do not type estimated traffic or revenue into the blanks. If a source says not connected, leave the figure blank.

Period: ____________ through ____________
Generated: ____________
Environment: staging / production

## Website

- Page views recorded by the ASBS server: ____________
- Consultation CTA clicks (`consult_cta_click`): ____________
- Intake sessions (unique `sessionId` on `intake_view`; if none, the raw event count): ____________
- Intake starts: ____________
- Intake submit success events: ____________
- Intake submit error events, by coarse class only: ____________
- Accepted intake records (new records; a retried submission id is not a new record): ____________
- Conversion = accepted intake records / intake sessions. Under 100 intake sessions, call the rate directional.
- Mobile / tablet / desktop mix from those events: ____________
- Qualified leads marked in the pipeline (`qualified_lead`): ____________
- Consultations completed in the pipeline (`consultation_completed`): ____________
- Google Analytics: not connected until a measurement ID is added. Do not copy a number from memory.
- Do not put form text, names, emails, or phone numbers in this scorecard.

## Pipeline

- New leads: ____________
- Consultations booked: ____________
- Consultations completed: ____________
- Proposals sent: ____________
- Won / lost: ____________
- Active customers: ____________
- Vendor registrations: ____________

## Money

- Verified collected revenue (owner-attested or a future Stripe import): ____________
- Expenses: not connected
- Gross profit / net profit: not connected
- Outstanding invoices: not connected
- Recurring revenue: not connected (package subscriptions are off)

## Operations

- Follow-ups due: ____________
- Open engagements: ____________
- Problems: ____________

## Three actions for next week

1. ____________
2. ____________
3. ____________

The dashboard fills those three actions from server state, such as a missing calendar connection or a lead waiting more than two days. Replace them if you want different actions. Do not email this report automatically until the recipients and the sending mailbox are approved.
