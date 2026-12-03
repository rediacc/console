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
      const res = await (options.fetchImpl ?? fetch)(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(readInput()),
      });
      const body = (await res.json().catch(() => null)) as EstimateBody<R> | null;
      if (mine !== sequence) return;
      if (!res.ok || !body?.resolution) {
        view.showError(body?.error ?? errorLabel);
        return;
      }
      view.render(body.resolution);
    } catch {
      if (mine !== sequence) return;
      view.showError(errorLabel);
    }
  };
}
