/*
 * upload-avatar.js — client mod for freeknet.duckdns.org
 *
 * Lets you use any image file as your avatar instead of drawing one.
 *
 * The unmodified draw-phase code keeps a closure-scoped `o` boolean that
 * gates the "enter world" click handler — it only fires onEnter if a user
 * stroke has been registered. We flip that flag by dispatching synthetic
 * pointer events, but the canvas's pointerdown handler calls
 * setPointerCapture(pointerId), which throws NotFoundError for fake
 * pointer IDs. We patch setPointerCapture to be a no-op so the rest of
 * the handler chain runs cleanly.
 *
 * Then for the actual join payload, we patch `canvas.toDataURL` to return
 * our uploaded image regardless of what's been drawn — the game's join
 * code calls toDataURL("image/png") once at "enter world" time and sends
 * the result over the wire.
 */
(() => {
  const canvas = document.getElementById("draw-canvas");
  const enterBtn = document.getElementById("enter-btn");
  const redrawBtn = document.getElementById("redraw-btn");
  const controls = document.getElementById("draw-controls");
  if (!canvas || !enterBtn || !redrawBtn || !controls) {
    alert("upload-avatar: this page doesn't look like freeknet (missing draw canvas)");
    return;
  }
  if (document.getElementById("upload-avatar-btn")) {
    alert("upload-avatar: already loaded");
    return;
  }

  const W = canvas.width;
  const H = canvas.height;
  const ctx = canvas.getContext("2d");

  // Silence NotFoundError from synthetic pointer events.
  const origSetPointerCapture = canvas.setPointerCapture.bind(canvas);
  canvas.setPointerCapture = function patchedSetPointerCapture(id) {
    try {
      return origSetPointerCapture(id);
    } catch (e) {
      // Synthetic pointers have no real OS-level capture; ignore.
    }
  };

  // Off-screen canvas to bake the uploaded image at exactly W x H.
  const offscreen = document.createElement("canvas");
  offscreen.width = W;
  offscreen.height = H;
  const offCtx = offscreen.getContext("2d");

  let uploadedDataUrl = null;

  // Override toDataURL on the draw canvas instance. The unmodified game
  // calls canvas.toDataURL("image/png") once during join — we substitute
  // our uploaded image. If nothing's uploaded, fall through to the real
  // method so the original draw-a-line flow still works.
  const originalToDataURL = canvas.toDataURL.bind(canvas);
  canvas.toDataURL = function patchedToDataURL(...args) {
    if (uploadedDataUrl) return uploadedDataUrl;
    return originalToDataURL(...args);
  };

  // Dispatch a real-ish stroke on the canvas to flip the closure's `o`
  // flag (which gates the enter button's click). Coordinates are inside
  // the canvas; setPointerCapture is no-op'd above. We send down → move
  // → up so the closure registers s.length === 2 ≥ 2 and sets o=true.
  function flipDrawnFlag() {
    const rect = canvas.getBoundingClientRect();
    const dispatch = (type, x, y) => {
      canvas.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 9999,
          clientX: rect.left + x,
          clientY: rect.top + y,
          bubbles: true,
        }),
      );
    };
    dispatch("pointerdown", 1, 1);
    // Need at least one move that's > 2 px away from the previous point
    // (the closure checks `(g.x-m.x)**2 + (g.y-m.y)**2 < 4`).
    dispatch("pointermove", 50, 50);
    dispatch("pointerup", 50, 50);
  }

  // File input.
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = "image/png,image/jpeg,image/webp,image/gif";
  fileInput.style.display = "none";

  const button = document.createElement("button");
  button.id = "upload-avatar-btn";
  button.type = "button";
  button.textContent = "upload image";
  button.addEventListener("click", () => fileInput.click());

  // Hint text below controls.
  const hint = document.createElement("div");
  hint.style.cssText =
    "font-size:11px;color:#666;margin-top:8px;text-align:center;max-width:500px;line-height:1.4;";

  fileInput.addEventListener("change", () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      // Aspect-fit into W x H with transparent letterboxing.
      offCtx.clearRect(0, 0, W, H);
      const canvasAspect = W / H;
      const imgAspect = img.width / img.height;
      let dw, dh, dx, dy;
      if (imgAspect > canvasAspect) {
        dw = W;
        dh = W / imgAspect;
        dx = 0;
        dy = (H - dh) / 2;
      } else {
        dh = H;
        dw = H * imgAspect;
        dx = (W - dw) / 2;
        dy = 0;
      }
      offCtx.drawImage(img, dx, dy, dw, dh);
      uploadedDataUrl = offscreen.toDataURL("image/png");

      // Flip closure's drawn-flag so "enter world" click does something.
      // The synthetic stroke will paint a tiny black mark on the canvas,
      // but we immediately overwrite it with the preview.
      flipDrawnFlag();

      // Visible preview of the upload, replacing the synthetic stroke.
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(img, dx, dy, dw, dh);

      hint.textContent =
        "image loaded — click 'enter world' to join. don't draw on the canvas (it'll clear your preview, though your upload still gets sent).";
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      alert("upload-avatar: failed to load image");
    };
    img.src = url;
    fileInput.value = "";
  });

  // If the user clicks redraw, drop the override so the original draw flow
  // resumes. The unmodified redraw handler also clears the canvas.
  redrawBtn.addEventListener(
    "click",
    () => {
      uploadedDataUrl = null;
      hint.textContent = "";
    },
    true,
  );

  controls.appendChild(button);
  controls.appendChild(fileInput);
  controls.parentNode.insertBefore(hint, controls.nextSibling);

  console.log("upload-avatar: installed. click 'upload image' to load a PNG.");
})();
