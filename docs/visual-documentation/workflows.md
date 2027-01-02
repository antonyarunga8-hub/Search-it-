# Workflows

## A person's path

```mermaid
flowchart LR
  A[Paste a link] --> B[See which part controls the page]
  B --> C[Check address]
  C --> D[Result, reasons, evidence and gaps]
  D --> E{What next?}
  E -->|No account| F[Decide with care]
  E -->|Account| G[Monitor the domain]
  G --> H[Alert when something changes]
  E -->|Suspicious| I[Report the site]
  I --> J[A reviewer decides]
  J -->|Confirmed| K[Counts as evidence in the next check]
```

## How a domain is checked

```mermaid
flowchart TD
  A[Address] --> B[Normalise and apply limits]
  B --> C{Private or reserved address?}
  C -->|Yes| D[Refuse]
  C -->|No| E[Ask the sources]
  E --> R[Registration: RDAP]
  E --> T[Technical: DNS, certificate, page]
  E --> N[Identity: look-alike names]
  E --> S[Reputation: security services]
  R & T & N & S --> F[Fixed rules, in order]
  F --> G[High risk]
  F --> H[Not enough evidence]
  F --> I[Take care]
  F --> J[No warnings found]
```

The [methodology](../architecture/verification-methodology.md) gives the rules and the limits of every source. Proof of domain control is separate: an owner adds a DNS record, and that never changes a result.

## What AI does

Built, but not connected until the owner adds a key. Until then, fixed rules write the explanation.

```mermaid
flowchart TD
  A[Finished report. The result is already fixed] --> B{AI connected, switched on and within its limit?}
  B -->|No| C[Explanation written by rules, and labelled so]
  B -->|Yes| D[Claude gets the evidence, marked as untrusted]
  D --> E[Every statement must cite a check]
  E --> F[Statements without a real check are removed]
  F --> G[Shown with the model's name]
  H[Staff ask for a draft] --> I[Draft waits]
  I --> J{A person approves?}
  J -->|Yes| K[Used]
  J -->|No| L[Rejected]
```

## Deployment

This is the supported setup. CI starts it on every change. No public server runs it yet.

```mermaid
flowchart LR
  V[Visitors and apps] -->|HTTPS| C[Caddy]
  subgraph Server with Docker Compose
    C --> W[Web]
    W --> A[API]
    A --> P[(PostgreSQL)]
    A --> R[(Redis)]
    K[Worker] --> P
    K --> R
    M[Migrations, once per release] --> P
  end
  P -.->|daily backup| B[(Another location)]
  A & K -->|public addresses only| N[DNS, registries, websites, security services]
```

See [deployment](../operations/deployment.md) and the [system diagram](../architecture/overview.md).
