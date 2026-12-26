# Antigravity on desktop

Install the [Antigravity CLI](https://antigravity.google/docs/ide/extensions/acp/) on the AgentsServer host. Run `agy acp --login` as the server user. Check the account with `agy models`, then use **Settings → My Agents → Refresh**. Start a new chat and select **Antigravity** before the first message. A server with the `antigravity_backend` capability is required.

## Model and Access

The model menu lists the account's CLI models including effort variants. Opening the menu requests the runtime catalog. Replacing the CLI invalidates the diagnostic cache. A forced refresh also picks up account changes. The running ACP session verifies the selected model and mode before submitting the prompt.

Default uses native approval rules. Accept edits permits workspace edits. Auto and Plan follow the modes offered by the native client. A workspace can restrict these modes. The desktop presents the native one-time allow and deny choices when requested.

**Full access** starts the CLI with `--dangerously-skip-permissions`. It can run commands and change files outside the workspace without asking. Only enable it in a trusted environment. It takes effect on subsequent turns in the current chat, including unattended turns using that chat's settings. New chats do not inherit full access. Switching into or out of full access requires a new process and resumes the saved native session.

## Lifecycle

A successful chat turn returns its ACP client and MCP broker to a server-local idle pool. The server drops the permission callback and the tool executor at this boundary. The next turn supplies a fresh run owner. Idle clients expire after 30 minutes, with a maximum of eight per server. Stopping, deleting, changing the CLI executable or shutting down retires the corresponding process. Standalone runs never borrow the parent chat.

After process loss, the server uses `session/resume` with the saved native ID and original workspace. A missing session, changed workspace or unsupported resume capability stops the turn. External conversation import and mobile controls are outside this integration.

## Verification

Use disposable chats and an isolated server. Run the unit tests from the server directory with `uv run python -m unittest tests.test_antigravity_acp tests.test_gemini_runner tests.test_gemini_permissions tests.test_cursor_provider_mcp`. Verify a real model change, permission decision, second-turn recall, stable process IDs and recall after worker restart. Repeat on each supported platform before releasing.
