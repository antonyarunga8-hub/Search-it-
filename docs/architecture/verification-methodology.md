# Verification methodology

A report lists evidence. It never says a website is safe.

## Four separate questions

| Dimension | Question | What it cannot show |
|---|---|---|
| Registration | Is the domain registered, by which registrar, since when? | Who the owner is. Registrant names are usually hidden |
| Technical | Does it resolve, answer, and present a valid certificate? | Whether the operator is honest |
| Identity | Does the name imitate a known brand? What does the page claim to be? | The legal identity of the operator |
| Reputation | Do security sources list it? | Threats that are too new to be listed |

Proving control of a domain with a DNS record is a fifth, separate fact. It says who can edit the DNS, and nothing about trustworthiness.

## Checks

| Check | Source | Limits |
|---|---|---|
| `rdap.registration`, `rdap.age` | The registry's RDAP server, found through IANA | Some country registries publish no RDAP service |
| `dns.records`, `dns.nameservers`, `dns.email` | Live DNS | Answers vary by location and time |
| `hosting.network` | Team Cymru IP-to-network mapping | Behind a CDN this shows the CDN |
| `tls.certificate` | A direct TLS connection | A valid certificate proves encryption, not honesty |
| `http.availability` and the other page checks | A visit to the home page | One page, one moment, one location |
| `identity.lookalike` | Comparison with a list of known brands | Brands outside the list are not detected |
| `reputation.cloudflare` | Cloudflare security DNS | No key needed |
| `reputation.quad9` | Quad9 filtered and unfiltered DNS | No key needed |
| `reputation.openphish` | OpenPhish community feed | Off by default. Check its terms before commercial use |
| `reputation.safebrowsing` | Google Safe Browsing | Needs a key. The free API is for non-commercial use |
| `reputation.urlhaus` | abuse.ch URLhaus | Needs a key |
| `reputation.virustotal` | VirusTotal | Needs a key. The public API excludes commercial products |
| `reputation.community` | User reports confirmed by a reviewer | Appears only when a report was confirmed |

Each check records its source, time, duration, outcome, confidence, limits and warnings. A source that fails or is not connected is shown as such.

## Result rules

The rules run in this order (`packages/shared/src/assess.ts`):

1. A failed reputation or identity check gives **High risk**.
2. If DNS or every reputation source failed to answer, the result is **Not enough evidence**.
3. Any other failure or warning gives **Take care**.
4. If the certificate check or the visit did not complete, the result is **Not enough evidence**.
5. Otherwise the result is **No warnings found**.

A source that does not answer can therefore never improve a result.

## Look-alike names

The engine compares names after replacing look-alike characters, measures spelling distance, and looks for a brand inside the name or subdomain. Character substitution and mixed alphabets count as a failure. A similar name alone is a warning; it becomes a failure when the domain is newer than 90 days, the page presents itself as that brand, or the page asks for a password. A name that forwards to the brand's own site is a warning, because brands often own their misspellings.

## Monitoring

The worker repeats the full check and compares reports. It raises alerts for a changed result, name servers, registrar, certificate issuer, hosting network or title, a newly failed check, and a site that stops answering. A failed lookup is never reported as a change.

## Role of AI

When an AI provider is connected, it can rewrite a finished report in plain language. Each statement must cite the ID of a check in that report, and statements citing anything else are removed. AI text is labelled with its model. Without a provider, a rule-based explanation is shown and labelled.
