"""Teste do servidor do Kokoro (rodado à mão, com o setup feito):  python3 testar_servidor.py

Confere, nesta máquina:
  1. o servidor atende desde o início ("carregando") e depois fica "ok";
  2. um /falar pedido durante o carregamento espera o modelo e fala (toca "Teste.");
  3. /sair e relançar logo em seguida termina com o servidor no ar (como o mod faz);
  4. com espera de 5 s, fecha sozinho; com 0 (nunca), não fecha;
  5. /ocioso troca a espera sem reiniciar.
Usa a porta do mod: se houver um servidor no ar, ele é fechado primeiro.
"""
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import voz_comum as vc  # noqa: E402

URL = f"http://127.0.0.1:{vc.PORTA}"
INICIAR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "iniciar_servidor.py")
falhas: list[str] = []


def ping() -> str:
    try:
        with urllib.request.urlopen(f"{URL}/ping", timeout=2) as r:
            return r.read().decode()
    except (urllib.error.URLError, ConnectionError, TimeoutError):
        return "fora"


def post(rota: str, corpo: dict | None = None) -> tuple[int, str]:
    dados = json.dumps(corpo or {}).encode()
    pedido = urllib.request.Request(f"{URL}/{rota}", data=dados, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(pedido, timeout=90) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()
    except (urllib.error.URLError, ConnectionError, TimeoutError):
        return 0, "fora"


def lancar(ocioso: int) -> None:
    subprocess.run([str(vc.python_do_venv()), "-I", INICIAR, str(ocioso)], check=True, timeout=15)


def esperar(cond, segundos: float) -> bool:
    fim = time.monotonic() + segundos
    while time.monotonic() < fim:
        if cond():
            return True
        time.sleep(0.1)
    return False


def checar(nome: str, ok: bool, detalhe: str = "") -> None:
    print(f"  {'ok ' if ok else 'FALHOU'} {nome}{f' ({detalhe})' if detalhe else ''}", flush=True)
    if not ok:
        falhas.append(nome)


def carregar_como_o_mod(ocioso: int, limite: float = 12) -> float:
    """O laço do mod: lança; se continuar fora 1,5 s depois, lança de novo (até 3)."""
    t0 = time.monotonic()
    lancou, quando = 0, 0.0
    while time.monotonic() - t0 < limite:
        p = ping()
        if p in ("ok", "carregando"):
            return time.monotonic() - t0
        if p == "fora" and lancou < 3 and (lancou == 0 or time.monotonic() - quando > 1.5):
            lancar(ocioso)
            lancou, quando = lancou + 1, time.monotonic()
        time.sleep(0.3)
    return -1


def main() -> int:
    if not vc.python_do_venv().exists():
        sys.exit("Kokoro não instalado: rode setup_voz.py antes.")
    if ping() != "fora":
        post("sair")
        if not esperar(lambda: ping() == "fora", 5):
            sys.exit(f"Há um servidor na porta {vc.PORTA} que não aceita /sair (versão antiga?): feche-o e rode de novo.")

    print("[1] atende desde o início")
    t0 = time.monotonic()
    lancar(5)
    vistos = set()
    esperar(lambda: (vistos.add(ping()), "ok" in vistos)[1], 30)
    checar("viu 'carregando' antes de 'ok'", "carregando" in vistos and "ok" in vistos, f"{sorted(vistos)}")
    checar("ficou pronto", "ok" in vistos, f"{time.monotonic() - t0:.1f} s")

    print("[2] /falar durante o carregamento espera o modelo")
    post("sair")
    esperar(lambda: ping() == "fora", 5)
    lancar(5)
    esperar(lambda: ping() != "fora", 5)
    estado = ping()
    status, texto = post("falar", {"texto": "Teste.", "voz": vc.VOZ_PADRAO, "lang": "pt-br"})
    checar("falou depois de carregar", status == 200 and texto == "falando", f"pedido com o servidor '{estado}': {status} {texto}")

    print("[3] /sair e relançar logo em seguida")
    time.sleep(1.5)
    post("sair")
    demorou = carregar_como_o_mod(5)
    checar("voltou ao ar", demorou >= 0, f"{demorou:.2f} s até atender")
    checar("ficou pronto de novo", esperar(lambda: ping() == "ok", 30))

    print("[4] espera de 5 s fecha sozinho")
    checar("fechou sozinho", esperar(lambda: ping() == "fora", 12))

    print("[5] espera 0 (nunca) não fecha; /ocioso troca sem reiniciar")
    lancar(0)
    esperar(lambda: ping() == "ok", 30)
    time.sleep(7)
    checar("continua no ar após 7 s", ping() == "ok")
    status, _ = post("ocioso", {"segundos": -1})
    checar("/ocioso recusa valor inválido", status == 400)
    status, _ = post("ocioso", {"segundos": 2})
    checar("/ocioso aceito", status == 200)
    checar("fechou com a espera nova", esperar(lambda: ping() == "fora", 8))

    print("\nTudo certo." if not falhas else f"\nFalhas: {', '.join(falhas)}")
    return 1 if falhas else 0


if __name__ == "__main__":
    sys.exit(main())
