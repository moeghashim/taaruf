# 1 Plus 1 Matching & Taaruf

A premium Islamic matchmaking registration platform. Collects registrations with $10 Stripe payments, supports event-specific male/female capacity and waitlists, and includes a full admin dashboard.

## Tech Stack

- **Next.js 15** (App Router)
- **Convex** (real-time database)
- **TanStack React Form v1** (form handling with validation)
- **Stripe** ($10 payment checkout)
- **shadcn/ui** + Tailwind CSS (UI components)

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Set up Convex

```bash
npx convex dev
```

This will prompt you to create a Convex project and set `NEXT_PUBLIC_CONVEX_URL` in your `.env.local`.

### 3. Configure environment variables

Copy [.env.example](.env.example) to `.env.local` and fill in its documented variables. Follow its separate Next server and Convex credential configuration instructions.

### 4. Run development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### 5. Set up Stripe webhook (for local dev)

```bash
stripe listen --forward-to localhost:3000/api/webhook
```

## Pages

| Route | Description |
|-------|-------------|
| `/` | Landing page with open/waitlist labels |
| `/register` | Registration form |
| `/privacy` | Public privacy policy, linked from the homepage footer and normal/event signup forms |
| `/success` | Payment success page |
| `/cancelled` | Payment cancelled page |
| `/admin` | Admin dashboard (password protected) |
| `/me` | Applicant portal with Overview, Applicant Interests, My Profile, Matchmaker Matching, and Information |
| `/admin/profile-links` | Make a link and manage external grants; see the [external share guide](docs/external-profile-shares.md) |
| `/profile-link/[token]` | Selected-field V2 recipient view; see the [external share guide](docs/external-profile-shares.md) |
| `/external-share/[token]` | Limited read-only profile link; see the [external share guide](docs/external-profile-shares.md) |

The applicant portal opens on Overview (`/me#overview`). Use Applicant Interests (`/me#applicant-interests`) for interest activity, My Profile (`/me#profile`) for profile edits, Matchmaker Matching (`/me#matchmaker-matching`) for introductions, and Information (`/me#information`) for the matching guide tailored to brothers or sisters. Event registrations remain on Overview. Applicant Interests includes a non-blocking reminder linking to Information; the matching guide introduces event check-in before submitting an interest. These are guidance-only UI changes and do not change eligibility.

In admin Events, choose **Default audience** to keep existing access rules or **Selected applicants only** to restrict access. Search by name, applicant number, or profile ID, then add or remove applicants. The picker counts unselected search results, using “1 applicant available” for a single result. When more than 30 match, it shows the first 30 and reports “Showing X of Y applicants” with guidance to refine the search. For an existing event, changes stay in pending review until you choose **Confirm additions** for additions without removals, or **Confirm audience changes** for other drafts. Use **Undo** to discard a pending addition or **Cancel pending changes** to discard the draft. If another admin changes the audience, cancel pending changes and review the current audience before confirming again. For a new event, choose **Create**. An empty selected list permits no applicants; admins retain management access. Audience confirmation changes access only: it creates no enrollment and sends or queues no emails. Selection does not bypass approval, registration dates, capacity, payment, or consent requirements. Selected events are hidden from anonymous and unselected visitors, including direct registration links; selected applicants register through their signed-in portal. See the [backend access contract](docs/selected7733-backend-contract.md) for enforcement, retained-record behavior and restrictions on converting previously emailed public events.

At the top of the applicant portal, eligible applicants with completed profiles see a banner listing upcoming events currently open for registration, including selected events only when authorized. Events with an existing enrollment in any status are excluded. **View event** jumps to the existing Events section; **Register** uses the normal registration flow, including waitlisting for full events, and a successful registration removes that notice immediately. **Dismiss** hides only that applicant's notice for that event in the current browser; newly available events and other accounts have independent notices. Dismissed events remain available in Events. If browser storage is unavailable, dismissal lasts for the visit.

Event-interest withdrawals are limited to three successful applicant withdrawals per applicant/event, counted only after backend activation. See the [withdrawal policy, endpoint audit and rollout/rollback plan](docs/withdrawal-limit7165.md). Existing Keep Open withdrawal eligibility is preserved.

For the temporary yellow confirmation shown after a successful interest withdrawal, see the [withdrawal receipt guide](docs/withdrawal-ribbon7579.md).

For profile reviews, participant approvals, and final admin contact release, see the [interest workflow guide](docs/female-website-interest-flow.md). For confirming a choice, held connections and reopening, see the [final approval commitment policy](docs/final-approval-commitment.md). For event queue and confirmation behavior, see [event-only waitlists](docs/event-only-waitlists-review.md#implemented). For submission photo choices and revocation, see [photo consent](docs/issue58-photo-consent.md#behavior). For invalidated links and fresh sign-in recovery, see [capability cutoff and recovery](docs/capability-cutoff-recovery.md).

See [private participant decision notes](docs/private-decision-notes.md) for required reasons, covered actions, withdrawal exclusions, and admin access to the answers.

In the admin profile list, the **Pending more information** badge appears immediately to the right of **Pending** for flagged, unarchived pending applicants. Open the applicant’s profile to turn the flag on or off; the list has no flag toggle. Existing saved flags are preserved. The flag does not change Pending membership, counts, filters, pagination, approval status, or email behavior.

Use `/admin/workbench` to review interests and matches. See the [workbench guide](docs/workbench7235.md) for independent ribbon selections, filters, and administrative actions, and the [event-filter reference](docs/workbench-event-filter.md) for event provenance and loading behavior.

## Create GitHub Repo & Deploy

```bash
# Create private repo and push
gh repo create moeghashim/taaruf-app --private --source=. --push

# Deploy to Vercel
npx vercel
```

Then add your environment variables in the Vercel dashboard and set the Convex deployment URL.
