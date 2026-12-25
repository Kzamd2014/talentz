---
title: Connect your own systems
summary: Make an API key so another system can read results or update your people list.
section: owners
order: 6
keywords: api key integration developer automation hris power bi export data rest token revoke
related: people-and-teams, anonymity
open: /dashboard/settings Open settings
---
An API lets another system talk to Talentz without anyone copying figures by hand. You will need someone technical to use it.

## Make a key

1. In **Settings**, find **API keys**.
2. Name the key after the system that will use it.
3. Choose **Read only**, or **Read, and add or change people and teams**. Pick read only unless the system has to change your people list.
4. Copy the key straight away. It is shown once.

Pass it on in a safe way, such as a password manager, never by email or chat.

## What it can read

People and teams, finished surveys and 360s, talent reviews and succession. The privacy rules are the same as in the app: nothing for fewer than 5 people, results only once a survey has closed, and themes instead of comments. It never returns who was invited, who answered or what anyone wrote.

The [API guide](https://github.com/Kzamd2014/talentz/blob/main/docs/api.md) lists every call.

## Stop a key

Choose **Revoke** beside it. Systems using it stop working on their next call. Every call is in the activity record, so you can check whether a key is still in use before you revoke it.
