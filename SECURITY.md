# Security policy

Talentz holds survey answers, comments and people data, so we take security reports seriously. Thank you for helping keep the people who use it safe.

## Supported versions

Security fixes go into the latest 3.x release. Older major versions don't get fixes; please upgrade.

| Version | Supported |
| ------- | --------- |
| 3.x (latest) | Yes |
| 2.x and earlier | No |

If you self-host, update to the newest 3.x release to get fixes.

## Reporting a vulnerability

**Please don't open a public issue, pull request or discussion for a security problem.**

Report it privately through GitHub instead:

1. Go to the [Security tab](https://github.com/Kzamd2014/talentz/security) of this repository.
2. Choose **Report a vulnerability**.
3. Describe the problem, the version or commit, how to reproduce it, and what someone could do with it.

Please include anything that helps us understand the impact, especially anything that could:

- reveal who gave which answer or comment, or show results for fewer than 5 responses (the anonymity floor);
- let a private survey or plan link be guessed, reused or leaked;
- let one organization see or change another organization's data;
- expose sign-in links, sessions or stored AI keys.

Please don't use real survey or people data when testing. Use the demo or a local copy (`docker compose up`, then `docker compose run --rm migrate npm run db:seed`).

## What to expect

- **Acknowledgement:** within 5 working days.
- **First assessment:** within 10 working days, saying whether we can reproduce it and how serious we think it is.
- **Updates:** at least every 2 weeks until it is fixed or closed.
- **Fix and disclosure:** we aim to release a fix within 90 days, sooner for serious problems. We'll agree a disclosure date with you, publish a GitHub security advisory, and credit you unless you'd rather stay anonymous.

Talentz is maintained by volunteers, so these are goals rather than guarantees. There is no paid bug bounty.

## Scope

In scope: the code in this repository, the Docker Compose setup and the bundled templates.

Out of scope: problems in a particular organization's own hosting or configuration, third-party services an organization connects (email, AI providers, databases), social engineering, and denial-of-service tests against the public demo.

## More detail

[docs/security-review.md](docs/security-review.md) describes how private links, sign-in, the anonymity floor, separation between organizations, AI keys and the demo are protected, and the known limits we have accepted.
