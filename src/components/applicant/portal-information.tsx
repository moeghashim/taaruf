/** Guidance only: eligibility, consent and contact release remain server-owned. */
export function PortalInformation({ gender }: { gender: "male" | "female" }) {
  return <article id="information" className="portal-information" aria-labelledby="information-heading">
    <header>
      <h2 id="information-heading">Your guide to matching</h2>
      <p>Assalāmu ʿalaykum! Here’s how to take your next step with confidence.</p>
    </header>
    <div className="portal-information-sections">
      <section aria-labelledby="info-event">
        <h3 id="info-event">Send an event interest</h3>
        <p>In Applicant Interests, enter the Applicant #, check the first name shown, and choose Submit interest. You can submit up to three interests per event. Follow your portal’s instructions for eligibility and available slots.</p>
        <p>{gender === "female" ? "Your outgoing interests go privately to the team first. The team shares a review with the brother." : "Check Outbound Interests for your sent interests and next steps."}</p>
      </section>
      <section aria-labelledby="info-receive">
        <h3 id="info-receive">Review an interest you receive</h3>
        <p>Open Inbound Interests and read the information. Accept means you want to continue to bio review—not that you are matched. You will still need to give your final approval after reading the bio.</p>
      </section>
      <section aria-labelledby="info-approval">
        <h3 id="info-approval">Give final approval</h3>
        <p>Read the bio and requirements, then choose Approve or Final Approval when offered. Both people must approve, and the team must approve and share contact details. Check your portal notifications for the next step; an initial acceptance does not share contacts.</p>
      </section>
      <section aria-labelledby="info-matchmaker">
        <h3 id="info-matchmaker">Meet through a matchmaker</h3>
        <p>Opt in under Matchmaker Matching to be considered beyond events. When an introduction appears, review the profile and choose Agree to this introduction if interested. Opting in is not agreeing to a person: both must agree before the team shares contacts.</p>
      </section>
      <section aria-labelledby="info-choice">
        <h3 id="info-choice">Choose one match thoughtfully</h3>
        <p>You may send and receive several interests, but you can have only one active match at a time. Take time to consider compatibility before approving.</p>
      </section>
      <section aria-labelledby="info-withdraw">
        <h3 id="info-withdraw">If you do not want to continue</h3>
        <p>Use Decline or Withdraw when offered. A decline closes that connection without sharing contacts. Whether a submission slot returns depends on the stage; check the slots shown in your portal.</p>
        <p>If the action is unavailable, or contacts have already been shared, ask the team to help close the connection and check your availability.</p>
      </section>
    </div>
    <footer className="portal-information-help">
      <p>Need help? Email <a href="mailto:1plus1@plus1htx.org">1plus1@plus1htx.org</a>.</p>
    </footer>
  </article>;
}
