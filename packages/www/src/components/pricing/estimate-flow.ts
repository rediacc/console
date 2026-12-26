/** The estimate request and its three outcomes, apart from the DOM so a test can drive every path. */

export interface EstimateView<R> {
  /** Shows the "loading" label in the price area. */
  showLoading(): void;
  /** Drops the loading label and shows the message; a failed estimate must never leave the label behind. */
  showError(message: string): void;
  render(resolution: R): void;
}

interface EstimateBody<R> {
  resolution?: R;
  error?: string;
}

/**
 * The request's outcome: a resolution when the answer was ok and carried one, else the translated message. The
 * server's own error text (a validation message such as `eligibility.kind: Invalid option`) is never shown.
 */
async function post<R>(
  fetchImpl: typeof fetch,
  url: string,
  input: unknown,
  errorLabel: string
): Promise<{ resolution?: R; error: string }> {
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const body = (await res.json().catch(() => null)) as EstimateBody<R> | null;
  if (res.ok && body?.resolution) return { resolution: body.resolution, error: '' };
  return { error: errorLabel };
}

export function createEstimator<R>(options: {
  url: string;
  errorLabel: string;
  readInput: () => unknown;
  view: EstimateView<R>;
  fetchImpl?: typeof fetch;
}): () => Promise<void> {
  const { url, errorLabel, readInput, view } = options;
  let sequence = 0;
  return async () => {
    const mine = ++sequence;
    view.showLoading();
    try {
      const outcome = await post<R>(options.fetchImpl ?? fetch, url, readInput(), errorLabel);
      if (mine !== sequence) return;
      if (outcome.resolution) view.render(outcome.resolution);
      else view.showError(outcome.error);
    } catch {
      if (mine !== sequence) return;
      view.showError(errorLabel);
    }
  };
}
