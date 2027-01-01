---
title: From 15 March, website certificates last 100 days at most
excerpt: The limit drops in 2027. If anyone renews yours by hand, act now.
category: For site owners
tags: certificates, monitoring
seoTitle: 100-day SSL certificates: what changes on 15 March 2027
seoDescription: The maximum life of public TLS certificates falls to 100 days on 15 March 2027. A short checklist for site owners.
---
The rules that certificate authorities follow are set by the CA/Browser Forum. Under its current Baseline Requirements, a public TLS certificate issued on or after **15 March 2027** can be valid for no more than **100 days**.

## Who needs to act

If your certificate renews automatically, you may have nothing to do beyond confirming that it works. If someone buys a certificate each year and installs it by hand, that job now comes round at least four times a year, and one missed date takes the site down for visitors.

Certificates issued before the change keep their original end date.

## A short checklist

1. **List every name.** Include subdomains, mail servers and anything a supplier runs for you.
2. **Ask who renews each one,** and whether it is automatic.
3. **Test the renewal** before you need it.
4. **Decide who gets the warning** if it fails. A shared mailbox is better than one person.
5. **Watch from outside.** An independent check sees what your visitors see.

Search-it monitoring repeats the certificate check on a schedule. A report warns when fewer than seven days remain, and you get an alert if the certificate starts failing.

*Source: [CA/Browser Forum Baseline Requirements](https://github.com/cabforum/servercert/blob/main/docs/BR.md), section 6.3.2.*
