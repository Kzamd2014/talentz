---
title: Let colleagues sign in with their work account
summary: Connect Okta, Microsoft Entra ID or a similar service, and require it if you want to.
section: owners
order: 10
keywords: sso single sign-on okta entra azure microsoft google workspace oidc openid login domain dns txt record require enforce saml
related: activity-log
open: /dashboard/settings/sign-in Open company sign-in
---
Company sign-in lets colleagues use your organization's own sign-in service instead of an email link. Only an owner can set it up, and you'll need help from whoever runs your sign-in service and your email domain.

> This is a preview. It has been tested with a stand-in service, not yet with a real one. It is turned off in the demo.

## Prove your email domain

1. In **Settings**, choose **Open company sign-in**.
2. Type your domain, such as `example.com`, and choose **Add domain**.
3. Add the record shown to your domain's DNS. This changes nothing about your website or email.
4. Choose **Check the record**. New records can take a few hours to appear.

Keep the record in place. Talentz looks for it once a day, and stops counting the domain if it has been gone for 7 days.

## Connect your service

1. In your service, add Talentz as a web app that uses OpenID Connect, with the return address shown on the page. **Where to find the settings** has notes for Okta and Microsoft Entra ID.
2. In Talentz, fill in **Service address (issuer)**, **Client ID** and **Client secret**, and choose **Save settings**.
3. Choose **Try signing in** and use your own work account. Nothing changes for anyone else.
4. Choose **Turn on company sign-in**.

Colleagues then choose **Use company sign-in** on the sign-in page. It opens only accounts already in your Talentz, or people you have invited, so invite new colleagues in **Settings** first.

A company sign-in lasts 24 hours. SAML isn't supported.

## Require it

Once it works for a few colleagues, choose **Require company sign-in**. People at your proved domains can then sign in only this way, and anyone signed in another way has to sign in again.

Owners can always use an email link. That is your way back in if your service has a problem, so have at least two owners. Changing the settings, or turning company sign-in off, also stops requiring it.

## When someone leaves

Close their account in your service, and remove them in **Settings**, under **Colleagues**. Until you remove them, they can stay signed in for up to 24 hours.
