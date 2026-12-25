import { createEstimator } from './estimate-flow';

/** The elements the estimate flow writes to; real DOM elements satisfy these, and so does a plain object in a test. */
interface TextTarget {
  textContent: string | null;
}
interface ErrorTarget extends TextTarget {
  hidden: boolean;
}

/** The calculator's estimator with its loading and failure views bound to the price and error elements. */
export function createCalculatorEstimator<R>(options: {
  url: string;
  labels: { loading: string; error: string };
  readInput: () => unknown;
  priceEl: TextTarget;
  errorEl: ErrorTarget;
  render: (resolution: R) => void;
  /** The figures below the price are those of another question: from the next request on, until an answer is shown. */
  setStale: (on: boolean) => void;
  fetchImpl?: typeof fetch;
}): () => Promise<void> {
  const { labels, priceEl, errorEl } = options;
  return createEstimator<R>({
    url: options.url,
    errorLabel: labels.error,
    readInput: options.readInput,
    fetchImpl: options.fetchImpl,
    view: {
      showLoading: () => {
        options.setStale(true);
        priceEl.textContent = labels.loading;
      },
      // A failed estimate drops the "loading" label so the price area is not stuck beside the error.
      showError: (message) => {
        priceEl.textContent = '';
        errorEl.textContent = message;
        errorEl.hidden = false;
      },
      render: (resolution) => {
        options.setStale(false);
        options.render(resolution);
      },
    },
  });
}
