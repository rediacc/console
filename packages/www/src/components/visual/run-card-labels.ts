/**
 * The chrome strings of RunCardMock, read from the locale catalog.
 *
 * A page fills them from its own translator:
 *
 *   const { t } = createTranslator(lang);
 *   <RunCardMock labels={runCardLabels(t)} ... />
 *
 * `rowsCount` stays a template: the catalog value carries the `{{count}}`
 * placeholder (the translator's interpolation syntax) and RunCardMock fills it
 * with the number of rows it renders.
 */
export interface RunCardLabels {
  result: string;
  steps: string;
  output: string;
  status: string;
  rowsCount: string;
}

export function runCardLabels(t: (key: string) => string): RunCardLabels {
  return {
    result: t('visual.runCard.result'),
    steps: t('visual.runCard.steps'),
    output: t('visual.runCard.output'),
    status: t('visual.runCard.status'),
    rowsCount: t('visual.runCard.rowsCount'),
  };
}
