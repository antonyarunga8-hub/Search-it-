---
title: A padlock is not a promise
excerpt: HTTPS protects the connection. It says nothing about the person at the other end.
category: Explainers
tags: https, certificates
seoTitle: Does HTTPS mean a website is safe?
seoDescription: What the padlock really means, why scam sites have one too, and what to check instead.
---
People were once told to look for the padlock. That advice is out of date.

## What HTTPS does

It encrypts the connection, so others on the same network cannot read or change what you send. It also shows that the server holds a certificate for that exact domain name.

## What it does not do

It does not tell you who owns the domain or whether they are honest. Certificates are free and issued automatically within minutes. A scam site at `your-bank-login.example` can have a perfectly valid certificate for `your-bank-login.example`.

Think of a sealed envelope. The seal stops others reading the letter. It does not tell you whether the person you are writing to can be trusted.

## When a certificate does matter

A missing, expired or mismatched certificate is a real warning. Do not type a password or card number on a site that triggers a browser security message.

## What to check instead

Read the address carefully, look at who the site claims to be, and confirm it through another route. In a Search-it report, the certificate appears under Technical, while the name comparison appears under Identity. They answer different questions, so we never mix them.
