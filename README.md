# Rushi's PY 🌍

A static, full-screen Python editor for GitHub Pages. Python runs in the browser through [Pyodide](https://pyodide.org/); no server or account is required.

## Run locally

Open `index.html` from a local web server. For example, from this folder:

```sh
python -m http.server 8000
```

Then visit `http://localhost:8000`. The app downloads Pyodide and CodeMirror from their public CDNs, so the first load needs an internet connection.

## Publish with GitHub Pages

1. Add these files to a GitHub repository.
2. In **Settings → Pages**, choose **Deploy from a branch**.
3. Select the branch and `/ (root)` folder, then save.
4. Open the published Pages URL after deployment finishes.

## Features

- Python syntax highlighting, line numbers, bracket matching, and cursor position
- Run with the button or `Ctrl+Enter` / `⌘+Enter`; stop long-running code
- Program input is supplied in the right-hand input box, one line per `input()` call
- Open and download `.py` files, with automatic draft saving in this browser
- Adjustable editor text size and light/dark themes

Execution happens in a Web Worker, keeping the editor responsive while code runs. User code is not sent to an application backend. The app needs internet access to load its CDN-hosted dependencies.
