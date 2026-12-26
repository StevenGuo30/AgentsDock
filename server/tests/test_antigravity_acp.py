"""Native ACP contracts, using synthetic catalogs and isolated process handles."""
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, Mock

import antigravity_acp as agy
from gemini_acp_client import GeminiProtocolError, normalize_update


NATIVE = "01234567-0123-0123-0123-0123456789ab"
OPENED = {
    "models": {"availableModels": [{"modelId": "example-high", "name": "Example (High)"}]},
    "configOptions": [
        {"category": "model", "id": "model", "options": [{"value": "example"}]},
        {"category": "mode", "id": "mode", "options": [{"value": "default"}, {"value": "plan"}]},
    ],
}


class Antigravity(unittest.IsolatedAsyncioTestCase):
    async def asyncTearDown(self):
        await agy.shutdown()

    def test_discovery_uses_cli_variants_without_a_static_list(self):
        self.assertEqual(agy.parse_models("Fetching…\nexample-high\tExample (High)\n"),
                         agy.catalog(OPENED)["models"])
        self.assertEqual(agy.parse_models("new-id\tNew\nnew-id\tNew\n"),
                         [{"value": "new-id", "label": "New"}])
        self.assertEqual(agy.parse_models("Sign in first"), [])

    async def test_resume_never_replays_or_starts_over(self):
        client = agy.AntigravityClient(on_update=agy.ignore_update)
        client.request = AsyncMock(return_value=OPENED)
        with self.assertRaises(GeminiProtocolError):
            await client.open_chat("/project", NATIVE, [])
        client.request.assert_not_called()
        client.capabilities = {"sessionCapabilities": {"resume": {}}}
        await client.open_chat("/project", NATIVE, [])
        client.request.assert_awaited_once_with("session/resume", {
            "sessionId": NATIVE, "cwd": "/project", "mcpServers": []})
        await client.configure(OPENED, "example-high", "plan")
        self.assertEqual([c.args[0] for c in client.request.await_args_list],
                         ["session/resume", "session/set_model", "session/set_mode"])
        for model, mode in [("retired", "default"), (None, "auto")]:
            with self.assertRaises(GeminiProtocolError):
                await client.configure(OPENED, model, mode)

    def test_mode_vocabulary_is_provider_specific(self):
        data = {"sessionId": NATIVE, "update": {"sessionUpdate": "current_mode_update", "currentModeId": "auto"}}
        self.assertEqual(normalize_update(data, NATIVE, agy.MODES)["mode"], "auto")
        with self.assertRaises(GeminiProtocolError):
            normalize_update(data, NATIVE)

    async def test_reuse_keeps_transport_but_retires_turn_authority(self):
        chat = await agy.checkout("chat", "/project", None, sys.executable)
        client = chat.client
        client.process = SimpleNamespace(returncode=None)
        client.session_id = NATIVE
        client.on_permission = AsyncMock()
        client.close = AsyncMock()
        chat.broker = SimpleNamespace(tasks=set(), execute=Mock(), close=AsyncMock())
        await agy.park("chat", chat)
        self.assertIsNone(client.on_permission)
        self.assertIsNone(chat.broker.execute)
        self.assertIs(await agy.checkout("chat", "/project", NATIVE, sys.executable), chat)
        client.close.assert_not_called()
        await agy.park("chat", chat)
        fresh = await agy.checkout("chat", "/project", NATIVE, sys.executable, full_access=True)
        self.assertIsNot(fresh, chat)
        client.close.assert_awaited_once()
        chat.broker.close.assert_awaited_once()
        await fresh.close()

    async def test_isolation_and_dead_process_recovery(self):
        chat = await agy.checkout("a", "/project", None, sys.executable)
        chat.client.session_id = NATIVE
        chat.client.process = SimpleNamespace(returncode=1)
        chat.client.close = AsyncMock()
        await agy.park("a", chat)
        for key, standalone in [("b", False), ("a", True), ("a", False)]:
            other = await agy.checkout(key, "/project", NATIVE, sys.executable, standalone=standalone)
            self.assertIsNot(other, chat)
            await other.close()
        chat.client.close.assert_awaited_once()
