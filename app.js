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
  const storageKey = "pydesk-source";
  const defaultCode = source.value;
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
    placeholder.hidden = true;
    const line = document.createElement("pre");
    line.className = `console-line ${kind || ""}`;
    line.textContent = text;
    consoleElement.appendChild(line);
    consoleElement.scrollTop = consoleElement.scrollHeight;
  }

  function clearOutput() {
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
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCode(String(reader.result));
      document.querySelector(".workspace-name").textContent = file.name;
    };
    reader.onerror = () => showToast("Could not read that file");
    reader.readAsText(file);
    fileInput.value = "";
  });
  document.getElementById("save-button").addEventListener("click", downloadCode);
  document.getElementById("clear-output").addEventListener("click", clearOutput);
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

  createWorker();
})();
