/** Guidance only: eligibility, consent and contact release remain server-owned. */
export function PortalInformation({ gender }: { gender: "male" | "female" }) {
  return <article id="information" className="portal-information" aria-labelledby="information-heading">
    <header>
      <h2 id="information-heading">Your guide to matching</h2>
      <p>Assalāmu ʿalaykum! Whether you meet someone at an event or receive a matchmaker introduction, take your time, read carefully, and choose thoughtfully.</p>
      <p><strong>An interest starts a review—not a match.</strong> You can have only one active match at a time, not just one match for life. Both applicants must give final approval, and the team must approve contact sharing.</p>
    </header>
    <div className="portal-information-sections">
      <section aria-labelledby="info-event">
        <h3 id="info-event">Event-based matching</h3>
        <ol>
          <li><strong>Get ready.</strong> Complete My Profile and check your event registration in Overview. Event approval is separate from approval of your applicant profile. To submit interest, your event participation must be approved, confirmed and checked in, and submissions must be open for that event. Registering or confirming alone is not enough. Responding to interests and giving final approval also require an approved applicant profile.</li>
          <li><strong>Send an interest.</strong> In Applicant Interests, enter the Applicant # under Submit Interest, check the first name shown, then choose Submit interest. The current limit is three submitted interests per event. Use the available slots shown in your portal; receiving an interest is separate from submitting one.</li>
          <li>{gender === "female" ? <><strong>Your outgoing interests start privately.</strong> They are documented for the team in Private Documented Interests, not immediately sent to the brother. The team must share a review with him. His initial acceptance opens bio review; he still needs to give final approval, and you must also explicitly approve when asked.</> : <><strong>Follow your sent interests.</strong> Outbound Interests shows your submissions and next steps. The sister can review your interest. If she accepts, you both proceed to bio review—you must still give your own final approval. If a sister’s interest is shared with you by the team, your initial Accept is also separate from your final approval.</>}</li>
          <li><strong>Review interests you receive.</strong> Open Inbound Interests and read the available information. Choose Accept to continue to bio review, or Decline if you do not want to proceed. Accept does not share contact details or replace final approval. If Keep Open is available, check the expiry shown on that connection rather than assuming it stays open indefinitely.</li>
          <li><strong>Read the bio, then decide.</strong> Review the bio and requirements before choosing Approve or Final Approval, depending on the screen. To stop, choose Decline or Decline After Bio. Sending interest, mutual interest and initial acceptance are not substitutes for final approval.</li>
          <li><strong>Wait for the team.</strong> Even after you both approve, contact details remain private until the team approves and releases them. Check the connection for your next step; acceptance or a notification alone does not mean contacts are ready.</li>
        </ol>
      </section>
      <section aria-labelledby="info-decline">
        <h3 id="info-decline">If either person declines</h3>
        <p>That connection closes without contact sharing. No further response is needed for that closed connection. A decline is not a judgment of your worth—please respect the decision and consider other eligible connections thoughtfully.</p>
        <p>A declined interest does not automatically return a submission slot. Do not assume a closed connection will reopen or that you can immediately submit again. Check your available actions and ask the team if you need help.</p>
      </section>
      <section aria-labelledby="info-matchmaker">
        <h3 id="info-matchmaker">Matchmaker introductions</h3>
        <ol>
          <li><strong>Choose to be considered.</strong> In Matchmaker Matching, select the background-matching consent checkbox if you want the team to consider you beyond events. Event attendance is not required for this pathway. Both applicants must be approved, have complete profiles, be actively searching, available and opted in before the team presents an introduction. Opting in is not agreement to a particular person.</li>
          <li><strong>Review the proposed introduction.</strong> It appears in Matchmaker Matching when the team presents it. Read the profile and requirements. A proposal is not confirmed contact sharing.</li>
          <li><strong>Give your own agreement.</strong> Choose Agree to this introduction if you want to proceed, or Withdraw if you do not. Both applicants must agree, then an admin must explicitly release contact details. Your agreement alone does not release them.</li>
          <li><strong>Keep the team updated.</strong> After contacts are shared, use Your follow-up status: Contact made, Still getting to know each other, Not proceeding or Engaged. This records your update; it does not replace the other person’s response or automatically close the match.</li>
        </ol>
      </section>
      <section aria-labelledby="info-choice">
        <h3 id="info-choice">Several interests, one active match</h3>
        <p>You may send and receive several interests, but you cannot proceed with multiple active matches. Consider compatibility and readiness before giving final approval. An existing active match can block a new connection from moving forward across both event-based and matchmaker matching.</p>
        <p>Other interests may wait while you are unavailable; do not assume they will all progress automatically. A closed past match is not a lifetime ban. If a connection has ended, check its status and your availability with the team before pursuing another match.</p>
      </section>
      <section aria-labelledby="info-withdraw">
        <h3 id="info-withdraw">Withdrawing, closing and availability</h3>
        <ul>
          <li><strong>Early event interest:</strong> use Withdraw only when shown. It closes the interest and cannot be undone. An eligible early withdrawal of a portal-submitted interest returns its submission slot. Withdrawal is not available at every stage; after initial acceptance, use the review’s decline action if offered. Once your final approval is recorded, contact the team if your decision changes.</li>
          <li><strong>Event connection after contact sharing:</strong> use Close Connection when available to end it and remove the profile from your dashboard. It clears that match’s availability block, but does not return a submission slot or take back contact details already shared. Other eligibility checks still apply.</li>
          <li><strong>Matchmaker introduction before contact sharing:</strong> Withdraw closes that introduction, even if you previously agreed. It does not change your consent for future background matches. Other eligibility and availability checks still apply.</li>
          <li><strong>Matchmaker introduction after contact sharing:</strong> Withdraw is no longer available and shared-contact records are retained. Update Your follow-up status and ask the team about ending the match and checking availability. Not proceeding does not automatically close the match or free you for another.</li>
          <li><strong>Future matchmaker consideration:</strong> uncheck the background-matching consent box to opt out. This affects future introductions only; it does not withdraw an existing introduction or erase shared-contact records.</li>
          <li><strong>Pause is not withdrawal:</strong> if Pause or Resume is offered, use it for that connection’s review. Resuming does not bypass final approval or admin contact sharing.</li>
          <li><strong>Event attendance:</strong> the event’s Withdraw button in Overview is separate from an interest or match. It releases your event place or waitlist position, not a refund request. It may affect event-interest eligibility.</li>
          <li><strong>Archived profile:</strong> you cannot participate in new matching while archived. Ask the team about restoring availability; changing a preference does not restore an archived profile.</li>
        </ul>
      </section>
      <section aria-labelledby="info-notifications">
        <h3 id="info-notifications">Notifications and next steps</h3>
        <p>Check your portal’s notifications and the relevant connection for review requests, decisions and contact-sharing updates. Follow the action currently shown; some connections may be waiting on the other applicant or the team.</p>
        <p>Email availability depends on the workflow and your settings. Do not rely on an email arriving for every change. In Matchmaker Matching, you can manage “Email me about matchmaker suggestions and opt-in reminders.” Keep your contact information up to date in My Profile.</p>
        <p>{gender === "male" ? "Once contact details are released, reach out with a respectful introduction and clear intentions." : "Once contact details are released, please expect the brother to reach out with a respectful introduction."} If a review is unavailable, a status seems wrong, or you are unsure what to do, ask the team rather than submitting duplicate interests.</p>
      </section>
    </div>
    <footer className="portal-information-help">
      <h3>Need a hand?</h3>
      <p>We’re here to help with eligibility, decisions, withdrawals and next steps. Include your Applicant # and a brief description, without sharing another applicant’s private details.</p>
      <p>Email <a href="mailto:1plus1@plus1htx.org">1plus1@plus1htx.org</a>.</p>
    </footer>
  </article>;
}
