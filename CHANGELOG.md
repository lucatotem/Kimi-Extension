# Changelog

## 0.0.7 - 2026-12-26

- Add K3.2 Flash with three reasoning levels on Kimi Code and five on eligible Platform accounts.
- Show Platform Flash and legacy K2 models through account discovery. Mark Code K3 and K3 256K as retiring soon.
- Support required tool calls, output limits via `max_completion_tokens`, and an optional one-hour prompt cache on Platform K3.
- Report streamed cache reads, cache writes, and reasoning tokens to Copilot.
- Check media support before sending attachments and hide unavailable thinking controls.
- Add provider tests for requests and streaming responses. Fix test discovery on Windows.

## 0.0.6 - 2026-10-26

- Add K3.1 Pro and K3.1 Pro Highspeed with native IDs for Platform and Kimi Code.
- Update `kimi-for-coding` to K2.8 Preview with 1M context and adjustable reasoning effort.
- Remove retired K2.5 and Moonshot V1 defaults and filter retired models from official discovery results.
- Label still-available Platform K2 models with their planned December 2026 retirement.
- Update Code thinking controls, including the documented K2.8 Preview routing when thinking is disabled.
- Recognize both `api.kimi.com` and `api.kimi.ai` Code endpoints with the separate Code API key.
- Validate discovered context limits and preserve support for older models hosted by custom proxies.
