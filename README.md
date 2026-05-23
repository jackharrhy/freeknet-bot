# freeknet-bot

A pile of toys for [freeknet.duckdns.org](http://freeknet.duckdns.org:3000/) — a
tiny browser MMO where everyone draws their own avatar and walks around.

This repo is a pnpm monorepo with three packages:

- `packages/png` — a tiny dependency-free PNG encoder and Canvas, plus the
  avatar-canvas constants and a few shared drawing helpers.
- `packages/bot` — the bot runner. Spawns N WebSocket clients, gives them
  drawings, makes them orbit/tumble/chase real players, and optionally has
  them shout in unison.
- `packages/client-mod` — a bookmarklet that adds an "upload image" button to
  the draw page so you can use any PNG as your avatar.

Runtime is [Bun](https://bun.sh) (workspaces use pnpm).

## Quick start

```sh
pnpm install
pnpm start                      # interactive variant picker
pnpm preview                    # dump every drawing to packages/bot/previews/
pnpm bookmarklet                # rebuild the upload-avatar bookmarklet
```

Or scope to a package:

```sh
pnpm --filter @freeknet/bot run-variant star-chant
pnpm --filter @freeknet/bot spy
```

## Variants

Variants are preconfigured swarms. Pick one with `pnpm start` or pass it as
an arg:

| name              | what it does                                                          |
| ----------------- | --------------------------------------------------------------------- |
| `star-chant`      | 40 rainbow stars orbiting, bobbing in a wave, chanting "star / power" |
| `rainbow-stars`   | 20 colored stars in unison                                            |
| `spinner-sphere`  | 10 bots arranged on a tumbling 3D sphere                              |
| `bad-apple`       | One apple bot playing Bad Apple in chat as ASCII frames               |
| `runaway`         | 10 person bots that ring around the nearest real player creepily      |
| `menagerie`       | The original mix — five shapes, each with their own monologue         |

Add your own in `packages/bot/src/variants.ts`.

## Env vars

- `FREEKNET_URL` — websocket URL (default `ws://freeknet.duckdns.org:3000/ws`).
- `FREEKNET_VARIANT` — alt way to pick a variant.
- `DURATION_MS` — for the spy script.
