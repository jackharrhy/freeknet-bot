# freeknet client-mod: upload your own PNG as an avatar

Adds an **upload image** button to freeknet's draw phase so you can use any
PNG, JPEG, WEBP, or GIF as your avatar instead of drawing one.

## Install as a bookmarklet

1. Open `upload-avatar.bookmarklet.txt`.
2. Copy the entire `javascript:...` line.
3. Create a new bookmark in your browser, name it something like "freeknet
   upload", and paste the URL into the bookmark's URL field.
4. Save.

## Use it

1. Visit http://freeknet.duckdns.org:3000/
2. You'll be on the draw page. Click your "freeknet upload" bookmark.
3. A new **upload image** button appears next to "redraw" / "enter world".
4. Click it, pick a PNG, and the canvas is filled with your image
   (aspect-fit + transparent letterboxing).
5. Click **enter world**. You spawn with your image as your avatar.

## How it works

The page renders the draw canvas as `#draw-canvas`. On "enter world", the
unmodified game code calls `canvas.toDataURL("image/png")` and sends that
as the avatar via the WebSocket. We just paint your file onto that same
canvas before the click. No game internals touched.

The image is scaled to fit inside the 500x750 (2:3) canvas with transparent
letterboxing on the sides or top/bottom — since the avatar material uses
`alphaTest: 0.5`, transparent pixels are cut out so the visible shape
matches your image.

## Rebuilding

If you edit `src/upload-avatar.js`, regenerate the bookmarklet:

```
pnpm bookmarklet
# or, from this package:
pnpm build
```

That rewrites `upload-avatar.bookmarklet.txt` from the latest source.
