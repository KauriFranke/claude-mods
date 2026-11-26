"""Setup do mod voz: prepara o Kokoro (voz neural local) nesta máquina.

Rode com o Python 3.10+ do sistema:
  Windows:      py -3 setup_voz.py      (ou: python setup_voz.py)
  macOS/Linux:  python3 setup_voz.py

O que ele faz, nesta ordem (e pula o que já estiver pronto):
  1. cria um ambiente Python isolado na pasta de dados do mod;
  2. instala kokoro-onnx, sounddevice e soundfile nesse ambiente (do PyPI);
  3. baixa o modelo do Kokoro (~310 MB) e as vozes (~27 MB) das releases
     oficiais do kokoro-onnx no GitHub, conferindo o SHA-256 de cada arquivo;
  4. gera uma frase de teste (sem tocar) para confirmar que tudo funciona.

Nada é instalado fora da pasta de dados. Para desinstalar, apague essa pasta.
"""
import hashlib
import os
import subprocess
import sys
import urllib.request
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import voz_comum as vc  # noqa: E402

PACOTES = ["kokoro-onnx==0.6.1", "sounddevice==0.5.6", "soundfile==0.14.0"]
BASE_URL = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
ARQUIVOS = {
    "kokoro-v1.0.onnx": (325532387, "7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5"),
    "voices-v1.0.bin": (28214398, "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d"),
}


def passo(n: int, texto: str) -> None:
    print(f"\n[{n}/4] {texto}", flush=True)


def sha256(caminho: Path) -> str:
    h = hashlib.sha256()
    with open(caminho, "rb") as f:
        for bloco in iter(lambda: f.read(1 << 20), b""):
            h.update(bloco)
    return h.hexdigest()


def baixar(nome: str, destino: Path) -> None:
    tamanho, esperado = ARQUIVOS[nome]
    if destino.exists() and destino.stat().st_size == tamanho and sha256(destino) == esperado:
        print(f"  {nome}: já baixado e conferido.")
        return
    url = f"{BASE_URL}/{nome}"
    print(f"  baixando {nome} ({tamanho / 1e6:.0f} MB) de {url}")
    temporario = destino.with_suffix(destino.suffix + ".parcial")
    with urllib.request.urlopen(url) as resp, open(temporario, "wb") as f:
        baixado, ultimo = 0, -1
        while bloco := resp.read(1 << 20):
            f.write(bloco)
            baixado += len(bloco)
            pct = baixado * 100 // tamanho
            if pct // 10 != ultimo:
                ultimo = pct // 10
                print(f"    {pct}%", flush=True)
    if sha256(temporario) != esperado:
        temporario.unlink()
        sys.exit(f"ERRO: o SHA-256 de {nome} não confere. Arquivo descartado; rode o setup de novo.")
    temporario.replace(destino)
    print(f"  {nome}: conferido (SHA-256 ok).")


def main() -> int:
    # Saída redirecionada (ferramenta do Claude, pipe): UTF-8, senão o Windows usa cp1252.
    for fluxo in (sys.stdout, sys.stderr):
        if not fluxo.isatty() and hasattr(fluxo, "reconfigure"):
            fluxo.reconfigure(encoding="utf-8", errors="replace")
    if sys.version_info < (3, 10):
        sys.exit(
            f"ERRO: precisa do Python 3.10 ou mais novo (este é {sys.version.split()[0]}).\n"
            "  macOS: brew install python   |   Windows: winget install Python.Python.3.13"
        )
    pasta = vc.pasta_kokoro()
    pasta.mkdir(parents=True, exist_ok=True)
    print(f"Pasta de dados do mod voz: {vc.pasta_dados()}")

    passo(1, "Ambiente Python isolado")
    py = vc.python_do_venv()
    if py.exists():
        print("  já existe.")
    else:
        subprocess.run([sys.executable, "-m", "venv", str(pasta / "venv")], check=True)
        print("  criado.")

    passo(2, "Pacotes: " + ", ".join(PACOTES))
    subprocess.run(
        [str(py), "-m", "pip", "install", "--quiet", "--disable-pip-version-check", *PACOTES],
        check=True,
    )
    print("  instalados.")

    passo(3, "Modelo e vozes do Kokoro")
    baixar("kokoro-v1.0.onnx", vc.modelo())
    baixar("voices-v1.0.bin", vc.vozes())

    passo(4, "Teste (gera uma frase, sem tocar)")
    teste = (
        "import kokoro_onnx, sounddevice, sys\n"
        "sys.stdout.reconfigure(encoding='utf-8')\n"  # -I ignora PYTHONIOENCODING
        f"k = kokoro_onnx.Kokoro(r'{vc.modelo()}', r'{vc.vozes()}')\n"
        "s, sr = k.create('Teste.', voice='pf_dora', lang='pt-br')\n"
        "print(f'  ok: {len(s)/sr:.1f} s de áudio; saída de som: ' + sounddevice.query_devices(kind='output')['name'])\n"
    )
    r = subprocess.run(
        [str(py), "-I", "-c", teste],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if r.returncode != 0:
        print(r.stderr[-2000:])
        if "PortAudio" in r.stderr:
            print("  Linux: instale o PortAudio (Debian/Ubuntu: sudo apt install libportaudio2) e rode de novo.")
        sys.exit("ERRO: o teste do Kokoro falhou (detalhes acima).")
    print(r.stdout.rstrip())

    print("\nPronto. A próxima fala do Claude já sai com a voz Dora (Kokoro).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
