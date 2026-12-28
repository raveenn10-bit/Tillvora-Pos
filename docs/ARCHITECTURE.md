# Architecture

```mermaid
flowchart LR
  subgraph Shop["Shop computer, no internet needed"]
    UI[React screens] --> Core[Rust engine: permissions, prices, stock, reports]
    Core --> DB[(SQLite)]
    Core --> Spool[Windows printer]
    Core --> Bak[.tvbak backups]
    Key[Built-in public key] --> Core
  end
  subgraph Web["Website, purchases only"]
    Store[Pages] --> API[Cloudflare Worker]
    API --> D1[(D1: orders, licences)]
    API --> R2[(R2: private files)]
    API --> Mail[Email]
  end
  Pay[Payments.lk] <--> API
  Core -. once: signed request / licence .- API
```

The dotted line is the only connection between the two. It carries a device identifier, a public key, the version and a label. Sales, stock, customers, passwords and backups never leave the shop.

**Payment to licence.** The Worker prices the order, creates the Payments.lk checkout and saves the ids. A signed webhook, the return page and a five-minute timer can each report a payment. All three end in one function, which checks amount, currency, reference, payment id and mode, then writes the payment, licence, receipt and email job in one database batch. Unique constraints make repeats harmless.

**Where rules live.** The desktop screens hold no trusted values. The website pages hold no trusted values. Both ask the engine or the Worker.
