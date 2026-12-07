# Adding the glove size finder to a website

The scan runs in the shopper's browser: the camera, the hand tracking and the coin detection all happen on their phone,
and only numbers go to our server. So the finder is added to a website as an **embed**, not called as a plain API with a
photo: the shop adds one script and a button, the scan opens over the shop's page, and when it finishes the page receives
the result as data.

Try it first: **https://ocv.valgrowlabs.com/embed-demo.html**

> **Status.** This is an unvalidated prototype. Every result carries `unvalidated: true` and a `notice` that must be shown
> with it. While the size chart is a demonstration chart (`size.is_demo_chart: true`), a size may only be shown as an
> example, never as the size to buy. A real size needs the manufacturer's own size chart, configured on our server.

## 1. Register your website (once)

Only registered websites can show the scan or receive its results. Send us every address the button will be on, as an
origin: scheme and host, no path, for example `https://shop.example.com` and `https://www.example.com`.

*For the operator:* add them in Coolify under **Environment Variables** as
`GLOVESIZE_EMBED_ORIGINS=https://shop.example.com,https://www.example.com` and redeploy. A mistyped entry stops the app
from starting, so a typo shows at once.

## 2. Add the script and a button

The page must be served over **HTTPS** (browsers allow the camera only there).

```html
<script src="https://ocv.valgrowlabs.com/embed.js"></script>

<button type="button" id="find-glove-size">Find my glove size</button>

<script>
  document.getElementById("find-glove-size").addEventListener("click", function () {
    GloveSizeFinder.open({
      onResult: function (result) {
        // Called when a scan is accepted. A rescan calls it again: keep the last one.
        console.log(result.size, result.hand, result.fingers);
      },
      onClose: function () {
        // The shopper closed the scan, or pressed "Use this result".
      },
    });
  });
</script>
```

Call `open` from a click handler. It returns `{ close() }` if you need to close the scan yourself.

### Options

| Option | What it does |
|---|---|
| `onResult(result)` | Called each time a scan is accepted. |
| `onClose()` | Called once when the scan closes. |
| `onReady()` | Called when the scan has loaded. |
| `onError(error)` | Called if the scan cannot open (a blocked popup). |
| `mode` | `"overlay"` (default): over the page in a frame. `"popup"`: in a new window, for browsers that refuse the camera in a frame. |

The shopper can close the overlay with its × button, the Escape key, or a tap outside it.

## 3. The result

```json
{
  "version": 1,
  "unvalidated": true,
  "notice": "Camera-based estimate from an unvalidated prototype. Not a guarantee of fit.",
  "size": {
    "status": "recommended",
    "size": "M",
    "alternative_size": "L",
    "closest_size": null,
    "confidence": "low",
    "chart_id": "demo-length-v1",
    "is_demo_chart": true,
    "disclaimer": "Demo chart: placeholder size boundaries, not a real product chart."
  },
  "hand": {
    "length": { "value_mm": 187.3, "uncertainty_mm": 3.3, "status": "valid" },
    "knuckle_width": { "value_mm": 82.4, "uncertainty_mm": 3.1, "status": "low_confidence" }
  },
  "fingers": {
    "thumb":  { "knuckle_to_tip": null, "crease_to_tip": null },
    "index":  { "knuckle_to_tip": { "value_mm": 91.3, "uncertainty_mm": 3.3, "status": "valid" },
                "crease_to_tip":  { "value_mm": 71.8, "uncertainty_mm": 4.1, "status": "low_confidence" } },
    "middle": { "...": "same shape" },
    "ring":   { "...": "same shape" },
    "little": { "...": "same shape" }
  }
}
```

(The numbers above are an illustration of the format, not a measurement.)

| Field | Meaning |
|---|---|
| `unvalidated`, `notice` | Show the notice next to any value while `unvalidated` is true. |
| `size.size` | The suggested size, or `null` when the scan does not support one size. |
| `size.closest_size` | When there is no firm size: the size the reading falls in. Show it as "closest", not as the size. |
| `size.is_demo_chart` | `true`: the chart is a demonstration. Show the size as an example only. |
| `hand.length` | Wrist crease to the tip of the middle finger. |
| `hand.knuckle_width` | Across the knuckles. |
| `fingers.*.knuckle_to_tip` | The camera's finger length, from the knuckle joint to the tip. |
| `fingers.*.crease_to_tip` | An estimate of the glove-industry finger length, from the crease at the base of the finger. |
| `value_mm`, `uncertainty_mm` | Millimetres; the uncertainty is one standard deviation (about 2 in 3 readings fall within it). |
| `status` | `valid`, or `low_confidence` (show it, but say it is uncertain). |
| `null` | Not measured in this scan. Never shown as a number. |

A rejected scan sends nothing: the shopper sees what to correct and can scan again.

## Security and privacy

* **Numbers only.** No photo, video or hand outline ever leaves the scan, and the result has none.
* **Only to your page.** The scan sends its result only to the registered origin that opened it, never to any other
  page. Other websites cannot show the scan in a frame (the server sends `frame-ancestors` with your origins).
* **Nothing stored.** The normal scan stores nothing on our server. Your page decides what to keep; say so in your privacy
  notice if you store the measurements (for example with an order).
* The result comes from the shopper's browser. It is fine for showing a size; do not treat it as proof of anything.

## If the camera does not open

* The page is not HTTPS: the browser refuses the camera.
* An in-app browser (Instagram, Facebook, some messaging apps) refuses the camera in a frame: use `mode: "popup"`, or ask
  the shopper to open the page in their normal browser.
* The shopper denied the camera: the scan explains how to allow it.
