# Template packs

A template pack is a file with one or more Talentz templates in it: surveys or 360 question sets, with their targets, open questions and suggested actions. One practitioner downloads it, sends it however they like, and another adds it to their own Talentz. There is no gallery and no account to make, and Talentz never fetches anything from the internet.

## Sharing
1. Open an assessment's **Questions** page and choose **Save as a template**. Check what will be saved, name it and save.
2. In **Templates**, open it and read it through. The page shows exactly what the file will hold.
3. Choose **Download as a file**. To put several in one file (up to 20), tick them in the list instead.

A file never holds people, answers, results, or who made it. Talentz also replaces full names from your people list and stakeholder map, your organization's name, email addresses, web links and phone numbers in the text. In a set saved from a 360, the person's name becomes `{name}`. First names and team names are often ordinary words, so Talentz points them out for you to check rather than changing them. In pseudonymous mode it does neither, and a 360's person isn't turned into `{name}`, because that would tell you who a code belongs to. It can't recognize everything, such as a product or project name, so read the page before you share it.

Questions based on a template with a license keep its credit. Only share questions you wrote or have permission to share; well-known commercial surveys usually don't allow it.

## Adding
In **Templates**, choose **Add from a file**. You see every question before anything is added. Added templates show up when you start an assessment or a 360, marked "your organization's". Their suggested actions feed the action plan like the bundled ones.

Talentz doesn't check who wrote a file or how good its questions are. A copy of the change readiness template doesn't get the Readiness tab by itself; put the assessment in a change project to see it.

## The file
JSON, UTF-8, at most 500 KB. `public/samples/template-pack-sample.json` is a complete example.

| Field | What it holds |
|---|---|
| `format` | Always `talentz-template-pack` |
| `version` | `1` |
| `templates` | 1 to 20 templates |

Each template:

| Field | What it holds |
|---|---|
| `name` | Up to 200 characters |
| `description` | Up to 1,000 characters, may be empty |
| `for` | `survey`, or `360` for feedback on one person |
| `ongoing` | Optional. `true` for a survey that stays open as people come and go, such as a leaver survey |
| `sectionsAre` | `competencies` or `themes` |
| `license` | Credit and terms, up to 500 characters, or `null` |
| `sections` | Up to 30, each with `name`, `description`, `target` (1 to 5 in half steps, or `null`), `statements` (1 to 30, each with `text` and `allowDontKnow`) and `suggestedActions` (up to 10) |
| `moreQuestions` | Optional, surveys only. Up to 10 questions, each with `type` (`recommend` for a 0 to 10 score, `choice` for one answer from a list), `text` and, for a choice, `choices` (2 to 10, each up to 120 characters). A Talentz from before December 26, 2026 leaves them out without a word |
| `openQuestions` | Up to 10 questions answered in people's own words |

Statements are always answered on Talentz's 1 to 5 scale. In a 360, `{name}` becomes the person's first name; it isn't allowed in a survey.

## How an imported file is treated
A file is untrusted. `parsePack` (`src/lib/packs/format.ts`) reads the fields above by name, checks each and copies it into a new object. Everything else is dropped, so a file can't pass itself off as a bundled template. Invisible and text-reordering characters are removed. All text is shown as plain text, never as HTML, a link or code. The file is checked on the server for the preview and again when templates are added.
