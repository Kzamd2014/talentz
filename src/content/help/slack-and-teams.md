---
title: Send reminders to Slack or Teams
summary: Connect a channel once, then turn reminders on for each survey.
section: owners
order: 4
keywords: slack microsoft teams channel webhook message reminder notice post integration
related: invite-people, invite-colleagues
open: /dashboard/settings Open settings
---
## Connect a channel

An owner does this once.

1. In **Settings**, find **Slack or Teams reminders** and choose which one you use.
2. Get a webhook address, which is a web address that lets Talentz post to one channel. In Slack, add an incoming webhook to the channel. In Teams, add the workflow "Post to a channel when a webhook request is received".
3. Paste it as the **Team channel** address and save.
4. Send a test message to check it.

You can add a second address for a practitioners' channel. It gets notices such as "a survey has closed" and "check-ins are due".

## Turn it on for a survey

On the survey's **People and links** page, tick **Also remind in the team channel**. Choose **Preview the messages** to read exactly what will be posted.

Messages go out when the survey opens, with each reminder and the day before it closes.

## What messages leave out

They never include a link, an access code, a name or a result. People use the link in their email or the code on their card. Email reminders carry on as before.
