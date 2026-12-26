"""Account-scoped Antigravity discovery and chat-scoped ACP transports."""
from __future__ import annotations

import asyncio
from dataclasses import dataclass
from pathlib import Path
import shutil
import subprocess

from cursor_provider_mcp import CursorToolBroker
from gemini_acp_client import GeminiACPClient, GeminiProtocolError, identifier

MODES = ("default", "accept-edits", "auto", "plan")
LOGIN = "Sign in on the server with agy acp --login, then recheck the CLI."
MAX_IDLE = 8
IDLE_SECONDS = 1800


def choices(opened: dict, category: str) -> tuple[str, list[dict]]:
    """Native models include the effort variants listed by agy models."""
    if category == "model" and (opened.get("models") or {}).get("availableModels"):
        return "", [dict(row, value=row["modelId"]) for row in opened["models"]["availableModels"]]
    options = opened.get("configOptions") or []
    for config in options:
        if config.get("category") != category and config.get("id") != category:
            continue
        rows = [item for group in config.get("options", [])
                for item in group.get("options", [group])]
        return config["id"], rows
    if category == "model":
        return "", []
    rows = (opened.get("modes") or {}).get("availableModes", [])
    return "", [dict(item, value=item["id"]) for item in rows]


def catalog(opened: dict) -> dict:
    models = {}
    for option in choices(opened, "model")[1]:
        value = option.get("value")
        label = option.get("name") or value
        if not all(isinstance(v, str) and 0 < len(v) <= 256 and v.isprintable() for v in (value, label)):
            raise GeminiProtocolError("Antigravity returned an invalid model.")
        models[value] = {"value": value, "label": label}
    if len(models) > 512:
        raise GeminiProtocolError("Antigravity returned too many models.")
    modes = [row["value"] for row in choices(opened, "mode")[1] if row.get("value") in MODES]
    return {"models": list(models.values()), "permission_modes": modes}


async def ignore_update(_event):
    pass


class AntigravityClient(GeminiACPClient):
    mode_ids = MODES

    async def open_chat(self, cwd, native_id, servers):
        if not native_id:
            return await self.open_session(cwd=cwd, mcp_servers=servers)
        # session/resume restores context without replaying historical output.
        # Never substitute session/new when the native conversation is missing.
        if "resume" not in (self.capabilities.get("sessionCapabilities") or {}):
            raise GeminiProtocolError("Update Antigravity CLI to resume this conversation.")
        self.session_id = identifier(native_id, session=True)
        result = await self.request("session/resume", {
            "cwd": cwd, "sessionId": self.session_id, "mcpServers": servers,
        })
        if result.get("sessionId", native_id) != native_id:
            raise GeminiProtocolError("Antigravity returned a different conversation.")
        return result

    async def configure(self, opened, model, mode):
        data = catalog(opened)
        # Selecting "Server default" after an explicit override must reset
        # the warm conversation to its original native model.
        default = (opened.get("models") or {}).get("currentModelId")
        if model is None and default in {row["value"] for row in data["models"]}:
            model = default
        if model:
            if model not in {row["value"] for row in data["models"]}:
                raise GeminiProtocolError("Antigravity model unavailable. Refresh models and select another.")
            config, _ = choices(opened, "model")
            if config:
                await self.request("session/set_config_option", {
                    "sessionId": self.session_id, "configId": config, "value": model,
                })
            else:
                await self.request("session/set_model", {"sessionId": self.session_id, "modelId": model})
        if mode == "full_access":
            # Only available on a process launched explicitly in this mode.
            return
        if mode not in data["permission_modes"]:
            raise GeminiProtocolError("This Antigravity access mode is unavailable in the workspace.")
        await self.request("session/set_mode", {"sessionId": self.session_id, "modeId": mode})


def parse_models(output: str) -> list[dict]:
    # The CLI emits tab-separated IDs and display names. Ignore progress
    # banners and validate every ID again against the live ACP session.
    rows = []
    for line in output.splitlines():
        value, tab, name = line.partition("\t")
        if tab and value.strip() and name.strip():
            rows.append({"modelId": value.strip(), "name": name.strip()})
    return catalog({"models": {"availableModels": rows}})["models"]


def probe(api, timeout):
    exe = shutil.which("agy", path=api.runner_env()["PATH"])
    signature = api.file_signature(exe) if exe else None

    def result(status, **kwargs):
        diagnostic = api.runtime_diagnostic_payload("antigravity", status, installed=bool(exe),
            authenticated=True if status == "ready" else False if status == "unauthenticated" else None,
            executable=exe, **kwargs)
        return {**diagnostic, "_binary_signature": signature}

    if not exe:
        return result("missing")
    try:
        response = api.runtime_command([exe, "models"], timeout_seconds=timeout)
        if "sign in" in (response.stderr + response.stdout).lower():
            return result("unauthenticated", message=LOGIN)
        models = parse_models(response.stdout)
        if response.returncode == 0 and models:
            return {**result("ready"), "_catalog": {"models": models, "antigravity_modes": list(MODES)}}
    except (OSError, subprocess.TimeoutExpired, GeminiProtocolError, UnicodeError):
        pass
    return result("error", message="Cannot read Antigravity models. Run agy models and recheck the CLI.")


@dataclass
class Chat:
    client: AntigravityClient
    cwd: str
    binary: tuple
    opened: dict
    full_access: bool = False
    instructions_sent: bool = False
    broker: CursorToolBroker | None = None
    idle: asyncio.TimerHandle | None = None

    async def close(self):
        if self.idle:
            self.idle.cancel()
        try:
            await self.client.close()
        finally:
            if self.broker:
                await self.broker.close()


# Only quiescent transports live here. AgentsServer serializes turns per chat.
_IDLE: dict[str, Chat] = {}


async def discard(session_id: str, expected: Chat | None = None):
    if expected and _IDLE.get(session_id) is not expected:
        return
    chat = _IDLE.pop(session_id, None)
    if chat:
        await chat.close()


async def shutdown():
    await asyncio.gather(*(discard(key) for key in list(_IDLE)))


async def checkout(session_id: str, cwd: str, native_id: str | None, executable: str, *,
                   standalone: bool = False, full_access: bool = False) -> Chat:
    info = Path(executable).stat()
    binary = (executable, info.st_ino, info.st_mtime_ns)
    chat = None if standalone else _IDLE.pop(session_id, None)
    if chat:
        chat.idle.cancel()
        c = chat.client
        if (native_id and native_id == c.session_id and cwd == chat.cwd and binary == chat.binary
                and chat.full_access == full_access and not c.closed and not c.failure and c.process.returncode is None):
            # Bound each turn individually, including its setup and tools.
            c.stream_events = c.stream_bytes = 0
            return chat
        await chat.close()
    return Chat(AntigravityClient(on_update=ignore_update), cwd, binary, {}, full_access=full_access)


async def park(session_id: str, chat: Chat):
    client = chat.client
    client.on_update = ignore_update
    client.on_permission = None
    if chat.broker:
        chat.broker.execute = None
    if client.closed or client.failure or client.permissions or (chat.broker and chat.broker.tasks):
        await chat.close()
        return
    _IDLE[session_id] = chat
    chat.idle = asyncio.get_running_loop().call_later(
        IDLE_SECONDS, lambda: asyncio.create_task(discard(session_id, chat)))
    if len(_IDLE) > MAX_IDLE:
        await discard(next(iter(_IDLE)))
