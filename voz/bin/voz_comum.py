"""Caminhos do mod voz, iguais em todos os sistemas.

Os dados (ambiente Python e modelo do Kokoro) ficam fora da pasta do plugin,
na pasta de dados do usuário:
  Windows  %LOCALAPPDATA%\\claude-voz
  macOS    ~/Library/Application Support/claude-voz
  Linux    $XDG_DATA_HOME/claude-voz  (ou ~/.local/share/claude-voz)
"""
import os
import sys
from pathlib import Path

PORTA = 50721
VOZ_PADRAO = "pf_dora"
# Códigos de idioma que o Kokoro (via espeak-ng) aceita; o mod escolhe um por fala.
LANGS = ("pt-br", "en-us", "en-gb", "es", "fr-fr", "it", "hi", "ja", "cmn")


def pasta_dados() -> Path:
    if sys.platform == "win32":
        base = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local")
    elif sys.platform == "darwin":
        base = Path.home() / "Library" / "Application Support"
    else:
        base = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share")
    return base / "claude-voz"


def pasta_kokoro() -> Path:
    return pasta_dados() / "kokoro"


def python_do_venv(janela: bool = True) -> Path:
    """O Python do ambiente do Kokoro. janela=False: no Windows, o pythonw (sem console)."""
    venv = pasta_kokoro() / "venv"
    if sys.platform == "win32":
        return venv / "Scripts" / ("python.exe" if janela else "pythonw.exe")
    return venv / "bin" / "python"


def modelo() -> Path:
    return pasta_kokoro() / "kokoro-v1.0.onnx"


def vozes() -> Path:
    return pasta_kokoro() / "voices-v1.0.bin"
