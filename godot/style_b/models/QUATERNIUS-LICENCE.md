# Quaternius models

`quaternius_man.glb` and `quaternius_woman.glb` are derived from two characters by Quaternius, released under the Creative Commons CC0 1.0 Universal Public Domain Dedication (https://creativecommons.org/publicdomain/zero/1.0/). The person who associated a work with this deed has dedicated it to the public domain by waiving all of their rights to the work worldwide under copyright law, including all related and neighbouring rights, to the extent allowed by law. You can copy, modify, distribute and perform the work, even for commercial purposes, all without asking permission.

| File                   | Source character | Pack                        | Page                            | Source `.glb` SHA-256                                              |
| ---------------------- | ---------------- | --------------------------- | ------------------------------- | ------------------------------------------------------------------ |
| `quaternius_man.glb`   | Business Man     | Ultimate Modular Men Pack   | https://poly.pizza/m/JFrLIKqvCH | `82b81257c1e94cd9ee48cb1dcbe5ff506e81c9ce67cd0c5af542d8712dca546e` |
| `quaternius_woman.glb` | Suit             | Ultimate Modular Women Pack | https://poly.pizza/m/sOUciDsoVV | `12aece21fecd08fb079d2fa390faa40c705e26ea8f779b5005b8bf6cbe501837` |

The sources are not in this repository. `scripts/iso-art/blender/build_style_b.py` downloads them when it builds the cast, refuses a file whose SHA-256 differs from the one above, and caches it under `.cache/quaternius/`. The derived files are scaled to 1.74 m, recoloured to the direction B palette, have ambient occlusion baked into their vertex colours, keep only the `Idle` and `Walk` animations (renamed `idle` and `walk`), and add a `type` animation solved against the keyboard.
