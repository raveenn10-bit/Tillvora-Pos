# Bug fixes
| Bug | How it was found | Fix | Test |
|---|---|---|---|
| Google was told not to index the price pages (English and Sinhala) and `/llms.txt` | Reading the real response headers | The header is now sent for `/api/` only | "private answers are not cached, framed or indexed; the price list may be indexed" |
| The price pages sent a stricter referrer rule than other pages | Same | Same | Header check on the running site |
| A failed daily job could have stopped later jobs | While adding the backup | The backup runs last and its failure is caught, logged and reported | Daily job test |

Found earlier in this work and already in version 1.2.0: pressing F9 twice quickly could show the same saved bill again (no second bill was made).

The Windows program changed only for encryption, version 1.3.0.
