(() => {
  const source = document.getElementById("source");
  const runButton = document.getElementById("run-button");
  const stopButton = document.getElementById("stop-button");
  const consoleElement = document.getElementById("console");
  const placeholder = document.getElementById("console-placeholder");
  const statusText = document.getElementById("status-text");
  const statusIndicator = document.getElementById("status-indicator");
  const runtimeLabel = document.getElementById("runtime-label");
  const modifiedIndicator = document.getElementById("modified-indicator");
  const fileInput = document.getElementById("file-input");
  const stdinInput = document.getElementById("stdin-input");
  const storageKey = "rushi-py-source";
  const defaultCode = source.value;
  const terminal = document.getElementById("terminal");
  const terminalOutput = document.getElementById("terminal-output");
  const terminalInput = document.getElementById("terminal-input");
  const terminalPrompt = document.getElementById("terminal-prompt");
  const virtualFiles = new Map();
  const virtualDirectories = new Set(["/"]);
  let terminalVisible = false;
  let terminalDirectory = "/";
  let terminalHistory = [];
  let terminalHistoryIndex = 0;
  let editor;
  let worker;
  let workerGeneration = 0;
  let ready = false;
  let running = false;
  let toastTimer;
  let savedCode = localStorage.getItem(storageKey) || defaultCode;

  function setStatus(message, state) {
    statusText.textContent = message;
    statusIndicator.className = `status-indicator ${state || ""}`;
  }

  function setRunning(value) {
    running = value;
    runButton.disabled = !ready || value;
    stopButton.disabled = !value;
    runButton.querySelector("span:last-of-type").textContent = value ? "Running…" : "Run";
  }

  function appendLine(text, kind) {
    if (terminalVisible) {
      appendTerminalLine(text);
      return;
    }
    placeholder.hidden = true;
    const line = document.createElement("pre");
    line.className = `console-line ${kind || ""}`;
    line.textContent = text;
    consoleElement.appendChild(line);
    consoleElement.scrollTop = consoleElement.scrollHeight;
  }

  function clearOutput() {
    if (terminalVisible) {
      terminalOutput.replaceChildren();
      appendTerminalLine("Browser command terminal ready.");
      return;
    }
    consoleElement.replaceChildren(placeholder);
    placeholder.hidden = false;
  }

  function showToast(message) {
    const toast = document.getElementById("toast");
    toast.textContent = message;
    toast.classList.add("visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 2200);
  }

  function appendTerminalLine(text) {
    const line = document.createElement("div");
    line.className = "terminal-output-line";
    line.textContent = text;
    terminalOutput.appendChild(line);
    terminal.scrollTop = terminal.scrollHeight;
  }

  function updateTerminalPrompt() {
    terminalPrompt.textContent = `${terminalDirectory === "/" ? "C:\\MyPy" : `C:\\MyPy\\${terminalDirectory.slice(1).replaceAll("/", "\\")}`}>`;
  }

  function normalizeTerminalPath(path) {
    if (!path) return terminalDirectory;
    if (path === "/" || /^[A-Za-z]:[\\/]?$/.test(path)) return "/";
    const parts = (path.startsWith("/") ? path : `${terminalDirectory}/${path}`)
      .replaceAll("\\", "/").split("/").filter(Boolean);
    const resolved = [];
    parts.forEach((part) => {
      if (part === "..") resolved.pop();
      else if (part !== ".") resolved.push(part);
    });
    return `/${resolved.join("/")}`;
  }

  function registerOpenedFile(file) {
    virtualFiles.set(file.name, file);
  }

  function previewFile(file) {
    const dialog = document.getElementById("file-preview");
    const content = document.getElementById("preview-content");
    const title = document.getElementById("preview-title");
    title.textContent = file.name;
    content.replaceChildren();

    const url = URL.createObjectURL(file);
    if (file.type.startsWith("image/")) {
      const image = document.createElement("img");
      image.src = url;
      image.alt = file.name;
      content.appendChild(image);
    } else if (file.type.startsWith("video/")) {
      const video = document.createElement("video");
      video.src = url;
      video.controls = true;
      content.appendChild(video);
    } else if (file.type.startsWith("audio/")) {
      const audio = document.createElement("audio");
      audio.src = url;
      audio.controls = true;
      content.appendChild(audio);
    } else if (file.type === "application/pdf") {
      const frame = document.createElement("iframe");
      frame.src = url;
      frame.title = file.name;
      content.appendChild(frame);
    } else if (
      file.type.startsWith("text/") ||
      /\.(txt|py|js|css|html|htm|json|md|csv|xml|yml|yaml|log|ini|toml)$/i.test(file.name)
    ) {
      file.text().then((text) => {
        const pre = document.createElement("pre");
        pre.textContent = text;
        pre.style.cssText = "margin:0;padding:18px;white-space:pre-wrap;overflow-wrap:anywhere;font-family:Consolas,'Courier New',monospace;";
        content.appendChild(pre);
      }).catch(() => showToast("Could not preview that file"));
    } else {
      const download = document.createElement("a");
      download.href = url;
      download.download = file.name;
      download.textContent = `Download ${file.name}`;
      download.style.cssText = "display:inline-block;padding:20px;color:var(--accent);";
      content.appendChild(download);
    }
    if (typeof dialog.showModal === "function") dialog.showModal();
  }

  function parseTerminalCommand(rawCommand) {
    const command = rawCommand.trim();
    if (!command) return;
    appendTerminalLine(`${terminalPrompt.textContent}${rawCommand}`);
    terminalHistory.push(rawCommand);
    terminalHistoryIndex = terminalHistory.length;

    const parts = command.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) || [];
    const argv = parts.map((part) => part.replace(/^["']|["']$/g, ""));
    const name = (argv.shift() || "").toLowerCase();

    if (["cls", "clear"].includes(name)) {
      terminalOutput.replaceChildren();
    } else if (name === "help") {
      appendTerminalLine("Available browser commands:");
      appendTerminalLine("  help             Show commands");
      appendTerminalLine("  cls / clear      Clear terminal");
      appendTerminalLine("  dir / ls         List files");
      appendTerminalLine("  cd <folder>      Change virtual folder");
      appendTerminalLine("  pwd              Show current folder");
      appendTerminalLine("  mkdir <folder>   Create virtual folder");
      appendTerminalLine("  touch <file>     Create virtual file");
      appendTerminalLine("  cat/type <file>  Show a text file");
      appendTerminalLine("  echo <text>      Print text");
      appendTerminalLine("  python [code]    Run Python code");
      appendTerminalLine("  python -c \"code\" Run one-line Python");
    } else if (["dir", "ls"].includes(name)) {
      const entries = new Set();
      virtualDirectories.forEach((directory) => {
        if (directory !== "/" && directory.startsWith(`${terminalDirectory}/`)) {
          const relative = directory.slice(terminalDirectory === "/" ? 1 : terminalDirectory.length + 1);
          const first = relative.split("/")[0];
          if (first) entries.add(`${first}/`);
        }
      });
      virtualFiles.forEach((file, filename) => {
        entries.add(filename);
      });
      appendTerminalLine(entries.size ? [...entries].sort().join("  ") : "Directory is empty.");
    } else if (name === "cd") {
      const target = normalizeTerminalPath(argv[0] || "/");
      if (target === "/" || virtualDirectories.has(target)) {
        terminalDirectory = target;
        updateTerminalPrompt();
      } else {
        appendTerminalLine(`The system cannot find the path specified: ${argv[0] || ""}`);
      }
    } else if (name === "pwd") {
      appendTerminalLine(terminalDirectory === "/" ? "C:\\MyPy" : `C:\\MyPy${terminalDirectory.replaceAll("/", "\\")}`);
    } else if (name === "mkdir") {
      if (!argv[0]) appendTerminalLine("Usage: mkdir <folder>");
      else {
        const target = normalizeTerminalPath(argv[0]);
        virtualDirectories.add(target);
        appendTerminalLine(`Created ${target}`);
      }
    } else if (name === "touch") {
      if (!argv[0]) appendTerminalLine("Usage: touch <file>");
      else {
        virtualFiles.set(argv[0], new File([""], argv[0], { type: "text/plain" }));
        appendTerminalLine(`Created ${argv[0]}`);
      }
    } else if (["cat", "type"].includes(name)) {
      if (!argv[0]) appendTerminalLine("Usage: cat <file>");
      else {
        const file = virtualFiles.get(argv[0]);
        if (!file) appendTerminalLine(`The system cannot find the file specified: ${argv[0]}`);
        else if (file.type.startsWith("text/") || /\.(txt|py|js|css|html|json|md|csv|xml|yml|yaml)$/i.test(file.name)) {
          file.text().then((text) => appendTerminalLine(text || "(empty file)")).catch(() => appendTerminalLine("Could not read file."));
        } else appendTerminalLine(`${file.name}: binary file (${file.size} bytes)`);
      }
    } else if (name === "echo") {
      appendTerminalLine(argv.join(" "));
    } else if (["python", "python3", "py"].includes(name)) {
      let code;
      if (argv[0] === "-c") code = argv.slice(1).join(" ");
      else code = argv.join(" ");
      if (!code) code = 'print("Python is ready.")';
      worker.postMessage({ type: "run", code, stdin: stdinInput.value });
    } else {
      appendTerminalLine(`'${name}' is not recognized as an internal or external command.`);
      appendTerminalLine("Type help for available commands.");
    }
  }

  function createWorker() {
    const generation = ++workerGeneration;
    ready = false;
    setRunning(false);
    runtimeLabel.textContent = "Python";
    setStatus("Starting Python…", "loading");

    worker = new Worker("python-worker.js");
    worker.onmessage = (event) => {
      if (generation !== workerGeneration) return;
      const message = event.data;
      if (message.type === "ready") {
        ready = true;
        setRunning(false);
        setStatus("Python ready", "");
      } else if (message.type === "stdout") {
        appendLine(message.text, "");
      } else if (message.type === "stderr") {
        appendLine(message.text, "stderr");
      } else if (message.type === "started") {
        setRunning(true);
        setStatus("Running your code…", "loading");
        runtimeLabel.textContent = "Running";
      } else if (message.type === "finished") {
        setRunning(false);
        setStatus("Python ready", "");
        runtimeLabel.textContent = "Python";
      } else if (message.type === "error") {
        setRunning(false);
        setStatus(message.message, "error");
        runtimeLabel.textContent = "Error";
        appendLine(message.message, "stderr");
      }
    };
    worker.onerror = (event) => {
      if (generation !== workerGeneration) return;
      ready = false;
      setRunning(false);
      setStatus(`Python worker error: ${event.message}`, "error");
      runtimeLabel.textContent = "Error";
    };
  }

  function runCode() {
    if (!ready || running) return;
    clearOutput();
    appendLine("▶ Running…", "system");
    setRunning(true);
    setStatus("Running your code…", "loading");
    runtimeLabel.textContent = "Running";
    worker.postMessage({
      type: "run",
      code: editor ? editor.getValue() : source.value,
      stdin: stdinInput.value
    });
  }

  function stopCode() {
    if (!running) return;
    worker.terminate();
    workerGeneration += 1;
    ready = false;
    setRunning(false);
    appendLine("Execution stopped.", "system");
    createWorker();
  }

  function getCode() {
    return editor ? editor.getValue() : source.value;
  }

  function setCode(code) {
    if (editor) editor.setValue(code);
    else source.value = code;
    savedCode = code;
    localStorage.setItem(storageKey, code);
    modifiedIndicator.classList.remove("visible");
  }

  function downloadCode() {
    const blob = new Blob([getCode()], { type: "text/x-python;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "main.py";
    link.click();
    URL.revokeObjectURL(url);
    showToast("Python file saved");
  }

  if (window.CodeMirror) {
    editor = CodeMirror.fromTextArea(source, {
      mode: "python",
      theme: "material-darker",
      lineNumbers: true,
      indentUnit: 4,
      tabSize: 4,
      indentWithTabs: false,
      matchBrackets: true,
      styleActiveLine: true,
      lineWrapping: false
    });
    editor.setValue(savedCode);
    editor.on("cursorActivity", () => {
      const cursor = editor.getCursor();
      document.getElementById("cursor-position").textContent = `Ln ${cursor.line + 1}, Col ${cursor.ch + 1}`;
    });
    editor.on("change", () => {
      const code = editor.getValue();
      localStorage.setItem(storageKey, code);
      modifiedIndicator.classList.toggle("visible", code !== savedCode);
    });
  } else {
    source.value = savedCode;
    source.style.cssText = "width:100%;height:100%;resize:none;padding:18px;background:var(--editor-bg);color:var(--text);font:15px 'Bookman Old Style',Bookman,Georgia,serif";
    source.addEventListener("input", () => {
      localStorage.setItem(storageKey, source.value);
      modifiedIndicator.classList.toggle("visible", source.value !== savedCode);
    });
    showToast("Editor enhancements unavailable; using plain text mode");
  }

  document.getElementById("new-button").addEventListener("click", () => {
    if (getCode() && !window.confirm("Start a new file? Your current code is saved in this browser.")) return;
    setCode("");
    document.querySelector(".workspace-name").textContent = "Untitled.py";
  });
  document.getElementById("open-button").addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    const files = Array.from(fileInput.files || []);
    if (!files.length) return;
    files.forEach(registerOpenedFile);
    const firstTextFile = files.find((file) =>
      file.type.startsWith("text/") ||
      /\.(py|txt|js|css|html|htm|json|md|csv|xml|yml|yaml|log|ini|toml)$/i.test(file.name)
    );
    if (firstTextFile) {
      const reader = new FileReader();
      reader.onload = () => {
        setCode(String(reader.result));
        document.querySelector(".workspace-name").textContent = firstTextFile.name;
        document.querySelector(".pane-title span:nth-child(2)").textContent = firstTextFile.name;
      };
      reader.onerror = () => showToast("Could not read that text file");
      reader.readAsText(firstTextFile);
    }
    if (files.length === 1) previewFile(files[0]);
    showToast(`${files.length} file${files.length === 1 ? "" : "s"} opened`);
    fileInput.value = "";
  });
  document.getElementById("save-button").addEventListener("click", downloadCode);
  document.getElementById("clear-output").addEventListener("click", clearOutput);
  document.getElementById("output-tab").addEventListener("click", () => {
    terminalVisible = false;
    consoleElement.hidden = false;
    terminal.hidden = true;
    document.getElementById("output-tab").classList.add("active-tab");
    document.getElementById("terminal-tab").classList.remove("active-tab");
  });
  document.getElementById("terminal-tab").addEventListener("click", () => {
    terminalVisible = true;
    consoleElement.hidden = true;
    terminal.hidden = false;
    document.getElementById("terminal-tab").classList.add("active-tab");
    document.getElementById("output-tab").classList.remove("active-tab");
    terminalInput.focus();
  });
  terminalInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      const command = terminalInput.value;
      terminalInput.value = "";
      parseTerminalCommand(command);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (terminalHistoryIndex > 0) terminalHistoryIndex -= 1;
      terminalInput.value = terminalHistory[terminalHistoryIndex] || "";
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      terminalHistoryIndex = Math.min(terminalHistoryIndex + 1, terminalHistory.length);
      terminalInput.value = terminalHistory[terminalHistoryIndex] || "";
    }
  });
  document.getElementById("output-font-larger").addEventListener("click", () => {
    const size = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--output-font-size"));
    document.documentElement.style.setProperty("--output-font-size", `${Math.min(size + 1, 24)}px`);
  });
  document.getElementById("output-font-smaller").addEventListener("click", () => {
    const size = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--output-font-size"));
    document.documentElement.style.setProperty("--output-font-size", `${Math.max(size - 1, 9)}px`);
  });
  runButton.addEventListener("click", runCode);
  stopButton.addEventListener("click", stopCode);
  document.getElementById("font-larger").addEventListener("click", () => {
    const size = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--editor-font-size"));
    document.documentElement.style.setProperty("--editor-font-size", `${Math.min(size + 1, 24)}px`);
  });
  document.getElementById("font-smaller").addEventListener("click", () => {
    const size = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--editor-font-size"));
    document.documentElement.style.setProperty("--editor-font-size", `${Math.max(size - 1, 11)}px`);
  });
  document.getElementById("theme-button").addEventListener("click", () => {
    document.body.classList.toggle("light-theme");
    if (editor) editor.setOption("theme", document.body.classList.contains("light-theme") ? "default" : "material-darker");
  });
  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      runCode();
    }
  });
  window.addEventListener("beforeunload", () => {
    if (worker) worker.terminate();
  });

  updateTerminalPrompt();
  appendTerminalLine("Rushi's PY 🌍 browser terminal");
  appendTerminalLine("Type help for available commands.");
  createWorker();
})();
