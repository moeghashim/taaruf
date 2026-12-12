export function HardshipWaiverNotice() {
  return (
    <p className="notice" role="note" aria-label="Financial hardship waiver">
      Need a financial hardship waiver? Click <strong>‘Proceed to payment ($10)’</strong> below to create your profile. When Stripe opens, email{" "}
      <a className="underline underline-offset-2 focus-visible:outline focus-visible:outline-2" href="mailto:1plus1@plus1htx.org"><strong>1plus1@plus1htx.org</strong></a>{" "}
      so we can process your application accordingly. No other action is required from your end.
    </p>
  );
}
