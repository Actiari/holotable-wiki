# Help:Editing

Holotable Wiki is edited on GitHub. Anyone with a free GitHub account can propose a change, and a maintainer reviews it before it appears on the site. This page explains how.

## Editing an article

1. Open the page and choose **Edit** at the top. For an article this opens the Markdown file in `content/`.
2. Change the text. GitHub offers to create a fork and a pull request for you.
3. Describe the change and its source in the pull request.

Changes are visible on the site a few minutes after they are merged.

## Adding notes to a unit

Unit pages are generated from game data and cannot be edited by hand. Each has a Notes section instead. Choose **Add notes** on the unit page, or **Edit notes** if some exist. The text goes in `content/units/<ID>.md`, where the ID is the unit's game ID shown in its infobox, for example `LORDVADER.md`. Notes are never overwritten when the data is rebuilt.

## Creating a page

Create a Markdown file in `content/` with a first line of `# Title`. The page is then reachable at `#/guide/<file name>`. To list it in the sidebar, the main page and search, add an entry to `content/pages.json`. A red link to a page that does not exist leads to a form for creating it.

## Markup

| Markup | Result |
|---|---|
| `## Heading` | A section heading. `###` makes a subsection. |
| `**bold**`, `*italic*` | **Bold** and *italic* text. |
| `[[Lord Vader]]` | A link to a page. A unit, article or table name works. |
| `[[Lord Vader\|LV]]` | A link with other text. |
| `[text](https://example.com)` | An external link. |
| `- item` and `1. item` | Bulleted and numbered lists. Indent for a sublist. |
| `Text[^1]` and `[^1]: Source` | A footnote. References are gathered at the bottom. |
| `[[Category:Articles]]` | Puts the page in a category. |
| `Main article: [[Raids]]` | A note under a heading that points to a fuller page. |

## Style

- Write in the third person and in your own words. Do not copy text from other sites.
- Give a source for numbers that can change, with a footnote.
- Say "as of" and a month for facts that change with updates.
- Keep to what the game does. Do not add pages about exploits, hacks or account sales.

## Generated pages

Unit pages, tables and the game data pages are built from the game data by `scripts/build.js`. Errors in them are fixed in that script, so report them as [issues](https://github.com/Actiari/holotable-wiki/issues).

The files in `data/` are rewritten whenever the game data changes, by a workflow that runs twice a day, so they should not be edited by hand. The descriptions on the data file pages are the exception. They are kept in `content/data-files.json` and can be edited like an article.

[[Category:Project pages]]
