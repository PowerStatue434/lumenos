# Lumen

Interactive SVG scene, published with GitHub Pages.

- **Page:** https://powerstatue434.github.io/lumenos/
- **Link generator:** https://powerstatue434.github.io/lumenos/links/
- **Artwork:** [LumenOS.svg](LumenOS.svg)

## Link generator (Google Apps Script)

The generator turns any URL into a separate short link and redirects it.
It lives in [`apps-script/`](apps-script):

| File | Purpose |
| --- | --- |
| [`Code.gs`](apps-script/Code.gs) | Web app: serves the UI, stores links, redirects `/exec?r=<id>` |
| [`Index.html`](apps-script/Index.html) | Generator UI (create / copy / delete links) |

### Deploy it

1. Go to <https://script.google.com/home/projects/create> and create a project.
2. Paste `apps-script/Code.gs` into `Code.gs`.
3. Add an HTML file named `Index` and paste `apps-script/Index.html`.
4. **Deploy → New deployment → Web app**, *Execute as* **Me**, *Who has access* **Anyone**.
5. Copy the `https://script.google.com/macros/s/…/exec` URL.
6. Paste it into `APPS_SCRIPT_URL` in [`links/index.html`](links/index.html).

Short links then look like:

```
https://script.google.com/macros/s/<id>/exec?r=abc123
```

### API

```text
.../exec?api=create&u=example.com&alias=my-link&title=Label
.../exec?api=list
.../exec?api=delete&id=my-link
.../exec?api=ping
```

Add `&callback=fn` for JSONP. Use `u` / `target` / `link` for the destination —
Google drops a query parameter named `url` during the `/exec` redirect.
