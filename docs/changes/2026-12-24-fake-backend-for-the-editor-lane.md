# A fake ClawAI backend for the real-editor lane

The click-through lane (`tests/vscode-e2e`) could only test a signed-out editor. It can now sign in to a fake backend and
get a scripted answer, with no account and no paid call.

- `tests/vscode-e2e/fake-backend.ts`: `startFakeBackend({ answer })` serves the sign-in, account, model list, runtime
  protocol, run start, event stream, command acknowledgements and chat threads under `/api/v1` on 127.0.0.1. Every body
  is checked against the extension's own schemas in `tests/unit/fake-backend.test.ts`. A route it lacks answers 404 and
  is visible in `requests`. `completeSignIn` plays the browser: it calls the extension's loopback callback.
- `fakeBackendSettings(backend)` gives the launch settings. A plain `http://127.0.0.1` address is allowed (only loopback
  may skip HTTPS). The frontend address is pointed at the fake too, so the editor never opens claw-ai.co.
- `launchVscode({ stubBrowser: true })` puts a do-nothing `xdg-open` first on PATH (Linux container only), because the
  sign-in is abandoned if the editor cannot "open the browser".
- `signInToFakeBackend(session, backend)` presses Connect, completes the sign-in and returns the chat frame.
- `tests/vscode-e2e/fake-backend-signin.e2e.ts` signs in, sends "hello" in Agent mode, expects the scripted answer and
  checks the fake saw an authenticated run request.

`CLAW_LANE_SPECS` picks the spec files and `CLAW_LANE_REPEAT` (1 to 20) repeats them, each time in a fresh editor.

## The bug this lane found

The sign-in sometimes never reached the fake backend. Cause: the panel's first state locks the form while the start-up
check runs, and a locked radio button cannot be picked, so `media/chat.js` left "Cloud" selected over the saved server.
A Connect pressed then signed in to the Cloud site and replaced the saved setting. The form is now unlocked before it is
filled (`syncConnectionControls`); `tests/playwright/connection.e2e.ts` holds the case.
