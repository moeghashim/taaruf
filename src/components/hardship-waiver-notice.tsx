export function HardshipWaiverNotice() {
  return (
    <p className="notice" role="note" aria-label="Financial hardship waiver">
      Need a financial hardship waiver? Click ‘Proceed to payment ($10)’ below to create your profile. When Stripe opens, you can close it without paying while you request a waiver. Email{" "}
      <a className="underline underline-offset-2 focus-visible:outline focus-visible:outline-2" href="mailto:1plus1@plus1htx.org">1plus1@plus1htx.org</a>{" "}
      so we can process your application accordingly.
    </p>
  );
}
