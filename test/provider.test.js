const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

// Run the real provider, message converter and SSE parser outside an extension host.
const config = {};
const vscode = {
  EventEmitter: class {},
  window: { createOutputChannel: () => ({ appendLine() {} }) },
  workspace: {
    onDidChangeConfiguration() {},
    getConfiguration: () => ({
      inspect: (key) => ({ globalValue: config[key] }),
      get: (key, fallback) => config[key] ?? fallback,
    }),
  },
  LanguageModelChatToolMode: { Auto: 1, Required: 2 },
  LanguageModelChatMessageRole: { User: 1, Assistant: 2 },
  LanguageModelTextPart: class { constructor(value) { this.value = value; } },
  LanguageModelThinkingPart: class { constructor(value) { this.value = value; } },
  LanguageModelToolCallPart: class {},
  LanguageModelToolResultPart: class {},
  LanguageModelDataPart: class {
    constructor(data, mimeType) { this.data = data; this.mimeType = mimeType; }
  },
};

function loadProvider() {
  const load = Module._load;
  Module._load = function (id, ...args) {
    return id === "vscode" ? vscode : load.call(this, id, ...args);
  };
  try {
    return require("../dist/kimiProvider").KimiChatProvider;
  } finally {
    Module._load = load;
  }
}

const KimiChatProvider = loadProvider();
const usage = {
  prompt_tokens: 1200, completion_tokens: 200, total_tokens: 1400,
  prompt_tokens_details: { cached_tokens: 512, cache_write_tokens: 256 },
  completion_tokens_details: { reasoning_tokens: 150 },
};

async function chat(t, id, settings, options = {}, media = []) {
  for (const key of Object.keys(config)) delete config[key];
  Object.assign(config, settings);
  const provider = new KimiChatProvider({
    subscriptions: [],
    secrets: { get: async (name) => name, onDidChange() {} },
  });
  let request;
  const parts = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url.endsWith("/models")) return Response.json({ data: [{ id }] });
    request = { url, key: init.headers.Authorization, body: JSON.parse(init.body) };
    const chunks = [
      { choices: [{ delta: { reasoning_content: "thinking" } }] },
      { choices: [{ delta: { content: "reply" }, finish_reason: "stop" }] },
      { choices: [], usage },
    ];
    return new Response(chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n");
  });
  await provider.provideLanguageModelChatResponse(
    { id }, [{ role: 1, content: [new vscode.LanguageModelTextPart("Hello"), ...media] }],
    options, { report: (part) => parts.push(part) },
    { onCancellationRequested: () => ({ dispose() {} }) },
  );
  return { ...request, parts };
}

const required = { tools: [{ name: "lookup" }], toolMode: vscode.LanguageModelChatToolMode.Required };

test("Platform Flash sends K3 options and reports cache reads, writes and reasoning", async (t) => {
  const { url, key, body, parts } = await chat(t, "kimi-k3.2-flash",
    { apiMode: "platform", promptCacheTtl: "1h", maxTokens: 4096 },
    { ...required, modelOptions: { reasoningEffort: "xhigh" } });
  assert.equal(url, "https://api.moonshot.ai/v1/chat/completions");
  assert.equal(key, "Bearer kimi-copilot.apiKey");
  assert.equal(body.model, "kimi-k3.2-flash");
  assert.equal(body.reasoning_effort, "xhigh");
  assert.equal(body.thinking, undefined);
  assert.equal(body.tool_choice, "required");
  assert.deepEqual(body.stream_options, { include_usage: true });
  assert.deepEqual(body.prompt_cache_options, { mode: "implicit", ttl: "1h" });
  assert.equal(body.max_completion_tokens, 4096);
  assert.equal(body.max_tokens, undefined);
  assert.equal(parts[0].value, "thinking");
  assert.equal(parts[1].value, "reply");
  assert.equal(parts[2].mimeType, "usage");
  assert.deepEqual(JSON.parse(new TextDecoder().decode(parts[2].data)), usage);
});

test("Platform defaults leave cache duration and output length to the API", async (t) => {
  const { body } = await chat(t, "kimi-k3.1-pro", { apiMode: "platform" }, { toolMode: 2 });
  assert.equal(body.prompt_cache_options, undefined);
  assert.equal(body.max_completion_tokens, undefined);
  assert.equal(body.tool_choice, undefined);
});

for (const [mode, id] of [["kimiCode", "k3.2-flash"], ["custom", "kimi-k3.2-flash"], ["platform", "kimi-k2.6"]]) {
  test(`${mode} ${id} omits Platform K3-only options`, async (t) => {
    const { body, key } = await chat(t, id, {
      apiMode: mode, baseUrl: "https://proxy.example/v1", promptCacheTtl: "1h", maxTokens: 2000,
    }, required);
    assert.equal(body.model, id);
    assert.equal(body.max_tokens, 2000);
    assert.equal(body.max_completion_tokens, undefined);
    assert.equal(body.prompt_cache_options, undefined);
    assert.equal(body.tool_choice, "auto");
    if (mode !== "platform") assert.equal(body.stream_options, undefined);
    if (mode === "kimiCode") assert.equal(key, "Bearer kimi-copilot.kimiCodeApiKey");
  });
}

test("Code Flash accepts video while K3 256K rejects it before submission", async (t) => {
  const media = [new vscode.LanguageModelDataPart(Uint8Array.of(1), "video/mp4")];
  const { body } = await chat(t, "k3.2-flash", { apiMode: "kimiCode" }, {}, media);
  assert.equal(body.messages[0].content[1].video_url.url, "data:video/mp4;base64,AQ==");
  await assert.rejects(chat(t, "k3-256k", { apiMode: "kimiCode" }, {}, media), /does not support video/);
});
