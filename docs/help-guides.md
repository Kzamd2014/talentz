# Help guides

The Help section of the app (`/help`) is made from the Markdown files in [src/content/help](../src/content/help). Those files are the only copy: change one and the page changes with the next deploy. Anyone can read Help, without an account.

## Write or change a guide

Each file starts with a few details between two `---` lines:

| Line | What it is |
|---|---|
| `title` | Starts with the thing people want to do, such as "Invite people and send reminders" |
| `summary` | One sentence, up to 130 characters, shown in the list and in search |
| `section` | One of the groups in `src/lib/help/sections.ts` |
| `order` | Its place in the group |
| `keywords` | Other words people may search for (optional) |
| `related` | File names, without `.md`, to read next (optional) |
| `open` | A page's address and the words for its button (optional) |

The text can use `##` headings, paragraphs, numbered and bulleted lists, `>` notes, bold, code and links. Link to another guide by its file name, such as `[Read your results](read-results.md)`, so it works on GitHub too. Anything else, such as a table or a picture, fails the tests.

Write it plainly:

- Say what to do, using the exact words on the buttons, in bold.
- Check each step in the app. Don't describe something from memory.
- Say what is hidden and why wherever the 5-person rule applies.
- Guides for people answering a survey use everyday words: no "assessment", "competency" or "respondent".

## Link a page to its guide

"Help with this page" is on every page of the app. `src/lib/help/page-guides.ts` says which guide it opens. A new page gets its section's guide until you add a line for it.

## Search

Search looks through every guide in the reader's own browser. What they type isn't sent or stored.
