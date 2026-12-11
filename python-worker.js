importScripts("https://cdn.jsdelivr.net/pyodide/v0.27.7/full/pyodide.js");

let pyodide;

async function initialize() {
  try {
    pyodide = await loadPyodide({
      stdout: (text) => self.postMessage({ type: "stdout", text }),
      stderr: (text) => self.postMessage({ type: "stderr", text })
    });
    self.postMessage({ type: "ready" });
  } catch (error) {
    self.postMessage({ type: "error", message: `Could not start Python: ${error.message || error}` });
  }
}

self.onmessage = async (event) => {
  if (event.data.type !== "run" || !pyodide) return;
  self.postMessage({ type: "started" });
  try {
    pyodide.globals.set("pydesk_user_code", event.data.code);
    pyodide.globals.set("pydesk_stdin_text", event.data.stdin);
    await pyodide.runPythonAsync(
      "import io, sys\n" +
      "sys.stdin = io.StringIO(pydesk_stdin_text)\n" +
      "exec(compile(pydesk_user_code, '<main.py>', 'exec'))"
    );
    self.postMessage({ type: "finished" });
  } catch (error) {
    self.postMessage({ type: "error", message: String(error) });
  }
};

initialize();
