"""Sobe o servidor do Kokoro em segundo plano e sai na hora.

Rodado pelo mod com o Python do ambiente do Kokoro:
  iniciar_servidor.py [segundos]   tempo de espera até fechar sozinho (0 = nunca; padrão 30 min)
O servidor fica sozinho (sem console, sem herdar a saída de quem chamou).
Se já houver um servidor na porta, o novo sai sozinho.
"""
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import voz_comum as vc  # noqa: E402

servidor = os.path.join(os.path.dirname(os.path.abspath(__file__)), "kokoro_servidor.py")
opcoes: dict = {
    "stdin": subprocess.DEVNULL,
    "stdout": subprocess.DEVNULL,
    "stderr": subprocess.DEVNULL,
    "close_fds": True,
}
if len(sys.argv) > 1 and sys.argv[1].isdigit():
    opcoes["env"] = {**os.environ, "CLAUDE_VOZ_OCIOSO": sys.argv[1]}
if sys.platform == "win32":
    py = vc.python_do_venv(janela=False)
    opcoes["creationflags"] = subprocess.CREATE_NO_WINDOW | subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP
else:
    py = vc.python_do_venv()
    opcoes["start_new_session"] = True

subprocess.Popen([str(py), "-I", servidor], **opcoes)
