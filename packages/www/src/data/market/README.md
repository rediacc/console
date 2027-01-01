# The shared list of vendor facts

What other tools do and cost, once, with the page that says so. The pricing page's comparison section reads it through `comparisonTable()` (`table.ts`), the solution, role and sector pages through `pageContentFor()` (`page-content.ts`). A changed fact needs one edit, here; a changed sentence one per language in the catalog.

| File | Holds |
|---|---|
| `tools.ts` | the tools the site may name |
| `sources.ts` | one record per page read, with the day it was read |
| `capabilities.ts` | one row label per idea |
| `facts.ts` | one answer per tool and capability |
| `page-facts.ts`, `page-sources.ts`, `page-sources-backup.ts` | the answers and pages read for the solution, role and sector pages; part of the two lists above |
| `statements.ts` | the sentences of those pages' source lists, each with its page; a fact names its sentence in `cite` |
| `page-tables.ts` | which tools and rows each of those pages compares, and which answers its own sentence repeats (`says`) |
| `prices.ts` | vendors' list prices, also those inside a page's sentence (`{{s3Egress}}`), never Rediacc's (those are in `@rediacc/shared/subscription/constants`) |
| `comparisons.ts` | which tools and rows a table shows |
| `restrictions.ts` | the page languages without any comparison by name (this section and the tables of the solution, role and sector pages), each with its reason |
| `age.ts` | how old a reading may be |

Words for readers are in the catalog under `market.*`. A solution, role or sector page keeps in its own catalog only its wording: the title, the sentence above the table, each row's heading and the words of Rediacc's own cell. `npm run check:ci-market-facts` holds the list to its rules.

## Reading a page again

1. Save the page as served (`curl -sSL --compressed`) with its address and the UTC date, outside the repository. The
   copy is the evidence if a vendor disputes a statement. It is not committed: the text belongs to the vendor.
2. Find every fact and price that names the source. Correct what changed.
3. Set `checkedOn` to the day of the reading. Set `recheckOn` when the vendor has announced a change for a later day.

The scheduled run (`-- --age`) turns red for a price older than 90 days, a fact older than 180 days, and a `recheckOn`
day that has passed. A price older than 120 days is no longer printed.
