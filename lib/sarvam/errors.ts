export class SarvamError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "SarvamError";
  }
}

/** HTTP 402: the account is out of credits. Retrying will not help. */
export class CreditsExhaustedError extends SarvamError {
  constructor() {
    super("Sarvam credits are exhausted", 402);
    this.name = "CreditsExhaustedError";
  }
}

/** Our own daily spending cap was reached. No request was sent. */
export class CapReachedError extends SarvamError {
  constructor(spent: number, cap: number) {
    super(`Daily Sarvam cap reached (₹${spent.toFixed(2)} of ₹${cap})`);
    this.name = "CapReachedError";
  }
}
