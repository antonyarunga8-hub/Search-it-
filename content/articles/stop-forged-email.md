---
title: Stop others sending email in your name
excerpt: Three DNS records, explained without jargon, and a safe order to add them.
category: For site owners
tags: email, dns
seoTitle: What is DMARC? SPF, DKIM and DMARC in plain words
seoDescription: What SPF, DKIM and DMARC do, how they work together, and the order to set them up without losing real email.
---
Email was designed without a way to prove who sent a message. Three records in your domain’s DNS fill most of that gap.

## The three records

**SPF** is a guest list. It names the servers allowed to send email for your domain.

**DKIM** is a wax seal. Your mail system signs each message, and receivers can confirm that the signature is yours.

**DMARC** is the instruction to the doorman. It tells receivers what to do when a message fails both checks, and where to send reports.

## A safe order

1. Publish SPF and turn on DKIM with every service that sends email for you, including newsletters and invoices.
2. Publish DMARC with `p=none`. Nothing is blocked yet, but you start to receive reports.
3. Read the reports for a few weeks. Fix any genuine sender that fails.
4. Move to `p=quarantine`, then to `p=reject`.

Going straight to `reject` can block your own invoices.

## What it does not stop

DMARC protects your exact domain. It does nothing about look-alike names such as `your-company-billing.example`. Those need a different answer: watch for them and report them.

*Further reading: [dmarc.org](https://dmarc.org/overview/) and [Google’s guidelines for senders](https://support.google.com/a/answer/81126).*
