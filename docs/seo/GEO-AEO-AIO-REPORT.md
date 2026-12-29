# Answer engines
**What the makers say.** Google's guide says no special file, markup or cutting into pieces is needed for AI Overviews or AI Mode, and that Search ignores llms.txt. OpenAI says OAI-SearchBot decides whether a site can appear in ChatGPT search, GPTBot is for training, and ChatGPT-User fetches a page when a person asks.
Sources: https://developers.google.com/search/docs/fundamentals/ai-optimization-guide and https://developers.openai.com/api/docs/bots

**What we did.** Ordinary pages with direct answers, visible to people:

| Question | Page |
|---|---|
| What is it, who makes it, can I try it, printers, scanners, installing, help | /faq |
| What does it cost, once or monthly | /pricing, /faq, price guide |
| Which businesses | /industries and ten trade pages |
| Offline, Windows, Sinhala | /offline-pos, /requirements, /faq |
| How is data protected | /security |

`/llms.txt` existed before. It holds public facts and is **not** a ranking factor.

**Baseline.** On 29 December 2026 a web search for the brand returned other companies. No AI answer was measured, because we have no account access to those products from here. Use the seven questions in SEO-GROWTH-ROADMAP.md each month. One answer is not a ranking.

No hidden text, no instructions aimed at AI, no invented mentions.
