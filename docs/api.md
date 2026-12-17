# Talentz API

Talentz has a small open API so your own systems can keep the people list up to date and read finished survey results. The full description is in [openapi.yaml](openapi.yaml) (OpenAPI 3.1).

## Getting a key

An owner opens **Settings > API keys**, names the key after the system that will use it, and chooses:

- **Read only**: read people, teams, surveys and finished results.
- **Read, and add or change people and teams**: also add, change and remove people, and add teams.

The key (it starts `tz_`) is shown once. Talentz keeps only a scrypt hash of it, so it can't be shown again; revoke it and make a new one if it is lost. Revoking stops it on the next call. The demo site has no API.

Send the key on every call:

```sh
curl -H "Authorization: Bearer tz_..." https://talentz.example.org/api/v1/people
```

## Limits and records

- Each key may make 120 calls a minute. Past that, calls get `429` until the minute is up.
- Every call is written to the organization's activity record (Settings > Activity) with the key's name, the method and the path.
- Keys belong to one organization and see only its data.

## What it covers

| Call | What it does |
|---|---|
| `GET /api/v1/people` | The people list (`limit` up to 1,000 and `offset` to page) |
| `POST /api/v1/people` | Add someone. Sends nothing to them and invites them to nothing |
| `GET`, `PATCH`, `DELETE /api/v1/people/{id}` | Read, change or remove one person. Removing deletes their development plans |
| `GET`, `POST /api/v1/teams` | Read teams, or add one |
| `GET /api/v1/assessments` | Surveys and whether they have finished |
| `GET /api/v1/assessments/{id}/results` | A finished survey's results |

To bring in a whole HR export instead, use **People and teams > Import a CSV file** in the app.

## What it never returns

The API follows the same privacy rules as the app:

- **Results only once a survey has closed** (or its close date has passed), so repeated calls can't be compared to work out the latest person's answers. While a survey is open you get `409`.
- **Nothing for fewer than 5 responses**: you get `{ "state": "locked" }`.
- **Groups only where they have 5 or more responses and can't be worked out by subtracting** the others from the total. Hidden groups are listed by name only.
- **Comment themes, never comments**: theme names, with a count only when it is 5 or more.
- **No survey invites or their email addresses, no rater lists, no responses and no answers**, from any call.
- **Pseudonymous mode**: people come back as codes (`P-4821`) with no name or email, and names and emails can't be changed through the API.
- A survey that is reopened and closed again keeps its earlier figures until they can change by 5 or more responses, in total and in every group shown, as in the app.

360 feedback, talent reviews and succession are added to the API as Release 4 builds them; they follow the same rules.
