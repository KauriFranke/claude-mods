"""Servidor local do Kokoro: mantém o modelo carregado e fala frase por frase.

Escuta só em 127.0.0.1:50721. Atende desde o início: carrega o modelo depois de
abrir a porta, então nenhum pedido fica preso esperando (o mod não tem tempo limite).
  POST /falar  {"texto", "voz", "lang", "velocidade", "ocioso"?}  interrompe a fala atual e começa esta
                                                                  (durante o carregamento, espera o modelo)
  POST /parar                                                     interrompe
  POST /sair                                                      interrompe e fecha (descarrega o modelo)
  POST /ocioso {"segundos": N}                                    troca o tempo de espera; 0 = nunca fecha
  GET  /ping                                                      "carregando", "ok" ou "saindo"
  GET  /estado                                                    json com medidas da última fala
Fecha sozinho depois de `ocioso` segundos sem pedido nem fala.
"""
import json
import os
import queue
import re
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # -I não põe a pasta do script no path
import voz_comum as vc  # noqa: E402

PORTA = vc.PORTA
ESPERA_MODELO = 60  # segundos que um /falar espera o modelo carregar
VOZ_PADRAO = vc.VOZ_PADRAO
MAX_CHARS = 800  # teto de segurança: ~1 minuto de fala

estado_lock = threading.Lock()
geracao = 0  # cada fala nova incrementa; quem tem número velho para
ultimo_uso = time.monotonic()
falando = False
kokoro = None
pronto = threading.Event()  # o modelo carregou
saindo = False
servidor = None


def ocioso_inicial() -> int:
    try:
        return max(0, int(os.environ.get("CLAUDE_VOZ_OCIOSO", 30 * 60)))
    except ValueError:
        return 30 * 60


ocioso = ocioso_inicial()  # segundos; 0 = nunca fecha por tempo


def trocar_ocioso(valor) -> bool:
    global ocioso
    try:
        n = int(valor)
    except (TypeError, ValueError):
        return False
    if n < 0:
        return False
    ocioso = n
    return True
primeiro_audio_ms = None  # do pedido ao primeiro som, na última fala
primeira_sintese_ms = None  # só a geração do primeiro pedaço


def sem_modo_eficiencia() -> None:
    """Windows 11 joga processo sem janela no "modo eficiência" (EcoQoS), que
    roda em clock baixo. Desliga isso e sobe a prioridade deste processo."""
    if sys.platform != "win32":
        return
    import ctypes
    from ctypes import wintypes

    class PowerThrottlingState(ctypes.Structure):
        _fields_ = [("Version", wintypes.ULONG), ("ControlMask", wintypes.ULONG), ("StateMask", wintypes.ULONG)]

    kernel32 = ctypes.windll.kernel32
    processo = kernel32.GetCurrentProcess()
    # ProcessPowerThrottling = 4; EXECUTION_SPEED (1) | IGNORE_TIMER_RESOLUTION (4), StateMask 0 = desligado
    estado = PowerThrottlingState(1, 0x1 | 0x4, 0)
    kernel32.SetProcessInformation(processo, 4, ctypes.byref(estado), ctypes.sizeof(estado))
    kernel32.SetPriorityClass(processo, 0x8000)  # ABOVE_NORMAL_PRIORITY_CLASS


def frases(texto: str) -> list[str]:
    """Quebra em frases; junta pedaços muito curtos pra não picotar a fala."""
    texto = " ".join(texto.split())
    # Fim de frase ocidental (seguido de espaço) ou do japonês/chinês (sem espaço).
    partes = [p for p in re.split(r"(?<=[.!?…;:])\s+|(?<=[。！？；])", texto) if p and p.strip()]
    saida: list[str] = []
    for p in partes:
        if saida and len(saida[-1]) < 25:
            saida[-1] = f"{saida[-1]} {p}"
        else:
            saida.append(p)
    # Primeiro pedaço curto = começa a tocar mais cedo; corta a frase longa na vírgula.
    if saida and len(saida[0]) > 70:
        corte = saida[0].find(", ", 20)
        if 0 < corte < len(saida[0]) - 15:
            saida[:1] = [saida[0][: corte + 1], saida[0][corte + 2 :]]
    return saida


def cancelada(minha: int) -> bool:
    return geracao != minha


def falar(texto: str, voz: str, lang: str, velocidade: float, minha: int, inicio: float) -> None:
    global falando, ultimo_uso, primeiro_audio_ms
    import sounddevice as sd

    fila: queue.Queue = queue.Queue(maxsize=3)

    def produzir() -> None:
        global primeira_sintese_ms
        for i, frase in enumerate(frases(texto)):
            if cancelada(minha):
                break
            t0 = time.perf_counter()
            try:
                amostras, taxa = kokoro.create(frase, voice=voz, speed=velocidade, lang=lang)
            except Exception:
                continue
            if i == 0:
                primeira_sintese_ms = round((time.perf_counter() - t0) * 1000)
            while not cancelada(minha):
                try:
                    fila.put((amostras, taxa), timeout=0.2)
                    break
                except queue.Full:
                    pass
        while not cancelada(minha):
            try:
                fila.put(None, timeout=0.2)
                break
            except queue.Full:
                pass

    threading.Thread(target=produzir, daemon=True).start()
    falando = True
    try:
        while not cancelada(minha):
            try:
                item = fila.get(timeout=0.2)
            except queue.Empty:
                continue
            if item is None or cancelada(minha):
                break
            amostras, taxa = item
            sd.play(amostras, taxa)
            if inicio:
                primeiro_audio_ms = round((time.perf_counter() - inicio) * 1000)
                inicio = 0.0
            sd.wait()  # sd.stop() de outra thread solta este wait
    finally:
        if not cancelada(minha):
            falando = False
        ultimo_uso = time.monotonic()


def interromper() -> int:
    """Invalida a fala atual e devolve o número da próxima."""
    global geracao, falando, ultimo_uso
    import sounddevice as sd

    with estado_lock:
        geracao += 1
        minha = geracao
    sd.stop()
    falando = False
    ultimo_uso = time.monotonic()
    return minha


class Handler(BaseHTTPRequestHandler):
    def _responder(self, status: int, corpo: str) -> None:
        dados = corpo.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(dados)))
        self.end_headers()
        self.wfile.write(dados)

    def do_GET(self) -> None:
        if self.path == "/ping":
            self._responder(200, "saindo" if saindo else "ok" if pronto.is_set() else "carregando")
        elif self.path == "/estado":
            self._responder(
                200,
                json.dumps(
                    {"falando": falando, "primeiro_audio_ms": primeiro_audio_ms, "primeira_sintese_ms": primeira_sintese_ms}
                ),
            )
        else:
            self._responder(404, "não existe")

    def do_POST(self) -> None:
        inicio = time.perf_counter()
        tamanho = int(self.headers.get("Content-Length") or 0)
        bruto = self.rfile.read(tamanho) if tamanho else b""
        if self.path == "/parar":
            interromper()
            self._responder(200, "parado")
            return
        if self.path == "/sair":
            sair()
            self._responder(200, "saindo")
            return
        if self.path == "/ocioso":
            try:
                ok = trocar_ocioso(json.loads(bruto.decode("utf-8-sig") or "{}").get("segundos"))
            except (ValueError, AttributeError):
                ok = False
            self._responder(200 if ok else 400, "ok" if ok else "segundos inválido")
            return
        if self.path != "/falar":
            self._responder(404, "não existe")
            return
        try:
            pedido = json.loads(bruto.decode("utf-8-sig") or "{}")
            bruto_texto = pedido.get("texto", "")
            if not isinstance(bruto_texto, str):  # nunca falar um objeto convertido em texto
                self._responder(400, "texto precisa ser string")
                return
            texto = bruto_texto.strip()[:MAX_CHARS]
            voz = str(pedido.get("voz") or VOZ_PADRAO)
            lang = str(pedido.get("lang") or "pt-br")
            velocidade = min(2.0, max(0.5, float(pedido.get("velocidade") or 1.0)))
            if "ocioso" in pedido:
                trocar_ocioso(pedido["ocioso"])
        except (ValueError, TypeError, AttributeError):
            self._responder(400, "json inválido")
            return
        if not texto:
            self._responder(400, "texto vazio")
            return
        if saindo:
            self._responder(503, "saindo")
            return
        if not pronto.wait(ESPERA_MODELO):
            self._responder(503, "o modelo não carregou")
            return
        if lang not in vc.LANGS:
            self._responder(400, f"idioma desconhecido: {lang}")
            return
        if voz not in kokoro.get_voices():
            self._responder(400, f"voz desconhecida: {voz}")
            return
        minha = interromper()
        threading.Thread(target=falar, args=(texto, voz, lang, velocidade, minha, inicio), daemon=True).start()
        self._responder(200, "falando")

    def log_message(self, *args) -> None:  # sem log no console
        pass


def sair() -> None:
    """Interrompe e fecha. shutdown() não pode rodar na thread do serve_forever."""
    global saindo
    saindo = True
    if pronto.is_set():
        interromper()
    threading.Thread(target=servidor.shutdown, daemon=True).start()


def vigiar_ociosidade() -> None:
    while not saindo:
        time.sleep(1)
        if ocioso > 0 and not falando and time.monotonic() - ultimo_uso > ocioso:
            sair()
            return


class Servidor(ThreadingHTTPServer):
    # No Windows, SO_REUSEADDR deixa dois processos na mesma porta, e a porta
    # deixa de ser a trava contra dois modelos carregados. Lá, porta exclusiva.
    if sys.platform == "win32":
        allow_reuse_address = False

        def server_bind(self) -> None:
            import socket

            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            super().server_bind()


def carregar() -> None:
    global kokoro, ultimo_uso
    from kokoro_onnx import Kokoro

    kokoro = Kokoro(str(vc.modelo()), str(vc.vozes()))
    kokoro.create("ok", voice=VOZ_PADRAO, lang="pt-br")  # aquece o modelo
    ultimo_uso = time.monotonic()
    pronto.set()


def main() -> int:
    global servidor
    try:
        # Reserva a porta antes de tudo: se já há um servidor, sai na hora.
        servidor = Servidor(("127.0.0.1", PORTA), Handler)
    except OSError:
        return 0

    sem_modo_eficiencia()
    threading.Thread(target=servidor.serve_forever, kwargs={"poll_interval": 0.2}, daemon=True).start()
    try:
        carregar()
    except Exception:
        sair()
    else:
        vigiar_ociosidade()
    while servidor.socket.fileno() != -1 and not saindo:
        time.sleep(0.2)
    # Espera o shutdown terminar (o serve_forever sai em até poll_interval) e libera a porta.
    time.sleep(0.5)
    servidor.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
